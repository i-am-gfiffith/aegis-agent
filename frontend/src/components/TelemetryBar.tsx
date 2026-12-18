interface TelemetryBarProps {
  ledger: number;
}

export function TelemetryBar({ ledger }: TelemetryBarProps) {
  return (
    <div className="max-w-[1120px] mx-auto px-6 pt-4 flex items-center gap-2 text-xs text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-ok" />
      Stellar Horizon Ledger{' '}
      <span key={ledger} className="num text-fg tick">
        #{ledger.toLocaleString('en-US')}
      </span>
    </div>
  );
}
