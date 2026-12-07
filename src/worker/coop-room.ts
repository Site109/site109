import {
  COOP_CODE_RE,
  COOP_LOBBY_NAME,
  COOP_MAX_PLAYERS,
  normalizeRoomCode,
  sanitizeCallsign,
} from '../coop-protocol';
import type {
  CoopClientMessage,
  CoopDifficulty,
  CoopMember,
  CoopPhase,
  CoopRoomState,
  CoopRoomSummary,
  CoopServerMessage,
} from '../coop-protocol';

interface CoopEnv {
  COOP_ROOM: DurableObjectNamespace;
}

interface StoredRoomMeta {
  code: string;
  phase: CoopPhase;
  difficulty: CoopDifficulty;
  endless: boolean;
  isPublic: boolean;
  wave: number;
  hostId: string;
  recentColors?: Record<string, { colorIdx: number; at: number }>;
}

type LobbyIndex = Record<string, CoopRoomSummary>;

const LOBBY_TTL_MS = 45_000;
const ROOM_IDLE_CLEANUP_MS = 15 * 60_000;

function isDiff(value: unknown): value is CoopDifficulty {
  return value === 'safe' || value === 'euclid' || value === 'keter';
}

function sendJson(ws: WebSocket, msg: CoopServerMessage): void {
  try {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  } catch {
    // Ignore closed sockets during broadcast races.
  }
}

export class DefenseRoom implements DurableObject {
  private metaCache: StoredRoomMeta | null = null;
  private lobbyCache: LobbyIndex | null = null;
  private lastLobbySync = 0;

  constructor(private readonly ctx: DurableObjectState, private readonly env: CoopEnv) {}

  private async loadMeta(): Promise<StoredRoomMeta> {
    if (this.metaCache) return this.metaCache;
    const saved = await this.ctx.storage.get<StoredRoomMeta>('room_meta');
    this.metaCache = saved || {
      code: '',
      phase: 'lobby',
      difficulty: 'euclid',
      endless: false,
      isPublic: true,
      wave: 0,
      hostId: '',
    };
    return this.metaCache;
  }

  private async saveMeta(meta: StoredRoomMeta): Promise<void> {
    this.metaCache = meta;
    await this.ctx.storage.put('room_meta', meta);
  }

  private async loadLobby(): Promise<LobbyIndex> {
    if (!this.lobbyCache) {
      this.lobbyCache = (await this.ctx.storage.get<LobbyIndex>('lobby_rooms')) || {};
    }
    const now = Date.now();
    let pruned = false;
    for (const [code, entry] of Object.entries(this.lobbyCache)) {
      if (now - entry.updatedAt > LOBBY_TTL_MS || entry.players <= 0) {
        delete this.lobbyCache[code];
        pruned = true;
      }
    }
    if (pruned) await this.ctx.storage.put('lobby_rooms', this.lobbyCache);
    return this.lobbyCache;
  }

  private members(): { ws: WebSocket; member: CoopMember }[] {
    const out: { ws: WebSocket; member: CoopMember }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const m = ws.deserializeAttachment() as CoopMember | null;
      if (m && typeof m.id === 'string') out.push({ ws, member: m });
    }
    return out;
  }

  private async buildState(): Promise<CoopRoomState> {
    const meta = await this.loadMeta();
    const list = this.members().map(({ member }) => ({
      ...member,
      host: member.id === meta.hostId,
    }));
    return {
      code: meta.code,
      phase: meta.phase,
      difficulty: meta.difficulty,
      endless: meta.endless,
      isPublic: meta.isPublic,
      wave: meta.wave,
      hostId: meta.hostId,
      members: list,
    };
  }

  private broadcast(msg: CoopServerMessage, excludeId?: string): void {
    const raw = JSON.stringify(msg);
    for (const { ws, member } of this.members()) {
      if (excludeId && member.id === excludeId) continue;
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(raw);
      } catch {
        // Ignore broken pipes; webSocketClose handles cleanup.
      }
    }
  }

  private async syncLobby(force = false): Promise<void> {
    const meta = await this.loadMeta();
    if (!meta.code) return;
    const now = Date.now();
    if (!force && now - this.lastLobbySync < 8_000) return;
    this.lastLobbySync = now;
    const list = this.members();
    const lobby = this.env.COOP_ROOM.get(this.env.COOP_ROOM.idFromName(COOP_LOBBY_NAME));
    if (!meta.isPublic || list.length === 0 || meta.phase === 'ended') {
      await lobby.fetch('https://coop/lobby/remove', {
        method: 'POST',
        body: JSON.stringify({ code: meta.code }),
      }).catch(() => undefined);
      return;
    }
    const hostMember = list.find(x => x.member.id === meta.hostId)?.member || list[0].member;
    const summary: CoopRoomSummary = {
      code: meta.code,
      host: hostMember.name,
      players: list.length,
      max: COOP_MAX_PLAYERS,
      difficulty: meta.difficulty,
      endless: meta.endless,
      wave: meta.wave,
      phase: meta.phase,
      updatedAt: now,
    };
    await lobby.fetch('https://coop/lobby/upsert', {
      method: 'POST',
      body: JSON.stringify(summary),
    }).catch(() => undefined);
  }

  private async broadcastRoomState(syncToLobby = true): Promise<void> {
    const state = await this.buildState();
    this.broadcast({ t: 'room', state });
    if (syncToLobby) await this.syncLobby(true);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Directory endpoints when invoked on the __lobby__ DO instance
    if (path === '/lobby/rooms' && request.method === 'GET') {
      const lobby = await this.loadLobby();
      const rooms = Object.values(lobby)
        .sort((a, b) => (a.phase === 'lobby' ? 0 : 1) - (b.phase === 'lobby' ? 0 : 1) || b.updatedAt - a.updatedAt)
        .slice(0, 24);
      return Response.json({ ok: true, rooms });
    }
    if (path === '/lobby/upsert' && request.method === 'POST') {
      const body = await request.json() as CoopRoomSummary;
      if (body && COOP_CODE_RE.test(body.code || '')) {
        const lobby = await this.loadLobby();
        lobby[body.code] = { ...body, updatedAt: Date.now() };
        await this.ctx.storage.put('lobby_rooms', lobby);
      }
      return Response.json({ ok: true });
    }
    if (path === '/lobby/remove' && request.method === 'POST') {
      const body = await request.json() as { code?: string };
      if (body?.code) {
        const lobby = await this.loadLobby();
        delete lobby[body.code];
        await this.ctx.storage.put('lobby_rooms', lobby);
      }
      return Response.json({ ok: true });
    }

    // Room creation metadata endpoint
    if (path === '/meta' && request.method === 'POST') {
      const body = await request.json() as Partial<StoredRoomMeta>;
      const code = normalizeRoomCode(String(body.code || ''));
      if (!COOP_CODE_RE.test(code)) return Response.json({ ok: false, error: 'invalid_code' }, { status: 400 });
      const existing = await this.loadMeta();
      const list = this.members();
      if (existing.code && list.length > 0) {
        return Response.json({ ok: false, error: 'room_exists' }, { status: 409 });
      }
      const next: StoredRoomMeta = {
        code,
        phase: 'lobby',
        difficulty: isDiff(body.difficulty) ? body.difficulty : 'euclid',
        endless: Boolean(body.endless),
        isPublic: body.isPublic !== false,
        wave: 0,
        hostId: '',
      };
      await this.saveMeta(next);
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_CLEANUP_MS);
      return Response.json({ ok: true, code });
    }

    // WebSocket upgrade for joining a defense room
    if (path === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const code = normalizeRoomCode(url.searchParams.get('code') || '');
      if (!COOP_CODE_RE.test(code)) {
        return new Response('Invalid room code', { status: 400 });
      }
      const currentMembers = this.members();
      if (currentMembers.length >= COOP_MAX_PLAYERS) {
        return new Response('Room is full', { status: 409 });
      }
      const meta = await this.loadMeta();
      if (!meta.code) {
        meta.code = code;
      }
      const now = Date.now();
      const reqCid = (url.searchParams.get('cid') || '').trim();
      const validCid = /^[a-z0-9-]{4,16}$/i.test(reqCid) && !currentMembers.some(x => x.member.id === reqCid);
      const clientId = validCid ? reqCid : crypto.randomUUID().slice(0, 8);
      const usedColors = new Set(currentMembers.map(x => x.member.colorIdx));
      const rememberedColor = validCid ? meta.recentColors?.[clientId]?.colorIdx : undefined;
      let colorIdx = rememberedColor !== undefined && !usedColors.has(rememberedColor) ? rememberedColor : 0;
      if (colorIdx === 0 && usedColors.has(0)) {
        while (usedColors.has(colorIdx) && colorIdx < COOP_COLORS_COUNT) colorIdx++;
        if (colorIdx >= COOP_COLORS_COUNT) colorIdx = currentMembers.length % COOP_COLORS_COUNT;
      }
      if (meta.recentColors) {
        delete meta.recentColors[clientId];
        for (const [k, rec] of Object.entries(meta.recentColors)) {
          if (now - rec.at > 120_000) delete meta.recentColors[k];
        }
      }

      const isHost = currentMembers.length === 0 || !meta.hostId || !currentMembers.some(x => x.member.id === meta.hostId);
      if (isHost) meta.hostId = clientId;
      await this.saveMeta(meta);

      const member: CoopMember = {
        id: clientId,
        name: sanitizeCallsign(url.searchParams.get('name') || 'Agent'),
        colorIdx,
        ready: isHost,
        host: isHost,
        hp: 100,
        maxHp: 100,
        down: false,
        kills: 0,
      };

      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server, [clientId]);
      server.serializeAttachment(member);

      const state = await this.buildState();
      sendJson(server, { t: 'welcome', selfId: clientId, state });
      this.broadcast({ t: 'room', state }, clientId);
      await this.syncLobby(true);
      await this.ctx.storage.deleteAlarm();
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    let msg: CoopClientMessage;
    try {
      msg = JSON.parse(raw) as CoopClientMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const sender = ws.deserializeAttachment() as CoopMember | null;
    if (!sender) return;

    if (msg.t === 'ping') {
      sendJson(ws, { t: 'pong', ts: Number(msg.ts) || Date.now() });
      const meta = await this.loadMeta();
      if (sender.id === meta.hostId) await this.syncLobby(false);
      return;
    }

    if (msg.t === 'pose') {
      sender.hp = Math.max(0, Math.round(msg.hp));
      sender.maxHp = Math.max(1, Math.round(msg.mhp));
      sender.down = msg.dn > 0;
      sender.kills = Math.max(0, Math.round(msg.kl));
      ws.serializeAttachment(sender);
      this.broadcast({
        t: 'pose',
        from: sender.id,
        x: msg.x,
        y: msg.y,
        an: msg.an,
        wp: msg.wp,
        fl: msg.fl,
        hp: msg.hp,
        mhp: msg.mhp,
        ar: msg.ar,
        mar: msg.mar,
        dn: msg.dn,
        kl: msg.kl,
        it: !!msg.it,
      }, sender.id);
      return;
    }

    if (msg.t === 'ev') {
      const payload: CoopServerMessage = { t: 'ev', from: sender.id, k: msg.k, d: msg.d };
      if (msg.to) {
        const targets = this.ctx.getWebSockets(msg.to);
        for (const targetWs of targets) sendJson(targetWs, payload);
      } else {
        this.broadcast(payload, sender.id);
      }
      return;
    }

    const meta = await this.loadMeta();

    if (msg.t === 'world') {
      if (sender.id !== meta.hostId) return;
      const snap = msg.snap;
      const nextPhase: CoopPhase = snap.ph === 'armory' ? 'armory' : snap.ph === 'finished' ? 'ended' : 'combat';
      const metaChanged = meta.phase !== nextPhase || meta.wave !== snap.w;
      if (metaChanged) {
        meta.phase = nextPhase;
        meta.wave = snap.w;
        await this.saveMeta(meta);
        if (nextPhase === 'armory') {
          for (const { ws: peerWs, member } of this.members()) {
            member.ready = member.id === meta.hostId;
            peerWs.serializeAttachment(member);
          }
          await this.broadcastRoomState(true);
        } else {
          await this.syncLobby(true);
        }
      }
      this.broadcast({ t: 'world', from: sender.id, snap }, sender.id);
      return;
    }

    if (msg.t === 'ready') {
      sender.ready = !!msg.ready;
      ws.serializeAttachment(sender);
      await this.broadcastRoomState(false);
      return;
    }

    if (msg.t === 'cfg') {
      if (sender.id !== meta.hostId) return;
      if (isDiff(msg.difficulty)) meta.difficulty = msg.difficulty;
      if (typeof msg.endless === 'boolean') meta.endless = msg.endless;
      if (typeof msg.isPublic === 'boolean') meta.isPublic = msg.isPublic;
      await this.saveMeta(meta);
      await this.broadcastRoomState(true);
      return;
    }

    if (msg.t === 'start') {
      if (sender.id !== meta.hostId) return;
      meta.phase = 'combat';
      meta.wave = 1;
      for (const { ws: peerWs, member } of this.members()) {
        member.ready = false;
        member.down = false;
        peerWs.serializeAttachment(member);
      }
      await this.saveMeta(meta);
      await this.broadcastRoomState(true);
      this.broadcast({ t: 'notice', key: 'coop_started' });
      return;
    }

    if (msg.t === 'next') {
      if (sender.id !== meta.hostId) return;
      if (typeof msg.endless === 'boolean') meta.endless = msg.endless;
      meta.phase = 'combat';
      for (const { ws: peerWs, member } of this.members()) {
        member.ready = false;
        member.down = false;
        peerWs.serializeAttachment(member);
      }
      await this.saveMeta(meta);
      await this.broadcastRoomState(true);
      return;
    }
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const leaving = ws.deserializeAttachment() as CoopMember | null;
    try { ws.close(1000, 'closed'); } catch { /* already closed */ }
    const remaining = this.members().filter(x => x.ws !== ws);
    const meta = await this.loadMeta();
    if (leaving?.id) {
      meta.recentColors = meta.recentColors || {};
      meta.recentColors[leaving.id] = { colorIdx: leaving.colorIdx, at: Date.now() };
    }
    if (remaining.length === 0) {
      meta.phase = 'lobby';
      meta.wave = 0;
      meta.hostId = '';
      await this.saveMeta(meta);
      await this.syncLobby(true);
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_CLEANUP_MS);
      return;
    }
    if (leaving && leaving.id === meta.hostId) {
      const nextHost = remaining[0];
      meta.hostId = nextHost.member.id;
      nextHost.member.host = true;
      nextHost.ws.serializeAttachment(nextHost.member);
      await this.saveMeta(meta);
      await this.broadcastRoomState(true);
      this.broadcast({ t: 'notice', key: 'coop_host_migrated', vars: { name: nextHost.member.name } });
    } else {
      await this.broadcastRoomState(true);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async alarm(): Promise<void> {
    if (this.members().length > 0) return;
    const meta = await this.loadMeta();
    if (meta.code) {
      const lobby = this.env.COOP_ROOM.get(this.env.COOP_ROOM.idFromName(COOP_LOBBY_NAME));
      await lobby.fetch('https://coop/lobby/remove', {
        method: 'POST',
        body: JSON.stringify({ code: meta.code }),
      }).catch(() => undefined);
    }
    this.metaCache = null;
    await this.ctx.storage.deleteAll();
  }
}

const COOP_COLORS_COUNT = 4;
