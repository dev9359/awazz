import { useCallback, useEffect, useRef } from 'react';
import { tick as beep } from '../core/alarm';
import { buzz } from '../core/device';
import { buildGroups, highlight, initialScan, press, tick, type ScanState } from '../core/scan';
import { activateTarget, elementOf, measureTargets } from '../core/scanRegistry';

interface Props {
  enabled: boolean;
  intervalMs: number;
  sound: boolean;
}

/**
 * Switch scanning. A highlight moves over the tiles on its own; one tap anywhere (above the
 * footer) picks what is lit. The catch layer swallows touches so nothing underneath is hit by accident.
 */
export function Scanner({ enabled, intervalMs, sound }: Props) {
  const state = useRef<ScanState>(initialScan);
  const groups = useRef<string[][]>([]);
  const painted = useRef<HTMLElement[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const stepRef = useRef<() => void>(() => undefined);

  const clear = () => {
    for (const el of painted.current) el.removeAttribute('data-scan');
    painted.current = [];
  };

  const paint = useCallback(() => {
    clear();
    const h = highlight(state.current, groups.current);
    for (const id of h.rowIds) {
      const el = elementOf(id);
      if (el) {
        el.setAttribute('data-scan', 'row');
        painted.current.push(el);
      }
    }
    if (h.itemId) {
      const el = elementOf(h.itemId);
      if (el) {
        el.setAttribute('data-scan', 'item');
        painted.current.push(el);
      }
    }
  }, []);

  const refresh = useCallback(() => {
    groups.current = buildGroups(measureTargets());
  }, []);

  /** Starts the clock again, so whatever is lit now stays lit for a whole step. */
  const restart = useCallback(
    (ms: number) => {
      window.clearInterval(timer.current);
      timer.current = window.setInterval(() => stepRef.current(), ms);
    },
    [],
  );

  useEffect(() => {
    if (!enabled) return;
    state.current = initialScan;
    stepRef.current = () => {
      refresh();
      state.current = tick(state.current, groups.current);
      paint();
      if (sound) beep('arm');
    };
    refresh();
    paint();
    restart(intervalMs);
    // The screen changes after a pick (new page, new keys): measure again.
    const root = document.querySelector('.app') ?? document.body;
    const observer = new MutationObserver(() => {
      refresh();
      paint();
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      window.clearInterval(timer.current);
      observer.disconnect();
      clear();
      state.current = initialScan;
    };
  }, [enabled, intervalMs, sound, paint, refresh, restart]);

  if (!enabled) return null;

  return (
    <div
      className="scan-catch"
      data-testid="scan-catch"
      onPointerDown={(e) => {
        if (!e.isPrimary) return;
        e.preventDefault();
        refresh();
        const r = press(state.current, groups.current, performance.now());
        const moved = r.state !== state.current;
        state.current = r.state;
        if (moved) restart(intervalMs);
        if (r.pick) {
          buzz(30);
          activateTarget(r.pick);
        }
        paint();
      }}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}
