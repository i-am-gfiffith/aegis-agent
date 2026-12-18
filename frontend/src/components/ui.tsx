import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EASE_CURVE } from '../lib/aegisEngine';

export const CARD_CLASS = 'bg-surface border border-line rounded-xl';
export const INPUT_CLASS =
  'w-full bg-hover border border-line rounded-lg px-3 py-2 text-sm text-fg placeholder:text-muted';
export const BTN_PRIMARY_CLASS =
  'press bg-fg text-bg rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-40';
export const BTN_OUTLINE_CLASS =
  'press border border-line rounded-lg px-3 py-1.5 text-sm text-fg hover:bg-hover';

export function badgeClass(extra: string): string {
  return `inline-block rounded-full px-2 py-0.5 text-xs ${extra}`;
}

export function RollUp({
  value,
  format,
}: {
  value: number;
  format: (val: number) => string;
}) {
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    const startVal = currentRef.current;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / 350);
      const next = startVal + (value - startVal) * (1 - Math.pow(1 - progress, 3));
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return <span className="num">{format(display)}</span>;
}

export function TabBar<T extends string>({
  items,
  value,
  onChange,
  className = '',
  btnClass = '',
}: {
  items: T[];
  value: T;
  onChange: (item: T) => void;
  className?: string;
  btnClass?: string;
}) {
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState({ x: 0, w: 0 });

  useLayoutEffect(() => {
    const update = () => {
      const activeEl = btnRefs.current[value];
      if (activeEl) {
        setIndicator({ x: activeEl.offsetLeft, w: activeEl.offsetWidth });
      }
    };
    update();
    window.addEventListener('resize', update);
    document.fonts?.ready.then(update);
    return () => window.removeEventListener('resize', update);
  }, [value, items]);

  return (
    <div className={`relative flex ${className}`} role="tablist">
      {items.map((item) => (
        <button
          key={item}
          role="tab"
          aria-selected={item === value}
          ref={(el) => {
            btnRefs.current[item] = el;
          }}
          onClick={() => onChange(item)}
          className={`press text-sm ${
            item === value ? 'text-fg' : 'text-muted hover:text-fg'
          } ${btnClass}`}
        >
          {item}
        </button>
      ))}
      <span
        className="absolute bottom-0 left-0 h-px w-px bg-fg origin-left"
        style={{
          transform: `translateX(${indicator.x}px) scaleX(${indicator.w})`,
          transition: `transform 220ms ${EASE_CURVE}`,
        }}
      />
    </div>
  );
}

export function Accordion({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={`acc ${open ? 'open' : ''}`}>
      <div
        className="overflow-hidden min-h-0"
        style={{
          opacity: open ? 1 : 0,
          transition: `opacity 200ms ${EASE_CURVE}`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
