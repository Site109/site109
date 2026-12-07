import {
  normalizeRoomCode,
  sanitizeCallsign,
} from './coop-protocol';
import type {
  CoopClientMessage,
  CoopDifficulty,
  CoopEventKind,
  CoopRoomState,
  CoopRoomSummary,
  CoopServerMessage,
  CoopWorldSnapshot,
} from './coop-protocol';

export interface CoopHandlers {
  onRoom?: (state: CoopRoomState | null, connected: boolean) => void;
  onUiRoom?: (state: CoopRoomState | null, connected: boolean) => void;
  onNotice?: (key: string, vars?: Record<string, string | number>) => void;
  onError?: (code: string) => void;
  onReconnect?: (attempt: number, max: number) => void;
  onPose?: (msg: Extract<CoopServerMessage, { t: 'pose' }>) => void;
  onEvent?: (from: string, kind: CoopEventKind, data: Record<string, unknown>) => void;
  onWorld?: (snap: CoopWorldSnapshot) => void;
}

const MAX_RECONNECT_ATTEMPTS = 3;

export class CoopClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | undefined;
  private retryTimer: number | undefined;
  private intentionalClose = false;
  private lastCode = '';
  private lastName = '';
  private lastSelfId = '';
  private retryCount = 0;
  selfId = '';
  room: CoopRoomState | null = null;
  rtt = 0;
  connecting = false;
  reconnecting = false;
  handlers: CoopHandlers = {};

  get connected(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN && !!this.room;
  }

  get isHost(): boolean {
    return !!this.room && !!this.selfId && this.room.hostId === this.selfId;
  }

  async listRooms(): Promise<CoopRoomSummary[]> {
    try {
      const res = await fetch('/api/coop/rooms', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = await res.json() as { ok?: boolean; rooms?: CoopRoomSummary[] };
      return Array.isArray(data.rooms) ? data.rooms : [];
    } catch {
      return [];
    }
  }

  async createRoom(opts: { difficulty: CoopDifficulty; endless: boolean; isPublic: boolean }): Promise<string | null> {
    try {
      const res = await fetch('/api/coop/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      });
      if (!res.ok) return null;
      const data = await res.json() as { ok?: boolean; code?: string };
      return data.ok && data.code ? data.code : null;
    } catch {
      return null;
    }
  }

  connect(rawCode: string, rawName: string, resumeCid = ''): Promise<boolean> {
    const code = normalizeRoomCode(rawCode);
    const name = sanitizeCallsign(rawName);
    if (!code) return Promise.resolve(false);
    this.closeSocketOnly();
    this.intentionalClose = false;
    this.lastCode = code;
    this.lastName = name;
    if (!resumeCid) {
      this.retryCount = 0;
      this.reconnecting = false;
    }
    this.connecting = true;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const cidPart = resumeCid ? `&cid=${encodeURIComponent(resumeCid)}` : '';
    const wsUrl = `${proto}//${location.host}/api/coop/ws?code=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}${cidPart}`;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        this.connecting = false;
        resolve(ok);
      };
      let sock: WebSocket;
      try {
        sock = new WebSocket(wsUrl);
      } catch {
        finish(false);
        return;
      }
      this.ws = sock;
      sock.addEventListener('open', () => {
        this.startPing();
      });
      sock.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: CoopServerMessage;
        try {
          msg = JSON.parse(ev.data) as CoopServerMessage;
        } catch {
          return;
        }
        if (msg.t === 'welcome') {
          this.selfId = msg.selfId;
          this.lastSelfId = msg.selfId;
          this.room = msg.state;
          this.retryCount = 0;
          this.reconnecting = false;
          this.handlers.onRoom?.(this.room, true);
          this.handlers.onUiRoom?.(this.room, true);
          finish(true);
          return;
        }
        if (msg.t === 'pong') {
          this.rtt = Math.max(1, Math.round(performance.now() - msg.ts));
          return;
        }
        if (msg.t === 'room') {
          const prevHost = this.room?.hostId;
          this.room = msg.state;
          if (prevHost && prevHost !== msg.state.hostId && msg.state.hostId === this.selfId) {
            this.handlers.onNotice?.('coop_became_host');
          }
          this.handlers.onRoom?.(this.room, true);
          this.handlers.onUiRoom?.(this.room, true);
          return;
        }
        if (msg.t === 'notice') {
          this.handlers.onNotice?.(msg.key, msg.vars);
          return;
        }
        if (msg.t === 'pose') {
          this.handlers.onPose?.(msg);
          return;
        }
        if (msg.t === 'ev') {
          this.handlers.onEvent?.(msg.from, msg.k, msg.d);
          return;
        }
        if (msg.t === 'world') {
          this.handlers.onWorld?.(msg.snap);
          return;
        }
        if (msg.t === 'error') {
          this.handlers.onError?.(msg.code);
        }
      });
      sock.addEventListener('close', () => {
        if (this.ws !== sock) return;
        this.stopPing();
        this.ws = null;
        this.rtt = 0;
        const wasSettled = settled;
        finish(false);
        if (!this.intentionalClose && wasSettled && this.lastCode && this.retryCount < MAX_RECONNECT_ATTEMPTS) {
          this.retryCount++;
          this.reconnecting = true;
          const attempt = this.retryCount;
          this.handlers.onReconnect?.(attempt, MAX_RECONNECT_ATTEMPTS);
          this.handlers.onUiRoom?.(this.room, false);
          this.clearRetry();
          this.retryTimer = window.setTimeout(() => {
            this.retryTimer = undefined;
            if (!this.intentionalClose && this.lastCode) {
              void this.connect(this.lastCode, this.lastName, this.lastSelfId);
            }
          }, attempt === 1 ? 1200 : attempt === 2 ? 2400 : 3800);
          return;
        }
        this.reconnecting = false;
        this.room = null;
        this.selfId = '';
        this.handlers.onRoom?.(null, false);
        this.handlers.onUiRoom?.(null, false);
      });
      sock.addEventListener('error', () => {
        if (!settled) this.handlers.onError?.('coop_conn_failed');
      });
    });
  }

  private clearRetry(): void {
    if (this.retryTimer !== undefined) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  private closeSocketOnly(): void {
    this.stopPing();
    this.clearRetry();
    const sock = this.ws;
    this.ws = null;
    if (sock) {
      try { sock.close(1000, 'reconnect'); } catch { /* ignore */ }
    }
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.reconnecting = false;
    this.retryCount = 0;
    this.lastCode = '';
    this.lastName = '';
    this.lastSelfId = '';
    this.stopPing();
    this.clearRetry();
    const sock = this.ws;
    this.ws = null;
    this.room = null;
    this.selfId = '';
    this.rtt = 0;
    this.connecting = false;
    if (sock) {
      try { sock.close(1000, 'leave'); } catch { /* ignore */ }
    }
    this.handlers.onRoom?.(null, false);
    this.handlers.onUiRoom?.(null, false);
  }

  private startPing(): void {
    this.stopPing();
    this.send({ t: 'ping', ts: performance.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ t: 'ping', ts: performance.now() });
    }, 4000);
  }

  private stopPing(): void {
    if (this.pingTimer !== undefined) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = undefined;
    }
  }

  send(msg: CoopClientMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // Ignore send races on closing socket.
    }
  }

  setReady(ready: boolean): void {
    this.send({ t: 'ready', ready });
  }

  updateConfig(cfg: { difficulty?: CoopDifficulty; endless?: boolean; isPublic?: boolean }): void {
    this.send({ t: 'cfg', ...cfg });
  }

  startMatch(): void {
    this.send({ t: 'start' });
  }

  nextWave(endless?: boolean): void {
    this.send({ t: 'next', endless });
  }

  sendEvent(kind: CoopEventKind, data: Record<string, unknown>, to?: string): void {
    this.send({ t: 'ev', k: kind, d: data, to });
  }
}
