/**
 * Archive newsroom drafts that are not worth a reader's time.
 *
 *   bun run scripts/archive-weak-drafts.ts --report
 *   bun run scripts/archive-weak-drafts.ts --apply
 *
 * An archived draft keeps its body and its sources, gains a note saying why it
 * was dropped, and leaves the editorial queue. Nothing is deleted, and nothing
 * is published. Quality over count.
 */

import { all, exec } from '../src/lib/db';
import { ensureEditorialVoiceSchema } from '../src/lib/editorial-voice';
import { createLocalD1 } from './d1-shim';

interface Row {
  id: string;
  slug: string;
  title: string;
  division: string;
  status: string;
}

const REASONS: { match: RegExp; reason: string }[] = [
  { match: /^grab-32gb-ddr5|^save-100-on-bambu-labs|^save-/, reason: 'Commerce item. A price cut is advertising unless it says something about the market.' },
  { match: /^chinese-state-backed-server-supplier-h3c/, reason: 'The only source we hold is an aggregator link to a paywalled report. No primary document read.' },
  { match: /^industrial-ai-startups-like-squint/, reason: 'Aggregator summary of a paywalled feature. Nothing checkable in the feed text.' },
  { match: /^south-korea-a-top-market-for-paid-ai/, reason: 'Aggregator summary of a wire story. We did not read the wire copy.' },
  { match: /gta-6|gta6|achievement/, reason: 'A single secondary report with no statement from the platform. Funny, not yet sourced well enough for us.' },
  { match: /^release-ollama-/, reason: 'Release note with no capability change worth a story. Superseded by the project page.' },
  { match: /^daily-brief-/, reason: 'Machine-built digest. It repeats links we already hold and adds no reporting.' },
  { match: /^even-with-a-policy-against-ai-code-haiku|^brcmax|^open-source-project-splits-one-geforce/, reason: 'Superseded by a fully sourced rewrite published from this desk.' },
];

const args = process.argv.slice(2);
const apply = args.includes('--apply');

const db = createLocalD1(process.env.DB_PATH ?? '.data/rottenpotato.db');
await ensureEditorialVoiceSchema(db);

const rows = await all<Row>(
  db,
  "SELECT id, slug, title, division, status FROM articles WHERE is_demo = 0 AND status IN ('draft', 'in_review') ORDER BY created_at",
);

let archived = 0;
let kept = 0;
for (const row of rows) {
  const hit = REASONS.find((entry) => entry.match.test(row.slug));
  if (!hit) {
    kept += 1;
    console.log(`keep    ${row.slug}`);
    continue;
  }
  archived += 1;
  console.log(`${apply ? 'archive' : 'would archive'} ${row.slug} — ${hit.reason}`);
  if (!apply) continue;
  await exec(
    db,
    `UPDATE articles SET status = 'archived', updated_at = ?, workflow_stage = 'story_selection',
       body_md = body_md || ? WHERE id = ?`,
    [new Date().toISOString(), `\n\n_Archived by the editorial desk: ${hit.reason}_\n`, row.id],
  );
}

console.log(`\n${apply ? 'Archived' : 'Would archive'} ${archived}; kept ${kept} in the queue.`);
if (!apply) console.log('Run with --apply to write.');
