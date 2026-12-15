/**
 * Build a fresh, public, fully seeded database from repository files only.
 *
 *   bun run scripts/init-fresh-db.ts --db .data/fresh.db
 *   DB_PATH=.data/ci.db bun run scripts/init-fresh-db.ts
 *
 * Steps:
 *   1. `scripts/seed.ts` — catalogue, categories, companies, sources, planned experiments.
 *   2. `scripts/import-public-seed.ts` — accepted reviews and scores, published
 *      articles, approved media provenance, experiments, benchmarks and settings.
 *
 * The target database must not already exist (use --force to replace it). This
 * script never copies the working database: everything comes from tracked repo
 * files and `data/seed/public-content.json`.
 */

import { existsSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function runStep(script: string, args: string[], dbPath: string): void {
  const proc = Bun.spawnSync([process.execPath, script, ...args], {
    env: { ...process.env, DB_PATH: dbPath, NODE_ENV: process.env.NODE_ENV ?? 'development' },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const out = `${proc.stdout.toString()}${proc.stderr.toString()}`.trim();
  if (proc.exitCode !== 0) {
    console.error(`Step failed: ${script} ${args.join(' ')} (exit ${proc.exitCode})`);
    if (out) console.error(out.split('\n').slice(-25).join('\n'));
    process.exit(proc.exitCode ?? 1);
  }
  const summary = out.split('\n').filter((line) => line.trim() !== '');
  console.log(`  ${script}: ok (${summary.length} line(s) of output)`);
}

const args = process.argv.slice(2);
const dbPath = resolve(argValue(args, '--db') ?? process.env.DB_PATH ?? '.data/fresh.db');
const seedFile = resolve(argValue(args, '--seed-file') ?? 'data/seed/public-content.json');
const force = args.includes('--force');

if (existsSync(dbPath) && statSync(dbPath).size > 0) {
  if (!force) {
    console.error(
      `Refusing to overwrite existing database: ${dbPath}. Choose a new path or pass --force to replace it.`,
    );
    process.exit(1);
  }
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbPath}${suffix}`, { force: true });
}
if (!existsSync(seedFile)) {
  console.error(`Public seed file not found: ${seedFile}. Run \`bun run scripts/export-public-seed.ts\` first.`);
  process.exit(1);
}

console.log(`Building fresh database: ${dbPath}`);
runStep('scripts/seed.ts', [], dbPath);
runStep('scripts/import-public-seed.ts', ['--db', dbPath, '--file', seedFile], dbPath);
console.log('Fresh database is ready.');
console.log(`Next: DB_PATH="${dbPath}" bun run audit:content`);
