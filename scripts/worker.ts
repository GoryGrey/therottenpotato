import { mkdir } from 'node:fs/promises';
import { all } from '../src/lib/db';
import { ensureSchema } from '../src/lib/db';
import { runAllEnabled, runIngestion } from '../src/lib/ingest';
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
 *   bun run scripts/worker.ts --source github-ollama-releases --dry-run
 *   bun run scripts/worker.ts --all
 */

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);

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

const dryRun = !has('--live');

function report(result: Awaited<ReturnType<typeof runIngestion>>) {
  console.log(`\n[${result.status.toUpperCase()}] ${result.sourceSlug}  job=${result.jobId}`);
  console.log(
    `  found=${result.itemsFound} created=${result.itemsCreated} duplicates=${result.itemsUpdated}${
      result.error ? ` error=${result.error}` : ''
    }`,
  );
  for (const line of result.log.split('\n')) console.log(`  ${line}`);
}

if (has('--all')) {
  const results = await runAllEnabled(db, { dryRun, triggeredBy: 'local-worker' });
  results.forEach(report);
  const failed = results.filter((result) => result.status === 'failed');
  console.log(`\n${results.length} source(s) processed, ${failed.length} failed.`);
  process.exit(failed.length > 0 ? 1 : 0);
}

const slug = value('--source');
if (!slug) {
  console.error('Use --source <slug>, --all or --list.');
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
