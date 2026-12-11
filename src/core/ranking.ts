/**
 * 'Likely now' ranking. Runs on the phone, from the patient's own history.
 * Nothing here is sent anywhere.
 *
 * score = 0.30 F + 0.25 T + 0.45 N + 0.15 Rep + 0.15 P * fade
 *
 * F    how much he says it (14 days, half-life 3 days).
 * T    time-of-day habit: how many of his uses of it were around this time of day.
 *      A smooth bell (about 1.5 hours wide) around the clock, so 07:55 and 08:05 count as the
 *      same habit and the day wraps around midnight.
 * N    what he usually says next: if he said "Pain" a few minutes ago, how often has he gone on
 *      to say this one within 10 minutes? Learned from the last 30 days, with a small guess
 *      from the starter list that fades as he builds his own history.
 * Rep  repeats: right after he says something, show it again only if he habitually repeats it
 *      ("Turn me" ... "A bit more"), and make room for something else if he usually does not.
 *      Positive for repeaters, negative for one-shot phrases, and gone after about 30 minutes.
 *      A repeat means saying the same phrase again within 10 minutes; a run of repeats is one episode.
 * P    starter prior (first 20 starter phrases), fading to zero over his first 100 uses.
 */
import type { Item, UsageEvent } from './types';

const DAY_MS = 86_400_000;
const MIN_MS = 60_000;
/** Frequency window. */
const WINDOW_DAYS = 14;
const HALF_LIFE_DAYS = 3;
/** What-comes-next learning looks further back, because follow-ups are rarer than single uses. */
const PAIR_WINDOW_DAYS = 30;
const PAIR_HALF_LIFE_DAYS = 7;
const PRIOR_LENGTH = 20;
const PRIOR_FADE_USES = 100;
/** Width of the time-of-day bell, in minutes (one standard deviation). */
const TOD_SIGMA_MIN = 90;
/** A phrase said this soon after another counts as a follow-up of it. */
const FOLLOW_GAP_MS = 10 * MIN_MS;
/** "Just said" stays true for this long. */
const LAST_FRESH_MS = 15 * MIN_MS;
/** How quickly the repeat effect fades. */
const REPEAT_DECAY_MIN = 10;
/** Uses of the previous phrase after which his own history replaces the starter follow-up guess. */
const FOLLOW_PRIOR_FADE_USES = 8;

export interface ScoreParts {
  F: number;
  T: number;
  N: number;
  Rep: number;
  P: number;
}

type Ev = Pick<UsageEvent, 'itemId' | 'at'>;

export function windowOf(ts: number): number {
  return Math.floor(new Date(ts).getHours() / 4);
}

function minuteOfDay(ts: number): number {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
}

/** 1 at the same time of day, about 0.6 at one sigma, wrapping around midnight. */
function timeSimilarity(a: number, b: number): number {
  const raw = Math.abs(minuteOfDay(a) - minuteOfDay(b));
  const d = Math.min(raw, 1440 - raw);
  return Math.exp(-0.5 * (d / TOD_SIGMA_MIN) ** 2);
}

/**
 * The parts of each item's score, for the ranking and for tests.
 * `followups` maps a starter phrase to the phrases that usually come after it (best first).
 */
export function scoreParts(
  itemIds: string[],
  events: Ev[],
  now: number,
  starterOrder: string[],
  followups: Record<string, string[]> = {},
): Map<string, ScoreParts> {
  const sorted = events.filter((e) => e.at <= now && e.at >= now - PAIR_WINDOW_DAYS * DAY_MS).sort((a, b) => a.at - b.at);
  const since = now - WINDOW_DAYS * DAY_MS;

  const weighted = new Map<string, number>();
  const counts = new Map<string, number>();
  const timeWeighted = new Map<string, number>();
  const lastUse = new Map<string, number>();
  const repeats = new Map<string, number>();
  // transitions[a][b]: how much b followed a within ten minutes. occurrences[a]: how much a was said.
  const transitions = new Map<string, Map<string, number>>();
  const pairOcc = new Map<string, number>();
  const rawOcc = new Map<string, number>();

  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    const inWindow = e.at >= since;
    if (inWindow) {
      const ageDays = (now - e.at) / DAY_MS;
      const w = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
      weighted.set(e.itemId, (weighted.get(e.itemId) ?? 0) + w);
      counts.set(e.itemId, (counts.get(e.itemId) ?? 0) + 1);
      timeWeighted.set(e.itemId, (timeWeighted.get(e.itemId) ?? 0) + w * timeSimilarity(e.at, now));
    }
    lastUse.set(e.itemId, e.at);

    const pairW = Math.pow(0.5, (now - e.at) / DAY_MS / PAIR_HALF_LIFE_DAYS);
    pairOcc.set(e.itemId, (pairOcc.get(e.itemId) ?? 0) + pairW);
    rawOcc.set(e.itemId, (rawOcc.get(e.itemId) ?? 0) + 1);
    const next = sorted[i + 1];
    if (next && next.at - e.at <= FOLLOW_GAP_MS) {
      if (next.itemId === e.itemId) {
        if (inWindow) repeats.set(e.itemId, (repeats.get(e.itemId) ?? 0) + 1);
      } else {
        const row = transitions.get(e.itemId) ?? new Map<string, number>();
        row.set(next.itemId, (row.get(next.itemId) ?? 0) + pairW);
        transitions.set(e.itemId, row);
      }
    }
  }

  const maxWeighted = Math.max(0, ...weighted.values());
  const fade = Math.max(0, 1 - events.length / PRIOR_FADE_USES);

  // What he said last, if that was just now.
  const latest = sorted[sorted.length - 1];
  const justSaid = latest && now - latest.at <= LAST_FRESH_MS ? latest.itemId : undefined;
  const learnedNext = justSaid ? transitions.get(justSaid) : undefined;
  const learnedOcc = justSaid ? (pairOcc.get(justSaid) ?? 0) : 0;
  const guess = justSaid ? (followups[justSaid] ?? []) : [];
  const guessWeight = justSaid ? Math.max(0, 1 - (rawOcc.get(justSaid) ?? 0) / FOLLOW_PRIOR_FADE_USES) : 0;

  const out = new Map<string, ScoreParts>();
  for (const id of itemIds) {
    const F = maxWeighted > 0 ? (weighted.get(id) ?? 0) / maxWeighted : 0;

    const total = counts.get(id) ?? 0;
    const T = total > 0 ? ((timeWeighted.get(id) ?? 0) / (weighted.get(id) ?? 1)) * Math.min(1, total / 5) : 0;

    let N = 0;
    if (justSaid && id !== justSaid) {
      const together = learnedNext?.get(id) ?? 0;
      // Chance that he says `id` within ten minutes of `justSaid`; 50% or more counts as certain.
      const p = learnedOcc > 0 ? together / learnedOcc : 0;
      const learned = Math.min(1, p * 2) * Math.min(1, learnedOcc / 3);
      const at = guess.indexOf(id);
      const prior = at >= 0 ? Math.max(0, 1 - at * 0.3) * guessWeight : 0;
      N = Math.max(learned, prior);
    }

    let Rep = 0;
    const last = lastUse.get(id);
    if (last !== undefined) {
      const uses = counts.get(id) ?? 0;
      // Share of his episodes (a use that is not itself a repeat) that he then said again within
      // ten minutes. Starts at a cautious 20%.
      const reps = repeats.get(id) ?? 0;
      const episodes = Math.max(1, uses - reps);
      const repeatRate = Math.min(1, (reps + 1) / (episodes + 4));
      Rep = Math.exp(-((now - last) / MIN_MS) / REPEAT_DECAY_MIN) * (2 * repeatRate - 1);
    }

    const rank = starterOrder.indexOf(id);
    const P = rank >= 0 && rank < PRIOR_LENGTH ? (1 - rank / PRIOR_LENGTH) * fade : 0;
    out.set(id, { F, T, N, Rep, P });
  }
  return out;
}

export function scoreItems(
  itemIds: string[],
  events: Ev[],
  now: number,
  starterOrder: string[],
  followups: Record<string, string[]> = {},
): Map<string, number> {
  const scores = new Map<string, number>();
  for (const [id, p] of scoreParts(itemIds, events, now, starterOrder, followups)) {
    scores.set(id, 0.3 * p.F + 0.25 * p.T + 0.45 * p.N + 0.15 * p.Rep + 0.15 * p.P);
  }
  return scores;
}

/**
 * Picks the items for the 'Likely now' row: pinned items first (admin order),
 * then the highest scores. Hidden items never appear.
 */
export function rankLikely(
  items: Pick<Item, 'id' | 'pinned' | 'hidden' | 'position'>[],
  events: Ev[],
  now: number,
  starterOrder: string[],
  count: number,
  followups: Record<string, string[]> = {},
): string[] {
  const visible = items.filter((i) => !i.hidden);
  const pinned = visible.filter((i) => i.pinned).sort((a, b) => a.position - b.position);
  const pinnedIds = pinned.slice(0, count).map((i) => i.id);
  const rest = visible.filter((i) => !i.pinned);
  const scores = scoreItems(
    rest.map((i) => i.id),
    events,
    now,
    starterOrder,
    followups,
  );
  const ranked = [...rest].sort((a, b) => {
    const d = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
    return d !== 0 ? d : a.position - b.position;
  });
  return [...pinnedIds, ...ranked.map((i) => i.id)].slice(0, count);
}

/** Orders the options of a choice group by how often each was picked. */
export function sortOptionsByUse<T extends { id: string; position: number }>(
  options: T[],
  events: { optionId?: string; at: number }[],
  now: number,
): T[] {
  const weight = new Map<string, number>();
  for (const e of events) {
    if (!e.optionId) continue;
    const ageDays = (now - e.at) / DAY_MS;
    if (ageDays < 0 || ageDays > WINDOW_DAYS) continue;
    weight.set(e.optionId, (weight.get(e.optionId) ?? 0) + Math.pow(0.5, ageDays / HALF_LIFE_DAYS));
  }
  return [...options].sort((a, b) => {
    const d = (weight.get(b.id) ?? 0) - (weight.get(a.id) ?? 0);
    return d !== 0 ? d : a.position - b.position;
  });
}
