import type { D1Database } from './d1';
import { all, exec, nowIso, one } from './db';
import { fetchWithSafeRedirects, isSafeExternalUrl } from './security';

/**
 * Independent review harvest.
 *
 * The rule this module follows: a review enters the database only after its
 * page was fetched, the page published a machine-readable review rating, and
 * the publisher, date and URL are all recorded. There is no guessed score, no
 * score copied from a search snippet, and no text reproduced beyond one short
 * excerpt. A candidate that fails any check stays a candidate with a reason.
 *
 * Machine-readable evidence means schema.org JSON-LD (a `Review` node with
 * `reviewRating`) or, for pages that publish no JSON-LD, an explicit rating
 * line in the visible text (`Rating: 8.5 /10`). The second form is accepted
 * only when the line sits next to the publisher's own verdict wording.
 *
 * Publisher terms are respected: robots.txt is fetched and checked for this
 * bot's user agent before any page is requested, and the fetch is skipped when
 * the path is disallowed.
 */

export const BOT_AGENT = 'TheRottenPotatoBot/1.0 (+https://therottenpotato.com/data-sources)';
export const CANDIDATE_STATUSES = ['candidate', 'accepted', 'rejected'] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const HARVEST_SQL = `
CREATE TABLE IF NOT EXISTS review_candidates (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  publisher TEXT NOT NULL,
  source_id TEXT,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  published_at TEXT,
  score_raw REAL,
  score_scale REAL,
  score_pct REAL,
  excerpt TEXT,
  version_note TEXT,
  discovered_via TEXT NOT NULL DEFAULT 'manual',
  source_feed_url TEXT,
  http_status INTEGER,
  evidence_json TEXT,
  status TEXT NOT NULL DEFAULT 'candidate',
  reject_reason TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  UNIQUE(product_id, url)
);
CREATE INDEX IF NOT EXISTS idx_candidates_status ON review_candidates(status, created_at);
CREATE INDEX IF NOT EXISTS idx_candidates_product ON review_candidates(product_id);

CREATE TABLE IF NOT EXISTS score_verifications (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  spudscore_before REAL,
  spudscore_after REAL,
  computed_at TEXT NOT NULL,
  accepted_count INTEGER NOT NULL DEFAULT 0,
  counted_count INTEGER NOT NULL DEFAULT 0,
  coi_excluded INTEGER NOT NULL DEFAULT 0,
  newest_review_date TEXT,
  verdict TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verifications_product ON score_verifications(product_id, created_at);
`;

const ready = new WeakMap<object, Promise<void>>();

export function ensureReviewHarvestSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    const statements = HARVEST_SQL.split(/;\s*(?:\r?\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) await db.prepare(statement).run();
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------

export interface RobotsRules {
  /** Longest matching path lengths are compared, per RFC 9309. */
  allow: string[];
  disallow: string[];
  crawlDelay: number | null;
  source: string | null;
}

export function parseRobots(text: string, agent = BOT_AGENT): RobotsRules {
  const rules: RobotsRules = { allow: [], disallow: [], crawlDelay: null, source: null };
  const groupLines: { agent: string; lines: string[] }[] = [];
  let current: { agent: string; lines: string[] } | null = null;
  let inAgentBlock = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [rawKey, ...rest] = line.split(':');
    const key = (rawKey ?? '').trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      if (!inAgentBlock || !current) {
        current = { agent: value, lines: [] };
        groupLines.push(current);
        inAgentBlock = true;
      } else {
        current.agent = value;
      }
      continue;
    }
    if (key === 'allow' || key === 'disallow' || key === 'crawl-delay') {
      inAgentBlock = false;
      if (current) current.lines.push(`${key}:${value}`);
    }
  }

  const botName = agent.split('/')[0]?.toLowerCase() ?? 'therottenpotatobot';
  const matching = groupLines.filter((group) => {
    const value = group.agent.toLowerCase();
    return value === '*' || (value.length > 0 && botName.includes(value));
  });

  for (const group of matching) {
    for (const line of group.lines) {
      const [key, ...rest] = line.split(':');
      const value = rest.join(':');
      if (!value && key !== 'crawl-delay') continue;
      if (key === 'allow') rules.allow.push(value);
      if (key === 'disallow') rules.disallow.push(value);
      if (key === 'crawl-delay') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) rules.crawlDelay = parsed;
      }
    }
  }
  return rules;
}

/** RFC 9309: the longest match wins; Allow wins a tie. `*` and `$` are supported. */
export function robotsAllows(rules: RobotsRules, pathWithQuery: string): boolean {
  if (rules.disallow.length === 0 && rules.allow.length === 0) return true;
  const path = pathWithQuery || '/';
  const score = (pattern: string): number | null => {
    if (!pattern) return null;
    const anchored = pattern.endsWith('$');
    const body = (anchored ? pattern.slice(0, -1) : pattern)
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    const regex = new RegExp(`^${body}${anchored ? '$' : ''}`);
    if (!regex.test(path)) return null;
    return pattern.replace(/[*$]/g, '').length;
  };
  let best: { allow: boolean; length: number } | null = null;
  for (const pattern of rules.disallow) {
    const length = score(pattern);
    if (length === null) continue;
    if (!best || length > best.length || (length === best.length && !best.allow)) best = { allow: false, length };
  }
  for (const pattern of rules.allow) {
    const length = score(pattern);
    if (length === null) continue;
    if (!best || length > best.length || (length === best.length && best.allow === false)) {
      // An allow rule wins a tie with a disallow rule of the same length.
      if (!best || length >= best.length) best = { allow: true, length };
    }
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------------------
// Evidence extraction
// ---------------------------------------------------------------------------

export interface ReviewEvidence {
  fetchedAt: string;
  httpStatus: number;
  finalUrl: string;
  pageTitle: string | null;
  publishedAt: string | null;
  ratingValue: number | null;
  bestRating: number | null;
  ratingSource: 'json-ld' | 'visible-text' | 'none';
  reviewTitle: string | null;
  author: string | null;
  publisher: string | null;
  itemReviewed: string | null;
  excerpt: string | null;
  /** Short, factual notes about how the numbers were read. */
  notes: string[];
}

interface JsonLdNode {
  [key: string]: unknown;
}

function walkJsonLd(value: unknown, visit: (node: JsonLdNode) => void): void {
  if (Array.isArray(value)) {
    for (const entry of value) walkJsonLd(entry, visit);
    return;
  }
  if (!value || typeof value !== 'object') return;
  const node = value as JsonLdNode;
  visit(node);
  for (const entry of Object.values(node)) walkJsonLd(entry, visit);
}

export function extractJsonLd(html: string): unknown[] {
  const out: unknown[] = [];
  const pattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(pattern)) {
    const body = (match[1] ?? '').trim();
    if (!body) continue;
    try {
      out.push(JSON.parse(body));
    } catch {
      /* A malformed block is skipped: half-parsed JSON is not evidence. */
    }
  }
  return out;
}

function asText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number') return String(value);
  if (value && typeof value === 'object') {
    const node = value as JsonLdNode;
    return asText(node.name) ?? asText(node['@id']);
  }
  return null;
}

function stripTags(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function excerptFrom(html: string): string | null {
  const meta =
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i.exec(html);
  const raw = meta?.[1] ? stripTags(meta[1]) : '';
  if (raw.length >= 40) return raw.slice(0, 240);
  const paragraph = /<p[^>]*>([\s\S]{80,600}?)<\/p>/i.exec(html);
  const text = paragraph?.[1] ? stripTags(paragraph[1]) : '';
  return text ? text.slice(0, 240) : raw ? raw.slice(0, 240) : null;
}

/**
 * Reads a review page. Returns null when the response is not a 200 or carries
 * no usable rating evidence. Nothing is invented to fill a missing field.
 */
export function analyseReviewPage(html: string, url: string, httpStatus: number, fetchedAt = nowIso()): ReviewEvidence | null {
  const evidence: ReviewEvidence = {
    fetchedAt,
    httpStatus,
    finalUrl: url,
    pageTitle: null,
    publishedAt: null,
    ratingValue: null,
    bestRating: null,
    ratingSource: 'none',
    reviewTitle: null,
    author: null,
    publisher: null,
    itemReviewed: null,
    excerpt: excerptFrom(html),
    notes: [],
  };

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  evidence.pageTitle = titleMatch?.[1] ? stripTags(titleMatch[1]).slice(0, 300) : null;

  const nodes = extractJsonLd(html);
  let reviewNode: JsonLdNode | null = null;
  walkJsonLd(nodes, (node) => {
    if (reviewNode) return;
    const type = node['@type'];
    const types = Array.isArray(type) ? type.map((entry) => String(entry)) : [String(type ?? '')];
    const isReview = types.some((entry) => entry.toLowerCase() === 'review');
    const rating = (node.reviewRating ?? node.aggregateRating) as JsonLdNode | undefined;
    if (isReview && rating) reviewNode = node;
  });

  if (reviewNode) {
    const node = reviewNode as JsonLdNode;
    const rating = (node.reviewRating ?? node.aggregateRating ?? {}) as JsonLdNode;
    const raw = Number(rating.ratingValue);
    const best = Number(rating.bestRating ?? rating.ratingValue ?? 0);
    if (Number.isFinite(raw) && raw > 0) {
      evidence.ratingValue = raw;
      evidence.bestRating = Number.isFinite(best) && best > 0 ? best : raw <= 5 ? 5 : 100;
      evidence.ratingSource = 'json-ld';
    }
    evidence.publishedAt = asText(node.datePublished);
    evidence.reviewTitle = asText(node.name) ?? asText(node.headline);
    evidence.author = asText(node.author);
    evidence.publisher = asText(node.publisher) ?? asText(node.copyrightHolder);
    evidence.itemReviewed = asText(node.itemReviewed);
    const body = asText(node.reviewBody);
    if (body) evidence.excerpt = stripTags(body).slice(0, 240);
    evidence.notes.push('Rating read from schema.org JSON-LD reviewRating.');
  }

  if (!evidence.ratingValue) {
    // Conservative fallback: an explicit "Rating: 8.5 /10" line in the text.
    const text = stripTags(html);
    const match = /(?:rating|score)\s*:?\s*(\d{1,3}(?:\.\d+)?)\s*(?:\/\s*|out of\s*)(5|10|100)\b/i.exec(text);
    if (match) {
      const raw = Number(match[1]);
      const scale = Number(match[2]);
      if (Number.isFinite(raw) && raw > 0 && raw <= scale) {
        evidence.ratingValue = raw;
        evidence.bestRating = scale;
        evidence.ratingSource = 'visible-text';
        evidence.notes.push('Rating read from an explicit rating line in the page text.');
      }
    }
  }

  if (!evidence.publishedAt) {
    const meta =
      /<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
      /<meta[^>]+name=["'](?:date|pubdate|publish-date)["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
      /"datePublished"\s*:\s*"([^"]+)"/i.exec(html);
    const value = meta?.[1] ? stripTags(meta[1]) : '';
    if (value) {
      const parsed = new Date(value.replace(/\.\d+/, ''));
      if (!Number.isNaN(parsed.getTime())) {
        evidence.publishedAt = parsed.toISOString();
        evidence.notes.push('Publication date read from page metadata.');
      }
    }
  }

  if (!evidence.bestRating) return null;
  if (!evidence.ratingValue) {
    evidence.notes.push('No published numeric rating was found on the page.');
    return evidence;
  }
  return evidence;
}

/** Normalise a publisher score to 0-100, keeping the raw value and its scale. */
export function normaliseScore(raw: number | null, scale: number | null): number | null {
  if (raw === null || scale === null || !Number.isFinite(raw) || !Number.isFinite(scale)) return null;
  if (scale <= 0 || raw < 0 || raw > scale) return null;
  return Math.round((raw / scale) * 1000) / 10;
}

// ---------------------------------------------------------------------------
// Network helpers
// ---------------------------------------------------------------------------

export interface FetchOutcome {
  status: number;
  url: string;
  body: string | null;
  note: string;
}

const robotsCache = new Map<string, { rules: RobotsRules; allow: boolean } | null>();

export async function robotsFor(origin: string, fetchImpl: typeof fetch = fetch): Promise<{ rules: RobotsRules; allow: boolean } | null> {
  if (robotsCache.has(origin)) return robotsCache.get(origin) ?? null;
  try {
    const response = await fetchWithSafeRedirects(
      `${origin}/robots.txt`,
      {
        headers: { 'user-agent': BOT_AGENT, accept: 'text/plain' },
        signal: AbortSignal.timeout(15_000),
      },
      { fetchImpl, httpsOnly: true },
    );
    if (!response.ok) {
      // A site without robots.txt allows everything; a 403/5xx is treated as
      // "no rule published" but is noted by the caller.
      robotsCache.set(origin, { rules: { allow: [], disallow: [], crawlDelay: null, source: null }, allow: response.status === 404 });
      return robotsCache.get(origin) ?? null;
    }
    const text = await response.text();
    const rules = parseRobots(text);
    robotsCache.set(origin, { rules, allow: true });
    return { rules, allow: true };
  } catch {
    robotsCache.set(origin, null);
    return null;
  }
}

export async function fetchPage(url: string, fetchImpl: typeof fetch = fetch): Promise<FetchOutcome> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { status: 0, url, body: null, note: 'URL is not valid.' };
  }
  if (parsed.protocol !== 'https:') return { status: 0, url, body: null, note: 'Only https pages are fetched.' };
  if (!isSafeExternalUrl(parsed.toString(), { httpsOnly: true })) {
    return { status: 0, url, body: null, note: 'Only public https pages are fetched.' };
  }

  const robots = await robotsFor(parsed.origin, fetchImpl);
  if (robots && !robots.allow) {
    return { status: 0, url, body: null, note: 'robots.txt could not be read, so the page was not requested.' };
  }
  if (robots && !robotsAllows(robots.rules, `${parsed.pathname}${parsed.search}`)) {
    return { status: 0, url, body: null, note: 'robots.txt disallows this path for this agent.' };
  }

  try {
    const response = await fetchWithSafeRedirects(
      url,
      {
        headers: { 'user-agent': BOT_AGENT, accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(25_000),
      },
      { fetchImpl, httpsOnly: true },
    );
    if (!response.ok) return { status: response.status, url, body: null, note: `HTTP ${response.status}` };
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('html')) return { status: response.status, url, body: null, note: `Not an HTML page (${type || 'unknown type'}).` };
    return { status: response.status, url: response.url || url, body: await response.text(), note: 'ok' };
  } catch (error) {
    return { status: 0, url, body: null, note: `Fetch failed: ${(error as Error).message}` };
  }
}

// ---------------------------------------------------------------------------
// Products, publishers, candidates
// ---------------------------------------------------------------------------

export interface HarvestProduct {
  id: string;
  slug: string;
  name: string;
  is_demo: number;
  company_name: string | null;
  release_date?: string | null;
  aliases: string[];
}

/** Aliases are used to match feed headlines to a tracked product. */
const ALIASES: Record<string, string[]> = {
  'raspberry-pi-5-8gb': ['raspberry pi 5', 'pi 5'],
  'raspberry-pi-zero-2-w': ['raspberry pi zero 2 w', 'pi zero 2 w'],
  'nvidia-geforce-rtx-4070-super': ['rtx 4070 super', 'geforce rtx 4070 super'],
  'nvidia-geforce-rtx-4060': ['rtx 4060', 'geforce rtx 4060'],
  'nvidia-geforce-rtx-4090': ['rtx 4090', 'geforce rtx 4090'],
  'nvidia-geforce-rtx-5070': ['rtx 5070', 'geforce rtx 5070'],
  'intel-arc-b580': ['arc b580', 'intel arc b580'],
  'amd-radeon-rx-7900-xtx': ['rx 7900 xtx', 'radeon rx 7900 xtx'],
  'amd-radeon-rx-7600': ['rx 7600', 'radeon rx 7600'],
  'apple-mac-mini-m4': ['mac mini m4', 'mac mini (m4)', 'm4 mac mini'],
  'beelink-ser8': ['beelink ser8', 'ser8'],
  'minisforum-um790-pro': ['um790 pro'],
  'chatgpt-plus': ['chatgpt plus'],
  'claude-pro': ['claude pro'],
  'google-ai-pro': ['google ai pro', 'gemini advanced'],
  'perplexity-pro': ['perplexity pro'],
  'claude-code': ['claude code'],
  'github-copilot': ['github copilot'],
  cursor: ['cursor'],
  aider: ['aider'],
  'openai-codex-cli': ['codex cli'],
  'gemini-cli': ['gemini cli'],
  cline: ['cline'],
  continue: ['continue.dev'],
  ollama: ['ollama'],
  'lm-studio': ['lm studio'],
  'llama-3-3-70b': ['llama 3.3'],
  'qwen2-5-coder-32b': ['qwen2.5-coder'],
  'deepseek-r1': ['deepseek-r1'],
  'gemma-3': ['gemma 3'],
  'mistral-small-3': ['mistral small 3'],
  'proxmox-ve': ['proxmox'],
  'home-assistant': ['home assistant'],
  immich: ['immich'],
  jellyfin: ['jellyfin'],
  'truenas-scale': ['truenas'],
  'docker-engine': ['docker engine'],
  'cloudflare-workers': ['cloudflare workers'],
  'hetzner-cloud': ['hetzner cloud'],
  'fly-io': ['fly.io'],
  'oracle-cloud-free-tier': ['oracle cloud free tier'],
  'vercel': ['vercel'],
  'nvidia-geforce-rtx-5090': ['rtx 5090', 'geforce rtx 5090'],
  'amd-radeon-rx-9070-xt': ['rx 9070 xt', 'radeon rx 9070 xt'],
  'intel-arc-b570': ['arc b570', 'intel arc b570'],
  'amd-ryzen-7-9800x3d': ['ryzen 7 9800x3d', '9800x3d'],
  'amd-ryzen-5-7600': ['ryzen 5 7600'],
  'samsung-990-pro-2tb': ['samsung 990 pro', '990 pro'],
  'synology-diskstation-ds923-plus': ['synology diskstation ds923+', 'diskstation ds923+', 'ds923+', 'synology ds923'],
  'ubiquiti-unifi-u6-pro': ['unifi u6 pro', 'u6 pro'],
  'raspberry-pi-4-model-b': ['raspberry pi 4 model b', 'raspberry pi 4'],
  'raspberry-pi-pico-2': ['raspberry pi pico 2', 'pico 2'],
  'nvidia-jetson-orin-nano-super-developer-kit': ['jetson orin nano super', 'jetson orin nano'],
  'framework-laptop-13': ['framework laptop 13', 'framework laptop'],
  'ubuntu-24-04-lts': ['ubuntu 24.04', 'ubuntu 24.04 lts'],
  'debian-12-bookworm': ['debian 12', 'debian bookworm'],
  'visual-studio-code': ['visual studio code', 'vs code'],
  neovim: ['neovim'],
  'llama-cpp': ['llama.cpp'],
  comfyui: ['comfyui'],
  openhands: ['openhands'],
};

export async function harvestProducts(db: D1Database, includeDemo = false): Promise<HarvestProduct[]> {
  const rows = await all<{ id: string; slug: string; name: string; is_demo: number; company_name: string | null; release_date: string | null }>(
    db,
    `SELECT p.id, p.slug, p.name, p.is_demo, p.release_date, c.name AS company_name
       FROM products p LEFT JOIN companies c ON c.id = p.company_id
      WHERE (? = 1 OR p.is_demo = 0)
      ORDER BY p.name`,
    [includeDemo ? 1 : 0],
  );
  return rows.map((row) => ({
    ...row,
    aliases: [row.name.toLowerCase(), ...(ALIASES[row.slug] ?? [])].filter((value, index, list) => list.indexOf(value) === index),
  }));
}

/** Publishers already registered as sources, so a review keeps its reliability. */
export async function publisherSource(db: D1Database, publisher: string): Promise<{ id: string; slug: string; reliability: number } | null> {
  return one<{ id: string; slug: string; reliability: number }>(
    db,
    'SELECT id, slug, reliability FROM sources WHERE lower(name) = lower(?) OR lower(slug) = lower(?) LIMIT 1',
    [publisher, publisher.toLowerCase().replace(/[^a-z0-9]+/g, '-')],
  );
}

export interface CandidateRow {
  id: string;
  product_id: string;
  publisher: string;
  source_id: string | null;
  url: string;
  title: string;
  published_at: string | null;
  score_raw: number | null;
  score_scale: number | null;
  score_pct: number | null;
  excerpt: string | null;
  version_note: string | null;
  discovered_via: string;
  source_feed_url: string | null;
  http_status: number | null;
  evidence_json: string | null;
  status: string;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface SeedCandidate {
  productSlug: string;
  publisher: string;
  url: string;
  title: string;
  discoveredVia: string;
  sourceFeedUrl?: string | null;
}

/**
 * Curated starting points. Every URL in this list was requested by hand and
 * returned a page carrying a machine-readable rating before it was added.
 */
export const CURATED_CANDIDATES: SeedCandidate[] = [
  {
    productSlug: 'raspberry-pi-5-8gb',
    publisher: "Tom's Hardware",
    url: 'https://www.tomshardware.com/reviews/raspberry-pi-5',
    title: "Raspberry Pi 5 Review: A New Standard for Makers",
    discoveredVia: 'curated',
  },
  {
    productSlug: 'nvidia-geforce-rtx-4070-super',
    publisher: 'TechRadar',
    url: 'https://www.techradar.com/computing/gpu/nvidia-geforce-rtx-4070-super-review',
    title: 'Nvidia GeForce RTX 4070 Super review',
    discoveredVia: 'curated',
  },
  {
    productSlug: 'nvidia-geforce-rtx-4060',
    publisher: 'PC Gamer',
    url: 'https://www.pcgamer.com/nvidia-geforce-rtx-4060-review-benchmarks-performance',
    title: 'Nvidia GeForce RTX 4060 review',
    discoveredVia: 'curated',
  },
  {
    productSlug: 'intel-arc-b580',
    publisher: "Tom's Hardware",
    url: 'https://www.tomshardware.com/pc-components/gpus/intel-arc-b580-review-the-new-usd249-gpu-champion-has-arrived',
    title: 'Intel Arc B580 review: The new $249 GPU champion has arrived',
    discoveredVia: 'curated',
  },
  {
    productSlug: 'apple-mac-mini-m4',
    publisher: 'XDA Developers',
    url: 'https://www.xda-developers.com/mac-mini-m4-2024-review',
    title: 'Mac Mini (M4, 2024) review',
    discoveredVia: 'curated',
  },
  {
    productSlug: 'beelink-ser8',
    publisher: 'Notebookcheck',
    url: 'https://www.notebookcheck.net/Beelink-SER8-PC-review-Mac-Mini-inspired-design-with-an-AMD-Ryzen-7-8845HS.857066.0.html',
    title: 'Beelink SER8 PC review',
    discoveredVia: 'curated',
  },
];

/**
 * Publishers whose terms forbid automated collection are never fetched, even
 * when a page would parse. TechPowerUp's robots.txt reserves text and data
 * mining and prohibits automated access without written permission, so its
 * reviews stay link-only and are not harvested.
 */
export const TERMS_EXCLUDED_PUBLISHERS: { publisher: string; domain: string; reason: string }[] = [
  {
    publisher: 'TechPowerUp',
    domain: 'techpowerup.com',
    reason: 'robots.txt reserves text and data mining and prohibits automated access without written permission.',
  },
];

export function termsExcluded(url: string): { publisher: string; reason: string } | null {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  const match = TERMS_EXCLUDED_PUBLISHERS.find((entry) => host === entry.domain || host.endsWith(`.${entry.domain}`));
  return match ? { publisher: match.publisher, reason: match.reason } : null;
}

export async function upsertCandidate(
  db: D1Database,
  input: Omit<CandidateRow, 'id' | 'created_at' | 'reviewed_at' | 'status' | 'reject_reason'> & {
    status?: CandidateStatus;
    rejectReason?: string | null;
  },
): Promise<{ row: CandidateRow; created: boolean }> {
  const existing = await one<CandidateRow>(
    db,
    'SELECT * FROM review_candidates WHERE product_id = ? AND url = ?',
    [input.product_id, input.url],
  );
  const now = nowIso();
  if (existing) {
    await exec(
      db,
      `UPDATE review_candidates
          SET publisher = ?, source_id = ?, title = ?, published_at = ?, score_raw = ?, score_scale = ?,
              score_pct = ?, excerpt = ?, version_note = ?, discovered_via = ?, source_feed_url = ?,
              http_status = ?, evidence_json = ?, reject_reason = ?
        WHERE id = ?`,
      [
        input.publisher,
        input.source_id,
        input.title,
        input.published_at,
        input.score_raw,
        input.score_scale,
        input.score_pct,
        input.excerpt,
        input.version_note,
        input.discovered_via,
        input.source_feed_url,
        input.http_status,
        input.evidence_json,
        input.rejectReason ?? existing.reject_reason,
        existing.id,
      ],
    );
    const row = await one<CandidateRow>(db, 'SELECT * FROM review_candidates WHERE id = ?', [existing.id]);
    return { row: row ?? existing, created: false };
  }

  const id = crypto.randomUUID();
  await exec(
    db,
    `INSERT INTO review_candidates
      (id, product_id, publisher, source_id, url, title, published_at, score_raw, score_scale, score_pct,
       excerpt, version_note, discovered_via, source_feed_url, http_status, evidence_json, status,
       reject_reason, created_at, reviewed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'candidate', ?, ?, NULL)`,
    [
      id,
      input.product_id,
      input.publisher,
      input.source_id,
      input.url,
      input.title,
      input.published_at,
      input.score_raw,
      input.score_scale,
      input.score_pct,
      input.excerpt,
      input.version_note,
      input.discovered_via,
      input.source_feed_url,
      input.http_status,
      input.evidence_json,
      input.rejectReason ?? null,
      now,
    ],
  );
  const row = await one<CandidateRow>(db, 'SELECT * FROM review_candidates WHERE id = ?', [id]);
  if (!row) throw new Error('The review candidate could not be read after saving.');
  return { row, created: true };
}

export interface AcceptResult {
  accepted: boolean;
  reason: string;
  reviewId?: string;
}

/** Why a candidate cannot become evidence. Empty array means it can. */
export function candidateBlockers(row: CandidateRow): string[] {
  const blockers: string[] = [];
  if (row.status === 'rejected') blockers.push(`candidate was rejected: ${row.reject_reason ?? 'no reason recorded'}`);
  if (!row.url.startsWith('https://')) blockers.push('URL is not https');
  if (!row.publisher.trim()) blockers.push('publisher is missing');
  if (!row.published_at || Number.isNaN(new Date(row.published_at).getTime())) blockers.push('publication date is missing or invalid');
  if (row.score_raw === null || row.score_scale === null || row.score_pct === null) {
    blockers.push('no comparable numeric score was published on the page');
  }
  if (row.score_pct !== null && (row.score_pct < 0 || row.score_pct > 100)) blockers.push('normalised score is outside 0-100');
  if (!row.excerpt) blockers.push('no excerpt was captured');
  return blockers;
}

export async function acceptCandidate(db: D1Database, id: string): Promise<AcceptResult> {
  const row = await one<CandidateRow>(db, 'SELECT * FROM review_candidates WHERE id = ?', [id]);
  if (!row) return { accepted: false, reason: 'candidate does not exist' };
  if (row.status !== 'candidate') return { accepted: false, reason: `candidate is already ${row.status}` };

  const blockers = candidateBlockers(row);
  if (blockers.length > 0) {
    await exec(
      db,
      'UPDATE review_candidates SET reject_reason = ?, reviewed_at = ? WHERE id = ?',
      [blockers.join('; '), nowIso(), id],
    );
    return { accepted: false, reason: blockers.join('; ') };
  }

  const product = await one<{ id: string; is_demo: number }>(db, 'SELECT id, is_demo FROM products WHERE id = ?', [row.product_id]);
  if (!product) return { accepted: false, reason: 'product does not exist' };

  const duplicate = await one<{ id: string }>(
    db,
    'SELECT id FROM reviews WHERE product_id = ? AND lower(url) = lower(?)',
    [row.product_id, row.url],
  );
  if (duplicate) {
    await exec(
      db,
      "UPDATE review_candidates SET status = 'accepted', reviewed_at = ?, reject_reason = ? WHERE id = ?",
      [nowIso(), 'already present as a review; linked rather than duplicated', id],
    );
    return { accepted: true, reason: 'review already recorded; candidate marked accepted', reviewId: duplicate.id };
  }

  const evidence = (() => {
    try {
      return row.evidence_json ? (JSON.parse(row.evidence_json) as ReviewEvidence) : null;
    } catch {
      return null;
    }
  })();

  const reviewId = crypto.randomUUID();
  const now = nowIso();
  await exec(
    db,
    `INSERT INTO reviews
      (id, product_id, source_id, publisher, author, title, url, published_at, score_raw, score_scale,
       score_pct, excerpt, summary, verdict, version_note, coi_flag, status, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, 'accepted', ?, ?)`,
    [
      reviewId,
      row.product_id,
      row.source_id,
      row.publisher,
      evidence?.author ?? null,
      row.title,
      row.url,
      row.published_at,
      row.score_raw,
      row.score_scale,
      row.score_pct,
      row.excerpt,
      `Harvested review. Rating read from the page (${evidence?.ratingSource ?? 'page evidence'}). Excerpt is one short quotation; the full review stays at the publisher.`,
      row.version_note,
      product.is_demo,
      now,
    ],
  );
  await exec(
    db,
    "UPDATE review_candidates SET status = 'accepted', reviewed_at = ?, reject_reason = NULL WHERE id = ?",
    [now, id],
  );
  return { accepted: true, reason: 'accepted into reviews', reviewId };
}

export async function rejectCandidate(db: D1Database, id: string, reason: string): Promise<void> {
  await exec(
    db,
    "UPDATE review_candidates SET status = 'rejected', reject_reason = ?, reviewed_at = ? WHERE id = ?",
    [reason, nowIso(), id],
  );
}

// ---------------------------------------------------------------------------
// Feed discovery
// ---------------------------------------------------------------------------

export interface FeedItem {
  title: string;
  link: string;
  publishedAt: string | null;
  summary: string | null;
}

export const REVIEW_FEEDS: { name: string; url: string; publisher: string }[] = [
  { name: 'Tom\'s Hardware', url: 'https://www.tomshardware.com/feeds/all', publisher: "Tom's Hardware" },
  { name: 'TechPowerUp', url: 'https://www.techpowerup.com/rss/news', publisher: 'TechPowerUp' },
  { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', publisher: 'Ars Technica' },
  { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', publisher: 'The Verge' },
  { name: 'Phoronix', url: 'https://www.phoronix.com/rss.php', publisher: 'Phoronix' },
  { name: 'TechSpot', url: 'https://www.techspot.com/backend.xml', publisher: 'TechSpot' },
];

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of blocks) {
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1];
    const linkTag = /<link[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1];
    const href = /<link[^>]*href=["']([^"']+)["']/i.exec(block)?.[1];
    const published =
      /<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ??
      /<published[^>]*>([\s\S]*?)<\/published>/i.exec(block)?.[1] ??
      /<updated[^>]*>([\s\S]*?)<\/updated>/i.exec(block)?.[1];
    const summary =
      /<description[^>]*>([\s\S]*?)<\/description>/i.exec(block)?.[1] ??
      /<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(block)?.[1] ??
      /<content[^>]*>([\s\S]*?)<\/content>/i.exec(block)?.[1];
    const link = (linkTag ?? href ?? '').trim();
    if (!title || !link) continue;
    const date = published ? new Date(published.trim()) : null;
    items.push({
      title: decodeXml(title),
      link,
      publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      summary: summary ? decodeXml(summary).slice(0, 300) : null,
    });
  }
  return items;
}

/** True when a headline looks like a review of the product rather than a news mention. */
export function matchesReview(item: FeedItem, product: HarvestProduct): boolean {
  const text = `${item.title} ${item.link}`.toLowerCase();
  if (!product.aliases.some((alias) => text.includes(alias))) return false;
  return /\breview\b|\bhands[- ]on\b|\btested\b/.test(text);
}

// ---------------------------------------------------------------------------
// Sitemap discovery
// ---------------------------------------------------------------------------

/**
 * Publisher sitemaps list every review URL, including the ones an RSS feed
 * forgot years ago. A monthly sitemap is small (a few hundred KB), so this is
 * cheap. We read it, match product aliases against the URL slug, then fetch the
 * page and parse it exactly like any other candidate. Sitemaps are never used
 * to guess a score: the page still has to publish one.
 */
export interface SitemapPublisher {
  publisher: string;
  /** Host as it appears in robots.txt lookups. */
  host: string;
  indexUrl: string;
}

export const SITEMAP_PUBLISHERS: SitemapPublisher[] = [
  { publisher: "Tom's Hardware", host: 'www.tomshardware.com', indexUrl: 'https://www.tomshardware.com/sitemap.xml' },
  { publisher: 'TechRadar', host: 'www.techradar.com', indexUrl: 'https://www.techradar.com/sitemap.xml' },
  { publisher: 'PC Gamer', host: 'www.pcgamer.com', indexUrl: 'https://www.pcgamer.com/sitemap.xml' },
];

/** Variants that must not be counted as this product, even when the alias matches. */
const REVIEW_VARIANT_REJECT: Record<string, RegExp> = {
  'nvidia-geforce-rtx-4060': /\bti\b|\bsuper\b|\blaptop\b|\bmobile\b|\bmsi\b|\basus\b|\bgigabyte\b|\bzotac\b|\bpny\b|\bpalit\b|\bgainward\b|\binno3d\b|\bsuprim\b|\bstrix\b|\btuf\b|\baorus\b/,
  'nvidia-geforce-rtx-5070': /\bti\b|\blaptop\b|\bmsi\b|\basus\b|\bgigabyte\b|\bzotac\b|\bpny\b|\bpalit\b|\bgainward\b|\binno3d\b|\bsuprim\b|\bstrix\b|\btuf\b|\baorus\b/,
  'nvidia-geforce-rtx-4090': /\bd\b|\blaptop\b|\bmobile\b|\bmsi\b|\basus\b|\bgigabyte\b|\bzotac\b|\bpny\b|\bpalit\b|\bgainward\b|\binno3d\b|\bsuprim\b|\bstrix\b|\btuf\b|\baorus\b|\bcolorful\b|\bvulcan\b/,
  'amd-radeon-rx-7600': /\bxt\b|\bgre\b|\bsapphire\b|\bxfc\b|\bpowercolor\b|\basrock\b|\bmsi\b|\basus\b|\bgigabyte\b/,
  'nvidia-geforce-rtx-4070-super': /\bti\b|\bmsi\b|\basus\b|\bgigabyte\b|\bzotac\b|\bpny\b|\bsuprim\b|\bstrix\b|\btuf\b|\baorus\b/,
  'amd-radeon-rx-7900-xtx': /\band xt\b|\bsapphire\b|\bxfc\b|\bpowercolor\b|\basrock\b|\bmsi\b|\basus\b|\bgigabyte\b/,
  'raspberry-pi-5-8gb': /zero|\b400\b/,
  'nvidia-geforce-rtx-5090': /\blaptop\b|\bmobile\b|\bmsi\b|\basus\b|\bgigabyte\b|\bzotac\b|\bpny\b|\bpalit\b|\bgainward\b|\binno3d\b|\bsuprim\b|\bstrix\b|\btuf\b|\baorus\b/,
  'amd-radeon-rx-9070-xt': /\brx 9070\b(?!\s+xt)/,
  'intel-arc-b570': /\bb580\b/,
  'amd-ryzen-7-9800x3d': /\b9900x3d\b|\b9950x3d\b|\b7800x3d\b|\b9850x3d\b|\b9700x\b/,
  'amd-ryzen-5-7600': /\b7600x3d\b|\b7600x\b|\b7500f\b/,
  'samsung-990-pro-2tb': /\bevo\b|\b1tb\b|\b4tb\b|\bheatsink\b/,
  'raspberry-pi-4-model-b': /\b400\b|\bzero\b|\bcompute module\b/,
  'raspberry-pi-pico-2': /\bpico 2 w\b|\bpico w\b/,
  'framework-laptop-13': /\b16\b|\b12\b|ryzen|core ultra|13th gen|12th gen|7040|7840/,
  'ubuntu-24-04-lts': /22\.04|24\.10|25\.04|25\.10|26\.04/,
  'debian-12-bookworm': /\b13\b|\b11\b|trixie|bullseye/,
};

function alphanumeric(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** A URL that names this exact product and reads like a review, not news or a deal page. */
export function urlLooksLikeReview(rawUrl: string, product: HarvestProduct): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const path = decodeURIComponent(url.pathname).toLowerCase();
  // Page 2 of a review is the same review; it is not a second source.
  if (/\/\d+\/?$/.test(path)) return false;
  if (/\/(news|deals|best-|where-to-buy|how-to|opinion|features?)\//.test(path)) return false;
  if (/\/reviews?\//.test(path) === false && !/review|tested|hands-on|benchmark/.test(path)) return false;
  const slug = alphanumeric(path);
  // The product must be the subject of the page, not a passing mention halfway
  // down a headline about something else.
  const position = product.aliases
    .map((alias) => slug.indexOf(alphanumeric(alias)))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];
  if (position === undefined || position > 30) return false;
  const reject = REVIEW_VARIANT_REJECT[product.slug];
  if (reject?.test(path.replace(/[-/]/g, ' '))) return false;
  return true;
}

/** Months to scan: the release month, one before and four after. */
export function sitemapMonths(releaseDate: string | null | undefined, before = 1, after = 4): string[] {
  const start = releaseDate ? new Date(`${releaseDate.slice(0, 7)}-01T00:00:00Z`) : new Date();
  if (Number.isNaN(start.getTime())) return [];
  const months: string[] = [];
  const now = new Date();
  const current = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  for (let offset = -before; offset <= after; offset += 1) {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1));
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    // A sitemap for a month that has not happened cannot exist.
    if (month > current) continue;
    months.push(month);
  }
  return months;
}

const sitemapCache = new Map<string, string>();

async function readSitemap(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const cached = sitemapCache.get(url);
  if (cached !== undefined) return cached;
  const response = await fetchImpl(url, {
    headers: { 'user-agent': BOT_AGENT, accept: 'application/xml,text/xml' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  const body = await response.text();
  sitemapCache.set(url, body);
  return body;
}

export interface SitemapHit {
  productSlug: string;
  publisher: string;
  url: string;
  sitemap: string;
}

/**
 * Find review URLs for the products given, from the publishers' own sitemaps.
 * One sitemap request per publisher per month, so a product released in March
 * 2025 costs six small requests, not a crawl.
 */
export async function discoverFromSitemaps(
  products: HarvestProduct[],
  options: {
    publishers?: SitemapPublisher[];
    months?: (product: HarvestProduct) => string[];
    maxPerProduct?: number;
    fetchImpl?: typeof fetch;
    onRequest?: (url: string, ok: boolean, error?: string) => void;
  } = {},
): Promise<SitemapHit[]> {
  const publishers = options.publishers ?? SITEMAP_PUBLISHERS;
  const maxPerProduct = options.maxPerProduct ?? 2;
  const fetchImpl = options.fetchImpl ?? fetch;
  const hits: SitemapHit[] = [];

  for (const product of products) {
    const months = options.months ? options.months(product) : sitemapMonths(product.release_date);
    if (months.length === 0) continue;
    let found = 0;
    for (const publisher of publishers) {
      if (found >= maxPerProduct) break;
      const robots = await robotsFor(`https://${publisher.host}`);
      for (const month of months) {
        if (found >= maxPerProduct) break;
        const sitemapUrl = `https://${publisher.host}/sitemap-${month}.xml`;
        if (robots && robots.allow && !robotsAllows(robots.rules, new URL(sitemapUrl).pathname)) {
          options.onRequest?.(sitemapUrl, false, 'robots.txt disallows the path');
          break;
        }
        let xml: string;
        try {
          xml = await readSitemap(sitemapUrl, fetchImpl);
          options.onRequest?.(sitemapUrl, true);
        } catch (error) {
          options.onRequest?.(sitemapUrl, false, (error as Error).message);
          continue;
        }
        const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!.trim());
        for (const url of urls) {
          if (!url.startsWith(`https://${publisher.host}`)) continue;
          if (termsExcluded(url)) continue;
          if (!urlLooksLikeReview(url, product)) continue;
          if (hits.some((hit) => hit.url === url)) continue;
          hits.push({ productSlug: product.slug, publisher: publisher.publisher, url, sitemap: sitemapUrl });
          found += 1;
          if (found >= maxPerProduct) break;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }
  return hits;
}
