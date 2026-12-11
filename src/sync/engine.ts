/**
 * Sync engine. Local-first: the app always works from its own database. This file
 * only exchanges changes with a server through the small `Remote` interface.
 *
 * Rules (the same on every phone, so every phone ends with the same data):
 *  - The newest `updatedAt` wins, per row. On equal timestamps the server's copy (the first
 *    one it saw) wins, so all phones agree.
 *  - Deleting is a change too. A deletion is a "tombstone" with a time. A later edit
 *    beats an earlier deletion and the other way round.
 *  - Starter rows have updatedAt 0. They are never sent and never beat a real edit.
 *  - Photos and recordings never change once made (a new recording gets a new id), so
 *    they are sent once and fetched once.
 */
import { db, type AwaazDB } from '../core/db';
import { DataError, cleanCategory, cleanItem, cleanMediaMeta, cleanOption } from '../core/clean';
import type { MediaRow, SyncKind } from '../core/types';
import type { PulledRecord, Remote, RemoteRecord, SyncReport } from './types';

const PAGE = 500;
const PUSH_BATCH = 100;
const CURSOR_KEY = 'syncCursor';

type RowTable = AwaazDB['categories'] | AwaazDB['items'] | AwaazDB['options'];

function rowTable(database: AwaazDB, kind: Exclude<SyncKind, 'media'>): RowTable {
  return kind === 'category' ? database.categories : kind === 'item' ? database.items : database.options;
}

function cleanRow(kind: Exclude<SyncKind, 'media'>, raw: unknown) {
  return kind === 'category' ? cleanCategory(raw) : kind === 'item' ? cleanItem(raw) : cleanOption(raw);
}

export async function getCursor(database: AwaazDB = db): Promise<number> {
  const row = await database.kv.get(CURSOR_KEY);
  return typeof row?.value === 'number' ? row.value : 0;
}

/** Forget everything about a server, e.g. when signing out or joining another family. */
export async function resetSyncState(database: AwaazDB = db): Promise<void> {
  await database.transaction('rw', [database.kv, database.syncState, database.tombstones], async () => {
    await database.kv.delete(CURSOR_KEY);
    await database.syncState.clear();
    await database.tombstones.clear();
  });
}

interface DirtyRow {
  kind: SyncKind;
  id: string;
  updatedAt: number;
}

async function baselines(database: AwaazDB): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const s of await database.syncState.toArray()) map.set(`${s.kind}:${s.id}`, s.updatedAt);
  return map;
}

/** Rows and deletions the server has not seen yet. */
export async function findPending(database: AwaazDB = db): Promise<DirtyRow[]> {
  const base = await baselines(database);
  const out: DirtyRow[] = [];
  const check = (kind: SyncKind, id: string, updatedAt: number) => {
    if (updatedAt > (base.get(`${kind}:${id}`) ?? 0)) out.push({ kind, id, updatedAt });
  };
  for (const r of await database.categories.toArray()) check('category', r.id, r.updatedAt);
  for (const r of await database.items.toArray()) check('item', r.id, r.updatedAt);
  for (const r of await database.options.toArray()) check('option', r.id, r.updatedAt);
  for (const r of await database.media.toArray()) check('media', r.id, r.updatedAt);
  for (const t of await database.tombstones.toArray()) check(t.kind, t.id, t.updatedAt);
  return out;
}

export async function countPending(database: AwaazDB = db): Promise<number> {
  return (await findPending(database)).length;
}

// ---------------------------------------------------------------- pull

async function applyPage(page: PulledRecord[], blobs: Map<string, Blob>, database: AwaazDB, report: SyncReport) {
  await database.transaction('rw', [database.categories, database.items, database.options, database.media, database.tombstones, database.syncState], async () => {
    for (const r of page) {
      try {
        const changed = await applyOne(r, blobs, database);
        if (changed) report.applied++;
      } catch (e) {
        if (e instanceof DataError) {
          report.skipped++;
          continue;
        }
        throw e;
      }
    }
  });
}

/** Returns true when local data changed. */
async function applyOne(r: PulledRecord, blobs: Map<string, Blob>, database: AwaazDB): Promise<boolean> {
  const stateKey: [SyncKind, string] = [r.kind, r.id];
  const tomb = await database.tombstones.get(stateKey);
  const setState = () => database.syncState.put({ kind: r.kind, id: r.id, updatedAt: r.updatedAt });

  if (r.kind === 'media') {
    const row = await database.media.get(r.id);
    if (r.deleted) {
      let changed = false;
      if (row && r.updatedAt >= row.updatedAt) {
        await database.media.delete(r.id);
        changed = true;
      }
      if (tomb && tomb.updatedAt <= r.updatedAt) await database.tombstones.delete(stateKey);
      await setState();
      return changed;
    }
    const meta = cleanMediaMeta(r.data);
    if (tomb && tomb.updatedAt >= r.updatedAt) {
      await setState();
      return false;
    }
    if (tomb) await database.tombstones.delete(stateKey);
    await setState();
    if (row) return false; // media never changes once made
    const blob = blobs.get(r.id);
    if (!blob) return false; // file not on the server (yet); nothing to show
    // keep the original type (e.g. audio/mp4 on iPhone); the file server may report a plainer one
    const typed = new Blob([blob], { type: meta.mime });
    await database.media.put({ id: r.id, kind: meta.kind, mime: meta.mime, blob: typed, updatedAt: r.updatedAt } satisfies MediaRow);
    return true;
  }

  const kind = r.kind;
  const table = rowTable(database, kind);
  const row = (await table.get(r.id)) as { updatedAt: number } | undefined;

  if (r.deleted) {
    let changed = false;
    if (row && r.updatedAt >= row.updatedAt) {
      await table.delete(r.id);
      changed = true;
    }
    if (tomb && tomb.updatedAt <= r.updatedAt) await database.tombstones.delete(stateKey);
    await setState();
    return changed;
  }

  const clean = cleanRow(kind, r.data);
  clean.updatedAt = r.updatedAt;
  if (tomb) {
    if (tomb.updatedAt >= r.updatedAt) {
      await setState(); // our deletion is newer; it is still pending and will be sent
      return false;
    }
    await database.tombstones.delete(stateKey);
  }
  await setState();
  if (!row) {
    await table.put(clean as never);
    return true;
  }
  if (r.updatedAt > row.updatedAt) {
    await table.put(clean as never);
    return true;
  }
  if (r.updatedAt === row.updatedAt) {
    // Same time on two phones: the server kept the first one it saw, so everyone follows the server.
    if (JSON.stringify(clean) !== JSON.stringify(cleanRow(kind, row))) {
      await table.put(clean as never);
      return true;
    }
  }
  return false; // local is newer; it will be sent
}

async function pull(remote: Remote, database: AwaazDB, report: SyncReport): Promise<void> {
  let cursor = await getCursor(database);
  for (;;) {
    const page = await remote.pull(cursor, PAGE);
    if (page.length === 0) return;
    report.pulled += page.length;

    // Download photos and recordings first, outside the database transaction.
    const blobs = new Map<string, Blob>();
    for (const r of page) {
      if (r.kind !== 'media' || r.deleted) continue;
      if (await database.media.get(r.id)) continue;
      const tomb = await database.tombstones.get(['media', r.id]);
      if (tomb && tomb.updatedAt >= r.updatedAt) continue;
      const blob = await remote.downloadMedia(r.id);
      if (blob) {
        blobs.set(r.id, blob);
        report.mediaDown++;
      }
    }

    await applyPage(page, blobs, database, report);
    cursor = page[page.length - 1].seq;
    await database.kv.put({ key: CURSOR_KEY, value: cursor });
    if (page.length < PAGE) return;
  }
}

// ---------------------------------------------------------------- push

async function push(remote: Remote, database: AwaazDB, report: SyncReport): Promise<void> {
  const pending = await findPending(database);
  if (pending.length === 0) return;

  const records: RemoteRecord[] = [];
  const goneMedia: string[] = [];
  const seen = new Set<string>();

  for (const p of pending) {
    if (seen.has(`${p.kind}:${p.id}`)) continue; // a row and its tombstone both listed
    seen.add(`${p.kind}:${p.id}`);
    const tomb = await database.tombstones.get([p.kind, p.id]);
    // A tombstone and a row can both exist only if the row was brought back; the newer one counts.
    const live = p.kind === 'media' ? await database.media.get(p.id) : await rowTable(database, p.kind).get(p.id);
    if (tomb && (!live || tomb.updatedAt > (live as { updatedAt: number }).updatedAt)) {
      records.push({ kind: p.kind, id: p.id, data: null, updatedAt: tomb.updatedAt, deleted: true });
      if (p.kind === 'media') goneMedia.push(p.id);
      continue;
    }
    if (!live) continue;
    if (p.kind === 'media') {
      const m = live as MediaRow;
      await remote.uploadMedia(m.id, m.blob, m.mime);
      report.mediaUp++;
      records.push({ kind: 'media', id: m.id, data: { kind: m.kind, mime: m.mime }, updatedAt: m.updatedAt, deleted: false });
    } else {
      records.push({ kind: p.kind, id: p.id, data: live, updatedAt: (live as { updatedAt: number }).updatedAt, deleted: false });
    }
  }

  for (let i = 0; i < records.length; i += PUSH_BATCH) {
    const batch = records.slice(i, i + PUSH_BATCH);
    await remote.push(batch);
    // Remember what the server now has. An edit made while sending has a newer time and stays pending.
    await database.syncState.bulkPut(batch.map((r) => ({ kind: r.kind, id: r.id, updatedAt: r.updatedAt })));
    report.pushed += batch.length;
  }

  // Tidy up server files of deleted media. A failure here only leaves an unused file behind.
  for (const id of goneMedia) {
    try {
      await remote.deleteMedia(id);
    } catch {
      /* leave it */
    }
  }
}

// ---------------------------------------------------------------- one cycle

/** Pull, push, pull again (to pick up our own changes and anything the server preferred). */
export async function syncOnce(remote: Remote, database: AwaazDB = db): Promise<SyncReport> {
  const report: SyncReport = { pulled: 0, applied: 0, skipped: 0, pushed: 0, mediaUp: 0, mediaDown: 0 };
  await pull(remote, database, report);
  await push(remote, database, report);
  await pull(remote, database, report);
  return report;
}
