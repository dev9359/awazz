import type { SyncKind } from '../core/types';

/** One row as it travels to and from the server. */
export interface RemoteRecord {
  kind: SyncKind;
  id: string;
  /** The cleaned row (category/item/option fields, or {kind, mime} for media). null when deleted. */
  data: unknown | null;
  updatedAt: number;
  deleted: boolean;
}

/** A record as the server returns it: with its place in the server's change order. */
export interface PulledRecord extends RemoteRecord {
  seq: number;
}

/**
 * Everything the sync engine needs from a server. The real one talks to Supabase;
 * tests use an in-memory one. Keeping this small is what makes sync testable offline.
 */
export interface Remote {
  /** Records with seq > sinceSeq, in seq order, at most `limit`. */
  pull(sinceSeq: number, limit: number): Promise<PulledRecord[]>;
  /** Insert or update, but only where the server's copy is older. Never throws for "server is newer". */
  push(records: RemoteRecord[]): Promise<void>;
  uploadMedia(id: string, blob: Blob, mime: string): Promise<void>;
  /** null only when the file does not exist. Network problems must throw. */
  downloadMedia(id: string): Promise<Blob | null>;
  deleteMedia(id: string): Promise<void>;
}

export interface SyncReport {
  pulled: number;
  applied: number;
  skipped: number;
  pushed: number;
  mediaUp: number;
  mediaDown: number;
}
