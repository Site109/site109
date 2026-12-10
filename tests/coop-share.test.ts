import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoopClient } from '../src/coop';
import { COOP_CODE_RE, normalizeRoomCode, sanitizeCallsign } from '../src/coop-protocol';
import { buildReportCardFile, buildShareUrl, dispatchShare } from '../src/share';

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.OPEN;
  sent: string[] = [];
  listeners = new Map<string, Array<(ev: unknown) => void>>();

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  addEventListener(type: string, fn: (ev: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }

  emit(type: string, ev: unknown = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn(ev);
  }

  send(raw: string) {
    this.sent.push(raw);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }
}

describe('coop protocol & CoopClient WebSocket state machine', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('normalizes room codes and callsigns', () => {
    expect(normalizeRoomCode(' ab-12 ! ')).toBe('AB12');
    expect(normalizeRoomCode('k9p4x')).toBe('K9P4X');
    expect(COOP_CODE_RE.test('K9P4')).toBe(true);
    expect(COOP_CODE_RE.test('A1')).toBe(false);
    expect(sanitizeCallsign('  Nu7<Alpha>  ').length).toBeGreaterThan(0);
    expect(sanitizeCallsign('   ')).toBe('Agent');
  });

  it('handles HTTP room listing/creation and full WebSocket room lifecycle + reconnect', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, rooms: [{ code: 'K9P4', host: 'A', players: 1, max: 4, difficulty: 'euclid', endless: false, wave: 0, phase: 'lobby', updatedAt: 1 }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, code: 'W7M3' }), { status: 200 })));

    const client = new CoopClient();
    const rooms = await client.listRooms();
    expect(rooms).toHaveLength(1);
    expect(await client.createRoom({ difficulty: 'euclid', endless: false, isPublic: true })).toBe('W7M3');

    const notices: string[] = [];
    client.handlers.onNotice = key => notices.push(key);

    const connPromise = client.connect('W7M3', 'Bravo');
    const ws = MockWebSocket.instances[0];
    expect(ws.url).toContain('code=W7M3');
    ws.emit('open');
    ws.emit('message', {
      data: JSON.stringify({
        t: 'welcome',
        selfId: 'm2',
        state: {
          code: 'W7M3',
          phase: 'lobby',
          difficulty: 'euclid',
          endless: false,
          isPublic: true,
          wave: 0,
          hostId: 'm1',
          members: [
            { id: 'm1', name: 'Alpha', colorIdx: 0, ready: true, host: true, hp: 100, maxHp: 100, down: false, kills: 0 },
            { id: 'm2', name: 'Bravo', colorIdx: 1, ready: false, host: false, hp: 100, maxHp: 100, down: false, kills: 0 },
          ],
        },
      }),
    });

    expect(await connPromise).toBe(true);
    expect(client.connected).toBe(true);
    expect(client.isHost).toBe(false);

    // Host migration notice
    ws.emit('message', {
      data: JSON.stringify({
        t: 'room',
        state: {
          code: 'W7M3',
          phase: 'lobby',
          difficulty: 'keter',
          endless: true,
          isPublic: true,
          wave: 0,
          hostId: 'm2',
          members: [{ id: 'm2', name: 'Bravo', colorIdx: 1, ready: true, host: true, hp: 100, maxHp: 100, down: false, kills: 0 }],
        },
      }),
    });
    expect(client.isHost).toBe(true);
    expect(notices).toContain('coop_became_host');

    client.setReady(true);
    client.updateConfig({ difficulty: 'safe', endless: false, isPublic: true });
    client.startMatch();
    client.nextWave(true);
    client.sendEvent('shot', { x: 10, y: 20 });
    client.send({ t: 'pose', x: 1, y: 2, an: 0, wp: 0, fl: 0, hp: 100, mhp: 100, ar: 50, mar: 50, dn: 0, kl: 1, it: false });
    client.send({ t: 'world', snap: { w: 1, tm: 10, wt: 10, al: 0, hs: 0, sc: 0, ph: 'combat', rs: null, cl: [], en: [], an: [], dv: [], dr: [], pl: [] } });

    // Exercise remaining message handlers (pong, notice, pose, ev, world, error, bad json)
    const received: string[] = [];
    client.handlers.onNotice = k => received.push(`n:${k}`);
    client.handlers.onPose = () => received.push('pose');
    client.handlers.onEvent = (_f, k) => received.push(`ev:${k}`);
    client.handlers.onWorld = () => received.push('world');
    client.handlers.onError = code => received.push(`err:${code}`);
    ws.emit('message', { data: JSON.stringify({ t: 'pong', ts: performance.now() - 12 }) });
    ws.emit('message', { data: JSON.stringify({ t: 'notice', key: 'coop_started' }) });
    ws.emit('message', { data: JSON.stringify({ t: 'pose', from: 'm1', x: 5, y: 6, an: 0, wp: 0, fl: 0, hp: 90, mhp: 100, ar: 40, mar: 50, dn: 0, kl: 1, it: false }) });
    ws.emit('message', { data: JSON.stringify({ t: 'ev', from: 'm1', k: 'heal', d: {} }) });
    ws.emit('message', { data: JSON.stringify({ t: 'world', snap: {} }) });
    ws.emit('message', { data: JSON.stringify({ t: 'error', code: 'coop_full' }) });
    ws.emit('message', { data: 'not-json' });
    expect(received).toContain('pose');
    expect(received).toContain('world');
    expect(received).toContain('err:coop_full');

    // Ping interval & unexpected close reconnect timer
    vi.useFakeTimers();
    vi.advanceTimersByTime(4100);
    ws.readyState = MockWebSocket.CLOSED;
    ws.emit('close');
    expect(client.reconnecting).toBe(true);
    vi.advanceTimersByTime(1300);
    client.disconnect();
    expect(client.connected).toBe(false);
    expect(client.reconnecting).toBe(false);

    // Failed connect before open + failed HTTP list/create fallback
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    expect(await client.listRooms()).toEqual([]);
    expect(await client.createRoom({ difficulty: 'euclid', endless: false, isPublic: true })).toBeNull();
    const failConn = client.connect('W7M3', 'Bravo');
    const ws2 = MockWebSocket.instances[MockWebSocket.instances.length - 1];
    ws2.emit('error');
    ws2.emit('close');
    expect(await failConn).toBe(false);
  });
});

describe('share system & PNG report card builder', () => {
  it('builds share URLs cleanly with optional co-op room query parameter', () => {
    expect(buildShareUrl()).toBe(`${location.origin}${location.pathname}`);
    expect(buildShareUrl('K9P4')).toBe(`${location.origin}${location.pathname}?room=K9P4`);
  });

  it('renders a PNG File battle report card', async () => {
    const file = await buildReportCardFile({
      lang: 'zh',
      outcome: 'win',
      resultTitle: '行动完成',
      modeTag: '单兵作战 · Euclid',
      callsign: 'Nu7-Tester',
      version: '0.7.11',
      newBest: true,
      stats: [
        ['最终得分', '12 400'],
        ['存活波次', 10],
        ['击杀总数', 142],
        ['命中率', '68%'],
        ['完好收容间', '3 / 3'],
        ['行动用时', '08:15'],
      ],
    });
    expect(file).not.toBeNull();
    expect(file!.type).toBe('image/png');
    expect(file!.name).toBe('site109-report-v0.7.11.png');
  });

  it('dispatches Web Share API, handles user cancellation, and falls back to download + clipboard', async () => {
    const shareFn = vi.fn(async () => undefined);
    const canShareFn = vi.fn(() => true);
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareFn });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShareFn });

    const dummyFile = new File([new Uint8Array([1, 2, 3])], 'card.png', { type: 'image/png' });
    expect(await dispatchShare({ title: 'Site-109', text: 'Report', url: 'https://site109.click', file: dummyFile })).toBe('native');
    expect(shareFn).toHaveBeenCalledWith(expect.objectContaining({ files: [dummyFile] }));

    shareFn.mockRejectedValueOnce(new DOMException('cancel', 'AbortError'));
    expect(await dispatchShare({ title: 'Site-109', text: 'Report', url: 'https://site109.click' })).toBe('cancelled');

    // Non-native fallback: clipboard + PNG download
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    expect(await dispatchShare({ title: 'Site-109', text: 'Summary', url: 'https://site109.click', file: dummyFile })).toBe('copied-card');
    expect(writeText).toHaveBeenCalledWith('Summary\nhttps://site109.click');

    expect(await dispatchShare({ title: 'Site-109', text: 'Invite', url: 'https://site109.click/?room=K9P4' })).toBe('copied');

    // Non-abort navigator.share rejection falls back to download / failed
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn(async () => { throw new Error('share blocked'); }) });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    expect(await dispatchShare({ title: 'Site-109', text: 'Card', url: 'https://site109.click', file: dummyFile })).toBe('downloaded');
    expect(await dispatchShare({ title: 'Site-109', text: 'Text', url: 'https://site109.click' })).toBe('failed');
  });
});
