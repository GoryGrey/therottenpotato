/**
 * Add new real products, companies and categories without touching existing records.
 *
 *   bun run scripts/add-products.ts                 write missing rows
 *   bun run scripts/add-products.ts --dry-run       report only
 *
 * Products are validated against the seed files, then inserted only when the
 * slug is not already in the database. Existing product rows are never updated
 * except to fill a missing company_id (never overwrite one). Rating fields are
 * left exactly as they are, so new products start unrated and existing scores
 * are not recalculated here.
 */

import { CATEGORIES } from '../data/categories';
import { COMPANIES } from '../data/companies';
import { PRODUCTS } from '../data/products';
import { all, audit, ensureSchema, exec, one } from '../src/lib/db';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

function locked(error: unknown): boolean {
  return /database is locked|SQLITE_BUSY/i.test(String(error));
}

async function write<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (!locked(error) || attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw new Error('unreachable');
}

const db = createLocalD1(databasePath);
await ensureSchema(db);

// Validation before any write.
const categorySlugs = new Set(CATEGORIES.map((category) => category.slug));
const companySlugs = new Set(COMPANIES.map((company) => company.slug));
const errors: string[] = [];
for (const product of PRODUCTS) {
  if (!categorySlugs.has(product.category)) errors.push(`product ${product.slug}: unknown category "${product.category}"`);
  if (product.company && !companySlugs.has(product.company)) {
    errors.push(`product ${product.slug}: unknown company "${product.company}"`);
  }
  for (const claim of product.marketing_claims ?? []) {
    if (!/^https?:\/\//.test(claim.source)) errors.push(`product ${product.slug}: claim source is not a URL`);
  }
}
if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const now = new Date().toISOString();
const report = {
  database: databasePath,
  dryRun,
  categoriesAdded: [] as string[],
  companiesAdded: [] as string[],
  productsAdded: [] as string[],
  companiesLinked: [] as string[],
  specsAdded: 0,
  claimsAdded: 0,
  pricesAdded: 0,
};

// Categories
for (const [index, category] of CATEGORIES.entries()) {
  const existing = await one<{ slug: string }>(db, 'SELECT slug FROM categories WHERE slug = ?', [category.slug]);
  if (existing) continue;
  report.categoriesAdded.push(category.slug);
  if (dryRun) continue;
  await write(() =>
    exec(
      db,
      `INSERT INTO categories (id, slug, name, parent_slug, description, scoring_profile, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        `cat_${category.slug}`,
        category.slug,
        category.name,
        category.parent_slug,
        category.description,
        category.scoring_profile,
        category.sort_order || index,
      ],
    ),
  );
}

// Companies
for (const company of COMPANIES) {
  const existing = await one<{ slug: string }>(db, 'SELECT slug FROM companies WHERE slug = ?', [company.slug]);
  if (existing) continue;
  report.companiesAdded.push(company.slug);
  if (dryRun) continue;
  await write(() =>
    exec(
      db,
      `INSERT INTO companies (id, slug, name, website, hq, founded_year, description, status, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
      [
        `co_${company.slug}`,
        company.slug,
        company.name,
        company.website,
        company.hq ?? null,
        company.founded_year ?? null,
        company.description,
        now,
        now,
      ],
    ),
  );
}

// Products
for (const product of PRODUCTS) {
  const existing = await one<{ id: string; company_id: string | null }>(
    db,
    'SELECT id, company_id FROM products WHERE slug = ?',
    [product.slug],
  );
  const companyId = product.company ? `co_${product.company}` : null;

  if (existing) {
    if (companyId && !existing.company_id) {
      report.companiesLinked.push(product.slug);
      if (!dryRun) {
        await write(() =>
          exec(db, 'UPDATE products SET company_id = ?, updated_at = ? WHERE id = ? AND company_id IS NULL', [
            companyId,
            now,
            existing.id,
          ]),
        );
      }
    }
    continue;
  }

  report.productsAdded.push(product.slug);
  if (dryRun) continue;

  await write(async () => {
    await exec(
      db,
      `INSERT INTO products (
         id, slug, name, company_id, category_slug, family, version, status, release_date, website, docs_url,
         summary, description, pricing_model, price_cents, price_currency, price_kind, price_period,
         price_verified_at, price_note, license, platforms, system_requirements, marketing_claims,
         limitations, known_issues, evaluation_scope, rating_status, spudscore, score_status,
         score_confidence, score_updated_at, last_verified_at, featured, is_demo, created_at, updated_at
       ) VALUES (
         ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
         ?, ?, ?, ?, 'USD', ?, ?,
         ?, ?, ?, ?, ?, ?,
         ?, ?, 'not_tested', 'unrated', NULL, 'unrated',
         'low', NULL, NULL, ?, 0, ?, ?
       )`,
      [
        `prd_${product.slug}`,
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
        product.featured ? 1 : 0,
        now,
        now,
      ],
    );

    for (const [index, item] of (product.specs ?? []).entries()) {
      await exec(
        db,
        `INSERT INTO product_specs (id, product_id, spec_key, label, value, unit, group_name, source_id, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          `spc_${product.slug}_${index}`,
          `prd_${product.slug}`,
          item.key,
          item.label,
          item.value,
          item.unit ?? null,
          item.group,
          index,
        ],
      );
      report.specsAdded += 1;
    }

    for (const [index, claim] of (product.marketing_claims ?? []).entries()) {
      await exec(
        db,
        `INSERT INTO claim_checks
           (id, product_id, claim, claim_source_url, status, measured, evidence, evidence_source_url, checked_at, reviewer_note, is_demo)
         VALUES (?, ?, ?, ?, 'insufficient_evidence', NULL, NULL, NULL, NULL, ?, 0)`,
        [
          `clm_${product.slug}_${index}`,
          `prd_${product.slug}`,
          claim.claim,
          claim.source,
          "Recorded from the maker's own material. Not yet checked against independent evidence.",
        ],
      );
      report.claimsAdded += 1;
    }

    if (product.price_cents != null && product.release_date) {
      await exec(
        db,
        `INSERT INTO pricing_history (id, product_id, price_cents, currency, period, kind, recorded_at, source_url, note)
         VALUES (?, ?, ?, 'USD', ?, 'msrp_launch', ?, ?, ?)`,
        [
          `prc_${product.slug}_msrp`,
          `prd_${product.slug}`,
          product.price_cents,
          product.price_period ?? 'one_time',
          `${product.release_date}T00:00:00Z`,
          product.website ?? null,
          product.price_note ?? null,
        ],
      );
      report.pricesAdded += 1;
    }
  });
}

if (!dryRun && report.productsAdded.length > 0) {
  await write(() =>
    audit(
      db,
      { id: 'local-catalog', label: 'Catalog expansion (15 December 2026)' },
      'products.add',
      'products',
      report.productsAdded.join(','),
      `Added ${report.productsAdded.length} products verified against maker sources.`,
    ),
  );
}

const totals = await all<{ products: number; companies: number; categories: number }>(
  db,
  `SELECT (SELECT COUNT(*) FROM products WHERE is_demo = 0) AS products,
          (SELECT COUNT(*) FROM companies WHERE is_demo = 0) AS companies,
          (SELECT COUNT(*) FROM categories) AS categories`,
);
console.log(JSON.stringify({ ...report, totals: totals[0] }, null, 2));
if (dryRun) console.log('Dry run: nothing was written.');
