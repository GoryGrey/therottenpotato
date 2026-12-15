/**
 * Score verification.
 *
 *   bun run scripts/verify-scores.ts            verify every real product with a score
 *   bun run scripts/verify-scores.ts --fix      keep the recalculated value
 *   bun run scripts/verify-scores.ts --product raspberry-pi-5-8gb
 *   bun run scripts/verify-scores.ts --json
 *
 * For each product the stored SpudScore is compared with a fresh recalculation
 * from the accepted evidence, using the existing engine (calculateSpudScore via
 * recalculateProductScore) so the published methodology is not duplicated.
 *
 * Without --fix the product row is restored to its previous values and the
 * temporary snapshot is removed: verification must not silently change scores.
 * Either way the outcome is written to score_verifications, so the check itself
 * leaves an audit trail.
 */

import { mkdir } from 'node:fs/promises';
import { all, exec, ensureSchema, one } from '../src/lib/db';
import { ensureReviewHarvestSchema } from '../src/lib/review-harvest';
import { recalculateProductScore } from '../src/lib/score-runner';
import { createLocalD1 } from './d1-shim';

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
await ensureReviewHarvestSchema(db);

const fix = has('--fix');
const json = has('--json');
const productFilter = value('--product');

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  spudscore: number | null;
  score_status: string;
  score_confidence: string;
  score_updated_at: string | null;
  rating_status: string;
  is_demo: number;
}

const products = await all<ProductRow>(
  db,
  `SELECT id, slug, name, spudscore, score_status, score_confidence, score_updated_at, rating_status, is_demo
     FROM products
    WHERE is_demo = 0 AND spudscore IS NOT NULL
    ORDER BY spudscore DESC`,
);

interface Verdict {
  slug: string;
  name: string;
  before: number | null;
  after: number | null;
  statusBefore: string;
  statusAfter: string | null;
  accepted: number;
  counted: number;
  coiExcluded: number;
  newest: string | null;
  verdict: 'ok' | 'stale' | 'unsupported';
  detail: string;
}

const results: Verdict[] = [];
const runStartIso = new Date().toISOString();

for (const product of products) {
  if (productFilter && product.slug !== productFilter) continue;

  const evidence = await one<{ accepted: number; counted: number; coi: number; newest: string | null }>(
    db,
    `SELECT
       SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
       SUM(CASE WHEN status = 'accepted' AND coi_flag = 0 AND score_pct IS NOT NULL THEN 1 ELSE 0 END) AS counted,
       SUM(CASE WHEN status = 'accepted' AND coi_flag = 1 THEN 1 ELSE 0 END) AS coi,
       MAX(CASE WHEN status = 'accepted' THEN published_at END) AS newest
     FROM reviews WHERE product_id = ?`,
    [product.id],
  );

  const before = product.spudscore;

  const recount = await recalculateProductScore(db, product.id);
  const after = recount?.overall ?? null;
  const statusAfter = recount?.overallStatus ?? null;

  let verdict: Verdict['verdict'] = 'ok';
  let detail = '';
  if (after === null) {
    verdict = 'unsupported';
    detail = 'No accepted review with a comparable score supports this product; the recalculated score is empty.';
  } else if (before !== null && Math.abs(after - before) > 0.05) {
    verdict = 'stale';
    detail = `Stored ${before.toFixed(1)} but the evidence yields ${after.toFixed(1)}.`;
  } else {
    detail = `Stored value matches a fresh recalculation from ${recount?.reviewer.sampleSize ?? 0} counted review(s).`;
  }

  if (!fix) {
    // Restore the previous public values and remove the temporary snapshot.
    await exec(
      db,
      `UPDATE products SET spudscore = ?, score_status = ?, score_confidence = ?, score_updated_at = ?, rating_status = ?
        WHERE id = ?`,
      [product.spudscore, product.score_status, product.score_confidence, product.score_updated_at, product.rating_status, product.id],
    );
    // Only the snapshot written by this run is removed.
    await exec(db, 'DELETE FROM score_snapshots WHERE product_id = ? AND computed_at >= ?', [product.id, runStartIso]);
  }

  await exec(
    db,
    `INSERT INTO score_verifications
      (id, product_id, spudscore_before, spudscore_after, computed_at, accepted_count, counted_count,
       coi_excluded, newest_review_date, verdict, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      product.id,
      before,
      after,
      new Date().toISOString(),
      Number(evidence?.accepted ?? 0),
      Number(evidence?.counted ?? 0),
      Number(evidence?.coi ?? 0),
      evidence?.newest ?? null,
      verdict,
      detail,
      new Date().toISOString(),
    ],
  );

  results.push({
    slug: product.slug,
    name: product.name,
    before,
    after,
    statusBefore: product.score_status,
    statusAfter: fix ? statusAfter : product.score_status,
    accepted: Number(evidence?.accepted ?? 0),
    counted: Number(evidence?.counted ?? 0),
    coiExcluded: Number(evidence?.coi ?? 0),
    newest: evidence?.newest ?? null,
    verdict,
    detail,
  });
}

const counts = {
  checked: results.length,
  ok: results.filter((row) => row.verdict === 'ok').length,
  stale: results.filter((row) => row.verdict === 'stale').length,
  unsupported: results.filter((row) => row.verdict === 'unsupported').length,
};

if (json) {
  console.log(JSON.stringify({ database: databasePath, fix, counts, results }, null, 2));
} else {
  console.log(`\nScore verification in ${databasePath} (${fix ? 'fix: recalculated values kept' : 'read-only: previous values restored'})\n`);
  console.log(`${'PRODUCT'.padEnd(30)} ${'STORED'.padEnd(8)} ${'FROM EVIDENCE'.padEnd(14)} ${'ACCEPT'.padEnd(8)} ${'COUNTED'.padEnd(9)} ${'NEWEST'.padEnd(11)} VERDICT`);
  for (const row of results) {
    console.log(
      [
        row.slug.padEnd(30),
        (row.before === null ? '—' : row.before.toFixed(1)).padEnd(8),
        (row.after === null ? 'unrated' : row.after.toFixed(1)).padEnd(14),
        String(row.accepted).padEnd(8),
        String(row.counted).padEnd(9),
        (row.newest ?? '—').slice(0, 10).padEnd(11),
        row.verdict,
      ].join(' '),
    );
    if (row.verdict !== 'ok') console.log(`  ${row.detail}`);
  }
  console.log(`\n${counts.checked} products checked · ${counts.ok} ok · ${counts.stale} stale · ${counts.unsupported} unsupported`);
  console.log(fix ? 'Recalculated values were kept.' : 'No product row was changed. Re-run with --fix to keep the recalculated values.');
}
