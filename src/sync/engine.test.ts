import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AwaazDB, ensureSeeded } from '../core/db';
import { deleteCategory, deleteItem, moveItem, putMedia, resetToStarter, saveCategory, saveItem, savePerson } from '../core/store';
import { buildBackup, importBackup, parseBackupText } from '../core/backup';
import { countPending, findPending, getCursor, resetSyncState, syncOnce } from './engine';
import { FakeRemote } from './fakeRemote';

let n = 0;
let server: FakeRemote;
let a: AwaazDB;
let b: AwaazDB;

async function phone(): Promise<AwaazDB> {
  const d = new AwaazDB(`sync-${++n}-${Math.random()}`);
  await ensureSeeded(d);
  return d;
}

const png = (bytes = [137, 80, 78, 71, 1, 2, 3, 4]) => new Blob([new Uint8Array(bytes)], { type: 'image/png' });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  server = new FakeRemote();
  a = await phone();
  b = await phone();
});
afterEach(() => vi.useRealTimers());

const at = (t: number) => vi.setSystemTime(t);
const sync = (d: AwaazDB) => syncOnce(server, d);

describe('a fresh phone', () => {
  it('has nothing to send: starter rows are never pushed', async () => {
    expect(await countPending(a)).toBe(0);
    const r = await sync(a);
    expect(r.pushed).toBe(0);
    expect(server.rows.size).toBe(0);
  });
});

describe('edits travel between phones', () => {
  it('shows an edit made on one phone on the other', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Cold water', hi: 'ठंडा पानी' } }, a);
    await sync(a);
    await sync(b);
    const it = await b.items.get('water');
    expect(it?.labels.en).toBe('Cold water');
    expect(it?.updatedAt).toBe(2_000_000);
    expect(await countPending(b)).toBe(0);
  });

  it('never lets pristine starter rows overwrite an edit', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Cold water' } }, a);
    await sync(a);
    // phone b has never synced and still holds the starter version
    expect((await b.items.get('water'))?.updatedAt).toBe(0);
    await sync(b);
    expect((await b.items.get('water'))?.labels.en).toBe('Cold water');
    await sync(a);
    expect((await a.items.get('water'))?.labels.en).toBe('Cold water');
    expect(server.rows.size).toBe(1);
  });

  it('adds new tiles and categories on every phone', async () => {
    at(2_000_000);
    const c = await saveCategory({ names: { en: 'Garden' }, color: '#2e7d32' }, a);
    const it = await saveItem({ categoryId: c.id, labels: { en: 'Roses' } }, a);
    await sync(a);
    await sync(b);
    expect((await b.categories.get(c.id))?.names.en).toBe('Garden');
    expect((await b.items.get(it.id))?.labels.en).toBe('Roses');
  });

  it('keeps the newest of two edits to the same tile, on both phones', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'From A' } }, a);
    at(2_500_000);
    await saveItem({ id: 'water', labels: { en: 'From B' } }, b);
    await sync(a);
    await sync(b);
    await sync(a);
    expect((await a.items.get('water'))?.labels.en).toBe('From B');
    expect((await b.items.get('water'))?.labels.en).toBe('From B');
  });

  it('picks the same winner when two edits have the same time', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Alpha' } }, a);
    await saveItem({ id: 'water', labels: { en: 'Zulu' } }, b);
    await sync(a);
    await sync(b);
    await sync(a);
    await sync(b);
    expect((await a.items.get('water'))?.labels.en).toBe((await b.items.get('water'))?.labels.en);
  });

  it('carries reordering', async () => {
    at(2_000_000);
    await moveItem('water', 1, a);
    await sync(a);
    await sync(b);
    expect((await b.items.get('water'))?.position).toBe((await a.items.get('water'))?.position);
  });
});

describe('deleting', () => {
  it('removes a tile on the other phone', async () => {
    at(2_000_000);
    await deleteItem('water', a);
    await sync(a);
    await sync(b);
    expect(await b.items.get('water')).toBeUndefined();
    expect(await countPending(b)).toBe(0);
  });

  it('removes a whole category with its tiles', async () => {
    at(2_000_000);
    await deleteCategory('food', a);
    await sync(a);
    await sync(b);
    expect(await b.categories.get('food')).toBeUndefined();
    expect(await b.items.where('categoryId').equals('food').count()).toBe(0);
  });

  it('lets a later edit beat an earlier deletion', async () => {
    at(2_000_000);
    await deleteItem('water', a);
    at(3_000_000);
    await saveItem({ id: 'water', labels: { en: 'Water again' } }, b);
    await sync(a);
    await sync(b);
    await sync(a);
    expect((await a.items.get('water'))?.labels.en).toBe('Water again');
    expect((await b.items.get('water'))?.labels.en).toBe('Water again');
  });

  it('lets a later deletion beat an earlier edit', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Edited' } }, b);
    at(3_000_000);
    await deleteItem('water', a);
    await sync(b);
    await sync(a);
    await sync(b);
    expect(await a.items.get('water')).toBeUndefined();
    expect(await b.items.get('water')).toBeUndefined();
  });

  it('keeps a deleted tile deleted when a phone that never synced joins later', async () => {
    at(2_000_000);
    await deleteItem('water', a);
    await sync(a);
    const c = await phone();
    await sync(c);
    expect(await c.items.get('water')).toBeUndefined();
  });
});

describe('photos and recordings', () => {
  it('copies a person photo to the other phone byte for byte', async () => {
    at(2_000_000);
    const mediaId = await putMedia(png([9, 8, 7, 6, 5]), 'image', a);
    const p = await savePerson({ name: { en: 'Ravi', hi: 'रवि' }, mediaId }, a);
    await sync(a);
    expect(server.files.size).toBe(1);
    await sync(b);
    const row = await b.media.get(mediaId);
    expect(row?.mime).toBe('image/png');
    expect(new Uint8Array(await row!.blob.arrayBuffer())).toEqual(new Uint8Array([9, 8, 7, 6, 5]));
    expect((await b.items.get(p.id))?.mediaId).toBe(mediaId);
  });

  it('sends a photo only once', async () => {
    at(2_000_000);
    await putMedia(png(), 'image', a);
    const r1 = await sync(a);
    const r2 = await sync(a);
    expect(r1.mediaUp).toBe(1);
    expect(r2.mediaUp).toBe(0);
  });

  it('removes the photo everywhere when the tile is deleted', async () => {
    at(2_000_000);
    const mediaId = await putMedia(png(), 'image', a);
    const p = await savePerson({ name: { en: 'Ravi' }, mediaId }, a);
    await sync(a);
    await sync(b);
    expect(await b.media.get(mediaId)).toBeTruthy();
    at(3_000_000);
    await deleteItem(p.id, a);
    await sync(a);
    await sync(b);
    expect(await b.media.get(mediaId)).toBeUndefined();
    expect(server.deletedFiles).toContain(mediaId);
  });
});

describe('trouble', () => {
  it('retries after a failed send without losing anything', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Edited' } }, a);
    server.failPush = 1;
    await expect(sync(a)).rejects.toThrow('offline');
    expect(await countPending(a)).toBe(1);
    await sync(a);
    expect(await countPending(a)).toBe(0);
    await sync(b);
    expect((await b.items.get('water'))?.labels.en).toBe('Edited');
  });

  it('does not move the pull position when a pull fails', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Edited' } }, a);
    await sync(a);
    server.failPull = 1;
    await expect(sync(b)).rejects.toThrow();
    expect(await getCursor(b)).toBe(0);
    await sync(b);
    expect(await getCursor(b)).toBeGreaterThan(0);
    expect((await b.items.get('water'))?.labels.en).toBe('Edited');
  });

  it('keeps an edit made while sending for the next round', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'First' } }, a);
    server.onPush = async () => {
      at(2_100_000);
      await saveItem({ id: 'water', labels: { en: 'Second' } }, a);
    };
    await sync(a);
    server.onPush = undefined;
    expect(await countPending(a)).toBe(1);
    await sync(a);
    await sync(b);
    expect((await b.items.get('water'))?.labels.en).toBe('Second');
  });

  it('skips damaged rows from the server and still applies the others', async () => {
    server.rows.set('item:bad', { kind: 'item', id: 'bad', data: { id: 'bad', nonsense: true }, updatedAt: 5, deleted: false, seq: ++server.seq });
    server.rows.set('category:ok', {
      kind: 'category',
      id: 'ok',
      data: { id: 'ok', names: { en: 'Fine', hi: 'ठीक' }, color: '#112233', position: 3, hidden: false, updatedAt: 5 },
      updatedAt: 5,
      deleted: false,
      seq: ++server.seq,
    });
    const r = await sync(b);
    expect(r.skipped).toBe(1);
    expect(await b.categories.get('ok')).toBeTruthy();
    expect(await b.items.get('bad')).toBeUndefined();
  });

  it('clips and cleans what the server sends', async () => {
    server.rows.set('category:x', {
      kind: 'category',
      id: 'x',
      data: { id: 'x', names: { en: 'A'.repeat(500), hi: 'B' }, color: 'javascript:alert(1)', position: 1, hidden: false, updatedAt: 9 },
      updatedAt: 9,
      deleted: false,
      seq: ++server.seq,
    });
    await sync(b);
    const c = await b.categories.get('x');
    expect(c?.names.en.length).toBe(80);
    expect(c?.color).toBe('#455a64');
  });
});

describe('bigger changes', () => {
  it('follows a reset to the starter set', async () => {
    at(2_000_000);
    await saveCategory({ names: { en: 'Garden' } }, a);
    await sync(a);
    await sync(b);
    expect(await b.categories.count()).toBe((await a.categories.count()));
    at(3_000_000);
    await resetToStarter(a);
    await sync(a);
    await sync(b);
    const names = (await b.categories.toArray()).map((c) => c.names.en);
    expect(names).not.toContain('Garden');
    expect(await b.categories.count()).toBe(await a.categories.count());
  });

  it('follows a restore from a backup file that removes tiles', async () => {
    at(2_000_000);
    const file = parseBackupText(JSON.stringify(await buildBackup(a)));
    await saveItem({ categoryId: 'food', labels: { en: 'Extra tile' } }, a);
    await sync(a);
    await sync(b);
    expect((await b.items.toArray()).some((i) => i.labels.en === 'Extra tile')).toBe(true);
    at(3_000_000);
    await importBackup(file, 'replace', a);
    await sync(a);
    await sync(b);
    expect((await b.items.toArray()).some((i) => i.labels.en === 'Extra tile')).toBe(false);
  });

  it('resets cleanly when signing out', async () => {
    at(2_000_000);
    await saveItem({ id: 'water', labels: { en: 'Edited' } }, a);
    await sync(a);
    await resetSyncState(a);
    expect(await getCursor(a)).toBe(0);
    expect((await findPending(a)).length).toBe(1);
  });
});
