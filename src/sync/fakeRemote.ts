import type { PulledRecord, Remote, RemoteRecord } from './types';

/**
 * An in-memory server with the same rules as the real database:
 * a push only replaces a row when it is strictly newer, and every accepted change
 * gets the next sequence number. Used by tests to simulate several phones.
 */
export class FakeRemote implements Remote {
  rows = new Map<string, PulledRecord>();
  files = new Map<string, Blob>();
  seq = 0;
  pushCalls = 0;
  failPush = 0;
  failPull = 0;
  onPush?: () => Promise<void>;
  deletedFiles: string[] = [];

  async pull(sinceSeq: number, limit: number): Promise<PulledRecord[]> {
    if (this.failPull > 0) {
      this.failPull--;
      throw new Error('offline');
    }
    return [...this.rows.values()]
      .filter((r) => r.seq > sinceSeq)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit)
      .map((r) => structuredClone({ ...r, data: r.data }));
  }

  async push(records: RemoteRecord[]): Promise<void> {
    this.pushCalls++;
    if (this.failPush > 0) {
      this.failPush--;
      throw new Error('offline');
    }
    if (this.onPush) await this.onPush();
    for (const r of records) {
      const key = `${r.kind}:${r.id}`;
      const old = this.rows.get(key);
      if (old && old.updatedAt >= r.updatedAt) continue;
      this.rows.set(key, { ...structuredClone(r), seq: ++this.seq });
    }
  }

  async uploadMedia(id: string, blob: Blob): Promise<void> {
    this.files.set(id, blob);
  }

  async downloadMedia(id: string): Promise<Blob | null> {
    return this.files.get(id) ?? null;
  }

  async deleteMedia(id: string): Promise<void> {
    this.files.delete(id);
    this.deletedFiles.push(id);
  }
}
