import { mkdir } from 'node:fs/promises';
import { all, ensureSchema } from '../src/lib/db';
import { runAllEnabled, runIngestion, type RunResult } from '../src/lib/ingest';
import { dueSources, runDue, sourceHealth } from '../src/lib/scheduler';
import type { SourceRow } from '../src/lib/repo';
import { createLocalD1 } from './d1-shim';

/**
 * Local research worker.
 *
 * Runs on the owner's machine against a local SQLite database. It never touches
 * production unless DB_PATH explicitly points at a production copy.
 *
 * Usage:
 *   bun run scripts/worker.ts --list
 *   bun run scripts/worker.ts --health
 *   bun run scripts/worker.ts --due
 *   bun run scripts/worker.ts --sweep --live
 *   bun run scripts/worker.ts --sweep --max 3 --budget 30000
 *   bun run scripts/worker.ts --all --live
 *   bun run scripts/worker.ts --source github-ollama-releases --dry-run
 *
 * Dry run is the default. Nothing is queued for editors unless --live is passed.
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

const dryRun = !has('--live');

function report(result: RunResult, showLog = true) {
  console.log(`\n[${result.status.toUpperCase()}] ${result.sourceSlug}  job=${result.jobId}`);
  console.log(
    `  found=${result.itemsFound} created=${result.itemsCreated} duplicates=${result.itemsUpdated}` +
      ` linked=${result.itemsLinked} versions=${result.versionsCreated}${result.notModified ? ' notModified=yes' : ''}` +
      `${result.error ? ` error=${result.error}` : ''}`,
  );
  if (showLog) for (const line of result.log.split('\n')) console.log(`  ${line}`);
}

if (has('--health')) {
  const health = await sourceHealth(db);
  console.log(`Source health in ${databasePath}\n`);
  console.log(
    ['SOURCE'.padEnd(32), 'KIND'.padEnd(18), 'ON', 'OK/FAIL'.padEnd(9), 'RATE'.padEnd(6), 'LAST'.padEnd(10), 'NEXT RUN'].join(' '),
  );
  for (const row of health) {
    if (!row.enabled && !has('--all-sources')) continue;
    console.log(
      [
        row.slug.padEnd(32),
        row.kind.padEnd(18),
        row.enabled ? 'y ' : 'n ',
        `${row.successCount}/${row.failureCount}`.padEnd(9),
        `${row.successRate === null ? '—' : `${row.successRate}%`}`.padEnd(6),
        `${row.lastStatus ?? 'never'}`.padEnd(10),
        row.nextRunAt ?? (row.due ? 'due now' : '—'),
      ].join(' '),
    );
    if (row.lastError) console.log(`  last error: ${row.lastError}`);
  }
  console.log('\nUse --all-sources to include disabled sources.');
  process.exit(0);
}

if (has('--due')) {
  const due = await dueSources(db);
  console.log(`Due sources in ${databasePath}: ${due.length}\n`);
  for (const source of due) {
    console.log(
      [
        source.slug.padEnd(34),
        source.kind.padEnd(18),
        `permission=${source.permission_status}`.padEnd(26),
        `next=${source.next_run_at ?? 'never run'}`,
      ].join(' '),
    );
  }
  if (due.length === 0) console.log('Nothing is due. Sources with next_run_at in the future are waiting for retry or the next interval.');
  process.exit(0);
}

if (has('--sweep')) {
  const budgetMs = numberValue('--budget') ?? 60_000;
  const maxSources = numberValue('--max');
  console.log(
    `Sweep of due sources in ${databasePath} (${dryRun ? 'dry run, nothing queued' : 'live, queueing items'}), budget ${budgetMs}ms`,
  );
  const sweep = await runDue(db, { dryRun, budgetMs, maxSources, triggeredBy: 'local-worker' });
  console.log(
    `\nSweep ${sweep.status}: due=${sweep.sourcesDue} run=${sweep.sourcesRun} deferred=${sweep.deferred} (${sweep.sweepId})`,
  );
  for (const result of sweep.results) report(result);
  const failed = sweep.results.filter((result) => result.status === 'failed');
  console.log(`\n${sweep.results.length} source(s) processed, ${failed.length} failed, ${sweep.deferred} deferred.`);
  process.exit(failed.length > 0 || sweep.status === 'failed' ? 1 : 0);
}

const sources = await all<SourceRow>(db, 'SELECT * FROM sources ORDER BY name');

if (has('--list') || args.length === 0) {
  console.log(`Sources in ${databasePath}\n`);
  if (sources.length === 0) {
    console.log('No sources registered. Run `bun run db:seed` first.');
    process.exit(0);
  }
  for (const source of sources) {
    console.log(
      [
        source.slug.padEnd(34),
        source.kind.padEnd(18),
        source.enabled ? 'enabled ' : 'disabled',
        `permission=${source.permission_status}`.padEnd(28),
        `last=${source.last_status ?? 'never'}`,
      ].join(' '),
    );
  }
  console.log('\nFetch permission must be permitted, api_terms or rss_ok. link_only and unknown are refused.');
  process.exit(0);
}

if (has('--all')) {
  const results = await runAllEnabled(db, { dryRun, triggeredBy: 'local-worker' });
  results.forEach((result) => report(result, false));
  const failed = results.filter((result) => result.status === 'failed');
  console.log(`\n${results.length} source(s) processed, ${failed.length} failed.`);
  process.exit(failed.length > 0 ? 1 : 0);
}

const slug = value('--source');
if (!slug) {
  console.error('Use --source <slug>, --sweep, --due, --health, --all or --list.');
  process.exit(2);
}

const source = sources.find((entry) => entry.slug === slug);
if (!source) {
  console.error(`Unknown source "${slug}". Use --list to see registered sources.`);
  process.exit(2);
}

if (dryRun) console.log('Dry run: discovered items are logged, nothing is queued. Use --live to write to ingestion_items.');

const result = await runIngestion(db, source, { dryRun, triggeredBy: 'local-worker' });
report(result);
process.exit(result.status === 'failed' ? 1 : 0);
