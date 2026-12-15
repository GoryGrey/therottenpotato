/**
 * Database schema. This module is the single source of truth: the runtime
 * creates it idempotently on first use (D1 has no migration daemon), and
 * scripts/export-schema.ts writes the same SQL to migrations/0001_init.sql.
 *
 * Conventions:
 *  - ids are TEXT UUIDs generated in application code (no reliance on rowid)
 *  - timestamps are ISO-8601 strings in UTC
 *  - json-ish columns are TEXT holding JSON
 *  - is_demo = 1 marks isolated demonstration rows. Public queries exclude
 *    them unless DEMO_MODE=1. See docs in ARCHITECTURE.md.
 */

import type { D1Database } from './d1';

export const SCHEMA_VERSION = 2;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  website TEXT,
  hq TEXT,
  founded_year INTEGER,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  parent_slug TEXT,
  description TEXT,
  scoring_profile TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  category_slug TEXT NOT NULL,
  family TEXT,
  version TEXT,
  status TEXT NOT NULL DEFAULT 'released',
  release_date TEXT,
  website TEXT,
  docs_url TEXT,
  summary TEXT,
  description TEXT,
  pricing_model TEXT NOT NULL DEFAULT 'unknown',
  price_cents INTEGER,
  price_currency TEXT DEFAULT 'USD',
  price_kind TEXT,
  price_period TEXT,
  price_verified_at TEXT,
  price_note TEXT,
  license TEXT,
  platforms TEXT,
  system_requirements TEXT,
  marketing_claims TEXT,
  limitations TEXT,
  known_issues TEXT,
  evaluation_scope TEXT NOT NULL DEFAULT 'not_tested',
  rating_status TEXT NOT NULL DEFAULT 'unrated',
  spudscore REAL,
  score_status TEXT NOT NULL DEFAULT 'unrated',
  score_confidence TEXT NOT NULL DEFAULT 'low',
  score_updated_at TEXT,
  last_verified_at TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_slug);
CREATE INDEX IF NOT EXISTS idx_products_company ON products(company_id);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products(featured);
CREATE INDEX IF NOT EXISTS idx_products_updated ON products(updated_at);
CREATE INDEX IF NOT EXISTS idx_products_score ON products(spudscore);

CREATE TABLE IF NOT EXISTS product_specs (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  spec_key TEXT NOT NULL,
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  unit TEXT,
  group_name TEXT NOT NULL DEFAULT 'General',
  source_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_specs_product ON product_specs(product_id);

CREATE TABLE IF NOT EXISTS pricing_history (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  price_cents INTEGER,
  currency TEXT NOT NULL DEFAULT 'USD',
  period TEXT,
  kind TEXT,
  recorded_at TEXT NOT NULL,
  source_url TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_pricing_product ON pricing_history(product_id, recorded_at);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  url TEXT,
  kind TEXT NOT NULL DEFAULT 'publication',
  reliability INTEGER NOT NULL DEFAULT 50,
  permission_status TEXT NOT NULL DEFAULT 'link_only',
  notes TEXT,
  endpoint TEXT,
  schedule TEXT,
  enabled INTEGER NOT NULL DEFAULT 0,
  last_checked_at TEXT,
  last_status TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  next_run_at TEXT,
  last_error TEXT,
  last_item_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
  publisher TEXT NOT NULL,
  author TEXT,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  published_at TEXT,
  score_raw REAL,
  score_scale REAL,
  score_pct REAL,
  excerpt TEXT,
  summary TEXT,
  verdict TEXT,
  version_note TEXT,
  coi_flag INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(product_id, url)
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status);

CREATE TABLE IF NOT EXISTS benchmarks (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  experiment_id TEXT,
  source_id TEXT,
  test_key TEXT NOT NULL,
  test_label TEXT NOT NULL,
  metric TEXT,
  value REAL NOT NULL,
  unit TEXT,
  config TEXT,
  verification TEXT NOT NULL DEFAULT 'third_party_reported',
  is_demo INTEGER NOT NULL DEFAULT 0,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bench_product ON benchmarks(product_id);

CREATE TABLE IF NOT EXISTS claim_checks (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  claim TEXT NOT NULL,
  claim_source_url TEXT,
  status TEXT NOT NULL DEFAULT 'insufficient_evidence',
  measured TEXT,
  evidence TEXT,
  evidence_source_url TEXT,
  checked_at TEXT,
  reviewer_note TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_claims_product ON claim_checks(product_id);

CREATE TABLE IF NOT EXISTS score_snapshots (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  methodology_version TEXT NOT NULL,
  overall REAL,
  reviewer REAL,
  community REAL,
  labs REAL,
  overall_status TEXT NOT NULL,
  reviewer_status TEXT NOT NULL,
  community_status TEXT NOT NULL,
  labs_status TEXT NOT NULL,
  confidence TEXT NOT NULL,
  sample_size INTEGER NOT NULL DEFAULT 0,
  details TEXT,
  computed_at TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_scores_product ON score_snapshots(product_id, computed_at);

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  dek TEXT,
  body_md TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT 'daily_rot',
  format TEXT NOT NULL DEFAULT 'news',
  author_name TEXT NOT NULL,
  author_role TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  hero_note TEXT,
  seo_title TEXT,
  seo_description TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  sponsored INTEGER NOT NULL DEFAULT 0,
  ai_assisted INTEGER NOT NULL DEFAULT 0,
  correction_note TEXT,
  published_at TEXT,
  scheduled_for TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status, published_at);
CREATE INDEX IF NOT EXISTS idx_articles_division ON articles(division, status);

CREATE TABLE IF NOT EXISTS article_products (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, product_id)
);

CREATE TABLE IF NOT EXISTS article_tags (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (article_id, tag)
);

CREATE TABLE IF NOT EXISTS article_revisions (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_md TEXT NOT NULL,
  editor TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  question TEXT,
  status TEXT NOT NULL DEFAULT 'complete',
  hardware TEXT,
  software TEXT,
  methodology TEXT,
  dataset TEXT,
  results TEXT,
  limitations TEXT,
  repro TEXT,
  artifacts TEXT,
  code_url TEXT,
  experiment_date TEXT,
  verification TEXT NOT NULL DEFAULT 'internal_verified',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS community_reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  ownership TEXT NOT NULL DEFAULT 'unspecified',
  usage_period TEXT,
  disclosure TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  moderation_note TEXT,
  helpful_yes INTEGER NOT NULL DEFAULT 0,
  helpful_no INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_community_product ON community_reviews(product_id, status);

CREATE TABLE IF NOT EXISTS community_votes (
  review_id TEXT NOT NULL REFERENCES community_reviews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (review_id, user_id)
);

CREATE TABLE IF NOT EXISTS saved_products (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS moderation_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  detail TEXT,
  reporter_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id TEXT PRIMARY KEY,
  source_id TEXT,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  dry_run INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  items_found INTEGER NOT NULL DEFAULT 0,
  items_created INTEGER NOT NULL DEFAULT 0,
  items_updated INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  log TEXT,
  triggered_by TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  budget_ms INTEGER,
  adapter TEXT,
  items_skipped INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_jobs_started ON ingestion_jobs(started_at);

CREATE TABLE IF NOT EXISTS ingestion_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES ingestion_jobs(id) ON DELETE CASCADE,
  external_id TEXT,
  title TEXT NOT NULL,
  url TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  product_slug TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_label TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS corrections (
  id TEXT PRIMARY KEY,
  article_id TEXT,
  product_id TEXT,
  summary TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL,
  published_at TEXT
);

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  alt TEXT,
  credit TEXT,
  kind TEXT NOT NULL DEFAULT 'image',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS company_evidence (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'reported',
  source_url TEXT,
  evidence_date TEXT,
  severity TEXT,
  response_note TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_evidence_company ON company_evidence(company_id);

CREATE TABLE IF NOT EXISTS product_versions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  released_at TEXT,
  source_url TEXT,
  detected_at TEXT NOT NULL,
  source_id TEXT,
  notes TEXT,
  UNIQUE(product_id, version, source_url)
);
CREATE INDEX IF NOT EXISTS idx_versions_product ON product_versions(product_id, released_at);

CREATE TABLE IF NOT EXISTS ingestion_cursors (
  source_id TEXT PRIMARY KEY,
  cursor TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ingestion_sweeps (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  dry_run INTEGER NOT NULL DEFAULT 0,
  sources_due INTEGER NOT NULL DEFAULT 0,
  sources_run INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running',
  budget_ms INTEGER,
  results TEXT,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_sweeps_started ON ingestion_sweeps(started_at);

CREATE TABLE IF NOT EXISTS hype_audits (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  headline TEXT NOT NULL,
  methodology_note TEXT,
  confidence TEXT NOT NULL DEFAULT 'low',
  gap REAL,
  claims_total INTEGER NOT NULL DEFAULT 0,
  claims_supported INTEGER NOT NULL DEFAULT 0,
  claims_contradicted INTEGER NOT NULL DEFAULT 0,
  computed_at TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0
);

-- Private manufacturer outreach workflow (v0.7.0). Never public, never seeded.
CREATE TABLE IF NOT EXISTS outreach_prospects (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  website TEXT,
  segment TEXT NOT NULL DEFAULT 'other' CHECK (segment IN ('budget_hardware', 'mini_pc', 'accessories', 'emerging_tech', 'other')),
  contact_name TEXT,
  contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'researching' CHECK (status IN ('researching', 'queued', 'contacted', 'replied', 'declined', 'unit_requested', 'unit_received', 'closed')),
  last_contacted_at TEXT,
  follow_up_at TEXT,
  disclosure_status TEXT NOT NULL DEFAULT 'not_discussed' CHECK (disclosure_status IN ('not_discussed', 'disclosed_no_consideration', 'disclosed_review_unit', 'declined_unit', 'not_applicable')),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outreach_status ON outreach_prospects(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_outreach_segment ON outreach_prospects(segment);
`;

/**
 * Phase 2 additions.
 *
 * SQLite has no `ADD COLUMN IF NOT EXISTS` and D1 has no migration daemon, so
 * the runtime creates the new tables and then applies each ALTER, ignoring the
 * "duplicate column name" error that a fresh database (or a second boot, or a
 * test run) raises. migrations/0002_phase2.sql is the reviewed mirror.
 */
export const PHASE2_SQL = `
CREATE TABLE IF NOT EXISTS product_versions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  released_at TEXT,
  source_url TEXT,
  detected_at TEXT NOT NULL,
  source_id TEXT,
  notes TEXT,
  UNIQUE(product_id, version, source_url)
);
CREATE INDEX IF NOT EXISTS idx_versions_product ON product_versions(product_id, released_at);

CREATE TABLE IF NOT EXISTS ingestion_cursors (
  source_id TEXT PRIMARY KEY,
  cursor TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ingestion_sweeps (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  dry_run INTEGER NOT NULL DEFAULT 0,
  sources_due INTEGER NOT NULL DEFAULT 0,
  sources_run INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running',
  budget_ms INTEGER,
  results TEXT,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_sweeps_started ON ingestion_sweeps(started_at);
`;

export const PHASE2_ALTERS: string[] = [
  "ALTER TABLE sources ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0",
  'ALTER TABLE sources ADD COLUMN next_run_at TEXT',
  'ALTER TABLE sources ADD COLUMN last_error TEXT',
  'ALTER TABLE sources ADD COLUMN last_item_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE ingestion_jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE ingestion_jobs ADD COLUMN budget_ms INTEGER',
  'ALTER TABLE ingestion_jobs ADD COLUMN adapter TEXT',
  'ALTER TABLE ingestion_jobs ADD COLUMN items_skipped INTEGER NOT NULL DEFAULT 0',
];

/**
 * Product media provenance.
 *
 * One row per image or asset that could be shown against a product. Nothing is
 * published until an editor approves the row, and approval is blocked while the
 * provenance record is incomplete (no source, no licence, no file). The table is
 * additive and is created by ensureMediaSchema() on first use.
 */
export const MEDIA_SQL = `
CREATE TABLE IF NOT EXISTS product_media (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'product_photo',
  source_url TEXT,
  source_org TEXT,
  source_title TEXT,
  license_name TEXT,
  license_url TEXT,
  attribution TEXT,
  acquired_at TEXT,
  verified_at TEXT,
  verified_by TEXT,
  verification_status TEXT NOT NULL DEFAULT 'candidate',
  verification_note TEXT,
  storage_key TEXT,
  external_url TEXT,
  width INTEGER,
  height INTEGER,
  format TEXT,
  bytes INTEGER,
  content_hash TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_product ON product_media(product_id, is_primary);
CREATE INDEX IF NOT EXISTS idx_media_status ON product_media(verification_status, created_at);
CREATE INDEX IF NOT EXISTS idx_media_hash ON product_media(content_hash);
`;

const mediaReady = new WeakMap<object, Promise<void>>();

/** Idempotent creation of the product_media table. Safe on every request. */
export function ensureMediaSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = mediaReady.get(key);
  if (existing) return existing;
  const promise = (async () => {
    const statements = MEDIA_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) {
      await db.prepare(statement).run();
    }
  })().catch((error) => {
    mediaReady.delete(key);
    throw error;
  });
  mediaReady.set(key, promise);
  return promise;
}

const phase2Ready = new WeakMap<object, Promise<void>>();

/**
 * Idempotent phase 2 schema bootstrap. Safe to call on every request; the work
 * happens once per database handle per isolate.
 */
export function ensurePhase2Schema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = phase2Ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // D1's exec() is not reliable for multi-statement SQL in Workers/workerd;
    // split into single prepared statements, as every other ensure* function does.
    const statements = PHASE2_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) {
      await db.prepare(statement).run();
    }
    for (const statement of PHASE2_ALTERS) {
      try {
        await db.prepare(statement).run();
      } catch (error) {
        const message = String((error as Error)?.message ?? error).toLowerCase();
        if (message.includes('duplicate column')) continue;
        throw error;
      }
    }
  })().catch((error) => {
    phase2Ready.delete(key);
    throw error;
  });
  phase2Ready.set(key, promise);
  return promise;
}


/**
 * Private manufacturer outreach workflow (v0.7.0).
 *
 * One row per company the owner or an editor is researching or contacting.
 * The table is private: there is no public query and no seed rows. The SQL is
 * also part of SCHEMA_SQL, so ensureSchema() creates it on existing databases;
 * ensureOutreachSchema() exists for tests and callers that need it explicitly.
 * migrations/0006_outreach.sql is the reviewed mirror.
 */
export const OUTREACH_SQL = `
CREATE TABLE IF NOT EXISTS outreach_prospects (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  website TEXT,
  segment TEXT NOT NULL DEFAULT 'other' CHECK (segment IN ('budget_hardware', 'mini_pc', 'accessories', 'emerging_tech', 'other')),
  contact_name TEXT,
  contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'researching' CHECK (status IN ('researching', 'queued', 'contacted', 'replied', 'declined', 'unit_requested', 'unit_received', 'closed')),
  last_contacted_at TEXT,
  follow_up_at TEXT,
  disclosure_status TEXT NOT NULL DEFAULT 'not_discussed' CHECK (disclosure_status IN ('not_discussed', 'disclosed_no_consideration', 'disclosed_review_unit', 'declined_unit', 'not_applicable')),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outreach_status ON outreach_prospects(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_outreach_segment ON outreach_prospects(segment);
`;

const outreachReady = new WeakMap<object, Promise<void>>();

/** Idempotent creation of the private outreach table. Safe on every call. */
export function ensureOutreachSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = outreachReady.get(key);
  if (existing) return existing;
  const promise = (async () => {
    const statements = OUTREACH_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) {
      await db.prepare(statement).run();
    }
  })().catch((error) => {
    outreachReady.delete(key);
    throw error;
  });
  outreachReady.set(key, promise);
  return promise;
}
