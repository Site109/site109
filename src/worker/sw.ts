// Filled from the production build so each release preloads its own complete asset set.
declare const __SITE109_VERSION__: string;
declare const __SITE109_REVISION__: string;
declare const __SITE109_ASSETS__: readonly string[];
// The browser registers this script as a service worker. TypeScript's self covers all worker kinds.
const worker = self as unknown as ServiceWorkerGlobalScope;
const scope = worker.registration.scope;
const prefix = 'site109-offline:' + encodeURIComponent(scope) + ':';
const cacheName = prefix + __SITE109_REVISION__;
const indexPath = new URL('index.html', scope).href;
// Static hosts can redirect index.html to the scope URL. A redirected response
// is unusable for navigations that the browser dispatches with redirect: manual.
const assets = new Set(__SITE109_ASSETS__.map(path => path === 'index.html' ? scope : new URL(path, scope).href));

worker.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(Array.from(assets, url => new Request(url, {
      cache: 'reload', redirect: url === scope ? 'error' : 'follow',
    })));
    // A crashed page never reaches the update button, so waiting for APPLY_UPDATE
    // would leave that install stuck. Take over as soon as this build is cached.
    await worker.skipWaiting();
  })());
});

worker.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const outdated = (await caches.keys()).filter(name => name.startsWith(prefix) && name !== cacheName);
    await Promise.all(outdated.map(name => caches.delete(name)));
    const openPages = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await worker.clients.claim();
    // Reload pages the previous worker was serving, including ones whose script died
    // before it could ask for an update. A first install has no open controlled page
    // yet; matchAll above still sees that tab, and one reload lands it on this cache.
    await Promise.all(openPages.map(client => {
      if (client.type !== 'window' || !client.url.startsWith(scope)) return undefined;
      const page = client as WindowClient;
      return page.navigate(page.url).catch(() => null);
    }));
  })());
});

worker.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') {
    event.waitUntil(worker.skipWaiting());
  } else if (event.data === 'GET_META') {
    event.ports[0]?.postMessage({ version: __SITE109_VERSION__, revision: __SITE109_REVISION__ });
  }
});

async function serve(url: string, request: Request): Promise<Response> {
  const cached = await caches.match(url, { cacheName }).catch(() => undefined);
  return cached || fetch(request);
}

worker.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== worker.location.origin) return;
  url.search = '';
  url.hash = '';
  if (request.mode === 'navigate' && (url.href === scope || url.href === indexPath)) {
    event.respondWith(serve(scope, request));
  } else if (assets.has(url.href)) {
    event.respondWith(serve(url.href, request));
  }
});
