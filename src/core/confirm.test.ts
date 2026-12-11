import { describe, expect, it } from 'vitest';
import {
  applyHoldComplete,
  applyTap,
  expireArm,
  initialConfirmState,
  isValidTap,
  type ConfirmConfig,
} from './confirm';

const double: ConfirmConfig = { mode: 'double', windowMs: 1500, lockoutMs: 1200, minGapMs: 90 };

describe('double-tap', () => {
  it('first tap arms, second tap on the same tile activates', () => {
    const a = applyTap(initialConfirmState, 'water', 1000, double);
    expect(a.action).toBe('arm');
    const b = applyTap(a.state, 'water', 1400, double);
    expect(b.action).toBe('activate');
  });

  it('a tap on a different tile re-arms instead of activating', () => {
    const a = applyTap(initialConfirmState, 'water', 1000, double);
    const b = applyTap(a.state, 'tea', 1300, double);
    expect(b.action).toBe('arm');
    expect(b.state.armedId).toBe('tea');
  });

  it('a second tap after the window arms again', () => {
    const a = applyTap(initialConfirmState, 'water', 1000, double);
    const b = applyTap(a.state, 'water', 1000 + 1501, double);
    expect(b.action).toBe('arm');
  });

  it('a second tap exactly at the window edge still activates', () => {
    const a = applyTap(initialConfirmState, 'water', 1000, double);
    expect(applyTap(a.state, 'water', 2500, double).action).toBe('activate');
  });

  it('ignores contact bounce: a second tap inside the minimum gap', () => {
    const a = applyTap(initialConfirmState, 'water', 1000, double);
    const b = applyTap(a.state, 'water', 1040, double);
    expect(b.action).toBe('ignore');
    expect(b.state.armedId).toBe('water');
  });

  it('locks every tile after activation, then accepts taps again', () => {
    let s = applyTap(initialConfirmState, 'water', 1000, double).state;
    const act = applyTap(s, 'water', 1300, double);
    expect(act.action).toBe('activate');
    s = act.state;
    expect(applyTap(s, 'water', 1900, double).action).toBe('ignore');
    expect(applyTap(s, 'tea', 2400, double).action).toBe('ignore');
    expect(applyTap(s, 'tea', 2501, double).action).toBe('arm');
  });

  it('one double-tap can never speak twice', () => {
    let s = applyTap(initialConfirmState, 'water', 1000, double).state;
    const act = applyTap(s, 'water', 1300, double);
    s = act.state;
    // Two more quick taps right after speaking are swallowed by the lockout.
    expect(applyTap(s, 'water', 1350, double).action).toBe('ignore');
    expect(applyTap(s, 'water', 1450, double).action).toBe('ignore');
  });

  it('expireArm clears a stale armed tile only after the window', () => {
    const s = applyTap(initialConfirmState, 'water', 1000, double).state;
    expect(expireArm(s, 2000, double).armedId).toBe('water');
    expect(expireArm(s, 2501, double).armedId).toBeNull();
  });
});

describe('single and hold modes', () => {
  it('single tap activates immediately', () => {
    const cfg: ConfirmConfig = { ...double, mode: 'single' };
    expect(applyTap(initialConfirmState, 'water', 1000, cfg).action).toBe('activate');
  });

  it('hold mode ignores plain taps and activates on hold complete', () => {
    const cfg: ConfirmConfig = { ...double, mode: 'hold' };
    expect(applyTap(initialConfirmState, 'water', 1000, cfg).action).toBe('ignore');
    expect(applyHoldComplete(initialConfirmState, 1000, cfg).action).toBe('activate');
  });

  it('hold respects the lockout', () => {
    const cfg: ConfirmConfig = { ...double, mode: 'hold' };
    const s = applyHoldComplete(initialConfirmState, 1000, cfg).state;
    expect(applyHoldComplete(s, 1500, cfg).action).toBe('ignore');
    expect(applyHoldComplete(s, 2300, cfg).action).toBe('activate');
  });
});

describe('gesture validity', () => {
  const ok = { pointerCount: 1, movedPx: 4, durationMs: 120, multiTouchSeen: false };
  it('accepts a short, still, single touch', () => {
    expect(isValidTap(ok)).toBe(true);
  });
  it('rejects two fingers', () => {
    expect(isValidTap({ ...ok, pointerCount: 2 })).toBe(false);
    expect(isValidTap({ ...ok, multiTouchSeen: true })).toBe(false);
  });
  it('rejects a drag', () => {
    expect(isValidTap({ ...ok, movedPx: 40 })).toBe(false);
  });
  it('rejects a long resting touch (palm)', () => {
    expect(isValidTap({ ...ok, durationMs: 3000 })).toBe(false);
  });
  it('does not reject a large contact: only the listed rules apply', () => {
    expect(isValidTap({ ...ok, movedPx: 24, durationMs: 1200 })).toBe(true);
  });
});
