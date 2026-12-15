import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, raw, type RawHtml } from '../lib/html';
import { formatDate } from '../lib/format';
import { adminShell } from './admin';
import { emptyState } from './components';
import type {
  MediaCheck,
  MediaDuplicateGroup,
  MediaFilters,
  MediaStats,
  MediaVerification,
  ProductAwaitingMedia,
  ProductMediaJoined,
} from '../lib/media';
import { MEDIA_KINDS, MEDIA_KIND_LABELS, isMediaKind } from '../lib/media';

/**
 * Admin media library. Everything shown here is provenance: the page never
 * presents an unapproved asset as usable, and every unknown field says so.
 */

function kindLabel(kind: string): string {
  return isMediaKind(kind) ? MEDIA_KIND_LABELS[kind] : kind;
}

function bytesLabel(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return 'Unknown';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function dimensions(row: { width: number | null; height: number | null }): string {
  if (!row.width || !row.height) return 'Unknown';
  return `${row.width} × ${row.height}`;
}

function unknown(): RawHtml {
  return html`<span class="muted">Unknown</span>`;
}

function valueOrUnknown(value: string | null | undefined): string | RawHtml {
  return value && value.trim() ? value : unknown();
}

function statusLabel(status: string): string {
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  return 'Awaiting review';
}

function checkMark(status: MediaCheck['status']): string {
  if (status === 'pass') return 'Pass';
  if (status === 'warn') return 'Check';
  return 'Blocked';
}

function preview(row: ProductMediaJoined): RawHtml {
  if (row.storage_key) {
    return html`<img src="${row.storage_key}" alt="" width="56" height="56" loading="lazy" />`;
  }
  return html`<span class="muted" aria-hidden="true">—</span>`;
}

function filtersForm(data: { filters: MediaFilters }): RawHtml {
  return html`<form class="admin-filter" method="get" action="/admin/media" role="search">
    <label class="visually-hidden" for="media-q">Search media</label>
    <input class="input" id="media-q" name="q" value="${data.filters.q ?? ''}" placeholder="Product, source or URL…" />
    <label class="visually-hidden" for="media-status">Review status</label>
    <select class="select" id="media-status" name="status">
      ${(['all', 'candidate', 'approved', 'rejected'] as const).map(
        (value) => html`<option value="${value}" ${value === (data.filters.status ?? 'all') ? raw('selected') : null}>${
          value === 'all' ? 'Any status' : statusLabel(value)
        }</option>`,
      )}
    </select>
    <label class="visually-hidden" for="media-kind">Media type</label>
    <select class="select" id="media-kind" name="kind">
      <option value="all" ${(data.filters.kind ?? 'all') === 'all' ? raw('selected') : null}>Any type</option>
      ${MEDIA_KINDS.map(
        (kind) => html`<option value="${kind}" ${kind === data.filters.kind ? raw('selected') : null}>${MEDIA_KIND_LABELS[kind]}</option>`,
      )}
    </select>
    <button class="btn btn--ghost btn--sm" type="submit">Filter</button>
    <a class="btn btn--ghost btn--sm" href="/admin/media">Reset</a>
  </form>`;
}

export function mediaLibraryPage(
  c: Context<AppEnv>,
  data: {
    rows: ProductMediaJoined[];
    stats: MediaStats;
    filters: MediaFilters;
    products: { id: string; name: string }[];
    awaiting: ProductAwaitingMedia[];
    duplicates: MediaDuplicateGroup[];
    broken: ProductMediaJoined[];
    storageReady: boolean;
    notice?: string;
    errors?: string[];
  },
): RawHtml {
  const s = data.stats;
  const pending = data.rows.filter((row) => row.verification_status === 'candidate');

  const body = html`
    <p class="admin-lede">
      Every image that could represent a product is recorded here with its source, licence and verification.
      Nothing is published until an editor approves it. This library starts empty: no demonstration assets are
      seeded, and the public pages show a branded placeholder until a real asset is approved.
    </p>

    <div class="stat-strip">
      <div class="stat-strip__item"><span class="stat-strip__value">${s.total}</span><span class="stat-strip__label">Records</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${s.candidate}</span><span class="stat-strip__label">Awaiting review</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${s.approved}</span><span class="stat-strip__label">Approved</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${s.rejected}</span><span class="stat-strip__label">Rejected</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${s.productsWithApproved}</span><span class="stat-strip__label">Products with media</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${s.productsWithoutApproved}</span><span class="stat-strip__label">Products without media</span></div>
    </div>

    <section class="admin-panel">
      <h2 class="admin-panel__title">Storage and permissions</h2>
      <p>
        Approved asset storage: <strong>${bytesLabel(s.approvedBytes)}</strong>.
        ${data.storageReady
          ? 'The FILES storage binding is present. Uploads are not enabled on this page: record a file under public/ or an external asset URL.'
          : 'The FILES storage binding is not configured, so uploads are refused. Record a versioned file under public/ (for example /img/media/…) or an external asset URL.'}
      </p>
      <p class="evidence-note">
        Public availability is not permission to reuse an image. Each asset needs an exact source, a licence or
        written permission, and any attribution the licence requires. Approval stays blocked while those are missing.
      </p>
    </section>

    ${filtersForm(data)}

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Media records</h2>
      ${data.rows.length === 0
        ? emptyState(
            'No media records',
            'No product image has been recorded yet. Add a source below, or leave the branded placeholder in place on the public site.',
          )
        : html`<div class="table-wrap"><table class="data-table">
            <thead>
              <tr><th>Preview</th><th>Product</th><th>Type</th><th>Status</th><th>Source</th><th>Licence</th><th>Size</th><th></th></tr>
            </thead>
            <tbody>
              ${data.rows.map(
                (row) => html`<tr>
                  <td>${preview(row)}</td>
                  <td>
                    <a href="/admin/media/${row.id}">${row.product_name}</a>
                    ${row.is_primary ? html`<span class="tag tag--status">Primary</span>` : null}
                    <br /><span class="muted mono">${row.product_slug}</span>
                  </td>
                  <td class="mono">${kindLabel(row.kind)}</td>
                  <td><span class="tag tag--status">${statusLabel(row.verification_status)}</span></td>
                  <td class="mono">${valueOrUnknown(row.source_org)}</td>
                  <td class="mono">${valueOrUnknown(row.license_name)}</td>
                  <td class="mono">${dimensions(row)}<br />${bytesLabel(row.bytes)}</td>
                  <td class="admin-row-actions"><a class="btn btn--ghost btn--sm" href="/admin/media/${row.id}">Open</a></td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Awaiting review</h2>
      ${pending.length === 0
        ? html`<p class="muted">No candidate asset is waiting for a decision.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Preview</th><th>Product</th><th>Provenance</th><th>Decision</th></tr></thead>
            <tbody>
              ${pending.map(
                (row) => html`<tr>
                  <td>${preview(row)}</td>
                  <td><a href="/admin/media/${row.id}">${row.product_name}</a><br /><span class="mono muted">${kindLabel(row.kind)}</span></td>
                  <td class="mono">
                    ${row.source_org ?? 'Source unknown'}<br />
                    ${row.license_name ?? 'No licence recorded'}
                  </td>
                  <td class="admin-row-actions">
                    <form method="post" action="/admin/media/${row.id}/approve" class="inline-form">
                      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                      <button class="btn btn--sm" type="submit">Approve</button>
                    </form>
                    <form method="post" action="/admin/media/${row.id}/reject" class="inline-form">
                      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                      <button class="btn btn--ghost btn--sm" type="submit">Reject</button>
                    </form>
                  </td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Record a media asset</h2>
      <details>
        <summary>Open the provenance form</summary>
        <form method="post" action="/admin/media/candidate" class="admin-form">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <p class="evidence-note">
            Add the place you found the asset. A licence and, where required, an attribution must be recorded.
            Approval stays blocked until the source, licence and file are present.
          </p>
          <div class="form-grid">
            <div class="field">
              <label for="m-product">Product</label>
              <select class="select" id="m-product" name="product_id" required>
                <option value="">Choose…</option>
                ${data.products.map((product) => html`<option value="${product.id}">${product.name}</option>`)}
              </select>
            </div>
            <div class="field">
              <label for="m-kind">Media type</label>
              <select class="select" id="m-kind" name="kind">
                ${MEDIA_KINDS.map((kind) => html`<option value="${kind}">${MEDIA_KIND_LABELS[kind]}</option>`)}
              </select>
            </div>
            <div class="field">
              <label for="m-source">Source page</label>
              <input class="input" id="m-source" name="source_url" type="url" placeholder="https://maker.example/press" />
            </div>
            <div class="field">
              <label for="m-org">Source organisation</label>
              <input class="input" id="m-org" name="source_org" maxlength="140" placeholder="Exact manufacturer or outlet" />
            </div>
            <div class="field">
              <label for="m-title">Source title</label>
              <input class="input" id="m-title" name="source_title" maxlength="200" placeholder="Press kit: exact product name" />
            </div>
            <div class="field">
              <label for="m-license">Licence or permission</label>
              <input class="input" id="m-license" name="license_name" maxlength="160" placeholder="e.g. Manufacturer press licence" />
            </div>
            <div class="field">
              <label for="m-license-url">Licence URL</label>
              <input class="input" id="m-license-url" name="license_url" type="url" />
            </div>
            <div class="field">
              <label for="m-attribution">Required attribution</label>
              <input class="input" id="m-attribution" name="attribution" maxlength="300" />
            </div>
            <div class="field">
              <label for="m-storage">Local file path</label>
              <input class="input" id="m-storage" name="storage_key" maxlength="300" placeholder="img/media/your-file.webp" />
              <p class="field__hint">A file under public/. The content hash is computed from it when it exists.</p>
            </div>
            <div class="field">
              <label for="m-external">External asset URL</label>
              <input class="input" id="m-external" name="external_url" type="url" />
            </div>
            <div class="field">
              <label for="m-width">Width (px)</label>
              <input class="input" id="m-width" name="width" inputmode="numeric" />
            </div>
            <div class="field">
              <label for="m-height">Height (px)</label>
              <input class="input" id="m-height" name="height" inputmode="numeric" />
            </div>
            <div class="field">
              <label for="m-format">Format</label>
              <input class="input" id="m-format" name="format" maxlength="20" placeholder="webp" />
            </div>
            <div class="field">
              <label for="m-bytes">File size (bytes)</label>
              <input class="input" id="m-bytes" name="bytes" inputmode="numeric" />
            </div>
            <div class="field">
              <label for="m-acquired">Acquired date</label>
              <input class="input" id="m-acquired" name="acquired_at" type="date" />
            </div>
            <div class="field">
              <label for="m-note">Review note</label>
              <input class="input" id="m-note" name="verification_note" maxlength="500" />
            </div>
          </div>
          <p class="page__actions"><button class="btn" type="submit">Save as candidate</button></p>
        </form>
      </details>
      <form method="post" action="/admin/media/discover" class="inline-form">
        <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
        <button class="btn btn--ghost btn--sm" type="submit">How discovery runs</button>
      </form>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Products with no approved media</h2>
      ${data.awaiting.length === 0
        ? html`<p class="muted">Every product has at least one approved asset.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Product</th><th>Maker</th><th></th></tr></thead>
            <tbody>
              ${data.awaiting.map(
                (product) => html`<tr>
                  <td><a href="/admin/products/${product.id}">${product.name}</a></td>
                  <td>${valueOrUnknown(product.company_name)}</td>
                  <td><a class="btn btn--ghost btn--sm" href="/admin/media?product=${product.id}">Media</a></td>
                </tr>`,
              )}
            </tbody>
          </table></div>
          <p class="evidence-note">The public site shows an honest placeholder for these products. It does not borrow an image from another product.</p>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Duplicate assets</h2>
      ${data.duplicates.length === 0
        ? html`<p class="muted">No two records share a content hash.</p>`
        : html`<ul>
            ${data.duplicates.map(
              (group) => html`<li>
                <p class="mono muted">${group.content_hash.slice(0, 16)}… · ${group.count} records</p>
                <ul>
                  ${group.rows.map(
                    (row) => html`<li><a href="/admin/media/${row.id}">${row.product_name}</a> <span class="mono muted">${row.kind}</span></li>`,
                  )}
                </ul>
              </li>`,
            )}
          </ul>`}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Broken or missing files</h2>
      ${data.broken.length === 0
        ? html`<p class="muted">Every approved record has a file or external URL that passes the path check.</p>`
        : html`<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Product</th><th>Record</th><th>Problem</th></tr></thead>
            <tbody>
              ${data.broken.map(
                (row) => html`<tr>
                  <td><a href="/admin/media/${row.id}">${row.product_name}</a></td>
                  <td class="mono">${row.storage_key ?? row.external_url ?? 'no location'}</td>
                  <td>${!row.storage_key && !row.external_url ? 'No file recorded' : 'Local file missing or outside public/'}</td>
                </tr>`,
              )}
            </tbody>
          </table></div>`}
    </section>`;

  return adminShell(c, { title: 'Media', section: 'media', notice: data.notice, errors: data.errors }, body);
}

export function mediaDetailPage(
  c: Context<AppEnv>,
  data: {
    row: ProductMediaJoined;
    verification: MediaVerification;
    storageReady: boolean;
    notice?: string;
    errors?: string[];
  },
): RawHtml {
  const row = data.row;
  const v = data.verification;

  const body = html`
    <p class="admin-lede">
      <a href="/admin/media">← All media</a> · ${kindLabel(row.kind)} for
      <a href="/admin/products/${row.product_id}">${row.product_name}</a>
    </p>

    <section class="admin-panel">
      <h2 class="admin-panel__title">Provenance</h2>
      ${row.storage_key
        ? html`<p><img src="${row.storage_key}" alt="Preview of the recorded asset" width="240" height="240" loading="lazy" /></p>`
        : html`<p class="muted">${row.external_url ? 'This record points at an external URL, which is not embedded here.' : 'No same-origin file is recorded.'}</p>`}
      <p class="mono muted">${statusLabel(row.verification_status)}${row.is_primary ? ' · primary image' : ''}</p>
      <dl class="kv">
        <dt>Product</dt><dd>${row.product_name}</dd>
        <dt>Product slug</dt><dd class="mono">${row.product_slug}</dd>
        <dt>Maker</dt><dd>${valueOrUnknown(row.company_name)}</dd>
        <dt>Media type</dt><dd>${kindLabel(row.kind)}</dd>
        <dt>Source page</dt><dd class="mono">${valueOrUnknown(row.source_url)}</dd>
        <dt>Source organisation</dt><dd>${valueOrUnknown(row.source_org)}</dd>
        <dt>Source title</dt><dd>${valueOrUnknown(row.source_title)}</dd>
        <dt>Licence or permission</dt><dd>${valueOrUnknown(row.license_name)}</dd>
        <dt>Licence URL</dt><dd class="mono">${valueOrUnknown(row.license_url)}</dd>
        <dt>Required attribution</dt><dd>${valueOrUnknown(row.attribution)}</dd>
        <dt>Local file</dt><dd class="mono">${valueOrUnknown(row.storage_key)}</dd>
        <dt>External asset URL</dt><dd class="mono">${valueOrUnknown(row.external_url)}</dd>
        <dt>Dimensions</dt><dd>${dimensions(row)}</dd>
        <dt>Format</dt><dd>${valueOrUnknown(row.format)}</dd>
        <dt>File size</dt><dd>${bytesLabel(row.bytes)}</dd>
        <dt>Content hash (SHA-256)</dt><dd class="mono">${valueOrUnknown(row.content_hash)}</dd>
        <dt>Acquired</dt><dd>${row.acquired_at ? formatDate(row.acquired_at) : unknown()}</dd>
        <dt>Verified</dt><dd>${row.verified_at ? formatDate(row.verified_at) : unknown()}</dd>
        <dt>Verified by</dt><dd>${valueOrUnknown(row.verified_by)}</dd>
        <dt>Review note</dt><dd>${valueOrUnknown(row.verification_note)}</dd>
        <dt>Record created</dt><dd class="mono">${formatDate(row.created_at)}</dd>
        <dt>Record updated</dt><dd class="mono">${formatDate(row.updated_at)}</dd>
      </dl>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Verification checks</h2>
      <p class="evidence-note">
        A matching file name is never enough. Approval is blocked while a check fails; warnings need a human decision.
      </p>
      <ul>
        ${v.checks.map(
          (check) => html`<li>
            <strong>${checkMark(check.status)}:</strong> ${check.label}
            <span class="muted">— ${check.detail || 'No detail recorded.'}</span>
          </li>`,
        )}
      </ul>
      ${v.blockers.length > 0
        ? html`<div class="form-error" role="alert"><p>Approval is blocked:</p><ul>${v.blockers.map((item) => html`<li>${item}</li>`)}</ul></div>`
        : html`<p class="form-ok" role="status">No blocking problem was found. Approval is still a human decision.</p>`}
      ${v.warnings.length > 0
        ? html`<div class="form-error"><p>Check these before approving:</p><ul>${v.warnings.map((item) => html`<li>${item}</li>`)}</ul></div>`
        : null}
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Decision</h2>
      ${row.verification_status !== 'approved'
        ? html`<form method="post" action="/admin/media/${row.id}/approve" class="admin-form">
            <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
            <div class="field">
              <label for="approve-note">Approval note (optional)</label>
              <input class="input" id="approve-note" name="note" maxlength="500" placeholder="What did you check?" />
            </div>
            <p class="page__actions"><button class="btn" type="submit">Approve asset</button></p>
          </form>`
        : html`<p class="form-ok" role="status">This asset is approved and may be shown. ${row.is_primary ? 'It is the primary image.' : 'It is not the primary image.'}</p>`}

      <div class="admin-row-actions">
        ${row.verification_status !== 'rejected'
          ? html`<form method="post" action="/admin/media/${row.id}/reject" class="inline-form">
              <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
              <label class="visually-hidden" for="reject-note">Rejection reason</label>
              <input class="input input--narrow" id="reject-note" name="note" maxlength="500" placeholder="Reason (recorded)" />
              <button class="btn btn--ghost btn--sm" type="submit">Reject asset</button>
            </form>`
          : null}
        ${row.verification_status === 'approved' && !row.is_primary
          ? html`<form method="post" action="/admin/media/${row.id}/primary" class="inline-form">
              <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
              <button class="btn btn--ghost btn--sm" type="submit">Make primary image</button>
            </form>`
          : null}
      </div>
    </section>

    <section class="admin-panel admin-panel--spaced">
      <h2 class="admin-panel__title">Delete record</h2>
      <p class="evidence-note">This removes the provenance record. It does not delete a file under public/.</p>
      <form method="post" action="/admin/media/${row.id}/delete" class="admin-form">
        <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
        <div class="field">
          <label><input type="checkbox" name="confirm" value="1" required /> I understand this record will be removed.</label>
        </div>
        <p class="page__actions"><button class="btn btn--sm" type="submit">Delete record</button></p>
      </form>
    </section>`;

  return adminShell(c, { title: 'Media record', section: 'media', notice: data.notice, errors: data.errors }, body);
}
