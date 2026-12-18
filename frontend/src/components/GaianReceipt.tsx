import type { ReactElement } from 'react';
import { ExternalLink } from 'lucide-react';
import { EASE_CURVE, STATUS_BADGE_CLASSES, hash32 } from '../lib/aegisEngine';
import type { EscrowRecord, Phase } from '../types/aegis';
import { CARD_CLASS, RollUp, badgeClass } from './ui';

function QrMatrix({ value }: { value: string }) {
  const hash = hash32(value);
  const cells: ReactElement[] = [];

  const isFinder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= 14 && y < 7) || (x < 7 && y >= 14);

  const finderCell = (x: number, y: number) => {
    const lx = x >= 14 ? x - 14 : x;
    const ly = y >= 14 ? y - 14 : y;
    return (
      lx === 0 ||
      lx === 6 ||
      ly === 0 ||
      ly === 6 ||
      (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4)
    );
  };

  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const filled = isFinder(x, y)
        ? finderCell(x, y)
        : parseInt(hash[(x * 7 + y * 13) % hash.length], 16) % 2 === 0 && (x + y) % 3 !== 0;
      if (filled) {
        cells.push(
          <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#F4F4F5" />
        );
      }
    }
  }

  return (
    <svg
      width="120"
      height="120"
      viewBox="-1 -1 23 23"
      shapeRendering="crispEdges"
      aria-label="Merchant QR"
    >
      {cells}
    </svg>
  );
}

interface GaianReceiptProps {
  phase: Phase;
  qr: string;
  amount: number;
  fiat?: number;
  currency?: string;
  escrow?: EscrowRecord;
  sweepThreshold: number;
  explorerLink?: string;
}

export function GaianReceipt({
  phase,
  qr,
  amount,
  fiat,
  currency,
  escrow,
  sweepThreshold,
  explorerLink,
}: GaianReceiptProps) {
  const settled = phase === 'Settled';
  const phaseLabel =
    phase === 'Idle'
      ? 'Idle'
      : phase === 'Escrowed'
        ? 'Escrowed on Soroban'
        : phase === 'Settled'
          ? 'Settled via Gaian'
          : 'Blocked by Policy';

  const formatLocalFiat = (val: number) => {
    if (val < 0.005) return '-';
    const digits = currency === 'VND' ? 0 : 2;
    return `${val.toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })} ${currency ?? ''}`;
  };

  return (
    <aside className={`${CARD_CLASS} p-6`}>
      <div className="flex justify-between items-center mb-6">
        <span className="text-sm font-medium">Settlement</span>
        <span className={badgeClass(STATUS_BADGE_CLASSES[phase])}>{phaseLabel}</span>
      </div>

      <div className="flex justify-center mb-6">
        <div
          key={settled ? 'on' : 'off'}
          className={`relative overflow-hidden h-[120px] w-[120px] ${settled ? 'settle' : ''}`}
          style={{ opacity: settled ? 1 : 0.3 }}
        >
          <QrMatrix value={qr} />
          {settled && (
            <div
              className="absolute left-0 top-0 h-px w-full bg-fg"
              style={{ animation: `scan 700ms ${EASE_CURVE} 1 both` }}
            />
          )}
        </div>
      </div>

      <dl className="text-sm">
        <div className="flex justify-between py-2 border-b border-line">
          <dt className="text-muted">Amount</dt>
          <dd className="num">
            <RollUp
              value={phase === 'Idle' ? 0 : amount}
              format={(val) => (val < 0.005 ? '-' : `${val.toFixed(2)} USDC`)}
            />
          </dd>
        </div>

        <div className="flex justify-between py-2 border-b border-line">
          <dt className="text-muted">Local settlement</dt>
          <dd>
            <RollUp value={settled ? (fiat ?? 0) : 0} format={formatLocalFiat} />
          </dd>
        </div>

        <div className="flex justify-between py-2 border-b border-line">
          <dt className="text-muted">Soroban escrow ID</dt>
          <dd
            key={escrow?.id ?? 'x'}
            className={`num ${escrow ? 'settle' : ''}`}
          >
            {escrow ? `#${escrow.id}` : '-'}
          </dd>
        </div>

        <div className="flex justify-between py-2 border-b border-line">
          <dt className="text-muted">Fystack sweep rule</dt>
          <dd className="num">Auto-sweep &gt; ${sweepThreshold}</dd>
        </div>

        <div className="flex justify-between py-2">
          <dt className="text-muted">Explorer receipt</dt>
          <dd>
            {explorerLink ? (
              <a
                className="inline-flex items-center gap-1 hover:underline settle"
                href={explorerLink}
                target="_blank"
                rel="noreferrer"
              >
                View on Stellar Expert <ExternalLink size={12} />
              </a>
            ) : (
              <span className="text-muted">-</span>
            )}
          </dd>
        </div>
      </dl>
    </aside>
  );
}
