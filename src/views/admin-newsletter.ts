import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, raw, type RawHtml } from '../lib/html';
import { adminShell } from './admin';
import { formatDate, formatRelative } from '../lib/format';
import {
  NEWSLETTER,
  formatWeekRange,
  renderIssueHtml,
  type NewsletterIssue,
  type NewsletterSubscriber,
  type SubscriberCounts,
  type SubscriberStatus,
} from '../lib/newsletter';
import {
  newsletterProviderStatus,
  renderNewsletterEmailPreview,
  summariseRecipients,
  type NewsletterRuntimeEnv,
  type RecipientSummary,
} from '../lib/newsletter-provider';

/** Studio pages for Get the Dirt. Counts are real or absent; there are no rate metrics. */

function tabBar(active: 'subscribers' | 'issues'): RawHtml {
  return html`<nav class="admin-filter" aria-label="Newsletter sections">
    <a class="btn ${active === 'subscribers' ? '' : 'btn--ghost'} btn--sm" href="/admin/newsletter" ${active === 'subscribers' ? raw('aria-current="page"') : null}>Subscribers</a>
    <a class="btn ${active === 'issues' ? '' : 'btn--ghost'} btn--sm" href="/admin/newsletter/issues" ${active === 'issues' ? raw('aria-current="page"') : null}>Issues</a>
  </nav>`;
}

function deliveryNotice(c: Context<AppEnv>): RawHtml {
  const provider = newsletterProviderStatus(c.env as unknown as NewsletterRuntimeEnv);
  return html`<div class="admin-panel admin-panel--spaced">
    <h2 class="admin-panel__title">Delivery is blocked</h2>
    <p class="admin-lede">${NEWSLETTER.deliveryNote}</p>
    <p class="muted">
      Provider boundary (${provider.version}): <b>${provider.provider}</b> · server send flag:
      <b>${provider.enabled ? 'on' : 'off'}</b> · configuration:
      <b>${provider.configured ? 'complete' : 'incomplete'}</b>.
    </p>
    ${provider.reasons.length > 0
      ? html`<ul class="muted">
          ${provider.reasons.map((reason) => html`<li>${reason}</li>`)}
        </ul>`
      : html`<p class="muted">The provider boundary is configured, but this studio still has no send route. Sending needs a separate approved release.</p>`}
    <p class="muted">No open, click, bounce or delivery figure is shown because none exists. Nothing in this studio can send an email.</p>
  </div>`;
}

export interface SubscribersPageData {
  counts: SubscriberCounts;
  recipients?: RecipientSummary;
  subscribers: NewsletterSubscriber[];
  filter: SubscriberStatus | 'all';
  query: string;
  notice?: string;
  errors?: string[];
}

export function subscribersPage(c: Context<AppEnv>, data: SubscribersPageData): RawHtml {
  const { counts, subscribers } = data;
  const recipients = data.recipients ?? summariseRecipients(subscribers);
  const body = html`
    ${tabBar('subscribers')}
    ${deliveryNotice(c)}
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">The list</h2>
      <p class="admin-lede">
        Get the Dirt. — <em>${NEWSLETTER.tagline}</em>
      </p>
      <div class="stat-strip">
        <div class="stat-strip__item"><span class="stat-strip__value">${counts.subscribed}</span><span class="stat-strip__label">Subscribed</span></div>
        <div class="stat-strip__item"><span class="stat-strip__value">${counts.unsubscribed}</span><span class="stat-strip__label">Unsubscribed</span></div>
        <div class="stat-strip__item"><span class="stat-strip__value">${counts.total}</span><span class="stat-strip__label">Records</span></div>
      </div>
      <p class="muted">These are the stored records. A subscribed address has an explicit consent and a timestamp. We do not show these figures publicly, and there is no subscriber number in any marketing material.</p>
      <p class="muted">Delivery eligibility: <b>${recipients.confirmed}</b> confirmed opt-in${recipients.confirmed === 1 ? '' : 's'}, <b>${recipients.unconfirmed}</b> unconfirmed, <b>${recipients.unsubscribed}</b> unsubscribed. Only subscribed addresses with a confirmed opt-in can be planned for delivery; double opt-in does not exist yet, so the current number is zero.</p>
      <form class="admin-filter" action="/admin/newsletter" method="get">
        <label class="visually-hidden" for="nl-filter-status">Filter by status</label>
        <select class="select" id="nl-filter-status" name="status">
          <option value="all" ${data.filter === 'all' ? raw('selected') : null}>All records</option>
          <option value="subscribed" ${data.filter === 'subscribed' ? raw('selected') : null}>Subscribed</option>
          <option value="unsubscribed" ${data.filter === 'unsubscribed' ? raw('selected') : null}>Unsubscribed</option>
        </select>
        <label class="visually-hidden" for="nl-filter-q">Search email</label>
        <input class="input" id="nl-filter-q" type="search" name="q" value="${data.query}" placeholder="Search email" />
        <button class="btn btn--sm" type="submit">Filter</button>
      </form>
    </div>
    <div class="admin-panel admin-panel--spaced">
      ${subscribers.length === 0
        ? html`<p class="muted">No subscriber records match. That is a real zero; nothing is padded.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead>
              <tr><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Consent</th><th scope="col">Source</th><th scope="col">Unsubscribe link</th><th scope="col">Actions</th></tr>
            </thead>
            <tbody>
              ${subscribers.map(
                (row) => html`<tr>
                  <td>${row.email}</td>
                  <td><span class="tag tag--status">${row.status}</span></td>
                  <td>
                    <b>${formatDate(row.consent_at)}</b>
                    <br /><span class="muted">${row.consent_version}</span>
                    <br /><span class="muted">${row.consent_text}</span>
                  </td>
                  <td>${row.source ?? '—'}</td>
                  <td><code>/newsletter/unsubscribe?token=${row.token}</code></td>
                  <td>
                    <div class="admin-row-actions">
                      ${row.status === 'subscribed'
                        ? html`<form method="post" action="/admin/newsletter/subscribers/${row.id}/unsubscribe">
                            <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                            <button class="btn btn--ghost btn--sm" type="submit">Unsubscribe</button>
                          </form>`
                        : html`<span class="muted">Unsubscribed ${formatRelative(row.unsubscribed_at)}</span>`}
                      <form method="post" action="/admin/newsletter/subscribers/${row.id}/delete">
                        <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                        <button class="btn btn--danger btn--sm" type="submit">Delete record</button>
                      </form>
                    </div>
                  </td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </div>`;
  return adminShell(
    c,
    {
      title: 'Newsletter',
      section: 'newsletter',
      metaTitle: 'Newsletter · Administration',
      description: 'Get the Dirt. subscribers and consent records.',
      notice: data.notice,
      errors: data.errors,
      actions: html`<a class="btn btn--ghost btn--sm" href="/newsletter" target="_blank" rel="noopener">View public page</a>`,
    },
    body,
  );
}

export interface IssuesPageData {
  issues: NewsletterIssue[];
  defaultWeekStart: string;
  defaultWeekEnd: string;
  notice?: string;
  errors?: string[];
}

export function issuesPage(c: Context<AppEnv>, data: IssuesPageData): RawHtml {
  const body = html`
    ${tabBar('issues')}
    ${deliveryNotice(c)}
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Compose a weekly roundup</h2>
      <p class="admin-lede">Builds a draft from published, non-demo articles, accepted review evidence and score updates inside the date range. It never publishes and never sends. Re-running for the same week updates an existing draft and leaves a ready issue alone.</p>
      <form class="admin-form" action="/admin/newsletter/issues/compose" method="post">
        <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
        <div class="form-grid">
          <div class="field">
            <label for="nl-week-start">Week start</label>
            <input class="input" id="nl-week-start" type="date" name="week_start" value="${data.defaultWeekStart}" required />
          </div>
          <div class="field">
            <label for="nl-week-end">Week end (inclusive)</label>
            <input class="input" id="nl-week-end" type="date" name="week_end" value="${data.defaultWeekEnd}" required />
          </div>
        </div>
        <p class="muted">Default: the last complete Monday–Sunday week. Maximum range: 15 days.</p>
        <div class="form-actions">
          <button class="btn" type="submit">Build draft issue</button>
        </div>
      </form>
    </div>
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Issues</h2>
      ${data.issues.length === 0
        ? html`<p class="muted">No issue draft exists yet. Compose one from a week that has published work.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th scope="col">Issue</th><th scope="col">Week</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col">Open</th></tr></thead>
            <tbody>
              ${data.issues.map(
                (issue) => html`<tr>
                  <td><b>${issue.title}</b><br /><span class="muted">${issue.slug}</span></td>
                  <td>${issue.week_start && issue.week_end ? formatWeekRange(issue.week_start, issue.week_end) : '—'}</td>
                  <td><span class="tag tag--status">${issue.status}</span></td>
                  <td>${formatDate(issue.updated_at)}</td>
                  <td><a class="btn btn--ghost btn--sm" href="/admin/newsletter/issues/${issue.id}">Preview and edit</a></td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
      <p class="muted">An issue stays a draft or is marked ready. No issue has been sent.</p>
    </div>`;
  return adminShell(
    c,
    {
      title: 'Newsletter issues',
      section: 'newsletter',
      metaTitle: 'Newsletter issues · Administration',
      notice: data.notice,
      errors: data.errors,
      actions: html`<a class="btn btn--ghost btn--sm" href="/admin/newsletter">Subscribers</a>`,
    },
    body,
  );
}

export interface IssuePageData {
  issue: NewsletterIssue;
  notice?: string;
  errors?: string[];
}

export function issuePage(c: Context<AppEnv>, data: IssuePageData): RawHtml {
  const { issue } = data;
  const emailPreview = renderNewsletterEmailPreview(issue);
  const body = html`
    ${tabBar('issues')}
    <p><a class="btn btn--ghost btn--sm" href="/admin/newsletter/issues">← All issues</a></p>
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">${issue.title}</h2>
      <p>
        <span class="tag tag--status">${issue.status}</span>
        ${issue.week_start && issue.week_end ? html`<span class="tag tag--status">${formatWeekRange(issue.week_start, issue.week_end)}</span>` : null}
        <span class="muted">Updated ${formatDate(issue.updated_at)} · ${issue.prepared_by ?? 'unknown preparer'}</span>
      </p>
      ${issue.note ? html`<p class="muted">${issue.note}</p>` : null}
      <div class="admin-row-actions">
        <form method="post" action="/admin/newsletter/issues/${issue.id}/status">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <input type="hidden" name="status" value="${issue.status === 'ready' ? 'draft' : 'ready'}" />
          <button class="btn ${issue.status === 'ready' ? 'btn--ghost' : ''} btn--sm" type="submit">
            ${issue.status === 'ready' ? 'Move back to draft' : 'Mark ready for review'}
          </button>
        </form>
        <span class="muted">Marking ready does not send anything. No provider is connected.</span>
      </div>
    </div>
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Email preview</h2>
      <p class="muted">Rendered with the Get the Dirt. email template (subject: <b>${emailPreview.subject}</b>). Preview only: the unsubscribe link is a placeholder and nothing is sent. The frame is sandboxed.</p>
      <iframe
        title="Get the Dirt. email HTML preview"
        sandbox=""
        srcdoc="${emailPreview.html.value}"
        style="width:100%;min-height:760px;border:1px solid #cfc9bd;background:#efeae0;"
      ></iframe>
      <details style="margin-top:14px;">
        <summary>Plain-text version</summary>
        <pre style="white-space:pre-wrap;font-family:Consolas,'Courier New',monospace;font-size:13px;line-height:1.5;background:#f7f4ee;border:1px solid #d5d0c5;padding:12px;overflow-x:auto;">${emailPreview.text.value}</pre>
      </details>
    </div>
    <div class="admin-grid">
      <div class="admin-panel">
        <h2 class="admin-panel__title">Site preview (Markdown)</h2>
        <div class="admin-newsletter__preview">
          ${renderIssueHtml(issue)}
        </div>
      </div>
      <div class="admin-panel">
        <h2 class="admin-panel__title">Edit draft</h2>
        <form class="admin-form" action="/admin/newsletter/issues/${issue.id}" method="post">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <div class="field">
            <label for="nl-issue-subject">Subject line</label>
            <input class="input" id="nl-issue-subject" type="text" name="subject" maxlength="300" value="${issue.subject ?? ''}" />
          </div>
          <div class="field">
            <label for="nl-issue-preheader">Preheader</label>
            <input class="input" id="nl-issue-preheader" type="text" name="preheader" maxlength="300" value="${issue.preheader ?? ''}" />
          </div>
          <div class="field">
            <label for="nl-issue-body">Body (Markdown)</label>
            <textarea class="textarea" id="nl-issue-body" name="body_md" rows="26">${issue.body_md}</textarea>
          </div>
          <div class="field">
            <label for="nl-issue-note">Internal note</label>
            <input class="input" id="nl-issue-note" type="text" name="note" maxlength="600" value="${issue.note ?? ''}" />
          </div>
          <div class="form-actions">
            <button class="btn" type="submit">Save draft</button>
          </div>
        </form>
        <p class="muted">Links in the body are relative to the site origin until a delivery provider is connected. Check every link and source before an issue is ever sent.</p>
      </div>
    </div>`;
  return adminShell(
    c,
    {
      title: 'Issue preview',
      section: 'newsletter',
      metaTitle: `${issue.title} · Newsletter · Administration`,
      notice: data.notice,
      errors: data.errors,
      actions: html`<a class="btn btn--ghost btn--sm" href="/admin/newsletter/issues">All issues</a>`,
    },
    body,
  );
}
