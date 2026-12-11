import { useSyncExternalStore } from 'react';
import type { Backend } from './backend';
import { envConfig, type ConnectionConfig } from './config';
import { SyncManager, type SyncState } from './manager';
import { browserPushApi } from './pushApi';

async function loadBackend(cfg: ConnectionConfig): Promise<Backend> {
  // The fake is only in the automated-test build; the normal build never includes it.
  if (import.meta.env.VITE_FAKE_BACKEND) {
    const { testBackend } = await import('./testBackend');
    return testBackend();
  }
  const { SupabaseBackend } = await import('./supabase');
  return new SupabaseBackend(cfg);
}

/** The one sync manager for this phone. */
export const sync = new SyncManager({ loadBackend, envConfig, pushApi: browserPushApi });

export function useSync(): SyncState {
  return useSyncExternalStore(sync.subscribe, sync.getState, sync.getState);
}
