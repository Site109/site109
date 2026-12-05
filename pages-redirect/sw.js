// Replaces the legacy Pages worker so its cached game stops handling navigations.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    await self.registration.unregister();
    const prefix = 'site109-offline:' + encodeURIComponent(self.registration.scope) + ':';
    const legacyCaches = (await caches.keys()).filter(name => name.startsWith(prefix));
    await Promise.all(legacyCaches.map(name => caches.delete(name)));
  })());
});
