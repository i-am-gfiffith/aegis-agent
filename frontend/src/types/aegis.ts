export type NavTab = 'Bridge & Agent' | 'Escrows' | 'Policies';

export type Phase = 'Idle' | 'Escrowed' | 'Settled' | 'Blocked';

export type EscrowStatus = 'Settled' | 'Escrowed' | 'Blocked' | 'Expired';

export type PresetKey = 'gaian' | 'bridge' | 'attack';

export interface Agent {
  name: string;
  wallet: string;
  threshold: string;
  balance: number;
  frozen: boolean;
}

export interface Policy {
  perTx: number;
  daily: number;
  sweep: number;
  treasury: string;
  merchants: string[];
}

export interface TaskPreset {
  key: PresetKey;
  title: string;
  sub: string;
  amount: number;
  qr: string;
  task: string;
}

export interface EscrowRecord {
  id: number;
  agent: string;
  merchant: string;
  amount: number;
  proof: string;
  status: EscrowStatus;
  expiresAt: number;
}

export interface ExecutionStep {
  id: string;
  title: string;
  status: 'ok' | 'blocked';
  at: string;
  detail: string;
  payload: Record<string, unknown>;
  link?: string;
}

export interface PolicyViolation {
  amount: number;
  limit: number;
  destination: string;
  cosign: string;
}

export interface TaskDispatchInput {
  task: string;
  amount: number;
  qr: string;
  agent: Agent;
  policy: Policy;
  spentToday: number;
  nextId: number;
}

export interface TaskDispatchResult {
  steps: ExecutionStep[];
  phase: Phase;
  escrow?: EscrowRecord;
  violation?: PolicyViolation;
  local?: string;
  fiat?: number;
  currency?: string;
}

export interface PipelineNodeDef {
  id: string;
  label: string;
  sub: string;
}
