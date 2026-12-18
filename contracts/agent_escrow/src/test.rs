#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token, Address, BytesN, Env,
};

#[test]
fn test_escrow_lock_and_release() {
    let env = Env::default();
    env.mock_all_auths();

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let merchant = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let token_id = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_client = token::Client::new(&env, &token_id);
    token::StellarAssetClient::new(&env, &token_id).mint(&agent, &1_000_000_000);

    let contract_id = env.register(AgentEscrowContract, ());
    let client = AgentEscrowContractClient::new(&env, &contract_id);

    let proof_hash = BytesN::from_array(&env, &[7u8; 32]);
    let escrow_id = client.lock_task_escrow(
        &owner,
        &agent,
        &merchant,
        &token_id,
        &350_000_000,
        &500_000_000,
        &proof_hash,
        &3600,
    );

    assert_eq!(escrow_id, 1);
    assert_eq!(token_client.balance(&agent), 650_000_000);
    assert_eq!(token_client.balance(&contract_id), 350_000_000);

    client.release_to_merchant(&escrow_id, &proof_hash);
    assert_eq!(token_client.balance(&merchant), 350_000_000);
    assert_eq!(token_client.balance(&contract_id), 0);
}

#[test]
#[should_panic(expected = "POLICY_VIOLATION")]
fn test_policy_cap_blocks_prompt_injection() {
    let env = Env::default();
    env.mock_all_auths();

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let attacker = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let token_id = env.register_stellar_asset_contract_v2(token_admin).address();
    token::StellarAssetClient::new(&env, &token_id).mint(&agent, &100_000_000_000);

    let contract_id = env.register(AgentEscrowContract, ());
    let client = AgentEscrowContractClient::new(&env, &contract_id);

    let proof_hash = BytesN::from_array(&env, &[1u8; 32]);
    client.lock_task_escrow(
        &owner,
        &agent,
        &attacker,
        &token_id,
        &50_000_000_000,
        &500_000_000,
        &proof_hash,
        &3600,
    );
}

#[test]
fn test_clawback_after_deadline() {
    let env = Env::default();
    env.mock_all_auths();

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let merchant = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let token_id = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_client = token::Client::new(&env, &token_id);
    token::StellarAssetClient::new(&env, &token_id).mint(&agent, &1_000_000_000);

    let contract_id = env.register(AgentEscrowContract, ());
    let client = AgentEscrowContractClient::new(&env, &contract_id);

    let proof_hash = BytesN::from_array(&env, &[5u8; 32]);
    let escrow_id = client.lock_task_escrow(
        &owner,
        &agent,
        &merchant,
        &token_id,
        &350_000_000,
        &500_000_000,
        &proof_hash,
        &3600,
    );

    env.ledger().with_mut(|li| {
        li.timestamp += 3601;
    });

    client.clawback(&escrow_id);

    assert_eq!(token_client.balance(&owner), 350_000_000);
    assert_eq!(token_client.balance(&contract_id), 0);
    assert_eq!(client.get_escrow(&escrow_id).status, EscrowStatus::Clawbacked);
}

#[test]
#[should_panic(expected = "Invalid deliverable proof hash")]
fn test_release_invalid_proof_panics() {
    let env = Env::default();
    env.mock_all_auths();

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let merchant = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let token_id = env.register_stellar_asset_contract_v2(token_admin).address();
    token::StellarAssetClient::new(&env, &token_id).mint(&agent, &1_000_000_000);

    let contract_id = env.register(AgentEscrowContract, ());
    let client = AgentEscrowContractClient::new(&env, &contract_id);

    let proof_hash = BytesN::from_array(&env, &[7u8; 32]);
    let escrow_id = client.lock_task_escrow(
        &owner,
        &agent,
        &merchant,
        &token_id,
        &350_000_000,
        &500_000_000,
        &proof_hash,
        &3600,
    );

    let wrong_proof = BytesN::from_array(&env, &[9u8; 32]);
    client.release_to_merchant(&escrow_id, &wrong_proof);
}
