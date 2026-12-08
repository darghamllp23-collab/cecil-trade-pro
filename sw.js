/* Cecil Trade Pro service worker.
 * This worker intentionally uses network-only requests: price feeds, charts,
 * and account state must not be served from a stale offline cache.
 */
'use strict';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Remove any legacy shell caches left by previous worker versions.
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') {
    event.waitUntil(self.skipWaiting());
  }
});

// No fetch handler is registered: all requests go directly to the network.
