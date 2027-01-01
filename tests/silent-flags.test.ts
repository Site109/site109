import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSilentFlagPayload, isSilentFlagEnabled, loadSilentFlags } from '../src/silent-flags';

describe('silent runtime flags', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads flags, ignores bad payloads, and keeps the last good state', async () => {
    expect(isSilentFlagEnabled('beta')).toBe(false);
    expect(getSilentFlagPayload('beta')).toBeNull();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        flags: {
          beta: { enabled: true, payload: { n: 1 } },
          off: { enabled: false, payload: 'no' },
          empty: { enabled: true },
        },
      }), { status: 200 }),
    );
    await loadSilentFlags();
    expect(isSilentFlagEnabled('beta')).toBe(true);
    expect(getSilentFlagPayload<{ n: number }>('beta')).toEqual({ n: 1 });
    expect(isSilentFlagEnabled('off')).toBe(false);
    expect(getSilentFlagPayload('off')).toBeNull();
    expect(getSilentFlagPayload('empty')).toBeNull();
    expect(isSilentFlagEnabled('missing')).toBe(false);

    vi.mocked(fetch).mockResolvedValueOnce(new Response('nope', { status: 500 }));
    await loadSilentFlags();
    expect(isSilentFlagEnabled('beta')).toBe(true);

    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ flags: null }), { status: 200 }));
    await loadSilentFlags();
    expect(isSilentFlagEnabled('beta')).toBe(true);

    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    await loadSilentFlags();
    expect(isSilentFlagEnabled('beta')).toBe(true);

    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    await loadSilentFlags();
    expect(isSilentFlagEnabled('beta')).toBe(true);
  });
});
