-- Phase 3: product media provenance.
--
-- Reviewed mirror of MEDIA_SQL in src/lib/schema.ts. The application applies the
-- same statements idempotently through ensureMediaSchema(db), so applying this
-- file by hand is optional and cannot conflict with the runtime boot.
--
-- One row per asset (photograph, logo, screenshot, diagram, editorial
-- illustration or placeholder) that may be shown against a product. A row is
-- published only when verification_status = 'approved'. Nothing here is
-- downloaded automatically: discovery records candidate sources for a human to
-- check. See docs/MEDIA_PROVENANCE.md.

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
