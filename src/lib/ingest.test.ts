import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { all, ensureSchema, exec, one } from './db';
import type { D1Database } from './d1';
import {
  ADAPTERS,
  cleanSummary,
  decodeEntities,
  matchProduct,
  normaliseVersion,
  parseArxiv,
  parseRss,
  runIngestion,
  stripHtml,
} from './ingest';
import { dueSources, runDue, sourceHealth } from './scheduler';
import type { SourceRow } from './repo';

let db: D1Database;
let path = '';
let counter = 0;

function makeSource(overrides: Partial<SourceRow> = {}): SourceRow {
  return {
    id: `src-${counter}`,
    slug: 'test-source',
    name: 'Test Source',
    url: 'https://example.com',
    kind: 'github_releases',
    reliability: 70,
    permission_status: 'api_terms',
    notes: null,
    endpoint: 'acme/tool',
    schedule: null,
    enabled: 1,
    last_checked_at: null,
    last_status: null,
    created_at: new Date().toISOString(),
    ...overrides,
  } as SourceRow;
}

async function seedSource(source: SourceRow): Promise<void> {
  await exec(
    db,
    `INSERT INTO sources (id, slug, name, url, kind, reliability, permission_status, endpoint, enabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      source.id,
      source.slug,
      source.name,
      source.url,
      source.kind,
      source.reliability,
      source.permission_status,
      source.endpoint,
      source.enabled,
      source.created_at,
    ],
  );
}

beforeEach(async () => {
  mkdirSync('.data', { recursive: true });
  counter += 1;
  path = `.data/tmp-ingest-${Date.now()}-${counter}.db`;
  db = createLocalD1(path);
  await ensureSchema(db);
  await exec(
    db,
    `INSERT INTO products (id, slug, name, category_slug, summary, created_at, updated_at)
     VALUES ('p1', 'acme-tool', 'Acme Tool', 'homelab-software', 'A tool.', ?, ?)`,
    [new Date().toISOString(), new Date().toISOString()],
  );
});

afterEach(() => {
  try {
    rmSync(path, { force: true });
    rmSync(`${path}-wal`, { force: true });
    rmSync(`${path}-shm`, { force: true });
  } catch {
    /* the OS may still hold the handle; the file is under .data/ and is ignored */
  }
});

function githubPayload(tag = 'v2.0.0') {
  return [
    {
      id: 101,
      tag_name: tag,
      html_url: `https://github.com/acme/tool/releases/tag/${tag}`,
      published_at: '2026-11-20T10:00:00Z',
      body: '<p>Acme Tool release notes. <b>Fast</b> and stable.</p>',
    },
  ];
}

function fakeFetch(payload: unknown, status = 200): { impl: typeof fetch; calls: number[] } {
  const state = { calls: [] as number[] };
  const impl = (async (input: RequestInfo | URL) => {
    state.calls.push(1);
    void input;
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { impl, calls: state.calls };
}

describe('content cleaning', () => {
  test('markup is removed and entities decoded', () => {
    expect(stripHtml('<p>Hello <b>world</b></p>')).toBe('Hello world');
    expect(stripHtml('<script>alert(1)</script>Safe')).toBe('Safe');
    expect(decodeEntities('A &amp; B &#8211; C')).toBe('A & B – C');
  });

  test('summaries are capped', () => {
    const long = 'word '.repeat(200);
    const summary = cleanSummary(long, 100) ?? '';
    expect(summary.length).toBeLessThanOrEqual(100);
    expect(summary.endsWith('…')).toBe(true);
  });
});

describe('rss parsing', () => {
  test('extracts items without a dependency', () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><title>Acme Tool 2.0 ships</title><link>https://example.com/a</link>
      <pubDate>Mon, 01 Dec 2026 09:00:00 GMT</pubDate><description><![CDATA[<p>Now faster</p>]]></description>
      <guid>a-1</guid></item>
    </channel></rss>`;
    const items = parseRss(xml);
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe('Acme Tool 2.0 ships');
    expect(items[0]?.summary).toBe('Now faster');
    expect(items[0]?.publishedAt).toBe('2026-12-01T09:00:00.000Z');
  });
});

describe('product matching', () => {
  const products = [{ slug: 'acme-tool', name: 'Acme Tool', family: 'Acme' }];
  test('matches a product name inside a title', () => {
    expect(matchProduct('Acme Tool v3 released', products)?.slug).toBe('acme-tool');
  });
  test('does not match unrelated titles', () => {
    expect(matchProduct('Some other product', products)).toBeNull();
  });
});

describe('ingestion runs', () => {
  test('a dry run records the job but queues nothing', async () => {
    const source = makeSource();
    await seedSource(source);
    const fake = fakeFetch(githubPayload());
    const result = await runIngestion(db, source, { dryRun: true, fetchImpl: fake.impl });

    expect(result.status).toBe('success');
    expect(result.itemsFound).toBe(1);
    expect(result.itemsCreated).toBe(0);
    const jobs = await all<{ status: string; dry_run: number; items_found: number }>(db, 'SELECT * FROM ingestion_jobs');
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.dry_run).toBe(1);
    const items = await all(db, 'SELECT * FROM ingestion_items');
    expect(items).toHaveLength(0);
  });

  test('a second live run deduplicates the same item', async () => {
    const source = makeSource();
    await seedSource(source);

    const first = await runIngestion(db, source, { dryRun: false, fetchImpl: fakeFetch(githubPayload()).impl });
    expect(first.status).toBe('success');
    expect(first.itemsCreated).toBe(1);

    const second = await runIngestion(db, source, { dryRun: false, fetchImpl: fakeFetch(githubPayload()).impl });
    expect(second.itemsCreated).toBe(0);
    expect(second.itemsUpdated).toBe(1);

    const linked = await one<{ status: string; product_slug: string | null }>(
      db,
      "SELECT status, product_slug FROM ingestion_items WHERE status = 'linked' LIMIT 1",
    );
    expect(linked?.product_slug).toBe('acme-tool');
  });

  test('a source without fetch permission is refused before any request', async () => {
    const source = makeSource({ permission_status: 'link_only', kind: 'rss', endpoint: 'https://example.com/feed.xml' });
    await seedSource(source);
    const fake = fakeFetch({});
    const result = await runIngestion(db, source, { dryRun: true, fetchImpl: fake.impl });

    expect(result.status).toBe('skipped');
    expect(result.itemsFound).toBe(0);
    expect(fake.calls).toHaveLength(0);
  });

  test('a disabled source is refused', async () => {
    const source = makeSource({ enabled: 0 });
    await seedSource(source);
    const fake = fakeFetch(githubPayload());
    const result = await runIngestion(db, source, { dryRun: true, fetchImpl: fake.impl });
    expect(result.status).toBe('skipped');
    expect(fake.calls).toHaveLength(0);
  });

  test('HTML in fetched content is stripped before storage', async () => {
    const source = makeSource({ kind: 'rss', endpoint: 'https://example.com/feed.xml', slug: 'rss-source' });
    await seedSource(source);
    const xml = `<rss><channel><item><title>Tiny Potato PC benchmark</title>
      <link>https://example.com/b</link><guid>b-1</guid>
      <description>&lt;script&gt;alert(1)&lt;/script&gt;&lt;p&gt;Hello &amp; welcome&lt;/p&gt;</description>
      </item></channel></rss>`;
    const impl = (async () => new Response(xml, { status: 200 })) as unknown as typeof fetch;
    await runIngestion(db, source, { dryRun: false, fetchImpl: impl });
    const item = await one<{ note: string | null }>(db, 'SELECT note FROM ingestion_items LIMIT 1');
    expect(item?.note ?? '').toContain('Hello & welcome');
    expect(item?.note ?? '').not.toContain('<');
  });

  test('an HTTP failure marks the job failed and never throws', async () => {
    const source = makeSource();
    await seedSource(source);
    const result = await runIngestion(db, source, {
      dryRun: true,
      fetchImpl: fakeFetch({ message: 'nope' }, 500).impl,
    });
    expect(result.status).toBe('failed');
    expect(result.error).toContain('500');
    const job = await one<{ status: string; error: string | null }>(db, 'SELECT status, error FROM ingestion_jobs LIMIT 1');
    expect(job?.status).toBe('failed');
    expect(job?.error).toContain('500');
  });

  test('the source registry records the last check', async () => {
    const source = makeSource();
    await seedSource(source);
    await runIngestion(db, source, { dryRun: true, fetchImpl: fakeFetch(githubPayload()).impl });
    const row = await one<{ last_status: string; last_checked_at: string | null }>(
      db,
      'SELECT last_status, last_checked_at FROM sources WHERE id = ?',
      [source.id],
    );
    expect(row?.last_status).toBe('success');
    expect(row?.last_checked_at).not.toBeNull();
  });
});

function sequenceFetch(steps: (() => Response)[]): { impl: typeof fetch; calls: number[] } {
  const state = { calls: [] as number[] };
  const impl = (async () => {
    state.calls.push(1);
    const step = steps[Math.min(state.calls.length - 1, steps.length - 1)] as () => Response;
    return step();
  }) as unknown as typeof fetch;
  return { impl, calls: state.calls };
}

describe('incremental fetching', () => {
  test('a 304 response is a success and writes no rows', async () => {
    const source = makeSource();
    await seedSource(source);
    const sequence = sequenceFetch([
      () => new Response(JSON.stringify(githubPayload()), { status: 200, headers: { etag: 'W/"abc"' } }),
      () => new Response(null, { status: 304 }),
    ]);

    const first = await runIngestion(db, source, { dryRun: false, fetchImpl: sequence.impl });
    expect(first.itemsCreated).toBe(1);

    const second = await runIngestion(db, source, { dryRun: false, fetchImpl: sequence.impl });
    expect(second.status).toBe('success');
    expect(second.notModified).toBe(true);
    expect(second.itemsFound).toBe(0);
    expect(second.itemsCreated).toBe(0);

    const items = await all(db, 'SELECT id FROM ingestion_items');
    expect(items).toHaveLength(1);
  });

  test('the ETag validator is stored and reused', async () => {
    const source = makeSource();
    await seedSource(source);
    const sequence = sequenceFetch([
      () => new Response(JSON.stringify(githubPayload()), { status: 200, headers: { etag: 'W/"abc"' } }),
      () => new Response(null, { status: 304 }),
    ]);
    await runIngestion(db, source, { dryRun: false, fetchImpl: sequence.impl });
    const cursor = await one<{ cursor: string }>(db, 'SELECT cursor FROM ingestion_cursors WHERE source_id = ?', [
      source.id,
    ]);
    const stored = JSON.parse(cursor?.cursor ?? '{}') as { etag?: string };
    expect(stored.etag).toBe('W/"abc"');
  });

  test('a dry run does not store a cursor', async () => {
    const source = makeSource();
    await seedSource(source);
    const impl = (async () =>
      new Response(JSON.stringify(githubPayload()), { status: 200, headers: { etag: 'W/"dry"' } })) as unknown as typeof fetch;
    await runIngestion(db, source, { dryRun: true, fetchImpl: impl });
    const cursor = await one(db, 'SELECT cursor FROM ingestion_cursors WHERE source_id = ?', [source.id]);
    expect(cursor).toBeNull();
  });
});

describe('retry backoff', () => {
  test('a failure schedules a retry with exponential backoff', async () => {
    const source = makeSource();
    await seedSource(source);
    const now = new Date('2026-12-12T10:00:00Z');

    const failed = await runIngestion(db, source, {
      dryRun: false,
      now,
      fetchImpl: fakeFetch({ message: 'boom' }, 500).impl,
    });
    expect(failed.status).toBe('failed');

    const afterFirst = await one<{ consecutive_failures: number; next_run_at: string | null; last_error: string | null }>(
      db,
      'SELECT consecutive_failures, next_run_at, last_error FROM sources WHERE id = ?',
      [source.id],
    );
    expect(afterFirst?.consecutive_failures).toBe(1);
    expect(afterFirst?.last_error ?? '').toContain('500');
    const firstDelay = new Date(afterFirst?.next_run_at ?? 0).getTime() - now.getTime();
    expect(firstDelay).toBe(60 * 60 * 1000);

    await runIngestion(db, source, { dryRun: false, now, fetchImpl: fakeFetch({}, 500).impl });
    const afterSecond = await one<{ consecutive_failures: number; next_run_at: string | null }>(
      db,
      'SELECT consecutive_failures, next_run_at FROM sources WHERE id = ?',
      [source.id],
    );
    expect(afterSecond?.consecutive_failures).toBe(2);
    const secondDelay = new Date(afterSecond?.next_run_at ?? 0).getTime() - now.getTime();
    expect(secondDelay).toBe(4 * 60 * 60 * 1000);
  });

  test('a later success clears the failure state and schedules the next run', async () => {
    const source = makeSource();
    await seedSource(source);
    await runIngestion(db, source, { dryRun: false, fetchImpl: fakeFetch({}, 500).impl });
    const ok = await runIngestion(db, source, { dryRun: false, fetchImpl: fakeFetch(githubPayload()).impl });
    expect(ok.status).toBe('success');
    const row = await one<{ consecutive_failures: number; next_run_at: string | null; last_error: string | null }>(
      db,
      'SELECT consecutive_failures, next_run_at, last_error FROM sources WHERE id = ?',
      [source.id],
    );
    expect(row?.consecutive_failures).toBe(0);
    expect(row?.last_error).toBeNull();
    expect(new Date(row?.next_run_at ?? 0).getTime()).toBeGreaterThan(Date.now());
  });

  test('an explicit schedule is honoured', async () => {
    const source = makeSource({ schedule: '1h' });
    await seedSource(source);
    const now = new Date('2026-12-12T10:00:00Z');
    await runIngestion(db, source, { dryRun: false, now, fetchImpl: fakeFetch(githubPayload()).impl });
    const row = await one<{ next_run_at: string | null }>(db, 'SELECT next_run_at FROM sources WHERE id = ?', [
      source.id,
    ]);
    expect(row?.next_run_at).toBe('2026-12-12T11:00:00.000Z');
  });

  test('a dry run does not touch the retry schedule', async () => {
    const source = makeSource();
    await seedSource(source);
    await runIngestion(db, source, { dryRun: true, fetchImpl: fakeFetch({}, 500).impl });
    const row = await one<{ consecutive_failures: number; next_run_at: string | null }>(
      db,
      'SELECT consecutive_failures, next_run_at FROM sources WHERE id = ?',
      [source.id],
    );
    expect(row?.consecutive_failures).toBe(0);
    expect(row?.next_run_at).toBeNull();
  });
});

describe('version detection', () => {
  test('release tags are normalised, prose is not', () => {
    expect(normaliseVersion('v1.2.3')).toBe('1.2.3');
    expect(normaliseVersion('0.40.22')).toBe('0.40.22');
    expect(normaliseVersion('latest')).toBeNull();
    expect(normaliseVersion(null)).toBeNull();
  });

  test('a detected release is recorded once, even after repeated runs', async () => {
    const source = makeSource();
    await seedSource(source);
    const first = await runIngestion(db, source, { dryRun: false, fetchImpl: fakeFetch(githubPayload('v2.0.0')).impl });
    expect(first.versionsCreated).toBe(1);
    const second = await runIngestion(db, source, { dryRun: false, fetchImpl: fakeFetch(githubPayload('v2.0.0')).impl });
    expect(second.versionsCreated).toBe(0);
    const versions = await all<{ version: string; product_id: string }>(db, 'SELECT version, product_id FROM product_versions');
    expect(versions).toHaveLength(1);
    expect(versions[0]?.version).toBe('2.0.0');
  });

  test('a dry run records no versions', async () => {
    const source = makeSource();
    await seedSource(source);
    await runIngestion(db, source, { dryRun: true, fetchImpl: fakeFetch(githubPayload('v9.9.9')).impl });
    const versions = await all(db, 'SELECT id FROM product_versions');
    expect(versions).toHaveLength(0);
  });
});

describe('additional adapters', () => {
  test('arXiv Atom entries are normalised to https and prefixed ids', () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <id>http://arxiv.org/abs/2612.00001v1</id>
        <title>A Study of Potatoes</title>
        <updated>2026-12-10T00:00:00Z</updated>
        <link href="http://arxiv.org/abs/2612.00001v1" rel="alternate" type="text/html"/>
        <summary>We test root vegetables.</summary>
      </entry>
    </feed>`;
    const items = parseArxiv(xml);
    expect(items).toHaveLength(1);
    expect(items[0]?.externalId).toBe('arxiv:2612.00001v1');
    expect(items[0]?.url).toBe('https://arxiv.org/abs/2612.00001v1');
    expect(items[0]?.summary ?? '').toContain('Preprint abstract');
  });

  test('Hugging Face metadata maps to a discovered item', async () => {
    const source = makeSource({ kind: 'huggingface_models', endpoint: null });
    const impl = fakeFetch([
      {
        id: 'acme/tater-7b',
        pipeline_tag: 'text-generation',
        downloads: 1234,
        likes: 56,
        lastModified: '2026-11-01T00:00:00Z',
      },
    ]).impl;
    const result = await ADAPTERS.huggingface_models?.fetchItems(source, {
      fetchImpl: impl,
      signal: AbortSignal.timeout(1000),
    });
    expect(result?.items).toHaveLength(1);
    expect(result?.items[0]?.externalId).toBe('hf:acme/tater-7b');
    expect(result?.items[0]?.url).toBe('https://huggingface.co/acme/tater-7b');
    expect(result?.items[0]?.summary ?? '').toContain('1234 downloads');
  });

  test('the JSON adapter refuses a non-https endpoint', async () => {
    const source = makeSource({ kind: 'http_json', endpoint: 'http://example.com/feed.json' });
    const fake = fakeFetch([]);
    const result = await runIngestion(db, source, { dryRun: true, fetchImpl: fake.impl });
    expect(result.status).toBe('failed');
    expect(fake.calls).toHaveLength(0);
  });
});

describe('scheduler', () => {
  async function seedTwoSources() {
    const first = makeSource({ id: 'src-a', slug: 'source-a', endpoint: 'acme/a' });
    const second = makeSource({ id: 'src-b', slug: 'source-b', endpoint: 'acme/b' });
    await seedSource(first);
    await seedSource(second);
    return { first, second };
  }

  test('a source scheduled in the future is not due', async () => {
    const { first } = await seedTwoSources();
    const future = new Date(Date.now() + 3_600_000).toISOString();
    await exec(db, 'UPDATE sources SET next_run_at = ? WHERE id = ?', [future, first.id]);
    const due = await dueSources(db);
    expect(due.map((source) => source.slug)).not.toContain('source-a');
    expect(due.map((source) => source.slug)).toContain('source-b');
  });

  test('a zero time budget stops the sweep and leaves the rest due', async () => {
    await seedTwoSources();
    const sweep = await runDue(db, { dryRun: true, budgetMs: 0 });
    expect(sweep.status).toBe('budget_exhausted');
    expect(sweep.sourcesRun).toBe(0);
    expect(sweep.deferred).toBe(2);
    const again = await dueSources(db);
    expect(again).toHaveLength(2);
    const row = await one<{ status: string; sources_due: number }>(
      db,
      'SELECT status, sources_due FROM ingestion_sweeps WHERE id = ?',
      [sweep.sweepId],
    );
    expect(row?.status).toBe('budget_exhausted');
    expect(row?.sources_due).toBe(2);
  });

  test('a sweep runs runnable sources and reports health', async () => {
    const { first } = await seedTwoSources();
    const sweep = await runDue(db, {
      dryRun: true,
      fetchImpl: fakeFetch(githubPayload()).impl,
      triggeredBy: 'test',
    });
    expect(sweep.sourcesRun).toBe(2);
    expect(sweep.results.every((result) => result.status === 'success')).toBe(true);

    await runIngestion(db, first, { dryRun: false, fetchImpl: fakeFetch({}, 500).impl });
    const health = await sourceHealth(db);
    const row = health.find((entry) => entry.slug === 'source-a');
    expect(row?.failureCount).toBe(1);
    expect(row?.lastError ?? '').toContain('500');
    expect(row?.consecutiveFailures).toBe(1);
  });
});
