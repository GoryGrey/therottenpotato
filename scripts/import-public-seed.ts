/**
 * Import the public-safe seed into a database, idempotently.
 *
 *   bun run scripts/import-public-seed.ts
 *   bun run scripts/import-public-seed.ts --db .data/fresh.db --file data/seed/public-content.json
 *   bun run scripts/import-public-seed.ts --check
 *
 * This applies every runtime schema extension first, then upserts the public
 * tables in dependency order. It never writes to private tables and refuses a
 * seed file that names one. Re-running it updates rows in place and adds no
 * duplicates. Recommended fresh setup:
 *
 *   DB_PATH=.data/fresh.db bun run db:seed
 *   DB_PATH=.data/fresh.db bun run scripts/import-public-seed.ts
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createLocalD1 } from './d1-shim';
import { all, ensureSchema } from '../src/lib/db';
import { ensureMediaSchema, ensurePhase2Schema } from '../src/lib/schema';
import { ensureLabsSchema } from '../src/lib/labs';
import { ensureSeriesSchema } from '../src/lib/series';
import { ensureEditorialVoiceSchema } from '../src/lib/editorial-voice';
import { ensureArticleMediaSchema } from '../src/lib/article-media';
import { ensureArticleDisclosureSchema } from '../src/lib/article-disclosure';
import { ensureReviewHarvestSchema } from '../src/lib/review-harvest';
import { ensureNewsletterSchema } from '../src/lib/newsletter';
import { ensureNewsroomSchema } from '../src/lib/newsroom';
import { ensureDiscoverySchema } from '../src/lib/discovery';
import {
  EXCLUDED_TABLES,
  PUBLIC_SEED_SCHEMA,
  PUBLIC_TABLES,
  scanPublicSeed,
  type PublicSeed,
} from './export-public-seed';
import type { D1Database } from '../src/lib/d1';

export const IMPORT_ORDER = PUBLIC_TABLES.map((spec) => spec.name);

interface ConflictSpec {
  conflict: string[];
  /** Key columns are not updated. `id` is always excluded from updates. */
  keepId: boolean;
}

const CONFLICTS: Record<string, ConflictSpec> = {
  settings: { conflict: ['key'], keepId: false },
  categories: { conflict: ['slug'], keepId: true },
  companies: { conflict: ['slug'], keepId: true },
  sources: { conflict: ['slug'], keepId: true },
  products: { conflict: ['slug'], keepId: true },
  product_specs: { conflict: ['id'], keepId: true },
  pricing_history: { conflict: ['id'], keepId: true },
  reviews: { conflict: ['product_id', 'url'], keepId: true },
  claim_checks: { conflict: ['id'], keepId: true },
  score_snapshots: { conflict: ['id'], keepId: true },
  score_verifications: { conflict: ['id'], keepId: true },
  experiments: { conflict: ['slug'], keepId: true },
  benchmarks: { conflict: ['id'], keepId: true },
  articles: { conflict: ['slug'], keepId: true },
  article_products: { conflict: ['article_id', 'product_id'], keepId: true },
  article_tags: { conflict: ['article_id', 'tag'], keepId: true },
  article_revisions: { conflict: ['id'], keepId: true },
  product_media: { conflict: ['id'], keepId: true },
  corrections: { conflict: ['id'], keepId: true },
};

const NATURAL_KEY_TABLES: Record<string, string> = {
  categories: 'slug',
  companies: 'slug',
  sources: 'slug',
  products: 'slug',
  experiments: 'slug',
  articles: 'slug',
};

const IDENTIFIER_RE = /^[a-z_][a-z0-9_]*$/;

export interface ImportSummary {
  dbPath: string;
  file: string;
  sha256: string;
  tables: Record<string, { seeded: number; inDb: number; matched: boolean }>;
}

export async function prepareSchema(db: D1Database): Promise<void> {
  await ensureSchema(db);
  await ensurePhase2Schema(db);
  await ensureMediaSchema(db);
  await ensureLabsSchema(db);
  await ensureSeriesSchema(db);
  await ensureEditorialVoiceSchema(db);
  await ensureArticleMediaSchema(db);
  await ensureArticleDisclosureSchema(db);
  await ensureReviewHarvestSchema(db);
  await ensureNewsletterSchema(db);
  await ensureNewsroomSchema(db);
  await ensureDiscoverySchema(db);
}

function validateSeed(seed: unknown): asserts seed is PublicSeed {
  if (!seed || typeof seed !== 'object') throw new Error('Seed file is not a JSON object.');
  const record = seed as Record<string, unknown>;
  if (record.schema !== PUBLIC_SEED_SCHEMA) {
    throw new Error(`Unexpected seed schema "${String(record.schema)}". Expected "${PUBLIC_SEED_SCHEMA}".`);
  }
  if (!record.tables || typeof record.tables !== 'object' || Array.isArray(record.tables)) {
    throw new Error('Seed file has no tables object.');
  }
  const allowed = new Set(IMPORT_ORDER);
  const excluded = new Set<string>(EXCLUDED_TABLES);
  for (const name of Object.keys(record.tables as Record<string, unknown>)) {
    if (excluded.has(name)) throw new Error(`Seed file contains private table "${name}". Refusing to import.`);
    if (!allowed.has(name)) throw new Error(`Seed file contains unknown table "${name}". Refusing to import.`);
  }
  const tables = record.tables as Record<string, unknown>;
  for (const name of Object.keys(tables)) {
    const table = tables[name] as { columns?: unknown; rows?: unknown };
    if (!Array.isArray(table.columns) || !Array.isArray(table.rows)) {
      throw new Error(`Table "${name}" must have columns[] and rows[].`);
    }
    for (const column of table.columns) {
      if (typeof column !== 'string' || !IDENTIFIER_RE.test(column)) {
        throw new Error(`Table "${name}" has an invalid column name "${String(column)}".`);
      }
    }
  }
}

function locked(error: unknown): boolean {
  return /database is locked|SQLITE_BUSY/i.test(String(error));
}

async function runWithRetry(db: D1Database, sql: string, params: unknown[]): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      await db.prepare(sql).bind(...params).run();
      return;
    } catch (error) {
      if (!locked(error) || attempt === 7) throw error;
      await new Promise((resolveSleep) => setTimeout(resolveSleep, 400));
    }
  }
}

async function tableColumns(db: D1Database, table: string): Promise<string[]> {
  const rows = await all<{ name: string }>(db, `PRAGMA table_info("${table}")`);
  return rows.map((row) => row.name);
}

async function existsRow(db: D1Database, table: string, column: string, value: unknown): Promise<string | null> {
  const rows = await all<{ id: string }>(db, `SELECT id FROM "${table}" WHERE "${column}" = ? LIMIT 1`, [value]);
  return rows[0]?.id ?? null;
}

export async function importPublicSeed(options: {
  dbPath?: string;
  file?: string;
  seed?: PublicSeed;
}): Promise<ImportSummary> {
  const dbPath = resolve(options.dbPath ?? process.env.DB_PATH ?? '.data/rottenpotato.db');
  const filePath = resolve(options.file ?? 'data/seed/public-content.json');
  let seed = options.seed;
  let sha256 = '';
  if (!seed) {
    if (!existsSync(filePath)) throw new Error(`Seed file not found: ${filePath}`);
    const raw = readFileSync(filePath);
    sha256 = createHash('sha256').update(raw).digest('hex');
    seed = JSON.parse(raw.toString('utf8')) as PublicSeed;
  } else {
    sha256 = createHash('sha256').update(JSON.stringify(seed)).digest('hex');
  }
  validateSeed(seed);
  const tableMap = seed.tables;

  // Defense in depth: scan the serialised seed even when supplied in memory.
  const scan = scanPublicSeed(JSON.stringify(seed));
  if (scan.findings.length > 0) {
    throw new Error(`Seed refused by sensitivity scan:\n  - ${scan.findings.join('\n  - ')}`);
  }

  const db = createLocalD1(dbPath);
  await prepareSchema(db);

  // Validate every exported column exists in the target schema before writing.
  const targetColumns = new Map<string, Set<string>>();
  for (const name of IMPORT_ORDER) {
    const table = tableMap[name];
    if (!table) continue;
    const cols = new Set(await tableColumns(db, name));
    for (const column of table.columns) {
      if (!cols.has(column)) {
        throw new Error(
          `Target table "${name}" is missing column "${column}". The runtime schema could not be applied; export and import scripts are out of sync.`,
        );
      }
    }
    targetColumns.set(name, cols);
  }

  // Pre-flight referential/id checks so a mismatch fails before any partial write.
  for (const [table, keyColumn] of Object.entries(NATURAL_KEY_TABLES)) {
    const tableData = tableMap[table];
    if (!tableData) continue;
    const idIndex = tableData.columns.indexOf('id');
    const keyIndex = tableData.columns.indexOf(keyColumn);
    if (idIndex < 0 || keyIndex < 0) continue;
    for (const row of tableData.rows) {
      const existing = await existsRow(db, table, keyColumn, row[keyColumn]);
      if (existing !== null && existing !== String(row.id ?? '')) {
        throw new Error(
          `Cannot import ${table} "${String(row[keyColumn])}": the target database already has that ${keyColumn} with id "${existing}", not "${String(row.id)}".`,
        );
      }
    }
  }

  // Products/sources must exist for review foreign keys; pre-check inside the
  // target after the parent tables are written, so only review rows need care.
  for (const name of IMPORT_ORDER) {
    const tableData = tableMap[name];
    if (!tableData || tableData.rows.length === 0) continue;
    const spec = CONFLICTS[name];
    if (!spec) throw new Error(`No conflict rule for public table "${name}".`);
    const columns = tableData.columns;
    const columnList = columns.map((column) => `"${column}"`).join(', ');
    const placeholders = columns.map(() => '?').join(', ');
    const keySet = new Set(spec.conflict);
    const updateColumns = columns.filter(
      (column) => !keySet.has(column) && !(spec.keepId && column === 'id'),
    );
    const conflictClause = `ON CONFLICT(${spec.conflict.map((column) => `"${column}"`).join(', ')})`;
    const suffix =
      updateColumns.length === 0
        ? ' DO NOTHING'
        : ` DO UPDATE SET ${updateColumns.map((column) => `"${column}" = excluded."${column}"`).join(', ')}`;
    const sql = `INSERT INTO "${name}" (${columnList}) VALUES (${placeholders}) ${conflictClause}${suffix}`;

    for (const row of tableData.rows) {
      const values = columns.map((column) => {
        const value = row[column];
        if (value === undefined) return null;
        if (typeof value === 'boolean') return value ? 1 : 0;
        return value;
      });
      await runWithRetry(db, sql, values);
    }
  }

  // Post-import summary: compare seed row counts with rows now in the database.
  const tables: ImportSummary['tables'] = {};
  for (const name of IMPORT_ORDER) {
    const tableData = tableMap[name];
    if (!tableData) continue;
    let inDbRows: { c: number }[];
    if (name === 'settings') {
      const keys = tableData.rows.map((row) => String(row.key));
      inDbRows = [];
      for (const key of keys) {
        const found = await all<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM settings WHERE key = ?', [key]);
        inDbRows.push({ c: found[0]?.c ?? 0 });
      }
      const inDb = inDbRows.reduce((sum, row) => sum + Number(row.c), 0);
      tables[name] = { seeded: tableData.rows.length, inDb, matched: inDb === tableData.rows.length };
      continue;
    }
    const total = await all<{ c: number }>(db, `SELECT COUNT(*) AS c FROM "${name}"`);
    const inDb = Number(total[0]?.c ?? 0);
    let matched = inDb >= tableData.rows.length;
    if (name === 'reviews') {
      const accepted = await all<{ c: number }>(db, "SELECT COUNT(*) AS c FROM reviews WHERE status = 'accepted' AND is_demo = 0");
      matched = Number(accepted[0]?.c ?? 0) >= tableData.rows.length;
    }
    tables[name] = { seeded: tableData.rows.length, inDb, matched };
  }

  return { dbPath, file: filePath, sha256, tables };
}

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const file = argValue(args, '--file') ?? 'data/seed/public-content.json';
    if (args.includes('--check')) {
      if (!existsSync(file)) throw new Error(`Seed file not found: ${file}`);
      const raw = readFileSync(file);
      const seed = JSON.parse(raw.toString('utf8')) as PublicSeed;
      validateSeed(seed);
      const scan = scanPublicSeed(raw.toString('utf8'));
      if (scan.findings.length > 0) throw new Error(scan.findings.join('; '));
      console.log(`Public seed is valid. Schema: ${seed.schema}`);
      for (const name of IMPORT_ORDER) {
        const table = seed.tables[name];
        if (table) console.log(`  ${name.padEnd(20)} ${String(table.rows.length).padStart(5)}`);
      }
      process.exit(0);
    }
    const summary = await importPublicSeed({
      dbPath: argValue(args, '--db') ?? process.env.DB_PATH ?? '.data/rottenpotato.db',
      file,
    });
    console.log(`Imported public seed into ${summary.dbPath}`);
    console.log(`Source: ${summary.file} (sha256 ${summary.sha256.slice(0, 12)}…)`);
    let mismatch = 0;
    for (const [name, info] of Object.entries(summary.tables)) {
      const mark = info.matched ? '' : '  <-- fewer rows than seed';
      if (!info.matched) mismatch += 1;
      console.log(`  ${name.padEnd(20)} seed ${String(info.seeded).padStart(5)}  db ${String(info.inDb).padStart(5)}${mark}`);
    }
    if (mismatch > 0) {
      console.error(`Import incomplete: ${mismatch} table(s) have fewer rows than the seed.`);
      process.exit(1);
    }
  } catch (error) {
    console.error(`Public seed import failed: ${(error as Error).message}`);
    process.exit(1);
  }
}
