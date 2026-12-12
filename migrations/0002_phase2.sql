-- Phase 2: research pipeline.
--
-- SQLite has no `ADD COLUMN IF NOT EXISTS`, so the application applies the
-- ALTER statements at runtime (src/lib/schema.ts, ensurePhase2Schema) and
-- ignores the "duplicate column name" error on a database that already has
-- them. This file is the reviewed mirror: apply it by hand once if you are
-- preparing a database outside the application, and expect errors for columns
-- that already exist.
--
-- Conventions: ISO-8601 UTC timestamps, TEXT ids generated in application code.

-- Source health, retry scheduling, incremental cursors ----------------------

ALTER TABLE sources ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sources ADD COLUMN next_run_at TEXT;
ALTER TABLE sources ADD COLUMN last_error TEXT;
ALTER TABLE sources ADD COLUMN last_item_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ingestion_jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ingestion_jobs ADD COLUMN budget_ms INTEGER;
ALTER TABLE ingestion_jobs ADD COLUMN adapter TEXT;
ALTER TABLE ingestion_jobs ADD COLUMN items_skipped INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS ingestion_cursors (
  source_id TEXT PRIMARY KEY,
  cursor TEXT,
  updated_at TEXT NOT NULL
);

-- Detected releases. Written only when an adapter can state the version from
-- release metadata (GitHub tag, npm version). Never guessed from prose.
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

-- One row per sweep, so an operator can see why a run stopped.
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
