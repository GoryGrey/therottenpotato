import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { Hono } from 'hono';
import { createLocalD1 } from '../../scripts/d1-shim';
import { ensureSchema } from './db';
import { all, exec, one } from './db';
import { csrfToken } from './auth';
import {
  generateComparisonUpdate,
  generateDailyBrief,
  generateReleaseDrafts,
  ensureEditorialSchema,
} from './editorial';
import { routes as queueRoutes } from '../routes/queue';
import type { AppEnv, Bindings, SessionUser } from './env';

const paths: string[] = [];

async function freshDb() {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-editorial-${Date.now()}-${Math.floor(Math.random() * 10_000)}.db`;
  paths.push(path);
  const db = createLocalD1(path);
  await ensureSchema(db);
  await ensureEditorialSchema(db);
  return db;
}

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

async function seed(db: ReturnType<typeof createLocalD1>) {
  const now = '2026-12-12T08:00:00.000Z';
  await exec(db, "INSERT INTO categories (id, slug, name, scoring_profile, sort_order) VALUES ('cat_gpus', 'gpus', 'Graphics cards', 'gpus', 1)");
  for (const [id, slug, name, status] of [
    ['p1', 'card-one', 'Card One', 'unrated'],
    ['p2', 'card-two', 'Card Two', 'unrated'],
    ['p3', 'card-three', 'Card Three', 'rated'],
  ]) {
    await exec(
      db,
      `INSERT INTO products (id, slug, name, category_slug, summary, price_cents, price_currency, price_kind,
        score_status, spudscore, evaluation_scope, created_at, updated_at)
       VALUES (?, ?, ?, 'gpus', 'A test product record.', 49900, 'USD', 'msrp_launch', ?, ?, 'not_tested', ?, ?)`,
      [id, slug, name, status, status === 'rated' ? 82.5 : null, now, now],
    );
  }
  await exec(
    db,
    `INSERT INTO sources (id, slug, name, url, kind, reliability, permission_status, enabled, created_at)
     VALUES ('s1', 'demo-feed', 'Example Release Feed', 'https://example.com/feed', 'github_releases', 80, 'api_terms', 1, ?)`,
    [now],
  );
  await exec(
    db,
    `INSERT INTO sources (id, slug, name, url, kind, reliability, permission_status, enabled, created_at)
     VALUES ('s2', 'no-url-source', 'Feed Without URL', NULL, 'github_releases', 70, 'api_terms', 1, ?)`,
    [now],
  );
}

async function addItem(
  db: ReturnType<typeof createLocalD1>,
  options: { id: string; title: string; url: string | null; productSlug?: string | null; sourceId?: string; createdAt?: string; note?: string },
) {
  const createdAt = options.createdAt ?? '2026-12-12T08:00:00.000Z';
  const jobs = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM ingestion_jobs');
  const jobId = `job-${options.id}-${jobs?.c ?? 0}`;
  await exec(
    db,
    `INSERT INTO ingestion_jobs (id, source_id, kind, status, dry_run, started_at)
     VALUES (?, ?, 'github_releases', 'success', 0, ?)`,
    [jobId, options.sourceId ?? 's1', createdAt],
  );
  await exec(
    db,
    `INSERT INTO ingestion_items (id, job_id, external_id, title, url, status, product_slug, note, created_at)
     VALUES (?, ?, ?, ?, ?, 'linked', ?, ?, ?)`,
    [options.id, jobId, options.id, options.title, options.url, options.productSlug ?? 'card-one', options.note ?? null, createdAt],
  );
}

function fakeApp(db: Bindings['DB'], role: SessionUser['role'] | null, token = 'session-token-123') {
  const app = new Hono<AppEnv>();
  const env: Bindings = { DB: db, SESSION_SECRET: 'test-secret-value-that-is-long-enough', DEMO_MODE: '1' };
  app.use('*', async (c, next) => {
    c.set('origin', 'http://test.local');
    c.set('demoMode', true);
    c.set('user', role ? { id: 'u1', email: 'editor@example.invalid', displayName: 'Editor', role } : null);
    c.set('csrf', await csrfToken(env, token));
    await next();
  });
  app.route('/', queueRoutes);
  const request = (path: string, init: RequestInit & { cookie?: boolean } = {}) => {
    const headers = new Headers(init.headers);
    if (init.cookie !== false) headers.set('cookie', `rp_session=${token}`);
    return app.fetch(new Request(`http://test.local${path}`, { ...init, headers }), env);
  };
  return { request, token };
}

describe('release drafts', () => {
  test('a draft cites its source and is created in review, never published', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, {
      id: 'item-1',
      title: 'Card One v1.2.3 released',
      url: 'https://example.com/releases/v1.2.3',
      note: 'Firmware update with a new fan curve.',
    });

    const result = await generateReleaseDrafts(db, { now: new Date('2026-12-12T09:00:00Z') });
    expect(result.created).toHaveLength(1);

    const article = await one<{
      status: string;
      ai_assisted: number;
      sponsored: number;
      division: string;
      body_md: string;
      author_name: string;
      published_at: string | null;
      hero_note: string | null;
    }>(db, 'SELECT status, ai_assisted, sponsored, division, body_md, author_name, published_at, hero_note FROM articles WHERE id = ?', [
      result.created[0]!.articleId,
    ]);

    expect(article?.status).toBe('in_review');
    expect(article?.ai_assisted).toBe(1);
    expect(article?.sponsored).toBe(0);
    expect(article?.published_at).toBeNull();
    expect(article?.author_name).toBe('The Rotten Potato Research Desk');
    expect(article?.hero_note).toContain('Machine-prepared');
    expect(article?.division).toBe('daily_rot');
    expect(article?.body_md).toContain('https://example.com/releases/v1.2.3');
    expect(article?.body_md).toContain('## Sources');
    expect(article?.body_md).toContain('Firmware update with a new fan curve.');
    expect(article?.body_md).toMatch(/\[\d\]/);
    // No invented quality judgement.
    expect(article?.body_md).not.toMatch(/SpudScore\s+\d/);
    expect((article?.body_md ?? '').toLowerCase()).toContain('we have not tested');

    const link = await one<{ article_id: string }>(db, 'SELECT article_id FROM article_products WHERE article_id = ?', [
      result.created[0]!.articleId,
    ]);
    expect(link?.article_id).toBe(result.created[0]!.articleId);
  });

  test('markdown headings and emphasis from a source are neutralised', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, {
      id: 'item-md',
      title: 'Card One v9.9.9 released',
      url: 'https://example.com/releases/v9.9.9',
      note: '## Model upgrades\n\nModels are **upgraded** in the background. `ollama run` keeps a copy. Inline ### heading too.',
    });

    const result = await generateReleaseDrafts(db, { now: new Date('2026-12-12T09:00:00Z') });
    const article = await one<{ body_md: string }>(db, 'SELECT body_md FROM articles WHERE id = ?', [
      result.created[0]!.articleId,
    ]);
    const body = article?.body_md ?? '';
    expect(body).not.toContain('## Model upgrades');
    expect(body).toContain('Model upgrades Models are upgraded in the background.');
    expect(body).toContain('ollama run keeps a copy.');
    expect(body).not.toContain('### heading');
    expect(body).toContain('heading too.');
  });

  test('regeneration is idempotent', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, { id: 'item-2', title: 'Card One v2.0.0 released', url: 'https://example.com/releases/v2.0.0' });

    const first = await generateReleaseDrafts(db, { now: new Date('2026-12-12T09:00:00Z') });
    expect(first.created).toHaveLength(1);
    const second = await generateReleaseDrafts(db, { now: new Date('2026-12-12T10:00:00Z') });
    expect(second.created).toHaveLength(0);
    expect(second.skipped).toBe(1);

    const count = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM articles');
    expect(count?.c).toBe(1);
  });

  test('an item without any usable URL produces no draft', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, { id: 'item-3', title: 'Card One v3.0.0 released', url: null, sourceId: 's2' });

    const result = await generateReleaseDrafts(db, { now: new Date('2026-12-12T09:00:00Z') });
    expect(result.created).toHaveLength(0);
    expect(result.notes.join(' ')).toContain('No linked release items');
    const count = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM articles');
    expect(count?.c).toBe(0);
  });

  test('a non-http URL is refused rather than cited', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, { id: 'item-4', title: 'Card One v4.0.0 released', url: 'ftp://example.com/file', sourceId: 's2' });
    // The adapter should never store this, but the generator must not trust it either.
    await exec(db, "UPDATE ingestion_items SET url = 'ftp://example.com/file' WHERE id = 'item-4'");

    const result = await generateReleaseDrafts(db, { now: new Date('2026-12-12T09:00:00Z') });
    expect(result.created).toHaveLength(0);
    expect(result.notes.join(' ')).toContain('URL');
  });
});

describe('daily brief', () => {
  test('a day with no items creates nothing and says so', async () => {
    const db = await freshDb();
    await seed(db);
    const result = await generateDailyBrief(db, { now: new Date('2026-12-12T09:00:00Z'), date: '2026-12-01' });
    expect(result.created).toHaveLength(0);
    expect(result.notes.join(' ')).toContain('No ingested items');
    const count = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM articles');
    expect(count?.c).toBe(0);
  });

  test('a brief lists items, links and sources, and is idempotent per day', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, { id: 'item-b1', title: 'Card One v5.0.0 released', url: 'https://example.com/r/5' });
    await addItem(db, { id: 'item-b2', title: 'Card Two v1.0.0 released', url: 'https://example.com/r/1', productSlug: 'card-two' });

    const first = await generateDailyBrief(db, { now: new Date('2026-12-12T20:00:00Z'), date: '2026-12-12' });
    expect(first.created).toHaveLength(1);

    const article = await one<{ body_md: string; status: string; title: string; division: string }>(
      db,
      'SELECT body_md, status, title, division FROM articles WHERE id = ?',
      [first.created[0]!.articleId],
    );
    expect(article?.status).toBe('in_review');
    expect(article?.division).toBe('daily_rot');
    expect(article?.body_md).toContain('https://example.com/r/5');
    expect(article?.body_md).toContain('https://example.com/r/1');
    expect(article?.body_md).toContain('## Sources');
    expect(article?.body_md).toContain('await an editor');
    expect(article?.title).toContain('Daily Rot brief');

    const second = await generateDailyBrief(db, { now: new Date('2026-12-12T21:00:00Z'), date: '2026-12-12' });
    expect(second.created).toHaveLength(0);
    expect(second.skipped).toBe(1);
  });
});

describe('comparison update', () => {
  test('never prints a score for an unrated product and never ranks without evidence', async () => {
    const db = await freshDb();
    await seed(db);
    await exec(
      db,
      "INSERT INTO claim_checks (id, product_id, claim, status) VALUES ('c1', 'p1', 'Twice as fast', 'insufficient_evidence')",
    );

    const result = await generateComparisonUpdate(db, { now: new Date('2026-12-12T09:00:00Z'), categorySlug: 'gpus' });
    expect(result.created).toHaveLength(1);

    const article = await one<{ body_md: string }>(db, 'SELECT body_md FROM articles WHERE id = ?', [
      result.created[0]!.articleId,
    ]);
    const body = article?.body_md ?? '';
    expect(body).toContain('not a ranking');
    expect(body).toContain('unrated');
    expect(body).toContain('not yet meet the published evidence threshold');
    expect(body).toContain('/product/card-one');
    expect(body).not.toMatch(/SpudScore\s+\d/);
    expect(body).not.toMatch(/score of \d/i);

    const again = await generateComparisonUpdate(db, { now: new Date('2026-12-12T10:00:00Z'), categorySlug: 'gpus' });
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toBe(1);
  });

  test('an unknown category creates nothing', async () => {
    const db = await freshDb();
    await seed(db);
    const result = await generateComparisonUpdate(db, { categorySlug: 'not-a-category' });
    expect(result.created).toHaveLength(0);
    expect(result.notes.join(' ')).toContain('Unknown category');
  });
});

describe('editorial queue routes', () => {
  test('an anonymous request is redirected to sign in', async () => {
    const db = await freshDb();
    await seed(db);
    const { request } = fakeApp(db, null);
    const response = await request('/admin/queue', { redirect: 'manual' });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('/login');
  });

  test('a member cannot open the queue', async () => {
    const db = await freshDb();
    await seed(db);
    const { request } = fakeApp(db, 'member');
    const response = await request('/admin/queue');
    expect(response.status).toBe(403);
  });

  test('an editor sees the queue', async () => {
    const db = await freshDb();
    await seed(db);
    const { request } = fakeApp(db, 'editor');
    const response = await request('/admin/queue');
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('Editorial queue');
    expect(text).toContain('Machine-prepared');
  });

  test('a mutation without a CSRF token is rejected', async () => {
    const db = await freshDb();
    await seed(db);
    const { request } = fakeApp(db, 'editor');
    const response = await request('/admin/queue/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
      body: new URLSearchParams({ kind: 'releases' }).toString(),
    });
    expect(response.status).toBe(403);
  });

  test('a foreign origin is rejected even with a valid token', async () => {
    const db = await freshDb();
    await seed(db);
    const { request, token } = fakeApp(db, 'editor');
    const csrf = await csrfToken({ DB: db, SESSION_SECRET: 'test-secret-value-that-is-long-enough' }, token);
    const response = await request('/admin/queue/generate', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://evil.example',
      },
      body: new URLSearchParams({ kind: 'releases', _csrf: csrf }).toString(),
    });
    expect(response.status).toBe(403);
  });

  test('an editor can generate a release draft through the form', async () => {
    const db = await freshDb();
    await seed(db);
    await addItem(db, { id: 'item-r1', title: 'Card One v6.0.0 released', url: 'https://example.com/r/6' });
    const { request, token } = fakeApp(db, 'editor');
    const csrf = await csrfToken({ DB: db, SESSION_SECRET: 'test-secret-value-that-is-long-enough' }, token);
    const response = await request('/admin/queue/generate', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'http://test.local',
      },
      body: new URLSearchParams({ kind: 'releases', _csrf: csrf }).toString(),
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('Generator result');
    const count = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM articles');
    expect(count?.c).toBe(1);
    const audit = await all<{ action: string }>(db, "SELECT action FROM audit_log WHERE action = 'editorial.generate'");
    expect(audit.length).toBe(1);
  });
});
