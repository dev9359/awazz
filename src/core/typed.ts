/** Sentences he has typed and spoken: they make the keyboard's suggestions his own. */
import { db, type AwaazDB } from './db';
import type { Phrase } from './predict';
import { cleanSpoken, sentenceKey } from './text';
import type { Lang } from './types';

const KEEP = 300;
const MIN_LEN = 2;
const MAX_LEN = 300;

/** Devanagari in the text means Hindi; otherwise Latin letters mean English; else the fallback. */
export function scriptLang(text: string, fallback: Lang): Lang {
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  if (/[A-Za-z]/.test(text)) return 'en';
  return fallback;
}

export async function recordTyped(raw: string, fallback: Lang, database: AwaazDB = db, now = Date.now()): Promise<void> {
  const text = cleanSpoken(raw);
  if (text.length < MIN_LEN || text.length > MAX_LEN) return;
  const lang = scriptLang(text, fallback);
  const key = `${lang}|${sentenceKey(text)}`;
  await database.transaction('rw', database.typed, async () => {
    const old = await database.typed.get(key);
    await database.typed.put({ key, lang, text, count: (old?.count ?? 0) + 1, lastAt: now });
    const total = await database.typed.count();
    if (total > KEEP) {
      const drop = await database.typed.orderBy('lastAt').limit(total - KEEP).primaryKeys();
      await database.typed.bulkDelete(drop);
    }
  });
}

export async function loadTyped(lang: Lang, database: AwaazDB = db): Promise<Phrase[]> {
  const rows = await database.typed.where('lastAt').above(0).toArray();
  return rows.filter((r) => r.lang === lang).map((r) => ({ text: r.text, uses: r.count, lastAt: r.lastAt, typed: true }));
}

export async function clearTyped(database: AwaazDB = db): Promise<void> {
  await database.typed.clear();
}
