import { describe, expect, it } from 'vitest';
import { MAX_LINEAR, OPEN_ROW_GUARD_MS, PICK_GUARD_MS, ROW_PASSES, buildGroups, highlight, initialScan, isRowScan, press, tick, type ScanTarget } from './scan';

const T = (id: string, top: number, left: number, height = 60): ScanTarget => ({ id, top, left, height });

describe('grouping', () => {
  it('few tiles are scanned one by one in reading order', () => {
    const g = buildGroups([T('b', 100, 200), T('a', 100, 0), T('c', 300, 0), T('help', 0, 0)]);
    expect(g).toEqual([['help'], ['a'], ['b'], ['c']]);
    expect(isRowScan(g)).toBe(false);
  });
  it('many tiles are grouped into rows, left to right', () => {
    const targets = [T('help', 0, 0, 80), T('lang', 2, 200, 80)];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) targets.push(T(`k${r}${c}`, 200 + r * 70 + (c === 2 ? 3 : 0), c * 90));
    const g = buildGroups(targets);
    expect(g.length).toBe(5);
    expect(g[0]).toEqual(['help', 'lang']);
    expect(g[1]).toEqual(['k00', 'k01', 'k02', 'k03']); // small vertical offsets stay in the row
    expect(isRowScan(g)).toBe(true);
  });
  it('the threshold is exactly the linear limit', () => {
    const make = (n: number) => Array.from({ length: n }, (_, i) => T(`t${i}`, i * 100, 0));
    expect(isRowScan(buildGroups(make(MAX_LINEAR)))).toBe(false);
    expect(buildGroups(make(MAX_LINEAR + 1)).length).toBe(MAX_LINEAR + 1); // each on its own row, so still single tiles
  });
  it('nothing on screen gives nothing to scan', () => {
    expect(buildGroups([])).toEqual([]);
    expect(highlight(initialScan, [])).toEqual({ rowIds: [], itemId: null });
    expect(press(initialScan, [], 0).pick).toBeNull();
    expect(tick(initialScan, [])).toEqual(initialScan);
  });
});

describe('scanning single tiles', () => {
  const groups = [['help'], ['a'], ['b']];
  it('moves along and wraps', () => {
    let s = initialScan;
    expect(highlight(s, groups).itemId).toBe('help');
    s = tick(s, groups);
    expect(highlight(s, groups).itemId).toBe('a');
    s = tick(tick(s, groups), groups);
    expect(highlight(s, groups).itemId).toBe('help');
  });
  it('a tap picks the lit tile and starts again from the first', () => {
    const s = tick(initialScan, groups);
    const r = press(s, groups, 1000);
    expect(r.pick).toBe('a');
    expect(highlight(r.state, groups).itemId).toBe('help');
  });
  it('a second tap right after a pick is ignored, a later one works', () => {
    const r1 = press(tick(initialScan, groups), groups, 1000);
    expect(press(r1.state, groups, 1000 + PICK_GUARD_MS - 1).pick).toBeNull();
    expect(press(r1.state, groups, 1000 + PICK_GUARD_MS).pick).toBe('help');
  });
});

describe('scanning rows', () => {
  const groups = [['help', 'lang'], ['q', 'w', 'e'], ['space']];
  it('first lights a whole row', () => {
    expect(highlight(initialScan, groups)).toEqual({ rowIds: ['help', 'lang'], itemId: null });
  });
  it('a tap on a row opens it, then a tap picks a key', () => {
    let s = tick(initialScan, groups); // row 2
    let r = press(s, groups, 1000);
    expect(r.pick).toBeNull();
    expect(highlight(r.state, groups)).toEqual({ rowIds: ['q', 'w', 'e'], itemId: 'q' });
    s = tick(r.state, groups);
    expect(highlight(s, groups).itemId).toBe('w');
    r = press(s, groups, 1000 + 2000);
    expect(r.pick).toBe('w');
    expect(highlight(r.state, groups).rowIds).toEqual(['help', 'lang']); // back to the first row
  });
  it('a single tile in a row is picked at once', () => {
    const s = tick(tick(initialScan, groups), groups);
    expect(press(s, groups, 1000).pick).toBe('space');
  });
  it('the bounce guard stops one press opening a row and picking its first key', () => {
    const open = press(tick(initialScan, groups), groups, 1000).state;
    expect(press(open, groups, 1000 + OPEN_ROW_GUARD_MS - 1).pick).toBeNull();
    expect(press(open, groups, 1000 + OPEN_ROW_GUARD_MS).pick).toBe('q');
  });
  it('after going round a row twice with no tap it goes back to the rows', () => {
    let s = press(tick(initialScan, groups), groups, 1000).state;
    for (let n = 0; n < 3 * ROW_PASSES; n++) s = tick(s, groups);
    expect(s.level).toBe('group');
    expect(highlight(s, groups).rowIds.length).toBeGreaterThan(0);
  });
  it('survives the screen changing under it', () => {
    let s = tick(tick(initialScan, groups), groups);
    expect(() => highlight(s, [['only']])).not.toThrow();
    s = tick(s, [['only']]);
    expect(highlight(s, [['only']]).itemId).toBe('only');
    const opened = { ...initialScan, level: 'item' as const, g: 1, i: 2 };
    expect(press(opened, [['a'], ['b']], 5000).pick).toBe('b');
  });
});
