import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { exec, ensureSchema } from './db';
import { ensurePhase2Schema } from './schema';
import { ensureNewsroomSchema, buildDrafts } from './newsroom';
import { ensureDiscoverySchema } from './discovery';
import { ensureEditorialVoiceSchema } from './editorial-voice';
import { ensureReviewHarvestSchema } from './review-harvest';
import {
  HEARTBEAT_KEY,
  buildResearchPacket,
  formatAttentionReport,
  formatTopicsReport,
  newsroomAttention,
  saveDaemonHeartbeat,
  selectEditorialTopics,
} from './newsroom-attention';

type TestDb = ReturnType<typeof createLocalD1>;

const NOW = new Date('2026-12-15T12:00:00.000Z');
const paths: string[] = [];

async function freshDb(): Promise<TestDb> {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-attention-${Date.now()}-${Math.floor(Math.random() * 10_000)}.db`;
  paths.push(path);
  const db = createLocalD1(path);
  await ensureSchema(db);
  await ensurePhase2Schema(db);
  await ensureNewsroomSchema(db);
  await ensureDiscoverySchema(db);
  await ensureEditorialVoiceSchema(db);
  await ensureReviewHarvestSchema(db);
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

async function addProduct(db: TestDb, id: string, slug: string, name: string, extra: { spudscore?: number | null; scoreStatus?: string } = {}) {
  const now = NOW.toISOString();
  await exec(
    db,
    `INSERT INTO products (id, slug, name, category_slug, evaluation_scope, rating_status, spudscore, score_status,
       score_confidence, created_at, updated_at, is_demo)
     VALUES (?, ?, ?, 'mini-pcs', 'not_tested', 'unrated', ?, ?, 'low', ?, ?, 0)`,
    [id, slug, name, extra.spudscore ?? null, extra.scoreStatus ?? 'unrated', now, now],
  );
}

async function addDraft(
  db: TestDb,
  id: string,
  overrides: {
    title?: string;
    status?: string;
    voice?: string | null;
    fact?: string | null;
    angle?: string | null;
    body?: string;
    createdAt?: string;
  } = {},
) {
  const created = overrides.createdAt ?? NOW.toISOString();
  await exec(
    db,
    `INSERT INTO articles (id, slug, title, dek, body_md, division, format, author_name, author_role, status,
       created_at, updated_at, is_demo, ai_assisted)
     VALUES (?, ?, ?, 'dek', ?, 'daily_rot', 'news', 'The Rotten Potato Newsroom', 'Automated research desk',
       ?, ?, ?, 0, 1)`,
    [
      id,
      `slug-${id}`,
      overrides.title ?? `Draft ${id}`,
      overrides.body ?? 'A body with a source: https://example.com/source',
      overrides.status ?? 'draft',
      created,
      created,
    ],
  );
  await exec(db, 'UPDATE articles SET voice_status = ?, fact_check_status = ?, angle = ? WHERE id = ?', [
    overrides.voice ?? null,
    overrides.fact ?? null,
    overrides.angle ?? null,
    id,
  ]);
}

async function addNewsItem(
  db: TestDb,
  id: string,
  overrides: {
    title?: string;
    status?: string;
    relevance?: number | null;
    publishedAt?: string | null;
    beat?: string | null;
    productSlug?: string | null;
    meta?: Record<string, unknown>;
    summary?: string | null;
  } = {},
) {
  const now = NOW.toISOString();
  const published = overrides.publishedAt === undefined ? new Date(NOW.getTime() - 3_600_000).toISOString() : overrides.publishedAt;
  await exec(
    db,
    `INSERT INTO news_items (id, url, canonical_url, title, summary, source_slug, source_name, published_at,
       fetched_at, division, dedupe_key, title_hash, status, product_slug, article_id, raw_meta, created_at, beat, relevance)
     VALUES (?, ?, ?, ?, ?, 'src', 'Source', ?, ?, 'fresh_spuds', ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
    [
      id,
      `https://example.com/${id}`,
      `https://example.com/${id}`,
      overrides.title ?? `Lead ${id}`,
      overrides.summary ?? 'A summary from the feed.',
      published,
      now,
      `key-${id}`,
      `hash-${id}`,
      overrides.status ?? 'new',
      overrides.productSlug ?? null,
      JSON.stringify(overrides.meta ?? {}),
      now,
      overrides.beat ?? null,
      overrides.relevance === undefined ? null : overrides.relevance,
    ],
  );
}

describe('newsroomAttention', () => {
  test('empty database returns an honest empty state', async () => {
    const db = await freshDb();
    const summary = await newsroomAttention(db, { now: NOW });
    expect(summary.counts.items.total).toBe(0);
    expect(summary.items).toEqual([]);
    expect(summary.heartbeat.present).toBe(false);
    expect(summary.heartbeat.source).toBe('none');
    expect(summary.counts.drafts.total).toBe(0);
    expect(summary.counts.leads.totalNew).toBe(0);
    expect(summary.counts.scores.scored).toBe(0);
    expect(formatAttentionReport(summary)).toContain('Needs attention: nothing.');
    expect(await selectEditorialTopics(db, { now: NOW })).toEqual([]);
  });

  test('builds queues from stored drafts, sources, jobs, scores, reviews and leads', async () => {
    const db = await freshDb();
    const old = new Date(NOW.getTime() - 72 * 3_600_000).toISOString();
    const recent = new Date(NOW.getTime() - 2 * 3_600_000).toISOString();

    await addProduct(db, 'p1', 'widget-one', 'Widget One', { spudscore: 82.5, scoreStatus: 'rated' });
    await addProduct(db, 'p2', 'widget-two', 'Widget Two', { spudscore: 71, scoreStatus: 'provisional' });

    // Drafts: one flagged, one with pending voice/fact check, one clean.
    await addDraft(db, 'd1', { title: 'Flagged draft', voice: 'flagged', fact: 'unchecked', angle: 'An angle' });
    await addDraft(db, 'd2', { title: 'Pending draft', voice: 'pending', fact: 'unchecked', angle: null, status: 'in_review' });
    await addDraft(db, 'd3', { title: 'Clean draft', voice: 'passed', fact: 'verified', angle: 'Clear angle' });

    // Feeds: one failing (recent fetch), one stale (no recent fetch).
    await exec(
      db,
      `INSERT INTO news_sources (slug, name, feed_url, kind, enabled, last_fetch_at, last_status, last_http, last_error, consecutive_failures, created_at)
       VALUES ('failing-feed', 'Failing Feed', 'https://example.com/feed', 'rss', 1, ?, 'failed', 503, 'upstream timeout', 3, ?)`,
      [recent, NOW.toISOString()],
    );
    await exec(
      db,
      `INSERT INTO news_sources (slug, name, feed_url, kind, enabled, last_fetch_at, last_status, last_http, consecutive_failures, created_at)
       VALUES ('stale-feed', 'Stale Feed', 'https://example.com/stale', 'rss', 1, ?, 'ok', 200, 0, ?)`,
      [old, NOW.toISOString()],
    );
    await exec(
      db,
      `INSERT INTO news_sources (slug, name, feed_url, kind, enabled, consecutive_failures, created_at)
       VALUES ('off-feed', 'Disabled Feed', 'https://example.com/off', 'rss', 0, 0, ?)`,
      [NOW.toISOString()],
    );

    await exec(
      db,
      `INSERT INTO ingestion_jobs (id, kind, status, dry_run, started_at, error, attempts)
       VALUES ('job-failed-1', 'rss', 'failed', 0, ?, 'connection refused', 2)`,
      [recent],
    );

    await exec(
      db,
      `INSERT INTO score_verifications (id, product_id, computed_at, verdict, created_at)
       VALUES ('v1', 'p1', ?, 'stale', ?), ('v2', 'p2', ?, 'ok', ?)`,
      [recent, recent, old, old],
    );

    await exec(
      db,
      `INSERT INTO review_candidates (id, product_id, publisher, url, title, status, created_at)
       VALUES ('c1', 'p1', 'Example Reviews', 'https://example.com/review', 'Widget One review', 'candidate', ?)`,
      [recent],
    );
    await exec(
      db,
      `INSERT INTO reviews (id, product_id, publisher, title, url, status, is_demo, created_at)
       VALUES ('r1', 'p1', 'Example Reviews', 'Pending review', 'https://example.com/r1', 'pending', 0, ?)`,
      [recent],
    );

    await exec(
      db,
      `INSERT INTO news_runs (id, started_at, finished_at, status, sources_run, items_found, items_new, items_duplicate, items_queued)
       VALUES ('run-1', ?, ?, 'completed_with_failures', 2, 4, 2, 2, 0)`,
      [recent, recent],
    );

    // Leads: fresh ranked 88, fresh ranked 50, fresh unranked, stale ranked, used ranked.
    await addNewsItem(db, 'lead-88', {
      title: 'Top ranked lead',
      relevance: 88,
      beat: 'alternative-os',
      publishedAt: new Date(NOW.getTime() - 2 * 3_600_000).toISOString(),
      productSlug: 'widget-one',
      summary: 'A feed summary to check.',
      meta: {
        related: [{ title: 'Related story', url: 'https://example.com/related', source: 'other' }],
        discovery: { notes: ['beat match', 'high technical detail'], components: { credibility: 80, freshness: 95, beatMatch: 90, technical: 85, clarity: 70, penalty: 0 } },
      },
    });
    await addNewsItem(db, 'lead-50', {
      title: 'Second ranked lead',
      relevance: 50,
      publishedAt: new Date(NOW.getTime() - 1 * 3_600_000).toISOString(),
    });
    await addNewsItem(db, 'lead-unranked', {
      title: 'Newest unranked lead',
      relevance: null,
      publishedAt: new Date(NOW.getTime() - 30 * 60_000).toISOString(),
    });
    await addNewsItem(db, 'lead-stale', {
      title: 'Stale ranked lead',
      relevance: 99,
      publishedAt: new Date(NOW.getTime() - 40 * 86_400_000).toISOString(),
    });
    await addNewsItem(db, 'lead-used', { title: 'Used lead', relevance: 95, status: 'used' });

    // Research sources due now.
    await exec(
      db,
      `INSERT INTO sources (id, slug, name, kind, enabled, next_run_at, created_at)
       VALUES ('s1', 'due-source', 'Due Source', 'rss', 1, ?, ?)`,
      [old, NOW.toISOString()],
    );

    // Daemon heartbeat: fresh, failed, with a failed step.
    await saveDaemonHeartbeat(db, {
      updatedAt: NOW.toISOString(),
      mode: 'live',
      lastOutcome: 'failed',
      lastError: 'a step failed',
      lastCycle: {
        ok: false,
        steps: [
          { step: 'newsroom', status: 'ok', detail: 'ok' },
          { step: 'drafts', status: 'failed', detail: 'failed after 2 attempts · timeout' },
        ],
      },
    });

    const summary = await newsroomAttention(db, { now: NOW });

    expect(summary.heartbeat.present).toBe(true);
    expect(summary.heartbeat.lastOutcome).toBe('failed');
    expect(summary.heartbeat.failedSteps.map((step) => step.step)).toEqual(['drafts']);

    expect(summary.counts.drafts.total).toBe(3);
    expect(summary.counts.drafts.flagged).toBe(1);
    expect(summary.counts.drafts.factCheckOpen).toBe(2);
    expect(summary.drafts.map((draft) => draft.id).sort()).toEqual(['d1', 'd2']);

    expect(summary.failingSources.map((source) => source.slug)).toEqual(['failing-feed']);
    expect(summary.staleSources.map((source) => source.slug)).toEqual(['stale-feed']);
    expect(summary.counts.sources.enabled).toBe(2);
    expect(summary.counts.sources.disabled).toBe(1);

    expect(summary.counts.failedJobs).toBe(1);
    expect(summary.counts.scores.scored).toBe(2);
    expect(summary.counts.scores.needsCheck).toBe(1);
    expect(summary.counts.scores.staleVerification).toBe(1);
    expect(summary.counts.reviews.candidatesPending).toBe(1);
    expect(summary.counts.reviews.reviewsPending).toBe(1);
    expect(summary.counts.sourcesDue).toBe(1);

    expect(summary.counts.leads.totalNew).toBe(4);
    expect(summary.counts.leads.ranked).toBe(3);
    expect(summary.counts.leads.freshRanked).toBe(2);
    expect(summary.counts.leads.stale).toBe(1);

    const keys = summary.items.map((item) => item.key);
    expect(keys).toContain('daemon:failed');
    expect(keys).toContain('daemon:steps');
    expect(keys).toContain('draft:d1');
    expect(keys).toContain('draft:d2');
    expect(keys).not.toContain('draft:d3');
    expect(keys).toContain('source:failing-feed');
    expect(keys).toContain('sources:stale');
    expect(keys).toContain('job:job-failed-1');
    expect(keys).toContain('newsrun:latest');
    expect(keys).toContain('score:widget-one');
    expect(keys).toContain('scores:stale-verification');
    expect(keys).toContain('reviews:candidates');
    expect(keys).toContain('reviews:pending');
    expect(keys).toContain('leads:stale');

    // High severity always sorts before medium and low.
    const ranks = summary.items.map((item) => (item.severity === 'high' ? 0 : item.severity === 'medium' ? 1 : 2));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));

    // The flagged draft is high, the pending one is not.
    expect(summary.drafts.find((draft) => draft.id === 'd1')?.severity).toBe('high');
    expect(summary.drafts.find((draft) => draft.id === 'd2')?.severity).toBe('medium');
    // The failing ingestion job is surfaced, the clean draft is not.
    expect(keys.filter((key) => key.startsWith('draft:'))).toHaveLength(2);

    const text = formatAttentionReport(summary);
    expect(text).toContain('Open items:');
    expect(text).toContain('The last daemon cycle failed');
    expect(text).toContain('Daemon heartbeat: failed');
  });

  test('a missing heartbeat is flagged only when the database has activity', async () => {
    const db = await freshDb();
    await addNewsItem(db, 'lead-1', { title: 'Some lead', relevance: 60 });
    const summary = await newsroomAttention(db, { now: NOW });
    expect(summary.heartbeat.present).toBe(false);
    expect(summary.items.some((item) => item.key === 'daemon:missing')).toBe(true);

    await saveDaemonHeartbeat(db, { updatedAt: NOW.toISOString(), mode: 'live', lastOutcome: 'ok', lastCycle: { ok: true, steps: [] } });
    const after = await newsroomAttention(db, { now: NOW });
    expect(after.heartbeat.present).toBe(true);
    expect(after.items.some((item) => item.key === 'daemon:missing')).toBe(false);
  });

  test('a stale heartbeat and stale verification are medium items', async () => {
    const db = await freshDb();
    const old = new Date(NOW.getTime() - 80 * 3_600_000).toISOString();
    await saveDaemonHeartbeat(db, { updatedAt: old, mode: 'live', lastOutcome: 'ok', lastCycle: { ok: true, steps: [] } });
    await addProduct(db, 'p1', 'widget', 'Widget', { spudscore: 80, scoreStatus: 'rated' });
    await exec(
      db,
      "INSERT INTO score_verifications (id, product_id, computed_at, verdict, created_at) VALUES ('v1', 'p1', ?, 'ok', ?)",
      [old, old],
    );
    const summary = await newsroomAttention(db, { now: NOW });
    expect(summary.heartbeat.stale).toBe(true);
    expect(summary.items.find((item) => item.key === 'daemon:stale')?.severity).toBe('medium');
    expect(summary.items.find((item) => item.key === 'scores:stale-verification')?.severity).toBe('medium');
  });
});

describe('editorial topic selection', () => {
  test('ranks fresh leads by stored relevance then date and excludes stale and used rows', async () => {
    const db = await freshDb();
    await addNewsItem(db, 'a', { title: 'Relevance 70 older', relevance: 70, publishedAt: new Date(NOW.getTime() - 2 * 86_400_000).toISOString() });
    await addNewsItem(db, 'b', { title: 'Relevance 90', relevance: 90, publishedAt: new Date(NOW.getTime() - 3 * 86_400_000).toISOString() });
    await addNewsItem(db, 'c', { title: 'Unranked newer', relevance: null, publishedAt: new Date(NOW.getTime() - 60_000).toISOString() });
    await addNewsItem(db, 'd', { title: 'Relevance 70 newer', relevance: 70, publishedAt: new Date(NOW.getTime() - 3_600_000).toISOString() });
    await addNewsItem(db, 'e', { title: 'Stale 99', relevance: 99, publishedAt: new Date(NOW.getTime() - 40 * 86_400_000).toISOString() });
    await addNewsItem(db, 'f', { title: 'Used 99', relevance: 99, status: 'used' });

    const topics = await selectEditorialTopics(db, { now: NOW, limit: 5 });
    expect(topics.map((topic) => topic.title)).toEqual(['Relevance 90', 'Relevance 70 newer', 'Relevance 70 older', 'Unranked newer']);
    expect(topics[0]?.relevance).toBe(90);
    expect(topics[3]?.relevance).toBeNull();
    expect(formatTopicsReport(topics)).toContain('1. Relevance 90');
  });
});

describe('research packet', () => {
  test('assembles a packet from stored fields only', async () => {
    const db = await freshDb();
    await addProduct(db, 'p1', 'widget-one', 'Widget One', { spudscore: 82.5, scoreStatus: 'rated' });
    await addNewsItem(db, 'lead-1', {
      title: 'A promising lead',
      relevance: 88,
      beat: 'alternative-os',
      productSlug: 'widget-one',
      summary: 'Feed summary text.',
      meta: {
        related: [{ title: 'Related story', url: 'https://example.com/related', source: 'other' }],
        discovery: { notes: ['note one'], components: { credibility: 80, freshness: 95 } },
      },
    });
    const packet = await buildResearchPacket(db, 'lead-1', NOW);
    expect(packet).not.toBeNull();
    expect(packet!.item.title).toBe('A promising lead');
    expect(packet!.item.relevance).toBe(88);
    expect(packet!.related).toHaveLength(1);
    expect(packet!.product?.name).toBe('Widget One');
    expect(packet!.suggestedAngle.length).toBeGreaterThan(10);
    expect(packet!.verificationChecklist.length).toBeGreaterThanOrEqual(5);
    expect(packet!.markdown).toContain('https://example.com/lead-1');
    expect(packet!.markdown).toContain('A promising lead');
    expect(packet!.markdown).toContain('Related story');
    expect(packet!.markdown).toContain('Verification checklist');
    expect(packet!.markdown).toContain('It did not verify a claim');
    expect(await buildResearchPacket(db, 'does-not-exist', NOW)).toBeNull();
  });
});

describe('quality-first draft selection', () => {
  test('buildDrafts prefers relevance-ranked fresh leads and ignores stale volume', async () => {
    const db = await freshDb();
    await addNewsItem(db, 'ranked', {
      title: 'Ranked lead',
      relevance: 88,
      publishedAt: new Date(NOW.getTime() - 2 * 3_600_000).toISOString(),
    });
    await addNewsItem(db, 'unranked', {
      title: 'Unranked newer lead',
      relevance: null,
      publishedAt: new Date(NOW.getTime() - 60_000).toISOString(),
    });
    await addNewsItem(db, 'stale', {
      title: 'Stale high relevance lead',
      relevance: 99,
      publishedAt: new Date(NOW.getTime() - 40 * 86_400_000).toISOString(),
    });

    const ranked = await buildDrafts(db, { dryRun: true, limit: 1, now: NOW });
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.title).toBe('Ranked lead');

    const newestFirst = await buildDrafts(db, { dryRun: true, limit: 1, now: NOW, qualityFirst: false });
    expect(newestFirst[0]?.title).toBe('Unranked newer lead');

    const all = await buildDrafts(db, { dryRun: true, limit: 10, now: NOW });
    expect(all.map((draft) => draft.title)).toEqual(['Ranked lead', 'Unranked newer lead']);
  });
});

describe('heartbeat persistence', () => {
  test('saves under settings and overwrites in place', async () => {
    const db = await freshDb();
    await saveDaemonHeartbeat(db, { updatedAt: NOW.toISOString(), mode: 'dry-run', lastOutcome: 'ok', lastCycle: { ok: true, steps: [] } });
    const first = await newsroomAttention(db, { now: NOW });
    expect(first.heartbeat.mode).toBe('dry-run');
    expect(first.heartbeat.updatedAt).toBe(NOW.toISOString());

    await saveDaemonHeartbeat(db, { updatedAt: NOW.toISOString(), mode: 'live', lastOutcome: 'ok', lastCycle: { ok: true, steps: [] } });
    const second = await newsroomAttention(db, { now: NOW });
    expect(second.heartbeat.mode).toBe('live');
    const row = await db.prepare('SELECT COUNT(*) AS c FROM settings WHERE key = ?').bind(HEARTBEAT_KEY).first<{ c: number }>();
    expect(Number(row?.c ?? 0)).toBe(1);
  });
});
