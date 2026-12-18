import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { formatUsd } from '../lib/aegisEngine';
import { shortAddress } from '../lib/stellar';
import type { Agent } from '../types/aegis';
import {
  BTN_OUTLINE_CLASS,
  BTN_PRIMARY_CLASS,
  CARD_CLASS,
  INPUT_CLASS,
  RollUp,
  TabBar,
} from './ui';

interface AgentSelectorProps {
  agents: Agent[];
  activeIndex: number;
  spentToday: number;
  perTxCap: number;
  dailyLimit: number;
  onSelectAgent: (index: number) => void;
  onToggleFreeze: () => void;
  onOpenNewAgent: () => void;
}

export function AgentSelector({
  agents,
  activeIndex,
  spentToday,
  perTxCap,
  dailyLimit,
  onSelectAgent,
  onToggleFreeze,
  onOpenNewAgent,
}: AgentSelectorProps) {
  const agent = agents[activeIndex];
  const agentNames = agents.map((a) => a.name);
  const spendRatio = dailyLimit > 0 ? Math.min(1, spentToday / dailyLimit) : 0;

  return (
    <div className={`${CARD_CLASS} px-4 pt-3 pb-4 space-y-3`}>
      <TabBar
        items={agentNames}
        value={agent.name}
        onChange={(name) => onSelectAgent(agentNames.indexOf(name))}
        className="gap-5"
        btnClass="pb-2"
      />

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <div>
          <div className="text-xs text-muted">Fystack MPC wallet</div>
          <span className="num">{shortAddress(agent.wallet)}</span>{' '}
          <span className="text-muted">{agent.threshold}</span>
        </div>

        <div>
          <div className="text-xs text-muted">USDC balance</div>
          <RollUp value={agent.balance} format={formatUsd} />
        </div>

        <div>
          <div className="text-xs text-muted">Spend cap</div>
          <span className="num">{formatUsd(perTxCap)} / tx</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            role="switch"
            aria-checked={agent.frozen}
            onClick={onToggleFreeze}
            className={BTN_OUTLINE_CLASS}
          >
            {agent.frozen ? 'Unfreeze' : 'Freeze'}
          </button>
          <button
            className={`${BTN_OUTLINE_CLASS} flex items-center gap-1`}
            onClick={onOpenNewAgent}
          >
            <Plus size={14} />
            New agent
          </button>
        </div>
      </div>

      <div>
        <div className="flex justify-between text-xs text-muted mb-1.5">
          <span>Daily spend</span>
          <span>
            <RollUp value={spentToday} format={formatUsd} /> /{' '}
            <span className="num">{formatUsd(dailyLimit)}</span>
          </span>
        </div>
        <div className="h-1 bg-hover rounded-full overflow-hidden">
          <div
            className={`h-full w-full origin-left rounded-full ${
              spendRatio > 0.8 ? 'bg-warn' : 'bg-fg'
            }`}
            style={{
              transform: `scaleX(${spendRatio})`,
              transition: 'transform 260ms cubic-bezier(0.16,1,0.3,1)',
            }}
          />
        </div>
      </div>
    </div>
  );
}

interface NewAgentModalProps {
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export function NewAgentModal({ onClose, onCreate }: NewAgentModalProps) {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(trimmed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-bg/80 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className={`${CARD_CLASS} w-full max-w-sm p-6 space-y-4`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center">
          <span className="font-medium">New agent</span>
          <button onClick={onClose} aria-label="Close">
            <X size={16} className="text-muted" />
          </button>
        </div>

        <input
          className={INPUT_CLASS}
          placeholder="Agent name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void handleSubmit();
            }
          }}
          autoFocus
        />

        <p className="text-xs text-muted">
          A 2-of-3 Fystack MPC wallet is created with a $0.00 starting balance.
        </p>

        <button
          className={`${BTN_PRIMARY_CLASS} w-full`}
          disabled={!name.trim() || submitting}
          onClick={() => void handleSubmit()}
        >
          {submitting ? 'Creating...' : 'Create agent'}
        </button>
      </div>
    </div>
  );
}
