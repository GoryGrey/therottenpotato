import { createLocalD1 } from './d1-shim';
import { ensureSchema, one, exec } from '../src/lib/db';
import { EVIDENCE_SOURCES, REVIEW_EVIDENCE } from '../data/evidence/reviews';
import { recalculateProductScore } from '../src/lib/score-runner';
import { ensurePhase2Schema } from '../src/lib/schema';

/**
 * Imports verified, published review evidence into a database and recalculates
 * SpudScores from it.
 *
 * Idempotent: reviews are unique on (product_id, url), so a re-run updates
 * nothing and only recalculates. Safe to run against the local database; it
 * never deletes rows and never touches demo evidence.
 *
 * Usage: DB_PATH=.data/rottenpotato.db bun run scripts/import-evidence.ts
 */

const dbPath = process.env.DB_PATH ?? '.data/rottenpotato.db';
const db = createLocalD1(dbPath);
await ensureSchema(db);
await ensurePhase2Schema(db);

const now = new Date().toISOString();
let sourceCount = 0;

for (const source of EVIDENCE_SOURCES) {
  await exec(
    db,
    `INSERT INTO sources (id, slug, name, url, kind, reliability, permission_status, notes, endpoint, schedule, enabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'link_only', ?, NULL, NULL, 0, ?)
     ON CONFLICT(slug) DO UPDATE SET
       name = excluded.name,
       url = excluded.url,
       kind = excluded.kind,
       reliability = excluded.reliability,
       notes = excluded.notes`,
    [`src_${source.slug}`, source.slug, source.name, source.url, source.kind, source.reliability, source.notes, now],
  );
  sourceCount += 1;
}

let inserted = 0;
let skipped = 0;
const touched = new Set<string>();

for (const review of REVIEW_EVIDENCE) {
  const product = await one<{ id: string }>(db, 'SELECT id FROM products WHERE slug = ?', [review.productSlug]);
  if (!product) {
    console.error(`MISSING PRODUCT: ${review.productSlug} (review "${review.title}" not imported)`);
    skipped += 1;
    continue;
  }
  const source = await one<{ id: string }>(db, 'SELECT id FROM sources WHERE slug = ?', [review.sourceSlug]);
  if (!source) {
    console.error(`MISSING SOURCE: ${review.sourceSlug} (review "${review.title}" not imported)`);
    skipped += 1;
    continue;
  }

  const scorePct =
    review.scoreRaw !== null && review.scoreScale !== null
      ? Math.round((review.scoreRaw / review.scoreScale) * 1000) / 10
      : null;

  const versionNote = review.versionMismatch
    ? `${review.variant} — different version of this product`
    : review.variant;

  const existing = await one<{ id: string }>(db, 'SELECT id FROM reviews WHERE product_id = ? AND url = ?', [
    product.id,
    review.url,
  ]);

  if (existing) {
    await exec(
      db,
      `UPDATE reviews SET source_id = ?, publisher = ?, author = ?, title = ?, published_at = ?,
        score_raw = ?, score_scale = ?, score_pct = ?, verdict = ?, version_note = ?,
        coi_flag = ?, status = 'accepted'
       WHERE id = ?`,
      [
        source.id,
        review.publisher,
        review.author,
        review.title,
        review.publishedAt,
        review.scoreRaw,
        review.scoreScale,
        scorePct,
        review.quote,
        versionNote,
        review.coi ? 1 : 0,
        existing.id,
      ],
    );
    skipped += 1;
  } else {
    await exec(
      db,
      `INSERT INTO reviews
        (id, product_id, source_id, publisher, author, title, url, published_at,
         score_raw, score_scale, score_pct, excerpt, summary, verdict, version_note,
         coi_flag, status, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, 'accepted', 0, ?)`,
      [
        crypto.randomUUID(),
        product.id,
        source.id,
        review.publisher,
        review.author,
        review.title,
        review.url,
        review.publishedAt,
        review.scoreRaw,
        review.scoreScale,
        scorePct,
        review.quote,
        versionNote,
        review.coi ? 1 : 0,
        now,
      ],
    );
    inserted += 1;
  }

  await exec(db, 'UPDATE products SET last_verified_at = ?, updated_at = ? WHERE id = ?', [now, now, product.id]);
  touched.add(product.id);
}

console.log(`Sources registered: ${sourceCount}`);
console.log(`Reviews inserted:   ${inserted}`);
console.log(`Reviews updated:    ${skipped}`);
console.log(`Products recalculated: ${touched.size}`);

const rows: { name: string; overall: number | null; status: string; reviewer: string; sample: number }[] = [];
for (const id of touched) {
  const result = await recalculateProductScore(db, id);
  if (!result) continue;
  const product = await one<{ name: string }>(db, 'SELECT name FROM products WHERE id = ?', [id]);
  rows.push({
    name: product?.name ?? id,
    overall: result.overall,
    status: result.overallStatus,
    reviewer: result.reviewer.status,
    sample: result.reviewer.sampleSize,
  });
}

rows.sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1));
console.log('\nProduct ratings after import');
for (const row of rows) {
  const score = row.overall === null ? '  —  ' : row.overall.toFixed(1).padStart(5);
  console.log(`${score}  ${row.status.padEnd(11)} reviewer=${row.reviewer.padEnd(11)} n=${row.sample}  ${row.name}`);
}

const rated = rows.filter((row) => row.status === 'rated').length;
const provisional = rows.filter((row) => row.status === 'provisional').length;
const unrated = rows.filter((row) => row.status === 'unrated').length;
console.log(`\nRated: ${rated}  Provisional: ${provisional}  Unrated: ${unrated}`);
console.log('Evidence with no numeric score contributes coverage only and is not aggregated.');
