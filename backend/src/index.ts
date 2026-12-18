import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import { Keypair } from '@stellar/stellar-sdk';
import { fystackService } from './services/fystackService.js';
import { gaianService } from './services/gaianService.js';
import { sorobanService } from './services/sorobanService.js';
import { createInitialStore, hash32, nowUtcTime } from './state.js';
import type {
  Agent,
  EscrowRecord,
  ExecutionStep,
  Policy,
  TaskDispatchInput,
  TaskDispatchResult,
} from './types/aegis.js';

const app = express();
const store = createInitialStore();

app.use(cors());
app.use(express.json());

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'aegis-agent-backend',
    integrations: {
      fystack: fystackService.isConfigured ? 'configured' : 'simulation',
      soroban: sorobanService.isConfigured ? 'testnet' : 'simulation',
      gaian: gaianService.isConfigured ? 'sandbox' : 'fallback',
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/agents', (_req: Request, res: Response) => {
  res.json({
    agents: store.agents,
    spentToday: store.spentToday,
  });
});

app.post('/api/agents', async (req: Request, res: Response) => {
  const body = req.body as { name?: unknown } | undefined;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'Agent name is required' });
    return;
  }

  if (store.agents.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: `Agent "${name}" already exists` });
    return;
  }

  try {
    const mpcWallet = await fystackService.createMpcWallet(name);
    const agent: Agent = {
      name,
      wallet: Keypair.random().publicKey(),
      threshold: '2-of-3 Threshold',
      balance: 0,
      frozen: false,
    };

    store.agents.push(agent);
    store.spentToday[agent.wallet] = 0;

    res.status(201).json({
      ok: true,
      agent,
      walletId: mpcWallet.wallet_id,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to create agent',
    });
  }
});

app.patch('/api/agents/:id/freeze', (req: Request, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const body = req.body as { frozen?: unknown } | undefined;

  if (!body || typeof body.frozen !== 'boolean') {
    res.status(400).json({ error: 'frozen boolean is required' });
    return;
  }

  let agent = store.agents.find((a) => a.wallet === id || a.name === id);
  if (!agent && /^\d+$/.test(id)) {
    agent = store.agents[Number(id)];
  }

  if (!agent) {
    res.status(404).json({ error: `Agent "${id}" not found` });
    return;
  }

  agent.frozen = body.frozen;
  res.json({ ok: true, agent });
});

app.get('/api/escrows', (_req: Request, res: Response) => {
  res.json({ escrows: store.escrows });
});

app.post('/api/escrows/:id/clawback', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid escrow ID' });
    return;
  }

  const escrow = store.escrows.find((item) => item.id === id);
  if (!escrow) {
    res.status(404).json({ error: `Escrow #${id} not found` });
    return;
  }

  if (escrow.status !== 'Escrowed') {
    res.status(409).json({ error: `Escrow #${id} cannot be clawed back in status ${escrow.status}` });
    return;
  }

  try {
    const tx = await sorobanService.clawback(id);
    escrow.status = 'Expired';
    res.json({
      ok: true,
      escrow,
      txHash: tx.txHash,
      explorerUrl: tx.explorerUrl,
      mode: tx.mode,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Clawback failed',
    });
  }
});

app.get('/api/policies', (_req: Request, res: Response) => {
  res.json({ policy: store.policy });
});

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function handlePolicyUpdate(req: Request, res: Response): void {
  const body = req.body as Partial<Policy> | undefined;
  if (
    !body ||
    !isNonNegativeFinite(body.perTx) ||
    !isNonNegativeFinite(body.daily) ||
    !isNonNegativeFinite(body.sweep) ||
    typeof body.treasury !== 'string' ||
    !body.treasury.trim() ||
    !Array.isArray(body.merchants)
  ) {
    res.status(400).json({ error: 'Invalid policy payload' });
    return;
  }

  store.policy = {
    perTx: body.perTx,
    daily: body.daily,
    sweep: body.sweep,
    treasury: body.treasury.trim(),
    merchants: body.merchants.map((m) => String(m).trim()).filter(Boolean),
  };

  res.json({ ok: true, policy: store.policy });
}

app.put('/api/policies', handlePolicyUpdate);
app.post('/api/policies', handlePolicyUpdate);

async function handleTaskDispatch(req: Request, res: Response): Promise<void> {
  const input = req.body as Partial<TaskDispatchInput> | undefined;
  if (
    !input ||
    typeof input.amount !== 'number' ||
    typeof input.qr !== 'string' ||
    !input.agent ||
    typeof input.agent.wallet !== 'string'
  ) {
    res.status(400).json({ error: 'Invalid task dispatch payload' });
    return;
  }

  const taskText = typeof input.task === 'string' && input.task.trim()
    ? input.task.trim()
    : 'Pay Gaian QR invoice';
  const policy = store.policy;
  const storedAgent = store.agents.find((a) => a.wallet === input.agent!.wallet);
  const agent = storedAgent ?? input.agent;
  const spentToday = store.spentToday[agent.wallet] ?? 0;
  const maxStoredId = store.escrows.reduce((max, e) => Math.max(max, e.id), 100);
  const nextId = maxStoredId + 1;

  const steps: ExecutionStep[] = [];

  try {
    const policyEval = fystackService.evaluatePolicyAndSign(
      agent,
      input.amount,
      input.qr,
      policy,
      spentToday
    );

    steps.push({
      id: 'policy',
      title: 'Fystack MPC policy evaluation',
      status: policyEval.approved ? 'ok' : 'blocked',
      at: nowUtcTime(),
      detail: policyEval.approved
        ? 'Per-transaction cap, daily velocity and recipient allowlist passed'
        : policyEval.reasons[0],
      payload: {
        wallet_type: policyEval.wallet_type,
        wallet: policyEval.wallet,
        approved: policyEval.approved,
        cosigners: policyEval.cosigners,
        reasons: policyEval.reasons,
      },
    });

    if (!policyEval.approved) {
      const blockedEscrow: EscrowRecord = {
        id: nextId,
        agent: agent.wallet,
        merchant: input.qr,
        amount: input.amount,
        proof: hash32(input.qr + input.amount),
        status: 'Blocked',
        expiresAt: 0,
      };
      store.escrows.unshift(blockedEscrow);

      const blockedResult: TaskDispatchResult = {
        steps,
        phase: 'Blocked',
        violation: policyEval.violation,
      };
      res.json(blockedResult);
      return;
    }

    const proofHash = hash32(`${taskText}:${input.qr}:${input.amount}`);
    const lockRes = await sorobanService.lockTaskEscrow({
      escrowIdHint: nextId,
      owner: policy.treasury,
      agent: agent.wallet,
      merchant: input.qr,
      amountUsdc: input.amount,
      maxCapUsdc: policy.perTx,
      proofHashHex: proofHash,
      durationSecs: 3600,
    });

    const escrow: EscrowRecord = {
      id: lockRes.escrowId,
      agent: agent.wallet,
      merchant: input.qr,
      amount: input.amount,
      proof: proofHash,
      status: 'Escrowed',
      expiresAt: Date.now() + 3_600_000,
    };

    steps.push({
      id: 'escrow',
      title: 'Soroban escrow locked',
      status: 'ok',
      at: nowUtcTime(),
      detail: `lock_task_escrow: #${escrow.id}, ${input.amount.toFixed(2)} USDC`,
      payload: {
        fn: 'lock_task_escrow',
        escrow_id: escrow.id,
        amount_usdc: input.amount,
        proof_hash: proofHash,
        mode: lockRes.mode,
      },
      link: lockRes.explorerUrl,
    });

    const releaseRes = await sorobanService.releaseToMerchant(escrow.id, proofHash);

    steps.push({
      id: 'verify',
      title: 'Deliverable verified',
      status: 'ok',
      at: nowUtcTime(),
      detail: 'Proof hash matches; release_to_merchant executed',
      payload: {
        fn: 'release_to_merchant',
        escrow_id: escrow.id,
        proof_match: true,
        tx_hash: releaseRes.txHash,
      },
    });

    const gaianRes = await gaianService.settleQrPayment({
      qr: input.qr,
      amountUsdc: input.amount,
      escrowId: escrow.id,
      txHash: releaseRes.txHash,
      userId: agent.name,
    });

    steps.push({
      id: 'gaian',
      title: 'Gaian QR settlement',
      status: 'ok',
      at: nowUtcTime(),
      detail: 'parseQr, quote, verifyOrder confirmed local disbursement',
      payload: {
        parseQr: gaianRes.parseQr,
        quote: gaianRes.quote,
        verifyOrder: gaianRes.verifyOrder,
        getOrderStatus: gaianRes.getOrderStatus,
      },
    });

    escrow.status = 'Settled';
    store.escrows.unshift(escrow);
    store.spentToday[agent.wallet] = spentToday + escrow.amount;
    if (storedAgent) {
      storedAgent.balance = Math.max(0, storedAgent.balance - escrow.amount);
    }

    const result: TaskDispatchResult = {
      steps,
      phase: 'Settled',
      escrow,
      local: gaianRes.localFormatted,
      fiat: gaianRes.fiat,
      currency: gaianRes.currency,
    };

    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Task execution failed',
    });
  }
}

app.post('/api/tasks', handleTaskDispatch);
app.post('/api/tasks/dispatch', handleTaskDispatch);

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`AegisAgent backend listening on http://localhost:${port}`);
});
