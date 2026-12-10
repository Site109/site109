// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DefenseRoom } from '../src/worker/coop-room';
import { MockDurableObjectState, MockDurableWebSocket } from './helpers/worker-env';

describe('DefenseRoom Durable Object (coop-room)', () => {
  const OriginalResponse = globalThis.Response;

  beforeEach(() => {
    vi.stubGlobal('Response', class extends OriginalResponse {
      readonly webSocket: WebSocket | null;
      constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: WebSocket | null }) {
        const isUpgrade = init?.status === 101;
        super(isUpgrade ? null : body, isUpgrade ? { status: 200 } : init);
        if (isUpgrade) {
          Object.defineProperty(this, 'status', { value: 101 });
          this.webSocket = init.webSocket ?? null;
        } else {
          this.webSocket = null;
        }
      }
    });
    vi.stubGlobal('WebSocketPair', class {
      0 = new MockDurableWebSocket();
      1 = new MockDurableWebSocket();
    });
  });

  afterEach(() => {
    vi.stubGlobal('Response', OriginalResponse);
  });

  function createEnv(lobbyCtx: MockDurableObjectState) {
    const rooms = new Map<string, { ctx: MockDurableObjectState; room: DefenseRoom }>();
    const env = {
      COOP_ROOM: {
        idFromName(name: string) {
          return { name } as unknown as DurableObjectId;
        },
        get(id: DurableObjectId) {
          const name = (id as unknown as { name: string }).name;
          if (name === '__lobby__') {
            const lobbyRoom = new DefenseRoom(lobbyCtx as unknown as DurableObjectState, env as unknown as never);
            return {
              fetch: (req: RequestInfo | URL, init?: RequestInit) =>
                lobbyRoom.fetch(req instanceof Request ? req : new Request(req, init)),
            } as unknown as DurableObjectStub;
          }
          let entry = rooms.get(name);
          if (!entry) {
            const ctx = new MockDurableObjectState();
            entry = { ctx, room: new DefenseRoom(ctx as unknown as DurableObjectState, env as unknown as never) };
            rooms.set(name, entry);
          }
          return {
            fetch: (req: RequestInfo | URL, init?: RequestInit) =>
              entry!.room.fetch(req instanceof Request ? req : new Request(req, init)),
          } as unknown as DurableObjectStub;
        },
      },
    };
    return { env, rooms };
  }

  it('creates rooms, checks existence, rejects invalid codes/upgrades, and enforces capacity', async () => {
    const lobbyCtx = new MockDurableObjectState();
    const { env } = createEnv(lobbyCtx);

    const ctx = new MockDurableObjectState();
    const room = new DefenseRoom(ctx as unknown as DurableObjectState, env as unknown as never);

    const initRes = await room.fetch(new Request('https://room/meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'K9P4', difficulty: 'euclid', endless: false, isPublic: true }),
    }));
    expect(initRes.status).toBe(200);

    const notFound = await room.fetch(new Request('https://room/unknown'));
    expect(notFound.status).toBe(404);

    // Connect 4 members cleanly via /ws
    const sockets: MockDurableWebSocket[] = [];
    for (let i = 1; i <= 4; i++) {
      const wsRes = await room.fetch(new Request(`https://room/ws?code=K9P4&name=Op${i}`, {
        headers: { Upgrade: 'websocket' },
      }));
      expect(wsRes.status).toBe(101);
      const serverWs = ctx.getWebSockets()[i - 1];
      sockets.push(serverWs);
    }

    // Active room rejects duplicate /meta initialization (409)
    const dupRes = await room.fetch(new Request('https://room/meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'K9P4' }),
    }));
    expect(dupRes.status).toBe(409);

    // 5th player rejected due to capacity
    const fullRes = await room.fetch(new Request('https://room/ws?code=K9P4&name=Op5', {
      headers: { Upgrade: 'websocket' },
    }));
    expect(fullRes.status).toBe(409);

    // Host configures room, peer toggles ready, host starts match & next wave, ping/ev/world
    const hostWs = sockets[0];
    const peerWs = sockets[1];
    const welcome = JSON.parse(hostWs.sent[0]);
    expect(welcome.t).toBe('welcome');
    expect(welcome.state.hostId).toBe(welcome.selfId);

    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'cfg', difficulty: 'keter', endless: true }));
    await room.webSocketMessage(peerWs as unknown as WebSocket, JSON.stringify({ t: 'ready', ready: true }));
    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'ping', ts: 42 }));
    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'pose', x: 100, y: 200, an: 0, wp: 1, fl: 0, hp: 100, armor: 50, down: false }));
    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'ev', k: 'shot', d: { x: 1, y: 2 } }));
    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'start' }));
    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'world', snap: { phase: 'armory', wave: 1 } }));
    await room.webSocketMessage(hostWs as unknown as WebSocket, JSON.stringify({ t: 'next', endless: true }));
    expect(hostWs.sent.some(m => m.includes('"t":"pong"'))).toBe(true);
    expect(peerWs.sent.some(m => m.includes('"difficulty":"keter"'))).toBe(true);

    // Host disconnects -> migrates host to remaining member
    hostWs.readyState = 3;
    ctx.removeWebSocket(hostWs);
    await room.webSocketClose(hostWs as unknown as WebSocket);
    const meta = await ctx.storage.get<{ hostId: string }>('room_meta');
    expect(meta?.hostId).not.toBe(welcome.selfId);

    // Public lobby listing
    const lobby = new DefenseRoom(lobbyCtx as unknown as DurableObjectState, env as unknown as never);
    const listRes = await lobby.fetch(new Request('https://room/lobby/rooms'));
    const listed = await listRes.json() as { ok: boolean; rooms: Array<{ code: string }> };
    expect(listed.ok).toBe(true);
    expect(listed.rooms.some(r => r.code === 'K9P4')).toBe(true);

    // Disconnect remaining sockets via close/error -> idle room cleanup via alarm()
    for (const s of sockets.slice(1)) {
      s.readyState = 3;
      ctx.removeWebSocket(s);
    }
    await room.webSocketError(sockets[1] as unknown as WebSocket);
    await room.alarm();
    const freshLobby = new DefenseRoom(lobbyCtx as unknown as DurableObjectState, env as unknown as never);
    const afterCleanup = await (await freshLobby.fetch(new Request('https://room/lobby/rooms'))).json() as { rooms: Array<{ code: string }> };
    expect(afterCleanup.rooms.some(r => r.code === 'K9P4')).toBe(false);
  });
});
