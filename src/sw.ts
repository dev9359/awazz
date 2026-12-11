/// <reference lib="webworker" />
/**
 * Service worker: keeps the app working offline, and shows HELP alerts pushed by the server.
 * Every push MUST show a notification (iPhone cancels the subscription otherwise).
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

const BASE = import.meta.env.BASE_URL;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL(`${BASE}index.html`)));

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

interface PushPayload {
  title?: string;
  body?: string;
  kind?: 'help' | 'test';
  alertId?: string;
}

function readPayload(event: PushEvent): PushPayload {
  try {
    return (event.data?.json() ?? {}) as PushPayload;
  } catch {
    return { body: event.data?.text() };
  }
}

self.addEventListener('push', (event) => {
  const p = readPayload(event);
  const urgent = p.kind !== 'test';
  const options = {
    body: String(p.body ?? 'Open Awaaz.').slice(0, 300),
    tag: urgent ? 'awaaz-help' : 'awaaz-test',
    renotify: true,
    requireInteraction: urgent,
    vibrate: urgent ? [500, 200, 500, 200, 1000] : [200],
    icon: `${BASE}icon-192.png`,
    badge: `${BASE}icon-192.png`,
    data: { alertId: p.alertId, url: BASE },
  } as NotificationOptions;
  event.waitUntil(self.registration.showNotification(String(p.title ?? 'Awaaz').slice(0, 120), options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if ('focus' in c) {
          await c.focus();
          return;
        }
      }
      await self.clients.openWindow(BASE);
    })(),
  );
});
