-- 0005: independent review harvest and score verification.
-- Mirrors ensureReviewHarvestSchema() in src/lib/review-harvest.ts.
-- Additive only. Nothing here changes an existing table.

CREATE TABLE IF NOT EXISTS review_candidates (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  publisher TEXT NOT NULL,
  source_id TEXT,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  published_at TEXT,
  score_raw REAL,
  score_scale REAL,
  score_pct REAL,
  excerpt TEXT,
  version_note TEXT,
  discovered_via TEXT NOT NULL DEFAULT 'manual',
  source_feed_url TEXT,
  http_status INTEGER,
  evidence_json TEXT,
  status TEXT NOT NULL DEFAULT 'candidate',
  reject_reason TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  UNIQUE(product_id, url)
);
CREATE INDEX IF NOT EXISTS idx_candidates_status ON review_candidates(status, created_at);
CREATE INDEX IF NOT EXISTS idx_candidates_product ON review_candidates(product_id);

CREATE TABLE IF NOT EXISTS score_verifications (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  spudscore_before REAL,
  spudscore_after REAL,
  computed_at TEXT NOT NULL,
  accepted_count INTEGER NOT NULL DEFAULT 0,
  counted_count INTEGER NOT NULL DEFAULT 0,
  coi_excluded INTEGER NOT NULL DEFAULT 0,
  newest_review_date TEXT,
  verdict TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verifications_product ON score_verifications(product_id, created_at);
