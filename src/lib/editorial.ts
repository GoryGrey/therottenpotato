import type { D1Database } from './d1';
import { all, exec, nowIso, one, parseJson } from './db';
import { formatPrice } from './format';
import { BRAND } from './site';

const SITE = `https://${BRAND.domain}`;

/**
 * Source-grounded editorial automation.
 *
 * Design rules, enforced here:
 *  1. No LLM API call and no API key. Drafts are composed deterministically from
 *     structured rows (ingestion_items, products, claim_checks, pricing). The
 *     same database always produces the same draft, which makes it auditable.
 *  2. Every factual sentence carries an inline citation, and the draft ends with
 *     a numbered Sources list holding real URLs and retrieval timestamps. If a
 *     fact has no stored source, it does not appear.
 *  3. No quality judgement, no invented score, benchmark, price change or quote.
 *  4. Nothing auto-publishes. Drafts are created with status 'in_review' and
 *     ai_assisted = 1, and a human editor must approve them.
 *  5. Regeneration is idempotent: a dedupe key per draft kind is stored in
 *     editorial_drafts, and an existing key is skipped.
 *
 * The editorial_drafts table is created here rather than in src/lib/schema.ts so
 * this module can be merged without touching a file another workstream owns. It
 * should be folded into the central schema at the next migration.
 */

export const RESEARCH_DESK = 'The Rotten Potato Research Desk';
export const MACHINE_NOTE =
  'Machine-prepared from the cited sources below. Not verified or edited by a person yet. An editor must check every fact before publication.';

const ready = new WeakMap<object, Promise<void>>();

export function ensureEditorialSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    await exec(
      db,
      `CREATE TABLE IF NOT EXISTS editorial_drafts (
         id TEXT PRIMARY KEY,
         article_id TEXT NOT NULL,
         kind TEXT NOT NULL,
         dedupe_key TEXT NOT NULL UNIQUE,
         source_urls TEXT,
         generated_at TEXT NOT NULL
       )`,
    );
    await exec(db, 'CREATE INDEX IF NOT EXISTS idx_editorial_drafts_kind ON editorial_drafts(kind, generated_at)');
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DraftCreated {
  id: string;
  articleId: string;
  slug: string;
  title: string;
  dedupeKey: string;
  dryRun: boolean;
}

export interface DraftResult {
  created: DraftCreated[];
  skipped: number;
  notes: string[];
}

export interface GenerateOptions {
  now?: Date;
  dryRun?: boolean;
  limit?: number;
}

interface SourceRef {
  label: string;
  url: string;
  retrieved: string;
}

class Citations {
  private readonly list: SourceRef[] = [];

  add(label: string, url: string, retrieved: string): number {
    const clean = sanitiseUrl(url);
    if (!clean) return 0;
    const index = this.list.findIndex((ref) => ref.url === clean);
    if (index !== -1) return index + 1;
    this.list.push({ label: label.trim().slice(0, 160) || clean, url: clean, retrieved });
    return this.list.length;
  }

  get count(): number {
    return this.list.length;
  }

  markdown(): string {
    if (this.list.length === 0) return '';
    const lines = this.list.map(
      (ref, index) => `${index + 1}. ${ref.label} — ${ref.url} (retrieved ${ref.retrieved})`,
    );
    return `\n\n## Sources\n\n${lines.join('\n')}\n`;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function sanitiseUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

/** Remove markup, defuse markdown link syntax and clamp length. */
export function cleanText(value: string | null | undefined, max = 280): string {
  if (!value) return '';
  const text = value
    .replace(/<[^>]*>/g, ' ')
    // Markdown links become their label; bare URLs disappear. A generated
    // sentence must never contain a broken link fragment.
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    // Release notes often contain Markdown headings and emphasis. This text is
    // embedded in a sentence, so neutralise the syntax instead of styling it.
    .replace(/#{1,6}\s+/g, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*`_]/g, '')
    .replace(/[[\]]/g, '')
    .replace(/\((\s*)\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  // Prefer the last sentence end, then the last space, so a draft never ends
  // inside a word or a citation fragment.
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sentence > max * 0.5) return `${cut.slice(0, sentence + 1).trimEnd()}`;
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export function isoDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function extractVersion(title: string): string | null {
  const match = /v?(\d+\.\d+(?:\.\d+)?)/.exec(title);
  return match?.[1] ?? null;
}

/** Stable short hash for dedupe keys. FNV-1a, not security-sensitive. */
export function shortHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function baseSlug(...parts: string[]): string {
  return parts
    .join('-')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 90)
    .replace(/-$/, '');
}

async function uniqueSlug(db: D1Database, base: string): Promise<string> {
  let candidate = base || `draft-${Date.now()}`;
  let suffix = 2;
  // Bound the loop so a broken table cannot spin forever.
  for (let i = 0; i < 50; i++) {
    const existing = await one<{ id: string }>(db, 'SELECT id FROM articles WHERE slug = ?', [candidate]);
    if (!existing) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return `${base}-${shortHash(String(Date.now()))}`;
}

async function hasDraft(db: D1Database, dedupeKey: string): Promise<boolean> {
  const row = await one<{ id: string }>(db, 'SELECT id FROM editorial_drafts WHERE dedupe_key = ?', [dedupeKey]);
  return Boolean(row);
}

interface ArticleInput {
  title: string;
  dek: string;
  body: string;
  division: string;
  format: string;
  slugBase: string;
  tags: string[];
  productIds: string[];
  seoDescription: string;
  dedupeKey: string;
  sourceUrls: string[];
  isDemo: boolean;
  now: Date;
  dryRun: boolean;
}

async function createDraft(db: D1Database, input: ArticleInput): Promise<DraftCreated> {
  const slug = await uniqueSlug(db, input.slugBase);
  const articleId = crypto.randomUUID();
  const timestamp = input.now.toISOString();

  if (input.dryRun) {
    return {
      id: `dry-${shortHash(input.dedupeKey)}`,
      articleId: '',
      slug,
      title: input.title,
      dedupeKey: input.dedupeKey,
      dryRun: true,
    };
  }

  await exec(
    db,
    `INSERT INTO articles
      (id, slug, title, dek, body_md, division, format, author_name, author_role, status,
       hero_note, seo_title, seo_description, featured, sponsored, ai_assisted,
       correction_note, published_at, scheduled_for, created_at, updated_at, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_review', ?, ?, ?, 0, 0, 1, NULL, NULL, NULL, ?, ?, ?)`,
    [
      articleId,
      slug,
      input.title.slice(0, 200),
      input.dek.slice(0, 300),
      input.body,
      input.division,
      input.format,
      RESEARCH_DESK,
      'Automated research desk',
      MACHINE_NOTE,
      input.title.slice(0, 70),
      input.seoDescription.slice(0, 160),
      timestamp,
      timestamp,
      input.isDemo ? 1 : 0,
    ],
  );

  try {
    for (const productId of input.productIds.slice(0, 8)) {
      await exec(db, 'INSERT OR IGNORE INTO article_products (article_id, product_id) VALUES (?, ?)', [
        articleId,
        productId,
      ]);
    }
    for (const tag of input.tags.slice(0, 10)) {
      const clean = tag.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').slice(0, 40);
      if (clean) {
        await exec(db, 'INSERT OR IGNORE INTO article_tags (article_id, tag) VALUES (?, ?)', [articleId, clean]);
      }
    }
    await exec(
      db,
      `INSERT INTO editorial_drafts (id, article_id, kind, dedupe_key, source_urls, generated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        articleId,
        input.format === 'guide' ? 'comparison' : input.format === 'brief' ? 'brief' : 'release',
        input.dedupeKey,
        JSON.stringify(input.sourceUrls.slice(0, 20)),
        timestamp,
      ],
    );
  } catch (error) {
    // Keep the queue consistent: a draft record is required for idempotency.
    await exec(db, 'DELETE FROM articles WHERE id = ?', [articleId]);
    throw error;
  }

  return { id: articleId, articleId, slug, title: input.title, dedupeKey: input.dedupeKey, dryRun: false };
}

// ---------------------------------------------------------------------------
// Release drafts
// ---------------------------------------------------------------------------

interface ReleaseRow {
  id: string;
  external_id: string | null;
  title: string;
  url: string | null;
  product_slug: string | null;
  product_name: string | null;
  product_category: string | null;
  product_id: string | null;
  product_score_status: string | null;
  product_version: string | null;
  note: string | null;
  created_at: string;
  source_name: string | null;
  source_slug: string | null;
  source_url: string | null;
  is_demo: number;
}

const FRESH_CATEGORIES = new Set([
  'ai-coding-agents',
  'ai-assistants',
  'local-ai-models',
  'ai-subscriptions',
  'single-board-computers',
  'emerging',
]);

export async function listReleaseCandidates(db: D1Database, limit = 10): Promise<ReleaseRow[]> {
  return all<ReleaseRow>(
    db,
    `SELECT ii.id, ii.external_id, ii.title, ii.url, ii.product_slug, ii.note, ii.created_at,
            p.name AS product_name, p.id AS product_id, p.category_slug AS product_category,
            p.score_status AS product_score_status, p.version AS product_version, p.is_demo,
            s.name AS source_name, s.slug AS source_slug, s.url AS source_url
     FROM ingestion_items ii
     JOIN products p ON p.slug = ii.product_slug
     LEFT JOIN ingestion_jobs ij ON ij.id = ii.job_id
     LEFT JOIN sources s ON s.id = ij.source_id
     LEFT JOIN product_versions pv ON pv.product_id = p.id AND pv.source_url = ii.url
     WHERE ii.url IS NOT NULL
       AND ii.status IN ('linked', 'new')
     -- Newest release first. A backfill inserts many rows in one second, so
     -- created_at alone would draft the oldest version in the batch.
     ORDER BY COALESCE(pv.released_at, ii.created_at) DESC
     LIMIT ?`,
    [Math.min(50, Math.max(1, limit))],
  );
}

export async function generateReleaseDrafts(db: D1Database, options: GenerateOptions = {}): Promise<DraftResult> {
  await ensureEditorialSchema(db);
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? false;
  const created: DraftCreated[] = [];
  let skipped = 0;
  const notes: string[] = [];

  const candidates = await listReleaseCandidates(db, options.limit ?? 8);
  if (candidates.length === 0) {
    return { created, skipped, notes: ['No linked release items are waiting in the ingestion queue.'] };
  }

  // A first sweep backfills a project's release history. Publishing a draft for
  // every historical version would bury the desk, so keep the newest two per
  // product; older versions stay in the ingestion queue as evidence.
  const MAX_RELEASES_PER_PRODUCT = 2;
  const perProduct = new Map<string, number>();
  const selected = candidates.filter((row) => {
    const key = row.product_slug ?? '';
    const count = perProduct.get(key) ?? 0;
    if (count >= MAX_RELEASES_PER_PRODUCT) return false;
    perProduct.set(key, count + 1);
    return true;
  });

  const seen = new Set<string>();
  for (const row of selected) {
    if (!row.product_slug || !row.product_name) {
      skipped += 1;
      continue;
    }
    const sourceUrl = sanitiseUrl(row.url) ?? sanitiseUrl(row.source_url);
    if (!sourceUrl) {
      skipped += 1;
      notes.push(`Skipped “${cleanText(row.title, 80)}”: no retrievable source URL.`);
      continue;
    }

    const version = extractVersion(row.title) ?? row.product_version ?? null;
    const dedupeKey = `release:${row.product_slug}:${row.external_id ?? shortHash(sourceUrl)}`;
    if (seen.has(dedupeKey) || (await hasDraft(db, dedupeKey))) {
      skipped += 1;
      continue;
    }
    seen.add(dedupeKey);

    const citations = new Citations();
    const retrieved = row.created_at.slice(0, 10);
    const sourceIndex = citations.add(row.source_name ?? row.source_slug ?? 'Release listing', sourceUrl, retrieved);
    const productUrl = `${SITE}/product/${row.product_slug}`;
    const productIndex = citations.add(`${row.product_name} product record`, productUrl, isoDate(now));

    const displayVersion = version ? ` ${version}` : '';
    const title = `${row.product_name}${displayVersion} released: what the source shows`;
    const summary = cleanText(row.note, 280);
    const releaseDateText = row.created_at ? `captured on ${retrieved}` : 'captured recently';
    const scoreStatus = row.product_score_status ?? 'unrated';

    const paragraphs: string[] = [];
    paragraphs.push(
      `**Release detected.** ${row.product_name}${displayVersion} appears in the release feed for ${
        row.source_name ?? 'the source'
      }, ${releaseDateText}. [${sourceIndex}]`,
    );
    if (summary) {
      paragraphs.push(`**What the source records.** ${summary} [${sourceIndex}]`);
    }
    paragraphs.push(
      `**What this does not tell you.** A release listing is a primary source for a version number and a date. It is not evidence of quality. We have not tested this release, we have not checked its changelog against the code, and we hold no independent review of this version. The product record for ${row.product_name} is ${scoreStatus}. [${productIndex}]`,
    );
    paragraphs.push(
      `**Status.** This is an unreviewed machine-prepared draft. An editor should confirm the version, the date and the source, then add context, a first-hand test or a link to an independent review before publication.`,
    );

    const division = FRESH_CATEGORIES.has(row.product_category ?? '') ? 'fresh_spuds' : 'daily_rot';
    const body = `${paragraphs.join('\n\n')}\n${citations.markdown()}`;

    created.push(
      await createDraft(db, {
        title,
        dek: `${row.product_name}${displayVersion} appears in ${row.source_name ?? 'a tracked source'}. Not independently tested by us.`,
        body,
        division,
        format: 'news',
        slugBase: baseSlug('release', row.product_slug, version ?? shortHash(sourceUrl)),
        tags: [row.product_slug, 'release', row.source_slug ?? 'ingested'],
        productIds: row.product_id ? [row.product_id] : [],
        seoDescription: `Release note for ${row.product_name}${displayVersion} from ${row.source_name ?? 'a tracked source'}, with sources and open questions.`,
        dedupeKey,
        sourceUrls: [sourceUrl],
        isDemo: row.is_demo === 1,
        now,
        dryRun,
      }),
    );
  }

  if (created.length === 0 && notes.length === 0) {
    notes.push('Every release candidate is already covered by a draft.');
  }
  return { created, skipped, notes };
}

// ---------------------------------------------------------------------------
// Daily brief
// ---------------------------------------------------------------------------

interface BriefItem {
  id: string;
  title: string;
  url: string | null;
  note: string | null;
  product_slug: string | null;
  product_name: string | null;
  created_at: string;
  source_name: string | null;
}

export async function generateDailyBrief(db: D1Database, options: GenerateOptions & { date?: string } = {}): Promise<DraftResult> {
  await ensureEditorialSchema(db);
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? false;
  const day = options.date ?? isoDate(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { created: [], skipped: 0, notes: ['The brief date must use YYYY-MM-DD.'] };
  }

  const start = `${day}T00:00:00.000Z`;
  const end = `${day}T23:59:59.999Z`;
  const dedupeKey = `brief:${day}`;
  if (await hasDraft(db, dedupeKey)) {
    return { created: [], skipped: 1, notes: [`A brief for ${day} already exists.`] };
  }

  const items = await all<BriefItem>(
    db,
    `SELECT ii.id, ii.title, ii.url, ii.note, ii.product_slug, ii.created_at,
            p.name AS product_name, s.name AS source_name
     FROM ingestion_items ii
     LEFT JOIN products p ON p.slug = ii.product_slug
     LEFT JOIN ingestion_jobs ij ON ij.id = ii.job_id
     LEFT JOIN sources s ON s.id = ij.source_id
     WHERE ii.created_at >= ? AND ii.created_at <= ? AND ii.status != 'duplicate'
     ORDER BY s.name, ii.created_at DESC
     LIMIT 60`,
    [start, end],
  );

  if (items.length === 0) {
    return {
      created: [],
      skipped: 0,
      notes: [`No ingested items for ${day}. A brief was not created: we do not invent news.`],
    };
  }

  const pending = await one<{ c: number }>(
    db,
    "SELECT COUNT(*) AS c FROM ingestion_items WHERE status = 'needs_review'",
  );

  const citations = new Citations();
  const groups = new Map<string, BriefItem[]>();
  for (const item of items) {
    const key = item.source_name ?? 'Source not recorded';
    const bucket = groups.get(key) ?? [];
    bucket.push(item);
    groups.set(key, bucket);
  }

  const sections: string[] = [];
  for (const [sourceName, bucket] of groups) {
    const lines: string[] = [];
    for (const item of bucket) {
      const url = sanitiseUrl(item.url);
      const index = url ? citations.add(sourceName, url, item.created_at.slice(0, 10)) : 0;
      const label = item.product_name ?? 'Unmatched item';
      const summary = cleanText(item.note, 180);
      const link = url ? `[${cleanText(item.title, 140)}](${url})` : cleanText(item.title, 140);
      lines.push(`- **${label}** — ${link}${summary ? ` — ${summary}` : ''}${index ? ` [${index}]` : ''}`);
    }
    sections.push(`## ${sourceName}\n\n${lines.join('\n')}`);
  }

  const queueNote = pending?.c ?? 0;
  const intro = `We captured ${items.length} item${items.length === 1 ? '' : 's'} from ${
    groups.size
  } source${groups.size === 1 ? '' : 's'} on ${day}. This brief lists what those sources published, in their words and links. It is not an assessment of quality, and we have tested none of it.`;

  const queueLine = `**Queue status.** ${queueNote} ingested item${
    queueNote === 1 ? '' : 's'
  } currently await an editor in our review queue. Items are queued, never published automatically.`;

  const body = `${intro}\n\n${sections.join('\n\n')}\n\n${queueLine}\n${citations.markdown()}`;
  const title = `The Daily Rot brief for ${day}: ${items.length} update${items.length === 1 ? '' : 's'} from ${
    groups.size
  } source${groups.size === 1 ? '' : 's'}`;

  const created = await createDraft(db, {
    title,
    dek: `What ${groups.size} tracked source${groups.size === 1 ? '' : 's'} published on ${day}, with links and no quality claims.`,
    body,
    division: 'daily_rot',
    format: 'brief',
    slugBase: baseSlug('daily-brief', day),
    tags: ['daily-rot', 'brief', day],
    productIds: [],
    seoDescription: `Daily technology brief for ${day}: ${items.length} tracked updates with sources.`,
    dedupeKey,
    sourceUrls: items.map((item) => item.url).filter((url): url is string => Boolean(url)),
    isDemo: false,
    now,
    dryRun,
  });

  return { created: [created], skipped: 0, notes: [] };
}

// ---------------------------------------------------------------------------
// Comparison update
// ---------------------------------------------------------------------------

interface ComparisonProduct {
  id: string;
  slug: string;
  name: string;
  price_cents: number | null;
  price_currency: string | null;
  price_period: string | null;
  pricing_model: string;
  score_status: string;
  claims_total: number;
  claims_checked: number;
  is_demo: number;
}

export async function generateComparisonUpdate(
  db: D1Database,
  options: GenerateOptions & { categorySlug?: string } = {},
): Promise<DraftResult> {
  await ensureEditorialSchema(db);
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? false;
  const categorySlug = options.categorySlug ?? 'gpus';

  const category = await one<{ slug: string; name: string }>(db, 'SELECT slug, name FROM categories WHERE slug = ?', [
    categorySlug,
  ]);
  if (!category) {
    return { created: [], skipped: 0, notes: [`Unknown category “${categorySlug}”.`] };
  }

  const products = await all<ComparisonProduct>(
    db,
    `SELECT p.id, p.slug, p.name, p.price_cents, p.price_currency, p.price_period,
            p.pricing_model, p.score_status, p.is_demo,
            (SELECT COUNT(*) FROM claim_checks c WHERE c.product_id = p.id) AS claims_total,
            (SELECT COUNT(*) FROM claim_checks c WHERE c.product_id = p.id AND c.status != 'insufficient_evidence') AS claims_checked
     FROM products p
     WHERE p.category_slug = ? AND p.is_demo = 0
     ORDER BY (p.spudscore IS NULL), p.spudscore DESC, p.name
     LIMIT 8`,
    [categorySlug],
  );

  if (products.length < 2) {
    return {
      created: [],
      skipped: 0,
      notes: [`Not enough product records in ${category.name} to compare.`],
    };
  }

  const dedupeKey = `comparison:${categorySlug}:${isoWeek(now)}`;
  if (await hasDraft(db, dedupeKey)) {
    return { created: [], skipped: 1, notes: [`A ${category.name} comparison already exists for this week.`] };
  }

  const citations = new Citations();
  const rows: string[] = [];
  for (const product of products) {
    const index = citations.add(`${product.name} product record`, `${SITE}/product/${product.slug}`, isoDate(now));
    const price =
      product.price_cents === null
        ? 'Price not verified'
        : formatPrice(product.price_cents, product.price_currency, product.price_period);
    rows.push(
      `| ${product.name} | ${price} | ${product.score_status} | ${product.claims_total} (${product.claims_checked} checked) | [${index}] |`,
    );
  }

  const unrated = products.filter((product) => product.score_status === 'unrated');
  const rated = products.filter((product) => product.score_status !== 'unrated');

  const paragraphs: string[] = [];
  paragraphs.push(
    `This record compares ${products.length} products in ${category.name} using only information already stored in our database: listed price, evidence status and the number of marketing claims we have logged. It is not a ranking.`,
  );
  paragraphs.push(
    '| Product | Price | Evidence status | Claims (checked) | Record |\n| --- | --- | --- | --- | --- |\n' +
      rows.join('\n'),
  );
  if (unrated.length > 0) {
    paragraphs.push(
      `**${unrated.length} of ${products.length} products remain unrated.** ${unrated
        .map((product) => product.name)
        .join(', ')} ${
        unrated.length === 1 ? 'does' : 'do'
      } not yet meet the published evidence threshold (three independent reviews from three distinct sources with adequate reliability). We do not show a SpudScore for them, and we do not rank them against rated products. [${unrated
        .map((product) => citations.add(`${product.name} product record`, `${SITE}/product/${product.slug}`, isoDate(now)))
        .join('][')}]`,
    );
  }
  if (rated.length > 0) {
    paragraphs.push(
      `**${rated.length} product${rated.length === 1 ? '' : 's'} carry an evidence-backed status:** ${rated
        .map((product) => `${product.name} (${product.score_status})`)
        .join(', ')}. Read the methodology before treating any status as a recommendation. [${citations.add(
        'SpudScore methodology',
        `${SITE}/methodology`,
        isoDate(now),
      )}]`,
    );
  }
  paragraphs.push(
    `**Pricing caveat.** We record prices as launch MSRP or verified retail where we have a source, and mark the basis on each record. A price shown here may be out of date.`,
  );
  paragraphs.push(
    `**Status.** Machine-prepared comparison for editor review. Every figure comes from the linked product record. An editor must update prices and context before publication.`,
  );

  const body = `${paragraphs.join('\n\n')}\n${citations.markdown()}`;
  const title = `${category.name} compared: what our records show`;
  const created = await createDraft(db, {
    title,
    dek: `Price, evidence status and claim coverage for ${products.length} ${category.name.toLowerCase()} records. No ranking without evidence.`,
    body,
    division: 'daily_rot',
    format: 'guide',
    slugBase: baseSlug(`${categorySlug}-compared`, isoWeek(now)),
    tags: [categorySlug, 'comparison', 'buying-guide'],
    productIds: products.map((product) => product.id),
    seoDescription: `${category.name} comparison built from stored records: price, evidence status and claims checked.`,
    dedupeKey,
    sourceUrls: products.map((product) => `${SITE}/product/${product.slug}`),
    isDemo: false,
    now,
    dryRun,
  });

  return { created: [created], skipped: 0, notes: [] };
}

// ---------------------------------------------------------------------------
// Queue queries used by the admin view
// ---------------------------------------------------------------------------

export interface QueueItem {
  id: string;
  title: string;
  url: string | null;
  status: string;
  product_slug: string | null;
  product_name: string | null;
  note: string | null;
  created_at: string;
  source_name: string | null;
}

export async function listQueueItems(db: D1Database, status = 'needs_review', limit = 50): Promise<QueueItem[]> {
  const allowed = new Set(['needs_review', 'new', 'linked', 'ignored', 'duplicate']);
  const filter = allowed.has(status) ? status : 'needs_review';
  return all<QueueItem>(
    db,
    `SELECT ii.id, ii.title, ii.url, ii.status, ii.product_slug, ii.note, ii.created_at,
            p.name AS product_name, s.name AS source_name
     FROM ingestion_items ii
     LEFT JOIN products p ON p.slug = ii.product_slug
     LEFT JOIN ingestion_jobs ij ON ij.id = ii.job_id
     LEFT JOIN sources s ON s.id = ij.source_id
     WHERE ii.status = ?
     ORDER BY ii.created_at DESC
     LIMIT ?`,
    [filter, Math.min(200, Math.max(1, limit))],
  );
}

export async function listGeneratedDrafts(db: D1Database, limit = 30) {
  return all<{
    article_id: string;
    kind: string;
    dedupe_key: string;
    generated_at: string;
    title: string;
    slug: string;
    status: string;
    division: string;
  }>(
    db,
    `SELECT ed.article_id, ed.kind, ed.dedupe_key, ed.generated_at,
            a.title, a.slug, a.status, a.division
     FROM editorial_drafts ed
     JOIN articles a ON a.id = ed.article_id
     ORDER BY ed.generated_at DESC
     LIMIT ?`,
    [Math.min(100, Math.max(1, limit))],
  );
}

export async function queueCounts(db: D1Database) {
  const row = await one<Record<string, number>>(
    db,
    `SELECT
       (SELECT COUNT(*) FROM ingestion_items WHERE status = 'needs_review') AS needs_review,
       (SELECT COUNT(*) FROM ingestion_items WHERE status = 'new') AS new_items,
       (SELECT COUNT(*) FROM articles WHERE status = 'in_review') AS in_review,
       (SELECT COUNT(*) FROM editorial_drafts) AS generated,
       (SELECT COUNT(*) FROM ingestion_jobs WHERE status = 'failed') AS failed_jobs`,
  );
  return (
    row ?? { needs_review: 0, new_items: 0, in_review: 0, generated: 0, failed_jobs: 0 }
  );
}

export function parseSources(value: string | null): string[] {
  return parseJson<string[]>(value, []);
}

// Keep the import used even when a caller does not need it; avoids a type-only
// import that some bundlers drop inconsistently.
export type EditorialDraftRow = { article_id: string; kind: string; dedupe_key: string; generated_at: string };
export { nowIso };
