import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInput } from '../src/input';
import { map } from '../src/map';
import { startPwa } from '../src/pwa';
import { createRenderer } from '../src/render';
import { startGame } from '../src/runtime';
import type { RuntimeSession } from '../src/session';
import { mountUi } from '../src/ui';
import { renderChangelogView, renderManualView, renderStatsGrid } from '../src/ui-views';
import { mountHtmlFixture } from './helpers/dom-fixture';

describe('ui-views rendering', () => {
  it('renders stats grid, manual tabs (controls/hostiles/anomalies), and changelog list', () => {
    document.body.innerHTML = `
      <div id="stats"></div>
      <div id="mtabs"></div><div id="mcontent"></div>
      <p id="ccur"></p><div id="clist"></div>
    `;
    renderStatsGrid(document.getElementById('stats')!, [['end_score', 1200], ['end_wave', 4]]);
    expect(document.getElementById('stats')!.children).toHaveLength(2);

    const tabs = document.getElementById('mtabs')!;
    const content = document.getElementById('mcontent')!;
    const onTab = vi.fn();
    renderManualView(tabs, content, 'controls', onTab);
    expect(content.querySelector('.control-list')).not.toBeNull();

    renderManualView(tabs, content, 'hostiles', onTab);
    expect(content.querySelectorAll('.manual-card').length).toBeGreaterThan(3);

    renderManualView(tabs, content, 'anomalies', onTab);
    expect(content.querySelectorAll('.manual-card').length).toBe(6);

    renderChangelogView(document.getElementById('ccur')!, document.getElementById('clist')!);
    expect(document.getElementById('clist')!.children.length).toBeGreaterThan(5);
  });
});

describe('UI state machine, Start -> Lobby -> Match -> Report, Co-op ?room deep-link & PWA', () => {
  const controllers: AbortController[] = [];

  beforeEach(() => {
    localStorage.clear();
    mountHtmlFixture();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/account')) {
        return new Response(JSON.stringify({ username: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/leaderboard')) {
        return new Response(JSON.stringify({ ok: true, mode: 'operation', difficulty: 'euclid', currentVersion: '0.7.11', entries: [], me: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/coop/rooms')) {
        return new Response(JSON.stringify({ ok: true, rooms: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }));
  });

  afterEach(() => {
    while (controllers.length) controllers.pop()!.abort();
    vi.useRealTimers();
    try { window.history.replaceState(null, '', '/'); } catch { /* ignore */ }
  });

  it('boots onto Start screen, navigates through Lobby, overlays, Briefing, Play, Pause, and Share', async () => {
    const ac = new AbortController();
    controllers.push(ac);
    const session: RuntimeSession = { state: 'start' };
    const arena = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    map.loadArtwork(ac.signal);
    const controls = createInput(session, ac.signal);
    const renderer = createRenderer(arena, radar, session, controls, ac.signal);
    const ui = mountUi(session, controls, renderer, ac.signal);

    // Wait async /api/account probe
    await Promise.resolve();
    await Promise.resolve();

    expect(session.state).toBe('start');
    expect(document.getElementById('start')!.hidden).toBe(false);
    expect(document.getElementById('menu')!.hidden).toBe(true);

    // Enter Lobby
    document.getElementById('enter-lobby')!.click();
    expect(session.state).toBe('menu');
    expect(document.getElementById('start')!.hidden).toBe(true);
    expect(document.getElementById('menu')!.hidden).toBe(false);

    // Switch mode & difficulty in Lobby
    (document.getElementById('mode-collective') as HTMLInputElement).checked = true;
    document.getElementById('mode-collective')!.dispatchEvent(new Event('change'));
    (document.getElementById('keter') as HTMLInputElement).checked = true;
    document.getElementById('keter')!.dispatchEvent(new Event('change'));
    expect(document.getElementById('lobby-stage-threat')!.textContent!.length).toBeGreaterThan(0);

    // Language switch & Return to Surveillance preview
    document.getElementById('language')!.click();
    document.getElementById('start-open')!.click();
    expect(session.state).toBe('start');
    document.getElementById('feed-prev')!.click();
    expect(session.feed).toBe('tour');
    document.getElementById('start-language')!.click();
    expect(document.getElementById('feed-id')!.textContent).toBe('CAM 03');
    document.getElementById('feed-next')!.click();
    expect(session.feed).toBe('atrium');
    document.getElementById('enter-lobby')!.click();
    expect(session.state).toBe('menu');

    // Lobby Share fallback copy
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    document.getElementById('lobby-share')!.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalled();

    // Open Manual, Leaderboard, Changelog, Settings, Account, and Credits
    document.getElementById('manual-open')!.click();
    expect(session.state).toBe('manual');
    document.querySelector<HTMLButtonElement>('[data-close="manual"]')!.click();
    expect(session.state).toBe('menu');

    document.getElementById('leaderboard-open')!.click();
    expect(session.state).toBe('leaderboard');
    document.querySelector<HTMLButtonElement>('[data-close="leaderboard"]')!.click();

    ui.openChangelog();
    expect(session.state).toBe('changelog');
    document.querySelector<HTMLButtonElement>('[data-close="changelog"]')!.click();

    document.getElementById('settings-open')!.click();
    expect(session.state).toBe('settings');
    document.querySelector<HTMLButtonElement>('[data-close="settings"]')!.click();

    document.getElementById('credits-open')!.click();
    expect(session.state).toBe('credits');
    document.querySelector<HTMLButtonElement>('[data-close="credits"]')!.click();

    // Begin -> Brief -> Back, then Endless -> Deploy -> Pause -> Settings -> Back -> Resume -> Abandon
    document.getElementById('begin')!.click();
    expect(session.state).toBe('brief');
    document.getElementById('brief-back')!.click();
    expect(session.state).toBe('menu');
    document.getElementById('endless')!.click();
    expect(session.state).toBe('brief');
    document.getElementById('deploy')!.click();
    expect(session.state).toBe('play');
    expect(ui.run).not.toBeNull();
    expect(document.getElementById('hud')!.hidden).toBe(false);

    const input = controls.poll(ui.run!.player.x, ui.run!.player.y, renderer.world);
    ui.update(0.016, input);
    document.getElementById('pause-open')!.click();
    expect(session.state).toBe('pause');
    document.getElementById('pause-settings')!.click();
    expect(session.state).toBe('settings');
    document.querySelector<HTMLButtonElement>('[data-close="settings"]')!.click();
    expect(session.state).toBe('pause');
    document.getElementById('resume')!.click();
    expect(session.state).toBe('play');
    document.getElementById('pause-open')!.click();
    document.getElementById('abandon')!.click();
    expect(session.state).toBe('menu');
    expect(ui.run).toBeNull();
  });

  it('auto-opens Co-op dialog and triggers room join when ?room= deep-link is present', async () => {
    window.history.replaceState(null, '', '/?room=k9p4');
    const ac = new AbortController();
    controllers.push(ac);
    const session: RuntimeSession = { state: 'start' };
    const arena = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    const controls = createInput(session, ac.signal);
    const renderer = createRenderer(arena, radar, session, controls, ac.signal);

    // Mock WebSocket failing fast so join settles cleanly
    vi.stubGlobal('WebSocket', class {
      listeners = new Map<string, Array<() => void>>();
      addEventListener(type: string, fn: () => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
      }
      close() {}
      constructor() {
        queueMicrotask(() => {
          for (const fn of this.listeners.get('close') ?? []) fn();
        });
      }
    });

    mountUi(session, controls, renderer, ac.signal);
    expect(session.state).toBe('coop');
    expect((document.getElementById('coop-code') as HTMLInputElement).value).toBe('K9P4');
    expect(window.location.search).toBe('');
  });

  it('boots startGame lifecycle and handles PWA update controls cleanly', async () => {
    const arena = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    let rafCb: ((now: number) => void) | null = null;
    vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => {
      rafCb = cb;
      return 1;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubEnv('DEV', false);
    const origDev = import.meta.env.DEV;
    (import.meta.env as unknown as { DEV: boolean }).DEV = false;
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn(async () => ({
          installing: null,
          waiting: null,
          active: null,
          addEventListener: vi.fn(),
          update: vi.fn(async () => undefined),
        })),
        getRegistration: vi.fn(async () => undefined),
        addEventListener: vi.fn(),
        controller: null,
      },
    });

    try {
      expect(() => startGame(arena, radar)).not.toThrow();
      (rafCb as ((now: number) => void) | null)?.(16);
      (rafCb as ((now: number) => void) | null)?.(32);
      document.getElementById('enter-lobby')!.click();
      document.getElementById('begin')!.click();
      document.getElementById('deploy')!.click();
      (rafCb as ((now: number) => void) | null)?.(48);
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));

      const ac = new AbortController();
      controllers.push(ac);
      const openChangelog = vi.fn();
      startPwa({ state: 'menu' }, ac.signal, openChangelog);
      await Promise.resolve();
      document.getElementById('settings-changelog')!.click();
      expect(openChangelog).toHaveBeenCalledOnce();
    } finally {
      (import.meta.env as unknown as { DEV: boolean }).DEV = origDev;
    }
  });
});
