import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, raw, type RawHtml } from '../lib/html';
import { formatDate, formatRelative } from '../lib/format';
import { adminShell } from './admin';
import { emptyState } from './components';
import type { AttentionSeverity, AttentionSummary, EditorialTopic } from '../lib/newsroom-attention';

/**
 * The owner's editorial control centre.
 *
 * Three pages share one tab strip: the research desk, the review aggregation
 * queue and the automation health page. Nothing here publishes an article: it
 * shows what the automated systems did, what is waiting for a human, and what is
 * blocked.
 */

export type StudioSection = 'newsroom' | 'reviews' | 'health';

interface Tab {
  key: StudioSection | 'media' | 'articles' | 'overview';
  href: string;
  label: string;
}

const TABS: Tab[] = [
  { key: 'overview', href: '/admin', label: 'Overview' },
  { key: 'newsroom', href: '/admin/newsroom', label: 'Newsroom' },
  { key: 'reviews', href: '/admin/reviews', label: 'Reviews' },
  { key: 'health', href: '/admin/health', label: 'Health' },
  { key: 'media', href: '/admin/media', label: 'Media' },
  { key: 'articles', href: '/admin/articles', label: 'Articles' },
];

export function studioTabs(active: StudioSection): RawHtml {
  // Reuses the existing filter bar and button classes: no new stylesheet.
  return html`<nav class="admin-filter" aria-label="Editorial sections">
    ${TABS.map(
      (tab) => html`<a class="btn ${tab.key === active ? '' : 'btn--ghost'} btn--sm" href="${tab.href}"
        ${tab.key === active ? raw('aria-current="page"') : null}>${tab.label}</a>`,
    )}
  </nav>`;
}

function bytesLabel(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'Unknown';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function divisionLabel(value: string): string {
  if (value === 'daily_rot') return 'Daily Rot';
  if (value === 'deep_fried') return 'Deep Fried';
  if (value === 'fresh_spuds') return 'Fresh Spuds';
  if (value === 'labs') return 'Potato Labs';
  return value;
}

function statusTag(value: string): RawHtml {
  return html`<span class="tag tag--status">${value}</span>`;
}

// ---------------------------------------------------------------------------
// Newsroom
// ---------------------------------------------------------------------------

export interface NewsDraftRow {
  id: string;
  slug: string;
  title: string;
  division: string;
  status: string;
  created_at: string;
  published_at: string | null;
  source_count: number;
  /** Added by the series and editorial-voice modules; null when not recorded. */
  series?: string | null;
  angle?: string | null;
  angle_note?: string | null;
  voice_status?: string | null;
  voice_version?: string | null;
  fact_check_status?: string | null;
}

function optionalTag(value: string | null | undefined, fallback = 'not recorded'): RawHtml {
  if (!value) return html`<span class="muted">${fallback}</span>`;
  return statusTag(value);
}

function severityTag(severity: AttentionSeverity): RawHtml {
  const label = severity === 'high' ? 'High' : severity === 'medium' ? 'Medium' : 'Low';
  return html`<span class="tag tag--status">${label}</span>`;
}

/** What needs a human, read from stored rows. No figure here is invented. */
function attentionPanel(attention: AttentionSummary): RawHtml {
  const c = attention.counts;
  const hb = attention.heartbeat;
  return html`<section class="admin-panel admin-panel--spaced" id="attention">
    <h2 class="admin-panel__title">Needs attention</h2>
    <p class="evidence-note">
      Built from stored rows: drafts, leads, sources, jobs, score verifications, review candidates and the worker
      heartbeat. Automation never publishes, accepts a review candidate or edits a score from here.
    </p>
    <div class="stat-strip">
      <div class="stat-strip__item"><span class="stat-strip__value">${c.items.high}</span><span class="stat-strip__label">High priority</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${c.items.medium}</span><span class="stat-strip__label">Medium priority</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${c.items.low}</span><span class="stat-strip__label">Low priority</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${c.drafts.total}</span><span class="stat-strip__label">Drafts awaiting an editor</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${c.leads.freshRanked}</span><span class="stat-strip__label">Fresh ranked leads</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${c.scores.needsCheck}</span><span class="stat-strip__label">Scores needing a check</span></div>
    </div>
    <dl class="kv">
      <dt>Daemon heartbeat</dt>
      <dd>
        ${hb.present
          ? html`${hb.lastOutcome ?? 'unknown'} · updated ${hb.updatedAt ? formatRelative(hb.updatedAt) : 'unknown'}${hb.stale ? html` · <strong>stale</strong>` : null}${hb.nextRunAt ? html` · next ${formatDate(hb.nextRunAt)}` : null}`
          : html`Not stored in this database yet. Run one daemon cycle; the worker saves its heartbeat under <span class="mono">settings</span>.`}
      </dd>
      <dt>Last cycle steps</dt>
      <dd>
        ${hb.steps.length === 0
          ? html`<span class="muted">No step detail recorded.</span>`
          : hb.steps.map(
              (step) => html`<span class="mono">${step.step}</span> ${statusTag(step.status)}${step.detail ? html` <span class="muted">· ${step.detail}</span>` : null}<br />`,
            )}
      </dd>
      <dt>Latest newsroom run</dt>
      <dd>
        ${attention.latestNewsRun
          ? html`${statusTag(attention.latestNewsRun.status)} · ${formatDate(attention.latestNewsRun.started_at)} · ${attention.latestNewsRun.items_new} new item(s)`
          : html`<span class="muted">No newsroom run is on record.</span>`}
      </dd>
      <dt>Other queues</dt>
      <dd>
        ${c.drafts.flagged} voice-flagged · ${c.drafts.factCheckOpen} fact check open · ${c.leads.totalNew} unused leads (${c.leads.stale} stale) ·
        ${c.sources.failing} failing feed(s), ${c.sources.stale} stale · ${c.failedJobs} failed job(s) ·
        ${c.reviews.candidatesPending} review candidate(s), ${c.reviews.reviewsPending} pending review(s) · ${c.sourcesDue} research source(s) due
      </dd>
    </dl>
    ${attention.items.length === 0
      ? html`<p class="muted">Nothing needs a human right now. The queues above were checked and are clear.</p>`
      : html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Priority</th><th>Area</th><th>What needs a human</th><th>Detail</th><th>Open</th></tr></thead>
          <tbody>
            ${attention.items.map(
              (item) => html`<tr>
                <td>${severityTag(item.severity)}</td>
                <td class="mono">${item.area}</td>
                <td>${item.title}</td>
                <td class="muted">${item.detail}</td>
                <td>${item.href ? html`<a class="btn btn--ghost btn--sm" href="${item.href}">Open</a>` : html`<span class="muted">—</span>`}</td>
              </tr>`,
            )}
          </tbody>
        </table></div>`}
  </section>`;
}

/** Ranked unused leads. The ranking is stored relevance and freshness, not popularity. */
function topicsPanel(topics: EditorialTopic[]): RawHtml {
  return html`<section class="admin-panel admin-panel--spaced" id="topics">
    <h2 class="admin-panel__title">Editorial topic selection</h2>
    <p class="evidence-note">
      The highest stored relevance first, then the freshest. Popularity, star counts and page views are never inputs.
      A lead is a starting point, not a story: open the source, verify it, then draft deliberately.
    </p>
    ${topics.length === 0
      ? html`<p class="muted">No fresh lead is stored within the last 21 days. Run discovery to refresh the queue.</p>`
      : html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>#</th><th>Lead</th><th>Beat</th><th>Relevance</th><th>Source</th><th>Published</th></tr></thead>
          <tbody>
            ${topics.map(
              (topic, index) => html`<tr>
                <td class="mono">${index + 1}</td>
                <td>
                  <a href="${topic.url}" rel="noopener noreferrer nofollow">${topic.title}</a>
                  ${topic.notes.length > 0 ? html`<br /><span class="muted">${topic.notes.join(' · ')}</span>` : null}
                </td>
                <td class="mono">${topic.beat ?? '—'}</td>
                <td class="mono">${topic.relevance == null ? 'unranked' : topic.relevance}</td>
                <td>${topic.sourceName}</td>
                <td class="mono">${topic.publishedAt ? formatDate(topic.publishedAt) : 'undated'}</td>
              </tr>`,
            )}
          </tbody>
        </table></div>`}
  </section>`;
}

export interface HeroMissingRow {
  id: string;
  slug: string;
  title: string;
  division: string;
  status: string;
}

export interface SourceRow {
  slug: string;
  name: string;
  kind: string;
  enabled: number;
  note: string | null;
  last_fetch_at: string | null;
  last_status: string | null;
  last_http: number | null;
  last_error: string | null;
  consecutive_failures: number;
  items_total: number;
}

export interface RunRow {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  sources_run: number;
  items_found: number;
  items_new: number;
  items_duplicate: number;
  items_queued: number;
}

export function newsroomPage(
  c: Context<AppEnv>,
  data: {
    items: { total: number; new: number; used: number; duplicate: number; rejected: number };
    byDivision: Record<string, number>;
    drafts: NewsDraftRow[];
    draftTotal: number;
    missingHeroes: HeroMissingRow[];
    sources: SourceRow[];
    runs: RunRow[];
    attention?: AttentionSummary | null;
    topics?: EditorialTopic[];
    notice?: string;
    error?: string;
  },
): RawHtml {
  const enabled = data.sources.filter((source) => source.enabled === 1);
  const failing = data.sources.filter((source) => source.consecutive_failures > 0);

  const body = html`
    ${studioTabs('newsroom')}
    <p class="admin-lede">
      Research runs against registered machine-readable feeds. It stores items, removes duplicates and drafts articles
      with their sources. No draft is published from this page: open it in the article editor, check the evidence and
      publish it deliberately.
    </p>

    ${data.attention ? attentionPanel(data.attention) : null}
    ${topicsPanel(data.topics ?? [])}

    <div class="stat-strip">
      <div class="stat-strip__item"><span class="stat-strip__value">${data.items.total}</span><span class="stat-strip__label">Stories seen</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.items.new}</span><span class="stat-strip__label">Waiting for a draft</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.items.used}</span><span class="stat-strip__label">Drafted</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.items.duplicate}</span><span class="stat-strip__label">Duplicates rejected</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.draftTotal}</span><span class="stat-strip__label">Drafts in the queue</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${enabled.length}/${data.sources.length}</span><span class="stat-strip__label">Feeds enabled</span></div>
    </div>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Run a research cycle</h2>
      <p class="evidence-note">
        A cycle fetches every enabled feed, rejects duplicates and adds new items. A draft cycle then turns unused items
        into drafts. Both actions are written to the audit log. Feeds are read only; no page is scraped.
      </p>
      <div class="admin-row-actions">
        <form method="post" action="/admin/newsroom/run" class="inline-form">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <label class="visually-hidden" for="run-limit">Feeds to check</label>
          <input class="input input--narrow" id="run-limit" name="limit" inputmode="numeric" value="6" />
          <button class="btn btn--sm" type="submit">Fetch feeds now</button>
        </form>
        <form method="post" action="/admin/newsroom/run" class="inline-form">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <input type="hidden" name="dry_run" value="1" />
          <label class="visually-hidden" for="dry-limit">Feeds to check</label>
          <input class="input input--narrow" id="dry-limit" name="limit" inputmode="numeric" value="6" />
          <button class="btn btn--ghost btn--sm" type="submit">Dry run</button>
        </form>
        <form method="post" action="/admin/newsroom/drafts" class="inline-form">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <label class="visually-hidden" for="draft-limit">Drafts to build</label>
          <input class="input input--narrow" id="draft-limit" name="limit" inputmode="numeric" value="5" />
          <button class="btn btn--sm" type="submit">Build drafts</button>
        </form>
        <a class="btn btn--ghost btn--sm" href="/admin/articles?status=draft">Open the article queue</a>
      </div>
      <p class="evidence-note">
        A request has a short time budget, so the fetch action processes a few feeds at a time. For a full cycle run
        <span class="mono">bun run scripts/newsroom.ts --run --live</span> on the server.
      </p>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Editorial queue</h2>
      ${data.drafts.length === 0
        ? emptyState('No drafts yet', 'Run a research cycle, then build drafts. A draft carries its source links and waits here until an editor publishes it.')
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Title</th><th>Section</th><th>Status</th><th>Angle</th><th>Voice</th><th>Fact check</th><th>Sources</th><th>Created</th><th></th></tr></thead>
            <tbody>
              ${data.drafts.map(
                (row) => html`<tr>
                  <td><a href="/article/${row.slug}">${row.title}</a><br /><span class="mono muted">${row.slug}</span>${row.series ? html`<br /><span class="tag tag--status">${row.series}</span>` : null}</td>
                  <td>${divisionLabel(row.division)}</td>
                  <td>${statusTag(row.status)}</td>
                  <td>${row.angle ? html`${row.angle}${row.angle_note ? html`<br /><span class="muted">${row.angle_note}</span>` : null}` : html`<span class="muted">Not chosen</span>`}</td>
                  <td>${optionalTag(row.voice_status)}${row.voice_version ? html`<br /><span class="mono muted">${row.voice_version}</span>` : null}</td>
                  <td>${optionalTag(row.fact_check_status)}</td>
                  <td class="mono">${row.source_count}</td>
                  <td class="mono">${formatDate(row.created_at)}</td>
                  <td class="admin-row-actions"><a class="btn btn--ghost btn--sm" href="/admin/articles/${row.id}">Edit</a></td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
      <p class="evidence-note">A draft is not public. The public article page only serves a row whose status is published.</p>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Drafts without an image</h2>
      ${data.missingHeroes.length === 0
        ? html`<p class="muted">Every draft has a hero image recorded, or none exist.</p>`
        : html`<ul>
            ${data.missingHeroes.map(
              (row) => html`<li><a href="/admin/articles/${row.id}">${row.title}</a> <span class="mono muted">${divisionLabel(row.division)} · ${row.status}</span></li>`,
            )}
          </ul>
          <p class="evidence-note">
            The article page falls back to a plain cover with the section name. Attach an approved product photograph, a
            press image with its source, or an original chart; do not use a mascot on every story.
          </p>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Research sources</h2>
      ${data.sources.length === 0
        ? emptyState('No feeds registered', 'The feed registry is created on first run. Use the fetch action or the CLI to register and check the built-in feeds.')
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Source</th><th>Type</th><th>On</th><th>Last fetch</th><th>Status</th><th>Failures</th><th>Items</th></tr></thead>
            <tbody>
              ${data.sources.map(
                (source) => html`<tr>
                  <td>${source.name}<br /><span class="mono muted">${source.slug}</span></td>
                  <td class="mono">${source.kind}</td>
                  <td>${source.enabled ? 'Yes' : 'No'}</td>
                  <td class="mono">${source.last_fetch_at ? formatRelative(source.last_fetch_at) : 'Never'}</td>
                  <td>${source.last_status ? statusTag(source.last_status) : html`<span class="muted">Never run</span>`}${source.last_http ? html`<br /><span class="mono muted">HTTP ${source.last_http}</span>` : null}</td>
                  <td class="mono">${source.consecutive_failures}</td>
                  <td class="mono">${source.items_total}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
      ${failing.length > 0
        ? html`<p class="form-error" role="alert">${failing.length} feed(s) are failing: ${failing.map((source) => source.name).join(', ')}. A disabled feed stays in the list with its last error.</p>`
        : null}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Recent research cycles</h2>
      ${data.runs.length === 0
        ? html`<p class="muted">No cycle has run yet.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Started</th><th>Status</th><th>Feeds</th><th>Found</th><th>New</th><th>Duplicates</th><th>Drafted</th></tr></thead>
            <tbody>
              ${data.runs.map(
                (run) => html`<tr>
                  <td class="mono">${formatDate(run.started_at)}</td>
                  <td>${statusTag(run.status)}</td>
                  <td class="mono">${run.sources_run}</td>
                  <td class="mono">${run.items_found}</td>
                  <td class="mono">${run.items_new}</td>
                  <td class="mono">${run.items_duplicate}</td>
                  <td class="mono">${run.items_queued}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>`;

  return adminShell(c, { title: 'Newsroom', section: 'newsroom', notice: data.notice, errors: data.error ? [data.error] : undefined }, body);
}

// ---------------------------------------------------------------------------
// Review aggregation
// ---------------------------------------------------------------------------

export interface CandidateView {
  id: string;
  product_name: string;
  publisher: string;
  url: string;
  title: string;
  published_at: string | null;
  score_raw: number | null;
  score_scale: number | null;
  score_pct: number | null;
  http_status: number | null;
  status: string;
  reject_reason: string | null;
  created_at: string;
  excerpt: string | null;
}

export interface ScoreCheckView {
  slug: string;
  name: string;
  spudscore: number | null;
  score_status: string;
  counted: number;
  verdict: string | null;
  verified_at: string | null;
  detail: string | null;
}

export interface ModerateReviewView {
  id: string;
  product_name: string;
  publisher: string;
  title: string;
  url: string;
  published_at: string | null;
  score_pct: number | null;
  status: string;
  coi_flag: number;
}

export function reviewsAggregationPage(
  c: Context<AppEnv>,
  data: {
    candidates: CandidateView[];
    counts: { candidate: number; accepted: number; rejected: number };
    scores: ScoreCheckView[];
    reviews: ModerateReviewView[];
    reviewCounts: { pending: number; accepted: number; rejected: number };
    notice?: string;
    error?: string;
  },
): RawHtml {
  const pending = data.candidates.filter((row) => row.status === 'candidate');
  const decided = data.candidates.filter((row) => row.status !== 'candidate');
  const stale = data.scores.filter((row) => row.verdict && row.verdict !== 'ok');

  const candidateTable = (rows: CandidateView[], withActions: boolean) =>
    html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Product</th><th>Publisher</th><th>Score</th><th>Published</th><th>HTTP</th><th>Evidence</th>${withActions ? html`<th>Decision</th>` : html`<th>Reason</th>`}</tr></thead>
      <tbody>
        ${rows.map(
          (row) => html`<tr>
            <td>${row.product_name}</td>
            <td>${row.publisher}<br /><a class="mono" href="${row.url}" rel="noopener noreferrer nofollow">Open source</a></td>
            <td class="mono">${row.score_raw == null ? 'No score' : `${row.score_raw}${row.score_scale ? `/${row.score_scale}` : ''}`}${row.score_pct == null ? '' : html`<br />${row.score_pct.toFixed(1)}%`}</td>
            <td class="mono">${row.published_at ? formatDate(row.published_at) : 'Unknown'}</td>
            <td class="mono">${row.http_status ?? '—'}</td>
            <td>${row.excerpt ? html`<span class="muted">${row.excerpt}</span>` : html`<span class="muted">No excerpt</span>`}</td>
            ${withActions
              ? html`<td class="admin-row-actions">
                  <form method="post" action="/admin/reviews/candidate/${row.id}" class="inline-form">
                    <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                    <input type="hidden" name="decision" value="accept" />
                    <button class="btn btn--sm" type="submit">Accept</button>
                  </form>
                  <form method="post" action="/admin/reviews/candidate/${row.id}" class="inline-form">
                    <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                    <input type="hidden" name="decision" value="reject" />
                    <input class="input input--narrow" name="note" maxlength="300" placeholder="Reason (recorded)" />
                    <button class="btn btn--ghost btn--sm" type="submit">Reject</button>
                  </form>
                </td>`
              : html`<td class="mono muted">${row.reject_reason ?? row.status}</td>`}
          </tr>`,
        )}
      </tbody>
    </table></div>`;

  const body = html`
    ${studioTabs('reviews')}
    <p class="admin-lede">
      Reviews are collected as candidates from publisher feeds and curated pages, then accepted by a person. A candidate
      only becomes evidence when the page was fetched, the publication date is known and a score can be normalised.
      Qualitative reviews stay qualitative: nothing is turned into a number that the publisher did not publish.
    </p>

    <div class="stat-strip">
      <div class="stat-strip__item"><span class="stat-strip__value">${data.counts.candidate}</span><span class="stat-strip__label">Awaiting a decision</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.counts.accepted}</span><span class="stat-strip__label">Accepted</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.counts.rejected}</span><span class="stat-strip__label">Rejected</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.reviewCounts.accepted}</span><span class="stat-strip__label">Accepted reviews in total</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.reviewCounts.pending}</span><span class="stat-strip__label">Other reviews pending</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${stale.length}</span><span class="stat-strip__label">Scores needing a check</span></div>
    </div>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Candidates awaiting a decision</h2>
      ${pending.length === 0
        ? emptyState('No candidates', 'Run the harvester to look for new reviews: bun run scripts/harvest-reviews.ts --live. It respects robots.txt and records the HTTP status of every page.')
        : candidateTable(pending, true)}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Score evidence</h2>
      ${data.scores.length === 0
        ? html`<p class="muted">No product carries a SpudScore yet.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Product</th><th>SpudScore</th><th>Status</th><th>Counted reviews</th><th>Last check</th><th>Verdict</th></tr></thead>
            <tbody>
              ${data.scores.map(
                (row) => html`<tr>
                  <td><a href="/admin/products/${row.slug}">${row.name}</a></td>
                  <td class="mono">${row.spudscore == null ? '—' : row.spudscore.toFixed(1)}</td>
                  <td>${statusTag(row.score_status)}</td>
                  <td class="mono">${row.counted}</td>
                  <td class="mono">${row.verified_at ? formatDate(row.verified_at) : 'Never verified'}</td>
                  <td>${row.verdict ? statusTag(row.verdict) : html`<span class="muted">Not checked</span>`}${row.detail ? html`<br /><span class="muted">${row.detail}</span>` : null}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
      <p class="evidence-note">
        To recompute every score from its accepted evidence, run <span class="mono">bun run scripts/verify-scores.ts</span>.
        It writes a verification row per product and does not change a score unless you add <span class="mono">--fix</span>.
      </p>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Candidate decisions</h2>
      ${decided.length === 0 ? html`<p class="muted">No candidate has been decided yet.</p>` : candidateTable(decided, false)}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Review moderation</h2>
      ${data.reviews.length === 0
        ? html`<p class="muted">No review rows exist.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Product</th><th>Publisher</th><th>Score</th><th>Published</th><th>Status</th><th>Decision</th></tr></thead>
            <tbody>
              ${data.reviews.map(
                (row) => html`<tr>
                  <td>${row.product_name}</td>
                  <td><a href="${row.url}" rel="noopener noreferrer nofollow">${row.publisher}</a><br /><span class="muted">${row.title}</span></td>
                  <td class="mono">${row.score_pct == null ? 'No score' : `${row.score_pct.toFixed(1)}%`}</td>
                  <td class="mono">${row.published_at ? formatDate(row.published_at) : 'Unknown'}</td>
                  <td>${statusTag(row.status)}${row.coi_flag ? html`<br /><span class="tag tag--status">Conflict</span>` : null}</td>
                  <td class="admin-row-actions">
                    <form method="post" action="/admin/reviews/${row.id}" class="inline-form">
                      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                      <input type="hidden" name="action" value="accept" />
                      <button class="btn btn--sm" type="submit">Accept</button>
                    </form>
                    <form method="post" action="/admin/reviews/${row.id}" class="inline-form">
                      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                      <input type="hidden" name="action" value="coi" />
                      <button class="btn btn--ghost btn--sm" type="submit">Conflict</button>
                    </form>
                    <form method="post" action="/admin/reviews/${row.id}" class="inline-form">
                      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                      <input type="hidden" name="action" value="reject" />
                      <button class="btn btn--ghost btn--sm" type="submit">Reject</button>
                    </form>
                  </td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
      <p class="evidence-note">A review with a disclosed conflict is excluded from the score. It stays visible on the product page, labelled.</p>
    </section>`;

  return adminShell(c, { title: 'Review aggregation', section: 'reviews', notice: data.notice, errors: data.error ? [data.error] : undefined }, body);
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export interface SweepView {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  sources_due: number;
  sources_run: number;
  error: string | null;
}

export interface AuditView {
  id: string;
  actor_label: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string | null;
  created_at: string;
}

export function healthPage(
  c: Context<AppEnv>,
  data: {
    sweeps: SweepView[];
    runs: RunRow[];
    media: { total: number; approved: number; candidate: number; rejected: number; approvedBytes: number; products: number; productsWithApproved: number; productsWithoutApproved: number };
    brokenMedia: number;
    reviewCandidates: { candidate: number; accepted: number; rejected: number };
    demo: { products: number; reviews: number; articles: number; community: number };
    pendingArticles: number;
    publishedArticles: number;
    audit: AuditView[];
    /** Optional so an older caller still renders. */
    dueSources?: number;
    failingSources?: number;
    enabledSources?: number;
    failedJobs?: { id: string; status: string; attempts: number | null; error: string | null }[];
    publications?: { slug: string; title: string; division: string; published_at: string | null; correction_note: string | null; series: string | null }[];
    workflow?: Record<string, number>;
  },
): RawHtml {
  const storageReady = Boolean(c.env.FILES);
  const body = html`
    ${studioTabs('health')}
    <p class="admin-lede">
      What the automated systems did, what failed, and what is stored. Every number on this page is read from the
      database. If a job has never run, it says so instead of showing a zero that looks like success.
    </p>

    <div class="stat-strip">
      <div class="stat-strip__item"><span class="stat-strip__value">${data.media.approved}</span><span class="stat-strip__label">Approved images</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.media.productsWithApproved}</span><span class="stat-strip__label">Products with an image</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.media.productsWithoutApproved}</span><span class="stat-strip__label">Placeholders in use</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${bytesLabel(data.media.approvedBytes)}</span><span class="stat-strip__label">Approved media size</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.publishedArticles}</span><span class="stat-strip__label">Published articles</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${data.pendingArticles}</span><span class="stat-strip__label">Drafts awaiting an editor</span></div>
    </div>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Automation</h2>
      <dl class="kv">
        <dt>Fetch engine</dt>
        <dd>${data.sweeps.length === 0 ? 'Never run' : `${data.sweeps[0]?.status} · ${formatDate(data.sweeps[0]?.started_at)}`}</dd>
        <dt>Newsroom</dt>
        <dd>${data.runs.length === 0 ? 'Never run' : `${data.runs[0]?.status} · ${formatDate(data.runs[0]?.started_at)}`}</dd>
        <dt>Review candidates</dt>
        <dd>${data.reviewCandidates.candidate} waiting · ${data.reviewCandidates.accepted} accepted · ${data.reviewCandidates.rejected} rejected</dd>
        <dt>Scheduling</dt>
        <dd>
          No cloud cron: the owner's machine runs <span class="mono">scripts/research-daemon.ts</span> through Windows Task Scheduler
          (<span class="mono">scripts/install-task.ps1</span>), or an editor presses a button. The worker heartbeat is written to
          <span class="mono">.data/logs/daemon-status.json</span>; read it with <span class="mono">bun run scripts/research-daemon.ts --status</span>.
        </dd>
        <dt>Sources due now</dt>
        <dd>${data.dueSources ?? 0} due · ${data.failingSources ?? 0} failing · ${data.enabledSources ?? 0} enabled</dd>
        <dt>Storage binding</dt>
        <dd>${storageReady ? 'FILES is configured. Uploads are not exposed in the studio yet.' : 'FILES is not configured. Media lives under public/ and is versioned with the code.'}</dd>
        <dt>Broken approved media</dt>
        <dd>${data.brokenMedia === 0 ? 'None' : `${data.brokenMedia} record(s) point at a missing file or path`}</dd>
      </dl>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Last fetch sweeps</h2>
      ${data.sweeps.length === 0
        ? html`<p class="muted">No ingestion sweep has run.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Started</th><th>Finished</th><th>Status</th><th>Due</th><th>Run</th><th>Error</th></tr></thead>
            <tbody>
              ${data.sweeps.map(
                (row) => html`<tr>
                  <td class="mono">${formatDate(row.started_at)}</td>
                  <td class="mono">${row.finished_at ? formatDate(row.finished_at) : 'Running'}</td>
                  <td>${statusTag(row.status)}</td>
                  <td class="mono">${row.sources_due}</td>
                  <td class="mono">${row.sources_run}</td>
                  <td class="muted">${row.error ?? '—'}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Last newsroom runs</h2>
      ${data.runs.length === 0
        ? html`<p class="muted">No newsroom run has completed.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Started</th><th>Status</th><th>Feeds</th><th>Found</th><th>New</th><th>Duplicates</th></tr></thead>
            <tbody>
              ${data.runs.map(
                (row) => html`<tr>
                  <td class="mono">${formatDate(row.started_at)}</td>
                  <td>${statusTag(row.status)}</td>
                  <td class="mono">${row.sources_run}</td>
                  <td class="mono">${row.items_found}</td>
                  <td class="mono">${row.items_new}</td>
                  <td class="mono">${row.items_duplicate}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Editorial workflow</h2>
      ${data.workflow && Object.keys(data.workflow).length > 0
        ? html`<ul class="kv">
            ${Object.entries(data.workflow).map(
              (entry) => html`<li><strong>${entry[0].replace(/_/g, ' ')}</strong>: ${entry[1]} article(s) waiting</li>`,
            )}
          </ul>
          <p class="evidence-note">
            Voice and fact-check state is set by the editorial pipeline. "Not recorded" means the draft predates the
            workflow columns and must be checked by hand before publication.
          </p>`
        : html`<p class="muted">No draft carries a workflow state yet. Older drafts show as "not recorded" in the newsroom queue.</p>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Failed ingestion jobs</h2>
      ${!data.failedJobs || data.failedJobs.length === 0
        ? html`<p class="muted">No failed ingestion job is on record.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Job</th><th>Attempts</th><th>Error</th></tr></thead>
            <tbody>
              ${data.failedJobs.map(
                (job) => html`<tr>
                  <td class="mono">${job.id.slice(0, 12)}</td>
                  <td class="mono">${job.attempts ?? 0}</td>
                  <td class="muted">${job.error ?? 'No error recorded'}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
      <p class="evidence-note">A failed job is retried by the next sweep. A feed that keeps failing is listed with its last error in the newsroom queue.</p>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Publication history</h2>
      ${!data.publications || data.publications.length === 0
        ? html`<p class="muted">No real article has been published from this database.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Published</th><th>Title</th><th>Section</th><th>Series</th><th>Correction</th></tr></thead>
            <tbody>
              ${data.publications.map(
                (row) => html`<tr>
                  <td class="mono">${row.published_at ? formatDate(row.published_at) : 'Undated'}</td>
                  <td><a href="/article/${row.slug}">${row.title}</a></td>
                  <td>${divisionLabel(row.division)}</td>
                  <td>${row.series ? statusTag(row.series) : html`<span class="muted">—</span>`}</td>
                  <td class="muted">${row.correction_note ?? '—'}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Demonstration isolation</h2>
      <p>
        Demo rows in this database: <strong>${data.demo.products}</strong> products, <strong>${data.demo.reviews}</strong> reviews,
        <strong>${data.demo.articles}</strong> articles, <strong>${data.demo.community}</strong> community reviews.
        ${data.demo.products + data.demo.reviews + data.demo.articles + data.demo.community === 0
          ? 'Production views cannot contain fixtures.'
          : 'Fixtures are present. That is expected only in the demo database (.data/demo.db), never in production.'}
      </p>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Audit history</h2>
      ${data.audit.length === 0
        ? html`<p class="muted">No action has been logged yet.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead>
            <tbody>
              ${data.audit.map(
                (row) => html`<tr>
                  <td class="mono">${formatDate(row.created_at)}</td>
                  <td>${row.actor_label}</td>
                  <td class="mono">${row.action}</td>
                  <td class="mono">${row.entity}${row.entity_id ? ` · ${row.entity_id.slice(0, 12)}` : ''}</td>
                  <td class="muted">${row.detail ?? '—'}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>`;

  return adminShell(c, { title: 'Automation health', section: 'health' }, body);
}
