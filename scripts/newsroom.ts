import { mkdir } from 'node:fs/promises';
import { ensureSchema } from '../src/lib/db';
import {
  buildDrafts,
  checkFeeds,
  ensureFeedRegistry,
  ensureNewsroomSchema,
  listFeedSources,
  newsroomStatus,
  runNewsroom,
} from '../src/lib/newsroom';
import { createLocalD1 } from './d1-shim';

/**
 * The Rotten Potato newsroom worker.
 *
 * Discovers current technology stories from verified feeds, deduplicates them
 * and prepares editor-ready drafts. It never publishes: a draft waits in the
 * normal editorial queue until a human approves it.
 *
 * Usage:
 *   bun run scripts/newsroom.ts --list-sources
 *   bun run scripts/newsroom.ts --check
 *   bun run scripts/newsroom.ts --run                 # dry run
 *   bun run scripts/newsroom.ts --run --live
 *   bun run scripts/newsroom.ts --run --live --limit 5 --per-source 10
 *   bun run scripts/newsroom.ts --drafts --limit 10    # dry run
 *   bun run scripts/newsroom.ts --drafts --limit 10 --live
 *   bun run scripts/newsroom.ts --status
 *   bun run scripts/newsroom.ts --status --json
 *
 * Dry run is the default. Nothing is written to news_items or articles unless
 * --live is passed.
 */

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const numberValue = (flag: string): number | undefined => {
  const raw = value(flag);
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined;
};

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureNewsroomSchema(db);
await ensureFeedRegistry(db);

const dryRun = !has('--live');
const json = has('--json');

function line(label: string, width: number): string {
  return label.padEnd(width);
}

if (has('--list-sources')) {
  const sources = await listFeedSources(db);
  if (json) {
    console.log(JSON.stringify(sources, null, 2));
    process.exit(0);
  }
  console.log(`Newsroom feeds in ${databasePath}\n`);
  console.log(
    `${line('SLUG', 26)} ${line('NAME', 28)} ${line('KIND', 6)} ${line('ON', 3)} ${line('PERMISSION', 12)} LAST`,
  );
  console.log(`${'-'.repeat(26)} ${'-'.repeat(28)} ${'-'.repeat(6)} ${'-'.repeat(3)} ${'-'.repeat(12)} ${'-'.repeat(10)}`);
  for (const source of sources) {
    console.log(
      `${line(source.slug, 26)} ${line(source.name.slice(0, 27), 28)} ${line(source.kind, 6)} ${
        source.enabled === 1 ? 'yes' : 'no '
      } ${line(source.permission_status, 12)} ${source.last_status ?? 'never'}${
        source.last_http ? ` (HTTP ${source.last_http})` : ''
      }`,
    );
    if (source.note) console.log(`  note: ${source.note}`);
  }
  console.log('\nDisabled feeds are listed so an operator can see why they are not used.');
  process.exit(0);
}

if (has('--check')) {
  console.log(`Checking ${databasePath} feeds. One request per feed.`);
  const results = await checkFeeds(db);
  if (json) {
    console.log(JSON.stringify(results, null, 2));
    process.exit(0);
  }
  console.log(`\n${line('FEED', 26)} ${line('STATE', 8)} ${line('HTTP', 5)} ${line('ITEMS', 6)} NOTE`);
  console.log(`${'-'.repeat(26)} ${'-'.repeat(8)} ${'-'.repeat(5)} ${'-'.repeat(6)} ${'-'.repeat(30)}`);
  for (const result of results) {
    console.log(
      `${line(result.slug, 26)} ${line(result.error ? 'FAILED' : 'OK', 8)} ${line(
        result.httpStatus === null ? '—' : String(result.httpStatus),
        5,
      )} ${line(String(result.items), 6)} ${result.error ?? (result.enabled ? '' : 'disabled')}`,
    );
  }
  const failed = results.filter((result) => result.error && result.enabled);
  console.log(
    `\n${results.length} feeds checked, ${results.filter((result) => !result.error).length} answered, ${
      failed.length
    } enabled feed(s) failed.`,
  );
  process.exit(failed.length === results.filter((result) => result.enabled).length ? 1 : 0);
}

if (has('--run')) {
  const limit = numberValue('--limit');
  const perSource = numberValue('--per-source');
  console.log(
    `Newsroom run on ${databasePath} (${dryRun ? 'dry run: nothing stored' : 'live: new items are stored'})${
      limit ? `, max ${limit} sources` : ''
    }.`,
  );
  const result = await runNewsroom(db, { dryRun, limit, perSource });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.status === 'failed' ? 1 : 0);
  }
  console.log(`\n${line('FEED', 26)} ${line('STATE', 8)} ${line('HTTP', 5)} ${line('FOUND', 6)} ${line('NEW', 4)} ${line('DUP', 4)} NOTE`);
  console.log(`${'-'.repeat(26)} ${'-'.repeat(8)} ${'-'.repeat(5)} ${'-'.repeat(6)} ${'-'.repeat(4)} ${'-'.repeat(4)} ${'-'.repeat(30)}`);
  for (const source of result.sources) {
    console.log(
      `${line(source.slug, 26)} ${line(source.status, 8)} ${line(
        source.httpStatus === null ? '—' : String(source.httpStatus),
        5,
      )} ${line(String(source.itemsFound), 6)} ${line(String(source.itemsNew), 4)} ${line(
        String(source.itemsDuplicate),
        4,
      )} ${source.error ?? ''}`,
    );
  }
  console.log(
    `\nRun ${result.status}: ${result.sourcesRun} source(s), found=${result.itemsFound} new=${result.itemsNew} ` +
      `duplicates=${result.itemsDuplicate} stored=${result.itemsQueued}`,
  );
  if (dryRun) console.log('Dry run: re-run with --live to store these items.');
  process.exit(result.status === 'failed' ? 1 : 0);
}

if (has('--drafts')) {
  const limit = numberValue('--limit') ?? 10;
  console.log(
    `Building up to ${limit} draft(s) from stored news items on ${databasePath} (${
      dryRun ? 'dry run: no article rows' : 'live: draft articles are created'
    }).`,
  );
  const drafts = await buildDrafts(db, { limit, dryRun });
  if (json) {
    console.log(JSON.stringify(drafts, null, 2));
    process.exit(0);
  }
  if (drafts.length === 0) {
    console.log('No unused news items. Run --run --live first, or all items are already drafted.');
    process.exit(0);
  }
  for (const draft of drafts) {
    console.log(`\n[${draft.division}] ${draft.title}`);
    console.log(`  slug=${draft.slug}${draft.productSlug ? ` product=${draft.productSlug}` : ''}`);
    for (const source of draft.sources) console.log(`  source: ${source}`);
  }
  console.log(`\n${drafts.length} draft(s) ${dryRun ? 'planned (dry run)' : 'created with status=draft'}. Nothing was published.`);
  process.exit(0);
}

if (has('--status')) {
  const status = await newsroomStatus(db);
  if (json) {
    console.log(JSON.stringify(status, null, 2));
    process.exit(0);
  }
  console.log(`Newsroom status for ${databasePath}\n`);
  console.log(`Items: ${status.items.total} total · ${status.items.new} new · ${status.items.used} drafted · ${status.items.duplicate} duplicate · ${status.items.rejected} rejected`);
  console.log(`Draft articles awaiting an editor: ${status.drafts}`);
  const divisions = Object.entries(status.byDivision);
  if (divisions.length > 0) {
    console.log(`\nBy division: ${divisions.map(([division, count]) => `${division}=${count}`).join(' · ')}`);
  }
  if (status.bySource.length > 0) {
    console.log('\nBy source:');
    for (const row of status.bySource) console.log(`  ${line(row.source, 26)} ${row.items} item(s), ${row.newItems} undrafted`);
  }
  if (status.latestRun) {
    console.log(
      `\nLatest run: ${status.latestRun.started_at} · ${status.latestRun.status} · sources=${status.latestRun.sources_run} ` +
        `found=${status.latestRun.items_found} new=${status.latestRun.items_new} duplicates=${status.latestRun.items_duplicate}`,
    );
  } else {
    console.log('\nNo run recorded yet.');
  }
  const failed = status.sources.filter((source) => source.last_status === 'failed');
  if (failed.length > 0) {
    console.log(`\nFeed health: ${failed.length} feed(s) failed on their last fetch: ${failed.map((row) => row.slug).join(', ')}`);
  }
  process.exit(0);
}

console.log(`The Rotten Potato newsroom

  --list-sources            registered feeds and operator notes
  --check                   fetch each feed once and print HTTP status
  --run [--live]            discover and store new items (dry run by default)
      --limit N             at most N sources
      --per-source N        at most N items per source (default 25)
  --drafts [--live]         build draft articles from unused items
      --limit N             at most N drafts (default 10)
  --status                  counts, feed health, latest run
  --json                    machine-readable output

Database: ${databasePath} (DB_PATH overrides). Nothing is published by this tool.`);
process.exit(0);
