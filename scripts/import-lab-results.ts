/**
 * Import Potato Labs results from a JSON file produced on an owner-controlled
 * computer. Dry run by default; nothing is written without --live.
 *
 *   bun run scripts/import-lab-results.ts --list-tests
 *   bun run scripts/import-lab-results.ts --template cpu.cinebench_2024_multi
 *   bun run scripts/import-lab-results.ts --file data/labs/results.json
 *   bun run scripts/import-lab-results.ts --file data/labs/results.json --live
 *   bun run scripts/import-lab-results.ts --status
 *
 * The script validates the whole file first. A missing environment field, a
 * wrong unit, a placeholder value or a missing raw attachment rejects the file
 * as a whole. It never invents a value and never marks a result as verified on
 * its own: the first submission is `preliminary`, and `reproduced` needs a
 * second independent machine.
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createLocalD1 } from './d1-shim';
import { ensureSchema } from '../src/lib/db';
import { LAB_TESTS, PROCEDURE_VERSION, blankTemplate, testsByCategory } from '../src/lib/labs';
import { importLabResults, labSummary } from '../src/lib/labs-import';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
const json = has('--json');

function printTestList(): void {
  console.log(`Potato Labs test catalogue · procedure ${PROCEDURE_VERSION}\n`);
  for (const group of testsByCategory()) {
    console.log(`${group.label}`);
    for (const test of group.tests) {
      console.log(`  ${test.key.padEnd(36)} ${test.unit.padEnd(9)} ${test.label}`);
    }
    console.log('');
  }
  console.log(`${LAB_TESTS.length} tests. A run needs a complete environment block, the test's config keys,`);
  console.log('a real recorded date and run count. Nothing is prefilled with example measurements.');
}

if (has('--list-tests')) {
  if (json) console.log(JSON.stringify(LAB_TESTS, null, 2));
  else printTestList();
  process.exit(0);
}

const templateKey = value('--template');
if (templateKey) {
  const template = blankTemplate(templateKey);
  if (!template) {
    console.error(`Unknown test "${templateKey}". Known tests:\n${LAB_TESTS.map((test) => `  ${test.key}`).join('\n')}`);
    process.exit(2);
  }
  console.log(JSON.stringify(template, null, 2));
  process.exit(0);
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      const message = String((error as Error)?.message ?? error);
      if (attempt < 5 && /database is locked|SQLITE_BUSY/i.test(message)) {
        attempt += 1;
        await new Promise((done) => setTimeout(done, 2000));
        continue;
      }
      throw error;
    }
  }
}

const file = value('--file');

if (has('--status')) {
  const db = createLocalD1(databasePath);
  await ensureSchema(db);
  const summary = await withRetry(() => labSummary(db));
  if (json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`Potato Labs status on ${databasePath}`);
    console.log(`  experiments: ${summary.experiments}`);
    console.log(`  original benchmark rows: ${summary.benchmarks}`);
    console.log(`  reproduced or verified: ${summary.reproduced}`);
    console.log(`  preliminary / third-party / failed: ${summary.preliminary}`);
    if (summary.benchmarks === 0) console.log('  No original benchmark results have been imported. Nothing is claimed as tested.');
  }
  process.exit(0);
}

if (!file) {
  console.log(`Potato Labs result import (procedure ${PROCEDURE_VERSION})

  --list-tests              show the test catalogue and units
  --template <test_key>     print a blank results template for one test
  --file <path.json>        validate and (with --live) import a results file
  --live                    write rows and copy attachments (default is dry run)
  --submitted-by <label>    who ran it (default: file's submitted_by, else "owner-machine")
  --status                  counts from the database
  --json                    machine-readable output

Database: ${databasePath} (DB_PATH overrides).`);
  process.exit(0);
}

const resolvedFile = resolve(file);
let payload: unknown;
try {
  payload = JSON.parse(await readFile(resolvedFile, 'utf8'));
} catch (error) {
  console.error(`Cannot read ${file} as JSON: ${(error as Error).message}`);
  process.exit(2);
}

const db = createLocalD1(databasePath);
await ensureSchema(db);

const live = has('--live');
const report = await withRetry(() =>
  importLabResults({
    db,
    payload,
    baseDir: dirname(resolvedFile),
    rawDir: process.env.LABS_RAW_DIR ?? resolve('.data/labs/raw'),
    submittedBy: value('--submitted-by'),
    live,
  }),
);

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Potato Labs import from ${file} (${live ? 'live: rows and attachments are written' : 'dry run: nothing written'})`);
  if (report.fileErrors.length > 0) {
    console.log('\nThe file was rejected. Nothing was imported.');
    for (const error of report.fileErrors) console.log(`  ERROR ${error}`);
  }
  for (const run of report.runs) {
    console.log(`\n[${run.status}] run ${run.index + 1}: ${run.testKey} on ${run.productSlug}`);
    if (run.runId) console.log(`  run id: ${run.runId}`);
    if (run.verification) console.log(`  verification: ${run.verification === 'reproduced' ? 'reproduced (second independent machine)' : 'preliminary (one machine)'}`);
    console.log(`  ${run.message}`);
    if (run.attachment) {
      console.log(`  attachment: ${run.attachment.declared} -> ${run.attachment.stored} (sha256 ${run.attachment.sha256?.slice(0, 12)}…, ${run.attachment.note})`);
    }
  }
  console.log(
    `\n${report.ok ? 'Accepted' : 'Rejected'}: ${report.imported} ${live ? 'imported' : 'planned'}, ${report.duplicates} duplicate(s), ${report.rejected} rejected.`,
  );
  if (report.ok && !live) console.log('Dry run: re-run with --live to import.');
  if (report.ok && live) {
    console.log('Verification stays preliminary until a second independent machine submits the same test and configuration.');
  }
}

process.exit(report.ok ? 0 : 1);
