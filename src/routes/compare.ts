import { Hono } from 'hono';
import type { AppEnv } from '../lib/env';
import { layout } from '../views/layout';
import { compareBody, type CompareColumn, type Compatibility } from '../views/compare';
import { getProductBundle, getProductsBySlugs, listCategories, listProducts, type CategoryRow } from '../lib/repo';
import { truncate } from '../lib/html';

export const routes = new Hono<AppEnv>();

const MAX_PRODUCTS = 4;

function computeCompatibility(columns: CompareColumn[], categories: CategoryRow[]): Compatibility {
  if (columns.length < 2) return 'same';
  const categoryMap = new Map(categories.map((category) => [category.slug, category]));
  const slugs = new Set(columns.map((column) => column.product.category_slug));
  if (slugs.size === 1) return 'same';

  const profiles = new Set(columns.map((column) => categoryMap.get(column.product.category_slug)?.scoring_profile ?? column.product.category_slug));
  if (profiles.size === 1) return 'related';

  // Sharing a parent category is not enough: a GPU and a single-board computer
  // live under "hardware" but cannot be compared on the same measurements.
  return 'mixed';
}

routes.get('/compare', async (c) => {
  const demo = c.get('demoMode');
  const rawQueries = c.req.queries('products') ?? [];
  const requested = rawQueries
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[a-z0-9][a-z0-9-]{0,90}$/.test(value));
  const selected = [...new Set(requested)].slice(0, MAX_PRODUCTS);

  const [found, categories, allProducts] = await Promise.all([
    getProductsBySlugs(c.env.DB, selected),
    listCategories(c.env.DB),
    listProducts(c.env.DB, { perPage: 60, demo, sort: 'name' }).then((result) => result.rows),
  ]);

  const visible = found.filter((product) => demo || product.is_demo === 0);
  // Preserve the order the user asked for, and drop slugs that do not exist.
  const ordered = selected
    .map((slug) => visible.find((product) => product.slug === slug))
    .filter((product): product is NonNullable<typeof product> => Boolean(product));

  const columns: CompareColumn[] = await Promise.all(
          ordered.map(async (product) => ({ product, bundle: await getProductBundle(c.env.DB, product, demo) })),
  );

  const compatibility = computeCompatibility(columns, categories);
  const names = columns.map((column) => column.product.name).join(' vs ');
  const description =
    columns.length >= 2
      ? `Side-by-side comparison of ${names}: price, specifications, scores, marketing claims and verified test results.`
      : 'Compare technology products on price, specifications, ratings, marketing claims and verified test results.';

  return c.html(
    layout(
      c,
      {
        title: columns.length >= 2 ? `${names} compared` : 'Compare products',
        description: truncate(description, 158),
        path: `/compare${selected.length > 0 ? `?products=${selected.join(',')}` : ''}`,
        noindex: columns.length < 2 || compatibility === 'mixed',
      },
      // A one-product "comparison" is not a comparison: show the picker instead.
      compareBody({ columns: columns.length >= 2 ? columns : [], compatibility, categories, allProducts }, selected),
    ).toString(),
  );
});
