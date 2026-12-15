/**
 * Smoke check for the machine-readable surface. Uses a throwaway database and
 * does not touch the development data. Run: bun run scripts/check-feeds.ts
 */
import { mkdirSync, rmSync } from 'node:fs';
import { Hono } from 'hono';
import { createLocalD1 } from './d1-shim';
import { ensureSchema, exec } from '../src/lib/db';
import type { AppEnv, Bindings, SessionUser } from '../src/lib/env';
import { routes as feeds } from '../src/routes/feeds';
import { routes as api } from '../src/routes/api';

mkdirSync('.data', { recursive: true });
const path = `.data/check-feeds-${Date.now()}.db`;
const db = createLocalD1(path);
await ensureSchema(db);

const now = new Date().toISOString();
await exec(
  db,
  `INSERT INTO products (id, slug, name, category_slug, summary, price_cents, price_currency, price_kind, pricing_model, created_at, updated_at)
   VALUES ('p1','acme-tool','Acme Tool','homelab-software','A tool for testing.', 1900, 'USD', 'list', 'subscription', ?, ?)`,
  [now, now],
);
await exec(
  db,
  `INSERT INTO articles (id, slug, title, dek, body_md, division, format, author_name, status, published_at, created_at, updated_at)
   VALUES ('a1','first-story','Acme Tool ships 2.0','A short test story.','Body.','daily_rot','news','The Rotten Potato Editorial Desk','published',?,?,?)`,
  [now, now, now],
);

const env = {
  DB: db,
  DEMO_MODE: '0',
  SESSION_SECRET: 'check-only-secret-value-123456',
  INGEST_TOKEN: 'worker-token-for-smoke-test-only',
  SITE_ORIGIN: 'http://127.0.0.1:8787',
} as Bindings;

const app = new Hono<AppEnv>();
app.use('*', async (c, next) => {
  c.set('origin', 'http://127.0.0.1:8787');
  c.set('demoMode', false);
  c.set('csrf', 'x');
  c.set('siteName', 'The Rotten Potato');
  c.set('tagline', "Your favorite tech company's least favorite website.");
  c.set('user', null as SessionUser | null);
  await next();
});
app.route('/', feeds);
app.route('/', api);

async function check(pathname: string, init?: RequestInit) {
  const response = await app.fetch(new Request(`http://127.0.0.1:8787${pathname}`, init), env);
  const type = response.headers.get('content-type') ?? '';
  const text = type.startsWith('image/svg') ? '' : (await response.text()).slice(0, 120).replace(/\n/g, ' ');
  console.log(`${response.status}  ${type.padEnd(36)} ${pathname}  ${text}`);
  return response;
}

await check('/robots.txt');
await check('/sitemap.xml');
await check('/rss.xml');
await check('/og/default.svg');
await check('/og/product-acme-tool.svg');
await check('/og/article-first-story.svg');
await check('/og/product-does-not-exist.svg');
await check('/api/health');
await check('/api/products');
await check('/api/products/acme-tool');
await check('/api/products/nope');
await check('/api/sources');
await check('/api/ingest/run', { method: 'POST', body: '{}' });

const svg = await app.fetch(new Request('http://127.0.0.1:8787/og/product-acme-tool.svg'), env);
const markup = await svg.text();
console.log('\nSVG contains product name:', markup.includes('Acme Tool'));
console.log('SVG contains brand colour:', markup.includes('#91C9E8'));
console.log('SVG is well-formed enough:', markup.startsWith('<svg') && markup.trim().endsWith('</svg>'));

// Windows keeps the SQLite handle open; the file lives under .data/ and is disposable.
try {
  rmSync(path, { force: true });
  rmSync(`${path}-wal`, { force: true });
  rmSync(`${path}-shm`, { force: true });
} catch {
  console.log(`\n(kept ${path} because the OS still holds the handle; delete it safely later)`);
}
