import type { D1Database } from './d1';
import { all, exec, one } from './db';
import { ensureNewsroomSchema } from './newsroom';
import { ensureEditorialVoiceSchema, suggestAngle, type Division } from './editorial-voice';

/**
 * Newsroom attention queues.
 *
 * Everything on the editorial dashboard's "needs attention" panel is read from
 * stored rows: drafts, news leads, sources, jobs, score verifications, review
 * candidates, the research sweep and the daemon heartbeat. No metric is invented
 * and nothing here publishes, approves or edits a row.
 *
 * The daemon saves a copy of its heartbeat under the `settings` key
 * `daemon.heartbeat`, so a Worker deployment (which cannot read `.data/logs/`)
 * can still show when the local worker last ran and what failed.
 */

export const HEARTBEAT_KEY = 'daemon.heartbeat';
export const LEAD_RELEVANCE_FLOOR = 40;
export const LEAD_HIGH_RELEVANCE = 70;

export type AttentionSeverity = 'high' | 'medium' | 'low';
export type AttentionArea = 'drafts' | 'leads' | 'sources' | 'jobs' | 'scores' | 'reviews' | 'automation';

export interface AttentionItem {
  key: string;
  severity: AttentionSeverity;
  area: AttentionArea;
  title: string;
  detail: string;
  href: string | null;
  at: string | null;
}

export interface DaemonStepHeartbeat {
  step: string;
  status: string;
  durationMs?: number;
  detail?: string;
  attempts?: number;
}

export interface DaemonHeartbeat {
  updatedAt?: string;
  startedAt?: string;
  mode?: string;
  steps?: string[];
  cyclesCompleted?: number;
  cyclesRequested?: number | string;
  lastOutcome?: string;
  lastError?: string | null;
  nextRunAt?: string | null;
  consecutiveFailedCycles?: number;
  lastCycle?: {
    cycle?: number;
    startedAt?: string;
    finishedAt?: string;
    durationMs?: number;
    mode?: string;
    ok?: boolean;
    error?: string | null;
    steps?: DaemonStepHeartbeat[];
  } | null;
}

export interface HeartbeatSummary {
  present: boolean;
  updatedAt: string | null;
  ageHours: number | null;
  stale: boolean;
  mode: string | null;
  lastOutcome: string | null;
  lastError: string | null;
  nextRunAt: string | null;
  steps: DaemonStepHeartbeat[];
  failedSteps: DaemonStepHeartbeat[];
  source: 'database' | 'none';
}

export interface DraftAttentionRow {
  id: string;
  slug: string;
  title: string;
  division: string;
  status: string;
  created_at: string;
  voiceStatus: string | null;
  factCheckStatus: string | null;
  angle: string | null;
  sourceCount: number;
  severity: AttentionSeverity;
  reasons: string[];
}

export interface DraftCounts {
  total: number;
  flagged: number;
  factCheckOpen: number;
  withReasons: number;
}

export interface LeadCounts {
  totalNew: number;
  ranked: number;
  highRanked: number;
  unranked: number;
  stale: number;
  freshRanked: number;
}

export interface SourceAttentionRow {
  slug: string;
  name: string;
  kind: string;
  last_fetch_at: string | null;
  last_http: number | null;
  last_error: string | null;
  consecutive_failures: number;
}

export interface SourceCounts {
  total: number;
  enabled: number;
  disabled: number;
  failing: number;
  stale: number;
  neverChecked: number;
}

export interface ScoreAttentionRow {
  slug: string;
  name: string;
  spudscore: number | null;
  score_status: string;
  verdict: string | null;
  verified_at: string | null;
  stale: boolean;
}

export interface AttentionCounts {
  items: { high: number; medium: number; low: number; total: number };
  drafts: DraftCounts;
  leads: LeadCounts;
  sources: SourceCounts;
  failedJobs: number;
  scores: { scored: number; needsCheck: number; staleVerification: number };
  reviews: { candidatesPending: number; reviewsPending: number };
  sourcesDue: number;
}

export interface AttentionSummary {
  generatedAt: string;
  counts: AttentionCounts;
  heartbeat: HeartbeatSummary;
  items: AttentionItem[];
  drafts: DraftAttentionRow[];
  failingSources: SourceAttentionRow[];
  staleSources: { slug: string; name: string; last_fetch_at: string | null }[];
  failedJobs: { id: string; started_at: string | null; error: string | null; attempts: number | null }[];
  scoreChecks: ScoreAttentionRow[];
  latestNewsRun: { id: string; started_at: string; status: string; items_new: number } | null;
}

export interface EditorialTopic {
  id: string;
  title: string;
  url: string;
  sourceName: string;
  sourceSlug: string;
  beat: string | null;
  relevance: number | null;
  publishedAt: string | null;
  ageDays: number | null;
  division: string;
  productSlug: string | null;
  components: Record<string, number> | null;
  notes: string[];
  relatedCount: number;
}

export interface ResearchPacket {
  generatedAt: string;
  item: {
    id: string;
    title: string;
    url: string;
    sourceName: string;
    sourceSlug: string;
    beat: string | null;
    relevance: number | null;
    publishedAt: string | null;
    division: string;
    productSlug: string | null;
    summary: string | null;
  };
  related: { title: string; url: string; source?: string }[];
  product: { slug: string; name: string; spudscore: number | null; scoreStatus: string } | null;
  suggestedAngle: string;
  angleNote: string;
  verificationChecklist: string[];
  markdown: string;
}

export interface AttentionOptions {
  now?: Date;
  heartbeatStaleHours?: number;
  sourceStaleHours?: number;
  leadMaxAgeDays?: number;
  topicLimit?: number;
  draftItemLimit?: number;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const SEVERITY_RANK: Record<AttentionSeverity, number> = { high: 0, medium: 1, low: 2 };
const AREA_RANK: Record<AttentionArea, number> = {
  automation: 0,
  drafts: 1,
  sources: 2,
  jobs: 3,
  scores: 4,
  reviews: 5,
  leads: 6,
};

function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function safeOne<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T | null> {
  try {
    return await one<T>(db, sql, params);
  } catch {
    return null;
  }
}

async function safeAll<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T[]> {
  try {
    return await all<T>(db, sql, params);
  } catch {
    return [];
  }
}

async function safeCount(db: D1Database, sql: string, params: unknown[] = []): Promise<number> {
  const row = await safeOne<Record<string, unknown>>(db, sql, params);
  if (!row) return 0;
  const first = Object.values(row)[0];
  return toNumber(first);
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function parseHeartbeatValue(value: string | null | undefined): DaemonHeartbeat | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as DaemonHeartbeat;
  } catch {
    return null;
  }
}

/**
 * Save the daemon heartbeat into `settings` so the dashboard can show it from a
 * Worker. Failures are swallowed: a heartbeat write must never fail a cycle.
 */
export async function saveDaemonHeartbeat(db: D1Database, heartbeat: DaemonHeartbeat): Promise<void> {
  try {
    const value = JSON.stringify(heartbeat).slice(0, 16_000);
    await exec(
      db,
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [HEARTBEAT_KEY, value, heartbeat.updatedAt ?? new Date().toISOString()],
    );
  } catch {
    /* heartbeat persistence is best effort */
  }
}

function summariseHeartbeat(
  raw: DaemonHeartbeat | null,
  updatedAtFallback: string | null,
  now: Date,
  staleHours: number,
): HeartbeatSummary {
  if (!raw) {
    return {
      present: false,
      updatedAt: null,
      ageHours: null,
      stale: false,
      mode: null,
      lastOutcome: null,
      lastError: null,
      nextRunAt: null,
      steps: [],
      failedSteps: [],
      source: 'none',
    };
  }
  const updatedAt = raw.updatedAt ?? updatedAtFallback ?? null;
  const date = parseDate(updatedAt);
  const ageHours = date ? Math.round(((now.getTime() - date.getTime()) / HOUR_MS) * 10) / 10 : null;
  const steps = Array.isArray(raw.lastCycle?.steps) ? raw.lastCycle!.steps! : [];
  const failedSteps = steps.filter((step) => step.status === 'failed' || step.status === 'timeout');
  const stale = ageHours !== null && ageHours > staleHours;
  return {
    present: true,
    updatedAt,
    ageHours,
    stale,
    mode: raw.mode ?? null,
    lastOutcome: raw.lastOutcome ?? null,
    lastError: raw.lastError ?? null,
    nextRunAt: raw.nextRunAt ?? null,
    steps,
    failedSteps,
    source: 'database',
  };
}

interface DraftRow {
  id: string;
  slug: string;
  title: string;
  division: string;
  status: string;
  created_at: string;
  body_md: string;
  voice_status?: string | null;
  fact_check_status?: string | null;
  angle?: string | null;
}

async function loadDrafts(db: D1Database, limit: number): Promise<DraftRow[]> {
  try {
    return await all<DraftRow>(
      db,
      `SELECT id, slug, title, division, status, created_at, body_md,
              voice_status, fact_check_status, angle
         FROM articles
        WHERE is_demo = 0 AND status IN ('draft', 'in_review')
        ORDER BY CASE status WHEN 'in_review' THEN 0 ELSE 1 END, created_at DESC
        LIMIT ?`,
      [limit],
    );
  } catch {
    return safeAll<DraftRow>(
      db,
      `SELECT id, slug, title, division, status, created_at, body_md
         FROM articles
        WHERE is_demo = 0 AND status IN ('draft', 'in_review')
        ORDER BY created_at DESC LIMIT ?`,
      [limit],
    );
  }
}

function draftAttention(row: DraftRow): DraftAttentionRow {
  const voice = row.voice_status ?? null;
  const fact = row.fact_check_status ?? null;
  const sourceCount = (row.body_md.match(/https?:\/\//g) ?? []).length;
  const reasons: { severity: AttentionSeverity; text: string }[] = [];
  if (voice === 'flagged') reasons.push({ severity: 'high', text: 'Brand voice gate flagged this draft' });
  else if (!voice || voice === 'pending') reasons.push({ severity: 'medium', text: 'Brand voice check has not passed' });
  if (!fact || fact !== 'verified') reasons.push({ severity: 'medium', text: `Fact check: ${fact ?? 'not recorded'}` });
  if (sourceCount === 0) reasons.push({ severity: 'high', text: 'No source link in the body' });
  if (!row.angle) reasons.push({ severity: 'low', text: 'No editorial angle recorded' });
  const severity = reasons.reduce<AttentionSeverity>(
    (worst, reason) => (SEVERITY_RANK[reason.severity] < SEVERITY_RANK[worst] ? reason.severity : worst),
    'low',
  );
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    division: row.division,
    status: row.status,
    created_at: row.created_at,
    voiceStatus: voice,
    factCheckStatus: fact,
    angle: row.angle ?? null,
    sourceCount,
    severity,
    reasons: reasons.map((reason) => reason.text),
  };
}

interface TopicRow {
  id: string;
  title: string;
  url: string;
  source_slug: string;
  source_name: string;
  beat: string | null;
  relevance: number | null;
  published_at: string | null;
  division: string;
  product_slug: string | null;
  raw_meta: string | null;
  fetched_at?: string | null;
}

function mapTopic(row: TopicRow, now: Date): EditorialTopic {
  const meta = parseJsonObject(row.raw_meta);
  const discovery = meta.discovery && typeof meta.discovery === 'object' ? (meta.discovery as Record<string, unknown>) : null;
  const rawComponents = discovery?.components && typeof discovery.components === 'object' ? (discovery.components as Record<string, unknown>) : null;
  const components = rawComponents
    ? Object.fromEntries(Object.entries(rawComponents).filter((entry) => typeof entry[1] === 'number')) as Record<string, number>
    : null;
  const notes = Array.isArray(discovery?.notes) ? (discovery!.notes as unknown[]).filter((n): n is string => typeof n === 'string').slice(0, 4) : [];
  const related = Array.isArray(meta.related) ? meta.related : [];
  const published = parseDate(row.published_at);
  const ageDays = published ? Math.max(0, Math.round(((now.getTime() - published.getTime()) / DAY_MS) * 10) / 10) : null;
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    sourceName: row.source_name,
    sourceSlug: row.source_slug,
    beat: row.beat ?? null,
    relevance: row.relevance == null ? null : toNumber(row.relevance),
    publishedAt: row.published_at,
    ageDays,
    division: row.division,
    productSlug: row.product_slug,
    components,
    notes,
    relatedCount: related.length,
  };
}

/**
 * Editorial topic selection. Ranked by stored relevance, then freshness, then
 * date. Rows without a relevance score (the mainstream feeds) come after the
 * ranked leads. Popularity is never an input: the only fields read are stored
 * relevance, dates, beats and source identity.
 */
export async function selectEditorialTopics(
  db: D1Database,
  options: { limit?: number; now?: Date; maxAgeDays?: number } = {},
): Promise<EditorialTopic[]> {
  const now = options.now ?? new Date();
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 25);
  const maxAgeDays = Math.min(Math.max(options.maxAgeDays ?? 21, 1), 120);
  const cutoff = new Date(now.getTime() - maxAgeDays * DAY_MS).toISOString();
  try {
    const rows = await all<TopicRow>(
      db,
      `SELECT id, title, url, source_slug, source_name, beat, relevance, published_at,
              division, product_slug, raw_meta, fetched_at
         FROM news_items
        WHERE status = 'new' AND COALESCE(published_at, fetched_at) >= ?
        ORDER BY CASE WHEN relevance IS NULL THEN 1 ELSE 0 END ASC,
                 COALESCE(relevance, 0) DESC,
                 COALESCE(published_at, fetched_at) DESC
        LIMIT ?`,
      [cutoff, limit],
    );
    return rows.map((row) => mapTopic(row, now));
  } catch {
    const rows = await safeAll<TopicRow>(
      db,
      `SELECT id, title, url, source_slug, source_name,
              NULL AS beat, NULL AS relevance, published_at,
              division, product_slug, raw_meta, fetched_at
         FROM news_items
        WHERE status = 'new' AND COALESCE(published_at, fetched_at) >= ?
        ORDER BY COALESCE(published_at, fetched_at) DESC
        LIMIT ?`,
      [cutoff, limit],
    );
    return rows.map((row) => mapTopic(row, now));
  }
}

const DIVISIONS: Division[] = ['daily_rot', 'deep_fried', 'fresh_spuds', 'labs'];

/**
 * Research packet preparation for one stored lead: everything an editor needs
 * before writing, assembled from stored fields only, plus a verification
 * checklist. Nothing in the packet is a claim: it points at the source.
 */
export async function buildResearchPacket(
  db: D1Database,
  itemId: string,
  now = new Date(),
): Promise<ResearchPacket | null> {
  let row: TopicRow & { summary?: string | null } | null = null;
  try {
    row = await one<TopicRow & { summary: string | null }>(
      db,
      `SELECT id, title, url, source_slug, source_name, beat, relevance, published_at,
              division, product_slug, raw_meta, summary, fetched_at
         FROM news_items WHERE id = ?`,
      [itemId],
    );
  } catch {
    row = await safeOne<TopicRow & { summary: string | null }>(
      db,
      `SELECT id, title, url, source_slug, source_name,
              NULL AS beat, NULL AS relevance, published_at,
              division, product_slug, raw_meta, summary, fetched_at
         FROM news_items WHERE id = ?`,
      [itemId],
    );
  }
  if (!row) return null;

  const meta = parseJsonObject(row.raw_meta);
  const relatedRows = Array.isArray(meta.related) ? meta.related : [];
  const related = relatedRows
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .filter((entry) => typeof entry.url === 'string' && typeof entry.title === 'string')
    .slice(0, 6)
    .map((entry) => ({
      title: String(entry.title),
      url: String(entry.url),
      source: typeof entry.source === 'string' && entry.source ? entry.source : undefined,
    }));

  let product: ResearchPacket['product'] = null;
  if (row.product_slug) {
    const productRow = await safeOne<{ slug: string; name: string; spudscore: number | null; score_status: string }>(
      db,
      'SELECT slug, name, spudscore, score_status FROM products WHERE slug = ? AND is_demo = 0',
      [row.product_slug],
    );
    if (productRow) {
      product = {
        slug: productRow.slug,
        name: productRow.name,
        spudscore: productRow.spudscore == null ? null : toNumber(productRow.spudscore),
        scoreStatus: productRow.score_status,
      };
    }
  }

  const division: Division = DIVISIONS.includes(row.division as Division) ? (row.division as Division) : 'daily_rot';
  const angle = suggestAngle({ title: row.title, summary: row.summary ?? null, division });
  const discovery = meta.discovery && typeof meta.discovery === 'object' ? (meta.discovery as Record<string, unknown>) : null;
  const notes = Array.isArray(discovery?.notes)
    ? (discovery!.notes as unknown[]).filter((n): n is string => typeof n === 'string').slice(0, 5)
    : [];

  const checklist = [
    `Open the source and confirm it still publishes this story: ${row.url}`,
    'Check every number, date, model name and version against the source. Do not copy a figure from a summary.',
    'Quote only words the source itself published, keep any quote short, and link it.',
    product
      ? `Check the product record for ${product.name} before linking it; update a stale price or specification rather than repeating it.`
      : 'Decide whether a product record should be linked; if none exists, say so instead of inventing one.',
    'If two sources disagree, report the conflict and link both instead of choosing one.',
    'Mark the fact-check state only after the source and any primary document have been read.',
  ];
  if (notes.length > 0) {
    checklist.push(`Review the ranking notes before trusting the relevance score: ${notes.join('; ')}`);
  }

  const lines: string[] = [
    `# Research packet: ${row.title}`,
    '',
    `Generated: ${now.toISOString()}`,
    `Lead ID: ${row.id}`,
    '',
    '## The lead',
    `- Source: ${row.source_name} (\`${row.source_slug}\`)`,
    `- Published: ${row.published_at ?? 'not given in the feed'}`,
    `- URL: ${row.url}`,
    `- Division: ${division}`,
    `- Beat: ${row.beat ?? 'unclassified'}`,
    `- Relevance: ${row.relevance == null ? 'not ranked (mainstream feed)' : row.relevance}`,
    `- Product match: ${product ? `${product.name} (${product.slug}), ${product.spudscore == null ? product.scoreStatus : `SpudScore ${product.spudscore}`}` : 'none'}`,
    '',
    '## Feed summary (attributed, not verified)',
    '',
    row.summary?.trim() ? row.summary.trim() : '_The feed carried no summary. Read the source and write the report; nothing has been inferred._',
    '',
    '## Ranking notes',
    '',
    notes.length > 0 ? notes.map((note) => `- ${note}`).join('\n') : '- No ranking notes stored for this item.',
    '',
    '## Related coverage stored with the lead',
    '',
    related.length > 0
      ? related.map((entry) => `- ${entry.title}${entry.source ? ` (${entry.source})` : ''}: ${entry.url}`).join('\n')
      : '- No related coverage stored.',
    '',
    '## Suggested angle',
    '',
    `${angle.angle}`,
    '',
    angle.note ? `_${angle.note}_` : '',
    '',
    '## Verification checklist',
    '',
    checklist.map((entry, index) => `${index + 1}. ${entry}`).join('\n'),
    '',
    '## What automation did not do',
    '',
    '- It did not read the article body beyond the feed summary.',
    '- It did not verify a claim, a number or a quotation.',
    '- It did not write or publish an article.',
    '',
  ];

  return {
    generatedAt: now.toISOString(),
    item: {
      id: row.id,
      title: row.title,
      url: row.url,
      sourceName: row.source_name,
      sourceSlug: row.source_slug,
      beat: row.beat ?? null,
      relevance: row.relevance == null ? null : toNumber(row.relevance),
      publishedAt: row.published_at,
      division,
      productSlug: row.product_slug ?? null,
      summary: row.summary ?? null,
    },
    related,
    product,
    suggestedAngle: angle.angle,
    angleNote: angle.note,
    verificationChecklist: checklist,
    markdown: lines.filter((line, index, list) => !(line === '' && list[index - 1] === '')).join('\n'),
  };
}

export async function newsroomAttention(db: D1Database, options: AttentionOptions = {}): Promise<AttentionSummary> {
  const now = options.now ?? new Date();
  const heartbeatStaleHours = options.heartbeatStaleHours ?? 36;
  const sourceStaleHours = options.sourceStaleHours ?? 48;
  const leadMaxAgeDays = options.leadMaxAgeDays ?? 21;
  const draftItemLimit = options.draftItemLimit ?? 12;

  await ensureNewsroomSchema(db).catch(() => undefined);
  await ensureEditorialVoiceSchema(db).catch(() => undefined);

  // --- daemon heartbeat -----------------------------------------------------
  const heartbeatRow = await safeOne<{ value: string; updated_at: string | null }>(
    db,
    'SELECT value, updated_at FROM settings WHERE key = ?',
    [HEARTBEAT_KEY],
  );
  const rawHeartbeat = parseHeartbeatValue(heartbeatRow?.value);
  const heartbeat = summariseHeartbeat(rawHeartbeat, heartbeatRow?.updated_at ?? null, now, heartbeatStaleHours);

  // --- drafts waiting for an editor ----------------------------------------
  const draftRows = await loadDrafts(db, 100);
  const drafts = draftRows.map(draftAttention);
  const draftsWithReasons = drafts.filter((draft) => draft.reasons.length > 0);
  const draftCounts: DraftCounts = {
    total: await safeCount(db, "SELECT COUNT(*) AS c FROM articles WHERE is_demo = 0 AND status IN ('draft', 'in_review')"),
    flagged: await safeCount(
      db,
      "SELECT COUNT(*) AS c FROM articles WHERE is_demo = 0 AND status IN ('draft', 'in_review') AND voice_status = 'flagged'",
    ),
    factCheckOpen: await safeCount(
      db,
      "SELECT COUNT(*) AS c FROM articles WHERE is_demo = 0 AND status IN ('draft', 'in_review') AND COALESCE(fact_check_status, 'unchecked') <> 'verified'",
    ),
    withReasons: draftsWithReasons.length,
  };
  if (draftCounts.total === 0) draftCounts.total = drafts.length;

  // --- news leads -----------------------------------------------------------
  const staleCutoff = new Date(now.getTime() - 30 * DAY_MS).toISOString();
  const freshCutoff = new Date(now.getTime() - leadMaxAgeDays * DAY_MS).toISOString();
  let leadCounts: LeadCounts;
  const leadRow = await safeOne<{
    total_new: number;
    ranked: number;
    high_ranked: number;
    unranked: number;
    stale: number;
    fresh_ranked: number;
  }>(
    db,
    `SELECT COUNT(*) AS total_new,
            SUM(CASE WHEN relevance IS NOT NULL AND relevance >= ? THEN 1 ELSE 0 END) AS ranked,
            SUM(CASE WHEN relevance IS NOT NULL AND relevance >= ? THEN 1 ELSE 0 END) AS high_ranked,
            SUM(CASE WHEN relevance IS NULL THEN 1 ELSE 0 END) AS unranked,
            SUM(CASE WHEN COALESCE(published_at, fetched_at) < ? THEN 1 ELSE 0 END) AS stale,
            SUM(CASE WHEN relevance IS NOT NULL AND relevance >= ? AND COALESCE(published_at, fetched_at) >= ? THEN 1 ELSE 0 END) AS fresh_ranked
       FROM news_items WHERE status = 'new'`,
    [LEAD_RELEVANCE_FLOOR, LEAD_HIGH_RELEVANCE, staleCutoff, LEAD_RELEVANCE_FLOOR, freshCutoff],
  );
  if (leadRow) {
    leadCounts = {
      totalNew: toNumber(leadRow.total_new),
      ranked: toNumber(leadRow.ranked),
      highRanked: toNumber(leadRow.high_ranked),
      unranked: toNumber(leadRow.unranked),
      stale: toNumber(leadRow.stale),
      freshRanked: toNumber(leadRow.fresh_ranked),
    };
  } else {
    leadCounts = {
      totalNew: await safeCount(db, "SELECT COUNT(*) AS c FROM news_items WHERE status = 'new'"),
      ranked: 0,
      highRanked: 0,
      unranked: 0,
      stale: await safeCount(db, "SELECT COUNT(*) AS c FROM news_items WHERE status = 'new' AND COALESCE(published_at, fetched_at) < ?", [staleCutoff]),
      freshRanked: 0,
    };
  }

  // --- research feeds -------------------------------------------------------
  const sourceRows = await safeAll<{
    slug: string;
    name: string;
    kind: string;
    enabled: number;
    last_fetch_at: string | null;
    last_status: string | null;
    last_http: number | null;
    last_error: string | null;
    consecutive_failures: number;
  }>(
    db,
    `SELECT slug, name, kind, enabled, last_fetch_at, last_status, last_http, last_error, consecutive_failures
       FROM news_sources ORDER BY name`,
  );
  const failingSources: SourceAttentionRow[] = sourceRows
    .filter((source) => source.enabled === 1 && toNumber(source.consecutive_failures) > 0)
    .map((source) => ({
      slug: source.slug,
      name: source.name,
      kind: source.kind,
      last_fetch_at: source.last_fetch_at,
      last_http: source.last_http,
      last_error: source.last_error,
      consecutive_failures: toNumber(source.consecutive_failures),
    }));
  const staleSourceRows = sourceRows.filter((source) => {
    if (source.enabled !== 1) return false;
    const fetched = parseDate(source.last_fetch_at);
    if (!fetched) return true;
    return now.getTime() - fetched.getTime() > sourceStaleHours * HOUR_MS;
  });
  const staleSources = staleSourceRows.map((source) => ({
    slug: source.slug,
    name: source.name,
    last_fetch_at: source.last_fetch_at,
  }));
  const neverChecked = sourceRows.filter((source) => source.enabled === 1 && !source.last_fetch_at).length;
  const enabledSources = sourceRows.filter((source) => source.enabled === 1).length;
  const sourceCounts: SourceCounts = {
    total: sourceRows.length,
    enabled: enabledSources,
    disabled: sourceRows.length - enabledSources,
    failing: failingSources.length,
    stale: staleSources.length,
    neverChecked,
  };

  // --- failed ingestion jobs and recent newsroom runs -----------------------
  const failedJobRows = await safeAll<{ id: string; started_at: string | null; error: string | null; attempts: number | null }>(
    db,
    "SELECT id, started_at, error, attempts FROM ingestion_jobs WHERE status = 'failed' ORDER BY rowid DESC LIMIT 10",
  );
  const latestRun = await safeOne<{ id: string; started_at: string; status: string; items_new: number }>(
    db,
    'SELECT id, started_at, status, items_new FROM news_runs ORDER BY started_at DESC LIMIT 1',
  );

  // --- score verifications --------------------------------------------------
  const scoreRows = await safeAll<{
    slug: string;
    name: string;
    spudscore: number | null;
    score_status: string;
    verdict: string | null;
    verified_at: string | null;
  }>(
    db,
    `SELECT p.slug, p.name, p.spudscore, p.score_status,
            (SELECT v.verdict FROM score_verifications v WHERE v.product_id = p.id ORDER BY v.created_at DESC, v.rowid DESC LIMIT 1) AS verdict,
            (SELECT v.created_at FROM score_verifications v WHERE v.product_id = p.id ORDER BY v.created_at DESC, v.rowid DESC LIMIT 1) AS verified_at
       FROM products p
      WHERE p.is_demo = 0 AND (p.spudscore IS NOT NULL OR p.score_status <> 'unrated')
      ORDER BY p.spudscore DESC`,
  );
  const scoreChecks: ScoreAttentionRow[] = scoreRows.map((row) => {
    const verified = parseDate(row.verified_at);
    const staleVerification = !verified || now.getTime() - verified.getTime() >= 72 * HOUR_MS;
    return {
      slug: row.slug,
      name: row.name,
      spudscore: row.spudscore == null ? null : toNumber(row.spudscore),
      score_status: row.score_status,
      verdict: row.verdict ?? null,
      verified_at: row.verified_at ?? null,
      stale: staleVerification,
    };
  });
  const scoresNeedingCheck = scoreChecks.filter((row) => row.verdict !== 'ok');
  const staleVerification = scoreChecks.filter((row) => row.verdict === 'ok' && row.stale);

  // --- reviews and research sources due -------------------------------------
  const candidatesPending = await safeCount(db, "SELECT COUNT(*) AS c FROM review_candidates WHERE status = 'candidate'");
  const reviewsPending = await safeCount(db, "SELECT COUNT(*) AS c FROM reviews WHERE status = 'pending' AND is_demo = 0");
  const sourcesDue = await safeCount(
    db,
    'SELECT COUNT(*) AS c FROM sources WHERE enabled = 1 AND (next_run_at IS NULL OR next_run_at <= ?)',
    [now.toISOString()],
  );

  // --- build attention items ------------------------------------------------
  const items: AttentionItem[] = [];
  const hasActivity =
    draftCounts.total > 0 || leadCounts.totalNew > 0 || sourceRows.length > 0 || scoreChecks.length > 0 || toNumber(latestRun ? 1 : 0) > 0;

  if (heartbeat.present) {
    if (heartbeat.lastOutcome === 'failed') {
      items.push({
        key: 'daemon:failed',
        severity: 'high',
        area: 'automation',
        title: 'The last daemon cycle failed',
        detail: heartbeat.lastError ?? 'The heartbeat records a failed outcome with no error message.',
        href: '/admin/health',
        at: heartbeat.updatedAt,
      });
    }
    if (heartbeat.failedSteps.length > 0) {
      items.push({
        key: 'daemon:steps',
        severity: 'high',
        area: 'automation',
        title: `${heartbeat.failedSteps.length} daemon step(s) failed or timed out in the last cycle`,
        detail: heartbeat.failedSteps.map((step) => `${step.step}: ${step.detail ?? step.status}`).join(' · ').slice(0, 500),
        href: '/admin/health',
        at: heartbeat.updatedAt,
      });
    }
    if (heartbeat.stale) {
      items.push({
        key: 'daemon:stale',
        severity: 'medium',
        area: 'automation',
        title: `Daemon heartbeat is ${Math.round(heartbeat.ageHours ?? 0)} hours old`,
        detail: `Last updated ${heartbeat.updatedAt ?? 'unknown'}. If the Windows task is registered, check that it is running; if not, run one cycle or register the task.`,
        href: '/admin/health',
        at: heartbeat.updatedAt,
      });
    }
  } else if (hasActivity) {
    items.push({
      key: 'daemon:missing',
      severity: 'medium',
      area: 'automation',
      title: 'No daemon heartbeat is stored in this database',
      detail:
        'The dashboard reads the heartbeat the worker saves under settings (daemon.heartbeat). Run one daemon cycle or the attention CLI to confirm the loop is alive.',
      href: '/admin/health',
      at: null,
    });
  }

  for (const draft of draftsWithReasons.slice(0, draftItemLimit)) {
    items.push({
      key: `draft:${draft.id}`,
      severity: draft.severity,
      area: 'drafts',
      title: `${draft.status === 'in_review' ? 'In review' : 'Draft'}: ${draft.title}`,
      detail: draft.reasons.join('. '),
      href: `/admin/articles/${draft.id}`,
      at: draft.created_at,
    });
  }

  for (const source of failingSources.slice(0, 8)) {
    items.push({
      key: `source:${source.slug}`,
      severity: 'high',
      area: 'sources',
      title: `Feed is failing: ${source.name}`,
      detail: `${source.consecutive_failures} consecutive failure(s)${source.last_http ? ` · HTTP ${source.last_http}` : ''}${source.last_error ? ` · ${source.last_error}` : ''}`.slice(0, 400),
      href: '/admin/newsroom',
      at: source.last_fetch_at,
    });
  }
  if (staleSources.length > 0) {
    items.push({
      key: 'sources:stale',
      severity: 'medium',
      area: 'sources',
      title: `${staleSources.length} enabled source(s) have not been checked in ${sourceStaleHours} hours`,
      detail: staleSources.slice(0, 6).map((source) => `${source.name} (${source.last_fetch_at ? `last ${source.last_fetch_at}` : 'never'})`).join(', '),
      href: '/admin/newsroom',
      at: null,
    });
  }

  for (const job of failedJobRows) {
    items.push({
      key: `job:${job.id}`,
      severity: 'medium',
      area: 'jobs',
      title: 'Ingestion job failed',
      detail: `${job.id.slice(0, 12)} · attempts ${job.attempts ?? 0}${job.error ? ` · ${job.error}` : ''}`.slice(0, 400),
      href: '/admin/health',
      at: job.started_at,
    });
  }
  if (latestRun && (latestRun.status === 'failed' || latestRun.status === 'completed_with_failures')) {
    items.push({
      key: 'newsrun:latest',
      severity: latestRun.status === 'failed' ? 'high' : 'medium',
      area: 'automation',
      title: `The latest newsroom cycle finished: ${latestRun.status}`,
      detail: `Started ${latestRun.started_at}; ${toNumber(latestRun.items_new)} new item(s). Open the health page for the per-feed result.`,
      href: '/admin/health',
      at: latestRun.started_at,
    });
  }
  if (latestRun && latestRun.status === 'running') {
    const started = parseDate(latestRun.started_at);
    if (started && now.getTime() - started.getTime() > HOUR_MS) {
      items.push({
        key: 'newsrun:stuck',
        severity: 'medium',
        area: 'automation',
        title: 'A newsroom cycle has been marked running for over an hour',
        detail: `Started ${latestRun.started_at}. The process may have stopped before finishing the run row.`,
        href: '/admin/health',
        at: latestRun.started_at,
      });
    }
  }

  for (const score of scoresNeedingCheck.slice(0, 8)) {
    items.push({
      key: `score:${score.slug}`,
      severity: 'high',
      area: 'scores',
      title: `Score needs a check: ${score.name}`,
      detail: `SpudScore ${score.spudscore == null ? '—' : score.spudscore.toFixed(1)} (${score.score_status}); newest verification verdict: ${score.verdict ?? 'missing'}. Run bun run scripts/verify-scores.ts${score.verdict ? ' --fix' : ''}.`,
      href: '/admin/reviews',
      at: score.verified_at,
    });
  }
  if (staleVerification.length > 0) {
    items.push({
      key: 'scores:stale-verification',
      severity: 'medium',
      area: 'scores',
      title: `${staleVerification.length} scored product(s) have not been re-verified in 72 hours`,
      detail: staleVerification.slice(0, 6).map((row) => row.name).join(', '),
      href: '/admin/reviews',
      at: null,
    });
  }

  if (candidatesPending > 0) {
    items.push({
      key: 'reviews:candidates',
      severity: 'medium',
      area: 'reviews',
      title: `${candidatesPending} review candidate(s) await a decision`,
      detail: 'Accept or reject each candidate on the Review aggregation page. Nothing is accepted automatically.',
      href: '/admin/reviews',
      at: null,
    });
  }
  if (reviewsPending > 0) {
    items.push({
      key: 'reviews:pending',
      severity: 'medium',
      area: 'reviews',
      title: `${reviewsPending} review(s) are pending moderation`,
      detail: 'Open the Review aggregation page to accept, flag a conflict or reject them.',
      href: '/admin/reviews',
      at: null,
    });
  }

  if (leadCounts.stale > 0) {
    items.push({
      key: 'leads:stale',
      severity: 'low',
      area: 'leads',
      title: `${leadCounts.stale} unused lead(s) are older than 30 days`,
      detail: 'Automation ignores stale leads when it drafts. They stay in the store; there is no bulk dismiss action yet.',
      href: '/admin/newsroom',
      at: null,
    });
  }
  if (leadCounts.freshRanked === 0 && leadCounts.totalNew > 0) {
    items.push({
      key: 'leads:no-ranked',
      severity: 'low',
      area: 'leads',
      title: 'No fresh ranked leads are waiting',
      detail: 'Run the discovery step to refresh the relevance-ranked queue, or let the daemon run its next scheduled cycle.',
      href: '/admin/newsroom',
      at: null,
    });
  }

  items.sort((a, b) => {
    const sev = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sev !== 0) return sev;
    const area = AREA_RANK[a.area] - AREA_RANK[b.area];
    if (area !== 0) return area;
    return String(b.at ?? '').localeCompare(String(a.at ?? ''));
  });

  const counts: AttentionCounts = {
    items: {
      high: items.filter((item) => item.severity === 'high').length,
      medium: items.filter((item) => item.severity === 'medium').length,
      low: items.filter((item) => item.severity === 'low').length,
      total: items.length,
    },
    drafts: draftCounts,
    leads: leadCounts,
    sources: sourceCounts,
    failedJobs: failedJobRows.length,
    scores: {
      scored: scoreChecks.length,
      needsCheck: scoresNeedingCheck.length,
      staleVerification: staleVerification.length,
    },
    reviews: { candidatesPending, reviewsPending },
    sourcesDue,
  };

  return {
    generatedAt: now.toISOString(),
    counts,
    heartbeat,
    items: items.slice(0, 40),
    drafts: draftsWithReasons.slice(0, 20),
    failingSources,
    staleSources,
    failedJobs: failedJobRows,
    scoreChecks: scoreChecks.slice(0, 20),
    latestNewsRun: latestRun
      ? { id: latestRun.id, started_at: latestRun.started_at, status: latestRun.status, items_new: toNumber(latestRun.items_new) }
      : null,
  };
}

export function formatAttentionReport(summary: AttentionSummary): string {
  const c = summary.counts;
  const lines: string[] = [
    'The Rotten Potato — newsroom attention',
    `Generated: ${summary.generatedAt}`,
    '',
    `Open items: ${c.items.total} (high ${c.items.high}, medium ${c.items.medium}, low ${c.items.low})`,
    `Drafts waiting for an editor: ${c.drafts.total} (flagged ${c.drafts.flagged}, fact check open ${c.drafts.factCheckOpen})`,
    `Unused leads: ${c.leads.totalNew} (ranked ${c.leads.ranked}, high ${c.leads.highRanked}, fresh ranked ${c.leads.freshRanked}, stale ${c.leads.stale})`,
    `Research feeds: ${c.sources.enabled}/${c.sources.total} enabled · failing ${c.sources.failing} · stale ${c.sources.stale}`,
    `Failed ingestion jobs: ${c.failedJobs} · scores needing check: ${c.scores.needsCheck} (stale verification ${c.scores.staleVerification})`,
    `Review candidates pending: ${c.reviews.candidatesPending} · pending reviews: ${c.reviews.reviewsPending} · research sources due: ${c.sourcesDue}`,
    `Daemon heartbeat: ${
      summary.heartbeat.present
        ? `${summary.heartbeat.lastOutcome ?? 'unknown'} · updated ${summary.heartbeat.updatedAt ?? 'unknown'}${summary.heartbeat.stale ? ' (STALE)' : ''}`
        : 'not stored in this database'
    }`,
    '',
  ];
  if (summary.items.length === 0) {
    lines.push('Needs attention: nothing.');
  } else {
    lines.push('Needs attention:');
    for (const item of summary.items) {
      lines.push(`  [${item.severity.toUpperCase()}] (${item.area}) ${item.title} — ${item.detail}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function formatTopicsReport(topics: EditorialTopic[]): string {
  if (topics.length === 0) return 'Topic selection: no fresh leads are stored.\n';
  const lines = ['The Rotten Potato — editorial topic selection (stored relevance, then freshness)', ''];
  topics.forEach((topic, index) => {
    lines.push(
      `${index + 1}. ${topic.title}`,
      `   ${topic.sourceName} · ${topic.beat ?? 'unclassified'} · relevance ${topic.relevance ?? 'n/a'} · ${topic.publishedAt ?? 'undated'}`,
      `   ${topic.url}`,
    );
  });
  lines.push('');
  return lines.join('\n');
}
