/**
 * Word and sentence suggestions for the keyboard.
 *
 * Three sources feed it, in the order of how much they say about this person:
 *   1. sentences he has typed and spoken before (learned, stays on the phone);
 *   2. the sentences and words on his own tiles (so names and family words are known at once);
 *   3. a built-in list of common words, so it is useful on day one.
 *
 * Pure functions, no browser needed, so the rules can be unit tested.
 */
import { EN_WORDS, HI_WORDS } from '../vocab/wordlists';
import { canon, lower, partialWord, previousWord, sentenceKey, tokenize } from './text';
import type { Lang } from './types';

export interface Phrase {
  text: string;
  /** How often it was used (tile taps or times spoken). */
  uses: number;
  lastAt: number;
  /** Typed by the person himself (counts for more than a ready-made tile phrase). */
  typed: boolean;
}

export interface Suggestion {
  kind: 'word' | 'sentence';
  /** Shown on the key. */
  label: string;
  /** For a word: the word. For a sentence: the whole sentence. */
  text: string;
}

interface WordInfo {
  display: string;
  builtin: number;
  personal: number;
}

export interface Model {
  lang: Lang;
  words: Map<string, WordInfo>;
  /** previous word -> following word -> score */
  next: Map<string, Map<string, number>>;
  starts: Map<string, number>;
  phrases: { text: string; key: string; score: number; typed: boolean; lastAt: number }[];
}

const BUILTIN: Record<Lang, string[]> = { en: EN_WORDS, hi: HI_WORDS };
const DAY = 86_400_000;

/** More use and more recent use give a bigger number. */
function weightOf(p: Phrase, now: number): number {
  const base = 1 + Math.log2(1 + Math.max(0, p.uses));
  const ageDays = Math.max(0, now - p.lastAt) / DAY;
  const recent = 1 / (1 + ageDays / 30);
  return (p.typed ? 2 : 1) * base * (0.5 + recent);
}

function bump<K>(m: Map<K, number>, k: K, by: number): void {
  m.set(k, (m.get(k) ?? 0) + by);
}

export function buildModel(lang: Lang, phrases: Phrase[], now: number): Model {
  const words = new Map<string, WordInfo>();
  const builtin = BUILTIN[lang];
  builtin.forEach((w, i) => {
    const key = lower(w);
    if (!words.has(key)) words.set(key, { display: canon(w), builtin: 1 / (1 + i / 60), personal: 0 });
  });

  const next = new Map<string, Map<string, number>>();
  const starts = new Map<string, number>();
  const list: Model['phrases'] = [];

  for (const p of phrases) {
    const text = canon(p.text).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const w = weightOf(p, now);
    const toks = tokenize(text);
    toks.forEach((tok, i) => {
      const key = lower(tok);
      const info = words.get(key);
      // A name written with a capital letter keeps it; a built-in common word keeps its own spelling.
      if (info) {
        info.personal += w;
        if (!BUILTIN[lang].some((b) => lower(b) === key) && tok !== tok.toLocaleLowerCase('en')) info.display = tok;
      } else {
        words.set(key, { display: tok, builtin: 0, personal: w });
      }
      if (i === 0) bump(starts, key, w);
      if (i > 0) {
        const prev = lower(toks[i - 1]);
        let row = next.get(prev);
        if (!row) next.set(prev, (row = new Map()));
        bump(row, key, w);
      }
    });
    // A single word on a tile helps word suggestions but is not offered as a whole sentence.
    if (toks.length >= 2 || p.typed) list.push({ text, key: sentenceKey(text), score: w, typed: p.typed, lastAt: p.lastAt });
  }
  return { lang, words, next, starts, phrases: list };
}

function wordScore(info: WordInfo): number {
  return info.personal * 1.0 + info.builtin * 1.5;
}

export interface SuggestOptions {
  /** Total keys to fill. */
  slots?: number;
}

/**
 * Up to `slots` suggestions for the text typed so far.
 * A matching whole sentence (if any) comes first, then words.
 */
export function suggest(model: Model, text: string, opts: SuggestOptions = {}): Suggestion[] {
  const slots = opts.slots ?? 3;
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const t = canon(text);

  // 1. One whole sentence.
  const key = sentenceKey(t);
  let sentence: Model['phrases'][number] | undefined;
  if (key) {
    sentence = model.phrases
      .filter((p) => p.key.startsWith(key) && p.key.length > key.length)
      .sort((a, b) => b.score - a.score || a.key.length - b.key.length)[0];
  } else {
    // Nothing typed yet: offer the sentence he typed most recently.
    sentence = model.phrases.filter((p) => p.typed).sort((a, b) => b.lastAt - a.lastAt)[0];
  }
  if (sentence) {
    out.push({ kind: 'sentence', label: sentence.text, text: sentence.text });
    seen.add(sentence.key);
  }

  // 2. Words.
  const partial = partialWord(t);
  const prev = lower(previousWord(t));
  const follow = prev ? model.next.get(prev) : undefined;
  const lp = lower(partial);

  const scored: { word: string; score: number }[] = [];
  if (lp) {
    for (const [key2, info] of model.words) {
      if (!key2.startsWith(lp)) continue;
      if (key2 === lp && model.words.size > 1) {
        // Exactly what he typed: still useful (adds the space), but not ahead of longer matches.
      }
      let s = wordScore(info);
      const f = follow?.get(key2);
      if (f) s += f * 2;
      if (key2 === lp) s *= 0.6;
      scored.push({ word: info.display, score: s });
    }
  } else {
    const pool = new Map<string, number>();
    if (follow) for (const [k, v] of follow) pool.set(k, (pool.get(k) ?? 0) + v * 3);
    if (!prev) for (const [k, v] of model.starts) pool.set(k, (pool.get(k) ?? 0) + v * 2);
    for (const [k, info] of model.words) pool.set(k, (pool.get(k) ?? 0) + wordScore(info) * (follow ? 0.5 : 1));
    for (const [k, s] of pool) scored.push({ word: model.words.get(k)?.display ?? k, score: s });
  }
  scored.sort((a, b) => b.score - a.score || a.word.length - b.word.length || (a.word < b.word ? -1 : 1));

  for (const s of scored) {
    if (out.length >= slots) break;
    const k = lower(s.word);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ kind: 'word', label: s.word, text: s.word });
  }
  return out.slice(0, slots);
}
