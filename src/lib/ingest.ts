import type { D1Database } from './d1';
import { all, exec, one } from './db';
import { ensurePhase2Schema } from './schema';
import type { SourceRow } from './repo';
import { fetchWithSafeRedirects, isSafeExternalUrl, stripInvisibleChars } from './security';

/**
 * Research / ingestion pipeline.
 *
 * Design rules, enforced here:
 *  1. Fetched content is untrusted data. It is cleaned, truncated and stored.
 *     It is never interpreted as instructions, and it never triggers any action
 *     beyond a queue row for a human editor.
 *  2. Nothing is published automatically. Discovered items land in
 *     `ingestion_items` with a status that an editor must resolve.
 *  3. A source is only fetched when the operator enabled it and the registry
 *     records a permission status that allows retrieval. `link_only` and
 *     `unknown` sources are refused.
 *  4. Runs never throw. Every outcome is recorded in `ingestion_jobs` with a
 *     readable log, so the admin can see failures instead of silence.
 *  5. Incremental: sources that support ETag / Last-Modified send conditional
 *     requests, so a 304 costs nothing and creates no rows.
 */

export type SourceKind =
  | 'github_releases'
  | 'npm_package'
  | 'rss'
  | 'huggingface_models'
  | 'arxiv'
  | 'http_json'
  | 'manual';

export interface DiscoveredItem {
  externalId: string;
  title: string;
  url: string;
  publishedAt: string | null;
  summary: string | null;
  /** Optional hint from the adapter (e.g. repository or package name). */
  productHint?: string | null;
  /**
   * A version the adapter can state authoritatively (release tag, package
   * version). Never guessed from prose, so a model name like "Llama 3.3 70B"
   * cannot create a fake release row.
   */
  version?: string | null;
}

export interface Conditional {
  etag?: string | null;
  lastModified?: string | null;
}

export interface FetchContext {
  fetchImpl: typeof fetch;
  signal: AbortSignal;
  conditional?: Conditional;
}

export interface FetchResult {
  items: DiscoveredItem[];
  notModified?: boolean;
  etag?: string | null;
  lastModified?: string | null;
}

export interface SourceAdapter {
  id: SourceKind;
  label: string;
  /** Some adapters work with default parameters and no configured endpoint. */
  needsEndpoint?: boolean;
  fetchItems(source: ResearchSource, context: FetchContext): Promise<FetchResult>;
}

/** A source row plus the phase 2 health columns. */
export type ResearchSource = SourceRow & {
  consecutive_failures?: number;
  next_run_at?: string | null;
  last_error?: string | null;
  last_item_count?: number;
};

export const MAX_ITEMS_PER_RUN = 25;
export const FETCH_TIMEOUT_MS = 15_000;
export const USER_AGENT =
  'TheRottenPotatoResearchBot/0.2 (+https://therottenpotato.com/data-sources; contact: research@therottenpotato.com)';

/** Permission statuses that permit automated retrieval. */
export const FETCH_PERMITTED = new Set(['permitted', 'api_terms', 'rss_ok']);

/** Retry ladder, in hours, indexed by consecutive failure count. */
export const RETRY_HOURS = [1, 4, 12, 24] as const;

/** Default gap between successful runs of a source. */
export const DEFAULT_INTERVAL_HOURS = 6;

/**
 * Parse a schedule such as "30m", "6h", "1d" or "7d". Unknown values fall back
 * to the default interval rather than hammering a source.
 */
export function intervalHours(schedule: string | null | undefined, fallback = DEFAULT_INTERVAL_HOURS): number {
  if (!schedule) return fallback;
  const match = /^(\d+)\s*(m|h|d)$/i.exec(schedule.trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = (match[2] as string).toLowerCase();
  const hours = unit === 'm' ? amount / 60 : unit === 'd' ? amount * 24 : amount;
  return Math.min(24 * 30, Math.max(1 / 60, hours));
}

export function nextRunIso(now: Date, schedule: string | null | undefined): string {
  return new Date(now.getTime() + intervalHours(schedule) * 3_600_000).toISOString();
}

export interface RunOptions {
  dryRun?: boolean;
  triggeredBy?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  /** Recorded on the job for observability; the scheduler enforces the budget. */
  budgetMs?: number;
}

export interface RunResult {
  jobId: string;
  status: 'success' | 'partial' | 'failed' | 'skipped' | 'queued' | 'running';
  sourceSlug: string;
  itemsFound: number;
  itemsCreated: number;
  itemsUpdated: number;
  itemsLinked: number;
  itemsSkipped: number;
  versionsCreated: number;
  notModified: boolean;
  adapter: string | null;
  error: string | null;
  log: string;
}

// ---------------------------------------------------------------------------
// Content cleaning
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
  '#8217': '\u2019',
  '#8216': '\u2018',
  '#8220': '\u201c',
  '#8221': '\u201d',
  '#8211': '\u2013',
  '#8212': '\u2014',
};

export function decodeEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, code: string) => {
      const value = Number(code);
      return Number.isFinite(value) && value > 0 && value < 0x10ffff ? String.fromCodePoint(value) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => {
      const value = Number.parseInt(code, 16);
      return Number.isFinite(value) && value > 0 && value < 0x10ffff ? String.fromCodePoint(value) : '';
    })
    .replace(/&([a-zA-Z#0-9]+);/g, (match, name: string) => ENTITIES[name] ?? match);
}

/** Remove markup and collapse whitespace. Keeps no HTML at all. */
export function stripHtml(input: string | null | undefined): string {
  if (!input) return '';
  // Decode first: feeds often double-encode markup, and an escaped tag must be
  // removed rather than stored as text that looks like markup.
  const decoded = decodeEntities(input);
  const withoutScripts = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const withoutTags = withoutScripts.replace(/<[^>]*>/g, ' ');
  return stripInvisibleChars(decodeEntities(withoutTags));
}

export function cleanSummary(input: string | null | undefined, limit = 280): string | null {
  const text = stripHtml(input);
  if (!text) return null;
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function safeUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!isSafeExternalUrl(url.toString())) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function isoOrNull(input: string | null | undefined): string | null {
  if (!input) return null;
  const date = new Date(input);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Strip a leading "v" from a release tag: v1.2.3 -> 1.2.3 */
export function normaliseVersion(tag: string | null | undefined): string | null {
  if (!tag) return null;
  const value = tag.trim().replace(/^[vV]/, '');
  return /^[0-9][0-9A-Za-z.+_-]{0,40}$/.test(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Conditional HTTP
// ---------------------------------------------------------------------------

interface HttpOutcome {
  response: Response;
  notModified: boolean;
  etag: string | null;
  lastModified: string | null;
}

async function httpGet(
  url: string,
  options: {
    fetchImpl: typeof fetch;
    signal: AbortSignal;
    conditional?: Conditional;
    accept?: string;
    extraHeaders?: Record<string, string>;
  },
): Promise<HttpOutcome> {
  const headers: Record<string, string> = {
    'user-agent': USER_AGENT,
    ...(options.accept ? { accept: options.accept } : {}),
    ...(options.extraHeaders ?? {}),
  };
  if (options.conditional?.etag) headers['if-none-match'] = options.conditional.etag;
  if (options.conditional?.lastModified) headers['if-modified-since'] = options.conditional.lastModified;
  // Defence in depth: refuse loopback, private-network and non-web URLs even if
  // a source row was edited directly in the database. Every redirect hop is
  // re-validated before it is followed (see fetchWithSafeRedirects).
  if (!isSafeExternalUrl(url)) throw new Error('Refusing to fetch a non-public or non-web URL.');
  const response = await fetchWithSafeRedirects(url, { signal: options.signal, headers }, { fetchImpl: options.fetchImpl, httpsOnly: url.startsWith('https://') });
  return {
    response,
    notModified: response.status === 304,
    etag: response.headers.get('etag'),
    lastModified: response.headers.get('last-modified'),
  };
}

// ---------------------------------------------------------------------------
// Adapters
// ---------------------------------------------------------------------------

export const githubReleases: SourceAdapter = {
  id: 'github_releases',
  label: 'GitHub releases',
  async fetchItems(source, { fetchImpl, signal, conditional }) {
    const repo = (source.endpoint ?? '').trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
      throw new Error('source endpoint must be "owner/repo"');
    }
    const url = `https://api.github.com/repos/${repo}/releases?per_page=${MAX_ITEMS_PER_RUN}`;
    const outcome = await httpGet(url, {
      fetchImpl,
      signal,
      conditional,
      accept: 'application/vnd.github+json',
      extraHeaders: { 'x-github-api-version': '2022-11-28' },
    });
    if (outcome.notModified) {
      return {
        items: [],
        notModified: true,
        etag: outcome.etag ?? conditional?.etag ?? null,
        lastModified: outcome.lastModified ?? conditional?.lastModified ?? null,
      };
    }
    if (!outcome.response.ok) throw new Error(`HTTP ${outcome.response.status} from ${url}`);
    const data = (await outcome.response.json()) as unknown;
    if (!Array.isArray(data)) throw new Error('unexpected GitHub response');
    const items = data
      .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
      .map((entry) => {
        const tag = typeof entry.tag_name === 'string' ? entry.tag_name : null;
        return {
          externalId: String(entry.id ?? tag ?? ''),
          title: `${repo} ${tag ?? String(entry.name ?? 'release')}`.trim(),
          url:
            safeUrl(typeof entry.html_url === 'string' ? entry.html_url : null) ??
            `https://github.com/${repo}/releases`,
          publishedAt: isoOrNull(typeof entry.published_at === 'string' ? entry.published_at : null),
          summary: cleanSummary(typeof entry.body === 'string' ? entry.body : null),
          productHint: repo,
          version: normaliseVersion(tag),
        } satisfies DiscoveredItem;
      })
      .filter((item) => item.externalId !== '');
    return { items, etag: outcome.etag, lastModified: outcome.lastModified };
  },
};

export const npmPackage: SourceAdapter = {
  id: 'npm_package',
  label: 'npm package releases',
  async fetchItems(source, { fetchImpl, signal, conditional }) {
    const pkg = (source.endpoint ?? '').trim();
    if (!/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(pkg)) throw new Error('source endpoint must be a package name');
    const url = `https://registry.npmjs.org/${encodeURIComponent(pkg).replace('%40', '@')}`;
    const outcome = await httpGet(url, { fetchImpl, signal, conditional, accept: 'application/json' });
    if (outcome.notModified) {
      return { items: [], notModified: true, etag: outcome.etag ?? conditional?.etag ?? null };
    }
    if (!outcome.response.ok) throw new Error(`HTTP ${outcome.response.status} from ${url}`);
    const data = (await outcome.response.json()) as { time?: Record<string, string> };
    const times = data.time ?? {};
    const versions = Object.entries(times)
      .filter(([version]) => version !== 'created' && version !== 'modified')
      .sort((a, b) => new Date(b[1]).getTime() - new Date(a[1]).getTime())
      .slice(0, 10);
    const items = versions.map(
      ([version, published]) =>
        ({
          externalId: `${pkg}@${version}`,
          title: `${pkg} ${version}`,
          url: `https://www.npmjs.com/package/${pkg}/v/${version}`,
          publishedAt: isoOrNull(published),
          summary: null,
          productHint: pkg,
          version: normaliseVersion(version),
        }) satisfies DiscoveredItem,
    );
    return { items, etag: outcome.etag, lastModified: outcome.lastModified };
  },
};

export const rssFeed: SourceAdapter = {
  id: 'rss',
  label: 'RSS / Atom feed',
  async fetchItems(source, { fetchImpl, signal, conditional }) {
    const endpoint = safeUrl(source.endpoint);
    if (!endpoint || !isSafeExternalUrl(endpoint)) {
      throw new Error('source endpoint must be an absolute public http(s) URL');
    }
    const outcome = await httpGet(endpoint, {
      fetchImpl,
      signal,
      conditional,
      accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
    });
    if (outcome.notModified) {
      return {
        items: [],
        notModified: true,
        etag: outcome.etag ?? conditional?.etag ?? null,
        lastModified: outcome.lastModified ?? conditional?.lastModified ?? null,
      };
    }
    if (!outcome.response.ok) throw new Error(`HTTP ${outcome.response.status} from ${endpoint}`);
    const xml = await outcome.response.text();
    return {
      items: parseRss(xml),
      etag: outcome.etag,
      lastModified: outcome.lastModified,
    };
  },
};

export const huggingFaceModels: SourceAdapter = {
  id: 'huggingface_models',
  label: 'Hugging Face model list',
  needsEndpoint: false,
  async fetchItems(source, { fetchImpl, signal, conditional }) {
    const url = new URL('https://huggingface.co/api/models');
    url.searchParams.set('sort', 'lastModified');
    url.searchParams.set('direction', '-1');
    url.searchParams.set('limit', String(MAX_ITEMS_PER_RUN));
    if (source.endpoint && source.endpoint.trim()) url.searchParams.set('search', source.endpoint.trim());
    const outcome = await httpGet(url.toString(), {
      fetchImpl,
      signal,
      conditional,
      accept: 'application/json',
    });
    if (outcome.notModified) {
      return { items: [], notModified: true, etag: outcome.etag ?? conditional?.etag ?? null };
    }
    if (!outcome.response.ok) throw new Error(`HTTP ${outcome.response.status} from ${url.toString()}`);
    const data = (await outcome.response.json()) as unknown;
    if (!Array.isArray(data)) throw new Error('unexpected Hugging Face response');
    const items: DiscoveredItem[] = [];
    for (const entry of data) {
      if (typeof entry !== 'object' || entry === null) continue;
      const record = entry as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id : typeof record.modelId === 'string' ? record.modelId : null;
      if (!id) continue;
      const facts = [
        typeof record.pipeline_tag === 'string' ? `pipeline ${record.pipeline_tag}` : null,
        typeof record.downloads === 'number' ? `${record.downloads} downloads` : null,
        typeof record.likes === 'number' ? `${record.likes} likes` : null,
      ].filter((value): value is string => Boolean(value));
      items.push({
        externalId: `hf:${id}`,
        title: `Model card: ${id}`,
        url: `https://huggingface.co/${id}`,
        publishedAt: isoOrNull(typeof record.lastModified === 'string' ? record.lastModified : null),
        summary: cleanSummary(
          facts.length > 0 ? `Publisher metadata at last check: ${facts.join('; ')}.` : 'Publisher metadata only.',
          280,
        ),
        productHint: id.split('/').pop() ?? id,
        version: null,
      });
    }
    return { items, etag: outcome.etag, lastModified: outcome.lastModified };
  },
};

export const arxivPapers: SourceAdapter = {
  id: 'arxiv',
  label: 'arXiv Atom API',
  needsEndpoint: false,
  async fetchItems(source, { fetchImpl, signal, conditional }) {
    const query = (source.endpoint ?? '').trim() || 'cat:cs.AI';
    const url =
      `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(query)}` +
      `&sortBy=submittedDate&sortOrder=descending&max_results=${MAX_ITEMS_PER_RUN}`;
    const outcome = await httpGet(url, {
      fetchImpl,
      signal,
      conditional,
      accept: 'application/atom+xml, application/xml;q=0.9',
    });
    if (outcome.notModified) {
      return { items: [], notModified: true, etag: outcome.etag ?? conditional?.etag ?? null };
    }
    if (!outcome.response.ok) throw new Error(`HTTP ${outcome.response.status} from arXiv`);
    const xml = await outcome.response.text();
    return { items: parseArxiv(xml), etag: outcome.etag, lastModified: outcome.lastModified };
  },
};

export const httpJson: SourceAdapter = {
  id: 'http_json',
  label: 'Public JSON endpoint',
  async fetchItems(source, { fetchImpl, signal, conditional }) {
    const endpoint = safeUrl(source.endpoint);
    if (!endpoint || !endpoint.startsWith('https://') || !isSafeExternalUrl(endpoint, { httpsOnly: true })) {
      throw new Error('http_json endpoint must be a public https URL');
    }
    const outcome = await httpGet(endpoint, { fetchImpl, signal, conditional, accept: 'application/json' });
    if (outcome.notModified) {
      return { items: [], notModified: true, etag: outcome.etag ?? conditional?.etag ?? null };
    }
    if (!outcome.response.ok) throw new Error(`HTTP ${outcome.response.status} from ${endpoint}`);
    const data = (await outcome.response.json()) as unknown;
    const rows = Array.isArray(data)
      ? data
      : Array.isArray((data as { items?: unknown }).items)
        ? ((data as { items: unknown[] }).items as unknown[])
        : Array.isArray((data as { data?: unknown }).data)
          ? ((data as { data: unknown[] }).data as unknown[])
          : null;
    if (!rows) throw new Error('unexpected JSON shape: expected an array, or an object with items[]/data[]');
    const items: DiscoveredItem[] = [];
    for (const entry of rows) {
      if (typeof entry !== 'object' || entry === null) continue;
      const record = entry as Record<string, unknown>;
      const title = typeof record.title === 'string' ? stripHtml(record.title).slice(0, 300) : '';
      const link = safeUrl(typeof record.url === 'string' ? record.url : typeof record.link === 'string' ? record.link : null);
      if (!title || !link) continue;
      items.push({
        externalId: String(record.id ?? link).slice(0, 200),
        title,
        url: link,
        publishedAt: isoOrNull(
          typeof record.date === 'string'
            ? record.date
            : typeof record.published === 'string'
              ? record.published
              : null,
        ),
        summary: cleanSummary(
          typeof record.summary === 'string'
            ? record.summary
            : typeof record.description === 'string'
              ? record.description
              : null,
        ),
        productHint: null,
        version: null,
      });
    }
    return { items, etag: outcome.etag, lastModified: outcome.lastModified };
  },
};

export function parseRss(xml: string): DiscoveredItem[] {
  const items: DiscoveredItem[] = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const entryBlocks = xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  for (const block of [...blocks, ...entryBlocks]) {
    const title = extractTag(block, 'title');
    const link =
      extractTag(block, 'link') ??
      /<link[^>]*href=["']([^"']+)["']/i.exec(block)?.[1] ??
      null;
    if (!title || !link) continue;
    const guid = extractTag(block, 'guid') ?? extractTag(block, 'id') ?? link;
    items.push({
      externalId: stripHtml(guid).slice(0, 200),
      title: stripHtml(title).slice(0, 300),
      url: safeUrl(decodeEntities(link)) ?? '',
      publishedAt: isoOrNull(
        extractTag(block, 'pubDate') ?? extractTag(block, 'published') ?? extractTag(block, 'updated'),
      ),
      summary: cleanSummary(
        extractTag(block, 'description') ?? extractTag(block, 'summary') ?? extractTag(block, 'content'),
      ),
      productHint: null,
      version: null,
    });
  }
  return items.filter((item) => item.url !== '');
}

/** arXiv Atom entries: normalise ids and prefer https abs links. */
export function parseArxiv(xml: string): DiscoveredItem[] {
  return parseRss(xml).map((item) => {
    const httpsUrl = item.url.replace(/^http:\/\//i, 'https://');
    const idMatch = /arxiv\.org\/abs\/([^/?#]+)/i.exec(httpsUrl);
    const id = idMatch?.[1] ?? item.externalId;
    return {
      ...item,
      externalId: `arxiv:${id}`,
      url: httpsUrl,
      summary: item.summary ? `Preprint abstract: ${item.summary}`.slice(0, 280) : null,
    };
  });
}

function extractTag(block: string, tag: string): string | null {
  const cdata = new RegExp(
    `<${tag}[^>]*>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*</${tag}>`,
    'i',
  ).exec(block);
  if (cdata?.[1]) return cdata[1].trim();
  const plain = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(block);
  if (plain?.[1]) return plain[1].trim();
  return null;
}

export const ADAPTERS: Record<string, SourceAdapter> = {
  github_releases: githubReleases,
  npm_package: npmPackage,
  rss: rssFeed,
  huggingface_models: huggingFaceModels,
  arxiv: arxivPapers,
  http_json: httpJson,
};

export function adapterFor(source: ResearchSource): SourceAdapter | null {
  return ADAPTERS[source.kind] ?? null;
}

// ---------------------------------------------------------------------------
// Product matching
// ---------------------------------------------------------------------------

export interface ProductKey {
  id?: string;
  slug: string;
  name: string;
  family: string | null;
}

function normaliseForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchProduct(title: string, products: ProductKey[]): ProductKey | null {
  // Normalise punctuation so "acme/tool" matches "Acme Tool" without turning
  // short names into accidental substring hits.
  const haystack = ` ${normaliseForMatch(title)} `;
  let best: ProductKey | null = null;
  let bestLength = 0;
  for (const product of products) {
    const candidates = [product.name, product.family].filter(
      (value): value is string => typeof value === 'string' && value.trim().length >= 3,
    );
    for (const candidate of candidates) {
      const needle = normaliseForMatch(candidate);
      if (needle.length >= 3 && haystack.includes(` ${needle} `)) {
        if (needle.length > bestLength) {
          best = product;
          bestLength = needle.length;
        }
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Cursors and health
// ---------------------------------------------------------------------------

async function loadCursor(db: D1Database, sourceId: string): Promise<Conditional | undefined> {
  const row = await one<{ cursor: string | null }>(db, 'SELECT cursor FROM ingestion_cursors WHERE source_id = ?', [
    sourceId,
  ]);
  if (!row?.cursor) return undefined;
  try {
    const parsed = JSON.parse(row.cursor) as Conditional;
    return {
      etag: typeof parsed.etag === 'string' ? parsed.etag : null,
      lastModified: typeof parsed.lastModified === 'string' ? parsed.lastModified : null,
    };
  } catch {
    return undefined;
  }
}

async function saveCursor(db: D1Database, sourceId: string, cursor: Conditional, now: string): Promise<void> {
  if (!cursor.etag && !cursor.lastModified) return;
  await exec(
    db,
    `INSERT INTO ingestion_cursors (source_id, cursor, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(source_id) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at`,
    [sourceId, JSON.stringify({ etag: cursor.etag ?? null, lastModified: cursor.lastModified ?? null }), now],
  );
}

function backoffIso(now: Date, failures: number): string {
  const hours = RETRY_HOURS[Math.min(Math.max(failures, 1) - 1, RETRY_HOURS.length - 1)] as number;
  return new Date(now.getTime() + hours * 3_600_000).toISOString();
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export async function runIngestion(
  db: D1Database,
  source: ResearchSource,
  options: RunOptions = {},
): Promise<RunResult> {
  const now = options.now ?? new Date();
  const jobId = crypto.randomUUID();
  const dryRun = options.dryRun ?? true;
  const triggeredBy = options.triggeredBy ?? 'admin';
  const log: string[] = [];
  const startedAt = now.toISOString();

  await ensurePhase2Schema(db);

  const write = (line: string) => {
    log.push(`${new Date().toISOString().slice(11, 19)} ${line}`);
  };

  await exec(
    db,
    `INSERT INTO ingestion_jobs
      (id, source_id, kind, status, dry_run, started_at, triggered_by, attempts, budget_ms)
     VALUES (?, ?, ?, 'running', ?, ?, ?, 1, ?)`,
    [jobId, source.id, source.kind, dryRun ? 1 : 0, startedAt, triggeredBy, options.budgetMs ?? null],
  );

  let adapterId: string | null = null;
  let found = 0;
  let created = 0;
  let linked = 0;
  let duplicates = 0;
  let skipped = 0;
  let versionsCreated = 0;
  let notModified = false;

  const finish = async (
    status: RunResult['status'],
    counts: { error?: string | null } = {},
  ): Promise<RunResult> => {
    const error = counts.error ?? null;
    if (error) write(`ERROR ${error}`);
    const finishedAt = new Date().toISOString();

    if (status === 'failed') {
      // Read the current count: a caller may hold a row loaded before an
      // earlier failure in the same sweep.
      const health = await one<{ consecutive_failures: number }>(
        db,
        'SELECT consecutive_failures FROM sources WHERE id = ?',
        [source.id],
      );
      const failures = Number(health?.consecutive_failures ?? source.consecutive_failures ?? 0) + 1;
      if (dryRun) {
        // A dry run is an observation. It records the failure but must not move
        // the retry schedule or count against the source.
        await exec(db, 'UPDATE sources SET last_checked_at = ?, last_status = ?, last_error = ? WHERE id = ?', [
          finishedAt,
          status,
          error,
          source.id,
        ]);
      } else {
        const nextRun = backoffIso(now, failures);
        write(`retry scheduled for ${nextRun} (consecutive failure ${failures})`);
        await exec(
          db,
          `UPDATE sources SET last_checked_at = ?, last_status = ?, consecutive_failures = ?,
                              next_run_at = ?, last_error = ? WHERE id = ?`,
          [finishedAt, status, failures, nextRun, error, source.id],
        );
      }
    } else if (status === 'success' || status === 'partial') {
      if (dryRun) {
        // A dry run must not advance the schedule.
        await exec(db, 'UPDATE sources SET last_checked_at = ?, last_status = ? WHERE id = ?', [
          finishedAt,
          status,
          source.id,
        ]);
      } else {
        const nextRun = nextRunIso(now, source.schedule);
        write(`next run scheduled for ${nextRun}`);
        await exec(
          db,
          `UPDATE sources SET last_checked_at = ?, last_status = ?, consecutive_failures = 0,
                              next_run_at = ?, last_error = NULL, last_item_count = ? WHERE id = ?`,
          [finishedAt, status, nextRun, found, source.id],
        );
      }
    } else {
      await exec(db, 'UPDATE sources SET last_checked_at = ?, last_status = ? WHERE id = ?', [
        finishedAt,
        status,
        source.id,
      ]);
    }

    const createdReported = dryRun ? 0 : created;
    await exec(
      db,
      `UPDATE ingestion_jobs
       SET status = ?, finished_at = ?, items_found = ?, items_created = ?, items_updated = ?,
           items_skipped = ?, error = ?, log = ?, adapter = ?
       WHERE id = ?`,
      [status, finishedAt, found, createdReported, duplicates, skipped, error, log.join('\n'), adapterId, jobId],
    );

    return {
      jobId,
      status,
      sourceSlug: source.slug,
      itemsFound: found,
      itemsCreated: createdReported,
      itemsUpdated: duplicates,
      itemsLinked: linked,
      itemsSkipped: skipped,
      versionsCreated,
      notModified,
      adapter: adapterId,
      error,
      log: log.join('\n'),
    };
  };

  try {
    write(`source ${source.slug} kind=${source.kind} dryRun=${dryRun}`);
    if (source.enabled !== 1) {
      write('refused: source is not enabled in the registry');
      return await finish('skipped', { error: 'source disabled' });
    }
    if (!FETCH_PERMITTED.has(source.permission_status)) {
      write(`refused: permission_status "${source.permission_status}" does not allow retrieval`);
      return await finish('skipped', { error: 'permission status does not allow retrieval' });
    }
    const adapter = adapterFor(source);
    if (!adapter) {
      write(`refused: no adapter for kind "${source.kind}"`);
      return await finish('skipped', { error: 'no adapter for source kind' });
    }
    adapterId = adapter.id;
    if ((adapter.needsEndpoint ?? true) && !source.endpoint) {
      write('refused: source has no endpoint configured');
      return await finish('skipped', { error: 'missing endpoint' });
    }

    const fetchImpl = options.fetchImpl ?? fetch;
    const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    const cursor = await loadCursor(db, source.id);
    if (cursor?.etag || cursor?.lastModified) {
      write(`conditional request: etag=${cursor.etag ? 'yes' : 'no'} lastModified=${cursor.lastModified ? 'yes' : 'no'}`);
    }

    const result = await adapter.fetchItems(source, { fetchImpl, signal, conditional: cursor });
    notModified = result.notModified ?? false;
    const discovered = result.items.slice(0, MAX_ITEMS_PER_RUN);
    skipped = Math.max(0, result.items.length - discovered.length);

    // The cursor is saved only after the items are stored (see the end of this
    // function). Saving it here would make a failed write look like "not
    // modified" on the next run, losing the release permanently.

    if (notModified) {
      write('not modified (304): no new items, no rows written');
      found = 0;
      return await finish('success');
    }

    found = discovered.length;
    write(`fetched ${found} item(s) via ${adapter.id}${skipped > 0 ? `, ${skipped} over the cap` : ''}`);

    const products = await all<ProductKey>(db, 'SELECT id, slug, name, family FROM products');
    let review = 0;

    for (const item of discovered) {
      const existing = await one<{ id: string }>(
        db,
        `SELECT ii.id FROM ingestion_items ii
         JOIN ingestion_jobs ij ON ij.id = ii.job_id
         WHERE ij.source_id = ? AND (ii.external_id = ? OR (ii.url IS NOT NULL AND ii.url = ?))
         LIMIT 1`,
        [source.id, item.externalId, item.url],
      );
      if (existing) {
        // Do not append a new row on every sweep: a feed without conditional
        // support would grow the queue without limit. Mark the existing row as
        // seen again instead, which keeps one row per discovered item.
        duplicates += 1;
        write(`duplicate (already queued): ${item.title}`);
        if (!dryRun) {
          await exec(db, 'UPDATE ingestion_items SET job_id = ?, created_at = ? WHERE id = ?', [
            jobId,
            new Date().toISOString(),
            existing.id,
          ]);
        }
        continue;
      }

      const match = matchProduct(`${item.title} ${item.productHint ?? ''}`, products);
      let status: 'new' | 'linked' | 'needs_review' = 'new';
      let note: string | null = item.summary ? item.summary.slice(0, 1000) : null;

      if (match) {
        status = 'linked';
        linked += 1;
        write(`linked to product ${match.slug}: ${item.title}`);
        note = item.version
          ? `Detected version ${item.version}${note ? `. ${note}` : ''}`.slice(0, 1000)
          : note;
      } else if (item.productHint) {
        status = 'needs_review';
        review += 1;
        write(`needs review (no product match): ${item.title}`);
      } else {
        write(`new item: ${item.title}`);
      }
      created += 1;

      if (!dryRun) {
        await exec(
          db,
          `INSERT INTO ingestion_items (id, job_id, external_id, title, url, status, product_slug, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            jobId,
            item.externalId,
            item.title.slice(0, 300),
            item.url,
            status,
            match?.slug ?? null,
            note,
            new Date().toISOString(),
          ],
        );

        if (match && item.version) {
          const productId =
            match.id ??
            (
              await one<{ id: string }>(db, 'SELECT id FROM products WHERE slug = ?', [match.slug])
            )?.id ??
            null;
          if (productId) {
            const before = await one<{ id: string }>(
              db,
              'SELECT id FROM product_versions WHERE product_id = ? AND version = ? AND source_url = ?',
              [productId, item.version, item.url],
            );
            if (!before) {
              await exec(
                db,
                `INSERT OR IGNORE INTO product_versions
                  (id, product_id, version, released_at, source_url, detected_at, source_id, notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  crypto.randomUUID(),
                  productId,
                  item.version,
                  item.publishedAt,
                  item.url,
                  new Date().toISOString(),
                  source.id,
                  `Detected by ${adapter.id} from ${source.slug}`,
                ],
              );
              versionsCreated += 1;
              write(`recorded version ${item.version} for ${match.slug}`);
            } else {
              write(`version already recorded: ${item.version} for ${match.slug}`);
            }
          }
        }
      }
    }

    write(
      `done: created=${created} duplicate=${duplicates} linked=${linked} needsReview=${review}` +
        ` versions=${versionsCreated}${dryRun ? ' (dry run: nothing queued)' : ''}`,
    );
    // Persist the conditional cursor only now that every item has been stored.
    // A failure above leaves the cursor untouched, so the next run re-fetches
    // instead of silently missing a release.
    if (!dryRun) {
      await saveCursor(db, source.id, { etag: result.etag, lastModified: result.lastModified }, startedAt);
    }

    const status: RunResult['status'] = created > 0 || duplicates > 0 || notModified ? 'success' : 'partial';
    return await finish(status);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return await finish('failed', { error: message });
  }
}

export async function runAllEnabled(db: D1Database, options: RunOptions = {}): Promise<RunResult[]> {
  await ensurePhase2Schema(db);
  const sources = await all<ResearchSource>(db, 'SELECT * FROM sources WHERE enabled = 1 ORDER BY name');
  const results: RunResult[] = [];
  for (const source of sources) {
    results.push(await runIngestion(db, source, options));
  }
  return results;
}
