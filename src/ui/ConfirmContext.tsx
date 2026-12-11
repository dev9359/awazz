import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_MIN_GAP_MS,
  applyHoldComplete,
  applyTap,
  expireArm,
  initialConfirmState,
  type ConfirmAction,
  type ConfirmConfig,
  type ConfirmState,
} from '../core/confirm';
import type { Settings } from '../core/types';

export interface HandleOptions {
  /** Treat this press as a single tap, whatever the global mode is. */
  single?: boolean;
  /** Use a longer double-tap window (HELP). */
  windowMs?: number;
  /** Ignore the post-speech lockout (HELP). */
  bypassLockout?: boolean;
  /** Shorter pause after tiles that only change the screen. */
  lockoutMs?: number;
}

interface Ctx {
  armedId: string | null;
  mode: Settings['confirmMode'];
  windowMs: number;
  holdMs: number;
  /** Called by a tile when a valid tap or hold completes. */
  handle: (id: string, kind: 'tap' | 'hold', opts?: HandleOptions) => ConfirmAction;
  /** Multi-touch tracking shared by all tiles. */
  activePointers: () => number;
  epoch: () => number;
}

const ConfirmCtx = createContext<Ctx | null>(null);

export function useConfirm(): Ctx {
  const c = useContext(ConfirmCtx);
  if (!c) throw new Error('useConfirm outside ConfirmProvider');
  return c;
}

export function ConfirmProvider({ settings, children }: { settings: Settings; children: ReactNode }) {
  const stateRef = useRef<ConfirmState>(initialConfirmState);
  const [armedId, setArmedId] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const pointers = useRef<Set<number>>(new Set());
  const epochRef = useRef(0);

  const baseCfg: ConfirmConfig = useMemo(
    () => ({
      mode: settings.confirmMode,
      windowMs: settings.doubleWindowMs,
      lockoutMs: settings.lockoutMs,
      minGapMs: DEFAULT_MIN_GAP_MS,
    }),
    [settings.confirmMode, settings.doubleWindowMs, settings.lockoutMs],
  );

  // Track fingers on the whole window so a second finger anywhere cancels a gesture.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      pointers.current.add(e.pointerId);
      if (pointers.current.size >= 2) epochRef.current += 1;
    };
    const up = (e: PointerEvent) => {
      pointers.current.delete(e.pointerId);
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);

  const clearTimer = () => {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
  };

  const handle = useCallback(
    (id: string, kind: 'tap' | 'hold', opts: HandleOptions = {}): ConfirmAction => {
      const now = performance.now();
      const cfg: ConfirmConfig = {
        ...baseCfg,
        mode: opts.single ? 'single' : baseCfg.mode,
        windowMs: opts.windowMs ?? baseCfg.windowMs,
        lockoutMs: opts.lockoutMs ?? baseCfg.lockoutMs,
      };
      // Expire first so a stale armed tile cannot pair with a late tap.
      let state = expireArm(stateRef.current, now, cfg);
      const realLock = state.lockedUntil;
      if (opts.bypassLockout) state = { ...state, lockedUntil: 0 };

      const result = kind === 'hold' ? applyHoldComplete(state, now, cfg) : applyTap(state, id, now, cfg);
      let next = result.state;
      if (opts.bypassLockout) next = { ...next, lockedUntil: Math.max(next.lockedUntil, realLock) };
      stateRef.current = next;

      clearTimer();
      if (result.action === 'arm') {
        setArmedId(next.armedId);
        timer.current = window.setTimeout(() => {
          stateRef.current = expireArm(stateRef.current, performance.now() + 1, cfg);
          setArmedId(stateRef.current.armedId);
        }, cfg.windowMs + 30);
      } else {
        setArmedId(null);
      }
      return result.action;
    },
    [baseCfg],
  );

  // Never leave a timer behind.
  useEffect(() => clearTimer, []);

  const value = useMemo<Ctx>(
    () => ({
      armedId,
      mode: settings.confirmMode,
      windowMs: settings.doubleWindowMs,
      holdMs: settings.holdMs,
      handle,
      activePointers: () => pointers.current.size,
      epoch: () => epochRef.current,
    }),
    [armedId, handle, settings.confirmMode, settings.doubleWindowMs, settings.holdMs],
  );

  return <ConfirmCtx.Provider value={value}>{children}</ConfirmCtx.Provider>;
}
