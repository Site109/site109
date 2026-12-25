interface SilentFlagEntry {
  enabled: boolean;
  payload: unknown;
}

let activeFlags: Record<string, SilentFlagEntry> = {};

export async function loadSilentFlags(): Promise<Record<string, SilentFlagEntry>> {
  try {
    const res = await fetch('./api/flags', { cache: 'no-store' });
    if (!res.ok) return activeFlags;
    const data = await res.json() as { flags?: Record<string, SilentFlagEntry> };
    if (data && typeof data.flags === 'object' && data.flags !== null) {
      activeFlags = data.flags;
    }
  } catch {
    // Keep existing flags on offline/network errors
  }
  return activeFlags;
}

export function isSilentFlagEnabled(key: string): boolean {
  return Boolean(activeFlags[key]?.enabled);
}

export function getSilentFlagPayload<T = unknown>(key: string): T | null {
  const entry = activeFlags[key];
  return entry?.enabled ? (entry.payload as T ?? null) : null;
}
