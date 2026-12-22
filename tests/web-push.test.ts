// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  base64UrlDecode,
  base64UrlEncode,
  encryptPushPayload,
  sendWebPush,
  signVapidJwt,
} from '../src/worker/web-push';

async function generateEcdsaPair() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKey: base64UrlEncode(pubRaw),
    privateKey: privJwk.d!,
  };
}

async function generateSubscriberKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    p256dh: base64UrlEncode(pubRaw),
    auth: base64UrlEncode(auth),
  };
}

describe('Web Push (VAPID + RFC 8291 aes128gcm)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('round-trips base64url encoding and signs valid ES256 VAPID JWT', async () => {
    const sample = new Uint8Array([0, 1, 254, 255, 62, 63]);
    expect(base64UrlDecode(base64UrlEncode(sample))).toEqual(sample);

    const vapid = await generateEcdsaPair();
    const jwt = await signVapidJwt('https://fcm.googleapis.com', 'mailto:test@example.com', vapid.publicKey, vapid.privateKey, 1_700_000_000);
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as { aud: string; sub: string; exp: number };
    expect(payload.aud).toBe('https://fcm.googleapis.com');
    expect(payload.sub).toBe('mailto:test@example.com');
    expect(payload.exp).toBe(1_700_000_000 + 12 * 3600);
  });

  it('encrypts aes128gcm payloads and reports gone status on 410', async () => {
    const vapid = await generateEcdsaPair();
    const subKeys = await generateSubscriberKeys();
    const encrypted = await encryptPushPayload(JSON.stringify({ title: 'Site-109', body: 'Test' }), subKeys.p256dh, subKeys.auth);
    expect(encrypted[20]).toBe(65); // uncompressed P-256 key length
    expect(encrypted.length).toBeGreaterThan(21 + 65 + 16);

    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 410 }));

    const okRes = await sendWebPush(
      { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...subKeys },
      JSON.stringify({ title: 'Site-109', body: 'Alert' }),
      { ...vapid, subject: 'mailto:test@example.com' },
    );
    expect(okRes).toEqual({ ok: true, status: 201, gone: false });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const goneRes = await sendWebPush(
      { endpoint: 'https://fcm.googleapis.com/fcm/send/expired', ...subKeys },
      JSON.stringify({ title: 'Site-109', body: 'Alert' }),
      { ...vapid, subject: 'mailto:test@example.com' },
    );
    expect(goneRes).toEqual({ ok: false, status: 410, gone: true });
  });
});
