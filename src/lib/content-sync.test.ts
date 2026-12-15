import { afterAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { all, ensureSchema, exec, one } from './db';
import {
  ContentSyncError,
  applyPublicSeed,
  ensureContentSyncSchema,
  getContentSyncStatus,
  rollbackContentSync,
  validatePublicSeed,
  verifyScoreEvidence,
  type MediaManifestEntry,
} from './content-sync';
import { EXCLUDED_TABLES, PUBLIC_SEED_SCHEMA, type PublicSeed } from './public-seed';
import type { Bindings } from './env';
import { ensureNewsletterSchema } from './newsletter';
import { app } from '../index';

const paths: string[] = [];

async function freshDb() {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-content-sync-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}.db`;
  paths.push(path);
  const db = createLocalD1(path);
  await ensureSchema(db);
  await ensureNewsletterSchema(db);
  await ensureContentSyncSchema(db);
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

const NOW = '2026-12-15T10:00:00.000Z';
const MEDIA_BYTES = new TextEncoder().encode('fake-image-bytes-for-sync-test');
const MEDIA_HASH = createHash('sha256').update(MEDIA_BYTES).digest('hex');

function makeSeed(): PublicSeed {
  return {
    schema: PUBLIC_SEED_SCHEMA,
    description: 'test public seed',
    excludedTables: [...EXCLUDED_TABLES],
    tables: {
      settings: {
        columns: ['key', 'value', 'updated_at'],
        rows: [
          { key: 'site.name', value: 'The Rotten Potato', updated_at: NOW },
        ],
      },
      products: {
        columns: [
          'id',
          'slug',
          'name',
          'company_id',
          'category_slug',
          'summary',
          'spudscore',
          'score_status',
          'score_confidence',
          'score_updated_at',
          'rating_status',
          'is_demo',
          'created_at',
          'updated_at',
        ],
        rows: [
          {
            id: 'prd_test-a',
            slug: 'test-a',
            name: 'Test Product A',
            company_id: null,
            category_slug: 'single-board-computers',
            summary: 'A test record.',
            spudscore: 80,
            score_status: 'rated',
            score_confidence: 'moderate',
            score_updated_at: NOW,
            rating_status: 'rated',
            is_demo: 0,
            created_at: NOW,
            updated_at: NOW,
          },
          {
            id: 'prd_test-b',
            slug: 'test-b',
            name: 'Test Product B',
            company_id: null,
            category_slug: 'single-board-computers',
            summary: 'An unrated test record.',
            spudscore: null,
            score_status: 'unrated',
            score_confidence: 'low',
            score_updated_at: null,
            rating_status: 'unrated',
            is_demo: 0,
            created_at: NOW,
            updated_at: NOW,
          },
        ],
      },
      reviews: {
        columns: [
          'id',
          'product_id',
          'source_id',
          'publisher',
          'author',
          'title',
          'url',
          'published_at',
          'score_raw',
          'score_scale',
          'score_pct',
          'excerpt',
          'summary',
          'verdict',
          'version_note',
          'coi_flag',
          'status',
          'is_demo',
          'created_at',
        ],
        rows: [
          {
            id: 'rev_test-a',
            product_id: 'prd_test-a',
            source_id: null,
            publisher: 'Test Publisher',
            author: null,
            title: 'Test review',
            url: 'https://example.org/review-a',
            published_at: NOW,
            score_raw: 4,
            score_scale: 5,
            score_pct: 80,
            excerpt: 'A test review excerpt.',
            summary: null,
            verdict: null,
            version_note: null,
            coi_flag: 0,
            status: 'accepted',
            is_demo: 0,
            created_at: NOW,
          },
        ],
      },
      score_snapshots: {
        columns: [
          'id',
          'product_id',
          'methodology_version',
          'overall',
          'reviewer',
          'community',
          'labs',
          'overall_status',
          'reviewer_status',
          'community_status',
          'labs_status',
          'confidence',
          'sample_size',
          'details',
          'computed_at',
          'is_demo',
        ],
        rows: [
          {
            id: 'snap_test-a',
            product_id: 'prd_test-a',
            methodology_version: 'spudscore-1.1.0',
            overall: 80,
            reviewer: 80,
            community: null,
            labs: null,
            overall_status: 'rated',
            reviewer_status: 'rated',
            community_status: 'unrated',
            labs_status: 'unrated',
            confidence: 'moderate',
            sample_size: 1,
            details: null,
            computed_at: NOW,
            is_demo: 0,
          },
        ],
      },
      articles: {
        columns: [
          'id',
          'slug',
          'title',
          'dek',
          'body_md',
          'division',
          'format',
          'author_name',
          'status',
          'featured',
          'sponsored',
          'ai_assisted',
          'published_at',
          'created_at',
          'updated_at',
          'is_demo',
        ],
        rows: [
          {
            id: 'art_test-1',
            slug: 'test-story',
            title: 'A test story',
            dek: 'Test standfirst.',
            body_md: 'Body text with a [source](https://example.org/source).\n\n## Sources\n\n- https://example.org/source',
            division: 'daily_rot',
            format: 'news',
            author_name: 'Test Desk',
            status: 'published',
            featured: 0,
            sponsored: 0,
            ai_assisted: 0,
            published_at: NOW,
            created_at: NOW,
            updated_at: NOW,
            is_demo: 0,
          },
        ],
      },
      product_media: {
        columns: [
          'id',
          'product_id',
          'kind',
          'storage_key',
          'verification_status',
          'content_hash',
          'bytes',
          'created_at',
          'updated_at',
        ],
        rows: [
          {
            id: 'pm_test-a',
            product_id: 'prd_test-a',
            kind: 'product_photo',
            storage_key: '/media/test.webp',
            verification_status: 'approved',
            content_hash: MEDIA_HASH,
            bytes: MEDIA_BYTES.byteLength,
            created_at: NOW,
            updated_at: NOW,
          },
        ],
      },
    },
  };
}

function assetsMock(path = '/media/test.webp', body: Uint8Array = MEDIA_BYTES) {
  return {
    async fetch(request: Request) {
      const pathname = new URL(request.url).pathname;
      if (pathname === path) return new Response(body as unknown as BodyInit, { status: 200 });
      return new Response('missing', { status: 404 });
    },
  };
}

const manifest: MediaManifestEntry[] = [{ storageKey: '/media/test.webp', sha256: MEDIA_HASH, bytes: MEDIA_BYTES.byteLength }];

describe('public seed contract', () => {
  test('refuses private tables, demo rows, unpublished articles and unexpected emails', () => {
    const withPrivate = makeSeed() as unknown as { tables: Record<string, unknown> };
    withPrivate.tables.users = { columns: ['id'], rows: [{ id: 'u1' }] };
    expect(() => validatePublicSeed(withPrivate)).toThrow(/private table/);

    const withDemo = makeSeed();
    (withDemo.tables.products!.rows[0] as Record<string, unknown>).is_demo = 1;
    expect(() => validatePublicSeed(withDemo)).toThrow(/demonstration row/);

    const unpublished = makeSeed();
    (unpublished.tables.articles!.rows[0] as Record<string, unknown>).status = 'draft';
    expect(() => validatePublicSeed(unpublished)).toThrow(/not published/);

    const withEmail = makeSeed();
    (withEmail.tables.settings!.rows[0] as Record<string, unknown>).value = 'contact someone@private-person.example';
    expect(() => validatePublicSeed(withEmail)).toThrow(/sensitivity scan/);
  });

  test('verifies score evidence against the newest snapshot and raw/scale normalisation', () => {
    const seed = makeSeed();
    expect(verifyScoreEvidence(seed).issues).toEqual([]);

    const mismatch = makeSeed();
    (mismatch.tables.products!.rows[0] as Record<string, unknown>).spudscore = 81;
    expect(verifyScoreEvidence(mismatch).issues.some((issue) => /does not match/.test(issue))).toBe(true);

    const badReview = makeSeed();
    (badReview.tables.reviews!.rows[0] as Record<string, unknown>).score_pct = 70;
    expect(verifyScoreEvidence(badReview).issues.some((issue) => /raw\/scale/.test(issue))).toBe(true);
  });
});

describe('content sync apply and rollback', () => {
  test('apply is idempotent, incremental updates only change rows, and rollback restores them', async () => {
    const db = await freshDb();
    await exec(
      db,
      `INSERT INTO users (id, email, password_hash, display_name, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'owner', 'active', ?, ?)`,
      ['owner-1', 'owner@real-site.example', 'pbkdf2$1000$AAAA$AAAA', 'Owner', NOW, NOW],
    );
    await exec(
      db,
      `INSERT INTO newsletter_subscribers (id, email, status, consent_text, consent_version, consent_at, token, created_at, updated_at)
       VALUES (?, ?, 'subscribed', 'consent wording long enough', 'v1', ?, ?, ?, ?)`,
      ['sub-1', 'reader@example.org', NOW, 'abcdef0123456789abcdef0123456789', NOW, NOW],
    );

    const first = await applyPublicSeed(db, makeSeed(), { env: { ASSETS: assetsMock() }, mediaManifest: manifest });
    expect(first.status).toBe('succeeded');
    expect(first.totals.inserted).toBe(7);
    expect(first.media.verified).toBe(1);
    expect(first.publications.published).toBe(1);
    expect(first.protection).toEqual({ privateTablesUntouched: true, rowsDeleted: 0 });

    const second = await applyPublicSeed(db, makeSeed(), { env: { ASSETS: assetsMock() }, mediaManifest: manifest });
    expect(second.totals.inserted).toBe(0);
    expect(second.totals.updated).toBe(0);
    expect(second.totals.unchanged).toBe(7);

    // Private rows survive both syncs untouched.
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM users')).toEqual({ c: 1 });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM newsletter_subscribers')).toEqual({ c: 1 });

    const changed = makeSeed();
    (changed.tables.products!.rows[0] as Record<string, unknown>).name = 'Test Product A (revised)';
    (changed.tables.articles!.rows[0] as Record<string, unknown>).title = 'A revised test story';
    const third = await applyPublicSeed(db, changed, { env: { ASSETS: assetsMock() }, mediaManifest: manifest });
    expect(third.totals.inserted).toBe(0);
    expect(third.totals.updated).toBe(2);
    expect(third.publications.updated).toBe(1);
    expect(third.tables.products?.updated).toBe(1);
    expect(third.tables.articles?.updated).toBe(1);

    const product = await one<{ name: string }>(db, 'SELECT name FROM products WHERE slug = ?', ['test-a']);
    expect(product?.name).toBe('Test Product A (revised)');
    const article = await one<{ title: string }>(db, 'SELECT title FROM articles WHERE slug = ?', ['test-story']);
    expect(article?.title).toBe('A revised test story');

    const status = await getContentSyncStatus(db);
    expect(status.recentRuns.length).toBeGreaterThanOrEqual(3);
    expect(status.publicationHistory.some((row) => row.action === 'updated')).toBe(true);
    expect(status.protectedTableCounts.users).toBe(1);
    expect(status.protectedTableCounts.newsletter_subscribers).toBe(1);

    const rollback = await rollbackContentSync(db, { runId: third.runId });
    expect(rollback.status).toBe('succeeded');
    expect(rollback.restored).toBe(2);
    expect(rollback.deleted).toBe(0);

    const restoredProduct = await one<{ name: string }>(db, 'SELECT name FROM products WHERE slug = ?', ['test-a']);
    expect(restoredProduct?.name).toBe('Test Product A');
    const restoredArticle = await one<{ title: string }>(db, 'SELECT title FROM articles WHERE slug = ?', ['test-story']);
    expect(restoredArticle?.title).toBe('A test story');
    const history = await all<{ action: string }>(db, "SELECT action FROM content_publication_history WHERE action = 'rolled_back'");
    expect(history.length).toBeGreaterThanOrEqual(1);
    // Private records are still untouched after rollback.
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM users')).toEqual({ c: 1 });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM newsletter_subscribers')).toEqual({ c: 1 });
  });

  test('rolling back the first apply removes only the rows it inserted', async () => {
    const db = await freshDb();
    await exec(
      db,
      `INSERT INTO newsletter_subscribers (id, email, status, consent_text, consent_version, consent_at, token, created_at, updated_at)
       VALUES (?, ?, 'subscribed', 'consent wording long enough', 'v1', ?, ?, ?, ?)`,
      ['sub-1', 'reader@example.org', NOW, 'abcdef0123456789abcdef0123456789', NOW, NOW],
    );
    const first = await applyPublicSeed(db, makeSeed(), { env: { ASSETS: assetsMock() }, mediaManifest: manifest });
    const rollback = await rollbackContentSync(db);
    expect(rollback.revertedRunId).toBe(first.runId);
    expect(rollback.deleted).toBe(7);
    expect(rollback.restored).toBe(0);
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM products')).toEqual({ c: 0 });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM articles')).toEqual({ c: 0 });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM users')).toEqual({ c: 0 });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM newsletter_subscribers')).toEqual({ c: 1 });
  });

  test('sync never deletes a remote row that is missing from the seed', async () => {
    const db = await freshDb();
    await applyPublicSeed(db, makeSeed(), { env: { ASSETS: assetsMock() }, mediaManifest: manifest });

    const trimmed = makeSeed();
    trimmed.tables.products!.rows = trimmed.tables.products!.rows.filter((row) => row.slug !== 'test-b');
    const result = await applyPublicSeed(db, trimmed, { env: { ASSETS: assetsMock() }, mediaManifest: manifest });
    expect(result.totals.remoteExtra).toBeGreaterThanOrEqual(1);
    expect(result.tables.products?.remoteExtra).toBe(1);
    expect(result.protection.rowsDeleted).toBe(0);
    const kept = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM products WHERE slug = ?', ['test-b']);
    expect(kept?.c).toBe(1);
  });

  test('score or media verification failure writes nothing', async () => {
    const db = await freshDb();
    const badScore = makeSeed();
    (badScore.tables.products!.rows[0] as Record<string, unknown>).spudscore = 99;
    await expect(
      applyPublicSeed(db, badScore, { env: { ASSETS: assetsMock() }, mediaManifest: manifest }),
    ).rejects.toBeInstanceOf(ContentSyncError);
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM products')).toEqual({ c: 0 });

    const wrongMedia: MediaManifestEntry[] = [{ ...manifest[0]!, sha256: '0'.repeat(64) }];
    await expect(
      applyPublicSeed(db, makeSeed(), { env: { ASSETS: assetsMock() }, mediaManifest: wrongMedia }),
    ).rejects.toMatchObject({ code: 'media_verification_failed' });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM products')).toEqual({ c: 0 });

    const missingMedia = await applyPublicSeed(db, makeSeed(), {
      env: { ASSETS: assetsMock('/media/other.webp') },
      mediaManifest: manifest,
    }).catch((error) => error);
    expect(missingMedia).toMatchObject({ code: 'media_verification_failed' });
    expect(await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM products')).toEqual({ c: 0 });
  });
});

describe('content sync HTTP auth', () => {
  async function httpApp(extra: Partial<Bindings> = {}) {
    const db = await freshDb();
    const env: Bindings = {
      DB: db,
      DEMO_MODE: '0',
      SESSION_SECRET: 'test-secret-value-that-is-long-enough',
      CONTENT_SYNC_TOKEN: 'sync-token-for-tests-0123456789abcdef',
      ...extra,
    };
    return { db, env };
  }

  test('rejects missing token, accepts a valid bearer token, and fails closed without configuration', async () => {
    const { env } = await httpApp();
    const unauthorized = await app.fetch(
      new Request('http://test.local/api/content-sync/status'),
      env,
    );
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.headers.get('cache-control')).toBe('no-store');

    const status = await app.fetch(
      new Request('http://test.local/api/content-sync/status', {
        headers: { authorization: `Bearer ${env.CONTENT_SYNC_TOKEN}` },
      }),
      env,
    );
    expect(status.status).toBe(200);

    const unconfigured = await httpApp({ CONTENT_SYNC_TOKEN: undefined });
    const closed = await app.fetch(new Request('http://test.local/api/content-sync/status'), unconfigured.env);
    expect(closed.status).toBe(503);
  });

  test('applies and rolls back over HTTP with confirmation and media verification', async () => {
    const { env } = await httpApp({ ASSETS: assetsMock() });
    const headers = {
      authorization: `Bearer ${env.CONTENT_SYNC_TOKEN}`,
      'content-type': 'application/json',
      origin: 'http://test.local',
    };
    const apply = await app.fetch(
      new Request('http://test.local/api/content-sync/apply', {
        method: 'POST',
        headers,
        body: JSON.stringify({ seed: makeSeed(), mediaManifest: manifest, actor: 'test-suite' }),
      }),
      env,
    );
    expect(apply.status).toBe(200);
    const payload = (await apply.json()) as { ok: boolean; data: { runId: string; totals: { inserted: number } } };
    expect(payload.ok).toBe(true);
    expect(payload.data.totals.inserted).toBe(7);

    const noConfirm = await app.fetch(
      new Request('http://test.local/api/content-sync/rollback', {
        method: 'POST',
        headers,
        body: JSON.stringify({ runId: payload.data.runId }),
      }),
      env,
    );
    expect(noConfirm.status).toBe(400);

    const rollback = await app.fetch(
      new Request('http://test.local/api/content-sync/rollback', {
        method: 'POST',
        headers,
        body: JSON.stringify({ runId: payload.data.runId, confirm: true }),
      }),
      env,
    );
    expect(rollback.status).toBe(200);
    const rolled = (await rollback.json()) as { ok: boolean; data: { deleted: number; revertedRunId: string } };
    expect(rolled.ok).toBe(true);
    expect(rolled.data.revertedRunId).toBe(payload.data.runId);
    expect(rolled.data.deleted).toBe(7);
  });
});
