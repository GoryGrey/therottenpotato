import type { D1Database } from './d1';
import {
  DIVISION_GUIDANCE,
  assessArticle,
  recordVoice,
  refineHouseText,
  suggestAngle,
  type Division,
} from './editorial-voice';
import { all, exec, one, scalar } from './db';
import { fetchWithSafeRedirects, isSafeExternalUrl, stripInvisibleChars } from './security';

/**
 * The newsroom: automated discovery of current technology stories.
 *
 * This module only discovers, deduplicates and prepares. It never publishes and
 * never invents a fact: every stored item keeps the feed URL, the item URL and
 * the publication date it came from, and a draft is assembled from the feed's
 * own summary text with attribution. An editor approves or rejects the draft
 * through the normal editorial queue.
 *
 * Feeds are machine-readable syndication endpoints, so robots.txt does not gate
 * them. We still send an identifying user agent and fetch one source at a time.
 */

export const NEWSROOM_SQL = `
CREATE TABLE IF NOT EXISTS news_sources (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  feed_url TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'rss',
  permission_status TEXT NOT NULL DEFAULT 'rss_ok',
  reliability INTEGER NOT NULL DEFAULT 50,
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  last_fetch_at TEXT,
  last_status TEXT,
  last_http INTEGER,
  last_error TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  items_total INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS news_items (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  canonical_url TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  source_slug TEXT NOT NULL,
  source_name TEXT NOT NULL,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT 'daily_rot',
  dedupe_key TEXT NOT NULL,
  title_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  product_slug TEXT,
  article_id TEXT,
  raw_meta TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_status ON news_items(status, published_at);
CREATE INDEX IF NOT EXISTS idx_news_source ON news_items(source_slug, published_at);
CREATE INDEX IF NOT EXISTS idx_news_title ON news_items(title_hash);

CREATE TABLE IF NOT EXISTS news_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  sources_run INTEGER NOT NULL DEFAULT 0,
  items_found INTEGER NOT NULL DEFAULT 0,
  items_new INTEGER NOT NULL DEFAULT 0,
  items_duplicate INTEGER NOT NULL DEFAULT 0,
  items_queued INTEGER NOT NULL DEFAULT 0,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_news_runs_started ON news_runs(started_at);
`;

const schemaReady = new WeakMap<object, Promise<void>>();

/** Idempotent creation of the newsroom tables. Safe on every call. */
export function ensureNewsroomSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = schemaReady.get(key);
  if (existing) return existing;
  const promise = (async () => {
    const statements = NEWSROOM_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) {
      await db.prepare(statement).run();
    }
  })().catch((error) => {
    schemaReady.delete(key);
    throw error;
  });
  schemaReady.set(key, promise);
  return promise;
}

export const USER_AGENT =
  'RottenPotatoNewsroomBot/1.0 (+https://therottenpotato.com/about; editorial research; one request per feed per run)';

export type FeedKind = 'rss' | 'atom';

export interface FeedSource {
  slug: string;
  name: string;
  feed_url: string;
  kind: FeedKind;
  permission_status: 'rss_ok' | 'api_terms' | 'link_only' | 'blocked';
  reliability: number;
  enabled: number;
  note?: string;
}

/**
 * Verified feed registry. Every HTTP status below was measured from the owner's
 * machine on 14 December 2026. Disabled rows are kept so the operator can see
 * why they are not used; they do not run.
 */
export const NEWS_SOURCES: FeedSource[] = [
  {
    slug: 'the-verge',
    name: 'The Verge',
    feed_url: 'https://www.theverge.com/rss/index.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 78,
    enabled: 1,
  },
  {
    slug: 'arstechnica',
    name: 'Ars Technica',
    feed_url: 'https://feeds.arstechnica.com/arstechnica/index',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 84,
    enabled: 1,
  },
  {
    slug: 'tomshardware',
    name: 'Tom\u2019s Hardware',
    feed_url: 'https://www.tomshardware.com/feeds/all',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 74,
    enabled: 1,
    note: 'Serves 200 after a redirect from the feed URL.',
  },
  {
    slug: 'phoronix',
    name: 'Phoronix',
    feed_url: 'https://www.phoronix.com/rss.php',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 76,
    enabled: 1,
  },
  {
    slug: 'techmeme',
    name: 'Techmeme',
    feed_url: 'https://www.techmeme.com/feed.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 70,
    enabled: 1,
  },
  {
    slug: 'github-blog',
    name: 'The GitHub Blog',
    feed_url: 'https://github.blog/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 80,
    enabled: 1,
  },
  {
    slug: 'rust-blog',
    name: 'Rust Blog',
    feed_url: 'https://blog.rust-lang.org/feed.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 82,
    enabled: 1,
  },
  {
    slug: 'arxiv-cs-ai',
    name: 'arXiv cs.AI',
    feed_url: 'https://export.arxiv.org/rss/cs.AI',
    kind: 'rss',
    permission_status: 'api_terms',
    reliability: 72,
    enabled: 1,
  },
  {
    slug: 'huggingface-blog',
    name: 'Hugging Face Blog',
    feed_url: 'https://huggingface.co/blog/feed.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 76,
    enabled: 1,
  },
  {
    slug: 'openai-news',
    name: 'OpenAI News',
    feed_url: 'https://openai.com/news/rss.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 86,
    enabled: 1,
  },
  {
    slug: 'google-ai-blog',
    name: 'Google AI Blog',
    feed_url: 'https://blog.google/technology/ai/rss/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 82,
    enabled: 1,
  },
  {
    slug: 'nvidia-technical-blog',
    name: 'NVIDIA Technical Blog',
    feed_url: 'https://developer.nvidia.com/blog/feed/',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 78,
    enabled: 1,
  },
  {
    slug: 'raspberry-pi-news',
    name: 'Raspberry Pi News',
    feed_url: 'https://www.raspberrypi.com/news/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 84,
    enabled: 1,
    note: 'The HTML site returns 403 to bots, but the feed endpoint returns 200.',
  },
  {
    slug: 'apple-newsroom',
    name: 'Apple Newsroom',
    feed_url: 'https://www.apple.com/newsroom/rss-feed.rss',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 85,
    enabled: 1,
  },
  {
    slug: 'ollama-releases',
    name: 'Ollama releases (GitHub)',
    feed_url: 'https://github.com/ollama/ollama/releases.atom',
    kind: 'atom',
    permission_status: 'api_terms',
    reliability: 88,
    enabled: 1,
  },
  {
    slug: 'llama-cpp-releases',
    name: 'llama.cpp releases (GitHub)',
    feed_url: 'https://github.com/ggml-org/llama.cpp/releases.atom',
    kind: 'atom',
    permission_status: 'api_terms',
    reliability: 86,
    enabled: 1,
  },
  {
    slug: 'intel-newsroom',
    name: 'Intel Newsroom',
    feed_url: 'https://newsroom.intel.com/feed/',
    kind: 'rss',
    permission_status: 'blocked',
    reliability: 80,
    enabled: 0,
    note: 'Feed returns HTTP 404 on 14 Dec 2026. Disabled until a working endpoint is found.',
  },
  {
    slug: 'anthropic-news',
    name: 'Anthropic News',
    feed_url: 'https://www.anthropic.com/news',
    kind: 'rss',
    permission_status: 'blocked',
    reliability: 86,
    enabled: 0,
    note: 'No RSS or Atom feed. The HTML page needs a parser and a robots.txt check before use.',
  },
  {
    slug: 'amd-newsroom',
    name: 'AMD Newsroom',
    feed_url: 'https://www.amd.com/en/rss.xml',
    kind: 'rss',
    permission_status: 'blocked',
    reliability: 76,
    enabled: 0,
    note: 'No response from the feed URL on 14 Dec 2026. Disabled.',
  },
];

/**
 * Insert or refresh the registry. Operator choices (enabled, note) are kept:
 * a code update must not silently re-enable a blocked source.
 */
export async function ensureFeedRegistry(db: D1Database, now = new Date()): Promise<void> {
  await ensureNewsroomSchema(db);
  for (const source of NEWS_SOURCES) {
    const existing = await one<{ slug: string }>(db, 'SELECT slug FROM news_sources WHERE slug = ?', [source.slug]);
    if (existing) {
      await exec(db, 'UPDATE news_sources SET name = ?, feed_url = ?, kind = ?, permission_status = ? WHERE slug = ?', [
        source.name,
        source.feed_url,
        source.kind,
        source.permission_status,
        source.slug,
      ]);
    } else {
      await exec(
        db,
        `INSERT INTO news_sources (slug, name, feed_url, kind, permission_status, reliability, enabled, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          source.slug,
          source.name,
          source.feed_url,
          source.kind,
          source.permission_status,
          source.reliability,
          source.enabled,
          source.note ?? null,
          now.toISOString(),
        ],
      );
    }
  }
}

export interface NewsSourceRow {
  slug: string;
  name: string;
  feed_url: string;
  kind: string;
  permission_status: string;
  reliability: number;
  enabled: number;
  note: string | null;
  last_fetch_at: string | null;
  last_status: string | null;
  last_http: number | null;
  last_error: string | null;
  consecutive_failures: number;
  items_total: number;
}

export async function listFeedSources(db: D1Database): Promise<NewsSourceRow[]> {
  await ensureNewsroomSchema(db);
  return all<NewsSourceRow>(db, 'SELECT * FROM news_sources ORDER BY enabled DESC, name');
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  middot: '\u00b7',
  copy: '\u00a9',
  trade: '\u2122',
};

export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function stripCdata(value: string): string {
  return value.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '');
}

export function stripHtml(value: string): string {
  const withoutBlocks = value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return stripInvisibleChars(decodeEntities(withoutBlocks)).replace(/\s+([.,;:!?])/g, '$1');
}

function firstTag(block: string, names: string[]): string | null {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, 'i').exec(block);
    if (match && match[1] !== undefined) return stripCdata(match[1]).trim();
  }
  return null;
}

function atomLink(block: string): string | null {
  const alternate = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(block);
  if (alternate && alternate[1]) return alternate[1];
  const anyHref = /<link\b[^>]*href=["']([^"']+)["']/i.exec(block);
  if (anyHref && anyHref[1]) return anyHref[1];
  const inner = firstTag(block, ['link']);
  return inner ? stripHtml(inner) : null;
}

function cleanDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export interface FeedItem {
  title: string;
  url: string;
  summary: string;
  publishedAt: string | null;
}

/** Remove WordPress/feed boilerplate that is not part of the story. */
export function cleanSummary(value: string): string {
  return stripHtml(value)
    .replace(/The post .{0,200}? appeared first on .{0,120}?\.?$/i, '')
    .replace(/Read more(\.\.\.|\u2026)?\s*$/i, '')
    .replace(/Continue reading.{0,80}$/i, '')
    .trim();
}

/** A small, dependency-free RSS 2.0 / Atom reader. */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = /<item\b[\s\S]*?<\/item>/gi.test(xml)
    ? (xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [])
    : (xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? []);

  const items: FeedItem[] = [];
  for (const block of blocks) {
    const title = cleanSummary(firstTag(block, ['title']) ?? '');
    const rawSummary = firstTag(block, ['description', 'summary', 'content']) ?? '';
    const url =
      firstTag(block, ['link']) ??
      atomLink(block) ??
      firstTag(block, ['guid', 'id']) ??
      '';
    const link = stripHtml(url);
    if (!title || !/^https?:\/\//i.test(link)) continue;
    items.push({
      title,
      url: link,
      summary: cleanSummary(rawSummary).slice(0, 1200),
      publishedAt: cleanDate(firstTag(block, ['pubDate', 'published', 'updated', 'dc:date', 'date'])),
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// Deduplication
// ---------------------------------------------------------------------------

const TRACKING_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'ref',
  'source',
  'campaign',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
];

export function normaliseUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    url.hash = '';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    for (const param of TRACKING_PARAMS) url.searchParams.delete(param);
    let path = url.pathname.replace(/\/+$/, '');
    if (!path) path = '/';
    const query = url.searchParams.toString();
    return `${url.protocol}//${url.hostname}${path}${query ? `?${query}` : ''}`;
  } catch {
    return raw.trim();
  }
}

const STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'to',
  'in',
  'on',
  'for',
  'with',
  'its',
  'it',
  'is',
  'are',
  'as',
  'at',
  'by',
  'from',
  'this',
  'that',
  'new',
  'now',
  'how',
  'why',
  'what',
]);

export function titleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/^[-']+|[-']+$/g, ''))
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

/** Stable, dependency-free 64-bit-ish fingerprint of a normalised title. */
export function titleHash(title: string): string {
  const normalised = titleTokens(title).join(' ');
  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < normalised.length; i++) {
    const code = normalised.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function similarity(leftTitle: string, rightTitle: string): number {
  const left = new Set(titleTokens(leftTitle));
  const right = new Set(titleTokens(rightTitle));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / (left.size + right.size - shared);
}

/** Near-duplicate threshold: above this, the story is the same story. */
export const DUPLICATE_THRESHOLD = 0.6;
/** Cross-reference threshold: below duplicate, above this is related coverage. */
export const RELATED_THRESHOLD = 0.34;

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

export class FeedError extends Error {}

function timeoutSignal(ms: number): AbortSignal | undefined {
  try {
    return AbortSignal.timeout(ms);
  } catch {
    return undefined;
  }
}

export async function fetchFeed(
  source: Pick<FeedSource, 'feed_url' | 'slug' | 'name'>,
  fetchImpl: typeof fetch = fetch,
): Promise<{ items: FeedItem[]; httpStatus: number }> {
  if (!isSafeExternalUrl(source.feed_url)) {
    throw new FeedError('Refusing to fetch a non-public or non-web feed URL.');
  }
  let response: Response;
  try {
    response = await fetchWithSafeRedirects(
      source.feed_url,
      {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
          'accept-language': 'en-GB,en;q=0.8',
        },
        signal: timeoutSignal(20_000),
      },
      { fetchImpl, httpsOnly: source.feed_url.startsWith('https://') },
    );
  } catch (error) {
    throw new FeedError(`Feed fetch refused or failed: ${(error as Error).message}`);
  }
  if (!response.ok) {
    throw new FeedError(`HTTP ${response.status} from ${source.feed_url}`);
  }
  const xml = await response.text();
  if (!xml.includes('<rss') && !xml.includes('<feed') && !xml.includes('<rdf:RDF')) {
    throw new FeedError(`Response is not a feed (${xml.slice(0, 60).replace(/\s+/g, ' ')}…)`);
  }
  return { items: parseFeed(xml), httpStatus: response.status };
}

// ---------------------------------------------------------------------------
// Product and division selection
// ---------------------------------------------------------------------------

interface ProductRef {
  slug: string;
  name: string;
  alias: RegExp;
}

const AMBIGUOUS_PRODUCT_NAMES = new Set(['cursor', 'continue', 'cline']);

const MAKER_PREFIXES = [
  'nvidia geforce ',
  'nvidia ',
  'amd radeon ',
  'amd ',
  'intel ',
  'apple ',
  'google ',
  'github ',
  'openai ',
  'oracle ',
  'raspberry pi ',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function loadProductRefs(db: D1Database): Promise<ProductRef[]> {
  const rows = await all<{ slug: string; name: string }>(
    db,
    'SELECT slug, name FROM products WHERE is_demo = 0 ORDER BY length(name) DESC',
  );
  const refs: ProductRef[] = [];
  for (const row of rows) {
    const base = row.name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (base.length < 4) continue;
    const aliases = new Set<string>([base]);
    const lower = base.toLowerCase();
    for (const prefix of MAKER_PREFIXES) {
      if (lower.startsWith(prefix) && base.slice(prefix.length).length >= 4) {
        aliases.add(base.slice(prefix.length));
      }
    }
    const usable = [...aliases].filter(
      (alias) => alias.length >= 4 && !AMBIGUOUS_PRODUCT_NAMES.has(alias.toLowerCase()),
    );
    if (usable.length === 0) continue;
    const pattern = usable.map((alias) => escapeRegExp(alias).replace(/\s+/g, '\\s+')).join('|');
    refs.push({ slug: row.slug, name: base, alias: new RegExp(`(?:^|[^a-z0-9])(${pattern})(?:[^a-z0-9]|$)`, 'i') });
  }
  return refs;
}

export function matchProduct(text: string, refs: ProductRef[]): ProductRef | null {
  for (const ref of refs) {
    if (ref.alias.test(text)) return ref;
  }
  return null;
}

const DEEP_FRIED_PATTERN = /\b(investigat\w*|teardown|under the hood|analysis|analys(?:is|ed)|we tested|benchmark(?:ed|ing|s)?|audit\w*)\b/i;
const FRESH_SPUDS_PATTERN = /\b(launch\w*|announc\w*|unveil\w*|introduc\w*|debut\w*|first look|now available|ships?|releases?)\b/i;

export function chooseDivision(
  title: string,
  summary: string,
  product: ProductRef | null,
  sourceKind: 'rss' | 'atom',
): 'daily_rot' | 'deep_fried' | 'fresh_spuds' {
  const haystack = `${title} ${summary}`;
  if (DEEP_FRIED_PATTERN.test(haystack)) return 'deep_fried';
  // Release feeds are version notes, not product launches.
  if (product && sourceKind === 'rss' && FRESH_SPUDS_PATTERN.test(haystack)) return 'fresh_spuds';
  return 'daily_rot';
}

// ---------------------------------------------------------------------------
// Discovery run
// ---------------------------------------------------------------------------

export interface SourceRunResult {
  slug: string;
  name: string;
  status: 'ok' | 'failed' | 'skipped';
  httpStatus: number | null;
  itemsFound: number;
  itemsNew: number;
  itemsDuplicate: number;
  itemsQueued: number;
  error: string | null;
}

export interface NewsroomRunResult {
  id: string;
  startedAt: string;
  finishedAt: string;
  dryRun: boolean;
  status: 'complete' | 'completed_with_failures' | 'failed';
  sourcesRun: number;
  itemsFound: number;
  itemsNew: number;
  itemsDuplicate: number;
  itemsQueued: number;
  sources: SourceRunResult[];
}

export interface RunNewsroomOptions {
  dryRun?: boolean;
  limit?: number;
  perSource?: number;
  fetchImpl?: typeof fetch;
  now?: Date;
  maxAgeDays?: number;
  delayMs?: number;
}

interface RecentItem {
  id: string;
  title: string;
  canonical_url: string;
  source_slug: string;
  published_at: string | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch every enabled feed, deduplicate against the last seven days and store
 * new items. Nothing is approved or published here.
 */
export async function runNewsroom(db: D1Database, options: RunNewsroomOptions = {}): Promise<NewsroomRunResult> {
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? true;
  const perSource = Math.min(Math.max(options.perSource ?? 25, 1), 100);
  const maxAgeDays = options.maxAgeDays ?? 60;
  const delayMs = options.delayMs ?? 150;
  const fetchImpl = options.fetchImpl ?? fetch;
  const startMs = Date.now();
  const startedAt = new Date(startMs).toISOString();
  const runId = crypto.randomUUID();

  await ensureNewsroomSchema(db);
  await ensureFeedRegistry(db, now);

  // Specialized discovery adds non-feed rows (kind = 'github_search') to the same
  // registry. The mainstream newsroom only fetches RSS and Atom rows.
  const sources = (await listFeedSources(db)).filter(
    (source) => source.enabled === 1 && (source.kind === 'rss' || source.kind === 'atom'),
  );
  const refs = await loadProductRefs(db);
  const windowStart = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const recent = await all<RecentItem>(
    db,
    `SELECT id, title, canonical_url, source_slug, published_at FROM news_items
      WHERE created_at >= ? ORDER BY created_at DESC LIMIT 800`,
    [windowStart],
  );
  const seenInRun: { title: string; url: string }[] = [];

  if (!dryRun) {
    await exec(
      db,
      `INSERT INTO news_runs (id, started_at, status, sources_run, items_found, items_new, items_duplicate, items_queued)
       VALUES (?, ?, 'running', 0, 0, 0, 0, 0)`,
      [runId, startedAt],
    );
  }

  const results: SourceRunResult[] = [];
  let totalFound = 0;
  let totalNew = 0;
  let totalDuplicate = 0;

  for (const source of sources) {
    if (options.limit && results.length >= options.limit) break;
    const result: SourceRunResult = {
      slug: source.slug,
      name: source.name,
      status: 'failed',
      httpStatus: null,
      itemsFound: 0,
      itemsNew: 0,
      itemsDuplicate: 0,
      itemsQueued: 0,
      error: null,
    };
    try {
      const { items, httpStatus } = await fetchFeed(source, fetchImpl);
      result.status = 'ok';
      result.httpStatus = httpStatus;
      const cutoff = now.getTime() - maxAgeDays * 86_400_000;
      const fresh = items
        .filter((item) => !item.publishedAt || new Date(item.publishedAt).getTime() >= cutoff)
        .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
        .slice(0, perSource);
      result.itemsFound = fresh.length;

      for (const item of fresh) {
        const canonical = normaliseUrl(item.url);
        const existingUrl = recent.find((row) => row.canonical_url === canonical);
        if (existingUrl) {
          result.itemsDuplicate += 1;
          continue;
        }
        const seen = seenInRun.find((row) => row.url === canonical);
        if (seen) {
          result.itemsDuplicate += 1;
          continue;
        }
        const nearDuplicate =
          recent.find(
            (row) =>
              row.source_slug !== source.slug &&
              (row.title === item.title || similarity(row.title, item.title) >= DUPLICATE_THRESHOLD),
          ) ?? null;
        const inRunDuplicate =
          seenInRun.find((row) => similarity(row.title, item.title) >= DUPLICATE_THRESHOLD) ?? null;
        if (nearDuplicate || inRunDuplicate) {
          result.itemsDuplicate += 1;
          continue;
        }

        const product = matchProduct(`${item.title}. ${item.summary}`, refs);
        const division = chooseDivision(item.title, item.summary, product, source.kind === 'atom' ? 'atom' : 'rss');
        const related = [
          ...recent.filter((row) => similarity(row.title, item.title) >= RELATED_THRESHOLD),
          ...seenInRun
            .filter((row) => similarity(row.title, item.title) >= RELATED_THRESHOLD)
            .map((row) => ({ title: row.title, canonical_url: row.url, source_slug: '', published_at: null })),
        ].slice(0, 5);

        seenInRun.push({ title: item.title, url: canonical });
        result.itemsNew += 1;
        totalNew += 1;

        if (dryRun) continue;

        const itemId = crypto.randomUUID();
        const fetchedAt = new Date().toISOString();
        try {
          await exec(
            db,
            `INSERT INTO news_items
              (id, url, canonical_url, title, summary, source_slug, source_name, published_at, fetched_at,
               division, dedupe_key, title_hash, status, product_slug, article_id, raw_meta, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, NULL, ?, ?)`,
            [
              itemId,
              item.url.slice(0, 800),
              canonical.slice(0, 800),
              item.title.slice(0, 300),
              item.summary.slice(0, 2000),
              source.slug,
              source.name,
              item.publishedAt,
              fetchedAt,
              division,
              canonical,
              titleHash(item.title),
              product?.slug ?? null,
              JSON.stringify({
                feed_url: source.feed_url,
                reliability: source.reliability,
                related: related.map((row) => ({ title: row.title, url: row.canonical_url, source: row.source_slug })),
                parse: source.kind,
              }),
              fetchedAt,
            ],
          );
          result.itemsQueued += 1;
        } catch (error) {
          const message = String((error as Error)?.message ?? error).toLowerCase();
          if (message.includes('unique')) {
            result.itemsDuplicate += 1;
            result.itemsNew -= 1;
            totalNew -= 1;
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      result.status = 'failed';
      result.error = String((error as Error)?.message ?? error);
    }

    totalFound += result.itemsFound;
    totalDuplicate += result.itemsDuplicate;
    results.push(result);

    if (!dryRun) {
      const nowIsoValue = new Date().toISOString();
      await exec(
        db,
        `UPDATE news_sources
            SET last_fetch_at = ?, last_status = ?, last_http = ?, last_error = ?,
                consecutive_failures = CASE WHEN ? = 'ok' THEN 0 ELSE consecutive_failures + 1 END,
                items_total = items_total + ?
          WHERE slug = ?`,
        [
          nowIsoValue,
          result.status,
          result.httpStatus,
          result.error,
          result.status,
          result.itemsQueued,
          source.slug,
        ],
      );
    }
    if (sources.indexOf(source) < sources.length - 1) await sleep(delayMs);
  }

  const finishedAt = new Date().toISOString();
  const status: NewsroomRunResult['status'] =
    results.length === 0 || results.every((row) => row.status === 'failed')
      ? 'failed'
      : results.some((row) => row.status === 'failed')
        ? 'completed_with_failures'
        : 'complete';

  if (!dryRun) {
    await exec(
      db,
      `UPDATE news_runs SET finished_at = ?, status = ?, sources_run = ?, items_found = ?, items_new = ?,
              items_duplicate = ?, items_queued = ?, detail = ? WHERE id = ?`,
      [
        finishedAt,
        status,
        results.length,
        totalFound,
        totalNew,
        totalDuplicate,
        results.reduce((sum, row) => sum + row.itemsQueued, 0),
        JSON.stringify({ sources: results.map((row) => ({ slug: row.slug, status: row.status, error: row.error })) }).slice(0, 8000),
        runId,
      ],
    );
  }

  return {
    id: runId,
    startedAt,
    finishedAt,
    dryRun,
    status,
    sourcesRun: results.length,
    itemsFound: totalFound,
    itemsNew: totalNew,
    itemsDuplicate: totalDuplicate,
    itemsQueued: results.reduce((sum, row) => sum + row.itemsQueued, 0),
    sources: results,
  };
}

// ---------------------------------------------------------------------------
// Draft building
// ---------------------------------------------------------------------------

export interface NewsItemRow {
  id: string;
  url: string;
  canonical_url: string;
  title: string;
  summary: string | null;
  source_slug: string;
  source_name: string;
  published_at: string | null;
  fetched_at: string;
  division: string;
  dedupe_key: string;
  title_hash: string;
  status: string;
  product_slug: string | null;
  article_id: string | null;
  raw_meta: string | null;
  created_at: string;
}

interface RelatedSource {
  title: string;
  url: string;
  source: string;
}

function parseRelated(rawMeta: string | null): RelatedSource[] {
  if (!rawMeta) return [];
  try {
    const parsed = JSON.parse(rawMeta) as { related?: unknown };
    if (!Array.isArray(parsed.related)) return [];
    return parsed.related.filter((entry): entry is RelatedSource => {
      if (!entry || typeof entry !== 'object') return false;
      const candidate = entry as Record<string, unknown>;
      return typeof candidate.title === 'string' && typeof candidate.url === 'string';
    });
  } catch {
    return [];
  }
}

export function sentenceSummary(summary: string | null): string {
  const text = (summary ?? '').trim();
  if (!text) return '';
  const cut = text.slice(0, 700);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return lastStop > 180 ? cut.slice(0, lastStop + 1) : `${cut.replace(/[.。]$/, '')}.`;
}

function formatSourceDate(value: string | null): string {
  if (!value) return 'date not given in the feed';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'date not given in the feed';
  return date.toISOString().slice(0, 10);
}

export interface DraftBodyInput {
  item: Pick<NewsItemRow, 'title' | 'summary' | 'source_name' | 'url' | 'published_at' | 'division'>;
  product: { slug: string; name: string } | null;
  related: RelatedSource[];
}

/**
 * Build an evidence-grounded draft body.
 *
 * Rules: no invented numbers, quotes, benchmarks or reactions. The only factual
 * sentences come from the feed's own summary, attributed to the source, or name
 * the product record we already hold. If the feed has no summary, the body says
 * so and asks the editor for reporting instead of padding.
 */
export function buildDraftBody(input: DraftBodyInput): string {
  const summary = sentenceSummary(input.item.summary);
  const guidance = DIVISION_GUIDANCE[(input.item.division as Division) ?? 'daily_rot'] ?? DIVISION_GUIDANCE.daily_rot;
  const lines: string[] = [];
  lines.push(`> ${guidance.draftNote}`);
  lines.push('');
  lines.push('## What happened');
  lines.push('');
  if (summary) {
    lines.push(
      `According to [${input.item.source_name}](${input.item.url}), published ${formatSourceDate(input.item.published_at)}: ${summary}`,
    );
  } else {
    lines.push(
      `${input.item.source_name} published a story titled \u201c${input.item.title}\u201d on ${formatSourceDate(input.item.published_at)}, but the feed carried no summary text. The editor needs to read the source and write the report; nothing has been inferred.`,
    );
  }
  lines.push('');
  lines.push('## Why it matters');
  lines.push('');
  if (input.product) {
    lines.push(
      `The story matches our product record for [${input.product.name}](/product/${input.product.slug}). That page holds the specifications, price and any independent reviews we have verified.`,
    );
  } else {
    lines.push(
      'The story does not match a product record we hold. The editor decides whether it belongs in this division, and links a product or a comparison if one exists.',
    );
  }
  if (input.item.division === 'deep_fried') {
    lines.push('');
    lines.push('This item is filed for Deep Fried: the claim needs measurement or a document trail before it can stand.');
  }
  lines.push('');
  lines.push('## Sources');
  lines.push('');
  lines.push(`- ${input.item.source_name}, ${formatSourceDate(input.item.published_at)}: ${input.item.url}`);
  for (const related of input.related.slice(0, 4)) {
    const label = related.source ? `${related.source}` : 'Related coverage';
    lines.push(`- ${label}: ${related.url}`);
  }
  if (input.related.length > 0) {
    lines.push('');
    lines.push(
      'The related items above cover the same story. Compare them: if two sources disagree on a number or a date, report the conflict rather than picking one.',
    );
  }
  lines.push('');
  lines.push(`_Required before publication: ${guidance.required.join('; ')}._`);
  lines.push('');
  lines.push('_The research desk wrote the scaffolding. A person writes the argument, then signs it off._');
  return lines.join('\n');
}

function uniqueSlugBase(title: string, publishedAt: string | null): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64)
    .replace(/-+$/, '');
  const date = (publishedAt ?? new Date().toISOString()).slice(0, 10);
  return `${base || 'newsroom-draft'}-${date}`;
}

async function availableSlug(db: D1Database, base: string): Promise<string> {
  let candidate = base;
  for (let i = 2; i < 40; i++) {
    const taken = await one<{ id: string }>(db, 'SELECT id FROM articles WHERE slug = ?', [candidate]);
    if (!taken) return candidate;
    candidate = `${base}-${i}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export interface DraftCreated {
  itemId: string;
  articleId: string | null;
  slug: string;
  title: string;
  division: string;
  productSlug: string | null;
  sources: string[];
  dryRun: boolean;
  /** Suggested angle recorded by the voice stage. The editor may replace it. */
  angle?: string;
}

export interface BuildDraftsOptions {
  limit?: number;
  dryRun?: boolean;
  now?: Date;
  /**
   * Ignore leads older than this many days so automation drafts current stories,
   * not a backlog of stale volume. Default 21 days.
   */
  maxAgeDays?: number;
  /**
   * Prefer relevance-ranked discovery leads (highest stored relevance first)
   * and put unranked mainstream leads after them. Default true. Quality comes
   * before volume; a draft is still never published automatically.
   */
  qualityFirst?: boolean;
}

/** Turn stored news items into draft articles. Nothing is published. */
export async function buildDrafts(db: D1Database, options: BuildDraftsOptions = {}): Promise<DraftCreated[]> {
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? true;
  const limit = Math.min(Math.max(options.limit ?? 10, 1), 50);
  const maxAgeDays = Math.min(Math.max(options.maxAgeDays ?? 21, 1), 120);
  const qualityFirst = options.qualityFirst ?? true;
  const cutoff = new Date(now.getTime() - maxAgeDays * 86_400_000).toISOString();
  await ensureNewsroomSchema(db);

  let items: NewsItemRow[];
  if (qualityFirst) {
    try {
      items = await all<NewsItemRow>(
        db,
        `SELECT * FROM news_items
          WHERE status = 'new' AND COALESCE(published_at, fetched_at) >= ?
          ORDER BY CASE WHEN relevance IS NULL THEN 1 ELSE 0 END ASC,
                   COALESCE(relevance, 0) DESC,
                   COALESCE(published_at, fetched_at) DESC
          LIMIT ?`,
        [cutoff, limit],
      );
    } catch {
      // Older databases may not have the discovery columns yet.
      items = await all<NewsItemRow>(
        db,
        `SELECT * FROM news_items
          WHERE status = 'new' AND COALESCE(published_at, fetched_at) >= ?
          ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ?`,
        [cutoff, limit],
      );
    }
  } else {
    items = await all<NewsItemRow>(
      db,
      `SELECT * FROM news_items
        WHERE status = 'new' AND COALESCE(published_at, fetched_at) >= ?
        ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ?`,
      [cutoff, limit],
    );
  }
  const products = await all<{ id: string; slug: string; name: string }>(db, 'SELECT id, slug, name FROM products WHERE is_demo = 0');
  const productBySlug = new Map(products.map((row) => [row.slug, row]));
  const created: DraftCreated[] = [];

  for (const item of items) {
    const product = item.product_slug ? productBySlug.get(item.product_slug) ?? null : null;
    const related = parseRelated(item.raw_meta);
    const body = buildDraftBody({
      item: {
        title: item.title,
        summary: item.summary,
        source_name: item.source_name,
        url: item.url,
        published_at: item.published_at,
        division: item.division,
      },
      product,
      related,
    });
    const slugBase = uniqueSlugBase(item.title, item.published_at);
    const slug = dryRun ? slugBase : await availableSlug(db, slugBase);
    const sources = [item.url, ...related.map((row) => row.url)];
    if (dryRun) {
      created.push({
        itemId: item.id,
        articleId: null,
        slug,
        title: item.title,
        division: item.division,
        productSlug: product?.slug ?? null,
        sources,
        dryRun: true,
      });
      continue;
    }

    const articleId = crypto.randomUUID();
    const timestamp = now.toISOString();
    const dekSource = sentenceSummary(item.summary) || item.title;
    await exec(
      db,
      `INSERT INTO articles
        (id, slug, title, dek, body_md, division, format, author_name, author_role, status,
         hero_note, seo_title, seo_description, featured, sponsored, ai_assisted,
         correction_note, published_at, scheduled_for, created_at, updated_at, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 'news', 'The Rotten Potato Newsroom',
               'Automated research desk, human-edited', 'draft', ?, ?, ?, 0, 0, 1,
               NULL, NULL, NULL, ?, ?, 0)`,
      [
        articleId,
        slug,
        item.title.slice(0, 240),
        dekSource.slice(0, 300),
        body,
        item.division,
        `Draft from ${item.source_name}. Human reporting required before publication.`,
        item.title.slice(0, 70),
        dekSource.slice(0, 160),
        timestamp,
        timestamp,
      ],
    );

    if (product) {
      // article_products keys on the product's row id, not its slug.
      await exec(db, 'INSERT OR IGNORE INTO article_products (article_id, product_id) VALUES (?, ?)', [
        articleId,
        product.id,
      ]);
    }
    for (const tag of [item.division, item.source_slug, 'newsroom']) {
      const clean = tag.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40);
      if (clean) await exec(db, 'INSERT OR IGNORE INTO article_tags (article_id, tag) VALUES (?, ?)', [articleId, clean]);
    }
    // Brand voice stage. It refines our own scaffolding and then checks the
    // whole body against the evidence. It edits no quotation and no number, so
    // it cannot introduce a claim the source did not make.
    const angle = suggestAngle({ title: item.title, summary: item.summary, division: item.division as Division });
    const refinement = refineHouseText(body, item.division as Division);
    if (refinement.changes.length > 0) {
      await exec(db, 'UPDATE articles SET body_md = ? WHERE id = ?', [refinement.body, articleId]);
    }
    const assessment = assessArticle({
      title: item.title,
      dek: dekSource,
      body: refinement.body,
      division: item.division as Division,
      angle: angle.angle,
      sources,
      evidence: [item.summary ?? '', ...related.map((row) => row.source ?? '')].join('\n'),
    });
    await recordVoice(db, articleId, assessment, {
      angle: angle.angle,
      angleNote: angle.note,
      status: assessment.ok ? 'pending' : 'flagged',
      stage: 'voice_refinement',
      factCheck: 'unchecked',
    });

    await exec(db, "UPDATE news_items SET status = 'used', article_id = ? WHERE id = ?", [articleId, item.id]);

    created.push({
      itemId: item.id,
      articleId,
      slug,
      title: item.title,
      division: item.division,
      productSlug: product?.slug ?? null,
      sources,
      dryRun: false,
      angle: angle.angle,
    });
  }

  return created;
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

export interface NewsroomStatus {
  items: { total: number; new: number; used: number; duplicate: number; rejected: number };
  byDivision: Record<string, number>;
  bySource: { source: string; items: number; newItems: number }[];
  drafts: number;
  latestRun: {
    id: string;
    started_at: string;
    finished_at: string | null;
    status: string;
    sources_run: number;
    items_found: number;
    items_new: number;
    items_duplicate: number;
    items_queued: number;
  } | null;
  sources: { slug: string; enabled: number; last_status: string | null; last_http: number | null; last_fetch_at: string | null }[];
}

export async function newsroomStatus(db: D1Database): Promise<NewsroomStatus> {
  await ensureNewsroomSchema(db);
  const total = await scalar(db, 'SELECT COUNT(*) AS c FROM news_items');
  const status = async (value: string) => scalar(db, 'SELECT COUNT(*) AS c FROM news_items WHERE status = ?', [value]);
  const byDivisionRows = await all<{ division: string; c: number }>(
    db,
    'SELECT division, COUNT(*) AS c FROM news_items GROUP BY division ORDER BY c DESC',
  );
  const bySourceRows = await all<{ source_slug: string; total: number; new_items: number }>(
    db,
    `SELECT source_slug, COUNT(*) AS total, SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_items
       FROM news_items GROUP BY source_slug ORDER BY total DESC`,
  );
  const latestRun = await one<NonNullable<NewsroomStatus['latestRun']>>(
    db,
    'SELECT * FROM news_runs ORDER BY started_at DESC LIMIT 1',
  );
  const sourceRows = await all<{ slug: string; enabled: number; last_status: string | null; last_http: number | null; last_fetch_at: string | null }>(
    db,
    'SELECT slug, enabled, last_status, last_http, last_fetch_at FROM news_sources ORDER BY name',
  );
  return {
    items: {
      total,
      new: await status('new'),
      used: await status('used'),
      duplicate: await status('duplicate'),
      rejected: await status('rejected'),
    },
    byDivision: Object.fromEntries(byDivisionRows.map((row) => [row.division, Number(row.c)])),
    bySource: bySourceRows.map((row) => ({
      source: row.source_slug,
      items: Number(row.total),
      newItems: Number(row.new_items ?? 0),
    })),
    drafts: await scalar(db, "SELECT COUNT(*) AS c FROM articles WHERE status = 'draft' AND author_name = 'The Rotten Potato Newsroom'"),
    latestRun,
    sources: sourceRows,
  };
}

/** Verify every registered feed and report its HTTP status. Writes health only. */
export async function checkFeeds(
  db: D1Database,
  fetchImpl: typeof fetch = fetch,
): Promise<{ slug: string; name: string; enabled: boolean; httpStatus: number | null; items: number; error: string | null }[]> {
  await ensureNewsroomSchema(db);
  await ensureFeedRegistry(db);
  const sources = await listFeedSources(db);
  const out: { slug: string; name: string; enabled: boolean; httpStatus: number | null; items: number; error: string | null }[] = [];
  for (const source of sources) {
    // GitHub search rows are checked by scripts/discover.ts, not with a feed fetch.
    if (source.kind !== 'rss' && source.kind !== 'atom') continue;
    let httpStatus: number | null = null;
    let items = 0;
    let error: string | null = null;
    try {
      const result = await fetchFeed(source, fetchImpl);
      httpStatus = result.httpStatus;
      items = result.items.length;
    } catch (caught) {
      error = String((caught as Error)?.message ?? caught);
    }
    out.push({ slug: source.slug, name: source.name, enabled: source.enabled === 1, httpStatus, items, error });
    await exec(
      db,
      `UPDATE news_sources SET last_fetch_at = ?, last_status = ?, last_http = ?, last_error = ? WHERE slug = ?`,
      [
        new Date().toISOString(),
        error ? 'failed' : 'ok',
        httpStatus,
        error,
        source.slug,
      ],
    );
    await sleep(120);
  }
  return out;
}
