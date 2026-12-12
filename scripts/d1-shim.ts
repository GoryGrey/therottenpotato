import { Database } from 'bun:sqlite';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/lib/d1';

/**
 * Local development adapter that gives the application a D1-compatible
 * interface backed by bun:sqlite. The Worker build never imports this file.
 */

type Param = string | number | bigint | null | boolean | Uint8Array;

function normalise(values: unknown[]): Param[] {
  return values.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === null) return null;
    if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'string') return value;
    if (value instanceof Uint8Array) return value;
    return String(value);
  });
}

class LocalStatement implements D1PreparedStatement {
  constructor(
    private readonly database: Database,
    private readonly sql: string,
    private readonly params: Param[] = [],
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    return new LocalStatement(this.database, this.sql, normalise(values));
  }

  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const row = this.database.prepare(this.sql).get(...this.params) as Record<string, unknown> | null;
    if (!row) return null;
    if (column) return (row[column] as T) ?? null;
    return row as T;
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const rows = this.database.prepare(this.sql).all(...this.params) as T[];
    return { results: rows, success: true, meta: {} };
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const info = this.database.prepare(this.sql).run(...this.params);
    return {
      results: [],
      success: true,
      meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) },
    };
  }
}

export function createLocalD1(path: string): D1Database {
  const database = new Database(path, { create: true });
  database.exec('PRAGMA journal_mode = WAL;');
  database.exec('PRAGMA foreign_keys = ON;');
  return {
    prepare(query: string) {
      return new LocalStatement(database, query);
    },
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const out: D1Result<T>[] = [];
      database.exec('BEGIN');
      try {
        for (const statement of statements) out.push(await statement.all());
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
      return out;
    },
    async exec(query: string) {
      database.exec(query);
      return { count: 0 };
    },
  };
}

export type { Database };
