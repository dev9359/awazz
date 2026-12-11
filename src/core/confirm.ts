/**
 * Confirm logic: decides when a touch on a tile should speak.
 *
 * Pure functions only, so the rules that protect the patient from accidental
 * activation can be unit-tested without a browser.
 */
import type { ConfirmMode } from './types';

export interface ConfirmConfig {
  mode: ConfirmMode;
  /** Double-tap: maximum time between the two taps. */
  windowMs: number;
  /** After a tile speaks, ignore every touch for this long. */
  lockoutMs: number;
  /** Double-tap: a second tap sooner than this is treated as contact bounce. */
  minGapMs: number;
}

export interface ConfirmState {
  armedId: string | null;
  armedAt: number;
  lockedUntil: number;
}

export type ConfirmAction = 'ignore' | 'arm' | 'activate';

export interface TapResult {
  state: ConfirmState;
  action: ConfirmAction;
}

export const MAX_MOVE_PX = 24;
export const MAX_TAP_MS = 1200;
export const DEFAULT_MIN_GAP_MS = 90;

export const initialConfirmState: ConfirmState = { armedId: null, armedAt: 0, lockedUntil: 0 };

function activated(now: number, cfg: ConfirmConfig): ConfirmState {
  return { armedId: null, armedAt: 0, lockedUntil: now + cfg.lockoutMs };
}

/** A completed tap on tile `id` (single and double-tap modes). */
export function applyTap(state: ConfirmState, id: string, now: number, cfg: ConfirmConfig): TapResult {
  if (now < state.lockedUntil) return { state, action: 'ignore' };

  if (cfg.mode === 'single') return { state: activated(now, cfg), action: 'activate' };

  // Hold mode never activates on a tap.
  if (cfg.mode === 'hold') return { state, action: 'ignore' };

  const sameTile = state.armedId === id;
  const elapsed = now - state.armedAt;

  if (sameTile && elapsed <= cfg.windowMs) {
    if (elapsed < cfg.minGapMs) return { state, action: 'ignore' };
    return { state: activated(now, cfg), action: 'activate' };
  }
  return { state: { armedId: id, armedAt: now, lockedUntil: state.lockedUntil }, action: 'arm' };
}

/** The hold on tile `id` has lasted long enough. */
export function applyHoldComplete(state: ConfirmState, now: number, cfg: ConfirmConfig): TapResult {
  if (now < state.lockedUntil) return { state, action: 'ignore' };
  return { state: activated(now, cfg), action: 'activate' };
}

/** Clears an armed tile whose window has passed. */
export function expireArm(state: ConfirmState, now: number, cfg: ConfirmConfig): ConfirmState {
  if (state.armedId !== null && now - state.armedAt > cfg.windowMs) {
    return { ...state, armedId: null, armedAt: 0 };
  }
  return state;
}

export interface Gesture {
  pointerCount: number;
  movedPx: number;
  durationMs: number;
  /** True when a second finger touched the screen at any point of the gesture. */
  multiTouchSeen: boolean;
}

/** A tap must be a single, short, nearly stationary touch. */
export function isValidTap(g: Gesture): boolean {
  return g.pointerCount <= 1 && !g.multiTouchSeen && g.movedPx <= MAX_MOVE_PX && g.durationMs <= MAX_TAP_MS;
}
