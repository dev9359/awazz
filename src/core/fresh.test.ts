import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { AwaazDB } from './db';
import { wipeThisPhone, withTimeout } from './fresh';

describe('wipeThisPhone', () => {
  it('deletes the whole database and clears browser storage', async () => {
    const name = `fresh-${Math.random()}`;
    const d = new AwaazDB(name);
    await d.kv.put({ key: 'settings', value: { pinHash: 'x', theme: 'light' } });
    await d.kv.put({ key: 'syncConfig', value: { u: 'https://x.supabase.co', k: 'sb_publishable_xxxxxxxxxxxxxxxxxxxx' } });
    expect(await d.kv.count()).toBe(2);
    let cleared = 0;
    await wipeThisPhone(d, [{ clear: () => void cleared++ }, { clear: () => void cleared++ }]);
    expect(cleared).toBe(2);
    const again = new AwaazDB(name);
    expect(await again.kv.count()).toBe(0);
    again.close();
  });

  it('carries on when storage refuses to clear', async () => {
    const d = new AwaazDB(`fresh-${Math.random()}`);
    await expect(wipeThisPhone(d, [{ clear: () => { throw new Error('denied'); } }])).resolves.toBeUndefined();
  });
});

describe('withTimeout', () => {
  it('returns the result when it is quick and gives up when it is slow', async () => {
    expect(await withTimeout(Promise.resolve(7), 50)).toBe(7);
    expect(await withTimeout(new Promise<number>(() => {}), 20)).toBeUndefined();
  });
});
