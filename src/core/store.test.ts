import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AwaazDB, ensureSeeded } from './db';
import {
  EditError,
  deleteCategory,
  deleteItem,
  deleteOption,
  moveCategory,
  moveItem,
  putMedia,
  resetToStarter,
  saveCategory,
  saveItem,
  saveOption,
  savePerson,
  personSpeak,
} from './store';
import { BackupError, buildBackup, importBackup, parseBackupText, validateBackup } from './backup';

let n = 0;
let d: AwaazDB;
beforeEach(async () => {
  d = new AwaazDB(`test-${++n}-${Math.random()}`);
  await ensureSeeded(d);
});

const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])], { type: 'image/png' });
const webm = () => new Blob([new Uint8Array([26, 69, 223, 163, 1, 2, 3])], { type: 'audio/webm' });

describe('categories', () => {
  it('adds a category at the end and fills the other language', async () => {
    const before = await d.categories.count();
    const c = await saveCategory({ names: { en: 'Garden' }, color: '#2e7d32', emoji: '🌿' }, d);
    expect(c.names.hi).toBe('Garden');
    expect(c.position).toBe(before);
    expect(await d.categories.get(c.id)).toBeTruthy();
  });
  it('rejects empty names and bad colours', async () => {
    await expect(saveCategory({ names: { en: '  ' } }, d)).rejects.toThrow(EditError);
    await expect(saveCategory({ names: { en: 'X' }, color: 'red' }, d)).rejects.toThrow(EditError);
  });
  it('moves a category up and down', async () => {
    const cats = (await d.categories.orderBy('position').toArray()).map((c) => c.id);
    await moveCategory(cats[1], -1, d);
    const after = (await d.categories.orderBy('position').toArray()).map((c) => c.id);
    expect(after[0]).toBe(cats[1]);
    expect(after[1]).toBe(cats[0]);
    await moveCategory(after[0], -1, d); // already first: no change
    expect((await d.categories.orderBy('position').toArray()).map((c) => c.id)[0]).toBe(cats[1]);
  });
  it('deleting a category removes its tiles, options and media', async () => {
    const photo = await putMedia(png(), 'image', d);
    const c = await saveCategory({ names: { en: 'Temp' } }, d);
    const it = await saveItem({ categoryId: c.id, labels: { en: 'A' }, mediaId: photo }, d);
    await deleteCategory(c.id, d);
    expect(await d.categories.get(c.id)).toBeUndefined();
    expect(await d.items.get(it.id)).toBeUndefined();
    expect(await d.media.get(photo)).toBeUndefined();
  });
});

describe('items', () => {
  it('creates a tile; spoken text falls back to the label', async () => {
    const it = await saveItem({ categoryId: 'needs', labels: { en: 'Blanket please' } }, d);
    expect(it.labels.hi).toBe('Blanket please');
    expect(it.speak.en).toBe('Blanket please');
    expect(it.kind).toBe('phrase');
    expect(it.id.startsWith('i_')).toBe(true);
  });
  it('edits an existing tile without losing other fields', async () => {
    const before = (await d.items.get('water'))!;
    const after = await saveItem({ id: 'water', speak: { en: 'Cold water, please.' } }, d);
    expect(after.speak.en).toBe('Cold water, please.');
    expect(after.speak.hi).toBe(before.speak.hi);
    expect(after.labels).toEqual(before.labels);
    expect(after.position).toBe(before.position);
  });
  it('rejects a tile with no category or name', async () => {
    await expect(saveItem({ labels: { en: 'X' } }, d)).rejects.toThrow(EditError);
    await expect(saveItem({ categoryId: 'nope', labels: { en: 'X' } }, d)).rejects.toThrow(EditError);
    await expect(saveItem({ categoryId: 'needs', labels: { en: ' ' } }, d)).rejects.toThrow(EditError);
  });
  it('moving to another category puts it last there', async () => {
    const moved = await saveItem({ id: 'water', categoryId: 'comfort' }, d);
    const sibs = (await d.items.where('categoryId').equals('comfort').toArray()).map((i) => i.position);
    expect(moved.position).toBe(Math.max(...sibs));
  });
  it('reorders within a category', async () => {
    const ids = (await d.items.where('categoryId').equals('needs').sortBy('position')).map((i) => i.id);
    await moveItem(ids[0], 1, d);
    const after = (await d.items.where('categoryId').equals('needs').sortBy('position')).map((i) => i.id);
    expect(after[0]).toBe(ids[1]);
    expect(after[1]).toBe(ids[0]);
  });
  it('deleting a tile removes its photo and recordings', async () => {
    const photo = await putMedia(png(), 'image', d);
    const rec = await putMedia(webm(), 'audio', d);
    const it = await saveItem({ categoryId: 'needs', labels: { en: 'Z' }, mediaId: photo, audio: { hi: rec } }, d);
    await deleteItem(it.id, d);
    expect(await d.media.count()).toBe(0);
  });
  it('can clear a photo by passing mediaId undefined', async () => {
    const photo = await putMedia(png(), 'image', d);
    const it = await saveItem({ categoryId: 'needs', labels: { en: 'Z' }, mediaId: photo }, d);
    const cleared = await saveItem({ id: it.id, mediaId: undefined }, d);
    expect(cleared.mediaId).toBeUndefined();
  });
});

describe('options', () => {
  it('only attach to choice tiles', async () => {
    await expect(saveOption({ itemId: 'water', labels: { en: 'X' } }, d)).rejects.toThrow(EditError);
    const o = await saveOption({ itemId: 'c_pillow', labels: { en: 'Red pillow' }, swatch: '#d32f2f' }, d);
    expect(o.id.startsWith('c_pillow:')).toBe(true);
    expect(o.speak.en).toBe('Red pillow');
  });
  it('validates swatch colours and deletes with media', async () => {
    await expect(saveOption({ itemId: 'c_pillow', labels: { en: 'X' }, swatch: 'blue' }, d)).rejects.toThrow(EditError);
    const photo = await putMedia(png(), 'image', d);
    const o = await saveOption({ itemId: 'c_pillow', labels: { en: 'Photo pillow' }, mediaId: photo }, d);
    await deleteOption(o.id, d);
    expect(await d.media.get(photo)).toBeUndefined();
  });
});

describe('people', () => {
  it('creates the people category on first use and a spoken name call', async () => {
    await d.categories.delete('people');
    const p = await savePerson({ name: { en: 'Asha', hi: 'आशा' } }, d);
    expect(p.kind).toBe('person');
    expect(p.speak.en).toBe(personSpeak('Asha', 'en'));
    expect(p.speak.hi).toBe('आशा, कृपया यहाँ आइए।');
    expect(await d.categories.get('people')).toBeTruthy();
  });
  it('requires a name', async () => {
    await expect(savePerson({ name: {} }, d)).rejects.toThrow(EditError);
  });
});

describe('media', () => {
  it('refuses empty and oversized files', async () => {
    await expect(putMedia(new Blob([]), 'image', d)).rejects.toThrow(EditError);
    await expect(putMedia(new Blob([new Uint8Array(9 * 1024 * 1024)]), 'image', d)).rejects.toThrow(EditError);
  });
});

describe('reset', () => {
  it('restores the starter vocabulary and removes edits', async () => {
    await saveItem({ categoryId: 'needs', labels: { en: 'Extra' } }, d);
    await putMedia(png(), 'image', d);
    await resetToStarter(d);
    expect((await d.items.toArray()).some((i) => i.labels.en === 'Extra')).toBe(false);
    expect(await d.media.count()).toBe(0);
    expect(await d.items.get('water')).toBeTruthy();
  });
});

describe('backup and restore', () => {
  it('round-trips edits, photos and recordings', async () => {
    const photo = await putMedia(png(), 'image', d);
    const rec = await putMedia(webm(), 'audio', d);
    await saveItem({ id: 'water', audio: { hi: rec } }, d);
    await savePerson({ name: { en: 'Asha', hi: 'आशा' }, mediaId: photo }, d);
    const backup = await buildBackup(d);
    expect(backup.media.length).toBe(2);
    expect(JSON.stringify(backup)).not.toContain('pinHash');

    const text = JSON.stringify(backup);
    const parsed = parseBackupText(text);

    const d2 = new AwaazDB(`restore-${Math.random()}`);
    await ensureSeeded(d2);
    await saveItem({ categoryId: 'needs', labels: { en: 'Only on phone 2' } }, d2);
    const res = await importBackup(parsed, 'replace', d2);
    expect(res.media).toBe(2);
    expect((await d2.items.toArray()).some((i) => i.labels.en === 'Only on phone 2')).toBe(false);
    expect((await d2.items.toArray()).some((i) => i.labels.en === 'Asha')).toBe(true);
    const m = await d2.media.get(rec);
    expect(m?.mime).toBe('audio/webm');
    expect(m?.blob.size).toBe(7);
  });

  it('merge adds new rows and keeps newer local edits', async () => {
    const backup = await buildBackup(d);
    const d2 = new AwaazDB(`merge-${Math.random()}`);
    await ensureSeeded(d2);
    await saveItem({ id: 'water', speak: { en: 'LOCAL NEWER' } }, d2); // newer than backup copy
    await saveItem({ categoryId: 'needs', labels: { en: 'Backup only' }, id: 'i_backuponly' }, d); // added after
    const b2 = await buildBackup(d);
    const res = await importBackup(b2, 'merge', d2);
    expect(res.items).toBeGreaterThanOrEqual(1);
    expect((await d2.items.get('water'))!.speak.en).toBe('LOCAL NEWER');
    expect(await d2.items.get('i_backuponly')).toBeTruthy();
    expect(backup.items.length).toBeGreaterThan(0);
  });

  it('rejects things that are not backups', () => {
    expect(() => parseBackupText('not json')).toThrow(BackupError);
    expect(() => validateBackup(null)).toThrow(BackupError);
    expect(() => validateBackup({ app: 'other' })).toThrow(BackupError);
    expect(() => validateBackup({ app: 'awaaz', version: 99, categories: [], items: [], options: [], media: [] })).toThrow(/newer/);
    expect(() => validateBackup({ app: 'awaaz', version: 1, categories: [], items: [] })).toThrow(/damaged/);
  });

  it('rejects dangling references, bad media types and non-base64 data', () => {
    const base = { app: 'awaaz', version: 1, categories: [{ id: 'c', names: { en: 'a', hi: 'a' } }], items: [], options: [], media: [] };
    expect(() => validateBackup({ ...base, items: [{ id: 'i', categoryId: 'zzz', labels: { en: 'a', hi: 'a' }, speak: { en: 'a', hi: 'a' } }] })).toThrow(/missing category/);
    expect(() => validateBackup({ ...base, media: [{ id: 'm', kind: 'image', mime: 'text/html', data: 'AAAA' }] })).toThrow(/unsupported/);
    expect(() => validateBackup({ ...base, media: [{ id: 'm', kind: 'image', mime: 'image/png', data: '<script>' }] })).toThrow(/damaged/);
  });

  it('cleans settings: clamps ranges and drops unknown keys, never takes the PIN', () => {
    const b = validateBackup({
      app: 'awaaz', version: 1, categories: [], items: [], options: [], media: [],
      settings: { doubleWindowMs: 999999, cols: 'x', pinHash: 'evil', theme: 'light', confirmMode: 'bogus', setupDone: false },
    });
    expect(b.settings).toEqual({ doubleWindowMs: 4000, theme: 'light' });
  });
});
