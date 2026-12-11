import type { AwaazDB } from './db';
import type { SyncKind } from './types';

/** Remember that rows were deleted, so the deletion can be sent to the other phones. */
export async function addTombstones(kind: SyncKind, ids: string[], database: AwaazDB, now: number = Date.now()): Promise<void> {
  if (ids.length === 0) return;
  await database.tombstones.bulkPut(ids.map((id) => ({ kind, id, updatedAt: now })));
}
