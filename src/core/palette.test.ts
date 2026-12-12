import { describe, expect, it } from 'vitest';
import { contrast, mix, parseHex, safeBase, toHex, toneFor, toneVars } from './palette';

// Every colour a family could plausibly pick, plus the starter categories and awkward extremes.
const SAMPLES = [
  '#1565c0', '#2e7d32', '#6a1b9a', '#bf360c', '#ad1457', '#455a64', '#00695c', '#b71c1c', '#3949ab', '#6d4c41', '#00838f',
  '#ffffff', '#000000', '#ffeb3b', '#ffff00', '#00ff00', '#ff00ff', '#00ffff', '#808080', '#fafafa', '#101010', '#ff9800', '#8bc34a',
];

describe('colour maths', () => {
  it('parses and prints hex', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(parseHex('0a0b0c')).toEqual([10, 11, 12]);
    expect(parseHex('nope')).toBeNull();
    expect(toHex([0, 128, 255])).toBe('#0080ff');
  });
  it('mixes between two colours', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
  it('knows the extremes of contrast', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
  });
  it('falls back to slate for rubbish', () => {
    expect(safeBase(undefined)).toBe('#5b6b7a');
    expect(safeBase('red')).toBe('#5b6b7a');
    expect(safeBase('#ABC')).toBe('#aabbcc');
  });
});

describe('tile tones are always readable', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: main label has at least 7:1 contrast, small label and icon at least 4.5:1, for every sample colour`, () => {
      for (const c of SAMPLES) {
        const t = toneFor(c, theme);
        expect(contrast(t.ink, t.fill), `ink ${c}`).toBeGreaterThanOrEqual(7);
        expect(contrast(t.sub, t.fill), `sub ${c}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.icon, t.fill), `icon ${c}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
  it('a sweep over the whole hue wheel stays readable in both themes', () => {
    for (let h = 0; h < 360; h += 7) {
      const hex = hsl(h, 0.75, 0.5);
      for (const theme of ['light', 'dark'] as const) {
        const t = toneFor(hex, theme);
        expect(contrast(t.ink, t.fill), `${theme} hue ${h}`).toBeGreaterThanOrEqual(7);
        expect(contrast(t.icon, t.fill), `${theme} icon hue ${h}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('the tile is still recognisable as its colour: the border keeps the hue', () => {
    const t = toneFor('#1565c0', 'light');
    const [r, , b] = parseHex(t.border)!;
    expect(b).toBeGreaterThan(r);
  });
  it('light tiles are lighter than dark tiles', () => {
    expect(contrast(toneFor('#2e7d32', 'light').fill, '#ffffff')).toBeLessThan(contrast(toneFor('#2e7d32', 'dark').fill, '#ffffff'));
  });
  it('exposes all ten custom properties', () => {
    const v = toneVars('#2e7d32');
    expect(Object.keys(v)).toHaveLength(10);
    expect(Object.values(v).every((x) => /^#[0-9a-f]{6}$/.test(x))).toBe(true);
  });
});

function hsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
