-- 0006_outreach.sql — private manufacturer outreach workflow (v0.7.0).
-- Mirrors OUTREACH_SQL in src/lib/schema.ts. The table is private: no public
-- query reads it and no contact details are seeded. Nothing here sends email.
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
