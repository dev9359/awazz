/**
 * Tiles that scanning can pick. Each tile tells the registry where it is on screen and how to
 * activate it; the scanner asks for positions to build its rows and calls activate on a pick.
 */
import type { ScanTarget } from './scan';

interface Entry {
  el: HTMLElement;
  activate: () => void;
}

const entries = new Map<string, Entry>();

export function registerScanTarget(id: string, el: HTMLElement, activate: () => void): () => void {
  entries.set(id, { el, activate });
  return () => {
    if (entries.get(id)?.el === el) entries.delete(id);
  };
}

export function measureTargets(): ScanTarget[] {
  const out: ScanTarget[] = [];
  for (const [id, e] of entries) {
    if (!e.el.isConnected) continue;
    const r = e.el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.bottom <= 0 || r.top >= window.innerHeight) continue;
    out.push({ id, top: r.top, left: r.left, height: r.height });
  }
  return out;
}

export function elementOf(id: string): HTMLElement | null {
  return entries.get(id)?.el ?? null;
}

export function activateTarget(id: string): boolean {
  const e = entries.get(id);
  if (!e || !e.el.isConnected) return false;
  e.activate();
  return true;
}

/** For tests. */
export function scanTargetCount(): number {
  return entries.size;
}
