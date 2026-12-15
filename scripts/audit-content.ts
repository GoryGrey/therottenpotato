/**
 * Content integrity audit — read-only.
 *
 *   bun run scripts/audit-content.ts            table + JSON summary
 *   bun run scripts/audit-content.ts --json     JSON only
 *   DB_PATH=.data/other.db bun run scripts/audit-content.ts
 *
 * This script never writes to the database. It opens the local SQLite file with
 * `readonly: true` and answers one question: would anything shown to a reader be
 * misleading? Hard integrity failures exit 1. Warnings and observations exit 0.
 *
 * The local database is the same file the dev server uses
 * (scripts/dev.ts -> DB_PATH ?? '.data/rottenpotato.db').
 */

import { Database } from 'bun:sqlite';
import { SERIES } from '../src/lib/series';
import { evaluateEditorialGate } from '../src/lib/editorial-gate';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

type Row = Record<string, unknown>;
type Severity = 'fail' | 'warn' | 'info';

interface Finding {
  id: string;
  area: string;
  severity: Severity;
  count: number;
  summary: string;
  samples: string[];
}

interface Metric {
  area: string;
  check: string;
  count: number;
  status: string;
}

const args = process.argv.slice(2);
const jsonOnly = args.includes('--json');
const dbArg = args.find((arg) => arg.startsWith('--db='));
const dbPath = dbArg ? dbArg.slice('--db='.length) : (process.env.DB_PATH ?? '.data/rottenpotato.db');

if (!existsSync(dbPath)) {
  console.error(`Content audit: database not found at ${dbPath}`);
  console.error('Nothing was checked. Seed or point DB_PATH at a database, then run again.');
  process.exit(2);
}

let db: Database;
try {
  db = new Database(dbPath, { readonly: true });
} catch (error) {
  console.error(`Content audit: cannot open ${dbPath} read-only: ${String(error)}`);
  process.exit(2);
}

const generatedAt = new Date().toISOString();
const metrics: Metric[] = [];
const findings: Finding[] = [];

function hasTable(name: string): boolean {
  const row = db
    .query("SELECT 1 AS ok FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?")
    .get(name) as Row | null;
  return Boolean(row);
}

function rows(sql: string, params: unknown[] = []): Row[] {
  return db.query(sql).all(...(params as never[])) as Row[];
}

function one(sql: string, params: unknown[] = []): Row {
  return (db.query(sql).get(...(params as never[])) as Row | null) ?? {};
}

function num(sql: string, params: unknown[] = []): number {
  return Number(one(sql, params).c ?? 0);
}

function text(value: unknown): string {
  return String(value ?? '');
}


function hasColumn(table: string, column: string): boolean {
  if (!hasTable(table)) return false;
  try {
    return (db.query(`PRAGMA table_info(${table})`).all() as Row[]).some((row) => text(row.name) === column);
  } catch {
    return false;
  }
}

function metric(area: string, check: string, count: number, status: 'info' | 'ok' | 'warn' | 'fail' = 'info'): void {
  metrics.push({ area, check, count, status });
}

function finding(
  id: string,
  area: string,
  severity: Severity,
  count: number,
  summary: string,
  sampleRows: Row[] = [],
  key = 'id',
): void {
  if (count <= 0) return;
  findings.push({
    id,
    area,
    severity,
    count,
    summary,
    samples: sampleRows.slice(0, 10).map((row) => text(row[key] ?? Object.values(row)[0] ?? '')).filter(Boolean),
  });
}

// ---------------------------------------------------------------------------
// Static source scan: media, image references
// ---------------------------------------------------------------------------

function walk(dir: string, accept: (file: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, accept));
    else if (accept(full)) out.push(full.split('\\').join('/'));
  }
  return out;
}

const codeFiles = [...walk('src', (file) => file.endsWith('.ts')), ...walk('public/css', (file) => file.endsWith('.css'))];
const codeText = new Map<string, string>();
for (const file of codeFiles) {
  try {
    codeText.set(file, readFileSync(file, 'utf8'));
  } catch {
    /* unreadable file is skipped, not invented */
  }
}
const allCode = [...codeText.values()].join('\n');

const imageFiles = [
  ...walk('public/img/preview', (file) => /\.(webp|png|jpe?g|avif|gif)$/i.test(file)),
  ...walk('public/img/editorial', (file) => /\.(webp|png|jpe?g|avif|gif)$/i.test(file)),
];

/** IMG key -> absolute asset path, read from the design data file. */
const imgKeys = new Map<string, string>();
const sharedText = codeText.get('src/preview/shared.ts') ?? '';
for (const match of sharedText.matchAll(/(\w+):\s*'(\/img\/[^']+)'/g)) {
  const [, key, path] = match;
  if (key && path) imgKeys.set(key, path);
}

/**
 * Is a media path presented as imagery for a specific commercial product?
 *
 * The test is the productImage() mapper, not any use: an illustration in an
 * editorial card is allowed, the same file standing in for a named GPU is not.
 */
function productImageUsage(path: string): { usedAsProduct: boolean; how: string[] } {
  const how: string[] = [];
  const keys = [...imgKeys.entries()].filter(([, value]) => value === path).map(([key]) => key);
  const start = sharedText.indexOf('export function productImage');
  const body = start >= 0 ? sharedText.slice(start, start + 1600) : '';
  const inProductImage = keys.some((key) => body.includes(`IMG.${key}`)) || (start >= 0 && body.includes(path));
  if (inProductImage) {
    const callers = [...codeText.entries()]
      .filter(([file, content]) => !file.endsWith('src/preview/shared.ts') && content.includes('productImage('))
      .map(([file]) => file);
    if (callers.length > 0) how.push(`returned by productImage(); used in ${callers.join(', ')}`);
    else how.push('returned by productImage()');
  }
  // A literal path inside a product page or product-card template also counts.
  const productTemplates = new Set([
    'src/preview/ref/product.ts',
    'src/preview/ref/parts.ts',
    'src/routes/product.ts',
    'src/views/product.ts',
  ]);
  for (const [file, content] of codeText) {
    if (productTemplates.has(file) && content.includes(path)) {
      how.push(`${file} (literal path in a product template)`);
    }
  }
  return { usedAsProduct: how.length > 0, how };
}

const mediaRows: { path: string; bytes: number; kind: string; usage: string[] }[] = [];
const misusedMedia: Row[] = [];

for (const file of imageFiles) {
  const publicPath = file.replace(/^public/, '');
  const bytes = statSync(file).size;
  const kind = file.includes('/preview/')
    ? 'generated product representation'
    : /mascot|lead-|cat-/.test(file)
      ? 'generated editorial illustration'
      : 'texture / diagram';
  const usage = productImageUsage(publicPath);
  mediaRows.push({ path: publicPath, bytes, kind, usage: usage.how });
  if (usage.usedAsProduct) {
    misusedMedia.push({
      id: publicPath,
      detail: usage.how.join(' | '),
      kind,
      bytes: `${Math.round(bytes / 1024)} KB`,
    });
  }
}

finding(
  'media.generated_image_as_product',
  'media',
  'fail',
  misusedMedia.length,
  'Generated illustrations are used as imagery for a specific commercial product. The brand rules forbid this.',
  misusedMedia,
);

metric('media', 'Files under public/img/preview + public/img/editorial', imageFiles.length);
metric('media', 'Generated product representations on disk', mediaRows.filter((row) => row.kind === 'generated product representation').length);
metric('media', 'Files used as product imagery', misusedMedia.length, misusedMedia.length ? 'fail' : 'ok');

// Approved product media must still carry the provenance an editor claimed.
// A row that lost its source, licence or file would publish an unverifiable image.
try {
  const approved = db
    .query(
      `SELECT id, product_id, source_url, license_name, attribution, storage_key, external_url
       FROM product_media WHERE verification_status = 'approved'`,
    )
    .all() as Row[];
  const weak = approved.filter(
    (row) =>
      !row.source_url ||
      !row.license_name ||
      (!row.storage_key && !row.external_url),
  );
  finding(
    'media.approved_without_provenance',
    'media',
    'fail',
    weak.length,
    'An approved product image no longer has a source, a licence or a file.',
    weak,
  );
  metric('media', 'Approved product media records', approved.length);
  metric('media', 'Approved media missing provenance', weak.length, weak.length ? 'fail' : 'ok');
} catch {
  metric('media', 'Approved product media records', 0, 'info');
}

// Referenced-but-missing static image paths (literal strings only, no ${} templates).
const referencedImages = new Set<string>();
for (const content of codeText.values()) {
  for (const match of content.matchAll(/\/(?:img|og)\/[A-Za-z0-9._/@-]+\.(?:svg|webp|png|jpe?g|gif|avif)/g)) {
    if (!match[0].includes('${')) referencedImages.add(match[0]);
  }
}
const missingImages = [...referencedImages].filter((path) => !existsSync(`public${path}`));
finding(
  'media.referenced_but_missing',
  'media',
  'warn',
  missingImages.length,
  'Code references image files that do not exist in public/. A broken image or a silent fallback is visible to readers.',
  missingImages.map((path) => ({ id: path })),
);
metric('media', 'Distinct literal image references in code', referencedImages.size);

const brandMasterFiles = walk('public/img/brand', (file) => /\.(webp|png|jpe?g|gif|avif)$/i.test(file)).filter((file) => statSync(file).size > 200 * 1024);
metric('media', 'Brand master files (documented in the mascot manifest; excluded from the unused-image check)', brandMasterFiles.length);
const largeUnreferenced = walk('public/img', (file) => /\.(webp|png|jpe?g|gif|avif)$/i.test(file))
  .filter((file) => !file.startsWith('public/img/brand/'))
  .filter((file) => statSync(file).size > 200 * 1024)
  .filter((file) => {
    const base = file.split('/').pop() as string;
    return !allCode.includes(base);
  });
finding(
  'media.large_unreferenced',
  'media',
  'warn',
  largeUnreferenced.length,
  'Image files over 200 KB that no source or stylesheet references. They cost repository and hosting space without being used.',
  largeUnreferenced.map((file) => ({ id: file })),
);

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const productCount = (where = '1 = 1', params: unknown[] = []): number =>
  num(`SELECT COUNT(*) AS c FROM products p WHERE ${where}`, params);

/** Review that the published methodology would count. */
const COUNTED_REVIEW = `r.status = 'accepted' AND r.coi_flag = 0 AND r.score_pct IS NOT NULL
  AND r.score_pct BETWEEN 0 AND 100 AND r.is_demo = p.is_demo`;

metric('products', 'Product records', productCount());
metric('products', 'Real product records (is_demo = 0)', productCount('p.is_demo = 0'));
metric('products', 'Demo product fixtures (is_demo = 1)', productCount('p.is_demo = 1'));
metric('products', 'Rated', productCount("p.score_status = 'rated'"));
metric('products', 'Provisional', productCount("p.score_status = 'provisional'"));
metric('products', 'Unrated', productCount("p.score_status = 'unrated'"));

const ratedWithoutScore = rows(
  "SELECT id, slug, spudscore, score_status FROM products p WHERE p.score_status = 'rated' AND (p.spudscore IS NULL OR p.spudscore < 1)",
);
finding(
  'products.rated_without_score',
  'products',
  'fail',
  ratedWithoutScore.length,
  "score_status is 'rated' but the stored SpudScore is missing or below 1. The badge and the number disagree.",
  ratedWithoutScore,
  'slug',
);

const ratedNoReview = rows(
  `SELECT p.id, p.slug, p.spudscore FROM products p
   WHERE p.score_status = 'rated' AND p.is_demo = 0
     AND (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND ${COUNTED_REVIEW}) = 0`,
);
finding(
  'products.rated_without_evidence',
  'products',
  'fail',
  ratedNoReview.length,
  'A real product carries a rated score with no accepted, conflict-free, numeric review behind it.',
  ratedNoReview,
  'slug',
);

const scoredWithoutAnyReview = rows(
  `SELECT p.slug, p.spudscore, p.score_status FROM products p
   WHERE p.spudscore IS NOT NULL AND p.score_status != 'unrated'
     AND (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.status = 'accepted' AND r.is_demo = p.is_demo) = 0`,
);
finding(
  'scores.score_without_evidence',
  'scores',
  'fail',
  scoredWithoutAnyReview.length,
  'A published score has no accepted review of any kind on file.',
  scoredWithoutAnyReview,
  'slug',
);

const statusContradiction = rows(
  `SELECT slug, spudscore, score_status FROM products p
   WHERE (p.spudscore IS NOT NULL AND p.score_status = 'unrated')
      OR (p.spudscore IS NULL AND p.score_status IN ('rated', 'provisional'))`,
);
finding(
  'products.status_contradiction',
  'products',
  'fail',
  statusContradiction.length,
  'Score value and score status contradict each other (a number shown as unrated, or a status without a number).',
  statusContradiction,
  'slug',
);

const outOfRangeScores = rows('SELECT slug, spudscore FROM products p WHERE p.spudscore IS NOT NULL AND (p.spudscore < 0 OR p.spudscore > 100)');
finding('products.score_out_of_range', 'products', 'fail', outOfRangeScores.length, 'Stored SpudScore outside 0–100.', outOfRangeScores, 'slug');

const ratedThin = rows(
  `SELECT p.slug, p.score_confidence,
     (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND ${COUNTED_REVIEW}) AS counted
   FROM products p
   WHERE p.score_status = 'rated'
     AND (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND ${COUNTED_REVIEW}) < 3`,
);
finding(
  'products.rated_below_threshold',
  'products',
  'fail',
  ratedThin.length,
  'A rated score counts fewer than the three independent reviews the published methodology requires.',
  ratedThin,
  'slug',
);

const highConfidenceThin = rows(
  `SELECT p.slug, p.score_confidence, s.sample_size FROM products p
   LEFT JOIN score_snapshots s ON s.id = (SELECT id FROM score_snapshots WHERE product_id = p.id ORDER BY computed_at DESC LIMIT 1)
   WHERE p.score_confidence = 'high' AND COALESCE(s.sample_size, 0) < 3`,
);
finding(
  'scores.high_confidence_thin_evidence',
  'scores',
  'fail',
  highConfidenceThin.length,
  "Confidence 'high' with fewer than three counted reviews. Confidence must not outrun the evidence.",
  highConfidenceThin,
  'slug',
);

const priceUnverified = rows(
  'SELECT slug, price_cents, price_verified_at FROM products p WHERE p.price_cents IS NOT NULL AND p.price_verified_at IS NULL',
);
finding(
  'products.price_without_verification_date',
  'products',
  'warn',
  priceUnverified.length,
  'A price is displayed without a date at which it was checked. Readers cannot tell how old it is.',
  priceUnverified,
  'slug',
);

const stalePrices = rows(
  `SELECT slug, price_verified_at FROM products p
   WHERE p.price_cents IS NOT NULL AND p.price_verified_at IS NOT NULL
     AND datetime(p.price_verified_at) < datetime('now', '-365 days')`,
);
finding(
  'products.price_stale',
  'products',
  'warn',
  stalePrices.length,
  'Price last verified more than 365 days ago.',
  stalePrices,
  'slug',
);

const missingCompany = rows("SELECT slug FROM products p WHERE p.is_demo = 0 AND p.company_id IS NULL");
finding('products.missing_company', 'products', 'warn', missingCompany.length, 'Real product with no maker linked. The page will print "Independent".', missingCompany, 'slug');

const missingRelease = rows("SELECT slug FROM products p WHERE p.is_demo = 0 AND p.release_date IS NULL");
finding('products.missing_release_date', 'products', 'warn', missingRelease.length, 'Real product with no recorded release date.', missingRelease, 'slug');

const duplicateSlugs = rows('SELECT slug, COUNT(*) AS n FROM products p GROUP BY p.slug HAVING n > 1');
finding('products.duplicate_slug', 'products', 'fail', duplicateSlugs.length, 'Two product records share a slug.', duplicateSlugs, 'slug');

const duplicateNames = rows(
  'SELECT lower(name) AS name, COUNT(*) AS n, GROUP_CONCAT(slug) AS slugs FROM products p GROUP BY lower(p.name) HAVING n > 1',
);
finding(
  'products.duplicate_name',
  'products',
  'warn',
  duplicateNames.length,
  'Two product records share a name (possible variant recorded twice).',
  duplicateNames,
  'name',
);

const staleScores = rows(
  `SELECT p.slug, p.score_updated_at,
     (SELECT MAX(r.published_at) FROM reviews r
      WHERE r.product_id = p.id AND r.status = 'accepted' AND r.is_demo = p.is_demo) AS newest_review
   FROM products p
   WHERE p.spudscore IS NOT NULL AND p.score_updated_at IS NOT NULL
     AND (SELECT MAX(r.published_at) FROM reviews r
          WHERE r.product_id = p.id AND r.status = 'accepted' AND r.is_demo = p.is_demo) > p.score_updated_at`,
);
finding(
  'scores.stale_after_new_review',
  'scores',
  'warn',
  staleScores.length,
  'A new accepted review was published after the stored score was last recomputed.',
  staleScores,
  'slug',
);

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

metric('reviews', 'All review rows', num('SELECT COUNT(*) AS c FROM reviews'));

const acceptedNoUrl = rows("SELECT id, product_id, publisher FROM reviews r WHERE r.status = 'accepted' AND (r.url IS NULL OR trim(r.url) = '')");
finding('reviews.accepted_without_url', 'reviews', 'fail', acceptedNoUrl.length, 'An accepted review has no source link, so nobody can check it.', acceptedNoUrl);

const acceptedNoDate = rows("SELECT id, product_id, publisher FROM reviews r WHERE r.status = 'accepted' AND (r.published_at IS NULL OR trim(r.published_at) = '')");
finding('reviews.accepted_without_date', 'reviews', 'fail', acceptedNoDate.length, 'An accepted review has no publication date. Recency weighting cannot be reproduced.', acceptedNoDate);

const scoreOutOfRange = rows(
  "SELECT id, product_id, score_pct FROM reviews r WHERE r.score_pct IS NOT NULL AND (r.score_pct < 0 OR r.score_pct > 100)",
);
finding('reviews.score_pct_out_of_range', 'reviews', 'fail', scoreOutOfRange.length, 'Normalised review score outside 0–100.', scoreOutOfRange);

const rawExceedsScale = rows(
  "SELECT id, product_id, score_raw, score_scale FROM reviews r WHERE r.score_raw IS NOT NULL AND r.score_scale IS NOT NULL AND (r.score_raw < 0 OR r.score_raw > r.score_scale)",
);
finding('reviews.raw_score_exceeds_scale', 'reviews', 'fail', rawExceedsScale.length, 'Raw publisher score is larger than its own scale.', rawExceedsScale);

const acceptedNoScore = rows("SELECT id, product_id, publisher FROM reviews r WHERE r.status = 'accepted' AND r.score_pct IS NULL");
finding(
  'reviews.accepted_without_numeric_score',
  'reviews',
  'warn',
  acceptedNoScore.length,
  'Accepted review with no comparable score. It is listed on the page but cannot count.',
  acceptedNoScore,
);

const duplicateReviewUrls = rows(
  `SELECT product_id, lower(trim(url)) AS url, COUNT(*) AS n FROM reviews r
   WHERE r.url IS NOT NULL GROUP BY product_id, lower(trim(url)) HAVING n > 1`,
);
finding(
  'reviews.duplicate_source_url',
  'reviews',
  'fail',
  duplicateReviewUrls.length,
  'The same review URL appears twice for one product (duplicate coverage would double-count).',
  duplicateReviewUrls,
  'url',
);

const coiCounted: Row[] = [];
for (const snapshot of rows('SELECT product_id, details FROM score_snapshots s WHERE s.id = (SELECT id FROM score_snapshots WHERE product_id = s.product_id ORDER BY computed_at DESC LIMIT 1)')) {
  const productId = text(snapshot.product_id);
  let details: { reviewer?: { included?: { sourceId?: string | null }[] } };
  try {
    details = JSON.parse(text(snapshot.details)) as typeof details;
  } catch {
    continue;
  }
  const included = new Set((details.reviewer?.included ?? []).map((item) => text(item.sourceId)).filter(Boolean));
  if (included.size === 0) continue;
  for (const review of rows("SELECT source_id, id FROM reviews r WHERE r.product_id = ? AND r.coi_flag = 1 AND r.status = 'accepted'", [productId])) {
    if (included.has(text(review.source_id))) coiCounted.push({ id: productId, detail: text(review.id) });
  }
}
finding(
  'scores.conflicted_review_counted',
  'scores',
  'fail',
  coiCounted.length,
  'A review with a disclosed conflict of interest appears in the stored score calculation. The methodology excludes these.',
  coiCounted,
  'id',
);

// ---------------------------------------------------------------------------
// Score snapshots
// ---------------------------------------------------------------------------

if (hasTable('score_snapshots')) {
  metric('scores', 'Score snapshots', num('SELECT COUNT(*) AS c FROM score_snapshots'));

  const drift = rows(
    `SELECT p.slug, p.spudscore, s.overall FROM products p
     JOIN score_snapshots s ON s.id = (SELECT id FROM score_snapshots WHERE product_id = p.id ORDER BY computed_at DESC LIMIT 1)
     WHERE p.spudscore IS NOT NULL AND (s.overall IS NULL OR ABS(s.overall - p.spudscore) > 0.05)`,
  );
  finding(
    'scores.snapshot_drift',
    'scores',
    'warn',
    drift.length,
    'The product row and its newest score snapshot disagree. One of them is stale.',
    drift,
    'slug',
  );

  const noSnapshot = rows(
    'SELECT p.slug FROM products p WHERE p.spudscore IS NOT NULL AND NOT EXISTS (SELECT 1 FROM score_snapshots s WHERE s.product_id = p.id)',
  );
  finding('scores.score_without_snapshot', 'scores', 'warn', noSnapshot.length, 'A score is published with no calculation record, so the methodology cannot be audited.', noSnapshot, 'slug');

  const snapshotStale = rows(
    `SELECT p.slug, s.computed_at,
       (SELECT MAX(r.published_at) FROM reviews r WHERE r.product_id = p.id AND r.status = 'accepted' AND r.is_demo = p.is_demo) AS newest_review
     FROM products p
     JOIN score_snapshots s ON s.id = (SELECT id FROM score_snapshots WHERE product_id = p.id ORDER BY computed_at DESC LIMIT 1)
     WHERE p.spudscore IS NOT NULL
       AND (SELECT MAX(r.published_at) FROM reviews r WHERE r.product_id = p.id AND r.status = 'accepted' AND r.is_demo = p.is_demo) > s.computed_at`,
  );
  finding('scores.snapshot_predates_evidence', 'scores', 'warn', snapshotStale.length, 'The newest snapshot was computed before the newest accepted review existed.', snapshotStale, 'slug');
}

// ---------------------------------------------------------------------------
// Demo isolation
// ---------------------------------------------------------------------------

const demoProducts = num('SELECT COUNT(*) AS c FROM products WHERE is_demo = 1');
const demoReviews = num('SELECT COUNT(*) AS c FROM reviews WHERE is_demo = 1');
const demoArticles = num('SELECT COUNT(*) AS c FROM articles WHERE is_demo = 1');
metric('demo', 'Demo products', demoProducts);
metric('demo', 'Demo reviews', demoReviews);
metric('demo', 'Demo articles', demoArticles);

const demoPublished = rows("SELECT slug, title FROM articles WHERE is_demo = 1 AND status = 'published'");
finding(
  'demo.article_published',
  'demo',
  'fail',
  demoPublished.length,
  'A fixture article is marked published. Demonstration articles must never be published content.',
  demoPublished,
  'slug',
);

const demoScored = rows("SELECT slug, spudscore FROM products WHERE is_demo = 1 AND score_status != 'unrated'");
finding('demo.scored_product', 'demo', 'fail', demoScored.length, 'A demo fixture product carries a public score status.', demoScored, 'slug');

const demoCrossLinks = rows(
  `SELECT 'reviews' AS src, r.id FROM reviews r JOIN products p ON p.id = r.product_id WHERE p.is_demo = 1 AND r.is_demo = 0
   UNION ALL SELECT 'benchmarks', b.id FROM benchmarks b JOIN products p ON p.id = b.product_id WHERE p.is_demo = 1 AND b.is_demo = 0
   UNION ALL SELECT 'community_reviews', c.id FROM community_reviews c JOIN products p ON p.id = c.product_id WHERE p.is_demo = 1 AND c.is_demo = 0
   UNION ALL SELECT 'article_products', ap.article_id FROM article_products ap
     JOIN products p ON p.id = ap.product_id JOIN articles a ON a.id = ap.article_id
     WHERE p.is_demo = 1 AND a.is_demo = 0`,
);
finding(
  'demo.cross_linked_into_real_records',
  'demo',
  'fail',
  demoCrossLinks.length,
  'A non-demo record points at a demo fixture product. Fixture data can leak into production views this way.',
  demoCrossLinks,
);

const repoFiltersDemo = (codeText.get('src/lib/repo.ts') ?? '').includes('p.is_demo = 0');
const publicListsDemo = [...codeText.entries()].some(
  ([file, content]) =>
    /^src\/(routes|views)\//.test(file) &&
    !/^src\/(routes|views)\/(admin|queue)/.test(file) &&
    /demo:\s*true/.test(content),
);
finding(
  'demo.production_query_filter',
  'demo',
  'fail',
  !repoFiltersDemo || publicListsDemo ? 1 : 0,
  repoFiltersDemo
    ? 'A public page or query asks for demo rows (demo: true) outside the admin area.'
    : 'src/lib/repo.ts no longer filters `is_demo = 0` in product queries. Fixtures can reach production.',
  [{ id: `${repoFiltersDemo ? 'public-demo-flag' : 'missing-filter'}` }],
);

metric('demo', 'DEMO_MODE at audit time', process.env.DEMO_MODE === '1' ? 1 : 0);

// ---------------------------------------------------------------------------
// Editorial
// ---------------------------------------------------------------------------

if (hasTable('articles')) {
  metric('editorial', 'Article records', num('SELECT COUNT(*) AS c FROM articles'));
  metric('editorial', 'Published articles', num("SELECT COUNT(*) AS c FROM articles WHERE status = 'published'"));

  const emptyBody = rows("SELECT slug, title FROM articles WHERE status = 'published' AND trim(body_md) = ''");
  finding('editorial.published_empty_body', 'editorial', 'fail', emptyBody.length, 'A published article has an empty body.', emptyBody, 'slug');

  const jsonDek = rows("SELECT slug, dek FROM articles WHERE dek LIKE '[%'");
  const jsonDekBad = jsonDek.filter((row) => {
    try {
      return Array.isArray(JSON.parse(text(row.dek)));
    } catch {
      return false;
    }
  });
  finding(
    'editorial.dek_is_json_array',
    'editorial',
    'warn',
    jsonDekBad.length,
    'The standfirst is a JSON array from a data import, so the page prints raw brackets.',
    jsonDekBad,
    'slug',
  );

  const futureDated = rows("SELECT slug, published_at FROM articles WHERE status = 'published' AND published_at > ?", [generatedAt]);
  finding('editorial.published_in_future', 'editorial', 'fail', futureDated.length, 'An article is published with a future date.', futureDated, 'slug');

  const missingDates = rows("SELECT slug FROM articles WHERE status = 'published' AND published_at IS NULL");
  finding('editorial.published_without_date', 'editorial', 'fail', missingDates.length, 'A published article has no publication date.', missingDates, 'slug');

  const noSources = rows(
    `SELECT slug, division FROM articles
     WHERE status = 'published' AND division IN ('daily_rot', 'deep_fried', 'labs')
       AND body_md NOT LIKE '%http://%' AND body_md NOT LIKE '%https://%'`,
  );
  finding(
    'editorial.no_source_links',
    'editorial',
    'warn',
    noSources.length,
    'A published news, investigation or labs article cites no external source link.',
    noSources,
    'slug',
  );

  const demonstrationByline = rows("SELECT slug FROM articles WHERE author_role LIKE '%demo%' OR author_name LIKE '%demo%'");
  finding('editorial.demo_byline', 'editorial', 'warn', demonstrationByline.length, 'A byline names a demonstration fixture.', demonstrationByline, 'slug');

  // Editorial quality gate on every published article (editorial-gate-1.0.0).
  if (
    hasColumn('articles', 'angle') &&
    hasColumn('articles', 'voice_status') &&
    hasColumn('articles', 'fact_check_status')
  ) {
    const publishedGateRows = rows(
      `SELECT slug, title, dek, body_md, division, angle, voice_status, fact_check_status, ai_assisted
         FROM articles WHERE status = 'published' AND is_demo = 0`,
    );
    const gateFailed: { id: string; rules: string }[] = [];
    for (const row of publishedGateRows) {
      const aiAssisted = Number(row.ai_assisted ?? 0) === 1;
      const gate = evaluateEditorialGate({
        slug: text(row.slug),
        title: text(row.title),
        dek: text(row.dek),
        body: text(row.body_md),
        division: text(row.division) as 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs',
        angle: text(row.angle),
        aiAssisted,
        origin: aiAssisted ? 'automated' : 'human',
        factCheckedBy: text(row.fact_check_status) === 'verified' ? 'recorded' : null,
        reviewedBy: text(row.voice_status) === 'passed' ? 'recorded' : null,
        reviewRecord: 'recorded at publication',
      });
      if (!gate.ok) {
        gateFailed.push({
          id: text(row.slug),
          rules: gate.errors.map((issue) => issue.rule).slice(0, 3).join(', '),
        });
      }
    }
    metric('editorial', 'Published articles passing the editorial quality gate', publishedGateRows.length - gateFailed.length, gateFailed.length === 0 ? 'ok' : 'fail');
    finding(
      'editorial.gate_failed',
      'editorial',
      'fail',
      gateFailed.length,
      'A published article fails the editorial quality gate (structure, sources, voice or human sign-off).',
      gateFailed,
      'rules',
    );
    const aiUnreviewed = rows(
      `SELECT slug FROM articles a
        WHERE a.status = 'published' AND a.is_demo = 0 AND a.ai_assisted = 1
          AND (COALESCE(a.voice_status, '') <> 'passed' OR COALESCE(a.fact_check_status, '') <> 'verified'
               OR NOT EXISTS (SELECT 1 FROM article_revisions v WHERE v.article_id = a.id
                              AND lower(v.editor) NOT LIKE '%newsroom%' AND lower(v.editor) NOT LIKE '%automated%'))`,
    );
    metric('editorial', 'AI-assisted published articles with human review evidence', publishedGateRows.filter((row) => Number(row.ai_assisted ?? 0) === 1).length - aiUnreviewed.length);
    finding(
      'editorial.ai_published_without_human_review',
      'editorial',
      'fail',
      aiUnreviewed.length,
      'An AI-assisted published article has no passed voice check, verified fact check and human editor revision.',
      aiUnreviewed,
      'slug',
    );
  }
}

// ---------------------------------------------------------------------------
// Source links
// ---------------------------------------------------------------------------

const externalLinks: string[] = [];
const collect = (value: unknown): void => {
  for (const match of text(value).matchAll(/https?:\/\/[^\s)"'<>]+/g)) externalLinks.push(match[0]);
};
for (const row of rows("SELECT url FROM reviews")) collect(row.url);
for (const row of rows('SELECT claim_source_url, evidence_source_url FROM claim_checks')) {
  collect(row.claim_source_url);
  collect(row.evidence_source_url);
}
for (const row of rows('SELECT website, docs_url FROM products')) {
  collect(row.website);
  collect(row.docs_url);
}
for (const row of rows('SELECT url FROM sources')) collect(row.url);
for (const row of rows('SELECT body_md FROM articles')) collect(row.body_md);

const httpLinks = externalLinks.filter((url) => url.startsWith('http://'));
const placeholderHost = (url: string): boolean => {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!host) return false;
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '127.0.0.1' ||
    host === 'test' ||
    host.endsWith('.test') ||
    /(^|\.)example\.(com|invalid|org|net)$/.test(host)
  );
};
const placeholderLinks = externalLinks.filter(placeholderHost);
metric('links', 'External http(s) links in product, review, claim, source and article records', externalLinks.length);
finding(
  'links.not_https',
  'links',
  'warn',
  httpLinks.length,
  'Outbound source links served over plain HTTP. A review platform should link over HTTPS.',
  [...new Set(httpLinks)].map((url) => ({ id: url })),
);
finding(
  'links.placeholder_host',
  'links',
  'fail',
  [...new Set(placeholderLinks)].filter((url) => !url.includes('example.invalid') && !url.includes('example.com')).length,
  'A live record links to a placeholder host (localhost, 127.0.0.1 or .test). That is not a checkable source.',
  [...new Set(placeholderLinks)].map((url) => ({ id: url })),
);
metric('links', 'Placeholder/example links (including labelled demo fixtures)', new Set(placeholderLinks).size, placeholderLinks.length ? 'warn' : 'ok');


// ---------------------------------------------------------------------------
// Editorial series, newsletter, discovery, automation and lab integrity (0.6.0)
// ---------------------------------------------------------------------------

const KNOWN_SERIES = new Set(SERIES.map((S) => S.slug));
if (hasTable('articles') && hasColumn('articles', 'series')) {
  const seriesRows = rows("SELECT slug, series, voice_status, fact_check_status FROM articles WHERE status = 'published' AND is_demo = 0 AND series IS NOT NULL");
  metric('series', 'Published articles in a series', seriesRows.length);
  const unknownSeries = seriesRows.filter((row) => !KNOWN_SERIES.has(text(row.series)));
  finding(
    'editorial.unknown_series',
    'series',
    'fail',
    unknownSeries.length,
    'A published article points at a series slug that does not exist in the registry, so its series link 404s.',
    unknownSeries,
    'slug',
  );
  const voiceFailed = seriesRows.filter((row) => text(row.voice_status) !== 'passed' || text(row.fact_check_status) !== 'verified');
  finding(
    'editorial.series_voice_not_passed',
    'series',
    'warn',
    voiceFailed.length,
    'A published series story does not show voice_status=passed and fact_check_status=verified.',
    voiceFailed,
    'slug',
  );
  const retiredSlogan = rows("SELECT slug FROM articles WHERE status = 'published' AND lower(body_md) LIKE '%digging beneath the hype%'");
  finding(
    'editorial.retired_slogan',
    'editorial',
    'warn',
    retiredSlogan.length,
    'A published article repeats the retired slogan.',
    retiredSlogan,
    'slug',
  );
}

if (hasTable('articles') && hasColumn('articles', 'hero_url')) {
  const heroRows = rows("SELECT slug, hero_url, hero_kind, hero_source_url FROM articles WHERE status = 'published' AND is_demo = 0 AND hero_url IS NOT NULL");
  metric('editorial', 'Published articles with a hero image', heroRows.length);
  const allowedKinds = new Set(['product_photo', 'press_image', 'screenshot', 'diagram', 'chart', 'illustration']);
  const badHero = heroRows.filter((row) => {
    const kind = text(row.hero_kind);
    if (!allowedKinds.has(kind)) return true;
    if (['product_photo', 'press_image', 'screenshot'].includes(kind) && !text(row.hero_source_url)) return true;
    return false;
  });
  finding(
    'editorial.hero_without_provenance',
    'editorial',
    'fail',
    badHero.length,
    'A published hero photograph, press image or screenshot has no source URL, or its kind is not allowed.',
    badHero,
    'slug',
  );
  const missingFile = heroRows.filter((row) => {
    const url = text(row.hero_url);
    if (!url.startsWith('/')) return false;
    return !existsSync(join('public', url.replace(/^\/+/, '')));
  });
  finding(
    'editorial.hero_file_missing',
    'editorial',
    'fail',
    missingFile.length,
    'A published article hero points at a local file that does not exist in public/.',
    missingFile,
    'slug',
  );
}

if (hasTable('product_media')) {
  const mediaWithoutProvenance = rows(
    "SELECT id FROM product_media WHERE verification_status = 'approved' AND (source_url IS NULL OR source_url = '' OR license_name IS NULL OR license_name = '' OR verified_by IS NULL OR verified_by = '')",
  );
  finding(
    'media.approved_without_provenance',
    'media',
    'fail',
    mediaWithoutProvenance.length,
    'An approved product image has no source URL, licence or named verifier.',
    mediaWithoutProvenance,
  );
}

if (hasTable('newsletter_subscribers')) {
  const subscribed = num("SELECT COUNT(*) AS c FROM newsletter_subscribers WHERE status = 'subscribed'");
  metric('newsletter', 'Subscribed newsletter records', subscribed);
  const noConsent = rows(
    "SELECT id FROM newsletter_subscribers WHERE consent_text IS NULL OR consent_text = '' OR consent_at IS NULL OR consent_at = '' OR consent_version IS NULL OR consent_version = ''",
  );
  finding(
    'newsletter.consent_missing',
    'newsletter',
    'fail',
    noConsent.length,
    'A newsletter subscriber record has no stored consent wording, version or timestamp.',
    noConsent,
  );
  if (hasTable('newsletter_issues')) {
    const published = rows("SELECT id, slug FROM newsletter_issues WHERE status = 'published'");
    finding(
      'newsletter.published_without_delivery',
      'newsletter',
      'warn',
      published.length,
      'A newsletter issue is marked published, but no email delivery provider is configured so nothing can have been sent.',
      published,
      'slug',
    );
  }
}

if (hasTable('news_sources') && hasColumn('news_sources', 'beats')) {
  const weak = rows("SELECT slug FROM news_sources WHERE enabled = 1 AND beats IS NOT NULL AND trim(beats) != '' AND reliability < 55");
  finding(
    'discovery.weak_or_unbeated_source',
    'discovery',
    'warn',
    weak.length,
    'An enabled discovery source is below the reliability floor or has no beat tag.',
    weak,
    'slug',
  );
  if (hasTable('news_items') && hasColumn('news_items', 'relevance')) {
    const belowFloor = rows("SELECT id FROM news_items WHERE relevance IS NOT NULL AND relevance < 40");
    finding(
      'discovery.stored_below_relevance_floor',
      'discovery',
      'warn',
      belowFloor.length,
      'A stored discovery item sits below the published relevance floor of 40.',
      belowFloor,
    );
    const dupes = rows("SELECT canonical_url AS id, COUNT(*) AS c FROM news_items WHERE canonical_url IS NOT NULL AND canonical_url != '' GROUP BY canonical_url, title_hash HAVING c > 1");
    finding(
      'discovery.duplicate_canonical_url',
      'discovery',
      'warn',
      dupes.length,
      'The same canonical URL is stored more than once in the news store.',
      dupes,
      'id',
    );
  }
}

// Automation heartbeat (read from the log directory; read-only).
try {
  const heartbeatPath = join('.data', 'logs', 'daemon-status.json');
  if (existsSync(heartbeatPath)) {
    const heartbeat = JSON.parse(readFileSync(heartbeatPath, 'utf8')) as Row;
    const updated = new Date(text(heartbeat.updatedAt)).getTime();
    const ageHours = Number.isFinite(updated) ? Math.max(0, Math.round(((Date.now() - updated) / 3_600_000) * 10) / 10) : -1;
    metric('automation', 'Daemon heartbeat age (hours)', ageHours, ageHours < 0 || ageHours > 48 ? 'warn' : 'ok');
    metric('automation', 'Last daemon outcome ok', heartbeat.lastOutcome === 'ok' ? 1 : 0, heartbeat.lastOutcome === 'ok' ? 'ok' : 'warn');
  } else {
    metric('automation', 'Daemon heartbeat present', 0, 'info');
  }
} catch {
  metric('automation', 'Daemon heartbeat readable', 0, 'warn');
}

if (hasTable('benchmarks')) {
  const bench = num('SELECT COUNT(*) AS c FROM benchmarks WHERE is_demo = 0');
  metric('labs', 'Original benchmark rows', bench, 'info');
  const unproven = rows("SELECT id FROM benchmarks WHERE is_demo = 0 AND verification = 'internal_verified' AND (run_count IS NULL OR run_count < 2)");
  finding(
    'labs.verified_without_reproduction',
    'labs',
    'fail',
    unproven.length,
    'A benchmark is marked internally verified without a recorded repeat run.',
    unproven,
  );
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

const failures = findings.filter((item) => item.severity === 'fail');
const warnings = findings.filter((item) => item.severity === 'warn');
const exitCode = failures.length > 0 ? 1 : 0;

const summary = {
  generatedAt,
  database: dbPath,
  readOnly: true,
  demoMode: process.env.DEMO_MODE ?? null,
  totals: {
    products: productCount(),
    realProducts: productCount('p.is_demo = 0'),
    demoProducts,
    rated: productCount("p.score_status = 'rated'"),
    provisional: productCount("p.score_status = 'provisional'"),
    unrated: productCount("p.score_status = 'unrated'"),
    reviews: num('SELECT COUNT(*) AS c FROM reviews'),
    articles: hasTable('articles') ? num('SELECT COUNT(*) AS c FROM articles') : 0,
    imagesAudited: imageFiles.length,
  },
  metrics,
  findings,
  failureCount: failures.length,
  warningCount: warnings.length,
  exitCode,
};

if (jsonOnly) {
  console.log(JSON.stringify(summary, null, 2));
  process.exit(exitCode);
}

const labelWidth = Math.max(6, ...metrics.map((item) => item.check.length));
console.log(`\nThe Rotten Potato — content integrity audit`);
console.log(`Database: ${dbPath} (opened read-only)`);
console.log(`Generated: ${generatedAt}\n`);
console.log(`${'AREA'.padEnd(11)} ${'CHECK'.padEnd(labelWidth)} ${'COUNT'.padStart(6)}  STATUS`);
console.log(`${'-'.repeat(11)} ${'-'.repeat(labelWidth)} ${'-'.repeat(6)}  ${'-'.repeat(6)}`);
for (const item of metrics) {
  console.log(`${item.area.padEnd(11)} ${item.check.padEnd(labelWidth)} ${String(item.count).padStart(6)}  ${item.status.toUpperCase()}`);
}

console.log(`\nFINDINGS (${failures.length} hard failure${failures.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'})`);
if (findings.length === 0) console.log('  None. Every check passed.');
for (const item of findings) {
  console.log(`  [${item.severity.toUpperCase()}] ${item.id} — ${item.count}`);
  console.log(`         ${item.summary}`);
  if (item.samples.length > 0) console.log(`         e.g. ${item.samples.slice(0, 4).join(', ')}`);
}

console.log(`\n--- JSON SUMMARY ---`);
console.log(JSON.stringify(summary, null, 2));
console.log(`\nExit ${exitCode}${exitCode === 1 ? ' (hard integrity failures present)' : ' (no hard integrity failures)'}`);
process.exit(exitCode);
