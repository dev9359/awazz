/** Small phone helpers: keep the screen awake and vibrate. All best effort. */

let lock: WakeLockSentinel | null = null;

export async function keepAwake(): Promise<void> {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => {
        lock = null;
      });
    }
  } catch {
    /* not allowed or not supported */
  }
}

export function watchWakeLock(): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible' && !lock) void keepAwake();
  };
  document.addEventListener('visibilitychange', onVisible);
  void keepAwake();
  return () => document.removeEventListener('visibilitychange', onVisible);
}

export function buzz(ms: number | number[] = 30): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
}
