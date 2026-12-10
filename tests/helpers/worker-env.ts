import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

type BindingValue = string | number | bigint | Uint8Array | null;

function convertParams(args: unknown[]): BindingValue[] {
  return args.map(v => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint' || v instanceof Uint8Array) return v;
    return String(v);
  });
}

class MockD1PreparedStatement {
  private bindings: BindingValue[] = [];

  constructor(private readonly db: DatabaseSync, private readonly sql: string) {}

  bind(...values: unknown[]): MockD1PreparedStatement {
    this.bindings = convertParams(values);
    return this;
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.bindings) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) return (row[colName] ?? null) as T | null;
    return row as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta: Record<string, unknown> }> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.bindings) as T[];
    return { results: rows, success: true, meta: {} };
  }

  async run(): Promise<{ results: unknown[]; success: boolean; meta: { changes: number; last_row_id: number } }> {
    const stmt = this.db.prepare(this.sql);
    if (/^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)/i.test(this.sql) && !/\bRETURNING\b/i.test(this.sql)) {
      const info = stmt.run(...this.bindings);
      return {
        results: [],
        success: true,
        meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
      };
    }
    const rows = stmt.all(...this.bindings);
    return {
      results: rows,
      success: true,
      meta: { changes: rows.length, last_row_id: 0 },
    };
  }
}

export class SqliteD1Database {
  readonly raw: DatabaseSync;

  constructor() {
    this.raw = new DatabaseSync(':memory:');
    this.raw.exec('PRAGMA foreign_keys = ON;');
    const migrationsDir = resolve(process.cwd(), 'migrations');
    const files = readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = readFileSync(resolve(migrationsDir, file), 'utf8');
      this.raw.exec(sql);
    }
  }

  prepare(query: string): MockD1PreparedStatement {
    return new MockD1PreparedStatement(this.raw, query);
  }

  async batch(statements: MockD1PreparedStatement[]): Promise<Array<{ results: unknown[]; success: boolean; meta: Record<string, unknown> }>> {
    this.raw.exec('BEGIN');
    try {
      const out = [];
      for (const stmt of statements) {
        out.push(await stmt.run());
      }
      this.raw.exec('COMMIT');
      return out;
    } catch (err) {
      try { this.raw.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }
}

export class MockDurableWebSocket {
  readyState = 1; // WebSocket.OPEN
  sent: string[] = [];
  closeCalls: { code?: number; reason?: string }[] = [];
  private attachment: unknown = null;
  peer: MockDurableWebSocket | null = null;

  send(data: string | ArrayBuffer | ArrayBufferView): void {
    if (this.readyState !== 1) throw new Error('Socket not open');
    this.sent.push(typeof data === 'string' ? data : String(data));
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.closeCalls.push({ code, reason });
  }

  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }

  deserializeAttachment(): unknown {
    return this.attachment ? structuredClone(this.attachment) : null;
  }
}

export class MockDurableObjectStorage {
  private map = new Map<string, unknown>();

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const val = this.map.get(key);
    return val === undefined ? undefined : structuredClone(val) as T;
  }

  async put(key: string, value: unknown): Promise<void> {
    this.map.set(key, structuredClone(value));
  }

  async delete(key: string): Promise<boolean> {
    return this.map.delete(key);
  }

  async deleteAll(): Promise<void> {
    this.map.clear();
  }

  async setAlarm(_scheduledTime: number): Promise<void> {}

  async deleteAlarm(): Promise<void> {}
}

export class MockDurableObjectState {
  storage = new MockDurableObjectStorage();
  private sockets = new Set<MockDurableWebSocket>();

  acceptWebSocket(ws: MockDurableWebSocket): void {
    this.sockets.add(ws);
  }

  removeWebSocket(ws: MockDurableWebSocket): void {
    this.sockets.delete(ws);
  }

  getWebSockets(): MockDurableWebSocket[] {
    return Array.from(this.sockets).filter(ws => ws.readyState === 1);
  }
}
