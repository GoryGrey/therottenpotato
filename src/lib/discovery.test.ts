import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { all, ensureSchema, exec } from './db';
import type { D1Database } from './d1';
import {
  BEATS,
  MIN_RELEVANCE,
  buildGithubSearchUrl,
  checkCredibility,
  checkFreshness,
  clarityScore,
  dedupeReason,
  detectBeats,
  ensureDiscoveryRegistry,
  ensureDiscoverySchema,
  listDiscoverySources,
  listRankedDiscovery,
  normaliseGithubRepo,
  parseBeats,
  runDiscovery,
  scoreRelevance,
  technicalScore,
} from './discovery';

const NOW = new Date('2026-12-15T12:00:00.000Z');

describe('credibility', () => {
  test('accepts a permitted source above the reliability floor', () => {
    const result = checkCredibility({ reliability: 80, permission_status: 'rss_ok', enabled: 1, beats: ['homelabs'] });
    expect(result.ok).toBe(true);
    expect(result.score).toBe(80);
    expect(result.reasons).toEqual([]);
  });

  test('rejects blocked, low-reliability, disabled, unknown and untagged sources', () => {
    expect(checkCredibility({ reliability: 90, permission_status: 'blocked', enabled: 1, beats: ['homelabs'] }).ok).toBe(false);
    expect(checkCredibility({ reliability: 40, permission_status: 'rss_ok', enabled: 1, beats: ['homelabs'] }).ok).toBe(false);
    expect(checkCredibility({ reliability: 80, permission_status: 'rss_ok', enabled: 0, beats: ['homelabs'] }).ok).toBe(false);
    expect(checkCredibility({ reliability: 80, permission_status: 'rss_ok', enabled: 1, beats: [] }).ok).toBe(false);
    expect(checkCredibility({ reliability: 80, permission_status: 'rss_ok', enabled: 1, beats: ['homelabs'] }, false).ok).toBe(false);
  });
});

describe('freshness', () => {
  test('rejects undated and stale items', () => {
    expect(checkFreshness(null, NOW).ok).toBe(false);
    expect(checkFreshness(undefined, NOW).reason).toBe('undated');
    expect(checkFreshness('2026-01-01T00:00:00Z', NOW, 30).ok).toBe(false);
    expect(checkFreshness('2027-01-01T00:00:00Z', NOW, 30).ok).toBe(false);
  });

  test('fresh items score higher than older ones', () => {
    const fresh = checkFreshness('2026-12-14T12:00:00Z', NOW, 30);
    const older = checkFreshness('2026-12-01T12:00:00Z', NOW, 30);
    expect(fresh.ok).toBe(true);
    expect(older.ok).toBe(true);
    expect(fresh.score).toBeGreaterThan(older.score);
    expect(fresh.ageDays).toBe(1);
  });
});

describe('deduplication', () => {
  test('catches canonical URLs with tracking parameters when the story agrees', () => {
    const sameTitle = dedupeReason(
      { url: 'https://www.example.org/post?utm_source=feed', title: 'FreeBSD 15.2-RELEASE Available', source_slug: 'b' },
      [{ url: 'https://example.org/post/', title: 'FreeBSD 15.2-RELEASE Available', source_slug: 'a' }],
    );
    expect(sameTitle).toBe('canonical-url');
    const nearTitle = dedupeReason(
      { url: 'https://www.example.org/post?utm_source=feed', title: 'FreeBSD 15.2-RELEASE is available today', source_slug: 'b' },
      [{ url: 'https://example.org/post/', title: 'FreeBSD 15.2-RELEASE available', source_slug: 'a' }],
    );
    expect(nearTitle).toBe('canonical-url');
  });

  test('keeps distinct anchor entries that share one page URL', () => {
    const reason = dedupeReason(
      { url: 'https://www.freebsd.org/news/newsflash/#2026-12-15:1', title: 'FreeBSD 15.2-RELEASE Available', source_slug: 'freebsd' },
      [{ url: 'https://freebsd.org/news/newsflash', title: 'FreeBSD 15.2-BETA3 Available', source_slug: 'freebsd' }],
    );
    expect(reason).toBeNull();
  });

  test('catches the same normalised title and cross-source fuzzy matches', () => {
    expect(
      dedupeReason(
        { url: 'https://other.example/item-2', title: 'Raspberry Pi 5 gets a new cooler', source_slug: 'b' },
        [{ url: 'https://example.org/item-1', title: 'Raspberry Pi 5 gets a new cooler', source_slug: 'a' }],
      ),
    ).toBe('title-hash');
    expect(
      dedupeReason(
        { url: 'https://other.example/item-2', title: 'Raspberry Pi 5 gets a new active cooler today', source_slug: 'b' },
        [{ url: 'https://example.org/item-1', title: 'Raspberry Pi 5 gets a new active cooler', source_slug: 'a' }],
      ),
    ).toBe('fuzzy-title');
  });

  test('does not fuzzy-match two items from the same source', () => {
    expect(
      dedupeReason(
        { url: 'https://example.org/item-2', title: 'Raspberry Pi 5 gets a new active cooler today', source_slug: 'a' },
        [{ url: 'https://example.org/item-1', title: 'Raspberry Pi 5 gets a new active cooler', source_slug: 'a' }],
      ),
    ).toBeNull();
  });
});

describe('relevance', () => {
  const baseItem = {
    title: 'Proxmox 8.2 adds kernel 6.8 support for homelab clusters',
    summary: 'The release notes cover PCIe passthrough, ZFS and a new backup protocol for self-hosted servers.',
    url: 'https://example.org/proxmox-8-2',
    publishedAt: '2026-12-14T12:00:00Z',
    meta: {},
  };

  test('technical and beat text scores higher than vague promotional text', () => {
    const technical = scoreRelevance(baseItem, NOW, { source: { reliability: 84, beats: ['homelabs'] } });
    const vague = scoreRelevance(
      {
        title: 'Best deals on gadgets this week',
        summary: 'Buy now and save with these amazing offers.',
        url: 'https://example.org/deals',
        publishedAt: '2026-12-14T12:00:00Z',
        meta: {},
      },
      NOW,
      { source: { reliability: 62, beats: ['homelabs'] } },
    );
    expect(technical.score).toBeGreaterThan(vague.score);
    expect(technical.components.penalty).toBe(0);
    expect(vague.components.penalty).toBeGreaterThan(0);
    expect(technical.matchedBeats).toContain('homelabs');
  });

  test('stars are recorded as context and never change the score', () => {
    const low = scoreRelevance(
      { ...baseItem, meta: { github: { stars: 1 }, license: 'MIT' } },
      NOW,
      { source: { reliability: 70, beats: ['github-repositories'] } },
    );
    const high = scoreRelevance(
      { ...baseItem, meta: { github: { stars: 250000 }, license: 'MIT' } },
      NOW,
      { source: { reliability: 70, beats: ['github-repositories'] } },
    );
    expect(high.score).toBe(low.score);
    expect(high.components).toEqual(low.components);
    expect(low.notes.some((note) => note.includes('not scored'))).toBe(true);
  });

  test('score matches the published weighted components', () => {
    const result = scoreRelevance(baseItem, NOW, { source: { reliability: 84, beats: ['homelabs'] } });
    const c = result.components;
    const expected = Math.round(
      0.3 * c.credibility + 0.2 * c.freshness + 0.2 * c.beatMatch + 0.2 * c.technical + 0.1 * c.clarity - c.penalty,
    );
    expect(result.score).toBe(Math.max(0, Math.min(100, expected)));
    expect(c.credibility).toBe(84);
    expect(technicalScore('kernel 6.8 PCIe 4.0 throughput 12 GB/s in Rust')).toBeGreaterThan(
      technicalScore('a lovely thing we like a lot'),
    );
    expect(clarityScore(baseItem)).toBeGreaterThanOrEqual(70);
  });

  test('a stale item cannot score well', () => {
    const fresh = scoreRelevance(baseItem, NOW, { source: { reliability: 84, beats: ['homelabs'] } });
    const stale = scoreRelevance(
      { ...baseItem, publishedAt: '2026-06-01T00:00:00Z' },
      NOW,
      { source: { reliability: 84, beats: ['homelabs'] } },
    );
    expect(stale.components.freshness).toBe(0);
    expect(stale.score).toBeLessThan(fresh.score);
  });

  test('beats cover all fourteen requested areas', () => {
    expect(BEATS.map((beat) => beat.slug)).toEqual([
      'github-repositories',
      'independent-dev-blogs',
      'linux-development',
      'alternative-os',
      'retro-computing',
      'experimental-ai',
      'homelabs',
      'hardware-modifications',
      'computer-architecture',
      'affordable-technology',
      'unusual-engineering',
      'open-source-research',
      'repairability',
      'privacy-technology',
    ]);
    expect(detectBeats('A 6502 emulator on a Commodore 64')).toContain('retro-computing');
    expect(detectBeats('End-to-end encryption for your VPN')).toContain('privacy-technology');
    expect(detectBeats('A new Linux kernel driver for USB4')).toContain('linux-development');
  });
});

describe('GitHub normalisation', () => {
  test('builds an item from repository metadata and keeps the licence state honest', () => {
    const item = normaliseGithubRepo({
      full_name: 'acme/sprocket',
      html_url: 'https://github.com/acme/sprocket',
      description: 'A local-first scheduler written in Rust',
      pushed_at: '2026-12-14T08:30:00Z',
      created_at: '2026-11-20T08:30:00Z',
      language: 'Rust',
      license: { spdx_id: 'MIT' },
      stargazers_count: 42,
      forks_count: 3,
      topics: ['scheduler', 'rust'],
    });
    expect(item).not.toBeNull();
    expect(item!.title).toBe('acme/sprocket: A local-first scheduler written in Rust');
    expect(item!.url).toBe('https://github.com/acme/sprocket');
    expect(item!.publishedAt).toBe('2026-12-14T08:30:00.000Z');
    expect(item!.meta.license).toBe('MIT');
    expect(item!.summary).toContain('Licence: MIT');
    expect(item!.summary).toContain('Language: Rust');

    const noLicence = normaliseGithubRepo({
      full_name: 'acme/nolicence',
      html_url: 'https://github.com/acme/nolicence',
      description: null,
      pushed_at: '2026-12-14T08:30:00Z',
      license: { spdx_id: 'NOASSERTION' },
    });
    expect(noLicence).not.toBeNull();
    expect(noLicence!.meta.license).toBeNull();
    expect(noLicence!.summary).toContain('No recognised licence');
    expect(noLicence!.summary).toContain('No description');
  });

  test('rejects archived repositories, forks and malformed rows', () => {
    expect(normaliseGithubRepo({ full_name: 'a/b', html_url: 'https://github.com/a/b', archived: true })).toBeNull();
    expect(normaliseGithubRepo({ full_name: 'a/b', html_url: 'https://github.com/a/b', fork: true })).toBeNull();
    expect(normaliseGithubRepo({ full_name: 'not a repo', html_url: 'https://github.com/x' })).toBeNull();
    expect(normaliseGithubRepo({ full_name: 'a/b', html_url: 'http://example.com/a/b' })).toBeNull();
  });

  test('substitutes the date placeholder and clamps per_page', () => {
    const template =
      'https://api.github.com/search/repositories?q=' +
      encodeURIComponent('topic:homelab pushed:>{since} fork:false') +
      '&sort=updated&order=desc';
    const url = new URL(buildGithubSearchUrl(template, NOW, 999));
    expect(url.searchParams.get('q')).toBe('topic:homelab pushed:>2026-11-15 fork:false');
    expect(url.searchParams.get('per_page')).toBe('50');
    expect(new URL(buildGithubSearchUrl(template, NOW, 5)).searchParams.get('per_page')).toBe('5');
  });
});

describe('registry and run', () => {
  let db: D1Database;
  let path = '';
  let counter = 0;

  beforeEach(async () => {
    mkdirSync('.data', { recursive: true });
    counter += 1;
    path = `.data/tmp-discovery-${Date.now()}-${counter}.db`;
    db = createLocalD1(path);
    await ensureSchema(db);
    await ensureDiscoverySchema(db);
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

  test('seeds the discovery registry idempotently with beat tags', async () => {
    const first = await ensureDiscoveryRegistry(db);
    expect(first.inserted).toBeGreaterThan(40);
    const second = await ensureDiscoveryRegistry(db);
    expect(second.inserted).toBe(0);
    expect(second.updated).toBe(first.total);
    const sources = await listDiscoverySources(db);
    expect(sources.length).toBe(first.total);
    const beats = new Set(sources.flatMap((source) => source.beats));
    for (const beat of BEATS) expect(beats.has(beat.slug)).toBe(true);
    expect(sources.some((source) => source.kind === 'github_search')).toBe(true);
    expect(parseBeats('a, b,,c')).toEqual(['a', 'b', 'c']);
  });

  test('runs a filtered cycle with fake feeds, rejects weak items and stores ranked rows once', async () => {
    const now = new Date();
    const iso = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toUTCString();
    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Test</title>
      <item><title>Proxmox 8.2 brings kernel 6.8 to homelab servers</title><link>https://example.org/proxmox</link>
        <description>The release adds PCIe passthrough and ZFS fixes for self-hosted servers, benchmarked at 12 GB/s.</description>
        <pubDate>${iso(1)}</pubDate></item>
      <item><title>Old gadget from last year</title><link>https://example.org/old</link>
        <description>An old Linux kernel story.</description><pubDate>${iso(400)}</pubDate></item>
      <item><title>An undated homelab story</title><link>https://example.org/undated</link>
        <description>Some text with no date at all about a server.</description></item>
      <item><title>Best deals on gadgets this week</title><link>https://example.org/deals</link>
        <description>Buy now and save with these amazing coupon offers.</description><pubDate>${iso(0)}</pubDate></item>
    </channel></rss>`;
    const github = {
      items: [
        {
          full_name: 'acme/retro-6502',
          html_url: 'https://github.com/acme/retro-6502',
          description: 'A 6502 emulator and debugger written in Rust for retrocomputing research',
          pushed_at: new Date(now.getTime() - 86_400_000).toISOString(),
          language: 'Rust',
          license: { spdx_id: 'MIT' },
          stargazers_count: 3,
          topics: ['retrocomputing', 'emulator'],
        },
        {
          full_name: 'acme/archived',
          html_url: 'https://github.com/acme/archived',
          description: 'Archived repository that should be dropped',
          pushed_at: new Date(now.getTime() - 86_400_000).toISOString(),
          archived: true,
        },
      ],
    };
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(JSON.stringify(github), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('example.org/test-feed')) return new Response(rss, { status: 200 });
      if (url.includes('example.org/low-trust')) return new Response(rss, { status: 200 });
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const createdAt = new Date().toISOString();
    await exec(
      db,
      `INSERT INTO news_sources (slug, name, feed_url, kind, permission_status, reliability, enabled, note, beats, created_at)
       VALUES ('test-feed', 'Test Feed', 'https://example.org/test-feed', 'rss', 'rss_ok', 85, 1, 'test', 'homelabs,independent-dev-blogs', ?),
              ('low-trust', 'Low Trust', 'https://example.org/low-trust', 'rss', 'rss_ok', 30, 1, 'test', 'homelabs', ?),
              ('test-gh', 'Test GitHub', ?, 'github_search', 'api_terms', 70, 1, 'test', 'retro-computing', ?)`,
      [
        createdAt,
        createdAt,
        `https://api.github.com/search/repositories?q=${encodeURIComponent('topic:retrocomputing pushed:>{since} fork:false archived:false')}&sort=updated&order=desc&per_page=15`,
        createdAt,
      ],
    );

    const dry = await runDiscovery(db, { dryRun: true, sourceSlugs: ['test-feed', 'low-trust'], fetchImpl, now, maxAgeDays: 30 });
    expect(dry.itemsNew).toBe(1);
    expect(dry.itemsStored).toBe(0);
    expect(dry.rejectedCredibility).toBe(0);
    const lowTrust = dry.sources.find((row) => row.slug === 'low-trust');
    expect(lowTrust?.status).toBe('skipped');
    expect(lowTrust?.error).toContain('credibility');
    expect(dry.rejectedFreshness).toBe(2);
    expect(dry.sources.find((row) => row.slug === 'test-feed')?.itemsFound).toBe(4);
    expect(dry.top[0]?.score).toBeGreaterThanOrEqual(MIN_RELEVANCE);

    const live = await runDiscovery(db, {
      dryRun: false,
      sourceSlugs: ['test-feed', 'test-gh'],
      includeGithub: true,
      githubDelayMs: 0,
      fetchImpl,
      now,
    });
    expect(live.status).toBe('complete');
    expect(live.itemsStored).toBe(2);
    const rows = await all<{ id: string; beat: string; relevance: number; source_slug: string; raw_meta: string }>(
      db,
      'SELECT id, beat, relevance, source_slug, raw_meta FROM news_items ORDER BY relevance DESC',
    );
    expect(rows.length).toBe(2);
    expect(rows.map((row) => row.source_slug).sort()).toEqual(['test-feed', 'test-gh']);
    expect(rows.every((row) => row.relevance >= MIN_RELEVANCE)).toBe(true);
    const meta = JSON.parse(rows[0]!.raw_meta) as { discovery?: { components?: Record<string, number> } };
    expect(meta.discovery?.components?.credibility).toBeDefined();

    const second = await runDiscovery(db, { dryRun: false, sourceSlugs: ['test-feed', 'test-gh'], githubDelayMs: 0, fetchImpl, now });
    expect(second.itemsStored).toBe(0);
    expect(second.itemsNew).toBe(0);
    expect(second.itemsDuplicate).toBeGreaterThanOrEqual(2);

    const ranked = await listRankedDiscovery(db, 10);
    expect(ranked.length).toBe(2);
    expect(ranked[0]!.relevance).toBeGreaterThanOrEqual(ranked[1]!.relevance ?? 0);
    expect(ranked.some((row) => row.beat === 'retro-computing')).toBe(true);
    expect(ranked.some((row) => row.beat === 'homelabs')).toBe(true);

    const failedRun = await runDiscovery(db, { dryRun: true, sourceSlugs: ['test-gh'], fetchImpl: (async () => new Response('{"message":"API rate limit exceeded"}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } })) as unknown as typeof fetch, now, githubDelayMs: 0 });
    expect(failedRun.status).toBe('failed');
    expect(failedRun.sources[0]?.httpStatus).toBe(403);
    expect(failedRun.sources[0]?.error).toContain('rate limit');
  });
});
