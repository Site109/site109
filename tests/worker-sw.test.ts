// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('offline Service Worker (src/worker/sw.ts)', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('installs precache, prunes stale caches, intercepts fetch, and handles APPLY_UPDATE / GET_META', async () => {
    const handlers = new Map<string, (ev: unknown) => void>();
    const cacheStore = new Map<string, Response>();
    const deletedCaches: string[] = [];
    const skipWaiting = vi.fn(async () => undefined);
    const claim = vi.fn(async () => undefined);
    const showNotification = vi.fn(async () => undefined);
    const focus = vi.fn(async () => undefined);
    const openWindow = vi.fn(async () => undefined);
    const matchAll = vi.fn(async () => [{ url: 'https://site109.click/', focus }]);

    const mockCache = {
      addAll: vi.fn(async (reqs: Request[]) => {
        for (const req of reqs) {
          cacheStore.set(req.url, new Response('cached:' + req.url, { status: 200 }));
        }
      }),
    };

    vi.stubGlobal('__SITE109_VERSION__', '0.7.11');
    vi.stubGlobal('__SITE109_REVISION__', 'rev12345678');
    vi.stubGlobal('__SITE109_ASSETS__', ['index.html', 'assets/app.js']);
    vi.stubGlobal('caches', {
      open: vi.fn(async () => mockCache),
      match: vi.fn(async (key: string) => cacheStore.get(key)),
      keys: vi.fn(async () => ['site109-offline:https%3A%2F%2Fsite109.click%2F:oldrev', 'site109-offline:https%3A%2F%2Fsite109.click%2F:rev12345678']),
      delete: vi.fn(async (name: string) => { deletedCaches.push(name); return true; }),
    });
    vi.stubGlobal('self', {
      registration: { scope: 'https://site109.click/', showNotification },
      location: { origin: 'https://site109.click' },
      clients: { claim, matchAll, openWindow },
      skipWaiting,
      addEventListener: vi.fn((type: string, fn: (ev: unknown) => void) => handlers.set(type, fn)),
    });

    await import('../src/worker/sw');

    let installWait: Promise<unknown> | undefined;
    handlers.get('install')!({ waitUntil: (p: Promise<unknown>) => { installWait = p; } });
    await installWait;
    expect(mockCache.addAll).toHaveBeenCalledOnce();
    expect(cacheStore.has('https://site109.click/assets/app.js')).toBe(true);

    let activateWait: Promise<unknown> | undefined;
    handlers.get('activate')!({ waitUntil: (p: Promise<unknown>) => { activateWait = p; } });
    await activateWait;
    expect(deletedCaches).toEqual(['site109-offline:https%3A%2F%2Fsite109.click%2F:oldrev']);
    expect(claim).toHaveBeenCalledOnce();

    // Fetch cached asset
    let fetchedResp: Promise<Response> | undefined;
    handlers.get('fetch')!({
      request: new Request('https://site109.click/assets/app.js?v=1', { method: 'GET' }),
      respondWith: (p: Promise<Response>) => { fetchedResp = p; },
    });
    expect(await (await fetchedResp!).text()).toBe('cached:https://site109.click/assets/app.js');

    // Fetch navigation to scope
    let navResp: Promise<Response> | undefined;
    handlers.get('fetch')!({
      request: { method: 'GET', mode: 'navigate', url: 'https://site109.click/' },
      respondWith: (p: Promise<Response>) => { navResp = p; },
    });
    expect(await (await navResp!).text()).toBe('cached:https://site109.click/');

    // Messages: GET_META & APPLY_UPDATE
    const portMsg = vi.fn();
    handlers.get('message')!({ data: 'GET_META', ports: [{ postMessage: portMsg }] });
    expect(portMsg).toHaveBeenCalledWith({ version: '0.7.11', revision: 'rev12345678' });

    let updateWait: Promise<unknown> | undefined;
    handlers.get('message')!({ data: 'APPLY_UPDATE', waitUntil: (p: Promise<unknown>) => { updateWait = p; } });
    await updateWait;
    expect(skipWaiting).toHaveBeenCalledOnce();

    // Push & notificationclick
    let pushWait: Promise<unknown> | undefined;
    handlers.get('push')!({
      data: { json: () => ({ title: 'Alert', body: 'Body', url: '/' }) },
      waitUntil: (p: Promise<unknown>) => { pushWait = p; },
    });
    await pushWait;
    expect(showNotification).toHaveBeenCalledOnce();

    const close = vi.fn();
    let clickWait: Promise<unknown> | undefined;
    handlers.get('notificationclick')!({
      notification: { close, data: { url: 'https://site109.click/' } },
      waitUntil: (p: Promise<unknown>) => { clickWait = p; },
    });
    await clickWait;
    expect(close).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledOnce();

    // Also cover openWindow when no existing client matches
    matchAll.mockResolvedValueOnce([]);
    let clickOpenWait: Promise<unknown> | undefined;
    handlers.get('notificationclick')!({
      notification: { close, data: { url: 'https://site109.click/' } },
      waitUntil: (p: Promise<unknown>) => { clickOpenWait = p; },
    });
    await clickOpenWait;
    expect(openWindow).toHaveBeenCalledWith('https://site109.click/');
  });
});
