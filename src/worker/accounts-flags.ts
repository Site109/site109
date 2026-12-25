interface SilentFlagRow {
  key: string;
  enabled: number;
  payload_json: string | null;
}

export interface SilentFlagEntry {
  enabled: boolean;
  payload: unknown;
}

export interface SilentFlagsResponse {
  flags: Record<string, SilentFlagEntry>;
}

export async function getSilentFlags(db: D1Database): Promise<Response> {
  const rows = await db.prepare(
    'SELECT key, enabled, payload_json FROM silent_flags WHERE enabled = 1',
  ).all<SilentFlagRow>();
  const flags: Record<string, SilentFlagEntry> = {};
  for (const row of rows.results || []) {
    let payload: unknown = null;
    if (row.payload_json) {
      try { payload = JSON.parse(row.payload_json); } catch { payload = null; }
    }
    flags[String(row.key)] = { enabled: true, payload };
  }
  const body: SilentFlagsResponse = { flags };
  return Response.json(body, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
