import { STATUS_BADGE_CLASSES } from '../lib/aegisEngine';
import { shortAddress } from '../lib/stellar';
import type { EscrowRecord } from '../types/aegis';
import { BTN_OUTLINE_CLASS, CARD_CLASS, badgeClass } from './ui';

interface EscrowLedgerProps {
  escrows: EscrowRecord[];
  onClawback: (escrow: EscrowRecord) => void;
}

const HEADERS = ['ID', 'Agent MPC', 'Merchant', 'Amount', 'Proof hash', 'Status', ''];

export function EscrowLedger({ escrows, onClawback }: EscrowLedgerProps) {
  return (
    <div className={`${CARD_CLASS} overflow-x-auto`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted border-b border-line">
            {HEADERS.map((heading) => (
              <th key={heading} className="font-normal px-6 py-4">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {escrows.map((escrow) => (
            <tr
              key={`${escrow.id}-${escrow.proof}`}
              className="border-b border-line last:border-0 hover:bg-hover row-in"
            >
              <td className="num px-6 py-4">#{escrow.id}</td>
              <td className="num px-6 py-4">{shortAddress(escrow.agent)}</td>
              <td className="num px-6 py-4">{escrow.merchant}</td>
              <td className="num px-6 py-4">{escrow.amount.toFixed(2)} USDC</td>
              <td className="num px-6 py-4 text-muted">
                {escrow.proof.slice(0, 8)}...{escrow.proof.slice(-6)}
              </td>
              <td className="px-6 py-4">
                <span className={badgeClass(STATUS_BADGE_CLASSES[escrow.status])}>
                  {escrow.status}
                </span>
              </td>
              <td className="px-6 py-4 text-right">
                {escrow.status === 'Escrowed' && escrow.expiresAt < Date.now() && (
                  <button className={BTN_OUTLINE_CLASS} onClick={() => onClawback(escrow)}>
                    Clawback
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
