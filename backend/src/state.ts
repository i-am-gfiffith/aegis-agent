import type { Agent, EscrowRecord, Policy } from './types/aegis.js';

export function fnv32(input: string): string {
  let hash = 2166136261;
  for (const ch of input) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function hash32(input: string): string {
  return fnv32(input) + fnv32(input + 'a') + fnv32(input + 'b') + fnv32(input + 'c');
}

export function nowUtcTime(): string {
  return new Date().toISOString().slice(11, 19);
}

export function formatUsd(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export const INITIAL_ESCROWS: EscrowRecord[] = [
  {
    id: 103,
    agent: 'GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG8X2P',
    merchant: 'qr_in_merchant_07',
    amount: 42,
    proof: hash32('hist103'),
    status: 'Settled',
    expiresAt: 0,
  },
  {
    id: 102,
    agent: 'GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG8X2P',
    merchant: 'qr_vn_merchant_01',
    amount: 28.5,
    proof: hash32('hist102'),
    status: 'Settled',
    expiresAt: 0,
  },
];

export const INITIAL_AGENTS: Agent[] = [
  {
    name: 'Procurement-01',
    wallet: 'GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG8X2P',
    threshold: '2-of-3 Threshold',
    balance: 420,
    frozen: false,
  },
  {
    name: 'Vendor-Settlement-02',
    wallet: 'GBK7TMUR3ZLXVUEQ4PHOZ2D5OUCDNQ6YFTNEWW5IGX6WD4O1AZRT9C5E',
    threshold: '2-of-3 Threshold',
    balance: 275,
    frozen: false,
  },
  {
    name: 'Liquidity-Bridge-03',
    wallet: 'GCV3HNQS2WJPOEKX5A7RDMYLTIFB6ZUG4C3N7OXQDPHE2YKS8L1M6R4T',
    threshold: '2-of-3 Threshold',
    balance: 1250,
    frozen: false,
  },
];

export const INITIAL_SPENT_TODAY: Record<string, number> = {
  GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG8X2P: 70.5,
  GBK7TMUR3ZLXVUEQ4PHOZ2D5OUCDNQ6YFTNEWW5IGX6WD4O1AZRT9C5E: 18,
  GCV3HNQS2WJPOEKX5A7RDMYLTIFB6ZUG4C3N7OXQDPHE2YKS8L1M6R4T: 0,
};

export const INITIAL_POLICY: Policy = {
  perTx: 50,
  daily: 200,
  sweep: 500,
  treasury: 'GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI',
  merchants: ['qr_vn_merchant_01', 'qr_in_merchant_07'],
};

export interface AegisStore {
  agents: Agent[];
  escrows: EscrowRecord[];
  spentToday: Record<string, number>;
  policy: Policy;
}

export function createInitialStore(): AegisStore {
  return {
    agents: INITIAL_AGENTS.map((a) => ({ ...a })),
    escrows: INITIAL_ESCROWS.map((e) => ({ ...e })),
    spentToday: { ...INITIAL_SPENT_TODAY },
    policy: { ...INITIAL_POLICY, merchants: [...INITIAL_POLICY.merchants] },
  };
}
