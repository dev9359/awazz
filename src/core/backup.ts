/**
 * Backup and restore. One JSON file holds the phrases, categories, choice options,
 * photos and recordings (as base64). Usage history and the PIN are never included.
 * Until live sync exists (Milestone C) this is how edits move between phones.
 */
import { db, loadSettings, saveSettings, type AwaazDB } from './db';
import type { Category, Item, ItemOption, MediaRow, Settings } from './types';
import { AUDIO_MIME, DataError, IMAGE_MIME, cleanCategory, cleanItem, cleanOption, isNum, isStr } from './clean';
import { addTombstones } from './tombstones';

export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 80 * 1024 * 1024;

export interface BackupMedia {
  id: string;
  kind: 'image' | 'audio';
  mime: string;
  data: string;
  updatedAt: number;
}

export interface Backup {
  app: 'awaaz';
  version: number;
  exportedAt: string;
  categories: Category[];
  items: Item[];
  options: ItemOption[];
  media: BackupMedia[];
  settings?: Partial<Settings>;
}

// Settings that may travel in a backup. The PIN and set-up state stay on the phone.
const SETTING_RANGES: Record<string, [number, number] | 'bool' | string[]> = {
  uiLang: ['en', 'hi'],
  showSecondLabel: 'bool',
  confirmMode: ['double', 'hold', 'single'],
  doubleWindowMs: [500, 4000],
  holdMs: [300, 2000],
  lockoutMs: [300, 3000],
  cols: [1, 3],
  rows: [2, 4],
  likelyCount: [0, 4],
  speechRate: [0.5, 1.3],
  helpConfirm: ['same', 'single'],
  navSingleTap: 'bool',
  armSound: 'bool',
  theme: ['dark', 'light', 'auto'],
  recordingBoost: ['off', 'louder', 'loudest'],
  attentionChime: 'bool',
};

export function cleanSettings(raw: unknown): Partial<Settings> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, rule] of Object.entries(SETTING_RANGES)) {
    const v = (raw as Record<string, unknown>)[k];
    if (v === undefined) continue;
    if (rule === 'bool') {
      if (typeof v === 'boolean') out[k] = v;
    } else if (Array.isArray(rule) && typeof rule[0] === 'string') {
      if (typeof v === 'string' && (rule as string[]).includes(v)) out[k] = v;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      const [lo, hi] = rule as [number, number];
      out[k] = Math.min(hi, Math.max(lo, v));
    }
  }
  return out as Partial<Settings>;
}

// ---------- base64 ----------

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

export function base64ToBlob(data: string, mime: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// ---------- export ----------

export async function buildBackup(database: AwaazDB = db, withSettings = true): Promise<Backup> {
  const [categories, items, options, media] = await Promise.all([
    database.categories.toArray(),
    database.items.toArray(),
    database.options.toArray(),
    database.media.toArray(),
  ]);
  const used = new Set<string>();
  for (const r of [...items, ...options]) {
    if (r.mediaId) used.add(r.mediaId);
    for (const id of Object.values(r.audio)) if (id) used.add(id);
  }
  const out: BackupMedia[] = [];
  for (const m of media) {
    if (!used.has(m.id)) continue;
    out.push({ id: m.id, kind: m.kind, mime: m.mime, data: await blobToBase64(m.blob), updatedAt: m.updatedAt });
  }
  const settings = withSettings ? cleanSettings(await loadSettings(database)) : undefined;
  return { app: 'awaaz', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), categories, items, options, media: out, settings };
}

export async function exportBackupFile(database: AwaazDB = db): Promise<Blob> {
  return new Blob([JSON.stringify(await buildBackup(database))], { type: 'application/json' });
}

// ---------- import ----------

export class BackupError extends Error {}

/** Checks a parsed file and returns clean rows. Throws BackupError with a readable reason. */
export function validateBackup(raw: unknown): Backup {
  if (!raw || typeof raw !== 'object') throw new BackupError('This is not an Awaaz backup.');
  const b = raw as Record<string, unknown>;
  if (b.app !== 'awaaz') throw new BackupError('This is not an Awaaz backup.');
  if (!isNum(b.version) || b.version > BACKUP_VERSION) throw new BackupError('This backup is from a newer version of Awaaz. Update the app first.');
  for (const k of ['categories', 'items', 'options', 'media']) {
    if (!Array.isArray(b[k])) throw new BackupError(`The backup is damaged (missing ${k}).`);
  }
  const now = Date.now();

  const wrap = <T,>(label: string, i: number, fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof DataError) throw new BackupError(`${label} ${i + 1} is damaged.`);
      throw e;
    }
  };

  const categories: Category[] = (b.categories as unknown[]).map((c, i) => wrap('Category', i, () => cleanCategory(c, i, now)));
  const catIds = new Set(categories.map((c) => c.id));

  const items: Item[] = (b.items as unknown[]).map((x, i) => {
    const row = wrap('Tile', i, () => cleanItem(x, i, now));
    if (!catIds.has(row.categoryId)) throw new BackupError(`Tile "${row.labels.en}" points to a missing category.`);
    return row;
  });
  const itemIds = new Set(items.map((i) => i.id));

  const options: ItemOption[] = (b.options as unknown[]).map((x, i) => {
    const row = wrap('Option', i, () => cleanOption(x, i, now));
    if (!itemIds.has(row.itemId)) throw new BackupError(`Option "${row.labels.en}" points to a missing tile.`);
    return row;
  });

  const media: BackupMedia[] = (b.media as unknown[]).map((x, i) => {
    const r = x as Partial<BackupMedia>;
    if (!isStr(r.id) || typeof r.data !== 'string' || typeof r.mime !== 'string') throw new BackupError(`Media file ${i + 1} is damaged.`);
    const kind = r.kind === 'audio' ? 'audio' : 'image';
    if (kind === 'image' ? !IMAGE_MIME.test(r.mime) : !AUDIO_MIME.test(r.mime)) throw new BackupError(`Media file ${i + 1} has an unsupported type.`);
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(r.data)) throw new BackupError(`Media file ${i + 1} is damaged.`);
    return { id: r.id, kind, mime: r.mime, data: r.data, updatedAt: isNum(r.updatedAt) ? r.updatedAt : now };
  });

  return {
    app: 'awaaz',
    version: b.version as number,
    exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
    categories,
    items,
    options,
    media,
    settings: cleanSettings(b.settings),
  };
}

export function parseBackupText(text: string): Backup {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('The backup file is too large.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not a valid backup.');
  }
  return validateBackup(raw);
}

async function missingIds(table: { toCollection(): { primaryKeys(): Promise<unknown[]> } }, keep: { id: string }[]): Promise<string[]> {
  const keepIds = new Set(keep.map((r) => r.id));
  return ((await table.toCollection().primaryKeys()) as string[]).filter((id) => !keepIds.has(id));
}

async function newerRows<T extends { id: string; updatedAt: number }>(
  rows: T[],
  table: { get(id: string): PromiseLike<{ updatedAt: number } | undefined> },
): Promise<T[]> {
  const keep: T[] = [];
  for (const r of rows) {
    const cur = await table.get(r.id);
    if (!cur || r.updatedAt > cur.updatedAt) keep.push(r);
  }
  return keep;
}

export interface ImportResult {
  categories: number;
  items: number;
  options: number;
  media: number;
}

/**
 * replace: the phone's vocabulary becomes exactly the backup.
 * merge:   backup rows are added; a row with the same id is replaced only if the backup copy is newer.
 */
export async function importBackup(backup: Backup, mode: 'replace' | 'merge', database: AwaazDB = db): Promise<ImportResult> {
  const mediaRows: MediaRow[] = backup.media.map((m) => ({
    id: m.id,
    kind: m.kind,
    mime: m.mime,
    blob: base64ToBlob(m.data, m.mime),
    updatedAt: m.updatedAt,
  }));

  const counts: ImportResult = { categories: 0, items: 0, options: 0, media: 0 };
  await database.transaction('rw', [database.categories, database.items, database.options, database.media, database.tombstones], async () => {
    if (mode === 'replace') {
      // Rows that disappear must be reported as deletions so other phones remove them too.
      await addTombstones('category', await missingIds(database.categories, backup.categories), database);
      await addTombstones('item', await missingIds(database.items, backup.items), database);
      await addTombstones('option', await missingIds(database.options, backup.options), database);
      await addTombstones('media', await missingIds(database.media, mediaRows), database);
      await Promise.all([database.categories.clear(), database.items.clear(), database.options.clear(), database.media.clear()]);
      await database.categories.bulkPut(backup.categories);
      await database.items.bulkPut(backup.items);
      await database.options.bulkPut(backup.options);
      await database.media.bulkPut(mediaRows);
      counts.categories = backup.categories.length;
      counts.items = backup.items.length;
      counts.options = backup.options.length;
      counts.media = mediaRows.length;
      return;
    }
    const cats = await newerRows(backup.categories, database.categories);
    const its = await newerRows(backup.items, database.items);
    const ops = await newerRows(backup.options, database.options);
    const med = await newerRows(mediaRows, database.media);
    await database.categories.bulkPut(cats);
    await database.items.bulkPut(its);
    await database.options.bulkPut(ops);
    await database.media.bulkPut(med);
    counts.categories = cats.length;
    counts.items = its.length;
    counts.options = ops.length;
    counts.media = med.length;
  });

  if (mode === 'replace' && backup.settings && Object.keys(backup.settings).length) {
    await saveSettings(backup.settings, database);
  }
  return counts;
}
