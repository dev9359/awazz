/**
 * Single-switch scanning: a highlight moves by itself and one tap anywhere picks what is lit.
 *
 * With few things on the screen the highlight visits each one. With many (the keyboard) it first
 * visits rows, and a tap on a row then lets it visit the keys in that row. All pure functions so
 * the rules can be unit tested.
 */

export interface ScanTarget {
  id: string;
  top: number;
  left: number;
  height: number;
}

/** At most this many things on screen are scanned one by one; more are scanned row by row. */
export const MAX_LINEAR = 8;
/** After a tap that only opens a row, further taps for this long are ignored (bounce). */
export const OPEN_ROW_GUARD_MS = 300;
/** After something is picked, taps are ignored for this long so one press never picks twice. */
export const PICK_GUARD_MS = 700;
/** In a row, how many times the highlight goes round before going back to the rows. */
export const ROW_PASSES = 2;

export function buildGroups(targets: ScanTarget[], maxLinear = MAX_LINEAR): string[][] {
  const sorted = [...targets].sort((a, b) => a.top - b.top || a.left - b.left);
  if (sorted.length <= maxLinear) return sorted.map((t) => [t.id]);
  const rows: { top: number; height: number; ids: ScanTarget[] }[] = [];
  for (const t of sorted) {
    const row = rows.find((r) => Math.abs(r.top - t.top) < Math.min(r.height, t.height) / 2);
    if (row) row.ids.push(t);
    else rows.push({ top: t.top, height: t.height, ids: [t] });
  }
  return rows.map((r) => r.ids.sort((a, b) => a.left - b.left).map((t) => t.id));
}

export interface ScanState {
  level: 'group' | 'item';
  g: number;
  i: number;
  passes: number;
  ignoreUntil: number;
}

export const initialScan: ScanState = { level: 'group', g: 0, i: 0, passes: 0, ignoreUntil: 0 };

function clamp(state: ScanState, groups: string[][]): ScanState {
  if (groups.length === 0) return { ...initialScan, ignoreUntil: state.ignoreUntil };
  const g = Math.min(state.g, groups.length - 1);
  const row = groups[g];
  return { ...state, g, i: Math.min(state.i, row.length - 1) };
}

/** The highlight moves on by one step. */
export function tick(state: ScanState, groups: string[][]): ScanState {
  const s = clamp(state, groups);
  if (groups.length === 0) return s;
  if (s.level === 'group') return { ...s, g: (s.g + 1) % groups.length };
  const row = groups[s.g];
  const nextI = s.i + 1;
  if (nextI < row.length) return { ...s, i: nextI };
  // Went along the whole row.
  if (s.passes + 1 >= ROW_PASSES) return { ...s, level: 'group', i: 0, passes: 0 };
  return { ...s, i: 0, passes: s.passes + 1 };
}

export interface PressResult {
  state: ScanState;
  /** The id to activate, if a tile was picked. */
  pick: string | null;
}

/** The person tapped. */
export function press(state: ScanState, groups: string[][], now: number): PressResult {
  if (now < state.ignoreUntil || groups.length === 0) return { state: clamp(state, groups), pick: null };
  const s = clamp(state, groups);
  const row = groups[s.g];
  if (s.level === 'group') {
    if (row.length === 1) return { state: { ...initialScan, ignoreUntil: now + PICK_GUARD_MS }, pick: row[0] };
    return { state: { ...s, level: 'item', i: 0, passes: 0, ignoreUntil: now + OPEN_ROW_GUARD_MS }, pick: null };
  }
  return { state: { ...initialScan, ignoreUntil: now + PICK_GUARD_MS }, pick: row[s.i] };
}

export interface Highlight {
  /** All tiles of the row being offered (empty when scanning single tiles). */
  rowIds: string[];
  /** The one tile that is lit now, if any. */
  itemId: string | null;
}

export function highlight(state: ScanState, groups: string[][]): Highlight {
  if (groups.length === 0) return { rowIds: [], itemId: null };
  const s = clamp(state, groups);
  const row = groups[s.g];
  if (s.level === 'group') return row.length === 1 ? { rowIds: [], itemId: row[0] } : { rowIds: row, itemId: null };
  return { rowIds: row, itemId: row[s.i] };
}

/** Whether the highlight moves along rows (many tiles) or one tile at a time. */
export function isRowScan(groups: string[][]): boolean {
  return groups.some((g) => g.length > 1);
}
