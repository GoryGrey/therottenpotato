/**
 * Hosted public-content synchronisation (v0.8.0).
 *
 * Freebuff Sites has no SQL console: the schema lives in code and content moves
 * through an authenticated Worker endpoint (or the bundled public snapshot on a
 * first request). This module is the single implementation for both paths.
 *
 * Guarantees:
 *  - only the public-table allowlist is written; private tables (users,
 *    sessions, newsletter subscribers, community, outreach, audit log) are
 *    never touched;
 *  - the public seed is checked for forbidden/private tables, demo or
 *    unpublished rows, unexpected emails and secret shapes before any write;
 *  - rows are compared with the target and only changed rows are written, so
 *    repeated syncs are idempotent and spend few D1 row writes;
 *  - the sync never deletes remote rows; stale remote rows are reported as
 *    `remoteExtra` and left in place (accidental local deletion cannot remove
 *    live content);
 *  - each run stores per-row before-images and publication history, so the
 *    last (or a named) successful run can be rolled back safely;
 *  - scores and media files are verified before content is applied.
 */

import type { D1Database, D1PreparedStatement } from './d1';
import { all, ensureSchema, exec, nowIso, one } from './db';
import { ensureMediaSchema, ensureOutreachSchema, ensurePhase2Schema } from './schema';
import { ensureLabsSchema } from './labs';
import { ensureSeriesSchema } from './series';
import { ensureEditorialVoiceSchema } from './editorial-voice';
import { ensureArticleMediaSchema } from './article-media';
import { ensureArticleDisclosureSchema } from './article-disclosure';
import { ensureReviewHarvestSchema } from './review-harvest';
import { ensureNewsletterSchema } from './newsletter';
import { ensureNewsroomSchema } from './newsroom';
import { ensureDiscoverySchema } from './discovery';
import {
  EXCLUDED_TABLES,
  PUBLIC_SETTINGS_KEYS,
  PUBLIC_SEED_SCHEMA,
  PUBLIC_TABLES,
  scanPublicSeed,
  type PublicSeed,
  type PublicSeedTable,
} from './public-seed';

export const CONTENT_SYNC_VERSION = 'content-sync-1.0.0';

export class ContentSyncError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details: unknown = null,
  ) {
    super(message);
    this.name = 'ContentSyncError';
  }
}

interface ConflictSpec {
  conflict: string[];
  keepId: boolean;
}

export const CONFLICTS: Record<string, ConflictSpec> = {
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

const ALLOWED_PUBLIC_TABLES = PUBLIC_TABLES.map((table) => table.name);
const ALLOWED_TABLE_SET = new Set(ALLOWED_PUBLIC_TABLES);
const PRIVATE_TABLE_SET = new Set<string>(EXCLUDED_TABLES as readonly string[]);
const IDENTIFIER_RE = /^[a-z_][a-z0-9_]*$/;

export interface MediaManifestEntry {
  storageKey: string;
  sha256: string;
  bytes?: number | null;
}

export interface AssetBindingLike {
  fetch(request: Request): Promise<Response>;
}

export interface ContentSyncRuntime {
  ASSETS?: AssetBindingLike;
  /** Origin used when fetching published assets from the ASSETS binding. */
  origin?: string;
  SITE_ORIGIN?: string;
}

export interface ScoreVerification {
  checkedProducts: number;
  checkedReviews: number;
  checkedSnapshots: number;
  issues: string[];
}

export interface MediaVerification {
  checked: number;
  verified: number;
  skipped: number;
  missing: string[];
  mismatched: string[];
  assetsBinding: boolean;
}

export interface TableSyncCounts {
  seeded: number;
  inserted: number;
  updated: number;
  unchanged: number;
  remoteExtra: number;
}

export interface SyncApplyResult {
  version: string;
  runId: string;
  mode: 'apply' | 'bundled';
  status: 'succeeded';
  seedSha256: string;
  payloadBytes: number;
  totals: { inserted: number; updated: number; unchanged: number; remoteExtra: number };
  tables: Record<string, TableSyncCounts>;
  scores: ScoreVerification;
  media: MediaVerification;
  publications: { published: number; updated: number; unchanged: number };
  protection: { privateTablesUntouched: true; rowsDeleted: 0 };
  startedAt: string;
  finishedAt: string;
}

export interface SyncRollbackResult {
  version: string;
  runId: string;
  revertedRunId: string;
  status: 'succeeded';
  restored: number;
  deleted: number;
  publications: number;
  startedAt: string;
  finishedAt: string;
}

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const SYNC_SQL = `
CREATE TABLE IF NOT EXISTS content_sync_runs (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  actor TEXT NOT NULL,
  seed_sha256 TEXT NOT NULL,
  payload_bytes INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  rolled_back_by TEXT,
  rolled_back_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_content_sync_runs_finished ON content_sync_runs(finished_at);
CREATE TABLE IF NOT EXISTS content_sync_changes (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  table_name TEXT NOT NULL,
  row_key TEXT NOT NULL,
  key_json TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  row_label TEXT
);
CREATE INDEX IF NOT EXISTS idx_content_sync_changes_run ON content_sync_changes(run_id, ordinal);
CREATE TABLE IF NOT EXISTS content_publication_history (
  id TEXT PRIMARY KEY,
  run_id TEXT,
  article_id TEXT,
  slug TEXT NOT NULL,
  title TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_content_publication_slug ON content_publication_history(slug, created_at);
CREATE TABLE IF NOT EXISTS content_sync_media (
  storage_key TEXT PRIMARY KEY,
  sha256 TEXT,
  bytes INTEGER,
  verified_at TEXT,
  run_id TEXT
);
`;

const syncReady = new WeakMap<object, Promise<void>>();

export function ensureContentSyncSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = syncReady.get(key);
  if (existing) return existing;
  const promise = (async () => {
    const statements = SYNC_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) {
      await db.prepare(statement).run();
    }
  })().catch((error) => {
    syncReady.delete(key);
    throw error;
  });
  syncReady.set(key, promise);
  return promise;
}

/** Apply every idempotent runtime schema extension before a sync. */
export async function prepareAllSchemas(db: D1Database): Promise<void> {
  await ensureSchema(db);
  await ensurePhase2Schema(db);
  await ensureMediaSchema(db);
  await ensureOutreachSchema(db);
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

// ---------------------------------------------------------------------------
// Validation and verification
// ---------------------------------------------------------------------------

function tableData(seed: PublicSeed, name: string): PublicSeedTable | undefined {
  return seed.tables[name];
}

export function validatePublicSeed(seed: unknown): asserts seed is PublicSeed {
  if (!seed || typeof seed !== 'object' || Array.isArray(seed)) {
    throw new ContentSyncError('invalid_seed', 'Seed payload is not a JSON object.');
  }
  const record = seed as Record<string, unknown>;
  if (record.schema !== PUBLIC_SEED_SCHEMA) {
    throw new ContentSyncError(
      'invalid_seed',
      `Unexpected seed schema "${String(record.schema)}". Expected "${PUBLIC_SEED_SCHEMA}".`,
    );
  }
  if (!record.tables || typeof record.tables !== 'object' || Array.isArray(record.tables)) {
    throw new ContentSyncError('invalid_seed', 'Seed payload has no tables object.');
  }
  const tables = record.tables as Record<string, unknown>;
  const allowedSettings = new Set<string>(PUBLIC_SETTINGS_KEYS);
  for (const name of Object.keys(tables)) {
    if (PRIVATE_TABLE_SET.has(name)) {
      throw new ContentSyncError('private_table', `Seed contains private table "${name}". Refusing to sync.`);
    }
    if (!ALLOWED_TABLE_SET.has(name)) {
      throw new ContentSyncError('unknown_table', `Seed contains unknown table "${name}".`);
    }
    const table = tables[name] as { columns?: unknown; rows?: unknown } | null;
    if (!table || typeof table !== 'object' || Array.isArray(table)) {
      throw new ContentSyncError('invalid_seed', `Table "${name}" is not an object.`);
    }
    if (!Array.isArray(table.columns) || !Array.isArray(table.rows)) {
      throw new ContentSyncError('invalid_seed', `Table "${name}" must have columns[] and rows[].`);
    }
    for (const column of table.columns) {
      if (typeof column !== 'string' || !IDENTIFIER_RE.test(column)) {
        throw new ContentSyncError('invalid_seed', `Table "${name}" has an invalid column name "${String(column)}".`);
      }
    }
    for (const row of table.rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new ContentSyncError('invalid_seed', `Table "${name}" contains a row that is not an object.`);
      }
      const values = row as Record<string, unknown>;
      for (const [column, value] of Object.entries(values)) {
        if (value !== null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
          throw new ContentSyncError(
            'invalid_seed',
            `Table "${name}" column "${column}" has an unsupported value type.`,
          );
        }
      }
      if (Object.prototype.hasOwnProperty.call(values, 'is_demo') && Number(values.is_demo) !== 0) {
        throw new ContentSyncError('non_public_row', `Table "${name}" contains a demonstration row.`);
      }
      if (name === 'settings' && !allowedSettings.has(String(values.key))) {
        throw new ContentSyncError('private_setting', `Setting "${String(values.key)}" is not on the public allowlist.`);
      }
      if (name === 'articles' && values.status !== 'published') {
        throw new ContentSyncError('non_public_row', 'The seed contains an article that is not published.');
      }
      if (name === 'reviews' && values.status !== 'accepted') {
        throw new ContentSyncError('non_public_row', 'The seed contains a review that is not accepted.');
      }
      if (name === 'product_media' && values.verification_status !== 'approved') {
        throw new ContentSyncError('non_public_row', 'The seed contains unapproved product media.');
      }
    }

    // Duplicate keys within one seed table would silently collapse on upsert.
    const spec = CONFLICTS[name];
    if (spec) {
      const seen = new Set<string>();
      for (const row of table.rows as Record<string, unknown>[]) {
        const key = rowKey(name, row);
        if (seen.has(key)) {
          throw new ContentSyncError('duplicate_row', `Table "${name}" contains duplicate key ${key}.`);
        }
        seen.add(key);
      }
    }
  }
  const scan = scanPublicSeed(JSON.stringify(seed));
  if (scan.findings.length > 0) {
    throw new ContentSyncError('sensitive_content', 'Seed refused by the sensitivity scan.', scan.findings);
  }
}

export function verifyScoreEvidence(seed: PublicSeed): ScoreVerification {
  const issues: string[] = [];
  const products = tableData(seed, 'products')?.rows ?? [];
  const snapshots = tableData(seed, 'score_snapshots')?.rows ?? [];
  const reviews = tableData(seed, 'reviews')?.rows ?? [];
  const productIds = new Map<string, Record<string, unknown>>();
  for (const product of products) productIds.set(String(product.id), product);
  const snapshotsByProduct = new Map<string, Record<string, unknown>[]>();
  for (const snapshot of snapshots) {
    const id = String(snapshot.product_id);
    const list = snapshotsByProduct.get(id) ?? [];
    list.push(snapshot);
    snapshotsByProduct.set(id, list);
  }
  for (const product of products) {
    const score = product.spudscore;
    const status = String(product.score_status ?? '');
    if (score === null || score === undefined) {
      if (status === 'rated') issues.push(`Product ${String(product.slug)} is rated but has no SpudScore.`);
      continue;
    }
    if (!Number.isFinite(Number(score))) {
      issues.push(`Product ${String(product.slug)} has a non-numeric SpudScore.`);
      continue;
    }
    if (status !== 'rated' && status !== 'provisional') {
      issues.push(`Product ${String(product.slug)} has a score but status "${status}".`);
      continue;
    }
    const rows = (snapshotsByProduct.get(String(product.id)) ?? [])
      .filter((row) => row.overall !== null && row.overall !== undefined)
      .sort((left, right) => {
        const byTime = String(right.computed_at ?? '').localeCompare(String(left.computed_at ?? ''));
        return byTime !== 0 ? byTime : String(right.id ?? '').localeCompare(String(left.id ?? ''));
      });
    const latest = rows[0];
    if (!latest) {
      issues.push(`Product ${String(product.slug)} has no score snapshot with an overall value.`);
      continue;
    }
    if (Math.abs(Number(latest.overall) - Number(score)) > 0.051) {
      issues.push(
        `Product ${String(product.slug)} SpudScore ${Number(score).toFixed(1)} does not match the newest snapshot (${Number(latest.overall).toFixed(1)}).`,
      );
    }
  }
  for (const review of reviews) {
    const productId = String(review.product_id ?? '');
    if (!productIds.has(productId)) {
      issues.push(`Review ${String(review.id)} points at a product not in the seed (${productId}).`);
    }
    if (!String(review.url ?? '').trim()) issues.push(`Review ${String(review.id)} has no source URL.`);
    const raw = review.score_raw;
    const scale = review.score_scale;
    const pct = review.score_pct;
    if (raw !== null && raw !== undefined && scale !== null && scale !== undefined) {
      const rawNum = Number(raw);
      const scaleNum = Number(scale);
      if (!Number.isFinite(rawNum) || !Number.isFinite(scaleNum) || scaleNum <= 0 || rawNum < 0 || rawNum > scaleNum) {
        issues.push(`Review ${String(review.id)} has an invalid raw score or scale.`);
      } else {
        const expected = Math.round((rawNum / scaleNum) * 1000) / 10;
        if (pct === null || pct === undefined || Math.abs(Number(pct) - expected) > 0.051) {
          issues.push(`Review ${String(review.id)} score_pct does not match raw/scale.`);
        }
      }
    } else if (pct !== null && pct !== undefined) {
      if (!Number.isFinite(Number(pct)) || Number(pct) < 0 || Number(pct) > 100) {
        issues.push(`Review ${String(review.id)} has a percentage outside 0-100.`);
      }
    }
  }
  return {
    checkedProducts: products.length,
    checkedReviews: reviews.length,
    checkedSnapshots: snapshots.length,
    issues,
  };
}

function bytesToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function normaliseMediaKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let key = value.trim();
  if (!key || !key.startsWith('/')) key = `/${key}`;
  if (key.includes('..') || key.includes('\\') || key.includes('%') || key.includes('//')) return null;
  return key;
}

export async function verifyMediaFiles(
  seed: PublicSeed,
  manifest: MediaManifestEntry[] | undefined,
  assets: AssetBindingLike | undefined,
  origin?: string,
): Promise<MediaVerification> {
  const rows = tableData(seed, 'product_media')?.rows ?? [];
  const result: MediaVerification = {
    checked: 0,
    verified: 0,
    skipped: 0,
    missing: [],
    mismatched: [],
    assetsBinding: Boolean(assets),
  };
  if (rows.length === 0) return result;
  if (!assets) {
    result.skipped = rows.length;
    return result;
  }
  const manifestMap = new Map<string, MediaManifestEntry>();
  for (const entry of manifest ?? []) {
    const key = normaliseMediaKey(entry.storageKey);
    if (!key) continue;
    manifestMap.set(key, { ...entry, storageKey: key });
  }
  for (const row of rows) {
    result.checked += 1;
    const key = normaliseMediaKey(row.storage_key);
    if (!key) {
      result.mismatched.push(`invalid-key:${String(row.id)}`);
      continue;
    }
    const manifestEntry = manifestMap.get(key);
    const expected = (manifestEntry?.sha256 ?? (typeof row.content_hash === 'string' ? row.content_hash : '')).toLowerCase();
    try {
      // Workers Static Assets bindings expect a URL on the site's origin;
      // an arbitrary host can return 404 on Cloudflare even though local
      // workerd accepts it.
      let assetUrl = `https://assets.invalid${key}`;
      if (origin) {
        try {
          assetUrl = new URL(key, origin).toString();
        } catch {
          assetUrl = `https://assets.invalid${key}`;
        }
      }
      const response = await assets.fetch(new Request(assetUrl));
      if (!response.ok) {
        result.missing.push(key);
        continue;
      }
      const buffer = await response.arrayBuffer();
      if (manifestEntry?.bytes != null && manifestEntry.bytes !== buffer.byteLength) {
        result.mismatched.push(`${key} (size ${buffer.byteLength}, expected ${manifestEntry.bytes})`);
        continue;
      }
      if (expected) {
        const actual = bytesToHex(await crypto.subtle.digest('SHA-256', buffer));
        if (actual !== expected) {
          result.mismatched.push(`${key} (sha256 mismatch)`);
          continue;
        }
      }
      result.verified += 1;
    } catch {
      result.missing.push(key);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Row helpers
// ---------------------------------------------------------------------------

function keyValues(table: string, row: Record<string, unknown>): unknown[] {
  const spec = CONFLICTS[table];
  if (!spec) throw new ContentSyncError('internal_error', `No key rule for table "${table}".`);
  return spec.conflict.map((column) => {
    const value = row[column];
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
  });
}

function keyJsonFor(table: string, row: Record<string, unknown>): string {
  const spec = CONFLICTS[table];
  if (!spec) throw new ContentSyncError('internal_error', `No key rule for table "${table}".`);
  const object: Record<string, unknown> = {};
  spec.conflict.forEach((column, index) => {
    object[column] = keyValues(table, row)[index] ?? null;
  });
  return JSON.stringify(object);
}

function rowKey(table: string, row: Record<string, unknown>): string {
  return JSON.stringify(keyValues(table, row));
}

function normaliseValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

function pickColumns(columns: string[], row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const column of columns) out[column] = normaliseValue(row[column]);
  return out;
}

function valuesEqual(left: unknown, right: unknown): boolean {
  const a = normaliseValue(left);
  const b = normaliseValue(right);
  if (a === b) return true;
  return typeof a === 'number' && typeof b === 'number' && a === b;
}

const CHANGE_INSERT_COLUMNS = ['id', 'run_id', 'ordinal', 'table_name', 'row_key', 'key_json', 'action', 'before_json', 'row_label'];
const HISTORY_INSERT_COLUMNS = ['id', 'run_id', 'article_id', 'slug', 'title', 'action', 'detail', 'created_at'];

/** Execute prepared statements in small D1 batches to reduce round trips and stay under query limits. */
async function runBatched(db: D1Database, statements: D1PreparedStatement[], chunkSize = 50): Promise<void> {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}

/**
 * Build multi-row INSERT statements, keeping each statement under D1's 100
 * bound-parameter ceiling (using 90 for headroom).
 */
function multiRowInsert(
  db: D1Database,
  table: string,
  columns: string[],
  rows: Record<string, unknown>[],
): D1PreparedStatement[] {
  if (rows.length === 0 || columns.length === 0) return [];
  for (const column of columns) {
    if (!IDENTIFIER_RE.test(column)) throw new ContentSyncError('internal_error', `Unsafe column name "${column}"`);
  }
  const rowsPerStatement = Math.max(1, Math.floor(90 / columns.length));
  const columnSql = columns.map((column) => `"${column}"`).join(', ');
  const rowPlaceholder = `(${columns.map(() => '?').join(', ')})`;
  const statements: D1PreparedStatement[] = [];
  for (let index = 0; index < rows.length; index += rowsPerStatement) {
    const slice = rows.slice(index, index + rowsPerStatement);
    const sql = `INSERT INTO "${table}" (${columnSql}) VALUES ${slice.map(() => rowPlaceholder).join(', ')}`;
    const params = slice.flatMap((row) => columns.map((column) => normaliseValue(row[column])));
    statements.push(db.prepare(sql).bind(...params));
  }
  return statements;
}

async function targetColumns(db: D1Database, table: string): Promise<string[]> {
  const rows = await all<{ name: string }>(db, `PRAGMA table_info("${table}")`);
  return rows.map((row) => row.name);
}

async function writeChange(
  db: D1Database,
  change: {
    runId: string;
    ordinal: number;
    table: string;
    rowKey: string;
    keyJson: string;
    action: 'insert' | 'update';
    before: Record<string, unknown> | null;
    rowLabel: string | null;
  },
): Promise<void> {
  await exec(
    db,
    `INSERT INTO content_sync_changes (id, run_id, ordinal, table_name, row_key, key_json, action, before_json, row_label)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      change.runId,
      change.ordinal,
      change.table,
      change.rowKey,
      change.keyJson,
      change.action,
      change.before ? JSON.stringify(change.before) : null,
      change.rowLabel,
    ],
  );
}

async function writePublicationHistory(
  db: D1Database,
  runId: string,
  article: { id?: unknown; slug?: unknown; title?: unknown },
  action: 'published' | 'updated' | 'rolled_back',
  detail: string,
): Promise<void> {
  await exec(
    db,
    `INSERT INTO content_publication_history (id, run_id, article_id, slug, title, action, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      runId,
      article.id == null ? null : String(article.id),
      String(article.slug ?? ''),
      article.title == null ? null : String(article.title),
      action,
      detail,
      nowIso(),
    ],
  );
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

export interface ApplyOptions {
  mode?: 'apply' | 'bundled';
  actor?: string;
  mediaManifest?: MediaManifestEntry[];
  env?: ContentSyncRuntime;
}

export async function applyPublicSeed(
  db: D1Database,
  seed: PublicSeed,
  options: ApplyOptions = {},
): Promise<SyncApplyResult> {
  const startedAt = nowIso();
  const mode = options.mode ?? 'apply';
  const actor = (options.actor ?? 'local-freebuff-session').replace(/[\u0000-\u001f]/g, '').slice(0, 120) || 'local-freebuff-session';

  validatePublicSeed(seed);
  await prepareAllSchemas(db);
  await ensureContentSyncSchema(db);

  const scores = verifyScoreEvidence(seed);
  if (scores.issues.length > 0) {
    throw new ContentSyncError('score_verification_failed', 'Score verification failed; nothing was applied.', scores.issues);
  }
  const media = await verifyMediaFiles(
    seed,
    options.mediaManifest,
    options.env?.ASSETS,
    options.env?.origin ?? options.env?.SITE_ORIGIN,
  );
  if (media.missing.length > 0 || media.mismatched.length > 0) {
    throw new ContentSyncError('media_verification_failed', 'Media verification failed; nothing was applied.', media);
  }

  const serialised = JSON.stringify(seed);
  const payloadBytes = new TextEncoder().encode(serialised).length;
  const seedSha256 = bytesToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialised)));

  // Pre-flight: target columns, natural-key id conflicts and current rows.
  const existingByTable = new Map<string, Map<string, Record<string, unknown>>>();
  const targetColumnsByTable = new Map<string, string[]>();
  for (const spec of PUBLIC_TABLES) {
    const data = seed.tables[spec.name];
    if (!data) continue;
    const cols = await targetColumns(db, spec.name);
    if (cols.length === 0) {
      throw new ContentSyncError('schema_mismatch', `Target table "${spec.name}" does not exist.`);
    }
    const colSet = new Set(cols);
    for (const column of data.columns) {
      if (!colSet.has(column)) {
        throw new ContentSyncError(
          'schema_mismatch',
          `Target table "${spec.name}" is missing column "${column}".`,
        );
      }
    }
    targetColumnsByTable.set(spec.name, cols);
    const existingRows = await all<Record<string, unknown>>(db, `SELECT * FROM "${spec.name}"`);
    const map = new Map<string, Record<string, unknown>>();
    for (const row of existingRows) map.set(rowKey(spec.name, row), row);
    existingByTable.set(spec.name, map);

    const natural = NATURAL_KEY_TABLES[spec.name];
    if (natural && data.rows.length > 0) {
      for (const row of data.rows) {
        const key = rowKey(spec.name, row);
        const existing = map.get(key);
        if (existing && String(existing.id ?? '') !== String(row.id ?? '')) {
          throw new ContentSyncError(
            'identifier_conflict',
            `Cannot sync ${spec.name} "${String(row[natural])}": target has id "${String(existing.id)}", seed has "${String(row.id)}".`,
          );
        }
      }
    }
  }

  const runId = crypto.randomUUID();
  await exec(
    db,
    `INSERT INTO content_sync_runs (id, mode, status, actor, seed_sha256, payload_bytes, summary_json, started_at)
     VALUES (?, ?, 'running', ?, ?, ?, NULL, ?)`,
    [runId, mode, actor, seedSha256, payloadBytes, startedAt],
  );

  const tables: Record<string, TableSyncCounts> = {};
  const totals = { inserted: 0, updated: 0, unchanged: 0, remoteExtra: 0 };
  const publications = { published: 0, updated: 0, unchanged: 0 };
  let ordinal = 0;

  try {
    for (const spec of PUBLIC_TABLES) {
      const name = spec.name;
      const data = seed.tables[name];
      const counts: TableSyncCounts = {
        seeded: data?.rows.length ?? 0,
        inserted: 0,
        updated: 0,
        unchanged: 0,
        remoteExtra: 0,
      };
      if (!data) {
        tables[name] = counts;
        continue;
      }
      const conflictSpec = CONFLICTS[name];
      if (!conflictSpec) throw new ContentSyncError('internal_error', `No conflict rule for "${name}".`);
      const keySet = new Set(conflictSpec.conflict);
      const columns = data.columns;
      const updateColumns = columns.filter(
        (column) => !keySet.has(column) && !(conflictSpec.keepId && column === 'id'),
      );
      const existing = existingByTable.get(name) ?? new Map<string, Record<string, unknown>>();
      const incomingKeys = new Set<string>();
      const insertRows: Record<string, unknown>[] = [];
      const updateStatements: D1PreparedStatement[] = [];
      const changeRows: Record<string, unknown>[] = [];
      const historyRows: Record<string, unknown>[] = [];

      for (const rawRow of data.rows) {
        const row = pickColumns(columns, rawRow);
        const key = rowKey(name, row);
        incomingKeys.add(key);
        const current = existing.get(key);
        const rowLabel =
          name === 'articles'
            ? JSON.stringify({ id: row.id ?? null, slug: row.slug ?? null, title: row.title ?? null })
            : null;

        if (!current) {
          insertRows.push(row);
          ordinal += 1;
          changeRows.push({
            id: crypto.randomUUID(),
            run_id: runId,
            ordinal,
            table_name: name,
            row_key: key,
            key_json: keyJsonFor(name, row),
            action: 'insert',
            before_json: null,
            row_label: rowLabel,
          });
          counts.inserted += 1;
          if (name === 'articles') {
            publications.published += 1;
            historyRows.push({
              id: crypto.randomUUID(),
              run_id: runId,
              article_id: row.id == null ? null : String(row.id),
              slug: String(row.slug ?? ''),
              title: row.title == null ? null : String(row.title),
              action: 'published',
              detail: 'content sync insert',
              created_at: nowIso(),
            });
          }
          continue;
        }

        const changed = columns.some((column) => !valuesEqual(current[column], row[column]));
        if (!changed) {
          counts.unchanged += 1;
          if (name === 'articles') publications.unchanged += 1;
          continue;
        }
        if (updateColumns.length > 0) {
          const setSql = updateColumns.map((column) => `"${column}" = ?`).join(', ');
          const whereSql = conflictSpec.conflict.map((column) => `"${column}" = ?`).join(' AND ');
          updateStatements.push(
            db
              .prepare(`UPDATE "${name}" SET ${setSql} WHERE ${whereSql}`)
              .bind(...updateColumns.map((column) => normaliseValue(row[column])), ...keyValues(name, row)),
          );
        }
        ordinal += 1;
        changeRows.push({
          id: crypto.randomUUID(),
          run_id: runId,
          ordinal,
          table_name: name,
          row_key: key,
          key_json: keyJsonFor(name, row),
          action: 'update',
          before_json: JSON.stringify(pickColumns(columns, current)),
          row_label: rowLabel,
        });
        counts.updated += 1;
        if (name === 'articles') {
          publications.updated += 1;
          historyRows.push({
            id: crypto.randomUUID(),
            run_id: runId,
            article_id: row.id == null ? null : String(row.id),
            slug: String(row.slug ?? ''),
            title: row.title == null ? null : String(row.title),
            action: 'updated',
            detail: 'content sync update',
            created_at: nowIso(),
          });
        }
      }

      for (const existingKey of existing.keys()) {
        if (!incomingKeys.has(existingKey)) counts.remoteExtra += 1;
      }
      totals.inserted += counts.inserted;
      totals.updated += counts.updated;
      totals.unchanged += counts.unchanged;
      totals.remoteExtra += counts.remoteExtra;
      tables[name] = counts;

      await runBatched(db, [
        ...multiRowInsert(db, name, columns, insertRows),
        ...updateStatements,
        ...multiRowInsert(db, 'content_sync_changes', CHANGE_INSERT_COLUMNS, changeRows),
        ...multiRowInsert(db, 'content_publication_history', HISTORY_INSERT_COLUMNS, historyRows),
      ]);
    }

    // Record verified media keys for later inspection.
    if (media.assetsBinding) {
      const mediaRows = seed.tables.product_media?.rows ?? [];
      const manifestMap = new Map<string, MediaManifestEntry>();
      for (const entry of options.mediaManifest ?? []) {
        const key = normaliseMediaKey(entry.storageKey);
        if (key) manifestMap.set(key, entry);
      }
      for (const row of mediaRows) {
        const key = normaliseMediaKey(row.storage_key);
        if (!key) continue;
        const hash = (manifestMap.get(key)?.sha256 ?? (typeof row.content_hash === 'string' ? row.content_hash : '')).toLowerCase();
        if (!hash) continue;
        await exec(
          db,
          `INSERT INTO content_sync_media (storage_key, sha256, bytes, verified_at, run_id)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(storage_key) DO UPDATE SET sha256 = excluded.sha256, bytes = excluded.bytes,
             verified_at = excluded.verified_at, run_id = excluded.run_id`,
          [key, hash, manifestMap.get(key)?.bytes ?? null, nowIso(), runId],
        );
      }
    }

    const finishedAt = nowIso();
    const result: SyncApplyResult = {
      version: CONTENT_SYNC_VERSION,
      runId,
      mode,
      status: 'succeeded',
      seedSha256,
      payloadBytes,
      totals,
      tables,
      scores,
      media,
      publications,
      protection: { privateTablesUntouched: true, rowsDeleted: 0 },
      startedAt,
      finishedAt,
    };
    await exec(
      db,
      `UPDATE content_sync_runs SET status = 'succeeded', summary_json = ?, finished_at = ? WHERE id = ?`,
      [JSON.stringify(result), finishedAt, runId],
    );
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await exec(
      db,
      `UPDATE content_sync_runs SET status = 'failed', summary_json = ?, finished_at = ? WHERE id = ?`,
      [JSON.stringify({ error: message.slice(0, 500) }), nowIso(), runId],
    ).catch(() => undefined);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Rollback
// ---------------------------------------------------------------------------

interface RunRow {
  id: string;
  mode: string;
  status: string;
  actor: string;
  seed_sha256: string;
  payload_bytes: number;
  summary_json: string | null;
  started_at: string;
  finished_at: string | null;
  rolled_back_by: string | null;
  rolled_back_at: string | null;
}

interface ChangeRow {
  id: string;
  run_id: string;
  ordinal: number;
  table_name: string;
  row_key: string;
  key_json: string;
  action: 'insert' | 'update';
  before_json: string | null;
  row_label: string | null;
}

export async function rollbackContentSync(
  db: D1Database,
  options: { runId?: string; actor?: string } = {},
): Promise<SyncRollbackResult> {
  const startedAt = nowIso();
  const actor = (options.actor ?? 'local-freebuff-session').replace(/[\u0000-\u001f]/g, '').slice(0, 120) || 'local-freebuff-session';
  await prepareAllSchemas(db);
  await ensureContentSyncSchema(db);

  let target: RunRow | null = null;
  if (options.runId) {
    target = await one<RunRow>(
      db,
      `SELECT * FROM content_sync_runs WHERE id = ? AND mode IN ('apply', 'bundled') AND status = 'succeeded' AND rolled_back_at IS NULL`,
      [options.runId],
    );
  } else {
    target = await one<RunRow>(
      db,
      `SELECT * FROM content_sync_runs WHERE mode IN ('apply', 'bundled') AND status = 'succeeded' AND rolled_back_at IS NULL
       ORDER BY finished_at DESC, started_at DESC LIMIT 1`,
    );
  }
  if (!target) {
    throw new ContentSyncError('no_rollback_target', 'No successful, un-rolled-back content sync run exists to roll back.');
  }
  const changes = await all<ChangeRow>(
    db,
    'SELECT * FROM content_sync_changes WHERE run_id = ? ORDER BY ordinal DESC',
    [target.id],
  );
  const rollbackRunId = crypto.randomUUID();
  await exec(
    db,
    `INSERT INTO content_sync_runs (id, mode, status, actor, seed_sha256, payload_bytes, summary_json, started_at)
     VALUES (?, 'rollback', 'running', ?, ?, 0, NULL, ?)`,
    [rollbackRunId, actor, target.seed_sha256, startedAt],
  );

  let restored = 0;
  let deleted = 0;
  let publications = 0;
  try {
    const rollbackStatements: D1PreparedStatement[] = [];
    const deleteGroups = new Map<string, { table: string; column: string; values: unknown[] }>();
    const historyRows: Record<string, unknown>[] = [];

    for (const change of changes) {
      const table = change.table_name;
      if (PRIVATE_TABLE_SET.has(table) || !ALLOWED_TABLE_SET.has(table)) {
        throw new ContentSyncError('private_table', `Refusing to roll back table "${table}".`);
      }
      const spec = CONFLICTS[table];
      if (!spec) throw new ContentSyncError('internal_error', `No key rule for table "${table}".`);
      const keyObject = JSON.parse(change.key_json) as Record<string, unknown>;
      const whereSql = spec.conflict.map((column) => `"${column}" = ?`).join(' AND ');
      const whereValues = spec.conflict.map((column) => keyObject[column] ?? null);
      if (change.action === 'insert') {
        if (spec.conflict.length === 1) {
          const column = spec.conflict[0]!;
          const groupKey = `${table}:${column}`;
          let group = deleteGroups.get(groupKey);
          if (!group) {
            group = { table, column, values: [] };
            deleteGroups.set(groupKey, group);
          }
          group.values.push(whereValues[0] ?? null);
        } else {
          rollbackStatements.push(db.prepare(`DELETE FROM "${table}" WHERE ${whereSql}`).bind(...whereValues));
        }
        deleted += 1;
      } else if (change.action === 'update') {
        const before = change.before_json ? (JSON.parse(change.before_json) as Record<string, unknown>) : null;
        if (before) {
          const cols = Object.keys(before).filter((column) => IDENTIFIER_RE.test(column));
          const updateCols = cols.filter((column) => !spec.conflict.includes(column));
          if (updateCols.length > 0) {
            const setSql = updateCols.map((column) => `"${column}" = ?`).join(', ');
            rollbackStatements.push(
              db
                .prepare(`UPDATE "${table}" SET ${setSql} WHERE ${whereSql}`)
                .bind(...updateCols.map((column) => normaliseValue(before[column])), ...whereValues),
            );
          }
          restored += 1;
        }
      }
      if (table === 'articles') {
        const label = change.row_label ? (JSON.parse(change.row_label) as Record<string, unknown>) : keyObject;
        historyRows.push({
          id: crypto.randomUUID(),
          run_id: rollbackRunId,
          article_id: label.id == null ? null : String(label.id),
          slug: String(label.slug ?? keyObject.slug ?? ''),
          title: label.title == null ? null : String(label.title),
          action: 'rolled_back',
          detail: `reverted run ${target.id}`,
          created_at: nowIso(),
        });
        publications += 1;
      }
    }

    for (const group of deleteGroups.values()) {
      for (let index = 0; index < group.values.length; index += 80) {
        const chunk = group.values.slice(index, index + 80);
        rollbackStatements.push(
          db
            .prepare(`DELETE FROM "${group.table}" WHERE "${group.column}" IN (${chunk.map(() => '?').join(', ')})`)
            .bind(...chunk),
        );
      }
    }
    rollbackStatements.push(...multiRowInsert(db, 'content_publication_history', HISTORY_INSERT_COLUMNS, historyRows));
    await runBatched(db, rollbackStatements);

    const finishedAt = nowIso();
    const result: SyncRollbackResult = {
      version: CONTENT_SYNC_VERSION,
      runId: rollbackRunId,
      revertedRunId: target.id,
      status: 'succeeded',
      restored,
      deleted,
      publications,
      startedAt,
      finishedAt,
    };
    await exec(
      db,
      `UPDATE content_sync_runs SET status = 'succeeded', summary_json = ?, finished_at = ? WHERE id = ?`,
      [JSON.stringify(result), finishedAt, rollbackRunId],
    );
    await exec(
      db,
      `UPDATE content_sync_runs SET rolled_back_by = ?, rolled_back_at = ? WHERE id = ?`,
      [rollbackRunId, finishedAt, target.id],
    );
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await exec(
      db,
      `UPDATE content_sync_runs SET status = 'failed', summary_json = ?, finished_at = ? WHERE id = ?`,
      [JSON.stringify({ error: message.slice(0, 500) }), nowIso(), rollbackRunId],
    ).catch(() => undefined);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Status and bundled bootstrap
// ---------------------------------------------------------------------------

export async function getContentSyncStatus(db: D1Database) {
  await ensureContentSyncSchema(db);
  const counts: Record<string, number> = {};
  for (const table of ALLOWED_PUBLIC_TABLES) {
    try {
      const row = await one<{ c: number }>(db, `SELECT COUNT(*) AS c FROM "${table}"`);
      counts[table] = Number(row?.c ?? 0);
    } catch {
      counts[table] = 0;
    }
  }
  const protectedTables = ['users', 'sessions', 'newsletter_subscribers', 'newsletter_issues', 'community_reviews', 'outreach_prospects', 'audit_log'];
  const protectedCounts: Record<string, number> = {};
  for (const table of protectedTables) {
    try {
      const row = await one<{ c: number }>(db, `SELECT COUNT(*) AS c FROM "${table}"`);
      protectedCounts[table] = Number(row?.c ?? 0);
    } catch {
      protectedCounts[table] = 0;
    }
  }
  const runs = await all<RunRow>(db, 'SELECT * FROM content_sync_runs ORDER BY started_at DESC LIMIT 20');
  const publications = await all<Record<string, unknown>>(
    db,
    'SELECT id, run_id, article_id, slug, title, action, detail, created_at FROM content_publication_history ORDER BY created_at DESC LIMIT 30',
  );
  const media = await all<Record<string, unknown>>(
    db,
    'SELECT storage_key, sha256, bytes, verified_at, run_id FROM content_sync_media ORDER BY storage_key',
  );
  return {
    version: CONTENT_SYNC_VERSION,
    schema: PUBLIC_SEED_SCHEMA,
    publicTableCounts: counts,
    protectedTableCounts: protectedCounts,
    recentRuns: runs.map((run) => ({
      id: run.id,
      mode: run.mode,
      status: run.status,
      actor: run.actor,
      seedSha256: run.seed_sha256,
      payloadBytes: run.payload_bytes,
      startedAt: run.started_at,
      finishedAt: run.finished_at,
      rolledBackBy: run.rolled_back_by,
      rolledBackAt: run.rolled_back_at,
      summary: run.summary_json ? JSON.parse(run.summary_json) : null,
    })),
    publicationHistory: publications,
    media,
    protection: {
      allowlistOnly: true,
      deletes: false,
      privateTables: [...EXCLUDED_TABLES],
    },
  };
}

/**
 * Apply the bundled public snapshot when the target does not already hold that
 * exact snapshot. Used by the Worker on preview when Sites cannot be reached
 * from the owner's local network (or for a fresh environment). Idempotent: the
 * last successful un-rolled-back run with the same digest short-circuits.
 */
let seedDigestCache: { seed: unknown; sha256: string } | null = null;

async function seedDigest(seed: PublicSeed): Promise<string> {
  if (seedDigestCache && seedDigestCache.seed === seed) return seedDigestCache.sha256;
  const serialised = JSON.stringify(seed);
  const sha256 = bytesToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialised)));
  seedDigestCache = { seed, sha256 };
  return sha256;
}

export async function applyBundledSeedIfNeeded(
  db: D1Database,
  seed: PublicSeed,
  env?: ContentSyncRuntime,
  mediaManifest?: MediaManifestEntry[],
): Promise<SyncApplyResult | null> {
  const seedSha256 = await seedDigest(seed);
  // Fast path: one cheap query. When this exact snapshot is already applied,
  // skip creating the sync tables and reading the whole payload again.
  try {
    const latest = await one<{ seed_sha256: string }>(
      db,
      `SELECT seed_sha256 FROM content_sync_runs
        WHERE mode IN ('bundled', 'apply') AND status = 'succeeded' AND rolled_back_at IS NULL
        ORDER BY finished_at DESC, started_at DESC LIMIT 1`,
    );
    if (latest?.seed_sha256 === seedSha256) return null;
  } catch {
    // content_sync_runs does not exist yet: first run on this database.
  }
  await ensureContentSyncSchema(db);
  return applyPublicSeed(db, seed, { mode: 'bundled', actor: 'bundled-public-seed', env, mediaManifest });
}

/** SHA-256 of the public seed, for logging and tests. */
export async function contentSeedSha256(seed: PublicSeed): Promise<string> {
  return bytesToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(seed))));
}
