/**
 * Seed the local database.
 *
 *   bun run db:seed          real product records only (no reviews, no scores)
 *   bun run db:seed --demo   real records plus clearly labelled demo fixtures
 *
 * The real seed deliberately inserts zero reviews, benchmarks, articles and
 * community ratings. Products therefore start unrated, which is the honest
 * state before evidence has been collected.
 */

import { CATEGORIES } from '../data/categories';
import { COMPANIES } from '../data/companies';
import { SOURCES } from '../data/sources';
import { PLANNED_EXPERIMENTS, PRODUCTS } from '../data/products';
import {
  DEMO_ARTICLES,
  DEMO_COMMUNITY_RATINGS,
  DEMO_COMPANIES,
  DEMO_EXPERIMENTS,
  DEMO_PRODUCTS,
  DEMO_REVIEW_EXCERPT,
  DEMO_REVIEW_SUMMARY,
  DEMO_REVIEWS,
  DEMO_SOURCES,
  DEMO_USERS,
} from '../data/demo';
import { ensureSchema } from '../src/lib/db';
import type { D1Database } from '../src/lib/d1';
import { recalculateProductScore } from '../src/lib/score-runner';
import { createLocalD1 } from './d1-shim';

const args = new Set(process.argv.slice(2));
const withDemo = args.has('--demo');
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

if (withDemo && process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo fixtures with NODE_ENV=production. Demonstration data must never reach production.');
  process.exit(1);
}

const db = createLocalD1(databasePath);
await ensureSchema(db);

const counters = new Map<string, number>();
function count(what: string, amount = 1): void {
  counters.set(what, (counters.get(what) ?? 0) + amount);
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(', ');
}

async function upsert(
  database: D1Database,
  table: string,
  columns: string[],
  values: unknown[],
  conflictColumn: string,
  keepOnUpdate: string[] = [],
): Promise<void> {
  const skip = new Set([conflictColumn, 'id', 'created_at', ...keepOnUpdate]);
  const update = columns.filter((column) => !skip.has(column));
  const sql =
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders(columns.length)}) ` +
    `ON CONFLICT(${conflictColumn}) DO UPDATE SET ${update.map((c) => `${c} = excluded.${c}`).join(', ')}`;
  await database.prepare(sql).bind(...values).run();
}

async function removeDemoData(database: D1Database): Promise<void> {
  // Children first: foreign keys are enforced.
  await database.prepare('DELETE FROM score_snapshots WHERE is_demo = 1').run();
  await database.prepare('DELETE FROM articles WHERE is_demo = 1').run();
  await database
    .prepare('DELETE FROM community_votes WHERE review_id IN (SELECT id FROM community_reviews WHERE is_demo = 1)')
    .run();
  await database.prepare('DELETE FROM community_reviews WHERE is_demo = 1').run();
  await database.prepare('DELETE FROM reviews WHERE is_demo = 1').run();
  await database.prepare('DELETE FROM benchmarks WHERE is_demo = 1').run();
  await database
    .prepare('DELETE FROM product_specs WHERE product_id IN (SELECT id FROM products WHERE is_demo = 1)')
    .run();
  await database
    .prepare('DELETE FROM pricing_history WHERE product_id IN (SELECT id FROM products WHERE is_demo = 1)')
    .run();
  await database
    .prepare('DELETE FROM claim_checks WHERE product_id IN (SELECT id FROM products WHERE is_demo = 1)')
    .run();
  await database.prepare('DELETE FROM products WHERE is_demo = 1').run();
  await database.prepare('DELETE FROM experiments WHERE is_demo = 1').run();
  await database.prepare("DELETE FROM sources WHERE id LIKE 'src_demo-fixture-%'").run();
  await database.prepare("DELETE FROM users WHERE id LIKE 'usr_demo_%'").run();
  await database.prepare('DELETE FROM companies WHERE is_demo = 1').run();
}

async function scalar(database: D1Database, sql: string): Promise<number> {
  const row = await database.prepare(sql).first<{ c: number }>();
  return Number(row?.c ?? 0);
}

// ---------------------------------------------------------------------------
// Validation before any write
// ---------------------------------------------------------------------------

const categorySlugs = new Set(CATEGORIES.map((category) => category.slug));
const companySlugs = new Set(COMPANIES.map((company) => company.slug));
const demoCompanySlugs = new Set(DEMO_COMPANIES.map((company) => company.slug));
const demoProductSlugs = new Set(DEMO_PRODUCTS.map((product) => product.slug));
const errors: string[] = [];

for (const product of PRODUCTS) {
  if (!categorySlugs.has(product.category)) {
    errors.push(`product ${product.slug}: unknown category "${product.category}"`);
  }
  if (product.company && !companySlugs.has(product.company)) {
    errors.push(`product ${product.slug}: unknown company "${product.company}"`);
  }
  for (const claim of product.marketing_claims ?? []) {
    if (!/^https?:\/\//.test(claim.source)) {
      errors.push(`product ${product.slug}: claim source is not a URL ("${claim.source}")`);
    }
  }
}

for (const product of DEMO_PRODUCTS) {
  if (!categorySlugs.has(product.category)) {
    errors.push(`demo product ${product.slug}: unknown category "${product.category}"`);
  }
  if (!demoCompanySlugs.has(product.company)) {
    errors.push(`demo product ${product.slug}: unknown demo company "${product.company}"`);
  }
}

const demoSourceSlugs = new Set(DEMO_SOURCES.map((source) => source.slug));
for (const review of DEMO_REVIEWS) {
  if (!demoProductSlugs.has(review.product)) errors.push(`demo review: unknown demo product "${review.product}"`);
  if (!demoSourceSlugs.has(review.source)) errors.push(`demo review: unknown demo source "${review.source}"`);
}
for (const rating of DEMO_COMMUNITY_RATINGS) {
  if (!demoProductSlugs.has(rating.product)) errors.push(`demo rating: unknown demo product "${rating.product}"`);
}

for (const category of CATEGORIES) {
  if (category.parent_slug && !categorySlugs.has(category.parent_slug)) {
    errors.push(`category ${category.slug}: unknown parent "${category.parent_slug}"`);
  }
}

if (errors.length > 0) {
  console.error('Seed validation failed:');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Real data
// ---------------------------------------------------------------------------

const now = new Date().toISOString();
await removeDemoData(db);

for (const [index, category] of CATEGORIES.entries()) {
  await upsert(
    db,
    'categories',
    ['id', 'slug', 'name', 'parent_slug', 'description', 'scoring_profile', 'sort_order'],
    [
      `cat_${category.slug}`,
      category.slug,
      category.name,
      category.parent_slug,
      category.description,
      category.scoring_profile,
      category.sort_order || index,
    ],
    'slug',
  );
  count('categories');
}

for (const company of COMPANIES) {
  await upsert(
    db,
    'companies',
    ['id', 'slug', 'name', 'website', 'hq', 'founded_year', 'description', 'status', 'is_demo', 'created_at', 'updated_at'],
    [
      `co_${company.slug}`,
      company.slug,
      company.name,
      company.website,
      company.hq ?? null,
      company.founded_year ?? null,
      company.description,
      'active',
      0,
      now,
      now,
    ],
    'slug',
  );
  count('companies');
}

for (const source of SOURCES) {
  await upsert(
    db,
    'sources',
    [
      'id',
      'slug',
      'name',
      'url',
      'kind',
      'reliability',
      'permission_status',
      'notes',
      'endpoint',
      'schedule',
      'enabled',
      'created_at',
    ],
    [
      `src_${source.slug}`,
      source.slug,
      source.name,
      source.url,
      source.kind,
      source.reliability,
      source.permission_status,
      source.notes,
      source.endpoint ?? null,
      null,
      source.enabled ? 1 : 0,
      now,
    ],
    'slug',
    ['enabled', 'schedule', 'last_checked_at', 'last_status'],
  );
  count('sources');
}

for (const product of PRODUCTS) {
  const productId = `prd_${product.slug}`;
  const companyId = product.company ? `co_${product.company}` : null;

  await upsert(
    db,
    'products',
    [
      'id',
      'slug',
      'name',
      'company_id',
      'category_slug',
      'family',
      'version',
      'status',
      'release_date',
      'website',
      'docs_url',
      'summary',
      'description',
      'pricing_model',
      'price_cents',
      'price_currency',
      'price_kind',
      'price_period',
      'price_verified_at',
      'price_note',
      'license',
      'platforms',
      'system_requirements',
      'marketing_claims',
      'limitations',
      'known_issues',
      'evaluation_scope',
      'rating_status',
      'spudscore',
      'score_status',
      'score_confidence',
      'score_updated_at',
      'last_verified_at',
      'featured',
      'is_demo',
      'created_at',
      'updated_at',
    ],
    [
      productId,
      product.slug,
      product.name,
      companyId,
      product.category,
      product.family ?? null,
      product.version ?? null,
      product.status ?? 'released',
      product.release_date ?? null,
      product.website ?? null,
      product.docs_url ?? null,
      product.summary,
      product.description,
      product.pricing_model,
      product.price_cents ?? null,
      'USD',
      product.price_kind ?? null,
      product.price_period ?? null,
      product.price_verified_at ?? null,
      product.price_note ?? null,
      product.license ?? null,
      JSON.stringify(product.platforms ?? []),
      product.system_requirements ?? null,
      JSON.stringify(product.marketing_claims ?? []),
      JSON.stringify(product.limitations ?? []),
      JSON.stringify(product.known_issues ?? []),
      product.evaluation_scope ?? 'not_tested',
      'unrated',
      null,
      'unrated',
      'low',
      null,
      null,
      product.featured ? 1 : 0,
      0,
      now,
      now,
    ],
    'slug',
    ['rating_status', 'spudscore', 'score_status', 'score_confidence', 'score_updated_at'],
  );
  count('products');

  await db.prepare('DELETE FROM product_specs WHERE product_id = ?').bind(productId).run();
  for (const [index, item] of (product.specs ?? []).entries()) {
    await db
      .prepare(
        `INSERT INTO product_specs (id, product_id, spec_key, label, value, unit, group_name, source_id, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .bind(
        `spc_${product.slug}_${index}`,
        productId,
        item.key,
        item.label,
        item.value,
        item.unit ?? null,
        item.group,
        index,
      )
      .run();
    count('specs');
  }

  await db.prepare("DELETE FROM claim_checks WHERE product_id = ? AND is_demo = 0").bind(productId).run();
  for (const [index, claim] of (product.marketing_claims ?? []).entries()) {
    await db
      .prepare(
        `INSERT INTO claim_checks
          (id, product_id, claim, claim_source_url, status, measured, evidence, evidence_source_url, checked_at, reviewer_note, is_demo)
         VALUES (?, ?, ?, ?, 'insufficient_evidence', NULL, NULL, NULL, NULL, ?, 0)`,
      )
      .bind(
        `clm_${product.slug}_${index}`,
        productId,
        claim.claim,
        claim.source,
        'Recorded from the maker\'s own material. Not yet checked against independent evidence.',
      )
      .run();
    count('claims');
  }

  if (product.price_cents !== null && product.price_cents !== undefined && product.release_date) {
    await db
      .prepare("DELETE FROM pricing_history WHERE product_id = ? AND kind = 'msrp_launch'")
      .bind(productId)
      .run();
    await db
      .prepare(
        `INSERT INTO pricing_history (id, product_id, price_cents, currency, period, kind, recorded_at, source_url, note)
         VALUES (?, ?, ?, 'USD', ?, 'msrp_launch', ?, ?, ?)`,
      )
      .bind(
        `prc_${product.slug}_msrp`,
        productId,
        product.price_cents,
        product.price_period ?? 'one_time',
        `${product.release_date}T00:00:00Z`,
        product.website ?? null,
        product.price_note ?? null,
      )
      .run();
    count('pricing records');
  }
}

for (const experiment of PLANNED_EXPERIMENTS) {
  await upsert(
    db,
    'experiments',
    [
      'id',
      'slug',
      'title',
      'question',
      'status',
      'hardware',
      'software',
      'methodology',
      'dataset',
      'results',
      'limitations',
      'repro',
      'artifacts',
      'code_url',
      'experiment_date',
      'verification',
      'is_demo',
      'created_at',
    ],
    [
      `exp_${experiment.slug}`,
      experiment.slug,
      experiment.title,
      experiment.question,
      experiment.status,
      experiment.hardware,
      experiment.software,
      experiment.methodology,
      null,
      null,
      experiment.limitations,
      null,
      null,
      null,
      null,
      'preliminary',
      0,
      now,
    ],
    'slug',
  );
  count('planned experiments');
}

const comparisons = [
  { a: 'nvidia-geforce-rtx-4090', b: 'amd-radeon-rx-7900-xtx', label: 'RTX 4090 vs RX 7900 XTX' },
  { a: 'raspberry-pi-5-8gb', b: 'orange-pi-5', label: 'Raspberry Pi 5 vs Orange Pi 5' },
  { a: 'chatgpt-plus', b: 'claude-pro', label: 'ChatGPT Plus vs Claude Pro' },
  { a: 'claude-code', b: 'github-copilot', label: 'Claude Code vs GitHub Copilot' },
  { a: 'qwen2-5-coder-32b', b: 'mistral-small-3', label: 'Qwen2.5-Coder 32B vs Mistral Small 3' },
  { a: 'cloudflare-workers', b: 'vercel', label: 'Cloudflare Workers vs Vercel' },
];

const settings: [string, string][] = [
  ['site.name', 'The Rotten Potato'],
  ['site.tagline', "Your favorite tech company's least favorite website."],
  ['site.domain', 'therottenpotato.com'],
  ['methodology.version', 'spudscore-1.0.0'],
  ['home.popular_comparisons', JSON.stringify(comparisons)],
  ['editorial.auto_publish_enabled', 'false'],
  ['editorial.default_require_review', 'true'],
];

for (const [key, value] of settings) {
  await db
    .prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, value, now)
    .run();
  count('settings');
}

// ---------------------------------------------------------------------------
// Demo fixtures (opt-in)
// ---------------------------------------------------------------------------

if (withDemo) {
  for (const company of DEMO_COMPANIES) {
    await db
      .prepare(
        `INSERT INTO companies (id, slug, name, website, hq, founded_year, description, status, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, NULL, ?, 'active', 1, ?, ?)`,
      )
      .bind(`demo_co_${company.slug}`, company.slug, company.name, company.website, company.description, now, now)
      .run();
    count('demo companies');
  }

  for (const source of DEMO_SOURCES) {
    await db
      .prepare(
        `INSERT INTO sources (id, slug, name, url, kind, reliability, permission_status, notes, endpoint, schedule, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'link_only', ?, NULL, NULL, 0, ?)`,
      )
      .bind(
        `src_${source.slug}`,
        source.slug,
        source.name,
        source.url,
        source.kind,
        source.reliability,
        source.notes,
        now,
      )
      .run();
    count('demo sources');
  }

  for (const user of DEMO_USERS) {
    await db
      .prepare(
        `INSERT INTO users (id, email, password_hash, display_name, role, status, created_at, updated_at)
         VALUES (?, ?, 'demo-account-login-disabled', ?, 'member', 'demo', ?, ?)`,
      )
      .bind(`usr_demo_${user.slug}`, user.email, user.displayName, now, now)
      .run();
    count('demo users');
  }

  for (const product of DEMO_PRODUCTS) {
    await db
      .prepare(
        `INSERT INTO products
          (id, slug, name, company_id, category_slug, family, version, status, release_date, website, docs_url,
           summary, description, pricing_model, price_cents, price_currency, price_kind, price_period, price_verified_at,
           price_note, license, platforms, system_requirements, marketing_claims, limitations, known_issues,
           evaluation_scope, rating_status, spudscore, score_status, score_confidence, score_updated_at,
           last_verified_at, featured, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, 'released', NULL, NULL, NULL, ?, ?, ?, ?, 'USD', ?, ?, NULL, ?,
                 ?, ?, NULL, '[]', '[]', '[]', 'not_tested', 'unrated', NULL, 'unrated', 'low', NULL, NULL, 0, 1, ?, ?)`,
      )
      .bind(
        `demo_prd_${product.slug}`,
        product.slug,
        product.name,
        `demo_co_${product.company}`,
        product.category,
        product.summary,
        product.description,
        product.pricing_model,
        product.price_cents,
        product.price_cents === null ? null : 'msrp_launch',
        product.price_period ?? null,
        product.price_cents === null ? null : 'Fictional demonstration price. Not a real market price.',
        product.license,
        JSON.stringify(['Demo fixture']),
        now,
        now,
      )
      .run();
    count('demo products');

    for (const [index, item] of product.specs.entries()) {
      await db
        .prepare(
          `INSERT INTO product_specs (id, product_id, spec_key, label, value, unit, group_name, source_id, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        )
        .bind(`demo_spc_${product.slug}_${index}`, `demo_prd_${product.slug}`, item.key, item.label, item.value, item.unit ?? null, item.group, index)
        .run();
      count('demo specs');
    }
  }

  for (const [index, review] of DEMO_REVIEWS.entries()) {
    const source = DEMO_SOURCES.find((item) => item.slug === review.source);
    await db
      .prepare(
        `INSERT INTO reviews
          (id, product_id, source_id, publisher, author, title, url, published_at, score_raw, score_scale, score_pct,
           excerpt, summary, verdict, version_note, coi_flag, status, is_demo, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 100, ?, ?, ?, ?, NULL, 0, 'accepted', 1, ?)`,
      )
      .bind(
        `demo_rev_${review.product}_${index}`,
        `demo_prd_${review.product}`,
        `src_${review.source}`,
        source?.name ?? 'Demo fixture source',
        review.title,
        `https://example.invalid/demo-review/${review.product}/${index}`,
        review.publishedAt,
        review.scorePct,
        review.scorePct,
        DEMO_REVIEW_EXCERPT,
        DEMO_REVIEW_SUMMARY,
        review.verdict,
        now,
      )
      .run();
    count('demo reviews');
  }

  for (const [index, rating] of DEMO_COMMUNITY_RATINGS.entries()) {
    await db
      .prepare(
        `INSERT INTO community_reviews
          (id, product_id, user_id, rating, title, body, ownership, usage_period, disclosure, status, moderation_note,
           helpful_yes, helpful_no, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, '6 months', 'Demonstration fixture', 'approved', NULL, ?, 0, ?, 1)`,
      )
      .bind(
        `demo_cr_${rating.product}_${index}`,
        `demo_prd_${rating.product}`,
        `usr_demo_${rating.user}`,
        rating.rating,
        rating.title,
        rating.body,
        rating.ownership,
        index % 6,
        '2026-10-01T12:00:00Z',
      )
      .run();
    count('demo community ratings');
  }

  for (const experiment of DEMO_EXPERIMENTS) {
    await db
      .prepare(
        `INSERT INTO experiments
          (id, slug, title, question, status, hardware, software, methodology, dataset, results, limitations, repro,
           artifacts, code_url, experiment_date, verification, is_demo, created_at)
         VALUES (?, ?, ?, ?, 'complete', ?, ?, ?, NULL, ?, ?, ?, NULL, NULL, '2026-11-20', 'internal_verified', 1, ?)`,
      )
      .bind(
        `exp_${experiment.slug}`,
        experiment.slug,
        experiment.title,
        experiment.question,
        JSON.stringify({ note: 'Fictional hardware configuration for layout review' }),
        JSON.stringify({ note: 'Fictional software configuration for layout review' }),
        'Fixture method written for development. No real measurement took place.',
        JSON.stringify(experiment.results),
        'Fixture limitations. Values here are invented.',
        'Fixture reproduction steps. Do not attempt to reproduce: the products do not exist.',
        now,
      )
      .run();
    count('demo experiments');

    for (const dimension of experiment.dimensions) {
      await db
        .prepare(
          `INSERT INTO benchmarks
            (id, product_id, experiment_id, source_id, test_key, test_label, metric, value, unit, config, verification, is_demo, recorded_at)
           VALUES (?, ?, ?, NULL, ?, ?, 'normalised_score', ?, 'score', NULL, 'internal_verified', 1, ?)`,
        )
        .bind(
          `demo_bm_${experiment.slug}_${dimension.key}`,
          `demo_prd_${experiment.product}`,
          `exp_${experiment.slug}`,
          `dim:${dimension.key}`,
          dimension.label,
          dimension.value,
          now,
        )
        .run();
      count('demo lab dimensions');
    }
  }

  for (const article of DEMO_ARTICLES) {
    await db
      .prepare(
        `INSERT INTO articles
          (id, slug, title, dek, body_md, division, format, author_name, author_role, status, hero_note, seo_title,
           seo_description, featured, sponsored, ai_assisted, correction_note, published_at, scheduled_for,
           created_at, updated_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'The Rotten Potato Editorial Desk (demo)', 'Demonstration fixture',
                 'draft', NULL, NULL, NULL, ?, 0, 0, NULL, NULL, NULL, ?, ?, 1)`,
      )
      .bind(
        `demo_art_${article.slug}`,
        article.slug,
        article.title,
        article.dek,
        article.body_md,
        article.division,
        article.format,
        article.featured ? 1 : 0,
        now,
        now,
      )
      .run();
    count('demo articles');

    for (const productSlug of article.products) {
      await db
        .prepare('INSERT INTO article_products (article_id, product_id) VALUES (?, ?)')
        .bind(`demo_art_${article.slug}`, `demo_prd_${productSlug}`)
        .run();
    }
    for (const tag of ['demo', article.division]) {
      await db
        .prepare('INSERT INTO article_tags (article_id, tag) VALUES (?, ?)')
        .bind(`demo_art_${article.slug}`, tag)
        .run();
    }
  }

  // Fixtures exercise the real scoring engine so its maths can be reviewed, but
  // their results are then taken back out of the product row: a fictional score
  // must never sit in a production rating column.
  for (const product of DEMO_PRODUCTS) {
    await recalculateProductScore(db, `demo_prd_${product.slug}`);
  }
  await db
    .prepare(
      `UPDATE products SET spudscore = NULL, score_status = 'unrated', score_confidence = 'low',
         score_updated_at = NULL, rating_status = 'unrated' WHERE is_demo = 1`,
    )
    .run();
  count('demo score snapshots (product row reset to unrated)', DEMO_PRODUCTS.length);
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`\nSeeded ${databasePath}${withDemo ? ' (with demo fixtures)' : ' (real data only)'}\n`);
for (const [what, amount] of counters) {
  console.log(`  ${what.padEnd(26)} ${amount}`);
}

const realReviews = await scalar(db, 'SELECT COUNT(*) AS c FROM reviews WHERE is_demo = 0');
const realBenchmarks = await scalar(db, 'SELECT COUNT(*) AS c FROM benchmarks WHERE is_demo = 0');
const realArticles = await scalar(db, 'SELECT COUNT(*) AS c FROM articles WHERE is_demo = 0');
const realCommunity = await scalar(db, 'SELECT COUNT(*) AS c FROM community_reviews WHERE is_demo = 0');
const demoRows = await scalar(
  db,
  `SELECT (SELECT COUNT(*) FROM products WHERE is_demo = 1)
        + (SELECT COUNT(*) FROM reviews WHERE is_demo = 1)
        + (SELECT COUNT(*) FROM articles WHERE is_demo = 1) AS c`,
);
const productsTotal = await scalar(db, "SELECT COUNT(*) AS c FROM products WHERE is_demo = 0");
const rated = await scalar(db, "SELECT COUNT(*) AS c FROM products WHERE is_demo = 0 AND score_status = 'rated'");

console.log('\nIntegrity checks');
console.log(`  real reviews              ${realReviews}`);
console.log(`  real benchmarks           ${realBenchmarks}`);
console.log(`  real articles             ${realArticles}`);
console.log(`  real community ratings    ${realCommunity}`);
console.log(`  products (real)           ${productsTotal}`);
console.log(`  products rated (real)     ${rated}`);
console.log(`  demo rows present         ${demoRows}${withDemo ? ' (expected: demo mode)' : ' (expected: 0)'}`);
console.log(
  '\nEvery real product starts unrated. That is intentional: no evidence has been collected yet, and the platform does not invent it.\n',
);
