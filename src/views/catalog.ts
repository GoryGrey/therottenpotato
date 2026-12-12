import { html, raw, type RawHtml } from '../lib/html';
import { formatNumber, formatPrice, pluralize } from '../lib/format';
import type { ArticleRow, CategoryRow, CompanyRow, ProductRow } from '../lib/repo';
import type { CategoryProfile } from '../lib/spudscore';
import { scoreBadge, statusTag } from './components';

/** Catalog browsing: filters, dense result ledgers, category and company records. */

export const PRODUCTS_PER_PAGE = 20;
export const CATEGORY_PER_PAGE = 15;

export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'score', label: 'SpudScore, high to low' },
  { value: 'newest', label: 'Newest release' },
  { value: 'recent', label: 'Recently updated' },
  { value: 'name', label: 'Name, A to Z' },
  { value: 'price_low', label: 'Cheapest first' },
  { value: 'price_high', label: 'Most expensive first' },
] as const;

export const PRICING_OPTIONS = [
  { value: '', label: 'Any pricing model' },
  { value: 'free', label: 'Free' },
  { value: 'freemium', label: 'Freemium' },
  { value: 'subscription', label: 'Subscription' },
  { value: 'one_time', label: 'One-time purchase' },
  { value: 'usage_based', label: 'Usage based' },
  { value: 'mixed', label: 'Mixed' },
] as const;

export const RATING_OPTIONS = [
  { value: '', label: 'Any evidence status' },
  { value: 'rated', label: 'Rated: evidence threshold met' },
  { value: 'provisional', label: 'Provisional: thin evidence' },
  { value: 'unrated', label: 'Unrated' },
] as const;

const SORT_VALUES = new Set(SORT_OPTIONS.map((o) => o.value as string));
const PRICING_VALUES = new Set(PRICING_OPTIONS.map((o) => o.value as string));
const RATING_VALUES = new Set(RATING_OPTIONS.map((o) => o.value as string));

export interface ParsedListingQuery {
  q: string;
  category: string;
  company: string;
  pricing: string;
  rating: string;
  platform: string;
  sort: string;
  page: number;
  hasFilters: boolean;
}

function safeSlug(value: string | undefined): string {
  const trimmed = (value ?? '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(trimmed) ? trimmed : '';
}

/**
 * Normalises listing query parameters. Unknown values fall back to safe
 * defaults rather than being passed through to a query.
 */
export function parseListingQuery(input: Record<string, string | undefined>): ParsedListingQuery {
  const q = (input.q ?? '').trim().slice(0, 80);
  const sort = SORT_VALUES.has((input.sort ?? '').trim()) ? (input.sort ?? '').trim() : 'relevance';
  const pricing = PRICING_VALUES.has((input.pricing ?? '').trim()) ? (input.pricing ?? '').trim() : '';
  const rating = RATING_VALUES.has((input.rating ?? '').trim()) ? (input.rating ?? '').trim() : '';
  const platformRaw = (input.platform ?? '').trim().toLowerCase();
  const platform = /^[a-z0-9][a-z0-9 ._+-]{0,28}$/.test(platformRaw) ? platformRaw : '';
  const pageRaw = Number.parseInt(input.page ?? '1', 10);
  const page = Number.isFinite(pageRaw) ? Math.min(500, Math.max(1, pageRaw)) : 1;
  const category = safeSlug(input.category);
  const company = safeSlug(input.company);
  const hasFilters =
    q !== '' || category !== '' || company !== '' || pricing !== '' || rating !== '' || platform !== '' || sort !== 'relevance' || page > 1;
  return { q, category, company, pricing, rating, platform, sort, page, hasFilters };
}

export function buildUrl(path: string, params: Record<string, string | number | undefined | null>): string {
  const pairs: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || String(value) === '') continue;
    pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return pairs.length > 0 ? `${path}?${pairs.join('&')}` : path;
}

/** Product count for a category, including its direct children. */
export function sumCategoryCounts(
  slug: string,
  children: CategoryRow[],
  counts: Record<string, number>,
): number {
  const own = counts[slug] ?? 0;
  const childTotal = children
    .filter((child) => child.parent_slug === slug)
    .reduce((total, child) => total + (counts[child.slug] ?? 0), 0);
  return own + childTotal;
}

export function groupCategories(categories: CategoryRow[]): { category: CategoryRow; children: CategoryRow[] }[] {
  const tops = categories.filter((cat) => !cat.parent_slug);
  return tops.map((category) => ({
    category,
    children: categories.filter((cat) => cat.parent_slug === category.slug),
  }));
}

export function breadcrumb(items: { label: string; href?: string }[]): RawHtml {
  return html`<nav class="crumbs" aria-label="Breadcrumb">
    <ol class="crumbs__list">
      ${items.map((item, index) =>
        html`<li class="crumbs__item">${
          item.href && index < items.length - 1
            ? html`<a href="${item.href}">${item.label}</a>`
            : html`<span aria-current="page">${item.label}</span>`
        }</li>`,
      )}
    </ol>
  </nav>`;
}

export function breadcrumbJsonLd(items: { label: string; href: string }[], origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: `${origin}${item.href}`,
    })),
  };
}

export function itemListJsonLd(
  name: string,
  rows: ProductRow[],
  origin: string,
  startPosition: number,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: rows.length,
    itemListElement: rows.map((product, index) => ({
      '@type': 'ListItem',
      position: startPosition + index,
      name: product.name,
      url: `${origin}/product/${product.slug}`,
    })),
  };
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export interface FilterPanelOptions {
  formId: string;
  action: string;
  values: {
    q?: string;
    category?: string;
    company?: string;
    pricing?: string;
    rating?: string;
    platform?: string;
  };
  categories: CategoryRow[];
  companies: { slug: string; name: string; product_count: number }[];
  show: { q?: boolean; category?: boolean; company?: boolean; pricing?: boolean; rating?: boolean; platform?: boolean };
  hidden?: Record<string, string>;
  title?: string;
}

function selectOption(value: string, label: string, current: string): RawHtml {
  return html`<option value="${value}" ${value === current ? raw('selected') : null}>${label}</option>`;
}

export function filterPanel(opts: FilterPanelOptions): RawHtml {
  const values = opts.values;
  const topLevel = opts.categories.filter((cat) => !cat.parent_slug);
  const childrenOf = (slug: string) => opts.categories.filter((cat) => cat.parent_slug === slug);

  return html`<form class="filters" id="${opts.formId}" action="${opts.action}" method="get">
    <p class="filters__title">${opts.title ?? 'Filter the database'}</p>
    ${Object.entries(opts.hidden ?? {}).map(
      ([key, value]) => html`<input type="hidden" name="${key}" value="${value}" />`,
    )}

    ${opts.show.q
      ? html`<div class="filters__group">
          <label class="filters__label" for="${opts.formId}-q">Search</label>
          <input class="input" id="${opts.formId}-q" type="search" name="q" value="${values.q ?? ''}" placeholder="Product, maker or family" />
        </div>`
      : null}

    ${opts.show.category
      ? html`<div class="filters__group">
          <label class="filters__label" for="${opts.formId}-category">Category</label>
          <select class="select" id="${opts.formId}-category" name="category">
            ${selectOption('', 'All categories', values.category ?? '')}
            ${topLevel.map((cat) => {
              const children = childrenOf(cat.slug);
              if (children.length === 0) return selectOption(cat.slug, cat.name, values.category ?? '');
              return html`<optgroup label="${cat.name}">
                ${selectOption(cat.slug, `All ${cat.name.toLowerCase()}`, values.category ?? '')}
                ${children.map((child) => selectOption(child.slug, child.name, values.category ?? ''))}
              </optgroup>`;
            })}
          </select>
        </div>`
      : null}

    ${opts.show.company
      ? html`<div class="filters__group">
          <label class="filters__label" for="${opts.formId}-company">Maker</label>
          <select class="select" id="${opts.formId}-company" name="company">
            ${selectOption('', 'Any maker', values.company ?? '')}
            ${opts.companies
              .filter((company) => company.product_count > 0)
              .map((company) => selectOption(company.slug, company.name, values.company ?? ''))}
          </select>
        </div>`
      : null}

    ${opts.show.pricing
      ? html`<div class="filters__group">
          <label class="filters__label" for="${opts.formId}-pricing">Pricing</label>
          <select class="select" id="${opts.formId}-pricing" name="pricing">
            ${PRICING_OPTIONS.map((option) => selectOption(option.value, option.label, values.pricing ?? ''))}
          </select>
        </div>`
      : null}

    ${opts.show.rating
      ? html`<div class="filters__group">
          <label class="filters__label" for="${opts.formId}-rating">Evidence status</label>
          <select class="select" id="${opts.formId}-rating" name="rating">
            ${RATING_OPTIONS.map((option) => selectOption(option.value, option.label, values.rating ?? ''))}
          </select>
        </div>`
      : null}

    ${opts.show.platform
      ? html`<div class="filters__group">
          <label class="filters__label" for="${opts.formId}-platform">Platform</label>
          <input class="input" id="${opts.formId}-platform" type="text" name="platform" list="${opts.formId}-platform-options" value="${values.platform ?? ''}" placeholder="linux, windows, web…" />
          <datalist id="${opts.formId}-platform-options">
            <option value="linux"></option>
            <option value="windows"></option>
            <option value="macos"></option>
            <option value="web"></option>
            <option value="self-hosted"></option>
          </datalist>
        </div>`
      : null}

    <div class="filters__actions">
      <button class="btn btn--sm" type="submit">Apply filters</button>
      <a class="filters__reset" href="${opts.action}">Reset</a>
    </div>
  </form>`;
}

export function activeFilterChips(chips: { label: string; href: string }[], clearHref: string): RawHtml {
  if (chips.length === 0) return html``;
  return html`<div class="chips" aria-label="Active filters">
    <span class="chips__label">Filtered by</span>
    ${chips.map(
      (chip) => html`<a class="chip" href="${chip.href}" title="Remove this filter">${chip.label}<span class="chip__x" aria-hidden="true">×</span></a>`,
    )}
    <a class="chips__clear" href="${clearHref}">Clear all</a>
  </div>`;
}

export interface ToolbarOptions {
  total: number;
  page: number;
  perPage: number;
  shown: number;
  sort: string;
  sortId: string;
  action: string;
  /** Other active filters, carried into the sort form so sorting does not reset them. */
  hidden?: Record<string, string>;
}

export function catalogToolbar(opts: ToolbarOptions): RawHtml {
  const start = opts.shown === 0 ? 0 : (opts.page - 1) * opts.perPage + 1;
  const end = opts.shown === 0 ? 0 : start + opts.shown - 1;
  const range =
    opts.shown === 0 ? 'No matching records' : `Showing ${formatNumber(start)}–${formatNumber(end)} of ${formatNumber(opts.total)}`;
  return html`<div class="catalog-toolbar">
    <p class="catalog-toolbar__count" role="status">
      <strong>${formatNumber(opts.total)}</strong> ${opts.total === 1 ? 'product' : 'products'}
      <span class="catalog-toolbar__range">${range}</span>
    </p>
    <form class="catalog-toolbar__sort" action="${opts.action}" method="get">
      ${Object.entries(opts.hidden ?? {}).map(
        ([key, value]) => html`<input type="hidden" name="${key}" value="${value}" />`,
      )}
      <label class="catalog-toolbar__label" for="${opts.sortId}">Sort</label>
      <select class="select select--sm" id="${opts.sortId}" name="sort">
        ${SORT_OPTIONS.map((option) => selectOption(option.value, option.label, opts.sort))}
      </select>
      <button class="btn btn--ghost btn--sm" type="submit">Apply</button>
    </form>
  </div>`;
}

// ---------------------------------------------------------------------------
// Product ledger
// ---------------------------------------------------------------------------

function demoTag(isDemo: number | undefined, demo: boolean): RawHtml | null {
  if (!demo || isDemo !== 1) return null;
  return html`<span class="tag tag--demo" title="Demonstration fixture, excluded from production">Demo</span>`;
}

export function productLedger(
  rows: ProductRow[],
  opts: { demo: boolean; showCategory?: boolean; showPrice?: boolean },
): RawHtml {
  const showCategory = opts.showCategory !== false;
  const showPrice = opts.showPrice !== false;
  return html`<div class="ledger-table" role="list">
    <div class="prow prow--head" aria-hidden="true">
      <span>Score</span>
      <span>Product</span>
      <span class="prow__cat" ${showCategory ? null : raw('hidden')}>Category</span>
      <span class="prow__price" ${showPrice ? null : raw('hidden')}>Price</span>
      <span></span>
    </div>
    ${rows.map((product) => {
      const price =
        product.price_cents === null
          ? product.pricing_model === 'free'
            ? 'Free'
            : '—'
          : formatPrice(product.price_cents, product.price_currency, product.price_period);
      const priceTitle = product.price_cents === null ? 'Price not verified' : product.price_kind === 'msrp_launch' ? 'Launch MSRP, not current retail' : 'Recorded price';
      const meta = [
        product.company_name ?? 'Maker unknown',
        product.family ?? product.category_name ?? product.category_slug,
      ]
        .filter((part) => Boolean(part) && part !== 'Maker unknown')
        .join(' · ');
      return html`<a class="prow" href="/product/${product.slug}" role="listitem">
        <span class="prow__score">${scoreBadge(product.spudscore, product.score_status, { size: 'sm' })}</span>
        <span class="prow__main">
          <span class="prow__name">
            ${product.name}
            ${demoTag(product.is_demo, opts.demo)}
            ${product.status !== 'released' ? statusTag(product.status) : null}
          </span>
          <span class="prow__meta">${meta || 'Record details incomplete'}</span>
        </span>
        <span class="prow__cat" ${showCategory ? null : raw('hidden')}>${showCategory ? (product.category_name ?? product.category_slug) : ''}</span>
        <span class="prow__price" ${showPrice ? null : raw('hidden')} title="${priceTitle}">${price}</span>
        <span class="prow__go" aria-hidden="true">→</span>
      </a>`;
    })}
  </div>`;
}

export function ledgerFootNote(): RawHtml {
  return html`<p class="catalog-note">
    “Unrated” means the evidence threshold is not met: at least three independent reviews, from three distinct
    sources, with adequate reliability. Provisional scores are shown but labelled.
    <a href="/methodology">Read the SpudScore methodology</a>.
  </p>`;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export function categoryEntry(
  category: CategoryRow,
  children: CategoryRow[],
  counts: Record<string, number>,
): RawHtml {
  const count = sumCategoryCounts(category.slug, children, counts);
  return html`<section class="cat-entry">
    <div class="cat-entry__head">
      <h2 class="cat-entry__title"><a href="/category/${category.slug}">${category.name}</a></h2>
      <span class="cat-entry__count">${pluralize(count, 'product')}</span>
    </div>
    ${category.description ? html`<p class="cat-entry__desc">${category.description}</p>` : null}
    ${children.length > 0
      ? html`<ul class="cat-entry__children">
          ${children.map(
            (child) => html`<li>
              <a href="/category/${child.slug}">${child.name}</a>
              <span class="cat-entry__childcount">${formatNumber(counts[child.slug] ?? 0)}</span>
            </li>`,
          )}
        </ul>`
      : null}
  </section>`;
}

export function scoringDimensionsBlock(profile: CategoryProfile): RawHtml {
  const totalWeight = profile.dimensions.reduce((sum, dim) => sum + dim.weight, 0);
  return html`<div class="dims">
    <div class="dims__table">
      <h2 class="dims__title">How products in this category are scored</h2>
      <p class="dims__lede">
        Each category uses its own dimensions and weights. A graphics card is not judged with the same rubric as an AI
        coding agent.
      </p>
      <div class="table-wrap">
        <table class="data-table">
          <caption class="visually-hidden">Scoring dimensions and weights for ${profile.label}</caption>
          <thead>
            <tr><th scope="col">Dimension</th><th scope="col">Weight</th><th scope="col">What it measures</th></tr>
          </thead>
          <tbody>
            ${profile.dimensions.map(
              (dim) => html`<tr>
                <th scope="row">${dim.label}</th>
                <td class="mono">${Math.round((dim.weight / totalWeight) * 100)}%</td>
                <td>${dim.hint ?? '—'}</td>
              </tr>`,
            )}
          </tbody>
        </table>
      </div>
    </div>
    <div class="dims__channels">
      <h3 class="dims__subtitle">Evidence channels</h3>
      <ul class="channel-list">
        <li><span class="channel-list__name">Independent reviewers</span><span class="channel-list__weight">${Math.round(profile.channels.reviewer * 100)}%</span></li>
        <li><span class="channel-list__name">Community ratings</span><span class="channel-list__weight">${Math.round(profile.channels.community * 100)}%</span></li>
        <li><span class="channel-list__name">Potato Labs testing</span><span class="channel-list__weight">${Math.round(profile.channels.labs * 100)}%</span></li>
      </ul>
      <p class="dims__note">
        Channel weights are renormalised over the channels that actually carry evidence. They are never merged
        silently: every product page shows each channel separately.
      </p>
      <p class="dims__note">Category prior for community ratings: ${profile.prior}/100.</p>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Companies
// ---------------------------------------------------------------------------

export function companyHeader(company: CompanyRow, productCount: number): RawHtml {
  const website = company.website && /^https?:\/\//i.test(company.website) ? company.website : null;
  return html`<header class="company-head">
    <div class="company-head__main">
      <p class="eyebrow">Company record</p>
      <h1 class="company-head__title">${company.name}</h1>
      ${company.description ? html`<p class="company-head__desc">${company.description}</p>` : null}
      <dl class="company-meta">
        ${website
          ? html`<div><dt>Website</dt><dd><a href="${website}" rel="noopener noreferrer nofollow">${website.replace(/^https?:\/\//i, '')}</a></dd></div>`
          : null}
        ${company.hq ? html`<div><dt>Headquarters</dt><dd>${company.hq}</dd></div>` : null}
        ${company.founded_year ? html`<div><dt>Founded</dt><dd>${company.founded_year}</dd></div>` : null}
        <div><dt>Products tracked</dt><dd>${formatNumber(productCount)}</dd></div>
      </dl>
    </div>
    <div class="company-head__aside">
      <div class="callout callout--stark">
        <p class="callout__title">The Rot Index</p>
        <p class="callout__body">
          Documented privacy, policy and consumer-practice records for companies are kept separately, with sources
          and any company response.
        </p>
        <a class="callout__link" href="/rot-index">Open the Rot Index →</a>
      </div>
    </div>
  </header>`;
}

export function companyList(
  groups: { letter: string; companies: (CompanyRow & { product_count: number })[] }[],
): RawHtml {
  return html`<div class="company-index">
    ${groups.map(
      (group) => html`<section class="company-group">
        <h2 class="company-group__letter">${group.letter}</h2>
        <ul class="company-group__list">
          ${group.companies.map(
            (company) => html`<li>
              <a href="/company/${company.slug}">${company.name}</a>
              <span class="company-group__count">${pluralize(company.product_count, 'product')}</span>
            </li>`,
          )}
        </ul>
      </section>`,
    )}
  </div>`;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export function searchResultsBlock(
  data: { products: ProductRow[]; articles: ArticleRow[]; companies: CompanyRow[] },
  demo: boolean,
  q: string,
): RawHtml {
  const total = data.products.length + data.articles.length + data.companies.length;
  if (total === 0) {
    return html`<div class="empty">
      <p class="empty__title">Nothing matches “${q}”</p>
      <p class="empty__body">
        The database is deliberately small and evidence-first, so a miss is common. Try a shorter term, a maker name,
        or browse the categories.
      </p>
      <p class="empty__actions">
        <a class="btn btn--ghost" href="/products">Browse all products</a>
        <a class="btn btn--ghost" href="/categories">Browse categories</a>
      </p>
    </div>`;
  }

  return html`<div class="search-groups">
    <section class="search-group">
      <h2 class="search-group__title">Products <span class="search-group__count">${data.products.length}</span></h2>
      ${data.products.length === 0
        ? html`<p class="muted">No product records match.</p>`
        : productLedger(data.products, { demo })}
    </section>

    <section class="search-group">
      <h2 class="search-group__title">Articles <span class="search-group__count">${data.articles.length}</span></h2>
      ${data.articles.length === 0
        ? html`<p class="muted">No published articles match.</p>`
        : html`<ul class="search-articles">
            ${data.articles.map(
              (article) => html`<li>
                <a href="/article/${article.slug}">${article.title}</a>
                ${article.dek ? html`<span class="search-articles__dek">${article.dek}</span>` : null}
              </li>`,
            )}
          </ul>`}
    </section>

    <section class="search-group">
      <h2 class="search-group__title">Companies <span class="search-group__count">${data.companies.length}</span></h2>
      ${data.companies.length === 0
        ? html`<p class="muted">No company records match.</p>`
        : html`<ul class="search-companies">
            ${data.companies.map(
              (company) => html`<li><a href="/company/${company.slug}">${company.name}</a></li>`,
            )}
          </ul>`}
    </section>
  </div>`;
}

export function categorySuggestions(categories: CategoryRow[]): RawHtml {
  const tops = categories.filter((cat) => !cat.parent_slug);
  if (tops.length === 0) return html``;
  return html`<div class="suggest">
    <p class="suggest__title">Browse by category</p>
    <ul class="quicklinks">
      ${tops.map((cat) => html`<li><a href="/category/${cat.slug}">${cat.name}</a></li>`)}
    </ul>
  </div>`;
}

export function emptyProductState(hasFilters: boolean, clearHref: string): RawHtml {
  if (hasFilters) {
    return html`<div class="empty">
      <p class="empty__title">No records match these filters</p>
      <p class="empty__body">
        Filters are applied exactly as written. Clearing them shows the full database, including products with no
        evidence yet.
      </p>
      <a class="btn btn--ghost" href="${clearHref}">Clear filters</a>
    </div>`;
  }
  return html`<div class="empty">
    <p class="empty__title">No products tracked yet</p>
    <p class="empty__body">
      The catalogue starts empty by design: records are added when there is a source to verify them against.
    </p>
    <a class="btn btn--ghost" href="/categories">Browse categories</a>
  </div>`;
}
