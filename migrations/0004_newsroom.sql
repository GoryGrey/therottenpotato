-- Phase 4: the automated newsroom (discovery, not publication).
--
-- Reviewed mirror of NEWSROOM_SQL in src/lib/newsroom.ts. The application
-- applies the same statements idempotently through ensureNewsroomSchema(db), so
-- applying this file by hand is optional and cannot conflict with the runtime.
--
-- Three tables:
--   news_sources  the verified feed registry and its health
--   news_items    one row per discovered story, with its source URL and date
--   news_runs     one row per discovery cycle, for the operations overview
--
-- Nothing here publishes. A story becomes an article only when
-- buildDrafts() creates a row with status = 'draft', and an editor must approve
-- it through the normal editorial queue.

CREATE TABLE IF NOT EXISTS news_sources (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  feed_url TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'rss',
  permission_status TEXT NOT NULL DEFAULT 'rss_ok',
  reliability INTEGER NOT NULL DEFAULT 50,
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  last_fetch_at TEXT,
  last_status TEXT,
  last_http INTEGER,
  last_error TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  items_total INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS news_items (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  canonical_url TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  source_slug TEXT NOT NULL,
  source_name TEXT NOT NULL,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT 'daily_rot',
  dedupe_key TEXT NOT NULL,
  title_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  product_slug TEXT,
  article_id TEXT,
  raw_meta TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_status ON news_items(status, published_at);
CREATE INDEX IF NOT EXISTS idx_news_source ON news_items(source_slug, published_at);
CREATE INDEX IF NOT EXISTS idx_news_title ON news_items(title_hash);

CREATE TABLE IF NOT EXISTS news_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  sources_run INTEGER NOT NULL DEFAULT 0,
  items_found INTEGER NOT NULL DEFAULT 0,
  items_new INTEGER NOT NULL DEFAULT 0,
  items_duplicate INTEGER NOT NULL DEFAULT 0,
  items_queued INTEGER NOT NULL DEFAULT 0,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_news_runs_started ON news_runs(started_at);
