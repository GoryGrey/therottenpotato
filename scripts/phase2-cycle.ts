import { mkdir } from 'node:fs/promises';
import { all, ensureSchema, one } from '../src/lib/db';
import { runIngestion, type RunResult } from '../src/lib/ingest';
import { sourceHealth } from '../src/lib/scheduler';
import type { SourceRow } from '../src/lib/repo';
import { createLocalD1 } from './d1-shim';

/**
 * Repeatable demonstration of the research pipeline.
 *
 * Runs two consecutive LIVE ingestion cycles against one permitted source and
 * proves that the second cycle creates no duplicate records. It writes only to
 * the database named by DB_PATH, never deletes anything, and never touches demo
 * rows.
 *
 *   DB_PATH=.data/ingest-demo.db bun run db:seed
 *   DB_PATH=.data/ingest-demo.db bun run scripts/phase2-cycle.ts
 */

const databasePath = process.env.DB_PATH ?? '.data/phase2-cycle.db';
const sourceSlug = process.env.CYCLE_SOURCE ?? 'github-ollama-releases';

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);

const source = await one<SourceRow>(db, 'SELECT * FROM sources WHERE slug = ?', [sourceSlug]);
if (!source) {
  console.error(
    `Source "${sourceSlug}" is not registered in ${databasePath}.\n` +
      'Seed the database first: DB_PATH=' + databasePath + ' bun run db:seed',
  );
  process.exit(2);
}

interface Counts {
  items: number;
  versions: number;
}

async function counts(): Promise<Counts> {
  const items = await one<{ c: number }>(
    db,
    `SELECT COUNT(*) AS c FROM ingestion_items ii
     JOIN ingestion_jobs ij ON ij.id = ii.job_id
     WHERE ij.source_id = ? AND ii.status != 'duplicate'`,
    [source!.id],
  );
  const versions = await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM product_versions WHERE source_id = ?', [
    source!.id,
  ]);
  return { items: Number(items?.c ?? 0), versions: Number(versions?.c ?? 0) };
}

function describe(result: RunResult): string {
  return (
    `status=${result.status} found=${result.itemsFound} created=${result.itemsCreated} ` +
    `duplicate=${result.itemsUpdated} linked=${result.itemsLinked} ` +
    `versions=${result.versionsCreated}${result.notModified ? ' notModified=yes' : ''}` +
    `${result.error ? ` error=${result.error}` : ''}`
  );
}

console.log(`Phase 2 ingestion cycle demonstration`);
console.log(`  database : ${databasePath}`);
console.log(`  source   : ${source.slug} (${source.kind}, permission=${source.permission_status}, enabled=${source.enabled})`);
console.log(`  network  : live\n`);

const before = await counts();
console.log(`Before cycle 1: queued items=${before.items}, version rows=${before.versions}\n`);

const cycle1 = await runIngestion(db, source, { dryRun: false, triggeredBy: 'phase2-cycle/1' });
console.log(`Cycle 1: ${describe(cycle1)}`);
for (const line of cycle1.log.split('\n')) console.log(`  ${line}`);
const after1 = await counts();
console.log(`After cycle 1: queued items=${after1.items} (+${after1.items - before.items}), versions=${after1.versions} (+${
  after1.versions - before.versions
})\n`);

// Second cycle runs immediately. A correct pipeline treats every item from
// cycle 1 as a duplicate and writes no new queue records.
const cycle2 = await runIngestion(db, source, { dryRun: false, triggeredBy: 'phase2-cycle/2' });
console.log(`Cycle 2: ${describe(cycle2)}`);
for (const line of cycle2.log.split('\n')) console.log(`  ${line}`);
const after2 = await counts();
console.log(`After cycle 2: queued items=${after2.items} (+${after2.items - after1.items}), versions=${after2.versions} (+${
  after2.versions - after1.versions
})\n`);

const duplicateItems = await all<{ external_id: string; c: number }>(
  db,
  `SELECT ii.external_id, COUNT(*) AS c FROM ingestion_items ii
   JOIN ingestion_jobs ij ON ij.id = ii.job_id
   WHERE ij.source_id = ? AND ii.status != 'duplicate'
   GROUP BY ii.external_id HAVING c > 1`,
  [source.id],
);
const duplicateVersions = await all<{ product_id: string; version: string; c: number }>(
  db,
  `SELECT product_id, version, COUNT(*) AS c FROM product_versions
   WHERE source_id = ? GROUP BY product_id, version HAVING c > 1`,
  [source.id],
);

const health = (await sourceHealth(db)).find((row) => row.slug === source.slug);

console.log('Result');
console.log(`  cycle 1 status          ${cycle1.status}`);
console.log(`  cycle 2 status          ${cycle2.status}`);
console.log(`  cycle 2 new items       ${after2.items - after1.items}`);
console.log(`  cycle 2 duplicate rows  ${cycle2.itemsUpdated}`);
console.log(`  duplicate records       ${duplicateItems.length + duplicateVersions.length}`);
console.log(`  source success rate     ${health?.successRate ?? '—'}%`);
console.log(`  next scheduled run      ${health?.nextRunAt ?? 'null (will run on the next sweep)'}`);
if (duplicateItems.length > 0) console.log(`  offending ids           ${duplicateItems.map((row) => row.external_id).join(', ')}`);
if (duplicateVersions.length > 0) {
  console.log(`  offending versions      ${duplicateVersions.map((row) => `${row.product_id}@${row.version}`).join(', ')}`);
}

const passed = duplicateItems.length === 0 && duplicateVersions.length === 0 && cycle1.status === 'success';
console.log(`\n${passed ? 'PASS' : 'FAIL'}: ${passed ? 'two consecutive cycles produced no duplicate records.' : 'duplicates were found or cycle 1 did not succeed.'}`);
process.exit(passed ? 0 : 1);
