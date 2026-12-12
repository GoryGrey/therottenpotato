import { html, raw, type RawHtml } from '../lib/html';
import { formatDate, formatPrice } from '../lib/format';
import { parseJson } from '../lib/db';
import type { CategoryRow, ProductBundle, ProductRow } from '../lib/repo';
import { claimTag, scoreBadge, sectionHeader } from './components';

export type Compatibility = 'same' | 'related' | 'mixed';

export interface CompareColumn {
  product: ProductRow;
  bundle: ProductBundle;
}

export interface CompareViewData {
  columns: CompareColumn[];
  compatibility: Compatibility;
  categories: CategoryRow[];
  allProducts: ProductRow[];
}

const noData = (): RawHtml => html`<span class="nodata">No data</span>`;
const none = (label = 'None recorded'): RawHtml => html`<span class="is-missing">${label}</span>`;

function cell(value: RawHtml | string | null | undefined): RawHtml {
  if (value === null || value === undefined || value === '') return noData();
  return html`<td>${value}</td>`;
}

function labelCell(label: string, note?: string): RawHtml {
  return html`<th scope="row" class="compare-table__label">${label}${note ? html`<span class="compare-table__label-note">${note}</span>` : null}</th>`;
}

function row(label: string, cells: (RawHtml | string | null)[], note?: string): RawHtml {
  return html`<tr>${labelCell(label, note)}${cells.map(cell)}</tr>`;
}

function listRow(label: string, values: string[], note?: string): RawHtml {
  return html`<tr>
    ${labelCell(label, note)}
    ${values.map((value) => html`<td>${value ? html`<ul class="compare-list">${value.split('\n').filter(Boolean).map((item) => html`<li>${item}</li>`)}</ul>` : none()}</td>`)}
  </tr>`;
}

function benchmarkUnion(columns: CompareColumn[]): { key: string; label: string; unit: string | null; metric: string | null }[] {
  const seen = new Map<string, { key: string; label: string; unit: string | null; metric: string | null }>();
  for (const column of columns) {
    for (const benchmark of column.bundle.benchmarks) {
      if (benchmark.test_key.startsWith('dim:')) continue;
      if (!seen.has(benchmark.test_key)) {
        seen.set(benchmark.test_key, {
          key: benchmark.test_key,
          label: benchmark.test_label,
          unit: benchmark.unit,
          metric: benchmark.metric,
        });
      }
    }
  }
  return [...seen.values()];
}

function benchmarkCell(column: CompareColumn, key: string): RawHtml {
  const match = column.bundle.benchmarks.find((benchmark) => benchmark.test_key === key);
  if (!match) return noData();
  return html`<span class="compare-number">${match.value}</span> ${match.unit ?? ''}
    <span class="tag tag--s-${match.verification}">${match.verification === 'third_party_reported' ? 'third party' : match.verification.replace(/_/g, ' ')}</span>`;
}

function specRows(columns: CompareColumn[]): { label: string; group: string; values: (string | null)[] }[] {
  const order: { key: string; label: string; group: string }[] = [];
  const seen = new Set<string>();
  for (const column of columns) {
    for (const spec of column.bundle.specs) {
      const key = spec.label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      order.push({ key, label: spec.label, group: spec.group_name });
    }
  }
  return order.map((entry) => ({
    label: entry.label,
    group: entry.group,
    values: columns.map((column) => {
      const match = column.bundle.specs.find((spec) => spec.label.toLowerCase() === entry.key);
      if (!match) return null;
      return `${match.value}${match.unit ? ` ${match.unit}` : ''}`;
    }),
  }));
}

function claimsCell(column: CompareColumn): RawHtml {
  const claims = column.bundle.claims;
  if (claims.length === 0) return noData();
  const counts = new Map<string, number>();
  for (const claim of claims) counts.set(claim.status, (counts.get(claim.status) ?? 0) + 1);
  return html`<div class="compare-claims">
    <span class="compare-claims__total">${claims.length} checked</span>
    <span class="compare-claims__tags">
      ${[...counts.entries()].map(([status, count]) => html`<span class="compare-claims__item">${count} ${claimTag(status)}</span>`)}
    </span>
  </div>`;
}

function reviewerCell(column: CompareColumn): RawHtml {
  const reviews = column.bundle.reviews.filter((review) => review.status === 'accepted');
  if (reviews.length === 0) return noData();
  const sources = new Set(reviews.map((review) => review.publisher));
  const latest = reviews.reduce<string | null>((acc, review) => {
    if (!review.published_at) return acc;
    if (!acc) return review.published_at;
    return review.published_at > acc ? review.published_at : acc;
  }, null);
  return html`${reviews.length} review${reviews.length === 1 ? '' : 's'} from ${sources.size} source${sources.size === 1 ? '' : 's'}
    <span class="compare-sub">Latest ${latest ? formatDate(latest) : 'date unknown'}</span>`;
}

function picker(data: CompareViewData, selected: string[]): RawHtml {
  const byCategory = new Map<string, ProductRow[]>();
  for (const product of data.allProducts) {
    const list = byCategory.get(product.category_slug) ?? [];
    list.push(product);
    byCategory.set(product.category_slug, list);
  }
  const categoryName = new Map(data.categories.map((category) => [category.slug, category.name]));
  return html`<details class="compare-picker" ${selected.length === 0 ? raw('open') : null}>
    <summary class="compare-picker__summary">Choose products to compare</summary>
    <form class="compare-picker__form" action="/compare" method="get">
      <div class="compare-picker__groups">
        ${[...byCategory.entries()].map(
          ([slug, products]) => html`<fieldset class="compare-picker__group">
            <legend>${categoryName.get(slug) ?? slug}</legend>
            ${products.map(
              (product) => html`<label class="check">
                <input type="checkbox" name="products" value="${product.slug}" ${selected.includes(product.slug) ? raw('checked') : null} />
                <span>${product.name}</span>
              </label>`,
            )}
          </fieldset>`,
        )}
      </div>
      <div class="compare-picker__actions">
        <button class="btn" type="submit">Compare selected</button>
        <p class="field__hint">Choose at least two products, up to four.</p>
      </div>
    </form>
  </details>`;
}

export function compareBody(data: CompareViewData, selected: string[]): RawHtml {
  const { columns, compatibility } = data;

  if (columns.length === 0) {
    return html`<div class="container page">
      <p class="eyebrow">Comparison engine</p>
      <h1 class="page__title">Compare products on the record</h1>
      <p class="page__lede">
        Pick two to four products in a compatible category. Price, specifications, scores and verified test results are
        shown side by side, with missing data marked as missing rather than as a failure.
      </p>
      ${picker(data, selected)}
      <p class="evidence-note">Comparisons are built from stored records. A product with no evidence shows as unrated.</p>
    </div>`;
  }

  const names = columns.map((column) => column.product.name).join(' vs ');
  const notice =
    compatibility === 'mixed'
      ? {
          title: 'These products are not directly comparable',
          body: 'They sit in different categories with different scoring profiles and test methods. Only basic facts are shown. Choose products within one category to compare performance.',
        }
      : compatibility === 'related'
        ? {
            title: 'Related but not identical categories',
            body: 'These products sit in related categories. Price and specifications are comparable; benchmark results are not normalised across categories, so treat any performance difference as directional.',
          }
        : null;

  const specItems = specRows(columns);
  const specsByGroup = new Map<string, { label: string; values: (string | null)[] }[]>();
  for (const item of specItems) {
    const list = specsByGroup.get(item.group) ?? [];
    list.push({ label: item.label, values: item.values });
    specsByGroup.set(item.group, list);
  }
  const benchmarks = benchmarkUnion(columns);

  return html`<div class="container page compare-page">
    <nav class="crumbs" aria-label="Breadcrumb">
      <ol><li><a href="/">Home</a></li><li><a href="/products">Products</a></li><li aria-current="page">Compare</li></ol>
    </nav>
    <header class="compare-head">
      <p class="eyebrow">Comparison</p>
      <h1 class="page__title">${names}</h1>
      <p class="compare-head__meta">
        ${columns.length} product${columns.length === 1 ? '' : 's'} · ${compatibility === 'same' ? 'same category' : compatibility === 'related' ? 'related categories' : 'different categories'}
      </p>
      <p class="compare-head__share">
        <a href="/compare?products=${columns.map((column) => column.product.slug).join(',')}">Shareable link</a>
        · <a href="/methodology">How scores are calculated</a>
      </p>
    </header>

    ${notice
      ? html`<div class="compare-notice">
          <p class="compare-notice__title">${notice.title}</p>
          <p class="compare-notice__body">${notice.body}</p>
        </div>`
      : null}

    <div class="table-wrap">
      <table class="compare-table">
        <thead>
          <tr>
            <td class="compare-table__corner" aria-hidden="true"></td>
            ${columns.map(
              (column) => html`<th scope="col" class="compare-table__product">
                <a class="compare-table__name" href="/product/${column.product.slug}">${column.product.name}</a>
                <span class="compare-table__maker">${column.product.company_name ?? 'Unknown maker'}</span>
                <span class="compare-table__remove"><a href="/compare?products=${columns
                  .filter((c) => c.product.slug !== column.product.slug)
                  .map((c) => c.product.slug)
                  .join(',')}" aria-label="Remove ${column.product.name}">Remove</a></span>
              </th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${row('Price', columns.map((column) =>
            column.product.price_cents === null
              ? null
              : html`${formatPrice(column.product.price_cents, column.product.price_currency, column.product.price_period)}
                  <span class="compare-sub">${column.product.price_kind === 'msrp_launch' ? 'launch MSRP' : column.product.price_kind ?? ''}</span>`,
          ))}
          ${row('Status', columns.map((column) => column.product.status))}
          ${row('SpudScore', columns.map((column) => scoreBadge(column.product.spudscore, column.product.score_status, { size: 'md', confidence: column.product.score_confidence })))}
          ${row('Score basis', columns.map((column) => {
            const snapshot = column.bundle.snapshot;
            if (!snapshot) return null;
            return html`${snapshot.sample_size} review${snapshot.sample_size === 1 ? '' : 's'} ·
              <span class="tag tag--confidence tag--${snapshot.confidence}">${snapshot.confidence} confidence</span>`;
          }))}
          ${row(
            'Evidence volume',
            columns.map((column) => {
              const reviews = column.bundle.reviews.filter((review) => review.status === 'accepted').length;
              const claims = column.bundle.claims.length;
              const benchmarksCount = column.bundle.benchmarks.length;
              if (reviews + claims + benchmarksCount === 0) return null;
              return html`${reviews} reviews · ${claims} claims · ${benchmarksCount} test results`;
            }),
            'What the record actually contains',
          )}
        </tbody>

        ${compatibility !== 'mixed'
          ? html`
            <tbody class="compare-group">
              <tr><th scope="row" colspan="${columns.length + 1}" class="compare-group__title">Independent reviews</th></tr>
              ${row('Reviews counted', columns.map(reviewerCell))}
              ${row('Community ratings', columns.map((column) => {
                const community = column.bundle.community;
                if (community.length === 0) return null;
                const average = community.reduce((sum, review) => sum + review.rating, 0) / community.length;
                return html`${average.toFixed(1)}/10 from ${community.length} review${community.length === 1 ? '' : 's'}`;
              }))}
            </tbody>

            <tbody class="compare-group">
              <tr><th scope="row" colspan="${columns.length + 1}" class="compare-group__title">Verified results</th></tr>
              ${benchmarks.length === 0
                ? html`<tr>${labelCell('Benchmarks')}<td colspan="${columns.length}" class="is-missing">No benchmark results recorded for any of these products.</td></tr>`
                : benchmarks.map(
                    (benchmark) => html`<tr>
                      ${labelCell(benchmark.label, benchmark.metric ?? undefined)}
                      ${columns.map((column) => html`<td>${benchmarkCell(column, benchmark.key)}</td>`)}
                    </tr>`,
                  )}
            </tbody>

            <tbody class="compare-group">
              <tr><th scope="row" colspan="${columns.length + 1}" class="compare-group__title">Marketing claims</th></tr>
              ${row('Claims checked', columns.map(claimsCell))}
              ${row('Privacy and data claims', columns.map((column) => {
                const matches = column.bundle.claims.filter((claim) => /privacy|data|training|usage|retention/i.test(claim.claim));
                if (matches.length === 0) return null;
                return html`<ul class="compare-list">${matches.map((claim) => html`<li>${claim.claim} ${claimTag(claim.status)}</li>`)}</ul>`;
              }))}
            </tbody>

            <tbody class="compare-group">
              <tr><th scope="row" colspan="${columns.length + 1}" class="compare-group__title">Specifications</th></tr>
              ${specsByGroup.size === 0
                ? html`<tr>${labelCell('Specifications')}<td colspan="${columns.length}" class="is-missing">No structured specifications recorded.</td></tr>`
                : [...specsByGroup.entries()].map(
                    ([group, items]) => html`
                      <tr><td colspan="${columns.length + 1}" class="compare-subgroup">${group}</td></tr>
                      ${items.map(
                        (item) => html`<tr>${labelCell(item.label)}${item.values.map((value) => cell(value))}</tr>`,
                      )}
                    `,
                  )}
            </tbody>

            <tbody class="compare-group">
              <tr><th scope="row" colspan="${columns.length + 1}" class="compare-group__title">Practical detail</th></tr>
              ${listRow('Licence', columns.map((column) => column.product.license ?? ''))}
              ${listRow('Platforms', columns.map((column) => parseJson<string[]>(column.product.platforms, []).join('\n')))}
              ${listRow('Requirements', columns.map((column) => column.product.system_requirements ?? ''))}
              ${listRow('Limitations', columns.map((column) => parseJson<string[]>(column.product.limitations, []).join('\n')))}
              ${listRow('Known issues', columns.map((column) => parseJson<string[]>(column.product.known_issues, []).join('\n')))}
            </tbody>`
          : html`
            <tbody class="compare-group">
              <tr><th scope="row" colspan="${columns.length + 1}" class="compare-group__title">Basic facts only</th></tr>
              ${row('Category', columns.map((column) => column.product.category_name ?? column.product.category_slug))}
              ${row('Licence', columns.map((column) => column.product.license))}
              ${row('Platforms', columns.map((column) => parseJson<string[]>(column.product.platforms, []).join(', ')))}
              ${row('Released', columns.map((column) => (column.product.release_date ? formatDate(column.product.release_date) : null)))}
            </tbody>`}
      </table>
    </div>

    <p class="compare-footnote">
      “No data” means the record does not contain that information. It does not mean the product performed badly.
      Scores use category-specific weights, so compare scores inside one category.
    </p>

    ${sectionHeader('Change the line-up')}
    ${picker(data, selected)}
  </div>`;
}
