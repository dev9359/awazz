import Dexie, { type Table } from 'dexie';
import { buildStarter } from '../vocab/starter';
import type { Category, Item, ItemOption, Lang, MediaRow, Settings, SyncKind, UsageEvent } from './types';

export interface Tombstone {
  kind: SyncKind;
  id: string;
  updatedAt: number;
}

/** What the server last agreed on for each row. A row is unsent when it is newer than this. */
export interface SyncStateRow {
  kind: SyncKind;
  id: string;
  updatedAt: number;
}

/** A sentence he typed and spoke. Stays on this phone: never synced, never in backups. */
export interface TypedRow {
  /** lang + normalised sentence */
  key: string;
  lang: Lang;
  text: string;
  count: number;
  lastAt: number;
}

interface KV {
  key: string;
  value: unknown;
}

export class AwaazDB extends Dexie {
  categories!: Table<Category, string>;
  items!: Table<Item, string>;
  options!: Table<ItemOption, string>;
  media!: Table<MediaRow, string>;
  usage!: Table<UsageEvent, number>;
  kv!: Table<KV, string>;
  tombstones!: Table<Tombstone, [SyncKind, string]>;
  syncState!: Table<SyncStateRow, [SyncKind, string]>;
  typed!: Table<TypedRow, string>;

  constructor(name = 'awaaz') {
    super(name);
    this.version(1).stores({
      categories: 'id, position',
      items: 'id, categoryId, position',
      options: 'id, itemId, position',
      media: 'id',
      usage: '++id, itemId, at',
      kv: 'key',
    });
    this.version(2).stores({
      tombstones: '[kind+id]',
      syncState: '[kind+id]',
    });
    this.version(3).stores({
      typed: 'key, lastAt',
    });
  }
}

export const db = new AwaazDB();

export const DEFAULT_SETTINGS: Settings = {
  uiLang: 'hi',
  showSecondLabel: true,
  confirmMode: 'double',
  doubleWindowMs: 1500,
  holdMs: 700,
  lockoutMs: 1200,
  cols: 2,
  rows: 3,
  likelyCount: 3,
  speechRate: 0.9,
  helpConfirm: 'same',
  navSingleTap: false,
  armSound: true,
  theme: 'dark',
  pinHash: null,
  setupDone: false,
  deviceMode: null,
  keyboardEnabled: true,
  keyboardSize: 'medium',
  keyboardConfirm: 'single',
  predictions: true,
  scanMode: 'off',
  scanMs: 1500,
  recordingBoost: 'louder',
  attentionChime: false,
};

const USAGE_KEEP = 5000;

/** Fills an empty database with the starter vocabulary. Never overwrites edits. */
export async function ensureSeeded(database: AwaazDB = db): Promise<void> {
  const seeded = await database.kv.get('seeded');
  if (seeded) return;
  // Starter rows carry updatedAt 0 so they can never overwrite a real edit made on another phone.
  const data = buildStarter(0);
  await database.transaction('rw', [database.categories, database.items, database.options, database.kv], async () => {
    await database.categories.bulkPut(data.categories);
    await database.items.bulkPut(data.items);
    await database.options.bulkPut(data.options);
    await database.kv.put({ key: 'seeded', value: 1 });
  });
}

export async function loadSettings(database: AwaazDB = db): Promise<Settings> {
  const row = await database.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>, database: AwaazDB = db): Promise<Settings> {
  const next = { ...(await loadSettings(database)), ...patch };
  await database.kv.put({ key: 'settings', value: next });
  return next;
}

export async function logUsage(itemId: string, optionId?: string, database: AwaazDB = db): Promise<void> {
  await database.usage.add({ itemId, optionId, at: Date.now() });
}

/** Keeps the usage log small so the phone stays fast. */
export async function trimUsage(database: AwaazDB = db): Promise<void> {
  const total = await database.usage.count();
  if (total <= USAGE_KEEP) return;
  const keys = await database.usage.orderBy('at').limit(total - USAGE_KEEP).primaryKeys();
  await database.usage.bulkDelete(keys);
}

/** Asks the browser not to evict our data. Best effort. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* ignore */
  }
  return false;
}

export async function sha256(text: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    // Non-secure context fallback. The PIN only prevents accidental entry.
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return `x${h}`;
  }
}

export const DEFAULT_PIN = '1234';

export async function checkPin(pin: string, stored: string | null): Promise<boolean> {
  const hash = await sha256(`awaaz:${pin}`);
  if (stored === null) return hash === (await sha256(`awaaz:${DEFAULT_PIN}`));
  return hash === stored;
}

export async function hashPin(pin: string): Promise<string> {
  return sha256(`awaaz:${pin}`);
}
