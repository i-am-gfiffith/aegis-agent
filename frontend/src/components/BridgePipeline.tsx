import { EASE_CURVE, PIPELINE_NODES } from '../lib/aegisEngine';
import type { ExecutionStep, Phase } from '../types/aegis';
import { CARD_CLASS } from './ui';

const NODE_HEIGHT = 44;
const NODE_GAP = 40;

interface BridgePipelineProps {
  steps: ExecutionStep[];
  busy: boolean;
  phase: Phase;
}

export function BridgePipeline({ steps, busy, phase }: BridgePipelineProps) {
  const isNodeDone = (index: number) =>
    steps.some((step) => step.id === PIPELINE_NODES[index].id && step.status === 'ok');

  const blocked = phase === 'Blocked';
  const activeIndex =
    busy && !blocked ? PIPELINE_NODES.findIndex((_, i) => !isNodeDone(i)) : -1;
  const totalHeight =
    PIPELINE_NODES.length * NODE_HEIGHT + (PIPELINE_NODES.length - 1) * NODE_GAP;

  return (
    <div className={`${CARD_CLASS} p-6`}>
      <div className="text-sm font-medium mb-5">Bridge flow</div>
      <svg
        viewBox={`-2 -2 324 ${totalHeight + 4}`}
        className="w-full"
        role="img"
        aria-label="Payment pipeline"
      >
        {PIPELINE_NODES.slice(0, -1).map((_, idx) => {
          const yStart = (idx + 1) * NODE_HEIGHT + idx * NODE_GAP;
          const d = `M160 ${yStart} V${yStart + NODE_GAP}`;
          const nextDone = isNodeDone(idx + 1);
          const traveling = isNodeDone(idx) && activeIndex === idx + 1;

          return (
            <g key={idx}>
              <path d={d} stroke="#22252A" strokeWidth="1" fill="none" />
              <path
                d={d}
                pathLength={100}
                stroke="#10B981"
                strokeWidth="1.5"
                fill="none"
                strokeDasharray="100"
                style={{
                  strokeDashoffset: nextDone ? 0 : 100,
                  transition: `stroke-dashoffset 260ms ${EASE_CURVE}`,
                }}
              />
              {traveling && (
                <path
                  d={d}
                  pathLength={100}
                  stroke="#F4F4F5"
                  strokeWidth="1.5"
                  fill="none"
                  strokeDasharray="30 100"
                  className="pulse"
                />
              )}
            </g>
          );
        })}

        {PIPELINE_NODES.map((node, idx) => {
          const y = idx * (NODE_HEIGHT + NODE_GAP);
          const done = isNodeDone(idx);
          const failed = blocked && idx === 0;
          const active = activeIndex === idx;
          const strokeColor = failed
            ? '#EF4444'
            : done
              ? '#10B981'
              : active
                ? '#F4F4F5'
                : '#22252A';

          return (
            <g key={node.id} className={failed ? 'node shake' : 'node'}>
              {active && (
                <rect
                  x="0"
                  y={y}
                  width="320"
                  height={NODE_HEIGHT}
                  rx="10"
                  fill="none"
                  stroke="#F4F4F5"
                  strokeWidth="1"
                  className="node ring"
                />
              )}
              <rect
                x="0"
                y={y}
                width="320"
                height={NODE_HEIGHT}
                rx="10"
                fill="#181A1F"
                stroke={strokeColor}
                strokeWidth="1"
                style={{ transition: `stroke 220ms ${EASE_CURVE}` }}
              />
              <text
                x="16"
                y={y + 19}
                fill="#F4F4F5"
                fontSize="13"
                fontFamily="Inter, sans-serif"
              >
                {node.label}
              </text>
              <text
                x="16"
                y={y + 34}
                fill="#71717A"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {node.sub}
              </text>
              <circle
                cx="296"
                cy={y + NODE_HEIGHT / 2}
                r="8"
                fill="none"
                stroke="#22252A"
                strokeWidth="1"
                opacity={done || failed ? 0 : 1}
              />
              <path
                d={`M291.5 ${y + 22} l3.2 3.2 l6 -6.4`}
                pathLength={1}
                fill="none"
                stroke="#10B981"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="1"
                style={{
                  strokeDashoffset: done ? 0 : 1,
                  transition: `stroke-dashoffset 260ms ${EASE_CURVE}`,
                }}
              />
              <path
                d={`M292 ${y + 18} l8 8 M300 ${y + 18} l-8 8`}
                pathLength={1}
                fill="none"
                stroke="#EF4444"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeDasharray="1"
                style={{
                  strokeDashoffset: failed ? 0 : 1,
                  transition: `stroke-dashoffset 260ms ${EASE_CURVE}`,
                }}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
