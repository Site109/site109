import type { AccountError } from '../account-contract';
import {
  COOP_CODE_RE,
  COOP_LOBBY_NAME,
  normalizeRoomCode,
} from '../coop-protocol';

export interface CoopEnv {
  COOP_ROOM: DurableObjectNamespace;
}

export interface CoopDeps {
  sameOrigin: (request: Request) => boolean;
  readBody: (request: Request, maxBytes?: number) => Promise<Record<string, unknown> | null>;
  failure: (error: AccountError, status: number, headers?: HeadersInit) => Response;
}

const COOP_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let out = '';
  for (let i = 0; i < 6; i++) out += COOP_ALPHABET[bytes[i] % COOP_ALPHABET.length];
  return out;
}

export async function coopRoomsList(env: CoopEnv): Promise<Response> {
  const lobby = env.COOP_ROOM.get(env.COOP_ROOM.idFromName(COOP_LOBBY_NAME));
  const res = await lobby.fetch('https://coop/lobby/rooms');
  return new Response(res.body, {
    status: res.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function coopRoomCreate(request: Request, env: CoopEnv, deps: CoopDeps): Promise<Response> {
  if (!deps.sameOrigin(request)) return deps.failure('invalid_request', 403);
  const body = (await deps.readBody(request, 1024)) || {};
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = randomRoomCode();
    const room = env.COOP_ROOM.get(env.COOP_ROOM.idFromName('room:' + code));
    const initRes = await room.fetch('https://coop/meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        difficulty: body.difficulty,
        endless: Boolean(body.endless),
        isPublic: body.isPublic !== false,
      }),
    });
    if (initRes.status === 409) continue;
    return new Response(initRes.body, {
      status: initRes.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  return deps.failure('unavailable', 503);
}

export async function coopRoomConnect(request: Request, env: CoopEnv, url: URL, deps: Pick<CoopDeps, 'failure'>): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return deps.failure('invalid_request', 403);
  const code = normalizeRoomCode(url.searchParams.get('code') || '');
  if (!COOP_CODE_RE.test(code)) return deps.failure('invalid_request', 400);
  const room = env.COOP_ROOM.get(env.COOP_ROOM.idFromName('room:' + code));
  const targetUrl = new URL('https://coop/ws');
  targetUrl.search = url.search;
  return room.fetch(new Request(targetUrl.toString(), request));
}
