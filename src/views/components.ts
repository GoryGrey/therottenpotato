import { html, raw, type RawHtml } from '../lib/html';
import { scoreLabel, scoreTone, formatPrice, formatDate, formatNumber } from '../lib/format';
import type { ProductRow, ArticleRow } from '../lib/repo';
import { DIVISIONS, type DivisionKey } from '../lib/format';

/** Product score plate. Never shows an invented number: unrated is a valid state. */
export function scoreBadge(
  score: number | null,
  status: string,
  options: { size?: 'sm' | 'md' | 'lg'; confidence?: string; label?: boolean } = {},
): RawHtml {
  const size = options.size ?? 'md';
  const unrated = score === null || score === undefined;
  const tone = unrated ? 'unrated' : scoreTone(score);
  const title = unrated
    ? 'Not enough evidence for a SpudScore'
    : `${scoreLabel(score)} — SpudScore ${score.toFixed(1)} (${status}${options.confidence ? `, ${options.confidence} confidence` : ''})`;
  return html`<span class="score score--${size} score--${tone}" title="${title}">
    <span class="score__value">${unrated ? '—' : (score as number).toFixed(1)}</span>
    <span class="score__meta">
      <span class="score__label">${unrated ? 'Unrated' : 'SpudScore'}</span>
      ${status !== 'rated' ? html`<span class="score__status">${unrated ? 'no evidence' : status}</span>` : null}
    </span>
  </span>`;
}

export function confidenceTag(tier: string): RawHtml {
  return html`<span class="tag tag--confidence tag--${tier}">${tier} confidence</span>`;
}

export function statusTag(status: string): RawHtml {
  const labels: Record<string, string> = {
    released: 'Released',
    beta: 'Beta',
    preview: 'Preview',
    announced: 'Announced',
    discontinued: 'Discontinued',
    unrated: 'Unrated',
    provisional: 'Provisional',
    rated: 'Rated',
    internal_verified: 'Potato Labs verified',
    reproduced: 'Reproduced',
    third_party_reported: 'Third-party reported',
    preliminary: 'Preliminary',
    failed: 'Failed run',
  };
  return html`<span class="tag tag--status tag--s-${status}">${labels[status] ?? status}</span>`;
}

export function claimTag(status: string): RawHtml {
  const labels: Record<string, string> = {
    supported: 'Supported',
    partially_supported: 'Partly supported',
    unsupported: 'Unsupported',
    contradicted: 'Contradicted',
    insufficient_evidence: 'No evidence yet',
  };
  return html`<span class="tag tag--claim tag--c-${status}">${labels[status] ?? status}</span>`;
}

export function priceLine(product: Pick<ProductRow, 'price_cents' | 'price_currency' | 'price_period' | 'pricing_model' | 'price_kind'>): RawHtml {
  const price = formatPrice(product.price_cents, product.price_currency, product.price_period);
  if (product.price_cents === null) {
    return html`<span class="price price--unknown">${product.pricing_model === 'free' ? 'Free' : price}</span>`;
  }
  return html`<span class="price">${price}${product.price_kind === 'msrp_launch' ? html`<span class="price__kind"> launch MSRP</span>` : null}</span>`;
}

export function sectionHeader(title: string, opts: { href?: string; linkText?: string; note?: string } = {}): RawHtml {
  return html`<div class="section-head">
    <h2 class="section-head__title">${title}</h2>
    ${opts.note ? html`<p class="section-head__note">${opts.note}</p>` : null}
    ${opts.href ? html`<a class="section-head__link" href="${opts.href}">${opts.linkText ?? 'View all'} →</a>` : null}
  </div>`;
}

export function productRowItem(p: ProductRow): RawHtml {
  return html`<a class="ledger-row" href="/product/${p.slug}">
    <span class="ledger-row__score">${scoreBadge(p.spudscore, p.score_status, { size: 'sm' })}</span>
    <span class="ledger-row__main">
      <span class="ledger-row__name">${p.name}</span>
      <span class="ledger-row__meta">${p.company_name ?? 'Unknown maker'} · ${p.category_name ?? p.category_slug}</span>
    </span>
    <span class="ledger-row__price">${p.price_cents === null ? '—' : formatPrice(p.price_cents, p.price_currency, p.price_period)}</span>
  </a>`;
}

export function articleItem(a: ArticleRow, opts: { withDek?: boolean } = {}): RawHtml {
  const division = DIVISIONS[a.division as DivisionKey];
  return html`<article class="article-item">
    <p class="article-item__kicker">
      <span class="kicker kicker--${a.division}">${division?.name ?? a.division}</span>
      <span class="article-item__date">${formatDate(a.published_at)}</span>
      ${a.sponsored ? html`<span class="tag tag--paid">Sponsored</span>` : null}
    </p>
    <h3 class="article-item__title"><a href="/article/${a.slug}">${a.title}</a></h3>
    ${opts.withDek !== false && a.dek ? html`<p class="article-item__dek">${a.dek}</p>` : null}
    <p class="article-item__byline">${a.author_name}${a.ai_assisted ? html` · <span class="byline-ai">AI-assisted, editor-reviewed</span>` : null}</p>
  </article>`;
}

export function emptyState(title: string, body: string, action?: { href: string; label: string }): RawHtml {
  return html`<div class="empty">
    <p class="empty__title">${title}</p>
    <p class="empty__body">${body}</p>
    ${action ? html`<a class="btn btn--ghost" href="${action.href}">${action.label}</a>` : null}
  </div>`;
}

export function pagination(page: number, pages: number, baseUrl: string): RawHtml {
  if (pages <= 1) return html``;
  const link = (p: number) => {
    const url = new URL(baseUrl, 'https://x.invalid');
    if (p > 1) url.searchParams.set('page', String(p));
    return `${url.pathname}${url.search}`;
  };
  const window: number[] = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p++) window.push(p);
  return html`<nav class="pagination" aria-label="Pagination">
    ${page > 1 ? html`<a class="pagination__link" href="${link(page - 1)}" rel="prev">← Previous</a>` : html`<span class="pagination__link is-disabled">← Previous</span>`}
    <span class="pagination__pages">
      ${window.map(
        (p) =>
          html`<a class="pagination__page ${p === page ? 'is-current' : ''}" href="${link(p)}" ${p === page ? raw('aria-current="page"') : null}>${p}</a>`,
      )}
    </span>
    ${page < pages ? html`<a class="pagination__link" href="${link(page + 1)}" rel="next">Next →</a>` : html`<span class="pagination__link is-disabled">Next →</span>`}
  </nav>`;
}

export function statBlock(label: string, value: string | number, note?: string): RawHtml {
  return html`<div class="stat">
    <span class="stat__value">${typeof value === 'number' ? formatNumber(value) : value}</span>
    <span class="stat__label">${label}</span>
    ${note ? html`<span class="stat__note">${note}</span>` : null}
  </div>`;
}

export function evidenceNote(children: unknown): RawHtml {
  return html`<p class="evidence-note">${children}</p>`;
}

export function meter(value: number, max = 100): RawHtml {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return html`<span class="meter" role="img" aria-label="${value} out of ${max}">
    <span class="meter__fill" style="width:${pct.toFixed(1)}%"></span>
  </span>`;
}
