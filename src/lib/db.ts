import type { D1Database } from './d1';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema';

/** Query helpers. Every statement uses bound parameters; never string interpolation. */

export interface Queryable {
  prepare(query: string): ReturnType<D1Database['prepare']>;
}

export async function all<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T[]> {
  const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
  const result = await stmt.all<T>();
  return result.results ?? [];
}

export async function one<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T | null> {
  const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
  return (await stmt.first<T>()) ?? null;
}

export async function exec(db: D1Database, sql: string, params: unknown[] = []): Promise<void> {
  const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
  await stmt.run();
}

export async function scalar(db: D1Database, sql: string, params: unknown[] = [], key = 'c'): Promise<number> {
  const row = await one<Record<string, number>>(db, sql, params);
  return Number(row?.[key] ?? 0);
}

const ready = new WeakMap<object, Promise<void>>();

/** Create tables on first use. D1 has no migration daemon, so this is idempotent. */
export function ensureSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // D1's exec() is not reliable for this multi-statement script (it rejects
    // PRAGMA and reports "incomplete input" on a leading comment), so each
    // statement is prepared and run separately. The schema has no semicolons
    // inside string literals.
    const statements = SCHEMA_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) {
      await db.prepare(statement).run();
    }
    await db
      .prepare('INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)')
      .bind('version', String(SCHEMA_VERSION))
      .run();
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export async function audit(
  db: D1Database,
  actor: { id?: string | null; label: string },
  action: string,
  entity: string,
  entityId: string | null,
  detail?: string | null,
): Promise<void> {
  await exec(
    db,
    `INSERT INTO audit_log (id, actor_id, actor_label, action, entity, entity_id, detail, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    [crypto.randomUUID(), actor.id ?? null, actor.label, action, entity, entityId, detail ?? null, nowIso()],
  );
}
