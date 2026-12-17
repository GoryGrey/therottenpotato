import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { Hono } from 'hono';
import { createLocalD1 } from '../../scripts/d1-shim';
import { ensureSchema, exec } from './db';
import { routes as publicRoutes } from '../preview/ref';
import { rawAttachmentLabel } from '../preview/ref/labs';
import { routes as feedRoutes } from '../routes/feeds';
import { ensureSeriesSchema } from './series';
import { ensureNewsletterSchema } from './newsletter';
import { ensureEditorialVoiceSchema } from './editorial-voice';
import { ensureLabsSchema } from './labs';
import { ensureArticleMediaSchema } from './article-media';
import { ensureArticleDisclosureSchema } from './article-disclosure';
import type { AppEnv, Bindings } from './env';

const paths: string[] = [];
const dbPath = `.data/test-public-${Date.now()}-${Math.floor(Math.random() * 10_000)}.db`;
const ORIGIN = 'https://therottenpotato.test';

type TestDb = ReturnType<typeof createLocalD1>;

let db: TestDb;
let env: Bindings;

function makeApp(database: TestDb) {
  const app = new Hono<AppEnv>();
  app.use('*', async (c, next) => {
    c.set('origin', ORIGIN);
    c.set('demoMode', false);
    c.set('siteName', 'The Rotten Potato');
    c.set('tagline', "Your favorite tech company's least favorite website.");
    c.set('user', null);
    c.set('csrf', 'test-csrf-token');
    await next();
  });
  app.route('/', publicRoutes);
  app.route('/', feedRoutes);
  return {
    get: async (path: string): Promise<Response> => {
      return app.fetch(new Request(`${ORIGIN}${path}`), env);
    },
  };
}

let app: ReturnType<typeof makeApp>;

async function seed() {
  const now = '2026-12-15T09:00:00.000Z';
  await exec(db, "INSERT INTO categories (id, slug, name, scoring_profile, description, sort_order) VALUES ('cat_gpu', 'gpus', 'Graphics cards', 'gpus', 'Discrete graphics cards with published evidence.', 1)");
  await exec(db, "INSERT INTO companies (id, slug, name, hq, description, created_at, updated_at) VALUES ('co_acme', 'acme-silicon', 'Acme Silicon', 'Nowhere', 'A test hardware maker.', ?, ?)", [now, now]);
  await exec(
    db,
    `INSERT INTO products (id, slug, name, company_id, category_slug, summary, description, price_cents, price_currency,
       price_kind, score_status, spudscore, score_confidence, evaluation_scope, release_date, created_at, updated_at)
     VALUES ('prd_gpu', 'test-gpu-9000', 'Test GPU 9000', 'co_acme', 'gpus', 'A rated test graphics card used by the SEO and page tests.',
       'A longer description of the test graphics card, with no invented marketing claims.', 49900, 'USD', 'msrp_launch', 'rated', 84.5, 'high', 'not_tested', '2026-01-10', ?, ?)`,
    [now, now],
  );
  await exec(
    db,
    `INSERT INTO products (id, slug, name, category_slug, summary, score_status, evaluation_scope, created_at, updated_at)
     VALUES ('prd_riser', 'test-gpu-riser', 'Gpu Riser Cable', 'gpus', 'An unrated accessory for search relevance.', 'unrated', 'not_tested', ?, ?)`,
    [now, now],
  );
  await exec(
    db,
    `INSERT INTO sources (id, slug, name, url, kind, reliability, permission_status, enabled, created_at)
     VALUES ('src_review', 'review-site', 'Review Site', 'https://review.example.com', 'publisher', 80, 'link_only', 1, ?)`,
    [now],
  );
  await exec(
    db,
    `INSERT INTO reviews (id, product_id, source_id, publisher, author, title, url, published_at, score_raw, score_scale,
       score_pct, excerpt, verdict, coi_flag, status, created_at)
     VALUES ('rev_counted', 'prd_gpu', 'src_review', 'Review Site', 'A Reviewer', 'Test GPU 9000 review',
       'https://review.example.com/test-gpu-9000', '2026-06-01', 4.5, 5, 90, 'Fast and quiet for the money.', 'Recommended', 0, 'accepted', ?)`,
    [now],
  );
  await exec(
    db,
    `INSERT INTO reviews (id, product_id, publisher, author, title, url, published_at, score_raw, score_scale, score_pct,
       excerpt, coi_flag, status, created_at)
     VALUES ('rev_coi', 'prd_gpu', 'Free Sample Weekly', NULL, 'Supplied unit review', 'https://sample.example.com/gpu',
       '2026-07-01', 5, 5, 100, 'Sample supplied by Acme.', 1, 'accepted', ?)`,
    [now],
  );
  const details = JSON.stringify({
    reviewer: { sampleSize: 1, distinctSources: 1, notes: ['One independent review counted in this test snapshot.'] },
    confidence: { tier: 'high', reasons: ['Test confidence reason.'] },
    channelWeightsUsed: { reviewer: 0.4, community: 0.2, labs: 0.4 },
    notes: ['Test snapshot note.'],
  });
  await exec(
    db,
    `INSERT INTO score_snapshots (id, product_id, methodology_version, overall, reviewer, community, labs, overall_status,
       reviewer_status, community_status, labs_status, confidence, sample_size, details, computed_at)
     VALUES ('snap_old', 'prd_gpu', 'spudscore-1.1.0', 83.5, 83.5, NULL, NULL, 'rated', 'rated', 'unrated', 'unrated', 'moderate', 2, ?, '2026-11-01T00:00:00.000Z')`,
    [details],
  );
  await exec(
    db,
    `INSERT INTO score_snapshots (id, product_id, methodology_version, overall, reviewer, community, labs, overall_status,
       reviewer_status, community_status, labs_status, confidence, sample_size, details, computed_at)
     VALUES ('snap_new', 'prd_gpu', 'spudscore-1.1.0', 84.5, 84.5, NULL, NULL, 'rated', 'rated', 'unrated', 'unrated', 'high', 1, ?, '2026-12-15T03:51:12.816Z')`,
    [details],
  );
  await exec(
    db,
    `INSERT INTO benchmarks (id, product_id, test_key, test_label, metric, value, unit, verification, recorded_at, run_count)
     VALUES ('bench_1', 'prd_gpu', 'memory.stream_copy_gbs', 'STREAM Copy bandwidth', 'Sustained copy bandwidth', 12.718, 'GB/s', 'preliminary', ?, 5)`,
    [now],
  );
  const body = [
    'The test graphics card uses a new memory path, and the specification sheet says so in plain language. Here is what that means for a buyer with a normal budget and no interest in marketing slides.',
    '',
    'The numbers come from the primary document published by the maker at https://example.com/primary-doc.',
    '',
    'It is a small change with a real effect on price. The rest is the usual noise.',
  ].join('\n');
  await exec(
    db,
    `INSERT INTO articles (id, slug, title, dek, body_md, division, author_name, author_role, status, published_at,
       created_at, updated_at, series, series_order, ai_assisted, hero_url, hero_kind, hero_license, fact_check_status)
     VALUES ('art_1', 'test-gpu-story', 'Test GPU 9000: what the document actually says',
       'A sourced test story that links a product record, the maker and a Potato Labs result.',
       ?, 'daily_rot', 'The Rotten Potato Editorial Desk', 'Editorial desk', 'published',
       '2026-12-14T08:00:00.000Z', '2026-12-14T08:00:00.000Z', '2026-12-15T10:00:00.000Z', 'what-the-spud', 1, 1,
       '/img/editorial/diagrams/forge-pipeline.svg', 'diagram', 'CC BY 4.0', 'verified')`,
    [body],
  );
  await exec(db, "INSERT INTO article_products (article_id, product_id) VALUES ('art_1', 'prd_gpu')");
  await exec(
    db,
    `INSERT INTO articles (id, slug, title, dek, body_md, division, author_name, status, published_at,
       created_at, updated_at, ai_assisted, ai_disclosure, fact_check_status)
     VALUES ('art_ai_override', 'test-agent-written-story', 'An agent-written test story', 'A test standfirst.',
       'A test body that links https://example.com/agent-source and records an article-level disclosure override.',
       'deep_fried', 'The Rotten Potato Editorial Desk', 'published',
       '2026-12-15T08:00:00.000Z', '2026-12-15T08:00:00.000Z', '2026-12-15T08:00:00.000Z', 1,
       'AI-written, agent fact-checked. This test review was written by the Freebuff agent and has not yet been human-edited.', 'verified')`,
  );
  await exec(
    db,
    "UPDATE articles SET research_credit_name = 'Larity Labs', research_credit_url = 'https://whatslari.com' WHERE id = 'art_ai_override'",
  );
  await exec(
    db,
    `INSERT INTO articles (id, slug, title, dek, body_md, division, author_name, status, published_at, created_at, updated_at, series, series_order)
     VALUES ('art_series2', 'test-gpu-story-two', 'A second story in the same series', 'Another sourced test story.',
       'A second test story body that references https://example.com/second-source for the series test.',
       'daily_rot', 'Editorial desk', 'published', '2026-12-13T08:00:00.000Z', '2026-12-13T08:00:00.000Z', '2026-12-13T08:00:00.000Z', 'what-the-spud', 2)`,
  );
  await exec(
    db,
    `INSERT INTO articles (id, slug, title, dek, body_md, division, author_name, status, created_at, updated_at)
     VALUES ('art_draft', 'test-draft-story', 'A draft story that must not be indexed', 'Draft standfirst',
       'https://example.com/draft', 'daily_rot', 'Editorial desk', 'draft', ?, ?)`,
    [now, now],
  );
  await exec(
    db,
    `INSERT INTO newsletter_issues (id, title, slug, status, preheader, body_md, created_at, updated_at)
     VALUES ('issue_1', 'Get the Dirt. test issue', 'test-issue', 'published', 'A test issue', 'Body of the test issue.', ?, ?)`,
    [now, now],
  );
}

beforeAll(async () => {
  mkdirSync('.data', { recursive: true });
  paths.push(dbPath);
  db = createLocalD1(dbPath);
  await ensureSchema(db);
  await ensureSeriesSchema(db);
  await ensureNewsletterSchema(db);
  await ensureEditorialVoiceSchema(db);
  await ensureArticleMediaSchema(db);
  await ensureArticleDisclosureSchema(db);
  await ensureLabsSchema(db);
  env = { DB: db, SESSION_SECRET: 'test-secret-value-that-is-long-enough', DEMO_MODE: '0' };
  await seed();
  app = makeApp(db);
});

afterAll(() => {
  for (const path of paths) {
    for (const suffix of ['', '-shm', '-wal']) {
      try {
        rmSync(path + suffix, { force: true });
      } catch {
        /* best effort */
      }
    }
  }
});

function jsonLdNodes(htmlText: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  for (const match of htmlText.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const parsed = JSON.parse(match[1] as string) as Record<string, unknown>;
    if (Array.isArray(parsed['@graph'])) {
      for (const node of parsed['@graph'] as Record<string, unknown>[]) nodes.push(node);
    } else {
      nodes.push(parsed);
    }
  }
  return nodes;
}

function meta(htmlText: string, attr: 'name' | 'property', key: string): string | null {
  const re = new RegExp(`<meta ${attr}="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content="([^"]*)"`);
  const match = re.exec(htmlText);
  return match ? (match[1] as string) : null;
}

describe('homepage SEO and identity', () => {
  test('serves unique title, description, canonical, social cards and a WebSite graph', async () => {
    const res = await app.get('/');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('<title>Your favorite tech company&#39;s least favorite website. · The Rotten Potato</title>');
    expect(meta(text, 'name', 'description')).toBeTruthy();
    expect(text).toContain(`<link rel="canonical" href="${ORIGIN}/" />`);
    expect(meta(text, 'property', 'og:type')).toBe('website');
    expect(meta(text, 'property', 'og:image')).toBe(`${ORIGIN}/og/default.svg`);
    expect(meta(text, 'property', 'og:locale')).toBe('en_GB');
    expect(meta(text, 'name', 'twitter:card')).toBe('summary_large_image');
    expect(text).toContain('rel="preload" href="/fonts/archivo-latin.woff2"');
    expect(text).not.toContain('fonts.googleapis.com');
    expect(text).not.toContain('fonts.gstatic.com');
    const nodes = jsonLdNodes(text);
    const types = nodes.map((node) => node['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('WebSite');
    const site = nodes.find((node) => node['@type'] === 'WebSite');
    expect(site?.url).toBe(`${ORIGIN}/`);
    expect((site?.potentialAction as { target?: { urlTemplate?: string } })?.target?.urlTemplate).toBe(
      `${ORIGIN}/search?q={search_term_string}`,
    );
  });
});

describe('article structured data and connections', () => {
  test('emits NewsArticle and BreadcrumbList from stored rows, plus transparency notes', async () => {
    const res = await app.get('/article/test-gpu-story');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(`<link rel="canonical" href="${ORIGIN}/article/test-gpu-story" />`);
    expect(meta(text, 'property', 'og:type')).toBe('article');
    expect(meta(text, 'property', 'article:published_time')).toBe('2026-12-14T08:00:00.000Z');
    expect(meta(text, 'property', 'article:modified_time')).toBe('2026-12-15T10:00:00.000Z');
    expect(meta(text, 'property', 'article:section')).toBe('The Daily Rot');
    expect(text).toContain('<meta property="article:tag" content="What the Spud?!" />');
    const nodes = jsonLdNodes(text);
    const article = nodes.find((node) => node['@type'] === 'NewsArticle');
    expect(article).toBeTruthy();
    expect(article?.headline).toBe('Test GPU 9000: what the document actually says');
    expect(article?.datePublished).toBe('2026-12-14T08:00:00.000Z');
    expect(article?.dateModified).toBe('2026-12-15T10:00:00.000Z');
    expect((article?.publisher as { '@id'?: string })['@id']).toBe(`${ORIGIN}/#organization`);
    expect((article?.about as { name?: string }[])[0]?.name).toBe('Test GPU 9000');
    expect(article?.keywords).toBe('What the Spud?!');
    const crumbs = nodes.find((node) => node['@type'] === 'BreadcrumbList');
    expect((crumbs?.itemListElement as unknown[]).length).toBe(3);
    // Visible transparency and connections.
    expect(text).toContain('Sources checked against the cited documents');
    expect(text).toContain('AI-assisted research, drafting and source checks.');
    expect(text).toContain('Updated 15 Dec 2026');
    expect(text).toContain('Products in this story');
    expect(text).toContain('/product/test-gpu-9000');
    expect(text).toContain('Potato Labs on these products');
    expect(text).toContain('STREAM Copy bandwidth');
    expect(text).toContain('More in What the Spud?!');
    expect(text).toContain('aria-label="Breadcrumb"');
  });

  test('renders an article-level AI disclosure override and keeps the default wording for other articles', async () => {
    const res = await app.get('/article/test-agent-written-story');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(
      'AI-written, agent fact-checked. This test review was written by the Freebuff agent and has not yet been human-edited.',
    );
    expect(text).not.toContain('AI-assisted research, drafting and source checks.');
    expect(text).toContain('Research &amp; testing by <a href="https://whatslari.com"');
    expect(text).toContain('>Larity Labs</a>');
    expect(text).toContain('By The Rotten Potato Editorial Desk');
  });
});

describe('product page evidence presentation', () => {
  test('explains the score, shows history and separates third-party reviews from labs', async () => {
    const res = await app.get('/product/test-gpu-9000');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(`<link rel="canonical" href="${ORIGIN}/product/test-gpu-9000" />`);
    expect(meta(text, 'property', 'og:title')).toBe('Test GPU 9000 · The Rotten Potato');
    const nodes = jsonLdNodes(text);
    const product = nodes.find((node) => node['@type'] === 'Product');
    expect(product?.name).toBe('Test GPU 9000');
    expect((product?.brand as { name?: string })?.name).toBe('Acme Silicon');
    expect((product?.offers as { price?: string; priceCurrency?: string })?.price).toBe('499.00');
    expect((product?.offers as { priceCurrency?: string })?.priceCurrency).toBe('USD');
    expect(product?.aggregateRating).toBeUndefined();
    const props = (product?.additionalProperty as { name: string; value: string }[]) ?? [];
    expect(props.find((entry) => entry.name === 'SpudScore')?.value).toBe('84.5');
    expect(nodes.map((node) => node['@type'])).toContain('BreadcrumbList');
    // Score explanation and confidence limits.
    expect(text).toContain('Why this score');
    expect(text).toContain('Channel weights in method');
    expect(text).toContain('Independent reviews 40%');
    expect(text).toContain('Test confidence reason.');
    expect(text).toContain('Score history');
    expect(text).toContain('83.5');
    expect(text).toContain('84.5');
    // Review transparency.
    expect(text).toContain('Counted');
    expect(text).toContain('Supplied sample: excluded from the score');
    expect(text).toContain('https://review.example.com/test-gpu-9000');
    expect(text).toContain('Third-party publisher reviews, aggregated into the reviewer channel. This is not our own testing.');
    // Labs separated and linked.
    expect(text).toContain('Potato Labs results');
    expect(text).toContain('STREAM Copy bandwidth');
    expect(text).toContain('Our own measurements on our own bench');
    expect(text).toContain('No verified image');
    expect(text).toContain(`/compare?a=test-gpu-9000&amp;b=test-gpu-riser`);
  });

  test('unrated products show no number and state the evidence bar', async () => {
    const res = await app.get('/product/test-gpu-riser');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Still in the Dirt');
    expect(text).toContain('the evidence bar is not met');
    expect(text).toContain('No original Potato Labs measurement is on file for this product yet.');
  });
});

describe('sitemap, robots and feed', () => {
  test('robots blocks private routes and points to the sitemap', async () => {
    const res = await app.get('/robots.txt');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Disallow: /admin');
    expect(text).toContain('Disallow: /api/');
    expect(text).toContain('Disallow: /search');
    expect(text).toContain('Disallow: /newsletter/unsubscribe');
    expect(text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  test('sitemap lists canonical pages only and excludes drafts', async () => {
    const res = await app.get('/sitemap.xml');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(`<loc>${ORIGIN}/article/test-gpu-story</loc>`);
    expect(text).toContain(`<loc>${ORIGIN}/product/test-gpu-9000</loc>`);
    expect(text).toContain(`<loc>${ORIGIN}/series/what-the-spud</loc>`);
    expect(text).toContain(`<loc>${ORIGIN}/labs/how-it-works</loc>`);
    expect(text).toContain(`<loc>${ORIGIN}/newsletter/issues</loc>`);
    expect(text).toContain(`<loc>${ORIGIN}/newsletter/issues/test-issue</loc>`);
    expect(text).not.toContain('test-draft-story');
    expect(text).not.toContain(`<loc>${ORIGIN}/products</loc>`);
    expect(text).not.toContain(`<loc>${ORIGIN}/categories</loc>`);
    expect(text).not.toContain(`<loc>${ORIGIN}/rot-index</loc>`);
    expect(text).not.toContain(`<loc>${ORIGIN}/couch-potatoes</loc>`);
    expect(text).not.toContain(`<loc>${ORIGIN}/what-the-spud</loc>`);
    expect(text).not.toContain(`<loc>${ORIGIN}/hype</loc>`);
  });

  test('RSS carries categories and the published story only', async () => {
    const res = await app.get('/rss.xml');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('<link>https://therottenpotato.test/article/test-gpu-story</link>');
    expect(text).toContain('<category>The Daily Rot</category>');
    expect(text).toContain('<category>What the Spud?!</category>');
    expect(text).not.toContain('test-draft-story');
  });
});

describe('metadata coverage across public routes', () => {
  const publicRoutesToCheck = [
    '/',
    '/reviews',
    '/category/gpus',
    '/compare?a=test-gpu-9000&b=test-gpu-riser',
    '/article/test-gpu-story',
    '/product/test-gpu-9000',
    '/labs',
    '/labs/how-it-works',
    '/series',
    '/series/what-the-spud',
    '/newsletter',
    '/newsletter/issues',
    '/about',
    '/advertise',
    '/editorial-policy',
    '/methodology',
    '/corrections',
    '/companies',
    '/company/acme-silicon',
    '/daily-rot',
    '/deep-fried',
    '/fresh-spuds',
    '/privacy',
    '/terms',
    '/accessibility',
    '/data-sources',
    '/contact',
    '/media-kit',
    '/manufacturers',
  ];

  test('every representative route has a unique title, a description, a canonical URL and one h1', async () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const path of publicRoutesToCheck) {
      const res = await app.get(path);
      expect({ path, status: res.status }).toEqual({ path, status: 200 });
      const text = await res.text();
      const title = /<title>([^<]+)<\/title>/.exec(text)?.[1] ?? '';
      expect({ path, hasTitle: title.length > 5 }).toEqual({ path, hasTitle: true });
      expect({ path, uniqueTitle: titles.has(title) }).toEqual({ path, uniqueTitle: false });
      titles.add(title);
      const description = meta(text, 'name', 'description') ?? '';
      expect({ path, description: description.length > 30 }).toEqual({ path, description: true });
      expect({ path, uniqueDescription: descriptions.has(description) }).toEqual({ path, uniqueDescription: false });
      descriptions.add(description);
      expect({ path, canonical: /<link rel="canonical" href="https:\/\/therottenpotato\.test[^"]*" \/>/.test(text) }).toEqual({
        path,
        canonical: true,
      });
      expect({ path, h1Count: (text.match(/<h1[\s>]/g) ?? []).length }).toEqual({ path, h1Count: 1 });
    }
  });

  test('representative pages carry the accessibility basics', async () => {
    for (const path of ['/', '/article/test-gpu-story', '/product/test-gpu-9000', '/reviews', '/newsletter', '/labs']) {
      const res = await app.get(path);
      const text = await res.text();
      expect({ path, lang: text.includes('<html lang="en-GB">') }).toEqual({ path, lang: true });
      expect({ path, viewport: text.includes('name="viewport"') }).toEqual({ path, viewport: true });
      expect({ path, skip: text.includes('class="rp-skip" href="#main"') }).toEqual({ path, skip: true });
      expect({ path, main: text.includes('<main id="main">') }).toEqual({ path, main: true });
      const imgs = [...text.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
      for (const img of imgs) {
        expect({ path, img, hasAlt: /\balt="/.test(img) }).toEqual({ path, img, hasAlt: true });
      }
    }
  });
});

describe('search relevance and dynamic lab copy', () => {
  test('orders a prefix match before an incidental substring match', async () => {
    await exec(
      db,
      `INSERT INTO products (id, slug, name, category_slug, summary, score_status, evaluation_scope, created_at, updated_at)
       VALUES ('prd_other', 'gpu-budget', 'Budget thing with gpu in the name', 'gpus', 'Test product', 'unrated', 'not_tested', '2026-12-15T09:00:00.000Z', '2026-12-15T09:00:00.000Z')`,
    );
    await exec(
      db,
      `INSERT INTO products (id, slug, name, category_slug, summary, score_status, evaluation_scope, created_at, updated_at)
       VALUES ('prd_prefix', 'gpu-prefix', 'GPU Prefix Card', 'gpus', 'Test product', 'unrated', 'not_tested', '2026-12-15T09:00:00.000Z', '2026-12-15T09:00:00.000Z')`,
    );
    const res = await app.get('/search?q=gpu');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Sorted by name and title match.');
    const prefixAt = text.indexOf('GPU Prefix Card');
    const budgetAt = text.indexOf('Budget thing with gpu in the name');
    expect(prefixAt).toBeGreaterThan(-1);
    expect(budgetAt).toBeGreaterThan(-1);
    expect(prefixAt).toBeLessThan(budgetAt);
    expect(meta(text, 'name', 'robots')).toBe('noindex, follow');
  });

  test('lab method copy reads the actual benchmark count instead of hardcoding zero', async () => {
    const res = await app.get('/labs/how-it-works');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Potato Labs holds 1 original benchmark result');
    expect(text).not.toContain('benchmarks table holds zero original rows');
    const desk = await (await app.get('/labs')).text();
    expect(desk).toContain('1 original benchmark');
    expect(desk).toContain('STREAM Copy bandwidth');
  });
});

describe('raw benchmark attachment labels', () => {
  test('shows the archived file name and digest prefix, never an internal local path', () => {
    const internal = '.data/labs/raw/lab_abc123def456/mem.log';
    const label = rawAttachmentLabel(internal, '83186b45b4d542d384db2681a14cd215babbdda54460a00231881927f897fd8a');
    expect(label).toBe('raw/mem.log · sha256 83186b45b4d5…');
    expect(label).not.toContain('.data');
    expect(label).not.toContain('lab_abc123def456');
    expect(rawAttachmentLabel('raw/cybergeek-l1-2026-12-15/mem.log', null)).toBe('raw/mem.log');
    expect(rawAttachmentLabel(null, '83186b45b4d5')).toBe('—');
  });
});

describe('manufacturer and media-kit credibility copy', () => {
  test('explains testing, loans, gifts, independence and the submission process without invented reach', async () => {
    const kit = await (await app.get('/media-kit')).text();
    expect(kit).toContain('Editorial mission');
    expect(kit).toContain('How we score and test');
    expect(kit).toContain('Working with manufacturers');
    expect(kit).toContain('SpudScore');
    expect(kit).toContain('Potato Labs');
    expect(kit).toContain('No audience figures are published yet.');
    expect(kit).toContain('self-hosted from this domain');

    const mfr = await (await app.get('/manufacturers')).text();
    expect(mfr).toContain('What The Rotten Potato is');
    expect(mfr).toContain('How to submit a review unit');
    expect(mfr).toContain('Loaned, gifted or purchased');
    expect(mfr).toContain('A supplied unit does not guarantee coverage, a score, a publication date or a favourable conclusion.');
    expect(mfr).toContain('Manufacturers cannot purchase editorial verdicts');
    expect(mfr).toContain('No manufacturer relationship, review unit or press credential exists yet.');
    expect(mfr).not.toMatch(/\b\d+(\.\d+)?\s?(million|k)\s+(readers|visitors|monthly)/i);
  });
});
