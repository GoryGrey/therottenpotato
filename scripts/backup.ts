/**
 * Logical backup of a local SQLite database (the D1 stand-in used in development).
 *
 * Usage:
 *   bun run scripts/backup.ts [--db .data/rottenpotato.db] [--out .data/backups] [--label manual]
 *
 * - Uses `VACUUM INTO` so the copy is consistent even while the database is open.
 * - Never overwrites an existing backup. The filename contains a UTC timestamp.
 * - Writes a JSON manifest next to the backup with per-table row counts, the
 *   schema version, file size and SHA-256 so a restore can be verified.
 *
 * This is a local drill tool. A production D1 database is backed up with
 * `wrangler d1 export` (see OPERATIONS.md); the manifest format here is reused
 * by scripts/restore-check.ts for either artefact.
 */

import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

interface Argv {
  db: string;
  out: string;
  label: string;
}

function parseArgs(): Argv {
  const args = process.argv.slice(2);
  const get = (name: string, fallback: string): string => {
    const index = args.indexOf(`--${name}`);
    return index !== -1 && args[index + 1] ? (args[index + 1] as string) : fallback;
  };
  return {
    db: get('db', process.env.DB_PATH ?? '.data/rottenpotato.db'),
    out: get('out', '.data/backups'),
    label: get('label', 'manual'),
  };
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

export interface BackupManifest {
  createdAt: string;
  label: string;
  source: string;
  backupFile: string;
  schemaVersion: string | null;
  sizeBytes: number;
  sha256: string;
  tables: Record<string, number>;
}

function tableCounts(db: Database): Record<string, number> {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string }[];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    // Identifiers come from sqlite_master, not from user input, and are quoted.
    const row = db.prepare(`SELECT COUNT(*) AS c FROM "${table.name.replace(/"/g, '""')}"`).get() as {
      c: number;
    };
    counts[table.name] = Number(row.c);
  }
  return counts;
}

const { db: sourcePath, out, label } = parseArgs();
const source = resolve(sourcePath);
if (!existsSync(source)) {
  console.error(`Source database not found: ${source}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });

const fileName = `${basename(source, '.db')}-${timestamp()}-${label}.db`;
const backupPath = resolve(out, fileName);
const manifestPath = `${backupPath}.manifest.json`;

if (existsSync(backupPath)) {
  console.error(`Refusing to overwrite an existing backup: ${backupPath}`);
  process.exit(1);
}

// VACUUM INTO is a consistent logical copy and never modifies the source.
function vacuumInto(path: string): void {
  try {
    const db = new Database(path, { readonly: true });
    db.prepare('VACUUM INTO ?').run(backupPath);
    db.close();
    return;
  } catch (error) {
    // Some SQLite builds refuse VACUUM INTO from a read-only connection, and
    // parameter binding for the target is not universal. Fall back to a literal.
    console.warn(`VACUUM INTO via parameter failed (${(error as Error).message}); retrying with a literal path.`);
  }
  const db = new Database(path, { readonly: true });
  const escaped = backupPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  db.close();
}

vacuumInto(source);
const db = new Database(source, { readonly: true });

const counts = tableCounts(db);
let schemaVersion: string | null = null;
try {
  const row = db.prepare("SELECT value FROM schema_meta WHERE key = 'version'").get() as { value: string } | null;
  schemaVersion = row?.value ?? null;
} catch {
  schemaVersion = null;
}
const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
db.close();

const bytes = readFileSync(backupPath);
const manifest: BackupManifest = {
  createdAt: new Date().toISOString(),
  label,
  source,
  backupFile: backupPath,
  schemaVersion,
  sizeBytes: statSync(backupPath).size,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  tables: counts,
};

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
const scratchCheck = new Database(backupPath, { readonly: true });
const restoredIntegrity = (scratchCheck.prepare('PRAGMA integrity_check').get() as { integrity_check: string })
  .integrity_check;
const restoredProducts = (scratchCheck.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c;
scratchCheck.close();

console.log(`Backup written: ${backupPath}`);
console.log(`Manifest:       ${manifestPath}`);
console.log(`Size:           ${manifest.sizeBytes} bytes`);
console.log(`SHA-256:        ${manifest.sha256}`);
console.log(`Schema version: ${manifest.schemaVersion ?? 'unknown'}`);
console.log(`Source integrity: ${integrity.integrity_check}; backup integrity: ${restoredIntegrity}`);
console.log(`Tables: ${Object.keys(counts).length}; products: ${restoredProducts}`);
for (const [table, count] of Object.entries(counts)) {
  if (count > 0) console.log(`  ${table}: ${count}`);
}

if (restoredIntegrity !== 'ok' || integrity.integrity_check !== 'ok') {
  console.error('Integrity check failed on the backup.');
  process.exit(1);
}

