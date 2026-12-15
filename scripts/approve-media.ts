/**
 * Media approval after visual review.
 *
 *   bun run scripts/approve-media.ts --list
 *   bun run scripts/approve-media.ts --product raspberry-pi-5-8gb --note "Board matches a Raspberry Pi 5"
 *   bun run scripts/approve-media.ts --product raspberry-pi-5-8gb --reject --note "Wrong model"
 *
 * Approval is a human decision. This script only records one: it runs the same
 * provenance checks as the studio, refuses to approve a record that fails them,
 * and writes the reviewer and the note to product_media and the audit log.
 */

import { mkdir } from 'node:fs/promises';
import { audit, ensureSchema } from '../src/lib/db';
import { ensureMediaSchema } from '../src/lib/schema';
import { all, one } from '../src/lib/db';
import { approveMedia, getMedia, MediaError, rejectMedia, verifyMedia } from '../src/lib/media';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
const actor = { id: 'local-media-review', label: value('--as') ?? 'Owner (media review)' };
const note = value('--note') ?? 'Visual check performed during editorial review.';

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureMediaSchema(db);

if (args.includes('--list')) {
  const rows = await all<{ id: string; product_slug: string; product_name: string; license_name: string | null; source_title: string | null; storage_key: string | null }>(
    db,
    `SELECT m.id, p.slug AS product_slug, p.name AS product_name, m.license_name, m.source_title, m.storage_key
       FROM product_media m JOIN products p ON p.id = m.product_id
      WHERE m.verification_status = 'candidate' ORDER BY p.name`,
  );
  console.log(`\n${rows.length} candidate(s) in ${databasePath}\n`);
  for (const row of rows) console.log(`${row.id}  ${row.product_slug.padEnd(30)} ${row.license_name ?? '—'}  ${row.storage_key ?? ''}\n    ${row.source_title ?? ''}`);
  process.exit(0);
}

const product = value('--product');
if (!product) {
  console.error('Use --product <slug> with --note, or --list. Add --reject to refuse an asset.');
  process.exit(2);
}
const row = await one<{ id: string }>(
  db,
  `SELECT m.id FROM product_media m JOIN products p ON p.id = m.product_id
    WHERE p.slug = ? AND m.verification_status = 'candidate'
    ORDER BY m.created_at DESC LIMIT 1`,
  [product],
);
if (!row) {
  console.error(`No candidate media for "${product}".`);
  process.exit(2);
}

const joined = await getMedia(db, row.id);
if (!joined) {
  console.error('The media record disappeared.');
  process.exit(2);
}

const checks = verifyMedia(joined);
console.log(`\n${joined.product_name} — ${joined.kind}`);
for (const check of checks.checks) console.log(`  [${check.status.toUpperCase()}] ${check.label}: ${check.detail}`);
if (checks.blockers.length > 0) {
  console.error(`\nRefusing to ${args.includes('--reject') ? 'reject' : 'approve'}: ${checks.blockers[0]}`);
  process.exit(1);
}

try {
  if (args.includes('--reject')) {
    await rejectMedia(db, row.id, note);
    await audit(db, { id: actor.id, label: actor.label }, 'media.reject', 'product_media', row.id, note);
    console.log(`\nRejected ${row.id}.`);
  } else {
    const approved = await approveMedia(db, row.id, actor, note);
    await audit(db, { id: actor.id, label: actor.label }, 'media.approve', 'product_media', row.id, note);
    console.log(`\nApproved ${approved.id} for ${approved.product_name}. Primary: ${approved.is_primary ? 'yes' : 'no'}.`);
    console.log(`Attribution: ${approved.attribution ?? '—'}`);
  }
} catch (error) {
  console.error(`\n${error instanceof MediaError ? error.message : String(error)}`);
  process.exit(1);
}
