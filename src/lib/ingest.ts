import type { D1Database } from './d1';
import { all, exec, one } from './db';
import type { SourceRow } from './repo';

/**
 * Research / ingestion pipeline.
 *
 * Design rules, enforced here:
 *  1. Fetched content is untrusted data. It is cleaned, truncated and stored.
 *     It is never interpreted as instructions, and it never triggers any action
 *     beyond a queue row for a human editor.
 *  2. Nothing is published automatically. Discovered items land in
 *     `ingestion_items` with a status that an editor must resolve. Automated
 *     publishing would require an explicit settings change plus a separate
 *     review path, which does not exist yet.
 *  3. A source is only fetched when the operator enabled it and the registry
 *     records a permission status that allows retrieval. `link_only` and
 *     `unknown` sources are refused.
 *  4. Runs never throw. Every outcome is recorded in `ingestion_jobs` with a
 *     readable log, so the admin can see failures instead of silence.
 */

export type SourceKind = 'github_releases' | 'npm_package' | 'rss' | 'manual';

export interface DiscoveredItem {
  externalId: string;
  title: string;
  url: string;
  publishedAt: string | null;
  summary: string | null;
  /** Optional hint from the adapter (e.g. repository or package name). */
  productHint?: string | null;
}

export interface SourceAdapter {
  id: SourceKind;
  label: string;
  fetchItems(source: SourceRow, options: { fetchImpl: typeof fetch; signal: AbortSignal }): Promise<DiscoveredItem[]>;
}

export const MAX_ITEMS_PER_RUN = 25;
export const FETCH_TIMEOUT_MS = 15_000;
export const USER_AGENT = 'TheRottenPotatoResearchBot/0.1 (+https://therottenpotato.com/data-sources; contact: research@therottenpotato.com)';

/** Permission statuses that permit automated retrieval. */
export const FETCH_PERMITTED = new Set(['permitted', 'api_terms', 'rss_ok']);

export interface RunOptions {
  dryRun?: boolean;
  triggeredBy?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
}

export interface RunResult {
  jobId: string;
  status: 'success' | 'partial' | 'failed' | 'skipped' | 'queued' | 'running';
  sourceSlug: string;
  itemsFound: number;
  itemsCreated: number;
  itemsUpdated: number;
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
  return decodeEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

export function cleanSummary(input: string | null | undefined, limit = 280): string | null {
  const text = stripHtml(input);
  if (!text) return null;
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function safeUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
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

// ---------------------------------------------------------------------------
// Adapters
// ---------------------------------------------------------------------------

async function fetchJson(url: string, init: RequestInit, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, init);
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

export const githubReleases: SourceAdapter = {
  id: 'github_releases',
  label: 'GitHub releases',
  async fetchItems(source, { fetchImpl, signal }) {
    const repo = (source.endpoint ?? '').trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
      throw new Error('source endpoint must be "owner/repo"');
    }
    const data = (await fetchJson(`https://api.github.com/repos/${repo}/releases?per_page=10`, {
      signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
    }, fetchImpl)) as unknown;
    if (!Array.isArray(data)) throw new Error('unexpected GitHub response');
    return data
      .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
      .map((entry) => ({
        externalId: String(entry.id ?? entry.tag_name ?? ''),
        title: `${repo} ${String(entry.tag_name ?? entry.name ?? 'release')}`.trim(),
        url: safeUrl(typeof entry.html_url === 'string' ? entry.html_url : null) ?? `https://github.com/${repo}/releases`,
        publishedAt: isoOrNull(typeof entry.published_at === 'string' ? entry.published_at : null),
        summary: cleanSummary(typeof entry.body === 'string' ? entry.body : null),
        productHint: repo,
      }))
      .filter((item) => item.externalId !== '');
  },
};

export const npmPackage: SourceAdapter = {
  id: 'npm_package',
  label: 'npm package releases',
  async fetchItems(source, { fetchImpl, signal }) {
    const pkg = (source.endpoint ?? '').trim();
    if (!/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(pkg)) throw new Error('source endpoint must be a package name');
    const data = (await fetchJson(`https://registry.npmjs.org/${encodeURIComponent(pkg).replace('%40', '@')}`, {
      signal,
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    }, fetchImpl)) as { time?: Record<string, string> };
    const times = data.time ?? {};
    const versions = Object.entries(times)
      .filter(([version]) => version !== 'created' && version !== 'modified')
      .sort((a, b) => new Date(b[1]).getTime() - new Date(a[1]).getTime())
      .slice(0, 10);
    return versions.map(([version, published]) => ({
      externalId: `${pkg}@${version}`,
      title: `${pkg} ${version}`,
      url: `https://www.npmjs.com/package/${pkg}/v/${version}`,
      publishedAt: isoOrNull(published),
      summary: null,
      productHint: pkg,
    }));
  },
};

export const rssFeed: SourceAdapter = {
  id: 'rss',
  label: 'RSS feed',
  async fetchItems(source, { fetchImpl, signal }) {
    const endpoint = safeUrl(source.endpoint);
    if (!endpoint) throw new Error('source endpoint must be an absolute http(s) URL');
    const response = await fetchImpl(endpoint, {
      signal,
      headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml, application/xml, text/xml;q=0.9' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${endpoint}`);
    const xml = await response.text();
    return parseRss(xml);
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
      publishedAt: isoOrNull(extractTag(block, 'pubDate') ?? extractTag(block, 'published') ?? extractTag(block, 'updated')),
      summary: cleanSummary(extractTag(block, 'description') ?? extractTag(block, 'summary') ?? extractTag(block, 'content')),
    });
  }
  return items.filter((item) => item.url !== '');
}

function extractTag(block: string, tag: string): string | null {
  const cdata = new RegExp(`<${tag}[^>]*>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*</${tag}>`, 'i').exec(block);
  if (cdata?.[1]) return cdata[1].trim();
  const plain = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(block);
  if (plain?.[1]) return plain[1].trim();
  return null;
}

export const ADAPTERS: Record<string, SourceAdapter> = {
  github_releases: githubReleases,
  npm_package: npmPackage,
  rss: rssFeed,
};

export function adapterFor(source: SourceRow): SourceAdapter | null {
  return ADAPTERS[source.kind] ?? null;
}

// ---------------------------------------------------------------------------
// Product matching
// ---------------------------------------------------------------------------

interface ProductKey {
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
// Runner
// ---------------------------------------------------------------------------

export async function runIngestion(db: D1Database, source: SourceRow, options: RunOptions = {}): Promise<RunResult> {
  const now = options.now ?? new Date();
  const jobId = crypto.randomUUID();
  const dryRun = options.dryRun ?? true;
  const triggeredBy = options.triggeredBy ?? 'admin';
  const log: string[] = [];
  const startedAt = now.toISOString();

  const write = (line: string) => {
    log.push(`${new Date().toISOString().slice(11, 19)} ${line}`);
  };

  await exec(
    db,
    `INSERT INTO ingestion_jobs (id, source_id, kind, status, dry_run, started_at, triggered_by)
     VALUES (?, ?, ?, 'running', ?, ?, ?)`,
    [jobId, source.id, source.kind, dryRun ? 1 : 0, startedAt, triggeredBy],
  );

  const finish = async (
    status: RunResult['status'],
    counts: { found?: number; created?: number; updated?: number; error?: string | null },
  ): Promise<RunResult> => {
    const error = counts.error ?? null;
    if (error) write(`ERROR ${error}`);
    await exec(
      db,
      `UPDATE ingestion_jobs
       SET status = ?, finished_at = ?, items_found = ?, items_created = ?, items_updated = ?, error = ?, log = ?
       WHERE id = ?`,
      [status, new Date().toISOString(), counts.found ?? 0, counts.created ?? 0, counts.updated ?? 0, error, log.join('\n'), jobId],
    );
    await exec(db, 'UPDATE sources SET last_checked_at = ?, last_status = ? WHERE id = ?', [
      new Date().toISOString(),
      status,
      source.id,
    ]);
    return {
      jobId,
      status,
      sourceSlug: source.slug,
      itemsFound: counts.found ?? 0,
      itemsCreated: counts.created ?? 0,
      itemsUpdated: counts.updated ?? 0,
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
    if (!source.endpoint) {
      write('refused: source has no endpoint configured');
      return await finish('skipped', { error: 'missing endpoint' });
    }

    const fetchImpl = options.fetchImpl ?? fetch;
    const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    const discovered = (await adapter.fetchItems(source, { fetchImpl, signal })).slice(0, MAX_ITEMS_PER_RUN);
    write(`fetched ${discovered.length} item(s) via ${adapter.id}`);

    const products = await all<ProductKey>(db, 'SELECT slug, name, family FROM products');
    let created = 0;
    let duplicate = 0;
    let linked = 0;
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
        duplicate += 1;
        write(`duplicate: ${item.title}`);
        if (!dryRun) {
          await exec(db, 'INSERT INTO ingestion_items (id, job_id, external_id, title, url, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
            crypto.randomUUID(),
            jobId,
            item.externalId,
            item.title.slice(0, 300),
            item.url,
            'duplicate',
            new Date().toISOString(),
          ]);
        }
        continue;
      }

      const match = matchProduct(`${item.title} ${item.productHint ?? ''}`, products);
      let status: 'new' | 'linked' | 'needs_review' = 'new';
      if (match) {
        status = 'linked';
        linked += 1;
        write(`linked to product ${match.slug}: ${item.title}`);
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
            item.summary ? item.summary.slice(0, 1000) : null,
            new Date().toISOString(),
          ],
        );
      }
    }

    write(
      `done: created=${created} duplicate=${duplicate} linked=${linked} needsReview=${review}${dryRun ? ' (dry run: nothing queued)' : ''}`,
    );
    const status: RunResult['status'] = created > 0 || duplicate > 0 ? 'success' : 'partial';
    return await finish(status, { found: discovered.length, created: dryRun ? 0 : created, updated: duplicate });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return await finish('failed', { error: message });
  }
}

export async function runAllEnabled(
  db: D1Database,
  options: RunOptions = {},
): Promise<RunResult[]> {
  const sources = await all<SourceRow>(db, 'SELECT * FROM sources WHERE enabled = 1 ORDER BY name');
  const results: RunResult[] = [];
  for (const source of sources) {
    results.push(await runIngestion(db, source, options));
  }
  return results;
}
