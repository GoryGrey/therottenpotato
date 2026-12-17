import type { D1Database } from './d1';
import { all, one, parseJson, scalar } from './db';
import type { ClaimStatus, LabVerification } from './spudscore';

/** Data access used by every public and admin route. All queries are parameterised. */

export interface CompanyRow {
  id: string;
  slug: string;
  name: string;
  website: string | null;
  hq: string | null;
  founded_year: number | null;
  description: string | null;
  status: string;
}

export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  parent_slug: string | null;
  description: string | null;
  scoring_profile: string;
  sort_order: number;
}

export interface ProductRow {
  id: string;
  slug: string;
  name: string;
  company_id: string | null;
  company_name?: string | null;
  company_slug?: string | null;
  category_slug: string;
  category_name?: string | null;
  family: string | null;
  version: string | null;
  status: string;
  release_date: string | null;
  website: string | null;
  docs_url: string | null;
  summary: string | null;
  description: string | null;
  pricing_model: string;
  price_cents: number | null;
  price_currency: string | null;
  price_kind: string | null;
  price_period: string | null;
  price_verified_at: string | null;
  price_note: string | null;
  license: string | null;
  platforms: string | null;
  system_requirements: string | null;
  marketing_claims: string | null;
  limitations: string | null;
  known_issues: string | null;
  evaluation_scope: string;
  rating_status: string;
  spudscore: number | null;
  score_status: string;
  score_confidence: string;
  score_updated_at: string | null;
  last_verified_at: string | null;
  featured: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface SpecRow {
  id: string;
  product_id: string;
  spec_key: string;
  label: string;
  value: string;
  unit: string | null;
  group_name: string;
  sort_order: number;
}

export interface ReviewRow {
  id: string;
  product_id: string;
  source_id: string | null;
  publisher: string;
  author: string | null;
  title: string;
  url: string;
  published_at: string | null;
  score_raw: number | null;
  score_scale: number | null;
  score_pct: number | null;
  excerpt: string | null;
  summary: string | null;
  verdict: string | null;
  version_note: string | null;
  coi_flag: number;
  status: string;
  source_name?: string | null;
  reliability?: number | null;
  is_demo: number;
}

export interface BenchmarkRow {
  id: string;
  product_id: string;
  experiment_id: string | null;
  source_id: string | null;
  test_key: string;
  test_label: string;
  metric: string | null;
  value: number;
  unit: string | null;
  config: string | null;
  verification: LabVerification;
  recorded_at: string;
}

export interface ClaimRow {
  id: string;
  product_id: string;
  claim: string;
  claim_source_url: string | null;
  status: ClaimStatus;
  measured: string | null;
  evidence: string | null;
  evidence_source_url: string | null;
  checked_at: string | null;
  reviewer_note: string | null;
}

export interface PriceRow {
  id: string;
  price_cents: number | null;
  currency: string;
  period: string | null;
  kind: string | null;
  recorded_at: string;
  source_url: string | null;
  note: string | null;
}

export interface SnapshotRow {
  id: string;
  product_id: string;
  methodology_version: string;
  overall: number | null;
  reviewer: number | null;
  community: number | null;
  labs: number | null;
  overall_status: string;
  reviewer_status: string;
  community_status: string;
  labs_status: string;
  confidence: string;
  sample_size: number;
  details: string | null;
  computed_at: string;
}

export interface ArticleRow {
  id: string;
  slug: string;
  title: string;
  dek: string | null;
  body_md: string;
  division: string;
  format: string;
  author_name: string;
  author_role: string | null;
  status: string;
  hero_note: string | null;
  seo_title: string | null;
  seo_description: string | null;
  featured: number;
  sponsored: number;
  ai_assisted: number;
  ai_disclosure?: string | null;
  research_credit_name?: string | null;
  research_credit_url?: string | null;
  correction_note: string | null;
  published_at: string | null;
  scheduled_for: string | null;
  created_at: string;
  updated_at: string;
  is_demo: number;
  angle?: string | null;
  voice_status?: string | null;
  fact_check_status?: string | null;
  workflow_stage?: string | null;
}

export interface ExperimentRow {
  id: string;
  slug: string;
  title: string;
  question: string | null;
  status: string;
  hardware: string | null;
  software: string | null;
  methodology: string | null;
  dataset: string | null;
  results: string | null;
  limitations: string | null;
  repro: string | null;
  artifacts: string | null;
  code_url: string | null;
  experiment_date: string | null;
  verification: string;
  is_demo?: number;
  created_at: string;
}

export interface CommunityReviewRow {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  title: string;
  body: string;
  ownership: string;
  usage_period: string | null;
  disclosure: string | null;
  status: string;
  helpful_yes: number;
  helpful_no: number;
  created_at: string;
  display_name?: string;
}

export interface SourceRow {
  id: string;
  slug: string;
  name: string;
  url: string | null;
  kind: string;
  reliability: number;
  permission_status: string;
  notes: string | null;
  endpoint: string | null;
  schedule: string | null;
  enabled: number;
  last_checked_at: string | null;
  last_status: string | null;
  created_at: string;
}

export interface ProductFilters {
  q?: string;
  category?: string;
  company?: string;
  platform?: string;
  pricing?: string;
  rating?: string;
  sort?: string;
  page?: number;
  perPage?: number;
  demo?: boolean;
  featured?: boolean;
}

const PRODUCT_SELECT = `
  SELECT p.*, c.name AS company_name, c.slug AS company_slug, cat.name AS category_name
  FROM products p
  LEFT JOIN companies c ON c.id = p.company_id
  LEFT JOIN categories cat ON cat.slug = p.category_slug
`;

export async function listProducts(
  db: D1Database,
  filters: ProductFilters = {},
): Promise<{ rows: ProductRow[]; total: number; page: number; perPage: number; pages: number }> {
  const where: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (!filters.demo) where.push('p.is_demo = 0');
  if (filters.q) {
    const like = `%${filters.q.toLowerCase()}%`;
    where.push('(lower(p.name) LIKE ? OR lower(p.summary) LIKE ? OR lower(COALESCE(c.name, \'\')) LIKE ? OR lower(COALESCE(p.family, \'\')) LIKE ?)');
    params.push(like, like, like, like);
  }
  if (filters.category) {
    where.push('(p.category_slug = ? OR p.category_slug IN (SELECT slug FROM categories WHERE parent_slug = ?))');
    params.push(filters.category, filters.category);
  }
  if (filters.company) {
    where.push('c.slug = ?');
    params.push(filters.company);
  }
  if (filters.platform) {
    where.push('lower(COALESCE(p.platforms, \'\')) LIKE ?');
    params.push(`%${filters.platform.toLowerCase()}%`);
  }
  if (filters.pricing) {
    where.push('p.pricing_model = ?');
    params.push(filters.pricing);
  }
  if (filters.rating) {
    if (filters.rating === 'rated') where.push("p.score_status = 'rated'");
    else if (filters.rating === 'provisional') where.push("p.score_status = 'provisional'");
    else if (filters.rating === 'unrated') where.push("p.score_status = 'unrated'");
  }
  if (filters.featured) where.push('p.featured = 1');

  const sortMap: Record<string, string> = {
    relevance: 'p.featured DESC, (p.spudscore IS NULL), p.spudscore DESC, p.updated_at DESC',
    score: '(p.spudscore IS NULL), p.spudscore DESC, p.name ASC',
    newest: 'COALESCE(p.release_date, p.created_at) DESC',
    recent: 'p.updated_at DESC',
    name: 'p.name ASC',
    price_low: '(p.price_cents IS NULL), p.price_cents ASC',
    price_high: '(p.price_cents IS NULL), p.price_cents DESC',
  };
  const order = sortMap[filters.sort ?? 'relevance'] ?? sortMap.relevance;

  const perPage = Math.min(60, Math.max(1, filters.perPage ?? 12));
  const page = Math.max(1, filters.page ?? 1);
  const offset = (page - 1) * perPage;

  const total = await scalar(
    db,
    `SELECT COUNT(*) AS c FROM products p LEFT JOIN companies c ON c.id = p.company_id WHERE ${where.join(' AND ')}`,
    params,
  );
  const rows = await all<ProductRow>(
    db,
    `${PRODUCT_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, perPage, offset],
  );
  return { rows, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) };
}

export async function getProductBySlug(db: D1Database, slug: string): Promise<ProductRow | null> {
  return one<ProductRow>(db, `${PRODUCT_SELECT} WHERE p.slug = ?`, [slug]);
}

export async function getProductById(db: D1Database, id: string): Promise<ProductRow | null> {
  return one<ProductRow>(db, `${PRODUCT_SELECT} WHERE p.id = ?`, [id]);
}

export async function getProductsBySlugs(db: D1Database, slugs: string[]): Promise<ProductRow[]> {
  if (slugs.length === 0) return [];
  const placeholders = slugs.map(() => '?').join(', ');
  return all<ProductRow>(db, `${PRODUCT_SELECT} WHERE p.slug IN (${placeholders})`, slugs);
}

export interface ProductBundle {
  product: ProductRow;
  specs: SpecRow[];
  reviews: ReviewRow[];
  benchmarks: BenchmarkRow[];
  claims: ClaimRow[];
  pricing: PriceRow[];
  community: CommunityReviewRow[];
  snapshot: SnapshotRow | null;
  articles: ArticleRow[];
  alternatives: ProductRow[];
  corrections: { id: string; summary: string; detail: string | null; created_at: string }[];
}

export async function getProductBundle(
  db: D1Database,
  product: ProductRow,
  demo = false,
): Promise<ProductBundle> {
  const [specs, reviews, benchmarks, claims, pricing, community, snapshot, articles, alternatives, corrections] =
    await Promise.all([
      all<SpecRow>(db, 'SELECT * FROM product_specs WHERE product_id = ? ORDER BY group_name, sort_order, label', [
        product.id,
      ]),
      all<ReviewRow>(
        db,
        `SELECT r.*, s.name AS source_name, s.reliability
         FROM reviews r LEFT JOIN sources s ON s.id = r.source_id
         WHERE r.product_id = ? AND r.status != 'rejected'
         ORDER BY r.published_at DESC`,
        [product.id],
      ),
      all<BenchmarkRow>(db, 'SELECT * FROM benchmarks WHERE product_id = ? ORDER BY test_label, metric', [product.id]),
      all<ClaimRow>(db, 'SELECT * FROM claim_checks WHERE product_id = ? ORDER BY checked_at DESC', [product.id]),
      all<PriceRow>(db, 'SELECT * FROM pricing_history WHERE product_id = ? ORDER BY recorded_at DESC LIMIT 24', [
        product.id,
      ]),
      all<CommunityReviewRow>(
        db,
        `SELECT cr.*, u.display_name FROM community_reviews cr JOIN users u ON u.id = cr.user_id
         WHERE cr.product_id = ? AND cr.status = 'approved'
         ORDER BY cr.helpful_yes DESC, cr.created_at DESC LIMIT 30`,
        [product.id],
      ),
      one<SnapshotRow>(db, 'SELECT * FROM score_snapshots WHERE product_id = ? ORDER BY computed_at DESC LIMIT 1', [
        product.id,
      ]),
      all<ArticleRow>(
        db,
        `SELECT a.* FROM articles a JOIN article_products ap ON ap.article_id = a.id
         WHERE ap.product_id = ? AND a.status = 'published' AND (? = 1 OR a.is_demo = 0)
         ORDER BY a.published_at DESC LIMIT 8`,
        [product.id, demo ? 1 : 0],
      ),
      all<ProductRow>(
        db,
        `${PRODUCT_SELECT} WHERE p.category_slug = ? AND p.id != ? AND (? = 1 OR p.is_demo = 0)
         ORDER BY (p.spudscore IS NULL), p.spudscore DESC LIMIT 6`,
        [product.category_slug, product.id, demo ? 1 : 0],
      ),
      all<{ id: string; summary: string; detail: string | null; created_at: string }>(
        db,
        'SELECT id, summary, detail, created_at FROM corrections WHERE product_id = ? ORDER BY created_at DESC',
        [product.id],
      ),
    ]);

  return { product, specs, reviews, benchmarks, claims, pricing, community, snapshot, articles, alternatives, corrections };
}

export async function listCategories(db: D1Database): Promise<CategoryRow[]> {
  return all<CategoryRow>(db, 'SELECT * FROM categories ORDER BY sort_order, name');
}

export async function getCategory(db: D1Database, slug: string): Promise<CategoryRow | null> {
  return one<CategoryRow>(db, 'SELECT * FROM categories WHERE slug = ?', [slug]);
}

export async function categoryCounts(db: D1Database, demo: boolean): Promise<Record<string, number>> {
  const rows = await all<{ category_slug: string; c: number }>(
    db,
    `SELECT category_slug, COUNT(*) AS c FROM products ${demo ? '' : 'WHERE is_demo = 0'} GROUP BY category_slug`,
  );
  const map: Record<string, number> = {};
  for (const row of rows) map[row.category_slug] = row.c;
  return map;
}

export async function listCompanies(db: D1Database, demo: boolean): Promise<(CompanyRow & { product_count: number })[]> {
  return all<CompanyRow & { product_count: number }>(
    db,
    `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.company_id = c.id ${demo ? '' : 'AND p.is_demo = 0'}) AS product_count
     FROM companies c WHERE (? = 1 OR c.is_demo = 0) ORDER BY c.name`,
    [demo ? 1 : 0],
  );
}

export async function getCompany(db: D1Database, slug: string, demo = false): Promise<CompanyRow | null> {
  return one<CompanyRow>(db, 'SELECT * FROM companies WHERE slug = ? AND (? = 1 OR is_demo = 0)', [
    slug,
    demo ? 1 : 0,
  ]);
}

export async function getCompanyEvidence(
  db: D1Database,
  companyId: string,
): Promise<{ id: string; topic: string; title: string; summary: string | null; status: string; source_url: string | null; evidence_date: string | null; severity: string | null; response_note: string | null }[]> {
  return all(
    db,
    'SELECT * FROM company_evidence WHERE company_id = ? ORDER BY COALESCE(evidence_date, created_at) DESC',
    [companyId],
  );
}

export interface ArticleFilters {
  division?: string;
  format?: string;
  status?: string;
  q?: string;
  tag?: string;
  productSlug?: string;
  page?: number;
  perPage?: number;
  demo?: boolean;
  featured?: boolean;
  limit?: number;
}

export async function listArticles(
  db: D1Database,
  filters: ArticleFilters = {},
): Promise<{ rows: ArticleRow[]; total: number; page: number; perPage: number; pages: number }> {
  const where: string[] = ['1 = 1'];
  const params: unknown[] = [];
  if (!filters.demo) where.push('a.is_demo = 0');
  if (filters.division) {
    where.push('a.division = ?');
    params.push(filters.division);
  }
  if (filters.format) {
    where.push('a.format = ?');
    params.push(filters.format);
  }
  where.push('a.status = ?');
  params.push(filters.status ?? 'published');
  if (filters.featured) where.push('a.featured = 1');
  if (filters.q) {
    const like = `%${filters.q.toLowerCase()}%`;
    where.push('(lower(a.title) LIKE ? OR lower(COALESCE(a.dek, \'\')) LIKE ?)');
    params.push(like, like);
  }
  if (filters.tag) {
    where.push('a.id IN (SELECT article_id FROM article_tags WHERE tag = ?)');
    params.push(filters.tag);
  }
  if (filters.productSlug) {
    where.push('a.id IN (SELECT ap.article_id FROM article_products ap JOIN products p ON p.id = ap.product_id WHERE p.slug = ?)');
    params.push(filters.productSlug);
  }

  const perPage = filters.limit ?? Math.min(50, Math.max(1, filters.perPage ?? 10));
  const page = Math.max(1, filters.page ?? 1);
  const total = await scalar(db, `SELECT COUNT(*) AS c FROM articles a WHERE ${where.join(' AND ')}`, params);
  const rows = await all<ArticleRow>(
    db,
    `SELECT a.* FROM articles a WHERE ${where.join(' AND ')}
     ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT ? OFFSET ?`,
    [...params, perPage, (page - 1) * perPage],
  );
  return { rows, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) };
}

export async function getArticleBySlug(db: D1Database, slug: string): Promise<ArticleRow | null> {
  return one<ArticleRow>(db, 'SELECT * FROM articles WHERE slug = ?', [slug]);
}

export async function getArticleRelations(
  db: D1Database,
  articleId: string,
): Promise<{ products: ProductRow[]; tags: string[] }> {
  const [products, tags] = await Promise.all([
    all<ProductRow>(
      db,
      `${PRODUCT_SELECT} JOIN article_products ap ON ap.product_id = p.id WHERE ap.article_id = ?`,
      [articleId],
    ),
    all<{ tag: string }>(db, 'SELECT tag FROM article_tags WHERE article_id = ? ORDER BY tag', [articleId]),
  ]);
  return { products, tags: tags.map((t) => t.tag) };
}

export async function listExperiments(db: D1Database, demo: boolean): Promise<ExperimentRow[]> {
  return all<ExperimentRow>(
    db,
    `SELECT * FROM experiments ${demo ? '' : 'WHERE is_demo = 0'} ORDER BY COALESCE(experiment_date, created_at) DESC`,
  );
}

export async function getExperiment(db: D1Database, slug: string): Promise<ExperimentRow | null> {
  return one<ExperimentRow>(db, 'SELECT * FROM experiments WHERE slug = ?', [slug]);
}

export async function getExperimentBenchmarks(db: D1Database, experimentId: string): Promise<BenchmarkRow[]> {
  return all<BenchmarkRow>(db, 'SELECT * FROM benchmarks WHERE experiment_id = ? ORDER BY test_label', [experimentId]);
}

export async function searchAll(
  db: D1Database,
  q: string,
  demo: boolean,
): Promise<{ products: ProductRow[]; articles: ArticleRow[]; companies: CompanyRow[] }> {
  const like = `%${q.toLowerCase()}%`;
  const demoProduct = demo ? '' : 'AND p.is_demo = 0';
  const demoArticle = demo ? '' : 'AND a.is_demo = 0';
  const [products, articles, companies] = await Promise.all([
    all<ProductRow>(
      db,
      `${PRODUCT_SELECT} WHERE (lower(p.name) LIKE ? OR lower(COALESCE(p.summary, \'\')) LIKE ? OR lower(COALESCE(c.name, \'\')) LIKE ?) ${demoProduct}
       ORDER BY (p.spudscore IS NULL), p.spudscore DESC LIMIT 10`,
      [like, like, like],
    ),
    all<ArticleRow>(
      db,
      `SELECT a.* FROM articles a WHERE a.status = 'published' ${demoArticle}
       AND (lower(a.title) LIKE ? OR lower(COALESCE(a.dek, \'\')) LIKE ? OR lower(a.body_md) LIKE ?)
       ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT 10`,
      [like, like, like],
    ),
    all<CompanyRow>(
      db,
      'SELECT * FROM companies WHERE lower(name) LIKE ? AND (? = 1 OR is_demo = 0) ORDER BY name LIMIT 6',
      [like, demo ? 1 : 0],
    ),
  ]);
  return { products, articles, companies };
}

export async function homeData(db: D1Database, demo: boolean) {
  const demoProducts = demo ? '' : 'AND p.is_demo = 0';
  const demoArticles = demo ? '' : 'AND a.is_demo = 0';
  const [topRated, latestRated, newest, trending, news, investigations, experiments, categories, stats, comparisons] =
    await Promise.all([
      all<ProductRow>(
        db,
        `${PRODUCT_SELECT} WHERE p.score_status = 'rated' ${demoProducts}
         ORDER BY p.spudscore DESC LIMIT 6`,
        [],
      ),
      all<ProductRow>(
        db,
        `${PRODUCT_SELECT} WHERE p.score_status IN ('rated', 'provisional') ${demoProducts}
         ORDER BY COALESCE(p.score_updated_at, p.updated_at) DESC LIMIT 8`,
        [],
      ),
      all<ProductRow>(
        db,
        `${PRODUCT_SELECT} WHERE 1 = 1 ${demoProducts} ORDER BY COALESCE(p.release_date, p.created_at) DESC LIMIT 6`,
        [],
      ),
      all<ProductRow>(
        db,
        `${PRODUCT_SELECT} WHERE p.featured = 1 ${demoProducts} ORDER BY (p.spudscore IS NULL), p.spudscore DESC LIMIT 5`,
        [],
      ),
      all<ArticleRow>(
        db,
        `SELECT a.* FROM articles a WHERE a.status = 'published' AND a.division = 'daily_rot' ${demoArticles}
         ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT 5`,
        [],
      ),
      all<ArticleRow>(
        db,
        `SELECT a.* FROM articles a WHERE a.status = 'published' AND a.division = 'deep_fried' ${demoArticles}
         ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT 3`,
        [],
      ),
      all<ExperimentRow>(
        db,
        `SELECT * FROM experiments ${demo ? '' : 'WHERE is_demo = 0'} ORDER BY COALESCE(experiment_date, created_at) DESC LIMIT 4`,
        [],
      ),
      listCategories(db),
      one<{ products: number; rated: number; reviews: number; articles: number }>(
        db,
        `SELECT
           (SELECT COUNT(*) FROM products WHERE is_demo = 0) AS products,
           (SELECT COUNT(*) FROM products WHERE is_demo = 0 AND score_status = 'rated') AS rated,
           (SELECT COUNT(*) FROM reviews WHERE is_demo = 0 AND status = 'accepted') AS reviews,
           (SELECT COUNT(*) FROM articles WHERE is_demo = 0 AND status = 'published') AS articles`,
      ),
      all<ArticleRow>(
        db,
        `SELECT a.* FROM articles a WHERE a.status = 'published' ${demoArticles} AND a.featured = 1
         ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT 2`,
        [],
      ),
    ]);

  let popularComparisons: { a: string; b: string; label: string }[] = [];
  const setting = await one<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'home.popular_comparisons'");
  popularComparisons = parseJson<{ a: string; b: string; label: string }[]>(setting?.value, []);

  return {
    topRated,
    latestRated,
    newest,
    trending,
    news,
    investigations,
    experiments,
    categories,
    stats: stats ?? { products: 0, rated: 0, reviews: 0, articles: 0 },
    comparisons,
    popularComparisons,
  };
}

export async function adminOverview(db: D1Database) {
  const row = await one<Record<string, number>>(
    db,
    `SELECT
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM products WHERE rating_status = 'unrated') AS unrated,
      (SELECT COUNT(*) FROM products WHERE score_status = 'rated') AS rated,
      (SELECT COUNT(*) FROM reviews WHERE status = 'pending') AS pending_reviews,
      (SELECT COUNT(*) FROM articles WHERE status IN ('draft', 'in_review')) AS pending_articles,
      (SELECT COUNT(*) FROM community_reviews WHERE status = 'pending') AS pending_community,
      (SELECT COUNT(*) FROM ingestion_jobs WHERE status = 'failed') AS failed_jobs,
      (SELECT COUNT(*) FROM ingestion_jobs) AS total_jobs,
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM sources) AS sources,
      (SELECT COUNT(*) FROM moderation_reports WHERE status = 'open') AS open_reports,
      (SELECT COUNT(*) FROM claim_checks WHERE status = 'insufficient_evidence') AS unchecked_claims,
      (SELECT COUNT(*) FROM articles WHERE status = 'scheduled') AS scheduled_articles`,
  );
  return (
    row ?? {
      products: 0,
      unrated: 0,
      rated: 0,
      pending_reviews: 0,
      pending_articles: 0,
      pending_community: 0,
      failed_jobs: 0,
      total_jobs: 0,
      users: 0,
      sources: 0,
      open_reports: 0,
      unchecked_claims: 0,
      scheduled_articles: 0,
    }
  );
}

export async function recentActivity(db: D1Database, limit = 12) {
  return all<{ id: string; actor_label: string; action: string; entity: string; entity_id: string | null; created_at: string }>(
    db,
    'SELECT id, actor_label, action, entity, entity_id, created_at FROM audit_log ORDER BY created_at DESC LIMIT ?',
    [limit],
  );
}

export async function getSetting(db: D1Database, key: string, fallback: string): Promise<string> {
  const row = await one<{ value: string }>(db, 'SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value ?? fallback;
}

export async function getSettings(db: D1Database): Promise<Record<string, string>> {
  const rows = await all<{ key: string; value: string }>(db, 'SELECT key, value FROM settings');
  const map: Record<string, string> = {};
  for (const row of rows) map[row.key] = row.value;
  return map;
}

export async function listSources(db: D1Database): Promise<SourceRow[]> {
  return all<SourceRow>(db, 'SELECT * FROM sources ORDER BY name');
}

export async function getSource(db: D1Database, slug: string): Promise<SourceRow | null> {
  return one<SourceRow>(db, 'SELECT * FROM sources WHERE slug = ?', [slug]);
}
