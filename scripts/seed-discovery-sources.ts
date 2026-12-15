/**
 * Seed the specialized discovery sources into the `news_sources` registry.
 *
 *   bun run scripts/seed-discovery-sources.ts
 *   bun run scripts/seed-discovery-sources.ts --json
 *
 * Idempotent: existing rows keep operator choices (`enabled`, `note`); names,
 * URLs, kinds, permissions and beat tags are refreshed.
 */
import { mkdir } from 'node:fs/promises';
import { createLocalD1 } from './d1-shim';
import { DISCOVERY_SOURCE_SEEDS, ensureDiscoveryRegistry, listDiscoverySources, parseBeats } from '../src/lib/discovery';
import { ensureNewsroomSchema } from '../src/lib/newsroom';

const args = process.argv.slice(2);
const json = args.includes('--json');
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureNewsroomSchema(db);

const before = await listDiscoverySources(db);
const result = await ensureDiscoveryRegistry(db);
const after = await listDiscoverySources(db);

if (json) {
  console.log(
    JSON.stringify(
      {
        database: databasePath,
        inserted: result.inserted,
        updated: result.updated,
        total: result.total,
        previouslyRegistered: before.length,
        registered: after.map((row) => ({
          slug: row.slug,
          name: row.name,
          kind: row.kind,
          beats: row.beats,
          reliability: row.reliability,
          permission_status: row.permission_status,
          enabled: row.enabled,
          url: row.kind === 'github_search' ? row.name : row.feed_url,
          note: row.note,
        })),
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

console.log(`Discovery sources in ${databasePath}`);
console.log(`inserted=${result.inserted} updated=${result.updated} total=${result.total} (previously registered: ${before.length})\n`);
console.log(`${'SLUG'.padEnd(24)} ${'KIND'.padEnd(14)} ${'REL'.padEnd(4)} ${'ON'.padEnd(3)} ${'PERMISSION'.padEnd(11)} BEATS`);
console.log(`${'-'.repeat(24)} ${'-'.repeat(14)} ${'-'.repeat(4)} ${'-'.repeat(3)} ${'-'.repeat(11)} ${'-'.repeat(40)}`);
for (const row of after) {
  console.log(
    `${row.slug.padEnd(24)} ${row.kind.padEnd(14)} ${String(row.reliability).padEnd(4)} ${(row.enabled === 1 ? 'yes' : 'no').padEnd(3)} ${row.permission_status.padEnd(11)} ${row.beats.join(', ')}`,
  );
  if (row.note) console.log(`  note: ${row.note}`);
}
const unknownBeats = [...new Set(after.flatMap((row) => row.beats))].filter(
  (beat) => !DISCOVERY_SOURCE_SEEDS.some((seed) => seed.beats.includes(beat)),
);
if (unknownBeats.length > 0) console.log(`\nUnknown beat tags: ${unknownBeats.join(', ')}`);
console.log(`\n${after.length} discovery source(s) registered across ${new Set(after.flatMap((row) => parseBeats(row.beats.join(',')))).size} beat(s).`);
console.log('Sources are registered only. Run `bun run scripts/discover.ts --run --live` to ingest.');
