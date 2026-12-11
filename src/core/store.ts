/**
 * Editing operations for the family editor: categories, phrases, options, people,
 * photos and recordings. Every function takes an optional database so tests can
 * use a throwaway one.
 */
import { db, type AwaazDB } from './db';
import { buildStarter } from '../vocab/starter';
import { addTombstones } from './tombstones';
import type { Category, Item, ItemKind, ItemOption, Lang, Localized, MediaRow } from './types';
import { LANGS } from './types';

export class EditError extends Error {}

export function newId(prefix: string): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rnd}`;
}

/** Fills a missing language with the other one so a tile never shows an empty label. */
export function fillLocalized(v: Partial<Localized>): Localized {
  const en = (v.en ?? '').trim();
  const hi = (v.hi ?? '').trim();
  return { en: en || hi, hi: hi || en };
}

const COLOR = /^#[0-9a-fA-F]{6}$/;

// ---------- Media ----------

export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;

export async function putMedia(
  blob: Blob,
  kind: MediaRow['kind'],
  database: AwaazDB = db,
  id: string = newId('m'),
): Promise<string> {
  if (blob.size === 0) throw new EditError('The file is empty.');
  if (blob.size > MAX_MEDIA_BYTES) throw new EditError('The file is too large.');
  await database.media.put({ id, kind, mime: blob.type || (kind === 'image' ? 'image/jpeg' : 'audio/webm'), blob, updatedAt: Date.now() });
  return id;
}

export async function deleteMedia(ids: (string | undefined)[], database: AwaazDB = db): Promise<void> {
  const real = ids.filter((x): x is string => !!x);
  if (!real.length) return;
  const rows = await database.media.bulkGet(real);
  await addTombstones('media', real.filter((_, i) => rows[i]), database);
  await database.media.bulkDelete(real);
}

function mediaIdsOf(row: { mediaId?: string; audio: Partial<Record<Lang, string>> }): string[] {
  return [row.mediaId, ...Object.values(row.audio)].filter((x): x is string => !!x);
}

// ---------- Ordering ----------

async function nextPosition(table: 'categories' | 'items' | 'options', filter: (x: { position: number }) => boolean, database: AwaazDB): Promise<number> {
  const rows = (await database[table].toArray()) as { position: number }[];
  const mine = rows.filter(filter);
  return mine.length ? Math.max(...mine.map((r) => r.position)) + 1 : 0;
}

function swapIn<T extends { id: string; position: number; updatedAt: number }>(rows: T[], id: string, dir: -1 | 1): T[] | null {
  const sorted = [...rows].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const i = sorted.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sorted.length) return null;
  [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  const now = Date.now();
  return sorted.map((r, idx) => ({ ...r, position: idx, updatedAt: now }));
}

export async function moveCategory(id: string, dir: -1 | 1, database: AwaazDB = db): Promise<void> {
  const next = swapIn(await database.categories.toArray(), id, dir);
  if (next) await database.categories.bulkPut(next);
}

export async function moveItem(id: string, dir: -1 | 1, database: AwaazDB = db): Promise<void> {
  const item = await database.items.get(id);
  if (!item) return;
  const sibs = await database.items.where('categoryId').equals(item.categoryId).toArray();
  const next = swapIn(sibs, id, dir);
  if (next) await database.items.bulkPut(next);
}

export async function moveOption(id: string, dir: -1 | 1, database: AwaazDB = db): Promise<void> {
  const opt = await database.options.get(id);
  if (!opt) return;
  const sibs = await database.options.where('itemId').equals(opt.itemId).toArray();
  const next = swapIn(sibs, id, dir);
  if (next) await database.options.bulkPut(next);
}

// ---------- Categories ----------

export type CategoryInput = Partial<Omit<Category, 'names'>> & { names?: Partial<Localized> };

export async function saveCategory(input: CategoryInput, database: AwaazDB = db): Promise<Category> {
  const existing = input.id ? await database.categories.get(input.id) : undefined;
  const names = fillLocalized({ ...existing?.names, ...input.names });
  if (!names.en) throw new EditError('Give the category a name.');
  const color = input.color ?? existing?.color ?? '#455a64';
  if (!COLOR.test(color)) throw new EditError('Colour must look like #1a2b3c.');
  const row: Category = {
    id: existing?.id ?? input.id ?? newId('c'),
    names,
    color,
    emoji: input.emoji !== undefined ? input.emoji.trim() || undefined : existing?.emoji,
    position: existing?.position ?? input.position ?? (await nextPosition('categories', () => true, database)),
    hidden: input.hidden ?? existing?.hidden ?? false,
    updatedAt: Date.now(),
  };
  await database.categories.put(row);
  return row;
}

export async function deleteCategory(id: string, database: AwaazDB = db): Promise<void> {
  await database.transaction('rw', [database.categories, database.items, database.options, database.media, database.tombstones], async () => {
    const items = await database.items.where('categoryId').equals(id).toArray();
    for (const it of items) await removeItemRows(it, database);
    await addTombstones('category', [id], database);
    await database.categories.delete(id);
  });
}

// ---------- Items ----------

export type ItemInput = Partial<Omit<Item, 'labels' | 'speak'>> & { labels?: Partial<Localized>; speak?: Partial<Localized> };

export async function saveItem(input: ItemInput, database: AwaazDB = db): Promise<Item> {
  const existing = input.id ? await database.items.get(input.id) : undefined;
  const categoryId = input.categoryId ?? existing?.categoryId;
  if (!categoryId || !(await database.categories.get(categoryId))) throw new EditError('Choose a category.');

  const labels = fillLocalized({ ...existing?.labels, ...input.labels });
  if (!labels.en) throw new EditError('Give the tile a name.');
  // Spoken text falls back to the label so a tile is never silent.
  const spokenRaw = { ...existing?.speak, ...input.speak };
  const speak = fillLocalized({
    en: (spokenRaw.en ?? '').trim() || labels.en,
    hi: (spokenRaw.hi ?? '').trim() || labels.hi,
  });

  const movedCategory = existing && existing.categoryId !== categoryId;
  const position =
    !existing || movedCategory
      ? await nextPosition('items', (x) => (x as Item).categoryId === categoryId, database)
      : existing.position;

  const row: Item = {
    id: existing?.id ?? input.id ?? newId('i'),
    categoryId,
    kind: (input.kind ?? existing?.kind ?? 'phrase') as ItemKind,
    labels,
    speak,
    audio: input.audio ?? existing?.audio ?? {},
    mediaId: 'mediaId' in input ? input.mediaId : existing?.mediaId,
    emoji: input.emoji !== undefined ? input.emoji.trim() || undefined : existing?.emoji,
    pinned: input.pinned ?? existing?.pinned ?? false,
    position,
    hidden: input.hidden ?? existing?.hidden ?? false,
    updatedAt: Date.now(),
    meta: input.meta ?? existing?.meta,
  };
  await database.items.put(row);
  return row;
}

async function removeItemRows(item: Item, database: AwaazDB): Promise<void> {
  const opts = await database.options.where('itemId').equals(item.id).toArray();
  await deleteMedia([...mediaIdsOf(item), ...opts.flatMap(mediaIdsOf)], database);
  await addTombstones('option', opts.map((o) => o.id), database);
  await database.options.bulkDelete(opts.map((o) => o.id));
  await addTombstones('item', [item.id], database);
  await database.items.delete(item.id);
}

export async function deleteItem(id: string, database: AwaazDB = db): Promise<void> {
  await database.transaction('rw', [database.items, database.options, database.media, database.tombstones], async () => {
    const item = await database.items.get(id);
    if (item) await removeItemRows(item, database);
  });
}

// ---------- Options (choice groups) ----------

export type OptionInput = Partial<Omit<ItemOption, 'labels' | 'speak'>> & { labels?: Partial<Localized>; speak?: Partial<Localized> };

export async function saveOption(input: OptionInput, database: AwaazDB = db): Promise<ItemOption> {
  const existing = input.id ? await database.options.get(input.id) : undefined;
  const itemId = input.itemId ?? existing?.itemId;
  const parent = itemId ? await database.items.get(itemId) : undefined;
  if (!parent || parent.kind !== 'choice') throw new EditError('Options belong to a choice tile.');
  const labels = fillLocalized({ ...existing?.labels, ...input.labels });
  if (!labels.en) throw new EditError('Give the option a name.');
  const spokenRaw = { ...existing?.speak, ...input.speak };
  const speak = fillLocalized({ en: (spokenRaw.en ?? '').trim() || labels.en, hi: (spokenRaw.hi ?? '').trim() || labels.hi });
  const swatch = 'swatch' in input ? input.swatch : existing?.swatch;
  if (swatch && !COLOR.test(swatch)) throw new EditError('Colour must look like #1a2b3c.');
  const row: ItemOption = {
    id: existing?.id ?? input.id ?? `${itemId}:${newId('o')}`,
    itemId: itemId!,
    labels,
    speak,
    audio: input.audio ?? existing?.audio ?? {},
    mediaId: 'mediaId' in input ? input.mediaId : existing?.mediaId,
    swatch: swatch || undefined,
    position: existing?.position ?? (await nextPosition('options', (x) => (x as ItemOption).itemId === itemId, database)),
    updatedAt: Date.now(),
  };
  await database.options.put(row);
  return row;
}

export async function deleteOption(id: string, database: AwaazDB = db): Promise<void> {
  const o = await database.options.get(id);
  if (!o) return;
  await database.transaction('rw', [database.options, database.media, database.tombstones], async () => {
    await deleteMedia(mediaIdsOf(o), database);
    await addTombstones('option', [id], database);
    await database.options.delete(id);
  });
}

// ---------- People ----------

export const PEOPLE_CATEGORY = 'people';

/** The sentence spoken when a person's tile is chosen. */
export function personSpeak(name: string, lang: Lang): string {
  const n = name.trim();
  return lang === 'hi' ? `${n}, कृपया यहाँ आइए।` : `${n}, please come here.`;
}

export async function savePerson(
  input: {
    id?: string;
    name: Partial<Localized>;
    emoji?: string;
    mediaId?: string;
    pinned?: boolean;
    hidden?: boolean;
    /** Custom spoken sentence. Empty means the default "<name>, please come here." */
    speak?: Partial<Localized>;
    audio?: Partial<Record<Lang, string>>;
  },
  database: AwaazDB = db,
): Promise<Item> {
  const name = fillLocalized(input.name);
  if (!name.en) throw new EditError("Enter the person's name.");
  if (!(await database.categories.get(PEOPLE_CATEGORY))) {
    await saveCategory({ id: PEOPLE_CATEGORY, names: { en: 'People', hi: 'लोग' }, color: '#00838f', emoji: '👥' }, database);
  }
  const row: ItemInput = {
    id: input.id,
    categoryId: PEOPLE_CATEGORY,
    kind: 'person',
    labels: name,
    speak: {
      en: input.speak?.en?.trim() || personSpeak(name.en, 'en'),
      hi: input.speak?.hi?.trim() || personSpeak(name.hi, 'hi'),
    },
    emoji: input.emoji ?? '🙂',
    pinned: input.pinned,
    hidden: input.hidden,
    meta: { person: true },
  };
  if ('mediaId' in input) row.mediaId = input.mediaId;
  if (input.audio) row.audio = input.audio;
  return saveItem(row, database);
}

// ---------- Reset ----------

/** Restores the starter vocabulary. Removes all edits, photos and recordings. Usage history is kept. */
export async function resetToStarter(database: AwaazDB = db): Promise<void> {
  const now = Date.now();
  // Reset rows are real edits (newer than anything before), so every phone follows the reset.
  const data = buildStarter(now);
  await database.transaction('rw', [database.categories, database.items, database.options, database.media, database.tombstones], async () => {
    const keep = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
    const gone = async (table: { toCollection(): { primaryKeys(): Promise<unknown[]> } }, rows: { id: string }[]) => {
      const k = keep(rows);
      return ((await table.toCollection().primaryKeys()) as string[]).filter((id) => !k.has(id));
    };
    await addTombstones('category', await gone(database.categories, data.categories), database, now);
    await addTombstones('item', await gone(database.items, data.items), database, now);
    await addTombstones('option', await gone(database.options, data.options), database, now);
    await addTombstones('media', await gone(database.media, []), database, now);
    await database.categories.clear();
    await database.items.clear();
    await database.options.clear();
    await database.media.clear();
    await database.tombstones.where('[kind+id]').anyOf([...data.categories.map((c) => ['category', c.id]), ...data.items.map((i) => ['item', i.id]), ...data.options.map((o) => ['option', o.id])]).delete();
    await database.categories.bulkPut(data.categories);
    await database.items.bulkPut(data.items);
    await database.options.bulkPut(data.options);
  });
}

export { LANGS };
