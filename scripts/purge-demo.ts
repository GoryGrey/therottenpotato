/**
 * Remove demonstration fixtures from a database.
 *
 *   bun run scripts/purge-demo.ts            report only
 *   bun run scripts/purge-demo.ts --apply    delete is_demo = 1 rows
 *   DB_PATH=.data/other.db bun run scripts/purge-demo.ts --apply
 *
 * The development and production database must contain no fixture rows. Run the
 * demo fixtures into their own file instead:
 *
 *   DB_PATH=.data/demo.db bun run scripts/seed.ts --demo
 */

import { mkdir } from 'node:fs/promises';
import { all, ensureSchema, scalar } from '../src/lib/db';
import { createLocalD1 } from './d1-shim';

const apply = process.argv.includes('--apply');
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);

async function count(label: string, sql: string): Promise<number> {
  const value = await scalar(db, sql);
  console.log(`  ${label.padEnd(30)} ${value}`);
  return value;
}

console.log(`\nDemonstration fixtures in ${databasePath} (${apply ? 'deleting' : 'report only'})\n`);
let total = 0;
total += await count('demo products', 'SELECT COUNT(*) AS c FROM products WHERE is_demo = 1');
total += await count('demo reviews', 'SELECT COUNT(*) AS c FROM reviews WHERE is_demo = 1');
total += await count('demo benchmarks', 'SELECT COUNT(*) AS c FROM benchmarks WHERE is_demo = 1');
total += await count('demo claims', 'SELECT COUNT(*) AS c FROM claim_checks WHERE is_demo = 1');
total += await count('demo score snapshots', 'SELECT COUNT(*) AS c FROM score_snapshots WHERE is_demo = 1');
total += await count('demo articles', 'SELECT COUNT(*) AS c FROM articles WHERE is_demo = 1');
total += await count('demo community reviews', 'SELECT COUNT(*) AS c FROM community_reviews WHERE is_demo = 1');
total += await count('demo experiments', 'SELECT COUNT(*) AS c FROM experiments WHERE is_demo = 1');
total += await count('demo companies', 'SELECT COUNT(*) AS c FROM companies WHERE is_demo = 1');
total += await count('demo sources', "SELECT COUNT(*) AS c FROM sources WHERE id LIKE 'src_demo-%'");
total += await count('demo users', "SELECT COUNT(*) AS c FROM users WHERE status = 'demo'");

if (!apply) {
  console.log(`\n${total} fixture row(s) present. Add --apply to remove them.`);
  process.exit(0);
}

const steps = [
  "DELETE FROM community_votes WHERE review_id IN (SELECT id FROM community_reviews WHERE is_demo = 1)",
  'DELETE FROM article_products WHERE article_id IN (SELECT id FROM articles WHERE is_demo = 1)',
  'DELETE FROM article_tags WHERE article_id IN (SELECT id FROM articles WHERE is_demo = 1)',
  'DELETE FROM article_revisions WHERE article_id IN (SELECT id FROM articles WHERE is_demo = 1)',
  'DELETE FROM score_snapshots WHERE is_demo = 1',
  'DELETE FROM articles WHERE is_demo = 1',
  'DELETE FROM community_reviews WHERE is_demo = 1',
  'DELETE FROM reviews WHERE is_demo = 1',
  'DELETE FROM benchmarks WHERE is_demo = 1',
  'DELETE FROM claim_checks WHERE is_demo = 1',
  'DELETE FROM product_specs WHERE product_id IN (SELECT id FROM products WHERE is_demo = 1)',
  'DELETE FROM pricing_history WHERE product_id IN (SELECT id FROM products WHERE is_demo = 1)',
  'DELETE FROM products WHERE is_demo = 1',
  'DELETE FROM experiments WHERE is_demo = 1',
  "DELETE FROM sources WHERE id LIKE 'src_demo-%'",
  'DELETE FROM companies WHERE is_demo = 1',
  "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE status = 'demo')",
  "DELETE FROM community_votes WHERE user_id IN (SELECT id FROM users WHERE status = 'demo')",
  "DELETE FROM saved_products WHERE user_id IN (SELECT id FROM users WHERE status = 'demo')",
  "DELETE FROM users WHERE status = 'demo'",
];

for (const statement of steps) {
  await db.prepare(statement).run();
}

const left = await all<{ c: number }>(
  db,
  `SELECT (SELECT COUNT(*) FROM products WHERE is_demo = 1)
        + (SELECT COUNT(*) FROM reviews WHERE is_demo = 1)
        + (SELECT COUNT(*) FROM articles WHERE is_demo = 1)
        + (SELECT COUNT(*) FROM community_reviews WHERE is_demo = 1)
        + (SELECT COUNT(*) FROM experiments WHERE is_demo = 1) AS c`,
);
console.log(`\nDeleted. Fixture rows remaining: ${Number(left[0]?.c ?? 0)}`);
