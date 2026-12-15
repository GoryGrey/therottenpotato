import type { Context } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import { html, raw, type RawHtml } from '../lib/html';
import { hasRole } from '../lib/auth';
import { layout, type PageMeta } from './layout';
import { scoreBadge, statusTag, emptyState } from './components';
import { formatDate } from '../lib/format';
import type { ProductRow, CategoryRow, CompanyRow, ArticleRow } from '../lib/repo';

/** Administration shell and pages. Access control is enforced in the routes. */

const ADMIN_NAV: { section: string; href: string; label: string; role: SessionUser['role'] }[] = [
  { section: 'overview', href: '/admin', label: 'Overview', role: 'moderator' },
  { section: 'products', href: '/admin/products', label: 'Products', role: 'editor' },
  { section: 'reviews', href: '/admin/reviews', label: 'Review queue', role: 'moderator' },
  { section: 'community', href: '/admin/community', label: 'Community', role: 'moderator' },
  { section: 'reports', href: '/admin/reports', label: 'Reports', role: 'moderator' },
  { section: 'articles', href: '/admin/articles', label: 'Editorial', role: 'editor' },
  { section: 'queue', href: '/admin/queue', label: 'Editorial queue', role: 'editor' },
  { section: 'sources', href: '/admin/sources', label: 'Sources', role: 'editor' },
  { section: 'newsletter', href: '/admin/newsletter', label: 'Newsletter', role: 'editor' },
  { section: 'outreach', href: '/admin/outreach', label: 'Outreach', role: 'editor' },
  { section: 'claims', href: '/admin/claims', label: 'Claim checks', role: 'editor' },
  { section: 'jobs', href: '/admin/jobs', label: 'Ingestion', role: 'editor' },
  { section: 'settings', href: '/admin/settings', label: 'Settings', role: 'editor' },
  { section: 'audit', href: '/admin/audit', label: 'Audit log', role: 'editor' },
  { section: 'media', href: '/admin/media', label: 'Media', role: 'editor' },
  { section: 'users', href: '/admin/users', label: 'Users', role: 'owner' },
];

export function adminShell(
  c: Context<AppEnv>,
  options: {
    title: string;
    section: string;
    metaTitle?: string;
    description?: string;
    actions?: RawHtml | null;
    notice?: string;
    errors?: string[];
  },
  body: unknown,
): RawHtml {
  const user = c.get('user');
  const nav = ADMIN_NAV.filter((item) => hasRole(user, item.role));

  const content = html`
  ${options.notice ? html`<p class="form-ok" role="status">${options.notice}</p>` : null}
  ${options.errors && options.errors.length > 0
    ? html`<div class="form-error" role="alert">${options.errors.map((error) => html`<p>${error}</p>`)}</div>`
    : null}
  ${body}`;

  return layout(
    c,
    {
      title: options.metaTitle ?? `${options.title} · Administration`,
      description: options.description ?? 'Administration for The Rotten Potato.',
      path: '/admin',
      noindex: true,
      bodyClass: 'is-admin',
    },
    html`<div class="container admin">
      <div class="admin__rail">
        <p class="admin__rail-title">Control room</p>
        <nav class="admin__nav" aria-label="Administration">
          ${nav.map(
            (item) => html`<a class="admin__nav-link ${item.section === options.section ? 'is-active' : ''}" href="${item.href}" ${item.section === options.section ? raw('aria-current="page"') : null}>
              <span class="admin__nav-dot" aria-hidden="true"></span>${item.label}
            </a>`,
          )}
        </nav>
        <div class="admin__rail-foot">
          <p class="mono">${user?.displayName ?? ''}</p>
          <p class="mono muted">${user?.role ?? ''}</p>
          <a href="/" class="admin__rail-link">← View site</a>
        </div>
      </div>
      <div class="admin__main">
        <div class="admin-bar">
          <h1 class="admin-bar__title">${options.title}</h1>
          <div class="admin-bar__actions">${options.actions ?? null}</div>
        </div>
        ${content}
      </div>
    </div>`,
  );
}

export function webError(c: Context<AppEnv>, eyebrow: string, title: string, message: string): RawHtml {
  return layout(
    c,
    { title, path: '/admin', noindex: true },
    html`<div class="container page">
      <p class="eyebrow">${eyebrow}</p>
      <h1 class="page__title">${title}</h1>
      <p class="page__lede">${message}</p>
      <p class="page__actions"><a class="btn btn--ghost" href="/">Back to the site</a> <a class="btn btn--ghost" href="/login">Sign in</a></p>
    </div>`,
  );
}

function options(values: readonly string[], current: string | null, labels?: Record<string, string>): RawHtml {
  return html`${values.map(
    (value) => html`<option value="${value}" ${value === current ? raw('selected') : null}>${labels?.[value] ?? value}</option>`,
  )}`;
}

function checked(value: boolean): RawHtml | null {
  return value ? raw('checked') : null;
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export interface AdminCounts {
  products: number;
  unrated: number;
  rated: number;
  pending_reviews: number;
  pending_articles: number;
  pending_community: number;
  failed_jobs: number;
  total_jobs: number;
  users: number;
  sources: number;
  open_reports: number;
  unchecked_claims: number;
  scheduled_articles: number;
}

export function overviewPage(
  c: Context<AppEnv>,
  data: {
    counts: AdminCounts;
    activity: { actor_label: string; action: string; entity: string; entity_id: string | null; created_at: string }[];
    tableRows: { name: string; rows: number }[];
    demoMode: boolean;
    secretConfigured: boolean;
    reviewSamplePending: number;
    lastJob: { status: string; kind: string; started_at: string; error: string | null } | null;
  },
): RawHtml {
  const counts = data.counts;
  const issues = [
    { count: counts.pending_reviews, label: 'independent reviews awaiting a decision', href: '/admin/reviews' },
    { count: counts.pending_community, label: 'community reviews awaiting moderation', href: '/admin/community' },
    { count: counts.open_reports, label: 'open abuse reports', href: '/admin/reports' },
    { count: counts.unchecked_claims, label: 'claims with no evidence verdict', href: '/admin/claims' },
    { count: counts.pending_articles, label: 'editorial drafts not ready to publish', href: '/admin/articles?status=draft' },
    { count: counts.failed_jobs, label: 'failed ingestion jobs', href: '/admin/jobs?status=failed' },
  ].filter((issue) => issue.count > 0);

  const body = html`
    <div class="stat-strip">
      <div class="stat-strip__item"><span class="stat-strip__value">${counts.products}</span><span class="stat-strip__label">Products</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${counts.rated}</span><span class="stat-strip__label">Rated (evidence met)</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${counts.unrated}</span><span class="stat-strip__label">Unrated</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${counts.sources}</span><span class="stat-strip__label">Sources</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${counts.users}</span><span class="stat-strip__label">Accounts</span></div>
      <div class="stat-strip__item"><span class="stat-strip__value">${counts.scheduled_articles}</span><span class="stat-strip__label">Scheduled articles</span></div>
    </div>

    <div class="admin-grid">
      <section class="admin-panel">
        <h2 class="admin-panel__title">Outstanding work</h2>
        ${issues.length === 0
          ? html`<p class="muted">Nothing is waiting. That is either good news or a sign that automated discovery is not running.</p>`
          : html`<ul class="issue-list">
              ${issues.map(
                (issue) => html`<li class="issue-list__item">
                  <a href="${issue.href}"><span class="issue-list__count">${issue.count}</span><span>${issue.label}</span></a>
                </li>`,
              )}
            </ul>`}
        <h2 class="admin-panel__title admin-panel__title--spaced">Environment</h2>
        <dl class="kv">
          <dt>Demonstration data</dt><dd>${data.demoMode ? 'Visible (DEMO_MODE=1). Never deploy with this on.' : 'Hidden. Public queries exclude fixture rows.'}</dd>
          <dt>CSRF secret</dt><dd>${data.secretConfigured ? 'Configured.' : 'Missing. Writes are refused until SESSION_SECRET is set.'}</dd>
          <dt>Last ingestion</dt><dd>${data.lastJob ? `${data.lastJob.kind} · ${data.lastJob.status} · ${formatDate(data.lastJob.started_at)}` : 'No job has run.'}</dd>
        </dl>
        ${data.lastJob?.error ? html`<p class="form-error">${data.lastJob.error}</p>` : null}
      </section>

      <section class="admin-panel">
        <h2 class="admin-panel__title">Recent activity</h2>
        ${data.activity.length === 0
          ? html`<p class="muted">No audited actions yet.</p>`
          : html`<div class="table-wrap"><table class="data-table">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
              <tbody>
                ${data.activity.map(
                  (row) => html`<tr>
                    <td class="mono">${formatDate(row.created_at)}</td>
                    <td>${row.actor_label}</td>
                    <td class="mono">${row.action}</td>
                    <td class="mono">${row.entity}${row.entity_id ? ` · ${row.entity_id.slice(0, 8)}` : ''}</td>
                  </tr>`,
                )}
              </tbody>
            </table></div>`}
        <h2 class="admin-panel__title admin-panel__title--spaced">Database footprint</h2>
        <div class="table-wrap"><table class="data-table data-table--numeric">
          <thead><tr><th>Table</th><th>Rows</th></tr></thead>
          <tbody>${data.tableRows.map((row) => html`<tr><td>${row.name}</td><td>${row.rows}</td></tr>`)}</tbody>
        </table></div>
        <p class="evidence-note">D1 free tier allows 5 GB storage and 5 million row reads per day. See OPERATIONS.md for thresholds.</p>
      </section>
    </div>`;

  return adminShell(c, { title: 'Overview', section: 'overview' }, body);
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export function productsPage(
  c: Context<AppEnv>,
  data: {
    rows: ProductRow[];
    total: number;
    page: number;
    pages: number;
    q: string;
    status: string;
  },
): RawHtml {
  const actions = html`<a class="btn btn--sm" href="/admin/products/new">New product</a>`;
  const statusTabs = [
    ['', 'All'],
    ['rated', 'Rated'],
    ['provisional', 'Provisional'],
    ['unrated', 'Unrated'],
  ];

  const body = html`
    <form class="admin-filter" method="get" action="/admin/products" role="search">
      <label class="visually-hidden" for="admin-product-q">Search products</label>
      <input class="input" id="admin-product-q" name="q" value="${data.q}" placeholder="Search name, maker, family…" />
      <select class="select" name="status" aria-label="Rating status">
        ${statusTabs.map(([value, label]) => html`<option value="${value}" ${value === data.status ? raw('selected') : null}>${label}</option>`)}
      </select>
      <button class="btn btn--ghost btn--sm" type="submit">Filter</button>
      <span class="admin-filter__count mono muted">${data.total} record${data.total === 1 ? '' : 's'}</span>
    </form>

    <div class="table-wrap">
      <table class="data-table admin-table">
        <thead>
          <tr><th>Product</th><th>Category</th><th>Score</th><th>Status</th><th>Updated</th><th></th></tr>
        </thead>
        <tbody>
          ${data.rows.map(
            (product) => html`<tr>
              <td>
                <a href="/product/${product.slug}">${product.name}</a>
                ${product.is_demo ? html`<span class="tag tag--demo">DEMO</span>` : null}
                <br /><span class="muted mono">${product.company_name ?? 'No maker'}</span>
              </td>
              <td class="mono">${product.category_slug}</td>
              <td>${scoreBadge(product.spudscore, product.score_status, { size: 'sm', confidence: product.score_confidence })}</td>
              <td>${statusTag(product.status)}</td>
              <td class="mono">${formatDate(product.updated_at)}</td>
              <td class="admin-row-actions">
                <a class="btn btn--ghost btn--sm" href="/admin/products/${product.id}">Edit</a>
                <form method="post" action="/admin/products/${product.id}/score" class="inline-form">
                  <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                  <button class="btn btn--ghost btn--sm" type="submit">Recalculate</button>
                </form>
              </td>
            </tr>`,
          )}
          ${data.rows.length === 0 ? html`<tr><td colspan="6">${emptyState('No products matched', 'Change the filter or create a product record.')}</td></tr>` : null}
        </tbody>
      </table>
    </div>

    ${data.pages > 1
      ? html`<nav class="admin-pager" aria-label="Pagination">
          ${data.page > 1 ? html`<a href="/admin/products?page=${data.page - 1}&status=${data.status}&q=${encodeURIComponent(data.q)}">← Previous</a>` : null}
          <span class="mono">Page ${data.page} of ${data.pages}</span>
          ${data.page < data.pages ? html`<a href="/admin/products?page=${data.page + 1}&status=${data.status}&q=${encodeURIComponent(data.q)}">Next →</a>` : null}
        </nav>`
      : null}`;

  return adminShell(c, { title: 'Products', section: 'products', actions }, body);
}

export interface ProductFormValues {
  name: string;
  slug: string;
  company_id: string;
  category_slug: string;
  family: string;
  version: string;
  status: string;
  release_date: string;
  website: string;
  docs_url: string;
  summary: string;
  description: string;
  pricing_model: string;
  price: string;
  price_kind: string;
  price_period: string;
  price_verified_at: string;
  price_note: string;
  license: string;
  platforms: string;
  system_requirements: string;
  limitations: string;
  known_issues: string;
  evaluation_scope: string;
  last_verified_at: string;
  featured: string;
}

export function emptyProductForm(): ProductFormValues {
  return {
    name: '',
    slug: '',
    company_id: '',
    category_slug: '',
    family: '',
    version: '',
    status: 'released',
    release_date: '',
    website: '',
    docs_url: '',
    summary: '',
    description: '',
    pricing_model: 'unknown',
    price: '',
    price_kind: '',
    price_period: '',
    price_verified_at: '',
    price_note: '',
    license: '',
    platforms: '',
    system_requirements: '',
    limitations: '',
    known_issues: '',
    evaluation_scope: 'not_tested',
    last_verified_at: '',
    featured: '',
  };
}

export function productFormPage(
  c: Context<AppEnv>,
  data: {
    values: ProductFormValues;
    companies: CompanyRow[];
    categories: CategoryRow[];
    product?: ProductRow | null;
    errors?: string[];
    notice?: string;
  },
): RawHtml {
  const editing = Boolean(data.product);
  const v = data.values;
  const actions = editing
    ? html`<a class="btn btn--ghost btn--sm" href="/product/${data.product?.slug}" target="_blank" rel="noopener">View public page</a>`
    : null;

  const body = html`
    <form method="post" action="${editing ? `/admin/products/${data.product?.id}` : '/admin/products'}" class="admin-form">
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />

      <fieldset class="form-section">
        <legend>Identity</legend>
        <div class="form-grid">
          <div class="field">
            <label for="p-name">Name</label>
            <input class="input" id="p-name" name="name" required maxlength="140" value="${v.name}" />
          </div>
          <div class="field">
            <label for="p-slug">Web address (slug)</label>
            <input class="input" id="p-slug" name="slug" maxlength="90" value="${v.slug}" placeholder="auto from name" />
            <p class="field__hint">Lowercase letters, numbers and hyphens. Changing it breaks existing links.</p>
          </div>
          <div class="field">
            <label for="p-company">Maker or publisher</label>
            <select class="select" id="p-company" name="company_id">
              <option value="">No company record</option>
              ${data.companies.map(
                (company) => html`<option value="${company.id}" ${company.id === v.company_id ? raw('selected') : null}>${company.name}</option>`,
              )}
            </select>
          </div>
          <div class="field">
            <label for="p-category">Category</label>
            <select class="select" id="p-category" name="category_slug" required>
              <option value="">Choose…</option>
              ${data.categories.map(
                (category) => html`<option value="${category.slug}" ${category.slug === v.category_slug ? raw('selected') : null}>${category.name}</option>`,
              )}
            </select>
          </div>
          <div class="field">
            <label for="p-family">Family</label>
            <input class="input" id="p-family" name="family" maxlength="80" value="${v.family}" />
          </div>
          <div class="field">
            <label for="p-version">Version</label>
            <input class="input" id="p-version" name="version" maxlength="80" value="${v.version}" />
          </div>
          <div class="field">
            <label for="p-status">Status</label>
            <select class="select" id="p-status" name="status">
              ${options(['released', 'beta', 'preview', 'announced', 'discontinued'], v.status)}
            </select>
          </div>
          <div class="field">
            <label for="p-release">Release date</label>
            <input class="input" id="p-release" name="release_date" type="date" value="${v.release_date}" />
          </div>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>Description</legend>
        <div class="field">
          <label for="p-summary">Summary (used in listings)</label>
          <input class="input" id="p-summary" name="summary" maxlength="280" value="${v.summary}" />
        </div>
        <div class="field">
          <label for="p-description">Description</label>
          <textarea class="textarea textarea--short" id="p-description" name="description" maxlength="6000">${v.description}</textarea>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="p-website">Official website</label>
            <input class="input" id="p-website" name="website" type="url" value="${v.website}" />
          </div>
          <div class="field">
            <label for="p-docs">Documentation</label>
            <input class="input" id="p-docs" name="docs_url" type="url" value="${v.docs_url}" />
          </div>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>Pricing</legend>
        <div class="form-grid">
          <div class="field">
            <label for="p-model">Pricing model</label>
            <select class="select" id="p-model" name="pricing_model">
              ${options(['one_time', 'subscription', 'free', 'freemium', 'usage_based', 'mixed', 'unknown'], v.pricing_model)}
            </select>
          </div>
          <div class="field">
            <label for="p-price">Price (in currency units)</label>
            <input class="input" id="p-price" name="price" inputmode="decimal" value="${v.price}" placeholder="e.g. 1599.00" />
            <p class="field__hint">Leave empty when no price is verified. Empty is displayed as “Price not verified”.</p>
          </div>
          <div class="field">
            <label for="p-kind">Price type</label>
            <select class="select" id="p-kind" name="price_kind">
              ${options(['', 'msrp_launch', 'list', 'observed'], v.price_kind, { '': 'Unspecified', msrp_launch: 'Launch MSRP', list: 'List price', observed: 'Observed retail' })}
            </select>
          </div>
          <div class="field">
            <label for="p-period">Billing period</label>
            <select class="select" id="p-period" name="price_period">
              ${options(['', 'month', 'year', 'one_time'], v.price_period, { '': 'Not applicable', month: 'Per month', year: 'Per year', one_time: 'One-off' })}
            </select>
          </div>
          <div class="field">
            <label for="p-verified">Price verified on</label>
            <input class="input" id="p-verified" name="price_verified_at" type="date" value="${v.price_verified_at}" />
          </div>
          <div class="field form-grid__wide">
            <label for="p-price-note">Price note</label>
            <input class="input" id="p-price-note" name="price_note" maxlength="300" value="${v.price_note}" placeholder="e.g. Launch MSRP, not re-checked against retail" />
          </div>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>Evidence and limitations</legend>
        <div class="form-grid">
          <div class="field">
            <label for="p-eval">Evaluation scope</label>
            <select class="select" id="p-eval" name="evaluation_scope">
              ${options(['not_tested', 'editorial_hands_on', 'labs_tested'], v.evaluation_scope, {
                not_tested: 'Not tested by us',
                editorial_hands_on: 'Editor had hands-on access',
                labs_tested: 'Tested in Potato Labs',
              })}
            </select>
            <p class="field__hint">This drives the wording on the public page. Never claim testing that did not happen.</p>
          </div>
          <div class="field">
            <label for="p-license">Licensing</label>
            <input class="input" id="p-license" name="license" maxlength="160" value="${v.license}" />
          </div>
          <div class="field form-grid__wide">
            <label for="p-platforms">Supported platforms (comma separated)</label>
            <input class="input" id="p-platforms" name="platforms" value="${v.platforms}" placeholder="Windows, macOS, Linux" />
          </div>
          <div class="field form-grid__wide">
            <label for="p-requirements">System requirements</label>
            <input class="input" id="p-requirements" name="system_requirements" maxlength="500" value="${v.system_requirements}" />
          </div>
          <div class="field">
            <label for="p-limitations">Known limitations (one per line)</label>
            <textarea class="textarea textarea--short" id="p-limitations" name="limitations" maxlength="4000">${v.limitations}</textarea>
          </div>
          <div class="field">
            <label for="p-issues">Known issues (one per line)</label>
            <textarea class="textarea textarea--short" id="p-issues" name="known_issues" maxlength="4000">${v.known_issues}</textarea>
          </div>
          <div class="field">
            <label for="p-verified-at">Record last verified</label>
            <input class="input" id="p-verified-at" name="last_verified_at" type="date" value="${v.last_verified_at}" />
          </div>
          <div class="field">
            <label class="check"><input type="checkbox" name="featured" value="1" ${checked(v.featured === '1')} /> <span>Feature on the homepage</span></label>
          </div>
        </div>
      </fieldset>

      <div class="form-actions">
        <button class="btn" type="submit">${editing ? 'Save changes' : 'Create product'}</button>
        <a class="btn btn--ghost" href="/admin/products">Cancel</a>
      </div>
    </form>

    ${editing && data.product
      ? html`<section class="admin-panel admin-panel--spaced">
          <h2 class="admin-panel__title">Score</h2>
          <p>
            ${scoreBadge(data.product.spudscore, data.product.score_status, { size: 'lg', confidence: data.product.score_confidence })}
          </p>
          <p class="muted">
            Scores are recalculated from stored evidence only. Recording more reviews does not raise a score by itself.
            A rating needs at least three independent sources with sufficient reliability.
          </p>
          <div class="form-actions">
            <form method="post" action="/admin/products/${data.product.id}/score" class="inline-form">
              <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
              <button class="btn btn--ghost" type="submit">Recalculate now</button>
            </form>
            ${data.product.status !== 'discontinued'
              ? html`<form method="post" action="/admin/products/${data.product.id}/archive" class="inline-form">
                  <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                  <button class="btn btn--danger" type="submit">Mark discontinued</button>
                </form>`
              : null}
          </div>
        </section>`
      : null}`;

  return adminShell(
    c,
    {
      title: editing ? `Edit: ${data.product?.name}` : 'New product',
      section: 'products',
      actions,
      errors: data.errors,
      notice: data.notice,
    },
    body,
  );
}

// ---------------------------------------------------------------------------
// Review queue
// ---------------------------------------------------------------------------

export interface QueueReview {
  id: string;
  product_name: string;
  product_slug: string;
  publisher: string;
  title: string;
  url: string;
  published_at: string | null;
  score_pct: number | null;
  reliability: number | null;
  coi_flag: number;
  version_note: string | null;
  excerpt: string | null;
  status: string;
  is_demo: number;
}

export function reviewsQueuePage(c: Context<AppEnv>, data: { rows: QueueReview[]; pending: number }): RawHtml {
  const body = html`
    <p class="admin-lede">
      ${data.pending} review${data.pending === 1 ? '' : 's'} awaiting a decision. Accepting a review adds it to the
      independent reviewer channel. Rejecting or flagging a conflict of interest keeps it out of every score.
    </p>
    ${data.rows.length === 0
      ? emptyState('Queue empty', 'No review candidates are waiting. New candidates arrive from the ingestion pipeline.')
      : html`<div class="queue">
          ${data.rows.map(
            (review) => html`<article class="queue-card">
              <div class="queue-card__head">
                <div>
                  <p class="mono muted">${review.publisher}${review.reliability !== null ? ` · reliability ${review.reliability}/100` : ' · no source reliability'}</p>
                  <h2 class="queue-card__title"><a href="${review.url}" rel="noopener noreferrer nofollow" target="_blank">${review.title}</a></h2>
                  <p class="queue-card__product">For <a href="/product/${review.product_slug}">${review.product_name}</a> · ${review.published_at ? formatDate(review.published_at) : 'Date unknown'}</p>
                </div>
                <div class="queue-card__score">
                  ${review.score_pct !== null ? html`<span class="mono">${review.score_pct.toFixed(0)}%</span>` : html`<span class="muted mono">no score</span>`}
                </div>
              </div>
              ${review.excerpt ? html`<p class="queue-card__excerpt">${review.excerpt}</p>` : null}
              ${review.version_note ? html`<p class="queue-card__note">Version note: ${review.version_note}</p>` : null}
              ${review.is_demo ? html`<p class="tag tag--demo">DEMO</p>` : null}
              <form method="post" action="/admin/reviews/${review.id}" class="queue-card__form">
                <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                <input class="input" name="note" maxlength="300" placeholder="Decision note (recorded in the audit log)" />
                <div class="queue-card__buttons">
                  <button class="btn btn--sm" name="action" value="accept" type="submit">Accept</button>
                  <button class="btn btn--ghost btn--sm" name="action" value="reject" type="submit">Reject</button>
                  <button class="btn btn--danger btn--sm" name="action" value="coi" type="submit">Flag conflict of interest</button>
                </div>
              </form>
            </article>`,
          )}
        </div>`}`;

  return adminShell(c, { title: 'Review queue', section: 'reviews' }, body);
}

// ---------------------------------------------------------------------------
// Community moderation
// ---------------------------------------------------------------------------

export interface ModerationRow {
  id: string;
  product_name: string;
  product_slug: string;
  display_name: string;
  rating: number;
  title: string;
  body: string;
  ownership: string;
  usage_period: string | null;
  disclosure: string | null;
  status: string;
  created_at: string;
  is_demo: number;
}

export function communityModerationPage(c: Context<AppEnv>, data: { rows: ModerationRow[]; pending: number }): RawHtml {
  const body = html`
    <p class="admin-lede">
      ${data.pending} review${data.pending === 1 ? '' : 's'} awaiting moderation. Check that the review is specific,
      that any commercial relationship is disclosed, and that it is not a duplicate or a personal attack.
      Approving a review can change the product's community channel.
    </p>
    ${data.rows.length === 0
      ? emptyState('Nothing waiting', 'New community reviews appear here before publication.')
      : html`<div class="queue">
          ${data.rows.map(
            (review) => html`<article class="queue-card">
              <div class="queue-card__head">
                <div>
                  <p class="mono muted">${review.display_name} · ${review.ownership === 'bought' ? 'bought it' : review.ownership.replace('_', ' ')} · ${formatDate(review.created_at)}</p>
                  <h2 class="queue-card__title">${review.title}</h2>
                  <p class="queue-card__product">For <a href="/product/${review.product_slug}">${review.product_name}</a>${review.usage_period ? ` · used ${review.usage_period}` : ''}</p>
                </div>
                <div class="queue-card__score"><span class="mono">${review.rating}/10</span></div>
              </div>
              <p class="queue-card__excerpt queue-card__excerpt--long">${review.body}</p>
              ${review.disclosure ? html`<p class="queue-card__note">Disclosure: ${review.disclosure}</p>` : html`<p class="queue-card__note muted">No commercial disclosure supplied.</p>`}
              ${review.is_demo ? html`<p class="tag tag--demo">DEMO</p>` : null}
              <form method="post" action="/admin/community/${review.id}" class="queue-card__form">
                <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                <input class="input" name="note" maxlength="300" placeholder="Moderation note (shown to the author)" />
                <div class="queue-card__buttons">
                  <button class="btn btn--sm" name="action" value="approve" type="submit">Approve</button>
                  <button class="btn btn--ghost btn--sm" name="action" value="reject" type="submit">Reject</button>
                </div>
              </form>
            </article>`,
          )}
        </div>`}`;
  return adminShell(c, { title: 'Community moderation', section: 'community' }, body);
}

export interface ReportRow {
  id: string;
  reason: string;
  detail: string | null;
  status: string;
  created_at: string;
  review_id: string;
  review_title: string;
  product_slug: string;
  product_name: string;
}

export function reportsPage(c: Context<AppEnv>, data: { rows: ReportRow[] }): RawHtml {
  const body = html`
    <p class="admin-lede">Reports are reviewed by a moderator. Removing content does not automatically delete a review; set it to rejected in the community queue.</p>
    ${data.rows.length === 0
      ? emptyState('No open reports', 'Nothing has been reported.')
      : html`<div class="table-wrap"><table class="data-table admin-table">
          <thead><tr><th>Reported</th><th>Reason</th><th>Review</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${data.rows.map(
              (report) => html`<tr>
                <td class="mono">${formatDate(report.created_at)}</td>
                <td>${report.reason}${report.detail ? html`<br /><span class="muted">${report.detail}</span>` : null}</td>
                <td><a href="/product/${report.product_slug}">${report.review_title}</a><br /><span class="muted">${report.product_name}</span></td>
                <td>${statusTag(report.status)}</td>
                <td>
                  <form method="post" action="/admin/reports/${report.id}" class="inline-form">
                    <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                    <button class="btn btn--sm" name="action" value="resolve" type="submit">Resolve</button>
                    <button class="btn btn--ghost btn--sm" name="action" value="dismiss" type="submit">Dismiss</button>
                  </form>
                </td>
              </tr>`,
            )}
          </tbody>
        </table></div>`}`;
  return adminShell(c, { title: 'Reports', section: 'reports' }, body);
}

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

export function articlesPage(c: Context<AppEnv>, data: { rows: ArticleRow[]; status: string; counts: Record<string, number> }): RawHtml {
  const actions = html`<a class="btn btn--sm" href="/admin/articles/new">New article</a>`;
  const tabs: [string, string][] = [
    ['draft', 'Drafts'],
    ['in_review', 'In review'],
    ['scheduled', 'Scheduled'],
    ['published', 'Published'],
    ['retracted', 'Retracted'],
  ];

  const body = html`
    <div class="tabs">
      ${tabs.map(
        (tab) => html`<a class="tab ${tab[0] === data.status ? 'is-active' : ''}" href="/admin/articles?status=${tab[0]}">${tab[1]} <span class="mono muted">${data.counts[tab[0]] ?? 0}</span></a>`,
      )}
    </div>
    ${data.rows.length === 0
      ? emptyState('Nothing here', 'No articles in this state.')
      : html`<div class="table-wrap"><table class="data-table admin-table">
          <thead><tr><th>Title</th><th>Division</th><th>Byline</th><th>Updated</th><th></th></tr></thead>
          <tbody>
            ${data.rows.map(
              (article) => html`<tr>
                <td>
                  <a href="/admin/articles/${article.id}">${article.title}</a>
                  ${article.is_demo ? html`<span class="tag tag--demo">DEMO</span>` : null}
                  ${article.sponsored ? html`<span class="tag tag--paid">Sponsored</span>` : null}
                  ${article.ai_assisted ? html`<span class="tag">AI-assisted</span>` : null}
                </td>
                <td class="mono">${article.division}</td>
                <td>${article.author_name}</td>
                <td class="mono">${formatDate(article.updated_at)}</td>
                <td><a class="btn btn--ghost btn--sm" href="/admin/articles/${article.id}">Edit</a></td>
              </tr>`,
            )}
          </tbody>
        </table></div>`}`;
  return adminShell(c, { title: 'Editorial', section: 'articles', actions }, body);
}

export interface ArticleFormValues {
  title: string;
  slug: string;
  dek: string;
  angle: string;
  division: string;
  format: string;
  author_name: string;
  author_role: string;
  body_md: string;
  hero_note: string;
  seo_title: string;
  seo_description: string;
  tags: string;
  products: string;
  featured: string;
  sponsored: string;
  ai_assisted: string;
  correction_note: string;
  scheduled_for: string;
}

export function emptyArticleForm(authorName: string, authorRole: string): ArticleFormValues {
  return {
    title: '',
    slug: '',
    dek: '',
    angle: '',
    division: 'daily_rot',
    format: 'news',
    author_name: authorName,
    author_role: authorRole,
    body_md: '',
    hero_note: '',
    seo_title: '',
    seo_description: '',
    tags: '',
    products: '',
    featured: '',
    sponsored: '',
    ai_assisted: '',
    correction_note: '',
    scheduled_for: '',
  };
}

export function articleFormPage(
  c: Context<AppEnv>,
  data: {
    values: ArticleFormValues;
    article?: ArticleRow | null;
    products: ProductRow[];
    revisions: { editor: string; created_at: string; note: string | null }[];
    errors?: string[];
    notice?: string;
    canPublish: boolean;
  },
): RawHtml {
  const editing = Boolean(data.article);
  const v = data.values;
  const article = data.article;

  const body = html`
    <form method="post" action="${editing ? `/admin/articles/${article?.id}` : '/admin/articles'}" class="admin-form">
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
      <fieldset class="form-section">
        <legend>Story</legend>
        <div class="field">
          <label for="a-title">Title</label>
          <input class="input" id="a-title" name="title" required maxlength="180" value="${v.title}" />
        </div>
        <div class="field">
          <label for="a-dek">Standfirst</label>
          <textarea class="textarea textarea--short" id="a-dek" name="dek" maxlength="400">${v.dek}</textarea>
        </div>
        <div class="field">
          <label for="a-angle">Editorial angle (required to publish)</label>
          <input class="input" id="a-angle" name="angle" maxlength="300" value="${v.angle}" placeholder="One sentence: why does this story matter?" />
          <p class="field__hint">The editorial quality gate checks this before publication; it is not shown as a byline.</p>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="a-slug">Web address</label>
            <input class="input" id="a-slug" name="slug" maxlength="90" value="${v.slug}" placeholder="auto from title" />
          </div>
          <div class="field">
            <label for="a-division">Division</label>
            <select class="select" id="a-division" name="division">
              ${options(['daily_rot', 'deep_fried', 'fresh_spuds', 'labs'], v.division, {
                daily_rot: 'The Daily Rot',
                deep_fried: 'Deep Fried',
                fresh_spuds: 'Fresh Spuds',
                labs: 'Potato Labs',
              })}
            </select>
          </div>
          <div class="field">
            <label for="a-format">Format</label>
            <select class="select" id="a-format" name="format">
              ${options(['news', 'review', 'investigation', 'guide', 'comparison', 'interview', 'tutorial', 'opinion', 'labs', 'correction'], v.format)}
            </select>
          </div>
          <div class="field">
            <label for="a-author">Byline</label>
            <input class="input" id="a-author" name="author_name" required maxlength="80" value="${v.author_name}" />
            <p class="field__hint">Never invent a person. Use the editorial desk byline if no named author exists.</p>
          </div>
          <div class="field">
            <label for="a-role">Author role</label>
            <input class="input" id="a-role" name="author_role" maxlength="80" value="${v.author_role}" />
          </div>
        </div>
        <div class="field">
          <label for="a-body">Body (Markdown)</label>
          <textarea class="textarea" id="a-body" name="body_md" required>${v.body_md}</textarea>
          <p class="field__hint">Markdown only. HTML is shown as text, never rendered.</p>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>Classification</legend>
        <div class="form-grid">
          <div class="field">
            <label for="a-tags">Tags (comma separated)</label>
            <input class="input" id="a-tags" name="tags" value="${v.tags}" />
          </div>
          <div class="field">
            <label for="a-products">Related product slugs (comma separated)</label>
            <input class="input" id="a-products" name="products" value="${v.products}" placeholder="raspberry-pi-5, ollama" />
            <p class="field__hint">Available: ${data.products.slice(0, 12).map((p) => p.slug).join(', ')}${data.products.length > 12 ? '…' : ''}</p>
          </div>
        </div>
        <label class="check"><input type="checkbox" name="featured" value="1" ${checked(v.featured === '1')} /> <span>Feature on the homepage</span></label>
        <label class="check"><input type="checkbox" name="sponsored" value="1" ${checked(v.sponsored === '1')} /> <span>Sponsored content (clearly labelled on the public page; never affects scores)</span></label>
        <label class="check"><input type="checkbox" name="ai_assisted" value="1" ${checked(v.ai_assisted === '1')} /> <span>AI-assisted draft, reviewed by an editor</span></label>
      </fieldset>

      <fieldset class="form-section">
        <legend>SEO and publishing</legend>
        <div class="form-grid">
          <div class="field">
            <label for="a-seo-title">SEO title</label>
            <input class="input" id="a-seo-title" name="seo_title" maxlength="120" value="${v.seo_title}" />
          </div>
          <div class="field">
            <label for="a-scheduled">Schedule for</label>
            <input class="input" id="a-scheduled" name="scheduled_for" type="datetime-local" value="${v.scheduled_for}" />
          </div>
          <div class="field form-grid__wide">
            <label for="a-seo-desc">SEO description</label>
            <textarea class="textarea textarea--short" id="a-seo-desc" name="seo_description" maxlength="200">${v.seo_description}</textarea>
          </div>
          <div class="field form-grid__wide">
            <label for="a-hero">Image note / credit</label>
            <input class="input" id="a-hero" name="hero_note" maxlength="200" value="${v.hero_note}" />
          </div>
          <div class="field form-grid__wide">
            <label for="a-correction">Correction notice (public)</label>
            <textarea class="textarea textarea--short" id="a-correction" name="correction_note" maxlength="500">${v.correction_note}</textarea>
          </div>
        </div>
      </fieldset>

      <div class="form-actions">
        <button class="btn btn--ghost" type="submit" name="action" value="save">Save draft</button>
        <button class="btn btn--ghost" type="submit" name="action" value="review">Submit for review</button>
        ${data.canPublish
          ? html`<button class="btn" type="submit" name="action" value="publish">Publish now</button>
              <button class="btn btn--ghost" type="submit" name="action" value="schedule">Schedule</button>`
          : html`<span class="muted mono">Publishing requires the editor role.</span>`}
      </div>
    </form>

    ${editing && article
      ? html`<section class="admin-panel admin-panel--spaced">
          <h2 class="admin-panel__title">Status</h2>
          <p>Current state: ${statusTag(article.status === 'published' ? 'rated' : article.status === 'retracted' ? 'discontinued' : article.status)} <span class="mono muted">${article.status}</span></p>
          <p class="muted">
            ${article.published_at ? `Published ${formatDate(article.published_at)}.` : 'Not published yet.'}
            ${article.scheduled_for ? ` Scheduled for ${formatDate(article.scheduled_for)}.` : ''}
          </p>
          <div class="form-actions">
            ${article.status === 'published'
              ? html`<form method="post" action="/admin/articles/${article.id}/retract" class="inline-form">
                  <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                  <input class="input" name="note" placeholder="Retraction reason (public)" required maxlength="300" />
                  <button class="btn btn--danger" type="submit">Retract</button>
                </form>`
              : null}
          </div>
          <h2 class="admin-panel__title admin-panel__title--spaced">Revision history</h2>
          ${data.revisions.length === 0
            ? html`<p class="muted">No revisions recorded yet. A revision is written each time the article is saved.</p>`
            : html`<div class="table-wrap"><table class="data-table">
                <thead><tr><th>When</th><th>Editor</th><th>Note</th></tr></thead>
                <tbody>${data.revisions.map((rev) => html`<tr><td class="mono">${formatDate(rev.created_at)}</td><td>${rev.editor}</td><td>${rev.note ?? ''}</td></tr>`)}</tbody>
              </table></div>`}
        </section>`
      : null}`;

  return adminShell(
    c,
    {
      title: editing ? `Edit: ${article?.title}` : 'New article',
      section: 'articles',
      errors: data.errors,
      notice: data.notice,
    },
    body,
  );
}

// ---------------------------------------------------------------------------
// Sources, claims, settings, audit, jobs, media, users
// ---------------------------------------------------------------------------

export interface AdminSource {
  id: string;
  slug: string;
  name: string;
  url: string | null;
  kind: string;
  reliability: number;
  permission_status: string;
  enabled: number;
  schedule: string | null;
  endpoint: string | null;
  notes: string | null;
  last_checked_at: string | null;
  last_status: string | null;
}

export function sourcesPage(c: Context<AppEnv>, data: { rows: AdminSource[] }): RawHtml {
  const body = html`
    <p class="admin-lede">
      A source may only be fetched when its permission status allows it. “Link only” sources are cited, never scraped.
      Reliability feeds the reviewer channel weighting.
    </p>
    <div class="table-wrap"><table class="data-table admin-table admin-table--forms">
      <thead><tr><th>Source</th><th>Kind</th><th>Reliability</th><th>Permission</th><th>Schedule</th><th>Enabled</th><th></th></tr></thead>
      <tbody>
        ${data.rows.map(
          (source) => html`<tr>
            <td>
              <strong>${source.name}</strong>
              <br /><span class="muted mono">${source.slug}</span>
              ${source.url ? html`<br /><a class="mono" href="${source.url}" rel="noopener noreferrer nofollow" target="_blank">${source.url}</a>` : null}
              ${source.notes ? html`<br /><span class="muted">${source.notes}</span>` : null}
            </td>
            <td class="mono">${source.kind}</td>
            <td colspan="5">
              <form method="post" action="/admin/sources/${source.id}" class="source-form">
                <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                <label class="visually-hidden" for="rel-${source.id}">Reliability</label>
                <input class="input input--narrow" id="rel-${source.id}" name="reliability" type="number" min="0" max="100" value="${source.reliability}" />
                <label class="visually-hidden" for="perm-${source.id}">Permission</label>
                <select class="select" id="perm-${source.id}" name="permission_status">
                  ${options(['permitted', 'api_terms', 'link_only', 'unknown', 'blocked'], source.permission_status, {
                    permitted: 'Permitted',
                    api_terms: 'API under terms',
                    link_only: 'Link only',
                    unknown: 'Unknown — do not fetch',
                    blocked: 'Blocked',
                  })}
                </select>
                <label class="visually-hidden" for="sched-${source.id}">Schedule</label>
                <input class="input input--narrow" id="sched-${source.id}" name="schedule" value="${source.schedule ?? ''}" placeholder="daily" />
                <label class="visually-hidden" for="endpoint-${source.id}">Endpoint</label>
                <input class="input" id="endpoint-${source.id}" name="endpoint" value="${source.endpoint ?? ''}" placeholder="API endpoint (optional)" />
                <label class="check check--inline"><input type="checkbox" name="enabled" value="1" ${source.enabled ? raw('checked') : null} /> <span>Enabled</span></label>
                <button class="btn btn--ghost btn--sm" type="submit">Save</button>
              </form>
              <p class="mono muted source-form__status">Last checked: ${source.last_checked_at ? formatDate(source.last_checked_at) : 'never'} · ${source.last_status ?? 'no status'}</p>
            </td>
          </tr>`,
        )}
      </tbody>
    </table></div>`;
  return adminShell(c, { title: 'Sources', section: 'sources' }, body);
}

export interface AdminClaim {
  id: string;
  product_name: string;
  product_slug: string;
  claim: string;
  claim_source_url: string | null;
  status: string;
  measured: string | null;
  evidence: string | null;
  evidence_source_url: string | null;
  checked_at: string | null;
  is_demo: number;
}

export function claimsPage(c: Context<AppEnv>, data: { rows: AdminClaim[] }): RawHtml {
  const body = html`
    <p class="admin-lede">
      Record what a company claimed, then record the evidence. “Contradicted” means the evidence disagrees with the
      claim; it is not an accusation of fraud. Every verdict keeps its source link.
    </p>
    ${data.rows.length === 0
      ? emptyState('No claims recorded', 'Claims are added per product from the product editor or by the research pipeline.')
      : html`<div class="queue">
          ${data.rows.map(
            (claim) => html`<article class="queue-card">
              <p class="mono muted"><a href="/product/${claim.product_slug}">${claim.product_name}</a> ${claim.is_demo ? html`<span class="tag tag--demo">DEMO</span>` : null}</p>
              <h2 class="queue-card__title">${claim.claim}</h2>
              ${claim.claim_source_url ? html`<p class="mono"><a href="${claim.claim_source_url}" rel="noopener noreferrer nofollow" target="_blank">Claim source</a></p>` : html`<p class="muted mono">No claim source recorded — cannot be assessed.</p>`}
              <form method="post" action="/admin/claims/${claim.id}" class="claim-form">
                <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                <div class="form-grid">
                  <div class="field">
                    <label for="c-status-${claim.id}">Verdict</label>
                    <select class="select" id="c-status-${claim.id}" name="status">
                      ${options(['insufficient_evidence', 'supported', 'partially_supported', 'unsupported', 'contradicted'], claim.status, {
                        insufficient_evidence: 'No evidence yet',
                        supported: 'Supported',
                        partially_supported: 'Partly supported',
                        unsupported: 'Unsupported',
                        contradicted: 'Contradicted',
                      })}
                    </select>
                  </div>
                  <div class="field">
                    <label for="c-measured-${claim.id}">Measured result</label>
                    <input class="input" id="c-measured-${claim.id}" name="measured" maxlength="200" value="${claim.measured ?? ''}" />
                  </div>
                  <div class="field form-grid__wide">
                    <label for="c-evidence-${claim.id}">Evidence summary</label>
                    <textarea class="textarea textarea--short" id="c-evidence-${claim.id}" name="evidence" maxlength="1000">${claim.evidence ?? ''}</textarea>
                  </div>
                  <div class="field form-grid__wide">
                    <label for="c-url-${claim.id}">Evidence source URL</label>
                    <input class="input" id="c-url-${claim.id}" name="evidence_source_url" type="url" value="${claim.evidence_source_url ?? ''}" />
                  </div>
                </div>
                <div class="form-actions">
                  <button class="btn btn--sm" type="submit">Save verdict</button>
                  <span class="mono muted">${claim.checked_at ? `Last checked ${formatDate(claim.checked_at)}` : 'Never checked'}</span>
                </div>
              </form>
            </article>`,
          )}
        </div>`}`;
  return adminShell(c, { title: 'Claim checks', section: 'claims' }, body);
}

export function settingsPage(c: Context<AppEnv>, data: { settings: Record<string, string>; secretConfigured: boolean }): RawHtml {
  const s = data.settings;
  const toggle = (key: string, label: string, note: string) => html`
    <label class="check">
      <input type="checkbox" name="${key}" value="1" ${s[key] === '1' ? raw('checked') : null} />
      <span><strong>${label}</strong><br /><span class="muted">${note}</span></span>
    </label>`;

  const body = html`
    <form method="post" action="/admin/settings" class="admin-form">
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
      <fieldset class="form-section">
        <legend>Brand</legend>
        <div class="form-grid">
          <div class="field">
            <label for="s-name">Site name</label>
            <input class="input" id="s-name" name="site_name" maxlength="80" value="${s['site.name'] ?? 'The Rotten Potato'}" />
          </div>
          <div class="field">
            <label for="s-tagline">Tagline</label>
            <input class="input" id="s-tagline" name="site_tagline" maxlength="120" value="${s['site.tagline'] ?? "Your favorite tech company's least favorite website."}" />
          </div>
          <div class="field">
            <label for="s-domain">Domain</label>
            <input class="input" id="s-domain" name="site_domain" maxlength="120" value="${s['site.domain'] ?? 'therottenpotato.com'}" />
          </div>
          <div class="field">
            <label for="s-contact">Contact email</label>
            <input class="input" id="s-contact" name="site_contact" type="email" maxlength="120" value="${s['site.contact'] ?? ''}" />
          </div>
        </div>
        <p class="field__hint">The brand and domain are pending legal clearance. Nothing here is a trademark claim.</p>
      </fieldset>

      <fieldset class="form-section">
        <legend>Monetisation (infrastructure only)</legend>
        <p class="muted">
          These switches record intent. They do not load an advertising network, create affiliate links or take payments.
          Nothing is activated until the owner supplies credentials and a signed decision is recorded in the audit log.
        </p>
        ${toggle('monetization.affiliate', 'Affiliate links', 'Disclosed affiliate links only, never affecting scores.')}
        ${toggle('monetization.ads', 'Advertising', 'Clearly labelled display advertising, measured separately from editorial.')}
        ${toggle('monetization.sponsorships', 'Sponsored placements', 'Labelled sponsorship inventory. Score pages excluded.')}
        ${toggle('monetization.memberships', 'Memberships', 'Planned premium tools and research reports.')}
        ${toggle('editorial.autopublish_structured', 'Auto-publish low-risk structured updates', 'Only verified price, version and specification changes. Articles always need an editor.')}
      </fieldset>

      <fieldset class="form-section">
        <legend>Configuration</legend>
        <dl class="kv">
          <dt>CSRF secret</dt><dd>${data.secretConfigured ? 'Configured.' : 'Missing: writes fail closed. Set SESSION_SECRET.'}</dd>
          <dt>Demonstration data</dt><dd>${c.get('demoMode') ? 'Enabled in this environment.' : 'Disabled.'}</dd>
        </dl>
      </fieldset>

      <div class="form-actions"><button class="btn" type="submit">Save settings</button></div>
    </form>`;
  return adminShell(c, { title: 'Site settings', section: 'settings' }, body);
}

export function auditPage(
  c: Context<AppEnv>,
  data: { rows: { actor_label: string; action: string; entity: string; entity_id: string | null; detail: string | null; created_at: string }[] },
): RawHtml {
  const body = html`
    <p class="admin-lede">Every administrative change is recorded with the actor. Entries cannot be edited from the dashboard.</p>
    <div class="table-wrap"><table class="data-table admin-table">
      <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead>
      <tbody>
        ${data.rows.map(
          (row) => html`<tr>
            <td class="mono">${formatDate(row.created_at)}</td>
            <td>${row.actor_label}</td>
            <td class="mono">${row.action}</td>
            <td class="mono">${row.entity}${row.entity_id ? ` · ${row.entity_id.slice(0, 8)}` : ''}</td>
            <td>${row.detail ?? ''}</td>
          </tr>`,
        )}
        ${data.rows.length === 0 ? html`<tr><td colspan="5" class="muted">No entries yet.</td></tr>` : null}
      </tbody>
    </table></div>`;
  return adminShell(c, { title: 'Audit log', section: 'audit' }, body);
}

export function jobsPage(
  c: Context<AppEnv>,
  data: {
    jobs: {
      id: string;
      kind: string;
      status: string;
      dry_run: number;
      started_at: string;
      finished_at: string | null;
      items_found: number;
      items_created: number;
      error: string | null;
      triggered_by: string | null;
      source_name?: string | null;
    }[];
    items: { title: string; url: string | null; status: string; product_slug: string | null; note: string | null }[];
    selectedId: string | null;
  },
): RawHtml {
  const body = html`
    <p class="admin-lede">Ingestion jobs record what was fetched, how many items were new, and why anything failed. Run jobs from the local worker, not from this page.</p>
    ${data.jobs.length === 0
      ? emptyState('No jobs yet', 'Run the research worker locally with a dry run first: bun run scripts/worker.ts --dry-run')
      : html`<div class="table-wrap"><table class="data-table admin-table">
          <thead><tr><th>Started</th><th>Kind</th><th>Source</th><th>Status</th><th>Found</th><th>Created</th><th>Dry run</th><th></th></tr></thead>
          <tbody>
            ${data.jobs.map(
              (job) => html`<tr>
                <td class="mono">${formatDate(job.started_at)}</td>
                <td class="mono">${job.kind}</td>
                <td>${job.source_name ?? '—'}</td>
                <td>${statusTag(job.status === 'success' ? 'rated' : job.status === 'failed' ? 'discontinued' : job.status)} <span class="mono muted">${job.status}</span></td>
                <td class="mono">${job.items_found}</td>
                <td class="mono">${job.items_created}</td>
                <td class="mono">${job.dry_run ? 'yes' : 'no'}</td>
                <td><a class="btn btn--ghost btn--sm" href="/admin/jobs?job=${job.id}">Items</a></td>
              </tr>`,
            )}
          </tbody>
        </table></div>`}
    ${data.selectedId
      ? html`<section class="admin-panel admin-panel--spaced">
          <h2 class="admin-panel__title">Items from the selected job</h2>
          ${data.items.length === 0
            ? html`<p class="muted">No items were recorded.</p>`
            : html`<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Title</th><th>Status</th><th>Product</th><th>Note</th></tr></thead>
                <tbody>${data.items.map(
                  (item) => html`<tr>
                    <td>${item.url ? html`<a href="${item.url}" rel="noopener noreferrer nofollow" target="_blank">${item.title}</a>` : item.title}</td>
                    <td class="mono">${item.status}</td>
                    <td class="mono">${item.product_slug ?? '—'}</td>
                    <td>${item.note ?? ''}</td>
                  </tr>`,
                )}</tbody>
              </table></div>`}
        </section>`
      : null}`;
  return adminShell(c, { title: 'Ingestion', section: 'jobs' }, body);
}

export function mediaPage(c: Context<AppEnv>, data: { files: { filename: string; alt: string | null; credit: string | null; kind: string; created_at: string }[]; storageReady: boolean }): RawHtml {
  const body = html`
    <p class="admin-lede">
      Uploads require the R2 binding <code>FILES</code>. ${data.storageReady ? 'Storage is bound.' : 'Storage is not bound in this environment, so this page lists records only.'}
    </p>
    ${data.files.length === 0
      ? emptyState('No media records', 'Static design assets are versioned in public/img. Editorial images are recorded here when storage is configured.')
      : html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>File</th><th>Kind</th><th>Alt text</th><th>Credit</th><th>Added</th></tr></thead>
          <tbody>${data.files.map(
            (file) => html`<tr><td class="mono">${file.filename}</td><td class="mono">${file.kind}</td><td>${file.alt ?? ''}</td><td>${file.credit ?? ''}</td><td class="mono">${formatDate(file.created_at)}</td></tr>`,
          )}</tbody>
        </table></div>`}`;
  return adminShell(c, { title: 'Media library', section: 'media' }, body);
}

export function usersPage(
  c: Context<AppEnv>,
  data: {
    rows: { id: string; email: string; display_name: string; role: string; status: string; created_at: string; review_count: number }[];
  },
): RawHtml {
  const body = html`
    <p class="admin-lede">
      Only the owner can change roles. Accounts are created by readers through registration, or by the owner with
      <code>bun run scripts/create-owner.ts</code>. There is no default password.
    </p>
    <div class="table-wrap"><table class="data-table admin-table">
      <thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Joined</th><th>Reviews</th><th></th></tr></thead>
      <tbody>
        ${data.rows.map(
          (user) => html`<tr>
            <td><strong>${user.display_name}</strong><br /><span class="muted mono">${user.email}</span></td>
            <td>
              <form method="post" action="/admin/users/${user.id}" class="inline-form">
                <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                <label class="visually-hidden" for="role-${user.id}">Role</label>
                <select class="select select--narrow" id="role-${user.id}" name="role">
                  ${options(['member', 'moderator', 'editor', 'owner'], user.role)}
                </select>
                <label class="visually-hidden" for="status-${user.id}">Status</label>
                <select class="select select--narrow" id="status-${user.id}" name="status">
                  ${options(['active', 'suspended'], user.status)}
                </select>
                <button class="btn btn--ghost btn--sm" type="submit">Save</button>
              </form>
            </td>
            <td>${statusTag(user.status === 'active' ? 'rated' : 'discontinued')} <span class="mono muted">${user.status}</span></td>
            <td class="mono">${formatDate(user.created_at)}</td>
            <td class="mono">${user.review_count}</td>
            <td></td>
          </tr>`,
        )}
      </tbody>
    </table></div>`;
  return adminShell(c, { title: 'Users', section: 'users' }, body);
}


