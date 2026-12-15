#!/usr/bin/env bun
/**
 * Product media discovery.
 *
 * This job finds *candidates*, never published images. It reads a product's
 * official page, honours robots.txt, and records the image URL and the page it
 * came from as a `candidate` row in product_media. An editor must then verify
 * the manufacturer, model, licence and attribution before anything is shown.
 *
 * It never downloads an image, never bypasses an access control, and never
 * assumes that a public URL is licensed for reuse.
 *
 * Usage:
 *   bun run scripts/discover-media.ts                 # dry run, prints candidates
 *   bun run scripts/discover-media.ts --apply         # writes candidate rows
 *   bun run scripts/discover-media.ts --limit 5       # fewer products
 *   bun run scripts/discover-media.ts --product slug  # one product
 */

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const DB_PATH = process.env.DB_PATH ?? resolve(import.meta.dir, '..', '.data', 'rottenpotato.db');
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const limitArg = args.indexOf('--limit');
const limit = limitArg >= 0 ? Math.max(1, Number(args[limitArg + 1] ?? 10)) : 10;
const slugArg = args.indexOf('--product');
const onlySlug: string | null = slugArg >= 0 ? (args[slugArg + 1] ?? null) : null;

if (!existsSync(DB_PATH)) {
  console.error(`No database at ${DB_PATH}. Discovery needs the local database; it never creates one.`);
  process.exit(2);
}

const db = new Database(DB_PATH, { readonly: !apply });

const hasMediaTable = Boolean(
  db.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'product_media'").get(),
);
if (!hasMediaTable) {
  console.error('The product_media table does not exist yet. Start the app once so the schema is applied, then retry.');
  process.exit(2);
}

interface Product {
  id: string;
  slug: string;
  name: string;
  website: string | null;
  company_name: string | null;
}

interface MediaRow {
  id: string;
  product_id: string;
  source_url: string | null;
  verification_status: string;
}

const products = db
  .query<Product, [string | null, string | null, number]>(
    `SELECT p.id, p.slug, p.name, p.website, c.name AS company_name
     FROM products p LEFT JOIN companies c ON c.id = p.company_id
     WHERE p.is_demo = 0
       AND p.website IS NOT NULL AND p.website LIKE 'https://%'
       AND NOT EXISTS (
         SELECT 1 FROM product_media m
         WHERE m.product_id = p.id AND m.verification_status IN ('approved', 'candidate')
       )
       AND (? IS NULL OR p.slug = ?)
     ORDER BY p.name LIMIT ?`,
  )
  .all(onlySlug, onlySlug, limit);

if (products.length === 0) {
  console.log('No eligible products. Every product either has media, has no official URL, or was filtered out.');
  process.exit(0);
}

const robotsCache = new Map<string, string[]>();

function robotsAllows(origin: string, path: string): Promise<boolean> {
  return (async () => {
    let rules = robotsCache.get(origin);
    if (!rules) {
      rules = [];
      try {
        const response = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(8000) });
        if (response.ok) {
          let applies = false;
          for (const raw of (await response.text()).split(/\r?\n/)) {
            const line = raw.replace(/#.*$/, '').trim();
            const [key, ...rest] = line.split(':');
            const value = rest.join(':').trim();
            if (!key || !value) continue;
            const field = key.toLowerCase();
            if (field === 'user-agent') applies = value === '*';
            else if (applies && field === 'disallow' && value === '/') rules.push('/');
            else if (applies && field === 'disallow' && value) rules.push(value);
          }
        }
      } catch {
        // No readable robots.txt means we cannot establish permission: skip.
        rules = ['/'];
      }
      robotsCache.set(origin, rules);
    }
    return !rules.some((rule) => path.startsWith(rule));
  })();
}

function meta(html: string, property: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${property}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

interface Candidate {
  product: Product;
  pageUrl: string;
  imageUrl: string;
  kind: 'product_photo' | 'logo';
  note: string;
}

const candidates: Candidate[] = [];
const skipped: string[] = [];

for (const product of products) {
  const pageUrl = product.website as string;
  let origin: string;
  let path: string;
  try {
    const parsed = new URL(pageUrl);
    origin = parsed.origin;
    path = parsed.pathname + parsed.search;
  } catch {
    skipped.push(`${product.slug}: invalid URL`);
    continue;
  }
  if (!(await robotsAllows(origin, path))) {
    skipped.push(`${product.slug}: robots.txt disallows ${path}`);
    continue;
  }
  try {
    const response = await fetch(pageUrl, {
      signal: AbortSignal.timeout(12000),
      headers: { 'user-agent': 'TheRottenPotatoMediaResearch/1.0 (+https://therottenpotato.com/data-sources)' },
      redirect: 'follow',
    });
    if (!response.ok) {
      skipped.push(`${product.slug}: HTTP ${response.status}`);
      continue;
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html')) {
      skipped.push(`${product.slug}: not HTML (${contentType})`);
      continue;
    }
    const html = (await response.text()).slice(0, 400_000);
    const image = meta(html, 'og:image');
    if (!image) {
      skipped.push(`${product.slug}: no og:image on the official page`);
      continue;
    }
    const absolute = new URL(image, pageUrl).toString();
    candidates.push({
      product,
      pageUrl,
      imageUrl: absolute,
      kind: 'product_photo',
      note: `og:image found on the official page. Licence and model accuracy are NOT verified. Source page: ${pageUrl}`,
    });
    // Be polite: one request per second at most.
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000));
  } catch (error) {
    skipped.push(`${product.slug}: ${(error as Error).message}`);
  }
}

console.log(`Products checked: ${products.length}. Candidates: ${candidates.length}. Skipped: ${skipped.length}.`);
for (const row of skipped) console.log(`  skip  ${row}`);
for (const row of candidates) {
  console.log(`  find  ${row.product.slug} -> ${row.imageUrl}`);
  console.log(`        page ${row.pageUrl}`);
}

if (!apply) {
  console.log('\nDry run. Nothing was written. Re-run with --apply to add these as candidates for review.');
  process.exit(0);
}

const insert = db.query(
  `INSERT INTO product_media
     (id, product_id, kind, source_url, source_org, source_title, license_name, attribution,
      acquired_at, verification_status, verification_note, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'candidate', ?, ?, ?)`,
);
const exists = db.query<MediaRow, [string, string]>(
  `SELECT id, product_id, source_url, verification_status FROM product_media WHERE product_id = ? AND source_url = ?`,
);

let written = 0;
let duplicates = 0;
const now = new Date().toISOString();
for (const row of candidates) {
  if (exists.get(row.product.id, row.imageUrl)) {
    duplicates += 1;
    continue;
  }
  const id = `med_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  insert.run(
    id,
    row.product.id,
    row.kind,
    row.imageUrl,
    row.product.company_name ?? new URL(row.pageUrl).hostname,
    `${row.product.name} official page`,
    now,
    row.note,
    now,
    now,
  );
  written += 1;
}
console.log(`\nCandidates written: ${written}. Duplicates skipped: ${duplicates}.`);
console.log('They are NOT published. Review each one at /admin/media before approval.');
