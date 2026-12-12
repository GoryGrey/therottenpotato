#!/usr/bin/env bun
/**
 * Editorial draft generator (local CLI).
 *
 *   bun run scripts/generate-drafts.ts --kind releases [--dry-run] [--limit 5]
 *   bun run scripts/generate-drafts.ts --kind brief [--date 2026-12-12]
 *   bun run scripts/generate-drafts.ts --kind comparison --category gpus
 *
 * Uses DB_PATH (defaults to .data/rottenpotato.db) and creates the schema if it
 * does not exist. Drafts are created with status 'in_review'. Nothing is
 * published and no network request is made.
 */

import { ensureSchema } from '../src/lib/db';
import {
  ensureEditorialSchema,
  generateComparisonUpdate,
  generateDailyBrief,
  generateReleaseDrafts,
  type DraftResult,
} from '../src/lib/editorial';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const valueOf = (flag: string): string | undefined => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};

const kind = valueOf('--kind') ?? 'releases';
const dryRun = has('--dry-run');
const limit = Number(valueOf('--limit') ?? '5') || 5;
const category = valueOf('--category');
const date = valueOf('--date');

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureEditorialSchema(db);

console.log(`Editorial automation · ${databasePath}${dryRun ? ' · dry run' : ''}`);
console.log(`kind=${kind}`);

let result: DraftResult;
switch (kind) {
  case 'releases':
    result = await generateReleaseDrafts(db, { dryRun, limit });
    break;
  case 'brief':
    result = await generateDailyBrief(db, { dryRun, date });
    break;
  case 'comparison':
    result = await generateComparisonUpdate(db, { dryRun, categorySlug: category ?? 'gpus' });
    break;
  default:
    console.error(`Unknown kind "${kind}". Use releases, brief or comparison.`);
    process.exit(2);
}

for (const draft of result.created) {
  console.log(`${draft.dryRun ? '[dry run] ' : '[created] '}${draft.title}`);
  console.log(`           /${draft.slug}${draft.articleId ? ` (article ${draft.articleId})` : ''}`);
}
if (result.created.length === 0) console.log('No draft created.');
console.log(`Skipped: ${result.skipped}`);
for (const note of result.notes) console.log(`Note: ${note}`);
console.log('Drafts sit in review. Nothing was published.');
