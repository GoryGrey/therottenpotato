/**
 * Restore drill: proves a backup is complete and usable, without touching the
 * live database.
 *
 * Usage:
 *   bun run scripts/restore-check.ts [--backup .data/backups/...db] [--manifest ...] [--keep]
 *
 * With no arguments it uses the newest backup in .data/backups.
 *
 * Checks:
 *   1. SHA-256 of the backup matches the manifest (detects silent corruption).
 *   2. The backup opens read-only and PRAGMA integrity_check returns ok.
 *   3. Every table's row count matches the manifest exactly.
 *   4. Sample queries return sensible data (schema version, product record,
 *      latest score snapshot, article count).
 * Exits non-zero on any mismatch. The scratch copy is deleted unless --keep.
 */

import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { BackupManifest } from './backup';

interface Args {
  backup: string;
  manifest: string;
  keep: boolean;
}

function newestBackup(): string {
  const dir = resolve('.data/backups');
  if (!existsSync(dir)) {
    console.error('No backup directory found. Run `bun run scripts/backup.ts` first.');
    process.exit(1);
  }
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.db'))
    .map((file) => ({ file, mtime: statSync(join(dir, file)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (files.length === 0) {
    console.error(`No .db backups in ${dir}.`);
    process.exit(1);
  }
  return join(dir, files[0]!.file);
}

function parseArgs(): Args {
  const args = process.argv.slice(2);
  const get = (name: string): string | undefined => {
    const index = args.indexOf(`--${name}`);
    return index !== -1 ? args[index + 1] : undefined;
  };
  const backup = get('backup') ?? newestBackup();
  return {
    backup,
    manifest: get('manifest') ?? `${backup}.manifest.json`,
    keep: args.includes('--keep'),
  };
}

const { backup, manifest: manifestPath, keep } = parseArgs();
const failures: string[] = [];

if (!existsSync(backup)) {
  console.error(`Backup not found: ${backup}`);
  process.exit(1);
}
if (!existsSync(manifestPath)) {
  console.error(`Manifest not found: ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as BackupManifest;
const bytes = readFileSync(backup);
const sha = createHash('sha256').update(bytes).digest('hex');
if (sha !== manifest.sha256) {
  failures.push(`SHA-256 mismatch: file ${sha.slice(0, 12)}… manifest ${manifest.sha256.slice(0, 12)}…`);
}
console.log(`Backup:  ${backup}`);
console.log(`Manifest: ${manifestPath} (created ${manifest.createdAt})`);
console.log(`SHA-256: ${sha === manifest.sha256 ? 'matches manifest' : 'MISMATCH'}`);

// Work on a scratch copy so the backup file itself is never opened for writing.
mkdirSync('.data/restore', { recursive: true });
const scratchPath = resolve('.data/restore', `restore-${Date.now()}-${basename(backup)}`);
copyFileSync(backup, scratchPath);

const db = new Database(scratchPath, { readonly: true });
const integrity = (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
if (integrity !== 'ok') failures.push(`Integrity check: ${integrity}`);
console.log(`Integrity check: ${integrity}`);

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all() as { name: string }[];
let compared = 0;
for (const table of tables) {
  const expected = manifest.tables[table.name];
  if (expected === undefined) {
    failures.push(`Table ${table.name} exists in the backup but not in the manifest`);
    continue;
  }
  const actual = (
    db.prepare(`SELECT COUNT(*) AS c FROM "${table.name.replace(/"/g, '""')}"`).get() as { c: number }
  ).c;
  compared += 1;
  if (Number(actual) !== Number(expected)) {
    failures.push(`Row count mismatch in ${table.name}: backup ${actual}, manifest ${expected}`);
  }
}
console.log(`Row counts compared: ${compared} table(s); expected ${Object.keys(manifest.tables).length}`);

// Sample queries: a restore is not proven by counts alone.
const samples: Record<string, unknown> = {};
try {
  samples.schemaVersion = (db.prepare("SELECT value FROM schema_meta WHERE key = 'version'").get() as { value: string })
    .value;
  samples.products = (db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c;
  const product = db.prepare('SELECT slug, name FROM products ORDER BY slug LIMIT 1').get() as
    | { slug: string; name: string }
    | null;
  samples.firstProduct = product ?? null;
  samples.scoreSnapshots = (db.prepare('SELECT COUNT(*) AS c FROM score_snapshots').get() as { c: number }).c;
  samples.articles = (db.prepare('SELECT COUNT(*) AS c FROM articles').get() as { c: number }).c;
  samples.sources = (db.prepare('SELECT COUNT(*) AS c FROM sources').get() as { c: number }).c;
  const joinRow = db
    .prepare(
      `SELECT p.slug, COUNT(s.id) AS specs FROM products p LEFT JOIN product_specs s ON s.product_id = p.id
       GROUP BY p.id ORDER BY specs DESC LIMIT 1`,
    )
    .get() as { slug: string; specs: number } | null;
  samples.joinCheck = joinRow ?? null;
  if (!samples.firstProduct) failures.push('Sample query found no product records');
  if (!joinRow || joinRow.specs === 0) failures.push('Join sample found a product with no specs');
} catch (error) {
  failures.push(`Sample query failed: ${(error as Error).message}`);
}
db.close();
console.log(`Sample data: ${JSON.stringify(samples)}`);

if (!keep) {
  // Windows can hold the file handle for a moment after close(); retry briefly
  // rather than reporting a false failure of the drill.
  let removed = false;
  for (let attempt = 0; attempt < 5 && !removed; attempt++) {
    try {
      rmSync(scratchPath, { force: true });
      removed = true;
    } catch {
      Bun.sleepSync(150);
    }
  }
  console.log(
    removed
      ? 'Scratch restore removed (pass --keep to retain it).'
      : `Scratch restore could not be removed immediately (Windows lock): ${scratchPath}`,
  );
} else {
  console.log(`Scratch restore kept at ${scratchPath}`);
}

if (manifest.schemaVersion && samples.schemaVersion !== manifest.schemaVersion) {
  failures.push(`Schema version mismatch: ${String(samples.schemaVersion)} vs manifest ${manifest.schemaVersion}`);
}

if (failures.length > 0) {
  console.error(`RESTORE CHECK FAILED (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('RESTORE CHECK PASSED: backup is complete, intact and queryable.');
