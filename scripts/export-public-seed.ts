/**
 * Export a public-safe seed file from the working database.
 *
 *   bun run scripts/export-public-seed.ts
 *   bun run scripts/export-public-seed.ts --db .data/rottenpotato.db --out data/seed/public-content.json
 *
 * The seed contains only data that is already public on the site: the real
 * catalogue, accepted review evidence, published articles (with their latest
 * editorial revision), provenance for approved product media, experiments,
 * benchmarks, corrections and a small whitelist of public settings.
 *
 * It never includes private or operational state: users, sessions, subscriber
 * records, newsletter issues, audit logs, editorial drafts, news items, review
 * candidates, moderation data or anything with a credential. The output is
 * deterministic and is scanned for email addresses and secret patterns before
 * it is written.
 */

import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const PUBLIC_SEED_SCHEMA = 'the-rotten-potato-public-seed-1';

export interface PublicSeedTable {
  columns: string[];
  rows: Record<string, unknown>[];
}

export interface PublicSeed {
  schema: string;
  description: string;
  excludedTables: string[];
  tables: Record<string, PublicSeedTable>;
}

export const EXCLUDED_TABLES = [
  'users',
  'sessions',
  'newsletter_subscribers',
  'newsletter_issues',
  'audit_log',
  'editorial_drafts',
  'news_items',
  'news_runs',
  'news_sources',
  'review_candidates',
  'moderation_reports',
  'saved_products',
  'community_reviews',
  'community_votes',
  'ingestion_jobs',
  'ingestion_items',
  'ingestion_sweeps',
  'ingestion_cursors',
  'product_versions',
  'media',
] as const;

/** Settings that are safe to publish and are needed to render the site. */
export const PUBLIC_SETTINGS_KEYS = [
  'site.name',
  'site.tagline',
  'site.domain',
  'methodology.version',
  'home.popular_comparisons',
  'editorial.auto_publish_enabled',
  'editorial.default_require_review',
] as const;

interface TableSpec {
  name: string;
  where: string;
  orderBy: string;
  extraFilter?: (row: Record<string, unknown>) => boolean;
}

/**
 * Tables in dependency order (parents before children). Each `where` also
 * enforces `is_demo = 0` where the table has that column.
 */
export const PUBLIC_TABLES: readonly TableSpec[] = [
  { name: 'settings', where: '1 = 1', orderBy: 'key' },
  { name: 'categories', where: '1 = 1', orderBy: 'slug' },
  { name: 'companies', where: 'is_demo = 0', orderBy: 'slug' },
  { name: 'sources', where: "id NOT LIKE 'src_demo-fixture-%'", orderBy: 'slug' },
  { name: 'products', where: 'is_demo = 0', orderBy: 'slug' },
  {
    name: 'product_specs',
    where: 'product_id IN (SELECT id FROM products WHERE is_demo = 0)',
    orderBy: 'id',
  },
  {
    name: 'pricing_history',
    where: 'product_id IN (SELECT id FROM products WHERE is_demo = 0)',
    orderBy: 'id',
  },
  {
    name: 'reviews',
    where: "is_demo = 0 AND status = 'accepted'",
    orderBy: 'product_id, url',
  },
  { name: 'claim_checks', where: 'is_demo = 0', orderBy: 'id' },
  { name: 'score_snapshots', where: 'is_demo = 0', orderBy: 'product_id, computed_at, id' },
  {
    name: 'score_verifications',
    where: 'product_id IN (SELECT id FROM products WHERE is_demo = 0)',
    orderBy: 'product_id, computed_at, id',
  },
  { name: 'experiments', where: 'is_demo = 0', orderBy: 'slug' },
  { name: 'benchmarks', where: 'is_demo = 0', orderBy: 'id' },
  {
    name: 'articles',
    where: "is_demo = 0 AND status = 'published'",
    orderBy: 'slug',
  },
  {
    name: 'article_products',
    where: "article_id IN (SELECT id FROM articles WHERE is_demo = 0 AND status = 'published')",
    orderBy: 'article_id, product_id',
  },
  {
    name: 'article_tags',
    where: "article_id IN (SELECT id FROM articles WHERE is_demo = 0 AND status = 'published')",
    orderBy: 'article_id, tag',
  },
  {
    name: 'article_revisions',
    where:
      "article_id IN (SELECT id FROM articles WHERE is_demo = 0 AND status = 'published') " +
      'AND id = (SELECT v2.id FROM article_revisions v2 WHERE v2.article_id = article_revisions.article_id ' +
      'ORDER BY v2.created_at DESC, v2.id DESC LIMIT 1)',
    orderBy: 'article_id',
  },
  {
    name: 'product_media',
    where:
      "verification_status = 'approved' AND product_id IN (SELECT id FROM products WHERE is_demo = 0)",
    orderBy: 'id',
  },
  { name: 'corrections', where: '1 = 1', orderBy: 'id' },
];

const SECRET_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'OpenAI-style key', pattern: /\bsk-(?:live|test|proj)-[A-Za-z0-9_-]{16,}/ },
  { label: 'GitHub token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/ },
  { label: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{30,}/ },
  { label: 'bearer token', pattern: /\bBearer\s+[A-Za-z0-9._-]{20,}/ },
];

// Public contacts and example addresses that may legitimately appear in
// published editorial text, official source documents or brand strings.
const ALLOWED_EMAIL_DOMAINS = new Set(['therottenpotato.com', 'kernel.org', 'linux-foundation.org']);

function isAllowedEmail(email: string): boolean {
  const lower = email.toLowerCase();
  const at = lower.lastIndexOf('@');
  if (at < 0) return true;
  const domain = lower.slice(at + 1);
  if (ALLOWED_EMAIL_DOMAINS.has(domain)) return true;
  if (/^(?:[a-z0-9-]+\.)*example\.(?:com|org|net|invalid)$/.test(domain)) return true;
  return false;
}

/** Fail closed if the public seed contains an unexpected email or secret. */
export function scanPublicSeed(serialised: string): { emails: string[]; findings: string[] } {
  // Mailing-list message IDs are published URLs shaped like an email address
  // (lore.kernel.org/lkml/<message-id>/). Strip URLs before looking for people.
  const withoutUrls = serialised.replace(/https?:\/\/[^\s"\\]+/g, ' ');
  const emails = [...new Set(withoutUrls.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])];
  const disallowed = emails.filter((email) => !isAllowedEmail(email));
  const findings: string[] = disallowed.map((email) => `unexpected email address: ${email}`);
  const allEmails = [...new Set(serialised.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])].filter(
    (email) => !isAllowedEmail(email) || /@(?:[a-z0-9-]+\.)*example\./i.test(email),
  );
  for (const { label, pattern } of SECRET_PATTERNS) {
    if (pattern.test(serialised)) findings.push(`possible secret in public seed: ${label}`);
  }
  return { emails: disallowed, findings: [...new Set(findings)], ...(allEmails.length ? {} : {}) };
}

function columnsOf(db: Database, table: string): string[] {
  return (db.query(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all() as { name: string }[]).map(
    (row) => row.name,
  );
}

function publicFileExists(storageKey: unknown): boolean {
  if (typeof storageKey !== 'string' || storageKey.trim() === '') return false;
  if (!storageKey.startsWith('/')) return false;
  const cleaned = storageKey.replace(/^\/+/, '');
  if (cleaned.includes('..')) return false;
  return existsSync(resolve('public', cleaned));
}

export interface ExportOptions {
  dbPath?: string;
  outPath?: string;
  publicDir?: string;
}

export interface PublicMediaManifestEntry {
  storageKey: string;
  sha256: string;
  bytes: number;
}

export const PUBLIC_MEDIA_MANIFEST_FILENAME = 'public-media-manifest.json';

export interface ExportReport {
  seed: PublicSeed;
  outPath: string;
  mediaManifestPath: string;
  counts: Record<string, number>;
  skipped: { productMediaWithoutFile: string[]; disallowedSettings: string[] };
  emails: string[];
}

/**
 * Read the working database read-only and build the public-safe seed object.
 * Deterministic: no export timestamp, stable ordering, stable column order.
 */
export function buildPublicSeed(options: ExportOptions = {}): ExportReport {
  const dbPath = options.dbPath ?? process.env.DB_PATH ?? '.data/rottenpotato.db';
  const outPath = options.outPath ?? 'data/seed/public-content.json';
  const source = resolve(dbPath);
  if (!existsSync(source)) throw new Error(`Source database not found: ${source}`);
  const db = new Database(source, { readonly: true });
  const tables: Record<string, PublicSeedTable> = {};
  const counts: Record<string, number> = {};
  const skippedMedia: string[] = [];
  const disallowedSettings: string[] = [];

  const existingTables = new Set(
    (db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
      (row) => row.name,
    ),
  );

  try {
    for (const spec of PUBLIC_TABLES) {
      if (!existingTables.has(spec.name)) {
        tables[spec.name] = { columns: [], rows: [] };
        counts[spec.name] = 0;
        continue;
      }
      const columns = columnsOf(db, spec.name);
      const raw = db.query(`SELECT * FROM "${spec.name}" WHERE ${spec.where} ORDER BY ${spec.orderBy}`).all() as Record<
        string,
        unknown
      >[];
      let rows: Record<string, unknown>[] = raw.map((record) =>
        Object.fromEntries(columns.map((column) => [column, record[column] ?? null])),
      );

      if (spec.name === 'settings') {
        const allowed = new Set<string>(PUBLIC_SETTINGS_KEYS);
        for (const row of rows) {
          if (!allowed.has(String(row.key))) disallowedSettings.push(String(row.key));
        }
        rows = rows.filter((row) => allowed.has(String(row.key)));
      }
      if (spec.name === 'product_media') {
        const kept: Record<string, unknown>[] = [];
        for (const row of rows) {
          if (publicFileExists(row.storage_key)) kept.push(row);
          else skippedMedia.push(String(row.id));
        }
        rows = kept;
      }
      if (spec.name === 'benchmarks') {
        // Public seed: anonymise the machine label, remove local scratch paths and
        // keep each distinct test machine distinguishable with a stable alias.
        const aliases = new Map<string, string>();
        const aliasFor = (raw: string): string => {
          const existing = aliases.get(raw);
          if (existing) return existing;
          const alias = `potato-labs-unit-${aliases.size + 1}`;
          aliases.set(raw, alias);
          return alias;
        };
        rows = rows.map((row) => {
          const out = { ...row };
          const rawMachine = typeof out.machine_id === 'string' ? out.machine_id.trim() : '';
          const alias = rawMachine ? aliasFor(rawMachine) : '';
          if (alias) out.machine_id = alias;
          if (typeof out.submitted_by === 'string') {
            out.submitted_by = alias ? `Potato Labs (${alias})` : out.submitted_by.replace(/owner machine/i, 'owner test unit');
          }
          if (typeof out.environment_json === 'string') {
            try {
              const env = JSON.parse(out.environment_json) as Record<string, unknown>;
              if (rawMachine && env && typeof env === 'object' && typeof env.machine_id === 'string') {
                env.machine_id = alias;
                out.environment_json = JSON.stringify(env);
              }
            } catch {
              /* leave malformed evidence untouched */
            }
          }
          if (typeof out.attachment_path === 'string' && out.attachment_path.trim()) {
            const file = out.attachment_path.split(/[\\/]/).pop();
            if (file) out.attachment_path = `raw/${file}`;
          }
          return out;
        });
      }
      rows = rows.filter((row) => (spec.extraFilter ? spec.extraFilter(row) : true));
      tables[spec.name] = { columns, rows };
      counts[spec.name] = rows.length;
    }
  } finally {
    db.close();
  }

  const seed: PublicSeed = {
    schema: PUBLIC_SEED_SCHEMA,
    description:
      'Public-safe seed for The Rotten Potato. Generated from the working database by scripts/export-public-seed.ts. Contains only published editorial content, the real catalogue, accepted review evidence, approved media provenance, experiments, benchmarks and public settings. No users, sessions, subscribers, newsletter issues, drafts, news items, review candidates or audit logs.',
    excludedTables: [...EXCLUDED_TABLES],
    tables,
  };

  const serialised = `${JSON.stringify(seed, null, 2)}\n`;
  const scan = scanPublicSeed(serialised);
  if (scan.findings.length > 0) {
    throw new Error(`Public seed scan failed:\n  - ${scan.findings.join('\n  - ')}`);
  }

  // The published media files can differ from the original source asset hash
  // stored in product_media.content_hash (for example after WebP optimisation).
  // The sync verifier checks the actual published bytes against this manifest.
  const mediaManifest: PublicMediaManifestEntry[] = (tables.product_media?.rows ?? [])
    .map((row) => {
      const key = typeof row.storage_key === 'string' ? row.storage_key.trim() : '';
      if (!key.startsWith('/') || key.includes('..') || key.includes('\\')) {
        throw new Error(`Unsafe product_media storage_key: ${key || String(row.id)}`);
      }
      const file = resolve('public', key.replace(/^\/+/, ''));
      const bytes = readFileSync(file);
      return {
        storageKey: key,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        bytes: bytes.byteLength,
      };
    })
    .sort((a, b) => a.storageKey.localeCompare(b.storageKey));
  const mediaManifestPath = resolve(dirname(resolve(outPath)), PUBLIC_MEDIA_MANIFEST_FILENAME);

  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  writeFileSync(resolve(outPath), serialised);
  writeFileSync(mediaManifestPath, `${JSON.stringify(mediaManifest, null, 2)}\n`);
  return {
    seed,
    outPath: resolve(outPath),
    mediaManifestPath,
    counts,
    skipped: { productMediaWithoutFile: skippedMedia, disallowedSettings },
    emails: scan.emails,
  };
}

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const report = buildPublicSeed({
      dbPath: argValue(args, '--db') ?? process.env.DB_PATH ?? '.data/rottenpotato.db',
      outPath: argValue(args, '--out') ?? 'data/seed/public-content.json',
    });
    console.log(`Public seed written: ${report.outPath}`);
    console.log(`Published media manifest: ${report.mediaManifestPath} (${report.seed.tables.product_media?.rows.length ?? 0} file(s))`);
    console.log('Tables exported:');
    for (const [name, count] of Object.entries(report.counts)) {
      console.log(`  ${name.padEnd(20)} ${String(count).padStart(5)}`);
    }
    if (report.skipped.disallowedSettings.length > 0) {
      console.log(`Excluded ${report.skipped.disallowedSettings.length} non-public setting(s): ${report.skipped.disallowedSettings.join(', ')}`);
    }
    if (report.skipped.productMediaWithoutFile.length > 0) {
      console.log(`Skipped ${report.skipped.productMediaWithoutFile.length} media row(s) without a file in public/: ${report.skipped.productMediaWithoutFile.join(', ')}`);
    }
    console.log(`Excluded tables (private/operational): ${EXCLUDED_TABLES.join(', ')}`);
    console.log(`Public email addresses present in seed: ${report.emails.length === 0 ? 'none' : report.emails.join(', ')}`);
  } catch (error) {
    console.error(`Public seed export failed: ${(error as Error).message}`);
    process.exit(1);
  }
}
