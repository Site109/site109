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
    // Only a cached redirect of the game page can block the update button. Everything else waits.
    const oldEntry = await caches.match(indexPath).catch(() => undefined);
    if (oldEntry?.redirected) await worker.skipWaiting();
  })());
});

worker.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const outdated = (await caches.keys()).filter(name => name.startsWith(prefix) && name !== cacheName);
    await Promise.all(outdated.map(name => caches.delete(name)));
    await worker.clients.claim();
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

worker.addEventListener('push', event => {
  const fallbackTitle = 'Site-109';
  let data: { title?: string; body?: string; url?: string; tag?: string } = {};
  try {
    data = (event.data?.json() as typeof data) || {};
  } catch {
    const text = event.data?.text() || '';
    if (text) data = { body: text };
  }
  const title = data.title || fallbackTitle;
  const targetUrl = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : './';
  const options: NotificationOptions = {
    body: data.body || '',
    icon: new URL('icons/icon-192.png', scope).href,
    badge: new URL('icons/icon-192.png', scope).href,
    tag: data.tag || 'site109-notice',
    data: { url: new URL(targetUrl, scope).href },
  };
  event.waitUntil(worker.registration.showNotification(title, options));
});

worker.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = (event.notification.data as { url?: string } | undefined)?.url || scope;
  event.waitUntil((async () => {
    const clients = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if (client.url.startsWith(scope) && 'focus' in client) {
        return client.focus();
      }
    }
    return worker.clients.openWindow(targetUrl);
  })());
});
