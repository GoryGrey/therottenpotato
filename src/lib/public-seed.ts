/**
 * Public-seed contract shared by the local exporter, the import script and the
 * hosted content-sync Worker endpoint.
 *
 * This module is pure (no Node or Bun imports) so it runs unchanged in Workers.
 * The local exporter in scripts/export-public-seed.ts keeps the SQL query text;
 * these constants are the allowlist used on both sides. A test checks that the
 * two definitions stay identical.
 */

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

export interface TableSpec {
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

export function isAllowedEmail(email: string): boolean {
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
  for (const { label, pattern } of SECRET_PATTERNS) {
    if (pattern.test(serialised)) findings.push(`possible secret in public seed: ${label}`);
  }
  return { emails: disallowed, findings: [...new Set(findings)] };
}
