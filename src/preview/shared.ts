import type { D1Database } from '../lib/d1';
import type { ArticleRow, CategoryRow, ExperimentRow, ProductRow, ProductBundle } from '../lib/repo';
import { all, one } from '../lib/db';
import { html, type RawHtml } from '../lib/html';
import { categoryCounts, getProductBundle, getProductsBySlugs, listCategories } from '../lib/repo';

/**
 * Shared data and page shell for the design concepts.
 *
 * Concepts are prototypes: they read the same database as the live site, but
 * they never write and they are never linked from production navigation. The
 * shell keeps the document boilerplate, the demo labelling and the concept
 * switcher in one place so each concept can concentrate on composition.
 */

export type ConceptId = 'a' | 'b' | 'c';

export interface PreviewProduct extends ProductRow {
  review_count: number;
  media: ApprovedMedia | null;
}

/** An approved row from product_media. Nothing else may stand in for a product. */
export interface ApprovedMedia {
  id: string;
  product_id: string;
  kind: string;
  storage_key: string | null;
  external_url: string | null;
  attribution: string | null;
  license_name: string | null;
  width: number | null;
  height: number | null;
}

/**
 * Approved product media, keyed by product id. Older databases do not have the
 * table yet, so a missing table returns an empty map instead of breaking the
 * page: every product then shows the honest placeholder.
 */
export async function loadApprovedMedia(db: D1Database): Promise<Map<string, ApprovedMedia>> {
  try {
    const rows = await all<ApprovedMedia>(
      db,
      `SELECT id, product_id, kind, storage_key, external_url, attribution, license_name, width, height
       FROM product_media
       WHERE verification_status = 'approved'
       ORDER BY is_primary DESC, COALESCE(verified_at, created_at) DESC`,
    );
    const map = new Map<string, ApprovedMedia>();
    for (const row of rows) if (!map.has(row.product_id)) map.set(row.product_id, row);
    return map;
  } catch {
    return new Map();
  }
}

/** Same-origin storage key or an approved external URL. */
export function mediaSrc(media: ApprovedMedia): string | null {
  if (media.storage_key) return `/${media.storage_key.replace(/^\/+/, '')}`;
  if (media.external_url) return media.external_url;
  return null;
}

export interface PreviewData {
  products: PreviewProduct[];
  rated: PreviewProduct[];
  newest: PreviewProduct[];
  categories: CategoryRow[];
  counts: Record<string, number>;
  articles: ArticleRow[];
  experiments: ExperimentRow[];
  comparisons: { a: PreviewProduct; b: PreviewProduct; label: string }[];
}

const REVIEW_COUNTS = `SELECT product_id, COUNT(*) AS c FROM reviews
  WHERE status = 'accepted' AND is_demo = 0 GROUP BY product_id`;

export async function loadPreview(db: D1Database, demo: boolean): Promise<PreviewData> {
  const demoProduct = demo ? '' : 'AND p.is_demo = 0';
  const demoArticle = demo ? '' : 'AND a.is_demo = 0';
  const [products, categories, articles, experiments, counts, countRows] = await Promise.all([
    all<ProductRow>(
      db,
      `SELECT p.*, c.name AS company_name, c.slug AS company_slug, cat.name AS category_name
       FROM products p
       LEFT JOIN companies c ON c.id = p.company_id
       LEFT JOIN categories cat ON cat.slug = p.category_slug
       WHERE 1 = 1 ${demoProduct}
       ORDER BY (p.spudscore IS NULL), p.spudscore DESC, p.name`,
    ),
    listCategories(db),
    all<ArticleRow>(
      db,
      `SELECT a.* FROM articles a WHERE a.status = 'published' ${demoArticle}
       ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT 30`,
    ),
    all<ExperimentRow>(
      db,
      `SELECT * FROM experiments ${demo ? '' : 'WHERE is_demo = 0'}
       ORDER BY COALESCE(experiment_date, created_at) DESC LIMIT 4`,
    ),
    categoryCounts(db, demo),
    all<{ product_id: string; c: number }>(db, REVIEW_COUNTS),
  ]);

  const reviewCount = new Map(countRows.map((row) => [row.product_id, Number(row.c)]));
  const media = await loadApprovedMedia(db);
  const withCounts: PreviewProduct[] = products.map((product) => ({
    ...product,
    review_count: reviewCount.get(product.id) ?? 0,
    media: media.get(product.id) ?? null,
  }));
  const rated = withCounts.filter((product) => product.score_status === 'rated');
  const newest = [...withCounts]
    .sort((a, b) => String(b.release_date ?? b.created_at).localeCompare(String(a.release_date ?? a.created_at)))
    .slice(0, 8);

  const pairs: { a: string; b: string; label: string }[] = [
    { a: 'nvidia-geforce-rtx-4070-super', b: 'nvidia-geforce-rtx-4060', label: 'RTX 4070 Super vs RTX 4060' },
    { a: 'raspberry-pi-5', b: 'raspberry-pi-zero-2-w', label: 'Pi 5 vs Pi Zero 2 W' },
    { a: 'chatgpt-plus', b: 'claude-pro', label: 'ChatGPT Plus vs Claude Pro' },
  ];
  const pairRows = await getProductsBySlugs(db, pairs.flatMap((pair) => [pair.a, pair.b]));
  const bySlug = new Map(pairRows.map((row) => [row.slug, row as PreviewProduct]));
  const comparisons = pairs
    .map((pair) => {
      const a = bySlug.get(pair.a);
      const b = bySlug.get(pair.b);
      if (!a || !b) return null;
      return { a, b, label: pair.label };
    })
    .filter((value): value is { a: PreviewProduct; b: PreviewProduct; label: string } => value !== null);

  return { products: withCounts, rated, newest, categories, counts, articles, experiments, comparisons };
}

export interface PreviewBundle extends ProductBundle {
  media: ApprovedMedia | null;
}

export async function loadPreviewProduct(
  db: D1Database,
  slug: string,
  demo: boolean,
): Promise<PreviewBundle | null> {
  const row = await one<ProductRow>(
    db,
    `SELECT p.*, c.name AS company_name, c.slug AS company_slug, cat.name AS category_name
     FROM products p
     LEFT JOIN companies c ON c.id = p.company_id
     LEFT JOIN categories cat ON cat.slug = p.category_slug
     WHERE p.slug = ? AND (? = 1 OR p.is_demo = 0)`,
    [slug, demo ? 1 : 0],
  );
  if (!row) return null;
  const bundle = await getProductBundle(db, row, demo);
  const media = await loadApprovedMedia(db);
  return { ...bundle, media: media.get(row.id) ?? null };
}

/**
 * Brand assets in use. Mascot poses are the owner-approved illustrations from
 * `public/img/brand/mascot/`; nothing here depicts a real product.
 */
export const IMG = {
  mascotHero: '/img/brand/mascot/mascot-hood-up-1000.webp',
  mascotHero640: '/img/brand/mascot/mascot-hood-up-640.webp',
  mascotHero480: '/img/brand/mascot/mascot-hood-up-480.webp',
  mascotStanding: '/img/brand/mascot/mascot-standing-640.webp',
  mascotStanding480: '/img/brand/mascot/mascot-standing-480.webp',
  mascotCrossed: '/img/brand/mascot/mascot-arms-crossed-640.webp',
  mascotCrossed480: '/img/brand/mascot/mascot-arms-crossed-480.webp',
  mascotCloseUp: '/img/brand/mascot/mascot-close-up-640.webp',
  mascotCloseUp480: '/img/brand/mascot/mascot-close-up-480.webp',
  mascotNo: '/img/brand/mascot/mascot-thumbs-down-640.webp',
  mascotNo480: '/img/brand/mascot/mascot-thumbs-down-480.webp',
} as const;

export interface ShellOptions {
  title: string;
  concept: ConceptId;
  conceptName: string;
  css?: string[];
  fonts?: string;
  bodyClass?: string;
  body: RawHtml;
  /** Extra inline head content, e.g. a favicon override. */
  head?: RawHtml;
}

export const CONCEPTS: { id: ConceptId; name: string; route: string; summary: string }[] = [
  {
    id: 'a',
    name: 'Concept A — The Verdict Desk',
    route: '/preview/a',
    summary: 'A bright consumer review platform. Big scores, big product images, fast comparisons.',
  },
  {
    id: 'b',
    name: 'Concept B — The Magazine',
    route: '/preview/b',
    summary: 'A technology publication. Editorial covers, long reads, scores as a stamp of approval.',
  },
  {
    id: 'c',
    name: 'Concept C — The Spud Scout',
    route: '/preview/c',
    summary: 'A playful discovery feed. Mascot reactions, collections and quick verdicts.',
  },
];

export function previewShell(options: ShellOptions): RawHtml {
  const concept = CONCEPTS.find((entry) => entry.id === options.concept);
  return html`<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>${options.title} · The Rotten Potato</title>
<meta name="description" content="Design preview for The Rotten Potato. Not the live site." />
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
${options.fonts ? html`<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="${options.fonts}" />` : null}
<link rel="stylesheet" href="/css/preview-chrome.css" />
${(options.css ?? []).map((href) => html`<link rel="stylesheet" href="${href}" />`)}
${options.head ?? null}
</head>
<body class="concept-body ${options.bodyClass ?? ''}" data-concept="${options.concept}">
<div class="concept-switch" role="navigation" aria-label="Design previews">
  <span class="concept-switch__tag">Design preview ${options.concept.toUpperCase()}</span>
  <span class="concept-switch__name">${concept?.name ?? options.conceptName}</span>
  <span class="concept-switch__note">Not live. Demo content is labelled.</span>
  <span class="concept-switch__links">
    <a href="/preview">All concepts</a>
    <a href="/preview/a">A</a>
    <a href="/preview/b">B</a>
    <a href="/preview/c">C</a>
  </span>
</div>
${options.body}
</body>
</html>`;
}

/** Small, consistent marker for fixture rows so no prototype passes demo data as real. */
export function demoTag(isDemo: boolean | number | null | undefined): RawHtml {
  return Number(isDemo) === 1 ? html`<span class="demo-tag">Demo</span>` : html`` as unknown as RawHtml;
}

export function money(product: { price_cents: number | null; price_currency: string | null; price_period: string | null; pricing_model: string }): string {
  if (product.price_cents == null) return product.pricing_model === 'subscription' ? 'Subscription' : 'Price not checked';
  const amount = product.price_cents / 100;
  const currency = product.price_currency ?? 'USD';
  const symbol = currency === 'USD' ? '$' : currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : `${currency} `;
  const value = Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(2);
  const period = product.price_period && product.price_period !== 'one_time' ? `/${product.price_period}` : '';
  return `${symbol}${value}${period}`;
}
