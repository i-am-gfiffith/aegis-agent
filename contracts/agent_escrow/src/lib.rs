#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum EscrowStatus {
    Locked,
    Released,
    Clawbacked,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskEscrow {
    pub owner: Address,
    pub agent: Address,
    pub merchant: Address,
    pub token: Address,
    pub amount: i128,
    pub proof_hash: BytesN<32>,
    pub deadline: u64,
    pub status: EscrowStatus,
}

#[contracttype]
pub enum DataKey {
    Escrow(u64),
    NextId,
}

#[contract]
pub struct AgentEscrowContract;

#[contractimpl]
impl AgentEscrowContract {
    /// Lock funds in task escrow after enforcing agent authorization and policy spend cap.
    pub fn lock_task_escrow(
        env: Env,
        owner: Address,
        agent: Address,
        merchant: Address,
        token: Address,
        amount: i128,
        max_policy_cap: i128,
        proof_hash: BytesN<32>,
        duration_secs: u64,
    ) -> u64 {
        agent.require_auth();
        assert!(amount > 0, "Amount must be positive");
        assert!(
            amount <= max_policy_cap,
            "POLICY_VIOLATION: Exceeds agent spend cap"
        );

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&agent, &env.current_contract_address(), &amount);

        let escrow_id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap_or(1);
        let deadline = env.ledger().timestamp().saturating_add(duration_secs);

        let escrow = TaskEscrow {
            owner,
            agent: agent.clone(),
            merchant: merchant.clone(),
            token,
            amount,
            proof_hash,
            deadline,
            status: EscrowStatus::Locked,
        };

        env.storage()
            .persistent()
            .set(&DataKey::Escrow(escrow_id), &escrow);
        env.storage()
            .instance()
            .set(&DataKey::NextId, &(escrow_id + 1));

        env.events()
            .publish((symbol_short!("locked"), escrow_id), (agent, merchant, amount));
        escrow_id
    }

    /// Release escrowed funds to the merchant once the matching proof hash is submitted.
    pub fn release_to_merchant(env: Env, escrow_id: u64, submitted_proof: BytesN<32>) {
        let mut escrow: TaskEscrow = env
            .storage()
            .persistent()
            .get(&DataKey::Escrow(escrow_id))
            .expect("Escrow not found");

        assert!(escrow.status == EscrowStatus::Locked, "Escrow not active");
        assert!(
            escrow.proof_hash == submitted_proof,
            "Invalid deliverable proof hash"
        );
        escrow.agent.require_auth();

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(
            &env.current_contract_address(),
            &escrow.merchant,
            &escrow.amount,
        );

        escrow.status = EscrowStatus::Released;
        env.storage()
            .persistent()
            .set(&DataKey::Escrow(escrow_id), &escrow);

        env.events().publish(
            (symbol_short!("released"), escrow_id),
            (escrow.merchant, escrow.amount),
        );
    }

    /// Clawback locked funds to the owner once the escrow deadline has elapsed.
    pub fn clawback(env: Env, escrow_id: u64) {
        let mut escrow: TaskEscrow = env
            .storage()
            .persistent()
            .get(&DataKey::Escrow(escrow_id))
            .expect("Escrow not found");

        escrow.owner.require_auth();
        assert!(escrow.status == EscrowStatus::Locked, "Escrow not active");
        assert!(
            env.ledger().timestamp() >= escrow.deadline,
            "Escrow deadline not reached"
        );

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(
            &env.current_contract_address(),
            &escrow.owner,
            &escrow.amount,
        );

        escrow.status = EscrowStatus::Clawbacked;
        env.storage()
            .persistent()
            .set(&DataKey::Escrow(escrow_id), &escrow);

        env.events().publish(
            (symbol_short!("clawback"), escrow_id),
            (escrow.owner, escrow.amount),
        );
    }

    /// Fetch stored escrow details by ID.
    pub fn get_escrow(env: Env, escrow_id: u64) -> TaskEscrow {
        env.storage()
            .persistent()
            .get(&DataKey::Escrow(escrow_id))
            .expect("Escrow not found")
    }
}

mod test;
