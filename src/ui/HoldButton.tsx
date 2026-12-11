import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

interface Props {
  ms: number;
  onDone: () => void;
  className?: string;
  ariaLabel: string;
  children: ReactNode;
}

/** A button that fires only after being held for `ms`. Used for 'I am here' and the settings gate. */
export function HoldButton({ ms, onDone, className, ariaLabel, children }: Props) {
  const timer = useRef<number | undefined>(undefined);
  const [holding, setHolding] = useState(false);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setHolding(false);
  };
  useEffect(() => cancel, []);

  return (
    <button
      type="button"
      className={`hold-btn ${className ?? ''}${holding ? ' holding' : ''}`}
      style={{ '--hold-ms': `${ms}ms` } as CSSProperties}
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        setHolding(true);
        timer.current = window.setTimeout(() => {
          cancel();
          onDone();
        }, ms);
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
      {holding ? <span className="hold-fill" /> : null}
    </button>
  );
}
