import { describe, expect, it } from 'vitest';
import { BOOST, gainFor, measureLevel, softClip } from './loudness';

describe('measureLevel', () => {
  it('finds the peak and the average loudness', () => {
    const l = measureLevel([Float32Array.from([0, 0.5, -0.5, 0]), Float32Array.from([0.25, -0.25, 0, 0])]);
    expect(l.peak).toBeCloseTo(0.5);
    expect(l.rms).toBeCloseTo(Math.sqrt((0.25 + 0.25 + 0.0625 + 0.0625) / 8));
  });
  it('treats silence and empty input as silent', () => {
    expect(measureLevel([new Float32Array(10)])).toEqual({ peak: 0, rms: 0 });
    expect(measureLevel([])).toEqual({ peak: 0, rms: 0 });
  });
});

describe('gainFor', () => {
  it('leaves everything alone when boosting is off', () => {
    expect(gainFor({ peak: 0.2, rms: 0.02 }, 'off')).toBe(1);
  });
  it('lifts a quiet recording, but never past the cap', () => {
    expect(gainFor({ peak: 0.3, rms: 0.08 }, 'louder')).toBeCloseTo(BOOST.louder.targetRms / 0.08);
    expect(gainFor({ peak: 0.05, rms: 0.01 }, 'louder')).toBe(BOOST.louder.maxGain);
    expect(gainFor({ peak: 0.05, rms: 0.01 }, 'loudest')).toBe(BOOST.loudest.maxGain);
  });
  it('never turns a loud recording down', () => {
    expect(gainFor({ peak: 0.95, rms: 0.4 }, 'loudest')).toBe(1);
  });
  it('does not blow up near-silence into noise', () => {
    expect(gainFor({ peak: 0.00005, rms: 0.00002 }, 'loudest')).toBe(1);
  });
  it('loudest lifts at least as much as louder', () => {
    for (const rms of [0.01, 0.03, 0.08, 0.15, 0.3]) {
      expect(gainFor({ peak: rms * 3, rms }, 'loudest')).toBeGreaterThanOrEqual(gainFor({ peak: rms * 3, rms }, 'louder'));
    }
  });
});

describe('softClip', () => {
  it('passes normal levels through untouched', () => {
    for (const x of [-0.8, -0.3, 0, 0.5, 0.8]) expect(softClip(x)).toBe(x);
  });
  it('bends loud peaks and never exceeds full scale', () => {
    for (const x of [0.9, 1, 1.5, 3, 20, -1.2, -20]) {
      expect(Math.abs(softClip(x))).toBeLessThanOrEqual(1);
    }
    expect(softClip(1.5)).toBeGreaterThan(0.8);
  });
  it('rises smoothly: a louder input is never quieter', () => {
    let prev = softClip(0);
    for (let x = 0.01; x < 4; x += 0.01) {
      const y = softClip(x);
      expect(y).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
  });
  it('is symmetric', () => {
    expect(softClip(-1.4)).toBeCloseTo(-softClip(1.4));
  });
});
