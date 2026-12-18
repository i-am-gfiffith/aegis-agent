import { EASE_CURVE } from '../lib/aegisEngine';
import type { Policy } from '../types/aegis';
import { BTN_PRIMARY_CLASS, INPUT_CLASS } from './ui';

interface PolicySettingsProps {
  policy: Policy;
  savedNotice: boolean;
  onChange: (policy: Policy) => void;
  onSubmit: () => void;
}

const NUMERIC_FIELDS: Array<[string, 'perTx' | 'daily' | 'sweep']> = [
  ['Single-transaction spend cap (USDC)', 'perTx'],
  ['Daily velocity limit (USDC)', 'daily'],
  ['Fystack auto-sweep threshold (USDC)', 'sweep'],
];

export function PolicySettings({
  policy,
  savedNotice,
  onChange,
  onSubmit,
}: PolicySettingsProps) {
  return (
    <form
      className="max-w-[640px] space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {NUMERIC_FIELDS.map(([label, key]) => (
        <label key={key} className="block">
          <span className="text-sm text-muted">{label}</span>
          <input
            type="number"
            min={0}
            className={`${INPUT_CLASS} num mt-2`}
            value={policy[key]}
            onChange={(e) => onChange({ ...policy, [key]: Number(e.target.value) })}
          />
        </label>
      ))}

      <label className="block">
        <span className="text-sm text-muted">Sweep destination treasury address</span>
        <input
          className={`${INPUT_CLASS} num mt-2`}
          value={policy.treasury}
          onChange={(e) => onChange({ ...policy, treasury: e.target.value })}
        />
      </label>

      <label className="block">
        <span className="text-sm text-muted">Whitelisted Gaian merchant IDs (one per line)</span>
        <textarea
          rows={4}
          className={`${INPUT_CLASS} num mt-2`}
          value={policy.merchants.join('\n')}
          onChange={(e) =>
            onChange({
              ...policy,
              merchants: e.target.value
                .split('\n')
                .map((m) => m.trim())
                .filter(Boolean),
            })
          }
        />
      </label>

      <div className="flex items-center gap-3">
        <button className={BTN_PRIMARY_CLASS} type="submit">
          Save policy
        </button>
        <span
          className="text-sm text-ok"
          style={{
            opacity: savedNotice ? 1 : 0,
            transition: `opacity 200ms ${EASE_CURVE}`,
          }}
        >
          Policy saved
        </span>
      </div>
    </form>
  );
}
