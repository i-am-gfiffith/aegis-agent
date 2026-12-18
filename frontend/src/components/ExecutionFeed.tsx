import { useState } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { EASE_CURVE, PAST_FEED_STEPS, formatUsd } from '../lib/aegisEngine';
import type { ExecutionStep, PolicyViolation } from '../types/aegis';
import { Accordion, CARD_CLASS } from './ui';

function FeedRow({ step, past = false }: { step: ExecutionStep; past?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <li className="py-4 border-b border-line last:border-0 row-in">
      <div className="flex items-start gap-3">
        <span
          className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
            step.status === 'ok' ? (past ? 'bg-muted' : 'bg-ok') : 'bg-bad'
          }`}
        />
        <div className="flex-1 min-w-0">
          <div className="flex justify-between gap-4">
            <span className="text-sm font-medium">{step.title}</span>
            <span className="num text-xs text-muted">{step.at}</span>
          </div>
          <p className="text-sm text-muted mt-0.5">{step.detail}</p>
          <div className="flex gap-4 mt-2 text-xs text-muted">
            <button
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              className="flex items-center gap-1 hover:text-fg"
            >
              <ChevronRight
                size={12}
                style={{
                  transform: open ? 'rotate(90deg)' : 'none',
                  transition: `transform 200ms ${EASE_CURVE}`,
                }}
              />
              Inspect payload
            </button>
            {step.link && (
              <a
                href={step.link}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 hover:text-fg"
              >
                Stellar Expert <ExternalLink size={12} />
              </a>
            )}
          </div>
          <Accordion open={open}>
            <pre className="num text-xs text-muted bg-hover border border-line rounded-lg p-3 mt-2 overflow-x-auto">
              {JSON.stringify(step.payload, null, 2)}
            </pre>
          </Accordion>
        </div>
      </div>
    </li>
  );
}

interface ExecutionFeedProps {
  steps: ExecutionStep[];
  violation?: PolicyViolation;
}

export function ExecutionFeed({ steps, violation }: ExecutionFeedProps) {
  return (
    <>
      <div className={`${CARD_CLASS} px-6`}>
        <ol>
          {steps.map((step) => (
            <FeedRow key={step.id + step.at} step={step} />
          ))}
          {steps.length === 0 && (
            <li className="text-sm text-muted pt-5 pb-1">
              Run the agent to stream each step of the payment, escrow and settlement.
            </li>
          )}
          <li className="text-xs text-muted pt-5 pb-1">Earlier</li>
          {PAST_FEED_STEPS.map((step) => (
            <FeedRow key={step.id} step={step} past />
          ))}
        </ol>
      </div>

      {violation && (
        <div className="border-l-2 border-red-500 bg-[#171214] rounded-r-lg p-4 text-sm space-y-1 row-in">
          <div className="font-medium">Fystack policy violation</div>
          <div className="text-muted">
            Attempted <span className="num text-fg">{formatUsd(violation.amount)}</span> against a{' '}
            <span className="num text-fg">{formatUsd(violation.limit)}</span> limit
          </div>
          <div className="text-muted">
            Unverified destination: <span className="num text-fg">{violation.destination}</span>
          </div>
          <div className="num text-bad">{violation.cosign}</div>
        </div>
      )}
    </>
  );
}
