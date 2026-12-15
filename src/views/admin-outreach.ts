import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, raw, type RawHtml } from '../lib/html';
import { adminShell } from './admin';
import { formatDate } from '../lib/format';
import {
  DISCLOSURE_LABELS,
  DISCLOSURE_STATUSES,
  OUTREACH_SEGMENTS,
  OUTREACH_STATUSES,
  SEGMENT_LABELS,
  STATUS_LABELS,
  type DisclosureStatus,
  type OutreachCounts,
  type OutreachProspect,
  type OutreachSegment,
  type OutreachStatus,
} from '../lib/outreach';

/**
 * Private manufacturer outreach studio (v0.7.0).
 *
 * Read-only rendering of stored records plus forms that post back to the
 * studio. Nothing on these pages sends email, opens a mail client or contacts
 * a company, and no readership or partnership figures exist to show.
 */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function oneLine(value: string | undefined | null): string {
  return String(value ?? '').replace(CONTROL_CHARS, ' ').trim();
}

function dateCell(value: string | null): string {
  return value ? formatDate(value) : '—';
}

function dateInput(value: string | null): string {
  return value ? value.slice(0, 10) : '';
}

function selectOptions(values: readonly string[], labels: Record<string, string>, selected: string): RawHtml {
  return html`${values.map(
    (value) => html`<option value="${value}" ${value === selected ? raw('selected') : null}>${labels[value] ?? value}</option>`,
  )}`;
}

function statusBanner(): RawHtml {
  return html`<div class="admin-panel admin-panel--spaced">
    <h2 class="admin-panel__title">A private address book, not an email machine</h2>
    <p class="admin-lede">Nothing on this page sends email, opens a mail client or contacts a company. You copy a template into your own mail program and record what happened by hand.</p>
    <p class="muted">No manufacturer has been contacted through this platform. The templates claim no readership figures, partnerships or endorsements, and they state that a review unit never guarantees coverage, a score or a favourable conclusion.</p>
  </div>`;
}

function prospectFields(
  c: Context<AppEnv>,
  values: Partial<Record<string, string | null | undefined>>,
): RawHtml {
  const segment = oneLine(values.segment) || 'other';
  const disclosure = oneLine(values.disclosure_status) || 'not_discussed';
  return html`
    <div class="form-grid">
      <div class="field">
        <label for="or-company">Company name</label>
        <input class="input" id="or-company" name="company_name" required maxlength="120" value="${oneLine(values.company_name)}" />
      </div>
      <div class="field">
        <label for="or-website">Website</label>
        <input class="input" id="or-website" name="website" type="url" maxlength="500" placeholder="https://example.com" value="${oneLine(values.website)}" />
        <p class="field__hint">Public http(s) address only. Leave blank if unknown.</p>
      </div>
      <div class="field">
        <label for="or-segment">Segment</label>
        <select class="select" id="or-segment" name="segment">
          ${selectOptions(OUTREACH_SEGMENTS, SEGMENT_LABELS, segment)}
        </select>
      </div>
      <div class="field">
        <label for="or-disclosure">Disclosure status</label>
        <select class="select" id="or-disclosure" name="disclosure_status">
          ${selectOptions(DISCLOSURE_STATUSES, DISCLOSURE_LABELS, disclosure)}
        </select>
      </div>
      <div class="field">
        <label for="or-contact-name">Contact name</label>
        <input class="input" id="or-contact-name" name="contact_name" maxlength="120" autocomplete="off" value="${oneLine(values.contact_name)}" />
        <p class="field__hint">Optional. Only enter details you are allowed to keep.</p>
      </div>
      <div class="field">
        <label for="or-contact-email">Contact email</label>
        <input class="input" id="or-contact-email" name="contact_email" type="email" maxlength="254" autocomplete="off" value="${oneLine(values.contact_email)}" />
      </div>
      <div class="field">
        <label for="or-follow-up">Follow-up date</label>
        <input class="input" id="or-follow-up" name="follow_up_at" type="date" value="${dateInput(oneLine(values.follow_up_at) || null)}" />
      </div>
    </div>
    <div class="field">
      <label for="or-notes">Notes</label>
      <textarea class="textarea" id="or-notes" name="notes" rows="4" maxlength="4000">${oneLine(values.notes)}</textarea>
      <p class="field__hint">Private notes: what was sent, what was agreed, loan return date. Up to 4,000 characters.</p>
    </div>`;
}

export interface OutreachPageData {
  prospects: OutreachProspect[];
  counts: OutreachCounts;
  filter: { status: OutreachStatus | 'all'; segment: OutreachSegment | 'all'; query: string };
  notice?: string;
  errors?: string[];
  form?: Record<string, string>;
}

export function outreachPage(c: Context<AppEnv>, data: OutreachPageData): RawHtml {
  const { counts, filter } = data;
  const form = data.form ?? {};
  const inConversation =
    counts.byStatus.contacted +
    counts.byStatus.replied +
    counts.byStatus.unit_requested +
    counts.byStatus.unit_received;
  const body = html`
    ${statusBanner()}
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">The list</h2>
      <div class="stat-strip">
        <div class="stat-strip__item"><span class="stat-strip__value">${counts.total}</span><span class="stat-strip__label">Prospects</span></div>
        <div class="stat-strip__item"><span class="stat-strip__value">${inConversation}</span><span class="stat-strip__label">In conversation</span></div>
        <div class="stat-strip__item"><span class="stat-strip__value">${counts.followUpsDue}</span><span class="stat-strip__label">Follow-ups due</span></div>
        <div class="stat-strip__item"><span class="stat-strip__value">${counts.byStatus.unit_received}</span><span class="stat-strip__label">Review units received</span></div>
      </div>
      <p class="muted">Counts come from your own records only. There is no readership, open-rate or contact-rate metric because none exists.</p>
      <form class="admin-filter" action="/admin/outreach" method="get">
        <label class="visually-hidden" for="or-filter-status">Filter by status</label>
        <select class="select" id="or-filter-status" name="status">
          <option value="all" ${filter.status === 'all' ? raw('selected') : null}>All statuses</option>
          ${selectOptions(OUTREACH_STATUSES, STATUS_LABELS, filter.status)}
        </select>
        <label class="visually-hidden" for="or-filter-segment">Filter by segment</label>
        <select class="select" id="or-filter-segment" name="segment">
          <option value="all" ${filter.segment === 'all' ? raw('selected') : null}>All segments</option>
          ${selectOptions(OUTREACH_SEGMENTS, SEGMENT_LABELS, filter.segment)}
        </select>
        <label class="visually-hidden" for="or-filter-q">Search prospects</label>
        <input class="input" id="or-filter-q" type="search" name="q" maxlength="100" value="${filter.query}" placeholder="Search company or contact" />
        <button class="btn btn--sm" type="submit">Filter</button>
      </form>
      <p class="muted">Search matches company, contact name, contact email and notes.</p>
    </div>

    <details class="admin-panel admin-panel--spaced" ${counts.total === 0 ? raw('open') : null}>
      <summary class="admin-panel__title">Add a prospect</summary>
      <form class="admin-form" action="/admin/outreach" method="post">
        <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
        ${prospectFields(c, form)}
        <p class="muted">A new record starts at “Researching”. Nothing is sent when you save.</p>
        <div class="form-actions">
          <button class="btn" type="submit">Add prospect</button>
        </div>
      </form>
    </details>

    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Prospects</h2>
      ${data.prospects.length === 0
        ? html`<p class="muted">No prospects match. That is the real state: no manufacturers have been contacted from this platform and no contact data is seeded.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col">Segment</th>
                <th scope="col">Status</th>
                <th scope="col">Contact</th>
                <th scope="col">Follow-up</th>
                <th scope="col">Disclosure</th>
                <th scope="col">Updated</th>
                <th scope="col">Open</th>
              </tr>
            </thead>
            <tbody>
              ${data.prospects.map(
                (row) => html`<tr>
                  <td><b><a href="/admin/outreach/${row.id}">${row.company_name}</a></b>${row.website ? html`<br /><span class="mono muted">${row.website}</span>` : null}</td>
                  <td>${SEGMENT_LABELS[row.segment]}</td>
                  <td><span class="tag tag--status">${STATUS_LABELS[row.status]}</span></td>
                  <td>${row.contact_name ? html`${row.contact_name}${row.contact_email ? html`<br /><span class="muted">${row.contact_email}</span>` : null}` : row.contact_email ?? '—'}</td>
                  <td>${dateCell(row.follow_up_at)}</td>
                  <td>${DISCLOSURE_LABELS[row.disclosure_status]}</td>
                  <td>${dateCell(row.updated_at)}</td>
                  <td class="admin-row-actions"><a class="btn btn--ghost btn--sm" href="/admin/outreach/${row.id}">Open</a></td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </div>`;

  return adminShell(
    c,
    {
      title: 'Outreach',
      section: 'outreach',
      metaTitle: 'Outreach · Administration',
      description: 'Private manufacturer outreach workflow. No email is sent.',
      notice: data.notice,
      errors: data.errors,
      actions: html`<a class="btn btn--ghost btn--sm" href="/manufacturers" target="_blank" rel="noopener">View public manufacturer page</a>`,
    },
    body,
  );
}

export interface OutreachTemplatePreview {
  templateId: string;
  name: string;
  subject: string;
  body: string;
  missing: string[];
  unknown: string[];
}

export interface OutreachDetailData {
  prospect: OutreachProspect;
  statusOptions: OutreachStatus[];
  templates: { id: string; name: string; segment: OutreachSegment }[];
  preview?: OutreachTemplatePreview | null;
  notice?: string;
  errors?: string[];
  canDelete: boolean;
  form?: Record<string, string>;
}

export function outreachDetailPage(c: Context<AppEnv>, data: OutreachDetailData): RawHtml {
  const p = data.prospect;
  const base = data.form ?? {
    company_name: p.company_name,
    website: p.website ?? '',
    segment: p.segment,
    contact_name: p.contact_name ?? '',
    contact_email: p.contact_email ?? '',
    disclosure_status: p.disclosure_status,
    follow_up_at: p.follow_up_at ?? '',
    notes: p.notes ?? '',
  };
  const moves = data.statusOptions.filter((status) => status !== p.status);
  const body = html`
    <p><a class="btn btn--ghost btn--sm" href="/admin/outreach">← All prospects</a></p>
    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">${p.company_name}</h2>
      <p>
        <span class="tag tag--status">${STATUS_LABELS[p.status]}</span>
        <span class="tag tag--status">${SEGMENT_LABELS[p.segment]}</span>
        <span class="tag tag--status">${DISCLOSURE_LABELS[p.disclosure_status]}</span>
      </p>
      <p class="muted">
        Last contacted: ${dateCell(p.last_contacted_at)} · Follow-up: ${dateCell(p.follow_up_at)} · Added ${dateCell(p.created_at)} · Updated ${dateCell(p.updated_at)}
      </p>
      <p class="muted">This record is private. Nothing on this page can send an email.</p>
    </div>

    <div class="admin-grid">
      <div class="admin-panel">
        <h2 class="admin-panel__title">Record</h2>
        <form class="admin-form" action="/admin/outreach/${p.id}" method="post">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          ${prospectFields(c, base)}
          <p class="muted">Status is changed in the panel next to this form, so every move follows the workflow order.</p>
          <div class="form-actions">
            <button class="btn" type="submit">Save record</button>
          </div>
        </form>
      </div>

      <div class="admin-panel">
        <h2 class="admin-panel__title">Status</h2>
        ${moves.length === 0
          ? html`<p class="muted">No further status moves are available from “${STATUS_LABELS[p.status]}”.</p>`
          : html`<p class="muted">Record what happened after you contacted the company yourself. Recording a status changes this record only; nothing is sent.</p>
              <div class="admin-row-actions">
                ${moves.map(
                  (status) => html`<form method="post" action="/admin/outreach/${p.id}/status" class="inline-form">
                    <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                    <input type="hidden" name="status" value="${status}" />
                    <button class="btn btn--ghost btn--sm" type="submit">Mark as ${STATUS_LABELS[status]}</button>
                  </form>`,
                )}
              </div>
              <p class="muted">Moving to “Contacted” records today’s date if no contact date exists yet.</p>`}
        ${data.canDelete
          ? html`<hr />
            <h3 class="admin-panel__title">Delete record</h3>
            <p class="muted">Owner only. Removes this private record permanently. Use it when the contact details should no longer be kept.</p>
            <form method="post" action="/admin/outreach/${p.id}/delete" class="inline-form">
              <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
              <button class="btn btn--danger btn--sm" type="submit">Delete record</button>
            </form>`
          : null}
      </div>
    </div>

    <div class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Outreach templates</h2>
      <p class="admin-lede">Choose a template to preview it with this prospect’s details. Copy the text into your own email program; this studio has no send button. Templates are editable in <span class="mono">data/outreach-templates.ts</span>.</p>
      <div class="admin-row-actions">
        ${data.templates.map(
          (template) => html`<a class="btn ${data.preview?.templateId === template.id ? '' : 'btn--ghost'} btn--sm" href="/admin/outreach/${p.id}?template=${template.id}">${template.name}</a>`,
        )}
      </div>
      ${data.preview
        ? html`<div class="admin-panel admin-panel--spaced">
            <h3 class="admin-panel__title">${data.preview.name}</h3>
            ${data.preview.missing.length > 0
              ? html`<p class="form-error" role="alert">Fill these placeholders before use: ${data.preview.missing.join(', ')}. They are shown as [missing: …] below.</p>`
              : null}
            ${data.preview.unknown.length > 0
              ? html`<p class="form-error" role="alert">Unknown placeholders in this template: ${data.preview.unknown.join(', ')}.</p>`
              : null}
            <p><b>Subject:</b> ${data.preview.subject}</p>
            <pre class="mono">${data.preview.body}</pre>
            <p class="muted">Preview only. No email has been sent or queued. Add the prospect’s product or product family for “product_interest” in your own copy if it is still missing.</p>
          </div>`
        : html`<p class="muted">No template selected. Pick one above to see the exact text for ${p.company_name}.</p>`}
    </div>`;

  return adminShell(
    c,
    {
      title: p.company_name,
      section: 'outreach',
      metaTitle: `${p.company_name} · Outreach · Administration`,
      notice: data.notice,
      errors: data.errors,
      actions: html`<a class="btn btn--ghost btn--sm" href="/admin/outreach">All prospects</a>`,
    },
    body,
  );
}
