import { TASK_PRESETS } from '../lib/aegisEngine';
import type { PresetKey, TaskPreset } from '../types/aegis';
import { BTN_PRIMARY_CLASS, CARD_CLASS, INPUT_CLASS } from './ui';

interface TaskComposerProps {
  selectedPreset: PresetKey;
  task: string;
  qr: string;
  amount: number;
  busy: boolean;
  onSelectPreset: (preset: TaskPreset) => void;
  onTaskChange: (value: string) => void;
  onQrChange: (value: string) => void;
  onAmountChange: (value: number) => void;
  onRun: () => void;
}

export function TaskComposer({
  selectedPreset,
  task,
  qr,
  amount,
  busy,
  onSelectPreset,
  onTaskChange,
  onQrChange,
  onAmountChange,
  onRun,
}: TaskComposerProps) {
  return (
    <div className={`${CARD_CLASS} p-6 space-y-4`}>
      <div className="grid sm:grid-cols-3 gap-3">
        {TASK_PRESETS.map((preset) => (
          <button
            key={preset.key}
            onClick={() => onSelectPreset(preset)}
            className={`press text-left rounded-lg border px-3 py-3 ${
              selectedPreset === preset.key
                ? 'border-muted bg-hover'
                : 'border-line hover:bg-hover'
            }`}
          >
            <div className="text-sm">{preset.title}</div>
            <div className="num text-xs text-muted mt-1">{preset.sub}</div>
          </button>
        ))}
      </div>

      <textarea
        rows={2}
        className={INPUT_CLASS}
        placeholder="Describe a task for the agent"
        value={task}
        onChange={(e) => onTaskChange(e.target.value)}
      />

      <div className="flex gap-3">
        <input
          className={`${INPUT_CLASS} num`}
          placeholder="Gaian QR string"
          value={qr}
          onChange={(e) => onQrChange(e.target.value)}
        />
        <input
          className={`${INPUT_CLASS} num w-28`}
          type="number"
          min={0}
          step="0.01"
          value={amount}
          onChange={(e) => onAmountChange(Number(e.target.value))}
          aria-label="Amount in USDC"
        />
        <button
          className={`${BTN_PRIMARY_CLASS} whitespace-nowrap`}
          disabled={busy}
          onClick={onRun}
        >
          {busy ? 'Running' : 'Run agent'}
        </button>
      </div>
    </div>
  );
}
