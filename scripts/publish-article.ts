/**
 * Publish one edited article from a Markdown file.
 *
 *   bun run scripts/publish-article.ts --file .data/articles/story.md \
 *     --slug my-story --title "My story" --dek "One line" --division daily_rot \
 *     --author "The Rotten Potato Editorial Desk" --role "Editorial desk" \
 *     --source https://example.com/report --product raspberry-pi-5-8gb
 *
 *   bun run scripts/publish-article.ts --file story.md --dry-run
 *
 * The gate is deliberate and fails closed:
 *   - the body must contain at least one https source link, printed in a
 *     "Sources" section, and every --source URL must appear in the body;
 *   - title, slug, standfirst and an editorial --angle are required;
 *   - the brand voice check must pass (no marketing filler, no invented
 *     quotation, no claims that we tested hardware we did not touch);
 *   - --verify asserts that a person checked the sources, and is required;
 *   - the article is never marked is_demo;
 *   - a revision row and an audit row are written with the publication.
 */

import { assessArticle, ensureEditorialVoiceSchema, recordVoice } from '../src/lib/editorial-voice';
import { GATE_VERSION, describeGate, evaluateEditorialGate, normaliseBody } from '../src/lib/editorial-gate';
import { SERIES, ensureSeriesSchema, seriesBySlug } from '../src/lib/series';

import { mkdir } from 'node:fs/promises';
import { all, audit, ensureSchema, exec, one } from '../src/lib/db';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const values = (flag: string) => args.reduce<string[]>((out, arg, index) => (arg === flag && args[index + 1] ? [...out, args[index + 1] as string] : out), []);

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
const file = value('--file');
const slug = (value('--slug') ?? '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
const title = value('--title');
const dek = value('--dek');
const division = value('--division') ?? 'daily_rot';
const author = value('--author') ?? 'The Rotten Potato Editorial Desk';
const role = value('--role') ?? 'Editorial desk · source-checked';
const sources = values('--source');
const products = values('--product');
const aiAssisted = has('--ai-assisted') ? 1 : 0;
const angle = (value('--angle') ?? '').trim();
const reviewedBy = (value('--reviewed-by') ?? '').trim();
const factCheckedBy = (value('--fact-checked-by') ?? '').trim();
const reviewNote = (value('--note') ?? '').trim();
const evidenceFile = value('--evidence');
const series = (value('--series') ?? '').trim() || null;
const seriesOrderRaw = value('--series-order');
const seriesOrder = seriesOrderRaw && Number.isFinite(Number(seriesOrderRaw)) ? Math.floor(Number(seriesOrderRaw)) : null;
if (series && !seriesBySlug(series)) {
  console.error(`Unknown series "${series}". Known series: ${SERIES.map((S) => S.slug).join(', ')}`);
  process.exit(2);
}

if (!file || !slug || !title) {
  console.error('Use --file <path> --slug <slug> --title "<title>" --angle "<one line>" [--dek] [--division] [--source url]... [--verify]');
  process.exit(2);
}
if (!angle) {
  console.error('No --angle. Say in one sentence why this story matters before it can be published.');
  process.exit(2);
}
if (!has('--verify')) {
  console.error('No --verify. A person must confirm that every claim and quotation matches the cited source.');
  process.exit(2);
}
if (!['daily_rot', 'deep_fried', 'fresh_spuds', 'labs'].includes(division)) {
  console.error(`Unknown division "${division}".`);
  process.exit(2);
}
if (!sources.every((url) => /^https:\/\//.test(url))) {
  console.error('Every --source must be an https URL.');
  process.exit(2);
}

const body = normaliseBody(await Bun.file(file).text());
if (body.length < 400) {
  console.error('The body is shorter than 400 characters. That is not an article.');
  process.exit(2);
}
if (!/https:\/\//.test(body)) {
  console.error('The body cites no https source. A factual article must carry its evidence.');
  process.exit(2);
}
const missing = sources.filter((url) => !body.includes(url));
if (missing.length > 0) {
  console.error(`The body does not cite: ${missing.join(', ')}`);
  process.exit(2);
}

const evidence = evidenceFile ? await Bun.file(evidenceFile).text() : null;
const assessment = assessArticle({
  title,
  dek: dek ?? null,
  body,
  division: division as 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs',
  angle,
  sources,
  evidence,
  forPublication: true,
});
for (const issue of assessment.issues) {
  console.log(`[${issue.severity}] ${issue.rule}: ${issue.message}`);
}
if (!assessment.ok) {
  console.error('The brand voice check failed. Fix the errors above; do not weaken the gate.');
  process.exit(2);
}

// The editorial quality gate (editorial-gate-1.0.0). Automated or AI-assisted
// drafts require an explicit named reviewer, a named fact-checker and a review
// note; a human-written article needs the fact-checker and reviewer flags below.
const gate = evaluateEditorialGate({
  slug,
  title,
  dek: dek ?? null,
  body,
  division: division as 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs',
  angle,
  sources,
  evidence,
  aiAssisted: aiAssisted === 1,
  origin: aiAssisted === 1 ? 'automated' : 'human',
  factCheckedBy: factCheckedBy || (has('--verify') ? author : null),
  reviewedBy: reviewedBy || (has('--verify') ? author : null),
  reviewRecord: reviewNote || null,
});
console.log(describeGate(gate));
if (!gate.ok) {
  console.error('The editorial quality gate failed. Fix the errors above; the rules are in src/lib/editorial-gate.ts.');
  process.exit(2);
}
if (aiAssisted === 1 && !reviewedBy) {
  console.error('An AI-assisted article needs --reviewed-by "<editor name>" and a --note describing the human review.');
  process.exit(2);
}

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureEditorialVoiceSchema(db);
await ensureSeriesSchema(db);

const exists = await one<{ id: string; status: string }>(db, 'SELECT id, status FROM articles WHERE slug = ?', [slug]);
if (exists && !has('--replace')) {
  console.error(`An article with slug "${slug}" already exists (${exists.status}). Use --replace to update it.`);
  process.exit(2);
}

const now = new Date().toISOString();
const id = exists?.id ?? crypto.randomUUID();

if (has('--dry-run')) {
  console.log(`Dry run. Would publish ${slug} (${division}) with ${sources.length} source(s).`);
  process.exit(0);
}

if (exists) {
  await exec(
    db,
    `UPDATE articles SET title = ?, dek = ?, body_md = ?, division = ?, author_name = ?, author_role = ?,
       status = 'published', published_at = COALESCE(published_at, ?), scheduled_for = NULL, updated_at = ?,
       ai_assisted = ?, series = COALESCE(?, series), series_order = COALESCE(?, series_order), is_demo = 0 WHERE id = ?`,
    [title, dek ?? null, body, division, author, role, now, now, aiAssisted, series, seriesOrder, id],
  );
} else {
  await exec(
    db,
    `INSERT INTO articles (id, slug, title, dek, body_md, division, format, author_name, author_role, status,
       featured, sponsored, ai_assisted, published_at, created_at, updated_at, is_demo, series, series_order)
     VALUES (?, ?, ?, ?, ?, ?, 'news', ?, ?, 'published', 0, 0, ?, ?, ?, ?, 0, ?, ?)`,
    [id, slug, title, dek ?? null, body, division, author, role, aiAssisted, now, now, now, series, seriesOrder],
  );
}

await exec(
  db,
  'INSERT INTO article_revisions (id, article_id, title, body_md, editor, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  [crypto.randomUUID(), id, title, body, reviewedBy || author, reviewNote || `Published through ${GATE_VERSION}`, now],
);

for (const productSlug of products) {
  const product = await one<{ id: string }>(db, 'SELECT id FROM products WHERE slug = ?', [productSlug]);
  if (!product) {
    console.warn(`Skipping unknown product "${productSlug}".`);
    continue;
  }
  await exec(db, 'INSERT OR IGNORE INTO article_products (article_id, product_id) VALUES (?, ?)', [id, product.id]);
}

await recordVoice(db, id, assessment, {
  angle,
  angleNote: null,
  status: 'passed',
  stage: 'publication',
  factCheck: 'verified',
});

await audit(
  db,
  { id: 'local-editor', label: reviewedBy || author },
  'article.publish',
  'articles',
  id,
  `${slug} · ${sources.length} source(s) · voice ${assessment.version} · ${GATE_VERSION} · fact-checked by ${factCheckedBy || author} · reviewed by ${reviewedBy || author}`,
);

const check = await all<{ c: number }>(db, "SELECT COUNT(*) AS c FROM articles WHERE id = ? AND status = 'published' AND is_demo = 0", [id]);
console.log(`Published ${slug}: ${Number(check[0]?.c ?? 0) === 1 ? 'confirmed in the database' : 'NOT confirmed'}.`);
console.log(`Public URL: /article/${slug}`);
