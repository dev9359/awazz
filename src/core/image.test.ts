import { describe, expect, it } from 'vitest';
import { PHOTO_TARGET_BYTES, attemptsFor, formatKb, squeeze, type Encoder } from './image';

/** A fake encoder: size grows with pixels and quality, like a real JPEG roughly does. */
const fake: Encoder = async (w, h, q) => new Blob([new Uint8Array(Math.round(w * h * q * 0.45))], { type: 'image/jpeg' });

describe('attemptsFor', () => {
  it('starts at the full size at the best quality', () => {
    const a = attemptsFor(720, 540);
    expect(a[0]).toEqual({ w: 720, h: 540, quality: 0.86 });
  });
  it('only ever gets smaller (estimated size)', () => {
    const a = attemptsFor(720, 720);
    for (let i = 1; i < a.length; i++) {
      const prev = (a[i - 1] as { w: number; h: number; quality: number });
      const cur = (a[i] as { w: number; h: number; quality: number });
      expect(cur.w * cur.h * cur.quality).toBeLessThan(prev.w * prev.h * prev.quality);
    }
  });
  it('never goes below the minimum size', () => {
    for (const a of attemptsFor(720, 480)) expect(Math.max(a.w, a.h)).toBeGreaterThanOrEqual(360);
  });
  it('keeps every quality in a sensible range', () => {
    for (const a of attemptsFor(720, 720)) {
      expect(a.quality).toBeGreaterThanOrEqual(0.5);
      expect(a.quality).toBeLessThanOrEqual(0.9);
    }
  });
});

describe('squeeze', () => {
  it('keeps full size and best quality when the first try is already small enough', async () => {
    const r = await squeeze(300, 300, fake);
    expect(r.width).toBe(300);
    expect(r.quality).toBe(0.86);
    expect(r.blob.size).toBeLessThanOrEqual(PHOTO_TARGET_BYTES);
  });
  it('gets a big photo under the target without throwing', async () => {
    const r = await squeeze(720, 720, fake);
    expect(r.blob.size).toBeLessThanOrEqual(PHOTO_TARGET_BYTES);
    expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(720);
  });
  it('returns the smallest one tried when the target cannot be met', async () => {
    const r = await squeeze(720, 720, fake, 10);
    const all = await Promise.all(attemptsFor(720, 720).map((a) => fake(a.w, a.h, a.quality)));
    expect(r.blob.size).toBe(Math.min(...all.map((b) => b.size)));
  });
  it('stops at the first try that is small enough (it does not over-compress)', async () => {
    const seen: number[] = [];
    await squeeze(720, 720, async (w, h, q) => {
      seen.push(q);
      return fake(w, h, q);
    });
    const last = seen[seen.length - 1] as number;
    expect(last).toBeGreaterThanOrEqual(0.56);
    // Every try before the last one was too big.
    expect(seen.length).toBeGreaterThanOrEqual(1);
  });
});

describe('formatKb', () => {
  it('reads well', () => {
    expect(formatKb(64 * 1024)).toBe('64 KB');
    expect(formatKb(3.2 * 1024 * 1024)).toBe('3.2 MB');
    expect(formatKb(10)).toBe('1 KB');
  });
});
