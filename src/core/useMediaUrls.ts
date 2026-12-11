import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

/**
 * Object URLs for every stored photo, kept up to date and revoked when no longer needed.
 * Returns a map from media id to a URL usable in <img src>.
 */
export function useMediaUrls(): Map<string, string> {
  const rows = useLiveQuery(() => db.media.toArray(), []);
  const cache = useRef(new Map<string, { url: string; updatedAt: number }>());
  const [urls, setUrls] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (!rows) return;
    const live = new Set<string>();
    for (const r of rows) {
      if (r.kind !== 'image') continue;
      live.add(r.id);
      const hit = cache.current.get(r.id);
      if (!hit || hit.updatedAt !== r.updatedAt) {
        if (hit) URL.revokeObjectURL(hit.url);
        cache.current.set(r.id, { url: URL.createObjectURL(r.blob), updatedAt: r.updatedAt });
      }
    }
    for (const [id, v] of cache.current) {
      if (!live.has(id)) {
        URL.revokeObjectURL(v.url);
        cache.current.delete(id);
      }
    }
    setUrls(new Map([...cache.current].map(([id, v]) => [id, v.url])));
  }, [rows]);

  useEffect(
    () => () => {
      for (const v of cache.current.values()) URL.revokeObjectURL(v.url);
      cache.current.clear();
    },
    [],
  );

  return urls;
}
