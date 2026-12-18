import crypto from 'node:crypto';
import {
  APIService,
  DestinationType,
  Environment,
  FystackSDK,
  SweepStrategy,
  WalletPurpose,
  WalletType,
  type CreateWalletResponse,
  type RequestWithdrawalResponse,
  type SweepTaskResponse,
} from '@fystack/sdk';
import { formatUsd } from '../state.js';
import type { Agent, Policy, PolicyViolation } from '../types/aegis.js';

export interface PolicyEvaluationResult {
  wallet_type: 'mpc';
  wallet: string;
  approved: boolean;
  cosigners: '0/2' | '2/2';
  reasons: string[];
  violation?: PolicyViolation;
  mode: 'fystack' | 'simulation';
}

export interface SweepTaskInput {
  name: string;
  minTriggerValueUsd: number;
  destinationWalletId: string;
  walletIds: string[];
  frequencyInSeconds?: number;
}

class FystackService {
  private apiService: APIService | null = null;
  private sdk: FystackSDK | null = null;
  private workspaceId: string | undefined;

  constructor() {
    const apiKey = process.env.FYSTACK_API_KEY?.trim();
    const apiSecret = process.env.FYSTACK_API_SECRET?.trim();
    const workspaceId = process.env.FYSTACK_WORKSPACE_ID?.trim();
    const domain = process.env.FYSTACK_DOMAIN?.trim() || undefined;

    if (apiKey && apiSecret) {
      const credentials = { apiKey, apiSecret };
      this.apiService = new APIService(credentials, Environment.Production, domain);
      this.sdk = new FystackSDK({
        credentials,
        workspaceId: workspaceId || undefined,
        environment: Environment.Production,
        domain,
      });
      this.workspaceId = workspaceId || undefined;
    }
  }

  get isConfigured(): boolean {
    return this.apiService !== null && this.sdk !== null;
  }

  evaluatePolicyAndSign(
    agent: Agent,
    amount: number,
    recipient: string,
    policy: Policy,
    spentToday = 0
  ): PolicyEvaluationResult {
    const reasons: string[] = [];

    if (!Number.isFinite(amount) || amount <= 0) {
      reasons.push('Amount must be positive');
    }
    if (agent.frozen) {
      reasons.push('Agent wallet is frozen');
    }
    if (amount > policy.perTx) {
      reasons.push(
        `Amount ${formatUsd(amount)} exceeds ${formatUsd(policy.perTx)} per-transaction cap`
      );
    }
    if (spentToday + amount > policy.daily) {
      reasons.push('Daily velocity limit exceeded');
    }
    if (!policy.merchants.includes(recipient)) {
      reasons.push('Recipient is not on the merchant allowlist');
    }
    if (amount > agent.balance) {
      reasons.push('Insufficient USDC balance');
    }

    const approved = reasons.length === 0;
    const violation: PolicyViolation | undefined = approved
      ? undefined
      : {
          amount,
          limit: policy.perTx,
          destination: recipient,
          cosign: '0/2 MPC Cosign Rejected',
        };

    return {
      wallet_type: 'mpc',
      wallet: agent.wallet,
      approved,
      cosigners: approved ? '2/2' : '0/2',
      reasons,
      violation,
      mode: this.isConfigured ? 'fystack' : 'simulation',
    };
  }

  async createMpcWallet(name: string): Promise<CreateWalletResponse | { wallet_id: string; status: string; simulated: true }> {
    if (this.sdk) {
      return this.sdk.createWallet(
        {
          name,
          walletType: WalletType.MPC,
          walletPurpose: WalletPurpose.Payment,
        },
        false
      );
    }

    return {
      wallet_id: `mpc_${crypto.randomUUID().slice(0, 8)}`,
      status: 'success',
      simulated: true,
    };
  }

  async requestWithdrawal(
    walletId: string,
    amount: string,
    recipientAddress: string,
    asset = 'USDC',
    network = 'STELLAR'
  ): Promise<
    | RequestWithdrawalResponse
    | { auto_approved: boolean; idempotencyKey: string; simulated: true; walletId: string; amount: string; recipientAddress: string }
  > {
    const idempotencyKey = crypto.randomUUID();

    if (this.apiService) {
      return this.apiService.requestWithdrawal(
        walletId,
        {
          asset,
          network,
          amount,
          recipientAddress,
          notes: 'AegisAgent settlement withdrawal',
        },
        { idempotencyKey }
      );
    }

    return {
      auto_approved: true,
      idempotencyKey,
      simulated: true,
      walletId,
      amount,
      recipientAddress,
    };
  }

  async createSweepTask(
    input: SweepTaskInput
  ): Promise<SweepTaskResponse | { id: string; name: string; min_trigger_value_usd: string; simulated: true }> {
    if (this.sdk && this.workspaceId) {
      return this.sdk.automation.createSweepTask({
        name: input.name,
        strategy: SweepStrategy.Periodic,
        minTriggerValueUsd: input.minTriggerValueUsd,
        destinationWalletId: input.destinationWalletId,
        destinationType: DestinationType.InternalWallet,
        frequencyInSeconds: input.frequencyInSeconds ?? 300,
        walletIds: input.walletIds,
        enabled: true,
      });
    }

    return {
      id: `sweep_${crypto.randomUUID().slice(0, 8)}`,
      name: input.name,
      min_trigger_value_usd: String(input.minTriggerValueUsd),
      simulated: true,
    };
  }
}

export const fystackService = new FystackService();
