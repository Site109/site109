import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audio } from '../src/audio';
import { Operation } from '../src/game';
import { createInput } from '../src/input';
import { map } from '../src/map';
import { createRenderer } from '../src/render';
import type { RuntimeSession } from '../src/session';
import { mountUi } from '../src/ui';
import { mountHtmlFixture } from './helpers/dom-fixture';

describe('UI integration: Account, Leaderboard, Co-op room modal, Armory buy & Report Share', () => {
  const controllers: AbortController[] = [];

  beforeEach(() => {
    localStorage.clear();
    mountHtmlFixture();
  });

  afterEach(() => {
    while (controllers.length) controllers.pop()!.abort();
    audio.siren(false);
    audio.setMusic(0);
    vi.useRealTimers();
  });

  it('exercises Account sign-up/sync/cloud-checkpoint, Leaderboard filters, and Armory -> Report Share flow', async () => {
    let signedUser: string | null = null;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/account')) {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { action: string; username?: string };
          if (body.action === 'logout') {
            signedUser = null;
            return Response.json({ username: null });
          }
          signedUser = body.username ?? 'Op_Alpha';
          return Response.json({ username: signedUser, suspended: false });
        }
        return Response.json({ username: signedUser, suspended: false });
      }
      if (url.includes('/api/save')) {
        const sampleCp = new Operation(false, 1).toCheckpoint();
        sampleCp.wave = 2;
        return Response.json({
          save: {
            records: { operation_euclid: 4200 },
            settings: null,
            checkpoint: init?.method === 'PUT' ? null : sampleCp,
            updatedAt: Date.now(),
          },
          ok: true,
          updatedAt: Date.now(),
        });
      }
      if (url.includes('/api/leaderboard')) {
        return Response.json({
          mode: 'operation',
          difficulty: 'euclid',
          total: 2,
          me: { rank: 2, username: 'Op_Alpha', score: 4200, wave: 8, kills: 70, accuracy: 65, intact: 3, durationSec: 210, outcome: 'kia', achievedAt: Date.now(), version: '0.7.11', isSelf: true },
          entries: [
            { rank: 1, username: 'Commander', score: 9800, wave: 10, kills: 140, accuracy: 78, intact: 3, durationSec: 400, outcome: 'win', achievedAt: Date.now(), version: '0.7.11', isSelf: false },
            { rank: 2, username: 'Op_Alpha', score: 4200, wave: 8, kills: 70, accuracy: 65, intact: 3, durationSec: 210, outcome: 'kia', achievedAt: Date.now(), version: '0.7.11', isSelf: true },
          ],
        });
      }
      if (url.includes('/api/run/start')) {
        return Response.json({ runId: 'run-12345678', waveToken: 'tok-1', reinforceArmed: false, airdropArmed: false });
      }
      if (url.includes('/api/run/wave')) {
        return Response.json({ ok: true, waveToken: 'tok-2', checkpoint: null, updatedAt: Date.now() });
      }
      if (url.includes('/api/run/finish')) {
        return Response.json({
          ok: true,
          recordUpdated: true,
          records: { operation_euclid: 5600 },
          leaderboard: { improved: true, entry: { rank: 1, username: 'Op_Alpha', score: 5600, wave: 10, kills: 90, accuracy: 70, intact: 3, durationSec: 300, outcome: 'win', achievedAt: Date.now(), version: '0.7.11', isSelf: true } },
        });
      }
      return Response.json({ ok: true });
    }));

    const ac = new AbortController();
    controllers.push(ac);
    audio.attach(ac.signal);
    const session: RuntimeSession = { state: 'start' };
    const arena = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    map.loadArtwork(ac.signal);
    const controls = createInput(session, ac.signal);
    const renderer = createRenderer(arena, radar, session, controls, ac.signal);
    const ui = mountUi(session, controls, renderer, ac.signal);

    await vi.waitFor(() => {
      expect((document.getElementById('account-open') as HTMLButtonElement).hidden).toBe(false);
    });

    // Open Account profile, sync, logout, switch tabs register/login
    document.getElementById('enter-lobby')!.click();
    document.getElementById('lobby-account-btn')!.click();
    expect(session.state).toBe('account');

    // Exercise account guide & all 3 register validation branches while logged out
    document.getElementById('account-guide-dismiss')!.click();
    document.getElementById('account-guide-open')!.click();
    document.getElementById('account-register')!.click();
    (document.getElementById('account-username') as HTMLInputElement).value = '!';
    (document.getElementById('account-password') as HTMLInputElement).value = '123';
    (document.getElementById('account-confirm') as HTMLInputElement).value = '456';
    document.getElementById('account-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(document.getElementById('account-status')!.textContent?.length).toBeGreaterThan(0);

    (document.getElementById('account-username') as HTMLInputElement).value = 'Op_Alpha';
    document.getElementById('account-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    (document.getElementById('account-password') as HTMLInputElement).value = 'password123';
    document.getElementById('account-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    document.getElementById('account-login')!.click();
    (document.getElementById('account-username') as HTMLInputElement).value = 'Op_Alpha';
    (document.getElementById('account-password') as HTMLInputElement).value = 'password123';
    document.getElementById('account-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('account-profile')!.hidden).toBe(false);
    });
    document.getElementById('cloud-sync')!.click();
    await Promise.resolve();
    document.getElementById('cloud-delete')!.click();
    await Promise.resolve();
    document.querySelector<HTMLButtonElement>('[data-close="account"]')!.click();

    // Exercise settings controls (audio sliders, shake, checkboxes, language & close)
    document.getElementById('settings-open')!.click();
    const setMaster = document.getElementById('master') as HTMLInputElement;
    setMaster.value = '60';
    setMaster.dispatchEvent(new Event('input', { bubbles: true }));
    const setMusic = document.getElementById('music') as HTMLInputElement;
    setMusic.value = '40';
    setMusic.dispatchEvent(new Event('input', { bubbles: true }));
    const setSfx = document.getElementById('sfx') as HTMLInputElement;
    setSfx.value = '70';
    setSfx.dispatchEvent(new Event('input', { bubbles: true }));
    const setShake = document.getElementById('shake') as HTMLInputElement;
    setShake.value = '50';
    setShake.dispatchEvent(new Event('input', { bubbles: true }));
    for (const id of ['dmgNums', 'hints', 'rumble', 'cleanHud']) {
      const cb = document.getElementById(id) as HTMLInputElement;
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const setLang = document.getElementById('set-language') as HTMLSelectElement;
    setLang.value = 'zh';
    setLang.dispatchEvent(new Event('change', { bubbles: true }));
    setLang.value = 'en';
    setLang.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector<HTMLButtonElement>('[data-close="settings"]')!.click();

    // Leaderboard tabs & rendering
    document.getElementById('leaderboard-open')!.click();
    await vi.waitFor(() => {
      expect(document.getElementById('lb-body')!.children.length).toBe(2);
    });
    const modeTabs = document.querySelectorAll<HTMLButtonElement>('#lb-mode-tabs button');
    modeTabs[1]?.click();
    const diffTabs = document.querySelectorAll<HTMLButtonElement>('#lb-diff-tabs button');
    diffTabs[2]?.click();
    diffTabs[0]?.click();
    document.getElementById('lb-refresh')!.click();
    await Promise.resolve();
    document.querySelector<HTMLButtonElement>('[data-close="leaderboard"]')!.click();

    // Deploy run -> Clear wave -> Armory buy -> Next wave -> Finish Win -> Report Share
    document.getElementById('begin')!.click();
    document.getElementById('deploy')!.click();
    await Promise.resolve();
    expect(ui.run).not.toBeNull();

    const run = ui.run!;
    run.credits = run.guard.addCredits(2000);
    run.clearWave();
    const input = controls.poll(run.player.x, run.player.y, renderer.world);
    ui.update(0.016, input);
    expect(session.state).toBe('armory');

    // Buy across armory tabs
    const armTabs = document.querySelectorAll<HTMLButtonElement>('#arm-tabs button');
    for (const tab of Array.from(armTabs)) {
      tab.click();
      document.querySelector<HTMLButtonElement>('#arm-items [data-buy]')?.click();
    }

    // Trigger wave 10 win -> report screen -> click Share Report
    document.getElementById('next')!.click();
    expect(session.state).toBe('play');
    run.wave = 10;
    run.queue = [];
    run.enemies = [];
    run.reinforceQueue = [];
    run.setReinforceArmed(false);
    for (let i = 0; i < 100 && session.state === 'play'; i++) {
      ui.update(0.05, controls.poll(run.player.x, run.player.y, renderer.world));
    }
    expect(session.state).toBe('report');

    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    document.getElementById('report-share')!.click();
    await vi.waitFor(() => {
      expect(document.getElementById('report-share-msg')!.hidden).toBe(false);
    });
    expect(writeText).toHaveBeenCalled();

    // Continue into endless mode, then test retry & return via pause -> verify logout
    document.getElementById('continue')!.click();
    expect(session.state).toBe('play');
    expect(run.endless).toBe(true);
    window.dispatchEvent(new Event('resize'));
    ui.update(0.016, controls.poll(run.player.x, run.player.y, renderer.world));
    document.getElementById('pause-open')!.click();
    document.getElementById('abandon')!.click();
    document.getElementById('lobby-account-btn')!.click();
    document.getElementById('account-logout')!.click();
    await vi.waitFor(() => {
      expect(document.getElementById('account-form')!.hidden).toBe(false);
    });
  });

  it('exercises Co-op lobby UI, room creation, share link, ready/config/leave', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/coop/rooms')) {
        return Response.json({
          ok: true,
          code: 'W7M3',
          rooms: [{ code: 'K9P4', host: 'Alpha', players: 1, max: 4, difficulty: 'euclid', endless: false, wave: 0, phase: 'lobby', updatedAt: Date.now() }],
        });
      }
      return Response.json({ username: null });
    }));

    class FakeWs {
      static OPEN = 1;
      readyState = 1;
      sent: string[] = [];
      listeners = new Map<string, Array<(ev: unknown) => void>>();
      addEventListener(type: string, fn: (ev: unknown) => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
      }
      send(s: string) { this.sent.push(s); }
      close() { this.readyState = 3; }
      constructor() {
        queueMicrotask(() => {
          for (const fn of this.listeners.get('open') ?? []) fn({});
          for (const fn of this.listeners.get('message') ?? []) {
            fn({
              data: JSON.stringify({
                t: 'welcome',
                selfId: 'm1',
                state: {
                  code: 'W7M3',
                  phase: 'lobby',
                  difficulty: 'euclid',
                  endless: false,
                  isPublic: true,
                  wave: 0,
                  hostId: 'm1',
                  members: [{ id: 'm1', name: 'Nu7', colorIdx: 0, ready: true, host: true, hp: 100, maxHp: 100, down: false, kills: 0 }],
                },
              }),
            });
          }
        });
      }
    }
    vi.stubGlobal('WebSocket', FakeWs);

    const ac = new AbortController();
    controllers.push(ac);
    audio.attach(ac.signal);
    const session: RuntimeSession = { state: 'menu' };
    const arena = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    const controls = createInput(session, ac.signal);
    const renderer = createRenderer(arena, radar, session, controls, ac.signal);
    mountUi(session, controls, renderer, ac.signal);

    document.getElementById('enter-lobby')!.click();
    document.getElementById('coop-open')!.click();
    expect(session.state).toBe('coop');

    document.getElementById('coop-create')!.click();
    await vi.waitFor(() => {
      expect(document.getElementById('coop-room')!.hidden).toBe(false);
    });

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    document.getElementById('coop-copy')!.click();
    await Promise.resolve();
    document.getElementById('coop-share')!.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledTimes(2);

    const endlessChk = document.getElementById('coop-room-endless') as HTMLInputElement;
    endlessChk.checked = true;
    endlessChk.dispatchEvent(new Event('change'));
    const pubChk = document.getElementById('coop-room-public') as HTMLInputElement;
    pubChk.checked = false;
    pubChk.dispatchEvent(new Event('change'));
    document.getElementById('coop-start')!.click();
    document.getElementById('coop-leave')!.click();
    expect(document.getElementById('coop-setup')!.hidden).toBe(false);
    document.getElementById('coop-refresh')!.click();
    await Promise.resolve();
    (document.getElementById('coop-code') as HTMLInputElement).value = 'K9P4';
    document.getElementById('coop-join')!.click();
    await vi.waitFor(() => {
      expect(document.getElementById('coop-room')!.hidden).toBe(false);
    });
    document.getElementById('coop-ready')!.click();
    document.getElementById('coop-leave')!.click();
  });

  it('exercises waiting Service Worker update flow and install prompt dismissal', async () => {
    vi.stubEnv('DEV', false);
    const origDev = import.meta.env.DEV;
    (import.meta.env as unknown as { DEV: boolean }).DEV = false;
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });

    const postMessage = vi.fn();
    const activePostMessage = vi.fn((_msg: unknown, ports?: MessagePort[]) => {
      ports?.[0]?.postMessage({ version: '0.7.12', revision: 'rev-updated-99' });
    });
    const updateFn = vi.fn(async () => undefined);
    const waitingWorker = { state: 'installed', postMessage, addEventListener: vi.fn() };
    const reg = {
      installing: null,
      waiting: waitingWorker,
      active: { postMessage: activePostMessage },
      addEventListener: vi.fn(),
      update: updateFn,
    };
    const swListeners = new Map<string, Array<() => void>>();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn(async () => reg),
        getRegistration: vi.fn(async () => reg),
        addEventListener: vi.fn((type: string, fn: () => void) => swListeners.set(type, [...(swListeners.get(type) ?? []), fn])),
        controller: { postMessage: vi.fn(), scriptURL: 'https://site109.click/sw.js' },
      },
    });

    try {
      const { startPwa } = await import('../src/pwa');
      const ac = new AbortController();
      controllers.push(ac);
      const openChangelog = vi.fn();
      expect(reg.waiting).toBeTruthy();
      expect((import.meta.env as unknown as { DEV: boolean }).DEV).toBe(false);
      startPwa({ state: 'menu' }, ac.signal, openChangelog);
      await vi.waitFor(() => {
        expect(document.getElementById('update-guide')!.hidden).toBe(false);
      });

      const promptFn = vi.fn(async () => undefined);
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), {
        prompt: promptFn,
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      }));
      document.getElementById('install-game')!.click();
      await Promise.resolve();
      expect(promptFn).toHaveBeenCalledOnce();
      document.getElementById('install-dismiss')!.click();
      window.dispatchEvent(new Event('appinstalled'));
      window.dispatchEvent(new Event('online'));

      document.getElementById('update-guide-changelog')!.click();
      document.getElementById('update-dismiss')!.click();
      document.getElementById('updated-dismiss')!.click();
      document.getElementById('updated-changelog')!.click();
      document.getElementById('settings-check-update')!.click();
      await Promise.resolve();
      for (const fn of swListeners.get('controllerchange') ?? []) fn();
      document.getElementById('update-guide-apply')!.click();
      expect(postMessage).toHaveBeenCalledWith('APPLY_UPDATE');

      document.getElementById('settings-changelog')!.click();
      expect(openChangelog).toHaveBeenCalledTimes(3);
    } finally {
      (import.meta.env as unknown as { DEV: boolean }).DEV = origDev;
      vi.unstubAllEnvs();
    }
  });
});
