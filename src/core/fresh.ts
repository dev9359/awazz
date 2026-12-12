import { db, type AwaazDB } from './db';

/** Give up waiting for the network after this long, so Start fresh never hangs offline. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([work, new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms))]);
}

/**
 * Erase everything this app keeps on the phone: words, photos, recordings, settings, PIN, history
 * and the family link. The app starts again from its first screen. Does not touch the server or other phones.
 */
export async function wipeThisPhone(database: AwaazDB = db, storage: Pick<Storage, 'clear'>[] = safeStorages()): Promise<void> {
  database.close();
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(database.name);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
  for (const s of storage) {
    try {
      s.clear();
    } catch {
      /* storage not available */
    }
  }
}

function safeStorages(): Storage[] {
  const list: Storage[] = [];
  try {
    list.push(localStorage, sessionStorage);
  } catch {
    /* storage not available */
  }
  return list;
}
