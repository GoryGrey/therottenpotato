import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { all, one } from '../lib/db';
import { rateLimit } from '../lib/auth';
import { SCHEMA_VERSION } from '../lib/schema';
import { formatPrice } from '../lib/format';
import { getProductBySlug, listProducts, getSource } from '../lib/repo';
import { runIngestion } from '../lib/ingest';
import { recalculateAll } from '../lib/score-runner';

/**
 * Public JSON API plus the authenticated ingestion endpoints used by external
 * research workers. Every response is JSON. Demo rows are never exposed.
 */

export const routes = new Hono<AppEnv>();

function jsonError(c: Context<AppEnv>, status: number, code: string, message: string) {
  c.header('Cache-Control', 'no-store');
  return c.json({ error: { code, message } }, status as 400);
}

function count(value: number | string | null | undefined, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

routes.get('/api/health', (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json({
    ok: true,
    service: 'the-rotten-potato',
    schemaVersion: SCHEMA_VERSION,
    time: new Date().toISOString(),
  });
});

routes.get('/api/products', async (c) => {
  const q = c.req.query();
  const limit = Math.min(50, Math.max(1, count(q.limit, 20)));
  const offset = Math.max(0, count(q.offset, 0));
  const result = await listProducts(c.env.DB, {
    category: q.category,
    company: q.company,
    q: q.q,
    sort: q.sort,
    perPage: limit,
    page: Math.floor(offset / limit) + 1,
    demo: false,
  });
  c.header('Cache-Control', 'public, max-age=300, s-maxage=300');
  return c.json({
    data: result.rows.map((product) => ({
      slug: product.slug,
      name: product.name,
      company: product.company_name,
      category: product.category_slug,
      status: product.status,
      releaseDate: product.release_date,
      summary: product.summary,
      spudscore: product.spudscore,
      scoreStatus: product.score_status,
      confidence: product.score_confidence,
      price: product.price_cents === null ? null : formatPrice(product.price_cents, product.price_currency, product.price_period),
      priceKind: product.price_kind,
      lastVerifiedAt: product.last_verified_at,
      url: `/product/${product.slug}`,
    })),
    pagination: { total: result.total, limit, offset, pages: result.pages },
    methodology: 'spudscore-1.0.0',
  });
});

routes.get('/api/products/:slug', async (c) => {
  const slug = c.req.param('slug');
  const product = await getProductBySlug(c.env.DB, slug);
  if (!product || product.is_demo === 1) {
    return jsonError(c, 404, 'not_found', 'No product with that slug.');
  }
  const [snapshot, reviewCounts, sourceCount, benchmarkCount, communityCount] = await Promise.all([
    one<{ overall: number | null; confidence: string; computed_at: string; details: string | null }>(
      c.env.DB,
      'SELECT overall, confidence, computed_at, details FROM score_snapshots WHERE product_id = ? ORDER BY computed_at DESC LIMIT 1',
      [product.id],
    ),
    one<{ accepted: number; pending: number }>(
      c.env.DB,
      "SELECT SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END) AS accepted, SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending FROM reviews WHERE product_id = ? AND is_demo = 0",
      [product.id],
    ),
    one<{ c: number }>(
      c.env.DB,
      "SELECT COUNT(DISTINCT source_id) AS c FROM reviews WHERE product_id = ? AND status = 'accepted' AND is_demo = 0",
      [product.id],
    ),
    one<{ c: number }>(c.env.DB, 'SELECT COUNT(*) AS c FROM benchmarks WHERE product_id = ? AND is_demo = 0', [product.id]),
    one<{ c: number }>(
      c.env.DB,
      "SELECT COUNT(*) AS c FROM community_reviews WHERE product_id = ? AND status = 'approved'",
      [product.id],
    ),
  ]);
  c.header('Cache-Control', 'public, max-age=300, s-maxage=300');
  return c.json({
    data: {
      slug: product.slug,
      name: product.name,
      company: product.company_name,
      category: product.category_slug,
      family: product.family,
      version: product.version,
      status: product.status,
      releaseDate: product.release_date,
      website: product.website,
      docsUrl: product.docs_url,
      summary: product.summary,
      pricing: {
        model: product.pricing_model,
        price: product.price_cents === null ? null : formatPrice(product.price_cents, product.price_currency, product.price_period),
        kind: product.price_kind,
        verifiedAt: product.price_verified_at,
        note: product.price_note,
      },
      license: product.license,
      platforms: product.platforms ? JSON.parse(product.platforms) : [],
      evaluationScope: product.evaluation_scope,
      score: {
        overall: product.spudscore,
        status: product.score_status,
        confidence: product.score_confidence,
        computedAt: snapshot?.computed_at ?? null,
      },
      evidence: {
        acceptedReviews: count(reviewCounts?.accepted),
        pendingReviews: count(reviewCounts?.pending),
        distinctSources: count(sourceCount?.c),
        benchmarks: count(benchmarkCount?.c),
        communityReviews: count(communityCount?.c),
      },
      url: `/product/${product.slug}`,
      lastVerifiedAt: product.last_verified_at,
      updatedAt: product.updated_at,
    },
    methodology: 'spudscore-1.0.0',
  });
});

routes.get('/api/sources', async (c) => {
  const rows = await all<{
    slug: string;
    name: string;
    url: string | null;
    kind: string;
    reliability: number;
    permission_status: string;
    last_checked_at: string | null;
    last_status: string | null;
  }>(
    c.env.DB,
    'SELECT slug, name, url, kind, reliability, permission_status, last_checked_at, last_status FROM sources ORDER BY name',
  );
  c.header('Cache-Control', 'public, max-age=600');
  return c.json({
    data: rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      url: row.url,
      kind: row.kind,
      reliability: row.reliability,
      permission: row.permission_status,
      lastCheckedAt: row.last_checked_at,
      lastStatus: row.last_status,
    })),
    note: 'Reliability is an editorial weight, not a rating. See /methodology.',
  });
});

async function requireWorker(c: Context<AppEnv>): Promise<boolean> {
  const token = c.env.INGEST_TOKEN;
  const header = c.req.header('authorization') ?? '';
  if (!token || token.length < 16) return false;
  const provided = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (provided.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= provided.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

routes.post('/api/ingest/run', async (c) => {
  if (!(await requireWorker(c))) {
    return jsonError(c, 401, 'unauthorized', 'A valid worker bearer token is required.');
  }
  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'unknown';
  if (!rateLimit(`ingest:${ip}`, 10, 3_600_000)) {
    return jsonError(c, 429, 'rate_limited', 'Too many ingestion requests. Limit is 10 per hour.');
  }
  let body: { source?: string; dryRun?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, 'bad_request', 'Expected a JSON body: {"source":"slug","dryRun":true}');
  }
  if (!body.source) return jsonError(c, 400, 'bad_request', 'Field "source" is required.');
  const source = await getSource(c.env.DB, body.source);
  if (!source) return jsonError(c, 404, 'not_found', 'No source with that slug.');
  const result = await runIngestion(c.env.DB, source, {
    dryRun: body.dryRun !== false,
    triggeredBy: 'api',
  });
  c.header('Cache-Control', 'no-store');
  return c.json({ data: result });
});

routes.post('/api/ingest/recalculate', async (c) => {
  if (!(await requireWorker(c))) {
    return jsonError(c, 401, 'unauthorized', 'A valid worker bearer token is required.');
  }
  const result = await recalculateAll(c.env.DB, 500);
  c.header('Cache-Control', 'no-store');
  return c.json({ data: result });
});

routes.all('/api/*', (c) => jsonError(c, 404, 'not_found', 'Unknown API endpoint.'));
