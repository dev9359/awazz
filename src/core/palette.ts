/**
 * Tile colours. A category stores one base colour (the family can pick any). The screen never
 * paints that colour as a solid block: it makes a calm tint of it, with text and icon colours that
 * are guaranteed to be readable, for both the light and the dark theme.
 *
 * The approach (a hue-preserving tint, a darker ink for text, a clear border) follows the
 * accessible colour scales of Radix Colors (MIT), but works for any colour a family chooses.
 */

export interface Tone {
  /** Tile background. */
  fill: string;
  /** Tile outline. */
  border: string;
  /** Main label. */
  ink: string;
  /** Second-language label. */
  sub: string;
  /** Icon colour. */
  icon: string;
}

export type ThemeName = 'light' | 'dark';

const LIGHT_BASE = '#ffffff';
const DARK_BASE = '#121417';

type RGB = [number, number, number];

export function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function toHex(rgb: RGB): string {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

/** Mixes `a` towards `b`. t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a) ?? [0, 0, 0];
  const y = parseHex(b) ?? [0, 0, 0];
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t] as RGB);
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex) ?? [0, 0, 0];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Moves `colour` towards `target` until it reaches `min` contrast against `against`. */
function reach(colour: string, target: string, against: string, min: number): string {
  let out = colour;
  for (let i = 0; i <= 20 && contrast(out, against) < min; i++) out = mix(colour, target, i / 20);
  return contrast(out, against) >= min ? out : target;
}

/** Normalises whatever the family stored. Falls back to a neutral slate. */
export function safeBase(hex: string | undefined): string {
  const rgb = hex ? parseHex(hex) : null;
  return rgb ? toHex(rgb) : '#5b6b7a';
}

export function toneFor(base: string | undefined, theme: ThemeName): Tone {
  const c = safeBase(base);
  if (theme === 'light') {
    const fill = mix(LIGHT_BASE, c, 0.11);
    const border = mix(LIGHT_BASE, c, 0.42);
    const ink = reach(mix(c, '#000000', 0.62), '#000000', fill, 9);
    const sub = reach(mix(c, '#000000', 0.4), '#000000', fill, 5.2);
    const icon = reach(mix(c, '#000000', 0.12), '#000000', fill, 4.6);
    return { fill, border, ink, sub, icon };
  }
  const fill = mix(DARK_BASE, c, 0.24);
  const border = mix(DARK_BASE, c, 0.55);
  const ink = reach(mix(c, '#ffffff', 0.86), '#ffffff', fill, 9);
  const sub = reach(mix(c, '#ffffff', 0.66), '#ffffff', fill, 5.2);
  const icon = reach(mix(c, '#ffffff', 0.42), '#ffffff', fill, 4.6);
  return { fill, border, ink, sub, icon };
}

/** CSS custom properties for a tile: both themes are set, the stylesheet picks one. */
export function toneVars(base: string | undefined): Record<string, string> {
  const l = toneFor(base, 'light');
  const d = toneFor(base, 'dark');
  return {
    '--tl-fill': l.fill,
    '--tl-border': l.border,
    '--tl-ink': l.ink,
    '--tl-sub': l.sub,
    '--tl-icon': l.icon,
    '--td-fill': d.fill,
    '--td-border': d.border,
    '--td-ink': d.ink,
    '--td-sub': d.sub,
    '--td-icon': d.icon,
  };
}
