import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import type { D1Database, D1PreparedStatement, D1Result } from './d1';
import { ensureSchema, exec, one, tableColumns } from './db';
import { SCHEMA_VERSION } from './schema';
import { ensureArticleDisclosureSchema } from './article-disclosure';
import { ensureArticleMediaSchema } from './article-media';
import { ensureSeriesSchema } from './series';
import { ensureNewsletterSchema } from './newsletter';
import { ensureLabsSchema } from './labs';
import { applyBundledSeedIfNeeded } from './content-sync';
import { EXCLUDED_TABLES, PUBLIC_SEED_SCHEMA, type PublicSeed } from './public-seed';

const paths: string[] = [];
let seq = 0;

function freshPath(): string {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-bootstrap-${Date.now()}-${seq++}.db`;
  paths.push(path);
  return path;
}

/** Wraps a D1 handle and records every statement sent through it. */
function countingD1(db: D1Database): { db: D1Database; statements: string[] } {
  const statements: string[] = [];
  const wrapped: D1Database = {
    prepare(query: string): D1PreparedStatement {
      statements.push(query);
      return db.prepare(query);
    },
    batch<T = Record<string, unknown>>(stmts: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      statements.push(`BATCH(${stmts.length})`);
      return db.batch<T>(stmts);
    },
    exec(query: string) {
      statements.push(query);
      return db.exec(query);
    },
  };
  return { db: wrapped, statements };
}

afterAll(() => {
  for (const path of paths) {
    for (const suffix of ['', '-shm', '-wal']) {
      try {
        rmSync(path + suffix, { force: true });
      } catch {
        /* best effort */
      }
    }
  }
});

describe('cheap schema bootstrap', () => {
  test('ensureSchema creates a fresh database, then costs one marker query per cold start', async () => {
    const path = freshPath();
    const first = countingD1(createLocalD1(path));
    await ensureSchema(first.db);
    expect(first.statements.some((sql) => sql.startsWith('CREATE TABLE'))).toBe(true);
    expect(first.statements.some((sql) => sql.includes('INSERT OR REPLACE INTO schema_meta'))).toBe(true);

    const marker = await one<{ value: string }>(createLocalD1(path), "SELECT value FROM schema_meta WHERE key = 'version'");
    expect(marker?.value).toBe(String(SCHEMA_VERSION));

    // A new handle simulates a fresh Worker isolate: only the marker is read.
    const cold = countingD1(createLocalD1(path));
    await ensureSchema(cold.db);
    expect(cold.statements).toHaveLength(1);
    expect(cold.statements[0]).toContain('FROM schema_meta');
    expect(cold.statements[0]).not.toContain('CREATE');
  });

  test('ensureSchema re-runs idempotent DDL when the marker is missing or older, then restores it', async () => {
    const path = freshPath();
    await ensureSchema(createLocalD1(path));
    const db = createLocalD1(path);

    await exec(db, "UPDATE schema_meta SET value = '1' WHERE key = 'version'");
    const upgrade = countingD1(db);
    await ensureSchema(upgrade.db);
    expect(upgrade.statements.filter((sql) => sql.startsWith('CREATE TABLE')).length).toBeGreaterThan(10);
    const restored = await one<{ value: string }>(db, "SELECT value FROM schema_meta WHERE key = 'version'");
    expect(restored?.value).toBe(String(SCHEMA_VERSION));

    await exec(db, "DELETE FROM schema_meta WHERE key = 'version'");
    const missing = countingD1(db);
    await ensureSchema(missing.db);
    expect(missing.statements.length).toBeGreaterThan(10);
    const again = await one<{ value: string }>(db, "SELECT value FROM schema_meta WHERE key = 'version'");
    expect(again?.value).toBe(String(SCHEMA_VERSION));
  });

  test('additive column schemas check the table once and stay safe on initialised databases', async () => {
    const path = freshPath();
    await ensureSchema(createLocalD1(path));

    const add = countingD1(createLocalD1(path));
    await ensureArticleDisclosureSchema(add.db);
    expect(add.statements.filter((sql) => sql.includes('ALTER TABLE articles')).length).toBe(3);
    expect(add.statements.some((sql) => sql.includes('PRAGMA table_info'))).toBe(true);

    const columns = await tableColumns(createLocalD1(path), 'articles');
    expect(columns.has('ai_disclosure')).toBe(true);
    expect(columns.has('research_credit_name')).toBe(true);
    expect(columns.has('research_credit_url')).toBe(true);

    const cold = countingD1(createLocalD1(path));
    await ensureArticleDisclosureSchema(cold.db);
    expect(cold.statements).toHaveLength(1);
    expect(cold.statements[0]).toContain('PRAGMA table_info');

    for (const ensure of [ensureArticleMediaSchema, ensureSeriesSchema, ensureLabsSchema, ensureNewsletterSchema]) {
      const db = createLocalD1(path);
      await ensure(db);
      const cheap = countingD1(createLocalD1(path));
      await ensure(cheap.db);
      expect(cheap.statements).toHaveLength(1);
      expect(cheap.statements[0]).not.toContain('ALTER TABLE');
      expect(cheap.statements[0]).not.toContain('CREATE TABLE');
    }
  });

  test('applyBundledSeedIfNeeded is one cheap query when the snapshot is already applied', async () => {
    const path = freshPath();
    await ensureSchema(createLocalD1(path));
    const seed: PublicSeed = {
      schema: PUBLIC_SEED_SCHEMA,
      description: 'bootstrap test seed',
      excludedTables: [...EXCLUDED_TABLES],
      tables: {},
    };

    const first = countingD1(createLocalD1(path));
    const applied = await applyBundledSeedIfNeeded(first.db, seed);
    expect(applied).not.toBeNull();
    expect(first.statements.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS content_sync_runs'))).toBe(true);

    const cold = countingD1(createLocalD1(path));
    const second = await applyBundledSeedIfNeeded(cold.db, seed);
    expect(second).toBeNull();
    expect(cold.statements).toHaveLength(1);
    expect(cold.statements[0]).toContain('content_sync_runs');
    expect(cold.statements.some((sql) => /CREATE|INSERT|UPDATE|DELETE/i.test(sql))).toBe(false);
  });
});
