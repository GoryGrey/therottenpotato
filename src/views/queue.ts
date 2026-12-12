import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, markdown, type RawHtml } from '../lib/html';
import { formatDate } from '../lib/format';
import { adminShell } from './admin';
import type { DraftResult, QueueItem } from '../lib/editorial';

/**
 * The editorial automation desk. Every generated draft is shown with its
 * machine-prepared banner, its citations and a link to the normal article
 * editor. Nothing here can publish on its own.
 */

export interface QueueDraftRow {
  article_id: string;
  kind: string;
  dedupe_key: string;
  generated_at: string;
  title: string;
  slug: string;
  status: string;
  division: string;
}

export interface QueueDraftView {
  id: string;
  title: string;
  slug: string;
  body_md: string;
  status: string;
  hero_note: string | null;
  created_at: string;
  kind: string | null;
  source_urls: string | null;
}

export interface QueueData {
  counts: Record<string, number>;
  items: QueueItem[];
  drafts: QueueDraftRow[];
  itemStatus: string;
  draft: QueueDraftView | null;
  result: DraftResult | null;
  error?: string | null;
}

const STATUSES = ['needs_review', 'new', 'linked', 'ignored'] as const;

function machineBanner(): RawHtml {
  return html`<div class="machine-banner" role="note">
    <p class="machine-banner__title">Machine-prepared draft · approval required</p>
    <p class="machine-banner__body">
      Composed from stored sources by a deterministic template. No language model wrote this text and nothing here
      publishes itself. Check every citation and every number, then edit and approve it in the article editor.
    </p>
  </div>`;
}

function generateForm(csrf: string, kind: string, label: string, description: string, category?: string): RawHtml {
  return html`<form class="queue-generate" method="post" action="/admin/queue/generate">
    <input type="hidden" name="_csrf" value="${csrf}" />
    <input type="hidden" name="kind" value="${kind}" />
    ${category ? html`<input type="hidden" name="category" value="${category}" />` : null}
    <button class="btn btn--sm" type="submit">${label}</button>
    <p class="queue-generate__note">${description}</p>
  </form>`;
}

export function queuePage(c: Context<AppEnv>, data: QueueData): RawHtml {
  const csrf = c.get('csrf');
  const actions = html`<a class="btn btn--sm btn--ghost" href="/admin/articles?status=in_review">Open editorial list</a>`;

  const body = html`
    <p class="queue-lede">
      The research desk queues what tracked sources publish. It can assemble a cited draft from those rows, but it
      cannot verify a claim, judge a product or publish anything. Those steps stay with a person.
    </p>

    <div class="queue-counts">
      <div class="queue-count"><span class="queue-count__value">${data.counts.needs_review ?? 0}</span><span class="queue-count__label">Items needing review</span></div>
      <div class="queue-count"><span class="queue-count__value">${data.counts.new_items ?? 0}</span><span class="queue-count__label">New items</span></div>
      <div class="queue-count"><span class="queue-count__value">${data.counts.in_review ?? 0}</span><span class="queue-count__label">Drafts in review</span></div>
      <div class="queue-count"><span class="queue-count__value">${data.counts.generated ?? 0}</span><span class="queue-count__label">Machine drafts made</span></div>
      <div class="queue-count"><span class="queue-count__value">${data.counts.failed_jobs ?? 0}</span><span class="queue-count__label">Failed ingestion jobs</span></div>
    </div>

    <section class="queue-panel">
      <h2 class="queue-panel__title">Generate a draft</h2>
      <p class="queue-panel__note">
        Each generator is idempotent. Running it twice will not create the same draft twice. Facts come only from rows
        already in the database, and each paragraph cites its source.
      </p>
      <div class="queue-generate-grid">
        ${generateForm(csrf, 'releases', 'Release drafts', 'One draft per linked release item that is not covered yet.')}
        ${generateForm(csrf, 'brief', 'Daily brief', 'Summarise today’s ingested items, grouped by source.')}
        ${generateForm(csrf, 'comparison', 'Comparison update', 'Price, evidence status and claim counts for one category. Never a ranking.', 'gpus')}
      </div>
    </section>

    ${data.result
      ? html`<section class="queue-panel queue-panel--result">
          <h2 class="queue-panel__title">Generator result</h2>
          ${data.result.created.length > 0
            ? html`<ul class="queue-result">
                ${data.result.created.map(
                  (draft) => html`<li>
                    <span class="tag tag--claim tag--c-supported">${draft.dryRun ? 'dry run' : 'created'}</span>
                    <strong>${draft.title}</strong>
                    <span class="mono muted">/${draft.slug}</span>
                    ${draft.articleId ? html` <a href="/admin/queue?draft=${draft.articleId}">Preview</a>` : null}
                  </li>`,
                )}
              </ul>`
            : html`<p class="muted">No draft was created.</p>`}
          <p class="mono muted">Skipped: ${data.result.skipped}</p>
          ${data.result.notes.length > 0
            ? html`<ul class="queue-notes">${data.result.notes.map((note) => html`<li>${note}</li>`)}</ul>`
            : null}
        </section>`
      : null}
    ${data.error ? html`<p class="form-error" role="alert">${data.error}</p>` : null}

    <section class="queue-panel">
      <h2 class="queue-panel__title">Ingestion queue</h2>
      <div class="tabs tabs--queue">
        ${STATUSES.map(
          (status) => html`<a class="tab ${data.itemStatus === status ? 'is-active' : ''}" href="/admin/queue?status=${status}">
            ${status === 'needs_review' ? 'Needs review' : status === 'new' ? 'New' : status === 'linked' ? 'Linked' : 'Ignored'}
          </a>`,
        )}
      </div>
      ${data.items.length === 0
        ? html`<p class="muted">No items in this state. Run a source from the ingestion page or the local worker.</p>`
        : html`<div class="table-wrap">
            <table class="data-table queue-table">
              <thead>
                <tr><th>Captured</th><th>Item</th><th>Product</th><th>Source</th><th>Resolve</th></tr>
              </thead>
              <tbody>
                ${data.items.map(
                  (item) => html`<tr>
                    <td class="mono">${formatDate(item.created_at)}</td>
                    <td>
                      ${item.url
                        ? html`<a href="${item.url}" rel="noopener noreferrer nofollow">${item.title}</a>`
                        : item.title}
                      ${item.note ? html`<p class="queue-item-note">${item.note}</p>` : null}
                    </td>
                    <td>${item.product_name ?? html`<span class="muted">Unmatched</span>`}</td>
                    <td>${item.source_name ?? html`<span class="muted">—</span>`}</td>
                    <td>
                      <form class="queue-resolve" method="post" action="/admin/queue/items/${item.id}">
                        <input type="hidden" name="_csrf" value="${csrf}" />
                        <label class="visually-hidden" for="status-${item.id}">Decision for ${item.title}</label>
                        <select class="select" id="status-${item.id}" name="status">
                          <option value="linked">Link to product</option>
                          <option value="ignored">Ignore</option>
                          <option value="needs_review">Keep for review</option>
                        </select>
                        <label class="visually-hidden" for="note-${item.id}">Note</label>
                        <input class="input" id="note-${item.id}" name="note" placeholder="Editor note" maxlength="200" />
                        <button class="btn btn--sm btn--ghost" type="submit">Save</button>
                      </form>
                    </td>
                  </tr>`,
                )}
              </tbody>
            </table>
          </div>`}
    </section>

    <section class="queue-panel">
      <h2 class="queue-panel__title">Machine-prepared drafts</h2>
      ${data.drafts.length === 0
        ? html`<p class="muted">No drafts generated yet. Use one of the generators above.</p>`
        : html`<div class="table-wrap">
            <table class="data-table queue-table">
              <thead>
                <tr><th>Generated</th><th>Kind</th><th>Draft</th><th>Status</th><th>Open</th></tr>
              </thead>
              <tbody>
                ${data.drafts.map(
                  (draft) => html`<tr>
                    <td class="mono">${formatDate(draft.generated_at)}</td>
                    <td class="mono">${draft.kind}</td>
                    <td>${draft.title}</td>
                    <td>${draft.status}</td>
                    <td class="queue-table__actions">
                      <a href="/admin/queue?draft=${draft.article_id}">Preview</a>
                      <a href="/admin/articles/${draft.article_id}">Edit</a>
                    </td>
                  </tr>`,
                )}
              </tbody>
            </table>
          </div>`}
    </section>

    ${data.draft
      ? html`<section class="queue-panel queue-panel--preview" id="preview">
          <div class="queue-preview-head">
            <h2 class="queue-panel__title">Preview: ${data.draft.title}</h2>
            <p class="queue-preview-actions">
              <a class="btn btn--sm" href="/admin/articles/${data.draft.id}">Open in article editor</a>
              <a class="btn btn--sm btn--ghost" href="/admin/queue">Close preview</a>
            </p>
          </div>
          ${machineBanner()}
          <p class="queue-preview-meta mono">
            ${data.draft.kind ?? 'draft'} · status ${data.draft.status} · generated ${formatDate(data.draft.created_at)}
          </p>
          <article class="prose queue-preview-body">${markdown(data.draft.body_md)}</article>
          ${data.draft.hero_note ? html`<p class="evidence-note">${data.draft.hero_note}</p>` : null}
        </section>`
      : null}
  `;

  return adminShell(c, { title: 'Editorial queue', section: 'queue', actions, description: 'Source-grounded editorial automation queue.' }, body);
}
