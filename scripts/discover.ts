/**
 * Specialized discovery CLI for The Rotten Potato.
 *
 *   bun run scripts/discover.ts --seed
 *   bun run scripts/discover.ts --check                     # feeds only
 *   bun run scripts/discover.ts --check --github            # also test GitHub queries
 *   bun run scripts/discover.ts --run                       # dry run
 *   bun run scripts/discover.ts --run --live                # store new items
 *   bun run scripts/discover.ts --run --live --beats homelabs,retro-computing
 *   bun run scripts/discover.ts --run --live --source gh-homelab
 *   bun run scripts/discover.ts --rank --limit 25
 *   bun run scripts/discover.ts --status
 *
 * Dry run is the default. Nothing is written to news_items unless --live is
 * passed. Discovery never publishes an article; an editor still approves every
 * draft.
 */
import { mkdir } from 'node:fs/promises';
import { createLocalD1 } from './d1-shim';
import {
  BEATS,
  DISCOVERY_SOURCE_SEEDS,
  DiscoveryError,
  MIN_RELEVANCE,
  beatName,
  checkFreshness,
  discoveryStatus,
  ensureDiscoveryRegistry,
  fetchGithubSearch,
  listDiscoverySources,
  listRankedDiscovery,
  runDiscovery,
  type DiscoveryRunResult,
  type DiscoverySourceRow,
} from '../src/lib/discovery';
import { fetchFeed } from '../src/lib/newsroom';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string): string | undefined => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const list = (flag: string): string[] =>
  (value(flag) ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
const numberValue = (flag: string): number | undefined => {
  const raw = value(flag);
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);

function line(label: string, width: number): string {
  return label.slice(0, width - 1).padEnd(width);
}

function printRun(result: DiscoveryRunResult): void {
  console.log(`\n${line('SOURCE', 26)} ${line('KIND', 10)} ${line('STATE', 8)} ${line('HTTP', 5)} ${line('FOUND', 5)} ${line('NEW', 4)} ${line('DUP', 4)} ${line('STORED', 6)} ${line('FRESH-', 6)} ${line('REL-', 5)} NOTE`);
  console.log(
    `${'-'.repeat(26)} ${'-'.repeat(10)} ${'-'.repeat(8)} ${'-'.repeat(5)} ${'-'.repeat(5)} ${'-'.repeat(4)} ${'-'.repeat(4)} ${'-'.repeat(6)} ${'-'.repeat(6)} ${'-'.repeat(5)} ${'-'.repeat(30)}`,
  );
  for (const source of result.sources) {
    console.log(
      `${line(source.slug, 26)} ${line(source.kind, 10)} ${line(source.status, 8)} ${line(source.httpStatus === null ? '—' : String(source.httpStatus), 5)} ${line(String(source.itemsFound), 5)} ${line(String(source.itemsNew), 4)} ${line(String(source.itemsDuplicate), 4)} ${line(String(source.itemsStored), 6)} ${line(String(source.rejectedFreshness), 6)} ${line(String(source.rejectedRelevance), 5)} ${source.error ?? ''}`,
    );
  }
  console.log(
    `\nRun ${result.status}: ${result.sourcesRun} source(s), found=${result.itemsFound} new=${result.itemsNew} duplicates=${result.itemsDuplicate} stored=${result.itemsStored}`,
  );
  console.log(
    `Rejected before storage: freshness=${result.rejectedFreshness} relevance<${MIN_RELEVANCE}=${result.rejectedRelevance} credibility=${result.rejectedCredibility}`,
  );
  const beats = Object.entries(result.byBeat).sort((a, b) => b[1] - a[1]);
  if (beats.length > 0) console.log(`By beat: ${beats.map(([beat, count]) => `${beat}=${count}`).join(' · ')}`);
  if (result.top.length > 0) {
    console.log('\nTop ranked items (score = 0.30 credibility + 0.20 freshness + 0.20 beat + 0.20 technical + 0.10 clarity − penalty):');
    for (const item of result.top.slice(0, 12)) {
      const c = item.components;
      console.log(`  ${String(item.score).padStart(3)}  [${item.beat}] ${item.title.slice(0, 90)}`);
      console.log(`       ${item.url.slice(0, 110)}`);
      console.log(
        `       cred=${c.credibility} fresh=${c.freshness} beat=${c.beatMatch} tech=${c.technical} clarity=${c.clarity} penalty=${c.penalty}${item.notes.length ? ` · ${item.notes.join('; ')}` : ''}`,
      );
    }
  }
  if (result.dryRun) console.log('\nDry run: nothing stored. Re-run with --live to store these items.');
}

if (has('--seed')) {
  const result = await ensureDiscoveryRegistry(db);
  console.log(
    `Discovery registry in ${databasePath}: inserted=${result.inserted} updated=${result.updated} total=${result.total} (${DISCOVERY_SOURCE_SEEDS.length} sources in code).`,
  );
  process.exit(0);
}

if (has('--check')) {
  await ensureDiscoveryRegistry(db);
  let sources = (await listDiscoverySources(db)).filter((source) => source.enabled === 1);
  const beats = list('--beats');
  const slugs = list('--source');
  if (beats.length > 0) sources = sources.filter((source) => source.beats.some((beat) => beats.includes(beat)));
  if (slugs.length > 0) sources = sources.filter((source) => slugs.includes(source.slug));
  const testGithub = has('--github');
  console.log(`Checking ${sources.length} enabled discovery source(s) on ${databasePath}. One request per source.`);
  let failures = 0;
  let checked = 0;
  for (const source of sources) {
    if (source.kind === 'github_search') {
      if (!testGithub) {
        console.log(`${line(source.slug, 26)} github_search  skipped   (pass --github to spend API quota)`);
        continue;
      }
      if (checked > 0) await new Promise((resolve) => setTimeout(resolve, 6300));
      checked += 1;
      try {
        const result = await fetchGithubSearch(source, { now: new Date(), perPage: 5 });
        console.log(`${line(source.slug, 26)} github_search  OK        ${result.httpStatus} items=${result.items.length} beats=${source.beats.join(',')}`);
        if (result.items[0]) console.log(`  newest: ${result.items[0].title.slice(0, 110)} (${result.items[0].publishedAt ?? 'undated'})`);
      } catch (error) {
        failures += 1;
        console.log(`${line(source.slug, 26)} github_search  FAILED    ${error instanceof DiscoveryError ? error.status ?? '—' : '—'} ${String((error as Error)?.message ?? error)}`);
      }
      continue;
    }
    try {
      const result = await fetchFeed(source, fetch);
      const newest = result.items
        .map((item) => ({ item, fresh: checkFreshness(item.publishedAt, new Date(), 30) }))
        .filter((entry) => entry.fresh.ok)
        .sort((a, b) => String(b.item.publishedAt).localeCompare(String(a.item.publishedAt)))[0];
      console.log(
        `${line(source.slug, 26)} ${line(source.kind, 14)} OK        ${result.httpStatus} items=${String(result.items.length).padEnd(4)} fresh30=${newest ? 'yes' : 'no '} beats=${source.beats.join(',')}`,
      );
      if (newest) console.log(`  newest fresh: ${newest.item.title.slice(0, 105)} (${newest.item.publishedAt?.slice(0, 10)})`);
    } catch (error) {
      failures += 1;
      console.log(`${line(source.slug, 26)} ${line(source.kind, 14)} FAILED    — ${String((error as Error)?.message ?? error)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  console.log(`\n${sources.length} source(s) listed, ${failures} failed. Check does not write to the database.`);
  process.exit(failures > 0 ? 1 : 0);
}

if (has('--run')) {
  const dryRun = !has('--live');
  const beats = list('--beats');
  for (const beat of beats) {
    if (!BEATS.some((entry) => entry.slug === beat)) {
      console.error(`Unknown beat "${beat}". Beats: ${BEATS.map((entry) => entry.slug).join(', ')}`);
      process.exit(2);
    }
  }
  console.log(
    `Specialized discovery on ${databasePath} (${dryRun ? 'dry run: nothing stored' : 'live: new items are stored'})${
      beats.length ? `, beats=${beats.join(',')}` : ''
    }.`,
  );
  const result = await runDiscovery(db, {
    dryRun,
    beats: beats.length > 0 ? beats : undefined,
    sourceSlugs: list('--source'),
    perSource: numberValue('--per-source') || undefined,
    maxAgeDays: numberValue('--max-age') ?? 30,
    minRelevance: numberValue('--min-relevance') ?? MIN_RELEVANCE,
    includeGithub: !has('--no-github'),
    maxGithubSources: numberValue('--max-github'),
    maxSources: numberValue('--limit'),
    githubDelayMs: numberValue('--github-delay') ?? 6300,
  });
  if (has('--json')) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.status === 'failed' ? 1 : 0);
  }
  printRun(result);
  process.exit(result.status === 'failed' ? 1 : 0);
}

if (has('--rank')) {
  const limit = numberValue('--limit') ?? 20;
  const beat = value('--beat');
  const rows = await listRankedDiscovery(db, limit, beat);
  if (has('--json')) {
    console.log(JSON.stringify(rows, null, 2));
    process.exit(0);
  }
  if (rows.length === 0) {
    console.log('No ranked discovery items stored yet. Run `bun run scripts/discover.ts --run --live`.');
    process.exit(0);
  }
  console.log(`Top ${rows.length} stored discovery item(s) by relevance${beat ? ` in beat ${beat}` : ''}:\n`);
  for (const row of rows) {
    const c = row.components;
    console.log(`${String(row.relevance ?? '—').padStart(3)}  [${row.beat ?? 'unclassified'}] ${row.title.slice(0, 100)}`);
    console.log(`     ${row.url}`);
    console.log(
      `     source=${row.source_slug} published=${row.published_at?.slice(0, 10) ?? '—'} status=${row.status}${
        c ? ` · cred=${c.credibility} fresh=${c.freshness} beat=${c.beatMatch} tech=${c.technical} clarity=${c.clarity} penalty=${c.penalty}` : ''
      }`,
    );
    if (row.notes.length > 0) console.log(`     notes: ${row.notes.join('; ')}`);
  }
  process.exit(0);
}

if (has('--status')) {
  const status = await discoveryStatus(db);
  if (has('--json')) {
    console.log(JSON.stringify(status, null, 2));
    process.exit(0);
  }
  console.log(`Discovery status for ${databasePath}\n`);
  console.log(
    `Sources: ${status.sources.total} registered (${status.sources.feeds} feeds, ${status.sources.github} GitHub queries), ${status.sources.enabled} enabled.`,
  );
  console.log(`Stored discovery items: ${status.items.total}`);
  if (status.items.byBeat.length > 0) {
    console.log('\nPER BEAT:');
    for (const row of status.items.byBeat) {
      console.log(`  ${line(row.beat, 26)} items=${String(row.items).padEnd(3)} top=${row.top ?? '—'} avg=${row.average ?? '—'}  (${beatName(row.beat)})`);
    }
  }
  if (status.latestDiscoveryRun) {
    const run = status.latestDiscoveryRun;
    console.log(
      `\nLatest discovery run: ${run.started_at} · ${run.status} · sources=${run.sources_run} found=${run.items_found} new=${run.items_new} duplicates=${run.items_duplicate} stored=${run.items_queued}`,
    );
  } else {
    console.log('\nNo discovery run recorded yet.');
  }
  process.exit(0);
}

console.log(`The Rotten Potato specialized discovery

  --seed                    register discovery sources in news_sources
  --check                   fetch each enabled discovery feed once (no writes)
      --github              also test GitHub search queries (uses API quota)
      --beats a,b           only these beats
      --source slug         only this source
  --run [--live]            discover, filter, rank and store items (dry run default)
      --beats a,b           only these beats
      --source slug         only this source
      --per-source N        at most N stored per source (default: all passing items)
      --max-age N           freshness window in days (default 30)
      --min-relevance N     relevance floor (default ${MIN_RELEVANCE})
      --no-github           skip GitHub API queries
      --max-github N        at most N GitHub query sources this run
      --limit N             at most N sources this run
      --json                machine-readable output
  --rank [--limit N]        top stored items with score components
      --beat slug           filter ranked items by beat
  --status                  per-beat counts and latest discovery run

Beats: ${BEATS.map((beat) => beat.slug).join(', ')}
Database: ${databasePath} (DB_PATH overrides). Discovery never publishes.`);
