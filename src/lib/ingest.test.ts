import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { all, ensureSchema, exec, one } from './db';
import type { D1Database } from './d1';
import { cleanSummary, decodeEntities, matchProduct, parseRss, runIngestion, stripHtml } from './ingest';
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
