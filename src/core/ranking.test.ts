import { describe, expect, it } from 'vitest';
import { rankLikely, scoreItems, scoreParts, sortOptionsByUse, windowOf } from './ranking';

const DAY = 86_400_000;
const MIN = 60_000;
const items = ['yes', 'no', 'water', 'tea', 'pain', 'fan', 'light', 'medicine', 'turn', 'pillow'].map((id, i) => ({
  id,
  pinned: false,
  hidden: false,
  position: i,
}));
const starter = ['yes', 'no', 'water', 'pain', 'tea'];

// Local time, January 2026.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 0, day, hour, minute).getTime();
type Ev = { itemId: string; at: number };
const ev = (itemId: string, when: number): Ev => ({ itemId, at: when });

describe('rankLikely', () => {
  it('on a fresh install follows the starter order', () => {
    const now = at(5, 8);
    expect(rankLikely(items, [], now, starter, 3)).toEqual(['yes', 'no', 'water']);
  });

  it('tea rises in the morning after a week of morning tea', () => {
    const habit = Array.from({ length: 7 }, (_, i) => ev('tea', at(5, 8, 5) - (i + 1) * DAY));
    const morning = rankLikely(items, habit, at(5, 8, 10), [], 3);
    const night = rankLikely(items, habit, at(5, 22, 10), [], 3);
    expect(morning[0]).toBe('tea');
    // Tea is still his most used phrase at night, but its time-of-day habit no longer helps it.
    const parts = (now: number) => scoreParts(['tea'], habit, now, []).get('tea')!;
    expect(parts(at(5, 8, 10)).T).toBeGreaterThan(0.9);
    expect(parts(at(5, 22, 10)).T).toBeLessThan(0.01);
    expect(night.length).toBe(3);
  });

  it('pinned items always come first and hidden items never appear', () => {
    const custom = items.map((i) => ({ ...i }));
    custom.find((i) => i.id === 'fan')!.pinned = true;
    custom.find((i) => i.id === 'yes')!.hidden = true;
    const out = rankLikely(custom, [], at(5, 8), starter, 3);
    expect(out[0]).toBe('fan');
    expect(out).not.toContain('yes');
  });

  it('old uses fade by half every three days', () => {
    const now = at(10, 12);
    const evs = [ev('fan', now - 1000), ev('light', now - 3 * DAY)];
    const parts = scoreParts(['fan', 'light'], evs, now, []);
    expect(parts.get('fan')!.F).toBeCloseTo(1, 2);
    expect(parts.get('light')!.F).toBeCloseTo(0.5, 2);
  });

  it('a prior that fades: after 100 uses the starter order no longer counts', () => {
    const now = at(5, 12);
    const many = Array.from({ length: 100 }, (_, i) => ev('fan', now - (i + 1) * MIN));
    const scores = scoreItems(['yes', 'light'], many, now, starter);
    expect(scores.get('yes')).toBe(0);
    expect(scores.get('light')).toBe(0);
  });

  it('breaks ties by position', () => {
    const out = rankLikely(items, [], at(5, 8), [], 3);
    expect(out).toEqual(['yes', 'no', 'water']);
  });
});

describe('time of day habit', () => {
  it('is smooth: 07:55 habit still counts at 08:10, not at 14:00', () => {
    const habit = Array.from({ length: 7 }, (_, i) => ev('medicine', at(5, 7, 55) - (i + 1) * DAY));
    const t = (now: number) => scoreParts(['medicine'], habit, now, []).get('medicine')!.T;
    expect(t(at(5, 8, 10))).toBeGreaterThan(0.9);
    expect(t(at(5, 9, 30))).toBeGreaterThan(0.4);
    expect(t(at(5, 14, 0))).toBeLessThan(0.02);
  });

  it('wraps around midnight', () => {
    const habit = Array.from({ length: 6 }, (_, i) => ev('light', at(5, 23, 50) - (i + 1) * DAY));
    const t = scoreParts(['light'], habit, at(6, 0, 10), []).get('light')!.T;
    expect(t).toBeGreaterThan(0.9);
  });

  it('needs a few uses before it is trusted', () => {
    const once = [ev('tea', at(4, 8))];
    const five = Array.from({ length: 5 }, (_, i) => ev('tea', at(4 - i, 8)));
    const t = (evs: Ev[]) => scoreParts(['tea'], evs, at(5, 8), []).get('tea')!.T;
    expect(t(once)).toBeCloseTo(0.2, 1);
    expect(t(five)).toBeGreaterThan(0.95);
  });
});

describe('what he says next', () => {
  // Over the last week: Pain, then Medicine two minutes later. Tea is his most used phrase.
  const history: Ev[] = [];
  for (let d = 1; d <= 5; d++) {
    history.push(ev('pain', at(10 - d, 9, 0)), ev('medicine', at(10 - d, 9, 2)));
  }
  for (let d = 1; d <= 9; d++) history.push(ev('tea', at(10 - d, 16, 0)), ev('tea', at(10 - d, 7, 0)));

  it('offers Medicine right after Pain, ahead of the more used Tea', () => {
    const now = at(10, 15, 0);
    const events = [...history, ev('pain', now - 90_000)];
    const out = rankLikely(items.filter((i) => i.id !== 'yes' && i.id !== 'no'), events, now, [], 1);
    expect(out).toEqual(['medicine']);
    expect(scoreParts(['medicine'], events, now, []).get('medicine')!.N).toBeGreaterThan(0.9);
  });

  it('does not offer it when Pain was said a long time ago', () => {
    const now = at(10, 15, 0);
    const events = [...history, ev('pain', now - 40 * MIN)];
    expect(scoreParts(['medicine'], events, now, []).get('medicine')!.N).toBe(0);
    const out = rankLikely(items.filter((i) => i.id !== 'yes' && i.id !== 'no'), events, now, [], 1);
    expect(out).not.toEqual(['medicine']);
  });

  it('ignores a pair that was too far apart to be a follow-up', () => {
    const slow: Ev[] = [];
    for (let d = 1; d <= 5; d++) slow.push(ev('pain', at(10 - d, 9, 0)), ev('medicine', at(10 - d, 9, 30)));
    const now = at(10, 15, 0);
    const events = [...slow, ev('pain', now - 60_000)];
    expect(scoreParts(['medicine'], events, now, []).get('medicine')!.N).toBe(0);
  });

  it('knows nothing about a phrase he has never followed with this one', () => {
    const now = at(10, 15, 0);
    const events = [...history, ev('pain', now - 60_000)];
    expect(scoreParts(['fan'], events, now, []).get('fan')!.N).toBe(0);
  });

  it('a starter guess helps on day one and fades with his own history', () => {
    const guesses = { pain: ['medicine', 'turn'] };
    const now = at(10, 15, 0);
    const fresh = [ev('pain', now - 60_000)];
    const p = scoreParts(['medicine', 'turn', 'fan'], fresh, now, [], guesses);
    expect(p.get('medicine')!.N).toBeGreaterThan(0.8);
    expect(p.get('turn')!.N).toBeGreaterThan(0.5);
    expect(p.get('turn')!.N).toBeLessThan(p.get('medicine')!.N);
    expect(p.get('fan')!.N).toBe(0);

    // Pain said ten times, never followed by Medicine: the guess has faded away.
    const never: Ev[] = [];
    for (let d = 1; d <= 9; d++) never.push(ev('pain', at(10 - d, 9, 0)));
    never.push(ev('pain', now - 60_000));
    expect(scoreParts(['medicine'], never, now, [], guesses).get('medicine')!.N).toBe(0);
  });

  it('after the first Pain, a day-one guess puts Medicine at the top of the row', () => {
    const now = at(10, 15, 0);
    const events = [ev('pain', now - 60_000)];
    const out = rankLikely(items.filter((i) => i.id !== 'pain'), events, now, starter, 3, { pain: ['medicine'] });
    expect(out[0]).toBe('medicine');
  });
});

describe('repeats', () => {
  it('right after a one-shot phrase the row makes room for something else', () => {
    const now = at(20, 12, 0);
    // Water 10 times, always on its own. Tea 9 times. Same hour every day.
    const evs: Ev[] = [];
    for (let d = 1; d <= 10; d++) evs.push(ev('water', at(20 - d, 12, 0)));
    for (let d = 1; d <= 9; d++) evs.push(ev('tea', at(20 - d, 12, 5)));
    const pool = items.filter((i) => i.id === 'water' || i.id === 'tea');
    // Nothing said just now: Water, used most, is first.
    expect(rankLikely(pool, evs, now, [], 1)).toEqual(['water']);
    // He has just said Water: Tea comes first.
    expect(rankLikely(pool, [...evs, ev('water', now - 90_000)], now, [], 1)).toEqual(['tea']);
    // Half an hour later the effect has gone.
    expect(rankLikely(pool, [...evs, ev('water', now - 3 * 60 * MIN)], now, [], 1)).toEqual(['water']);
  });

  it('a phrase he often repeats is kept in the row', () => {
    const now = at(20, 12, 0);
    const evs: Ev[] = [];
    for (let d = 1; d <= 8; d++) evs.push(ev('turn', at(20 - d, 12, 0)), ev('turn', at(20 - d, 12, 3)));
    const justSaid = [...evs, ev('turn', now - 60_000)];
    const rep = scoreParts(['turn'], justSaid, now, []).get('turn')!.Rep;
    // Positive, where a phrase he never repeats is negative (see the test above).
    expect(rep).toBeGreaterThan(0.25);
    expect(scoreParts(['turn'], [ev('turn', now - 60_000)], now, []).get('turn')!.Rep).toBeLessThan(0);
  });

  it('starts cautious with no history and is zero when nothing was said', () => {
    const now = at(20, 12, 0);
    expect(scoreParts(['fan'], [], now, []).get('fan')!.Rep).toBe(0);
    const once = scoreParts(['fan'], [ev('fan', now - 60_000)], now, []).get('fan')!.Rep;
    expect(once).toBeLessThan(0);
    expect(once).toBeGreaterThan(-0.7);
  });
});

describe('robustness', () => {
  it('ignores events from the future and from before the window', () => {
    const now = at(20, 12, 0);
    const evs = [ev('fan', now + 5 * MIN), ev('light', now - 60 * DAY)];
    const p = scoreParts(['fan', 'light'], evs, now, []);
    expect(p.get('fan')!.F).toBe(0);
    expect(p.get('light')!.F).toBe(0);
  });

  it('handles events given in any order and a large history quickly', () => {
    const now = at(20, 12, 0);
    const evs: Ev[] = [];
    for (let i = 0; i < 5000; i++) evs.push(ev(items[i % items.length].id, now - ((i * 37) % (20 * 24 * 60)) * MIN));
    const t0 = Date.now();
    const out = rankLikely(items, evs, now, starter, 3);
    expect(out.length).toBe(3);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(rankLikely(items, [...evs].reverse(), now, starter, 3)).toEqual(out);
  });
});

describe('windowOf', () => {
  it('splits the day into six 4-hour windows', () => {
    expect(windowOf(at(5, 0))).toBe(0);
    expect(windowOf(at(5, 3, 59))).toBe(0);
    expect(windowOf(at(5, 4))).toBe(1);
    expect(windowOf(at(5, 8))).toBe(2);
    expect(windowOf(at(5, 23))).toBe(5);
  });
});

describe('sortOptionsByUse', () => {
  it('puts the most picked option first and keeps position order for ties', () => {
    const now = at(8, 12);
    const options = [
      { id: 'blue', position: 0 },
      { id: 'white', position: 1 },
      { id: 'grey', position: 2 },
    ];
    const events = [
      { optionId: 'grey', at: now - 1000 },
      { optionId: 'grey', at: now - 2000 },
      { optionId: 'white', at: now - 3000 },
    ];
    expect(sortOptionsByUse(options, events, now).map((o) => o.id)).toEqual(['grey', 'white', 'blue']);
    expect(sortOptionsByUse(options, [], now).map((o) => o.id)).toEqual(['blue', 'white', 'grey']);
  });
});
