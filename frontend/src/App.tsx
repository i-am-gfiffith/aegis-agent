import { useEffect, useRef, useState } from 'react';
import { Keypair } from '@stellar/stellar-sdk';
import { AgentSelector, NewAgentModal } from './components/AgentSelector';
import { BridgePipeline } from './components/BridgePipeline';
import { EscrowLedger } from './components/EscrowLedger';
import { ExecutionFeed } from './components/ExecutionFeed';
import { GaianReceipt } from './components/GaianReceipt';
import { Navbar } from './components/Navbar';
import { PolicySettings } from './components/PolicySettings';
import { TaskComposer } from './components/TaskComposer';
import { TelemetryBar } from './components/TelemetryBar';
import {
  INITIAL_AGENTS,
  INITIAL_ESCROWS,
  INITIAL_POLICY,
  INITIAL_SPENT_TODAY,
  hash32,
} from './lib/aegisEngine';
import {
  clawbackEscrow,
  createAgent,
  dispatchAgentTask,
  fetchAgents,
  fetchEscrows,
  fetchPolicy,
  freezeAgent,
  savePolicy,
} from './lib/api';
import { connectWallet, fundTestnetAccount } from './lib/stellar';
import type {
  Agent,
  EscrowRecord,
  ExecutionStep,
  NavTab,
  Phase,
  Policy,
  PresetKey,
  TaskDispatchResult,
  TaskPreset,
} from './types/aegis';

export function App() {
  const [tab, setTab] = useState<NavTab>('Bridge & Agent');
  const [wallet, setWallet] = useState('');
  const [toast, setToast] = useState('');
  const [agents, setAgents] = useState<Agent[]>(INITIAL_AGENTS);
  const [spent, setSpent] = useState<number[]>(INITIAL_SPENT_TODAY);
  const [agentIdx, setAgentIdx] = useState(0);
  const [newAgentOpen, setNewAgentOpen] = useState(false);

  const [policy, setPolicy] = useState<Policy>(INITIAL_POLICY);
  const [policySaved, setPolicySaved] = useState(false);

  const [preset, setPreset] = useState<PresetKey>('gaian');
  const [task, setTask] = useState('');
  const [qr, setQr] = useState('qr_vn_merchant_01');
  const [amount, setAmount] = useState(35);

  const [steps, setSteps] = useState<ExecutionStep[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TaskDispatchResult | null>(null);
  const [phase, setPhase] = useState<Phase>('Idle');
  const [escrows, setEscrows] = useState<EscrowRecord[]>(INITIAL_ESCROWS);
  const [ledger, setLedger] = useState(54892104);
  const toastTimerRef = useRef<number | null>(null);

  const currentAgent = agents[agentIdx] ?? agents[0];

  const notify = (message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 3000);
  };

  const runSafely = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Something went wrong');
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setLedger((n) => n + 1), 5000);
    return () => {
      window.clearInterval(timer);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrateFromBackend() {
      const [agentsData, remotePolicy, remoteEscrows] = await Promise.all([
        fetchAgents(),
        fetchPolicy(),
        fetchEscrows(),
      ]);
      if (!active) return;

      if (agentsData && agentsData.agents.length > 0) {
        setAgents(agentsData.agents);
        setSpent(agentsData.agents.map((a) => agentsData.spentToday[a.wallet] ?? 0));
        setAgentIdx((idx) => (idx < agentsData.agents.length ? idx : 0));
      }
      if (remotePolicy) {
        setPolicy(remotePolicy);
      }
      if (remoteEscrows) {
        setEscrows(remoteEscrows);
      }
    }

    void hydrateFromBackend();
    return () => {
      active = false;
    };
  }, []);

  const nextEscrowId = (escrows.length ? Math.max(...escrows.map((e) => e.id)) : 100) + 1;

  const handleRunAgent = () =>
    runSafely(async () => {
      setBusy(true);
      setSteps([]);
      setResult(null);
      setPhase('Idle');

      try {
        const res = await dispatchAgentTask(
          {
            task: task || 'Pay Gaian QR invoice',
            amount,
            qr,
            agent: currentAgent,
            policy,
            spentToday: spent[agentIdx],
            nextId: nextEscrowId,
          },
          setSteps
        );

        setResult(res);
        setPhase(res.phase);

        if (res.escrow) {
          const settledEscrow = res.escrow;
          setEscrows((prev) => [settledEscrow, ...prev]);
          setSpent((prev) =>
            prev.map((val, idx) => (idx === agentIdx ? val + settledEscrow.amount : val))
          );
          setAgents((prev) =>
            prev.map((a, idx) =>
              idx === agentIdx ? { ...a, balance: Math.max(0, a.balance - settledEscrow.amount) } : a
            )
          );
        } else {
          setEscrows((prev) => [
            {
              id: nextEscrowId,
              agent: currentAgent.wallet,
              merchant: qr,
              amount,
              proof: hash32(qr + amount),
              status: 'Blocked',
              expiresAt: 0,
            },
            ...prev,
          ]);
        }
      } finally {
        setBusy(false);
      }
    });

  const handleSelectPreset = (selected: TaskPreset) => {
    setPreset(selected.key);
    setTask(selected.task);
    setAmount(selected.amount);
    setQr(selected.qr);
  };

  const handleSavePolicy = () =>
    runSafely(async () => {
      await savePolicy(policy);
      setPolicySaved(true);
      window.setTimeout(() => setPolicySaved(false), 2000);
    });

  const handleToggleFreeze = () =>
    runSafely(async () => {
      const nextFrozen = !currentAgent.frozen;
      const res = await freezeAgent(currentAgent.wallet, nextFrozen);
      setAgents((prev) =>
        prev.map((a, idx) =>
          idx === agentIdx ? (res.agent ?? { ...a, frozen: nextFrozen }) : a
        )
      );
    });

  const handleClawback = (target: EscrowRecord) =>
    runSafely(async () => {
      const res = await clawbackEscrow(target.id);
      setEscrows((prev) =>
        prev.map((item) =>
          item === target ? (res.escrow ?? { ...item, status: 'Expired' }) : item
        )
      );
    });

  const handleCreateAgent = async (name: string) => {
    try {
      if (agents.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`Agent "${name}" already exists`);
      }

      const remoteAgent = await createAgent(name);
      const created: Agent = remoteAgent ?? {
        name,
        wallet: Keypair.random().publicKey(),
        threshold: '2-of-3 Threshold',
        balance: 0,
        frozen: false,
      };

      setAgents((prev) => {
        const next = [...prev, created];
        setAgentIdx(next.length - 1);
        return next;
      });
      setSpent((prev) => [...prev, 0]);
      setNewAgentOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create agent');
    }
  };

  const explorerLink = steps.find((s) => s.link)?.link;

  return (
    <div className="min-h-screen">
      <Navbar
        activeTab={tab}
        onTabChange={setTab}
        wallet={wallet}
        onFundTestnet={() =>
          runSafely(async () => {
            await fundTestnetAccount(wallet);
            notify('Testnet account funded');
          })
        }
        onConnectWallet={() =>
          runSafely(async () => {
            const addr = await connectWallet();
            setWallet(addr);
          })
        }
      />

      <TelemetryBar ledger={ledger} />

      <main className="max-w-[1120px] mx-auto px-6 py-6">
        {tab === 'Bridge & Agent' && (
          <div className="grid gap-6 lg:grid-cols-[60fr_40fr]">
            <div className="space-y-6 min-w-0">
              <AgentSelector
                agents={agents}
                activeIndex={agentIdx}
                spentToday={spent[agentIdx]}
                perTxCap={policy.perTx}
                dailyLimit={policy.daily}
                onSelectAgent={setAgentIdx}
                onToggleFreeze={handleToggleFreeze}
                onOpenNewAgent={() => setNewAgentOpen(true)}
              />

              <TaskComposer
                selectedPreset={preset}
                task={task}
                qr={qr}
                amount={amount}
                busy={busy}
                onSelectPreset={handleSelectPreset}
                onTaskChange={setTask}
                onQrChange={setQr}
                onAmountChange={setAmount}
                onRun={handleRunAgent}
              />

              <ExecutionFeed steps={steps} violation={result?.violation} />
            </div>

            <div className="space-y-6 h-fit min-w-0">
              <BridgePipeline steps={steps} busy={busy} phase={phase} />

              <GaianReceipt
                phase={phase}
                qr={qr}
                amount={amount}
                fiat={result?.fiat}
                currency={result?.currency}
                escrow={result?.escrow}
                sweepThreshold={policy.sweep}
                explorerLink={explorerLink}
              />
            </div>
          </div>
        )}

        {tab === 'Escrows' && (
          <EscrowLedger escrows={escrows} onClawback={handleClawback} />
        )}

        {tab === 'Policies' && (
          <PolicySettings
            policy={policy}
            savedNotice={policySaved}
            onChange={setPolicy}
            onSubmit={handleSavePolicy}
          />
        )}
      </main>

      {newAgentOpen && (
        <NewAgentModal
          onClose={() => setNewAgentOpen(false)}
          onCreate={handleCreateAgent}
        />
      )}

      {toast && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-surface border border-line rounded-lg px-4 py-2 text-sm row-in"
          role="status"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
