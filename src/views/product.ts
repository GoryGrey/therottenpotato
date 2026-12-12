import { html, markdown, type RawHtml } from '../lib/html';
import { formatDate, formatNumber, formatPrice, scoreLabel } from '../lib/format';
import { parseJson } from '../lib/db';
import type {
  ArticleRow,
  BenchmarkRow,
  ClaimRow,
  CommunityReviewRow,
  ProductBundle,
  ProductRow,
  ReviewRow,
  SpecRow,
} from '../lib/repo';
import {
  COMMUNITY_RULES,
  METHODOLOGY_VERSION,
  REVIEWER_RULES,
  profileFor,
  summariseHype,
} from '../lib/spudscore';
import { claimTag, confidenceTag, emptyState, meter, scoreBadge, sectionHeader, statusTag } from './components';

/**
 * Product record rendering. Everything here is evidence-labelled: the page
 * never presents a manufacturer claim as a finding, and never presents a
 * score without its basis.
 */

const SCOPE_LABELS: Record<string, { label: string; note: string }> = {
  not_tested: {
    label: 'Not tested by Potato Labs',
    note: 'No physical or controlled testing has been performed by The Rotten Potato for this product.',
  },
  editorial_hands_on: {
    label: 'Editorial hands-on',
    note: 'Editors used the product, but no reproducible benchmark or controlled test was recorded.',
  },
  labs_tested: {
    label: 'Tested in Potato Labs',
    note: 'Results from Potato Labs testing are recorded below with their verification status.',
  },
};

function provenanceLegend(): RawHtml {
  return html`<aside class="provenance" aria-labelledby="provenance-title">
    <h2 class="provenance__title" id="provenance-title">How to read this page</h2>
    <dl class="provenance__list">
      <div><dt><span class="dot dot--maker"></span>Manufacturer</dt><dd>Statements and specifications published by the maker or developer.</dd></div>
      <div><dt><span class="dot dot--review"></span>Independent review</dt><dd>A third-party publication or tester. Linked at source.</dd></div>
      <div><dt><span class="dot dot--community"></span>Community</dt><dd>Reader opinion. Not verified, not counted as testing.</dd></div>
      <div><dt><span class="dot dot--labs"></span>Potato Labs</dt><dd>Testing performed or reproduced by us, with method published.</dd></div>
      <div><dt><span class="dot dot--unverified"></span>Unverified</dt><dd>A claim we have not yet checked against evidence.</dd></div>
      <div><dt><span class="dot dot--missing"></span>Missing</dt><dd>We do not know. It is shown as missing, never estimated.</dd></div>
    </dl>
  </aside>`;
}

function channelRow(
  label: string,
  score: number | null,
  status: string,
  sample: number,
  detail: string,
): RawHtml {
  return html`<div class="channel">
    <div class="channel__head">
      <span class="channel__label">${label}</span>
      <span class="channel__value ${score === null ? 'is-missing' : ''}">${score === null ? '—' : score.toFixed(1)}</span>
    </div>
    <div class="channel__meta">
      <span class="tag tag--s-${status}">${status}</span>
      <span class="channel__sample">${detail}</span>
    </div>
    ${sample > 0 ? html`<div class="channel__meter">${meter(score ?? 0)}</div>` : null}
  </div>`;
}

function scorePanel(bundle: ProductBundle): RawHtml {
  const { product, snapshot, reviews } = bundle;
  const confidence = snapshot?.confidence ?? product.score_confidence;
  const counted = reviews.filter((r) => r.status === 'accepted').length;

  return html`<section class="score-panel" aria-labelledby="score-title">
    <div class="score-panel__top">
      <div>
        <p class="score-panel__eyebrow" id="score-title">Overall SpudScore</p>
        ${scoreBadge(product.spudscore, product.score_status, { size: 'lg', confidence })}
      </div>
      <div class="score-panel__confidence">
        ${confidenceTag(confidence)}
        <p class="score-panel__confidence-note">
          ${snapshot
            ? `${snapshot.sample_size} counted independent review${snapshot.sample_size === 1 ? '' : 's'} in this snapshot.`
            : 'No score snapshot has been calculated yet.'}
        </p>
      </div>
    </div>
    <div class="score-panel__channels">
      ${channelRow(
        'Independent reviewers',
        snapshot?.reviewer ?? null,
        snapshot?.reviewer_status ?? 'unrated',
        snapshot?.sample_size ?? 0,
        `${snapshot?.sample_size ?? counted} review(s) in the window`,
      )}
      ${channelRow(
        'Community ratings',
        snapshot?.community ?? null,
        snapshot?.community_status ?? 'unrated',
        bundle.community.length,
        `${bundle.community.length} approved rating(s)`,
      )}
      ${channelRow(
        'Potato Labs',
        snapshot?.labs ?? null,
        snapshot?.labs_status ?? 'unrated',
        0,
        snapshot?.labs_status === 'rated' ? 'Verified testing recorded' : 'No verified in-house testing',
      )}
    </div>
    <p class="score-panel__method">
      Channels are scored separately. The overall score needs the reviewer channel to be rated and at least two
      channels with evidence. <a href="/methodology">Read the methodology (v${METHODOLOGY_VERSION})</a>.
    </p>
    ${product.score_status !== 'rated'
      ? html`<p class="score-panel__caveat">
          ${product.spudscore === null
            ? 'No score is shown because the evidence does not support one. That is a statement about our evidence, not about the product.'
            : 'This value is provisional. It is shown for context and is not a verdict.'}
        </p>`
      : null}
  </section>`;
}

function vendoredInfo(product: ProductRow): RawHtml {
  const scope = SCOPE_LABELS[product.evaluation_scope] ?? SCOPE_LABELS.not_tested!;
  return html`<dl class="metaline">
    <div><dt>Maker</dt><dd>${product.company_slug ? html`<a href="/company/${product.company_slug}">${product.company_name}</a>` : html`<span class="is-missing">Not recorded</span>`}</dd></div>
    <div><dt>Category</dt><dd><a href="/category/${product.category_slug}">${product.category_name ?? product.category_slug}</a></dd></div>
    <div><dt>Version</dt><dd>${product.version ?? html`<span class="is-missing">Unspecified</span>`}</dd></div>
    <div><dt>Status</dt><dd>${statusTag(product.status)}</dd></div>
    <div><dt>Released</dt><dd>${product.release_date ? formatDate(product.release_date) : html`<span class="is-missing">Unknown</span>`}</dd></div>
    <div><dt>Testing scope</dt><dd title="${scope.note}">${scope.label}</dd></div>
  </dl>`;
}

function priceSection(bundle: ProductBundle): RawHtml {
  const { product, pricing } = bundle;
  const rows = [...pricing].reverse();
  const points = rows.filter((row) => row.price_cents !== null);

  return html`<section class="record-section" id="pricing" aria-labelledby="pricing-title">
    <h2 class="record-section__title" id="pricing-title">Price</h2>
    <div class="price-block">
      <p class="price-block__value">${formatPrice(product.price_cents, product.price_currency, product.price_period)}</p>
      <dl class="price-block__meta">
        <div><dt>Basis</dt><dd>${priceKindLabel(product.price_kind)}</dd></div>
        <div><dt>Last verified</dt><dd>${product.price_verified_at ? formatDate(product.price_verified_at) : html`<span class="is-missing">Not verified</span>`}</dd></div>
        <div><dt>Model</dt><dd>${product.pricing_model.replace(/_/g, ' ')}</dd></div>
      </dl>
      ${product.price_note ? html`<p class="price-block__note">${product.price_note}</p>` : null}
    </div>
    ${points.length >= 2
      ? html`<figure class="spark">
          <figcaption class="spark__caption">Recorded price points (${points.length})</figcaption>
          ${sparkline(points.map((p) => p.price_cents as number))}
        </figure>`
      : html`<p class="evidence-note">Fewer than two recorded prices. A price history chart would be guesswork, so there is none.</p>`}
    ${rows.length > 0
      ? html`<details class="disclosure">
          <summary>Price history (${rows.length} record${rows.length === 1 ? '' : 's'})</summary>
          <div class="table-wrap">
            <table class="data-table data-table--numeric">
              <thead><tr><th scope="col">Date</th><th scope="col">Price</th><th scope="col">Kind</th><th scope="col">Note</th></tr></thead>
              <tbody>
                ${rows.map(
                  (row) => html`<tr>
                    <td>${formatDate(row.recorded_at)}</td>
                    <td>${formatPrice(row.price_cents, row.currency, row.period)}</td>
                    <td>${priceKindLabel(row.kind)}</td>
                    <td>${row.note ?? ''}${row.source_url ? html` <a href="${row.source_url}" rel="noopener noreferrer nofollow">source</a>` : null}</td>
                  </tr>`,
                )}
              </tbody>
            </table>
          </div>
        </details>`
      : null}
  </section>`;
}

function priceKindLabel(kind: string | null): string {
  const map: Record<string, string> = {
    msrp_launch: 'Launch MSRP',
    list: 'List price',
    observed: 'Observed retail',
    subscription_list: 'Published subscription price',
  };
  if (!kind) return 'Not stated';
  return map[kind] ?? kind;
}

function sparkline(values: number[]): RawHtml {
  const width = 320;
  const height = 64;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values
    .map((value, index) => `${(index * step).toFixed(1)},${(height - 6 - ((value - min) / range) * (height - 12)).toFixed(1)}`)
    .join(' ');
  return html`<svg class="spark__svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Price history: from ${formatNumber(min / 100, 2)} to ${formatNumber(max / 100, 2)}">
    <polyline points="${points}" fill="none" stroke="var(--accent)" stroke-width="2" />
    <line x1="0" y1="${height - 3}" x2="${width}" y2="${height - 3}" stroke="var(--line-strong)" stroke-width="1" />
  </svg>`;
}

function specsSection(specs: SpecRow[]): RawHtml {
  const groups = new Map<string, SpecRow[]>();
  for (const spec of specs) {
    const list = groups.get(spec.group_name) ?? [];
    list.push(spec);
    groups.set(spec.group_name, list);
  }
  return html`<section class="record-section" id="specifications" aria-labelledby="specs-title">
    ${sectionHeader('Specifications')}
    <p class="record-section__note">Manufacturer-published specifications. Values are not independently verified unless marked.</p>
    ${groups.size === 0
      ? emptyState('No specifications recorded', 'This record has no structured specifications yet.')
      : [...groups.entries()].map(
          ([group, items]) => html`<div class="spec-group">
            <h3 class="spec-group__title">${group}</h3>
            <dl class="spec-list">
              ${items.map(
                (item) => html`<div class="spec-list__row">
                  <dt>${item.label}</dt>
                  <dd>${item.value}${item.unit ? ` ${item.unit}` : ''}</dd>
                </div>`,
              )}
            </dl>
          </div>`,
        )}
  </section>`;
}

function claimsSection(claims: ClaimRow[], fallbackClaims: string[]): RawHtml {
  const hype = summariseHype(claims.map((c) => ({ status: c.status, measurable: /\d/.test(c.claim) })));
  return html`<section class="record-section" id="claims" aria-labelledby="claims-title">
    <h2 class="record-section__title" id="claims-title">Marketing claims vs evidence</h2>
    <p class="record-section__note">${hype.verdict} ${hype.evidenceCoverage}% of recorded claims have an evidence verdict.</p>
    ${claims.length === 0
      ? html`${fallbackClaims.length > 0
          ? html`<div class="claim-unverified">
              <p class="claim-unverified__label">Recorded manufacturer claims, not yet checked</p>
              <ul class="claim-unverified__list">${fallbackClaims.map((claim) => html`<li>${claim} <span class="tag tag--c-insufficient_evidence">Unchecked</span></li>`)}</ul>
            </div>`
          : emptyState('No claims recorded', 'No marketing claims have been logged for this product yet.')}`
      : html`<div class="table-wrap">
          <table class="data-table claim-table">
            <thead>
              <tr><th scope="col">Claim</th><th scope="col">Status</th><th scope="col">What the evidence shows</th></tr>
            </thead>
            <tbody>
              ${claims.map(
                (claim) => html`<tr>
                  <td>
                    <p class="claim-table__claim">${claim.claim}</p>
                    ${claim.claim_source_url ? html`<a class="claim-table__source" href="${claim.claim_source_url}" rel="noopener noreferrer nofollow">Claim source</a>` : html`<span class="claim-table__source is-missing">No source recorded</span>`}
                  </td>
                  <td>${claimTag(claim.status)}</td>
                  <td>
                    ${claim.measured ? html`<p class="claim-table__measured">${claim.measured}</p>` : null}
                    ${claim.evidence ? html`<p class="claim-table__evidence">${claim.evidence}</p>` : null}
                    ${claim.evidence_source_url ? html`<a class="claim-table__source" href="${claim.evidence_source_url}" rel="noopener noreferrer nofollow">Evidence source</a>` : null}
                    ${claim.checked_at ? html`<p class="claim-table__date">Checked ${formatDate(claim.checked_at)}</p>` : null}
                    ${claim.reviewer_note ? html`<p class="claim-table__note">${claim.reviewer_note}</p>` : null}
                  </td>
                </tr>`,
              )}
            </tbody>
          </table>
        </div>`}
    <p class="evidence-note">
      Statuses describe the evidence, not the intent of the maker. A contradicted claim means our recorded
      measurement disagrees with the claim. It is not an allegation of fraud.
      <a href="/hype">How hype analysis works</a>.
    </p>
  </section>`;
}

function benchmarksSection(benchmarks: BenchmarkRow[]): RawHtml {
  const dimensions = benchmarks.filter((b) => b.test_key.startsWith('dim:'));
  const results = benchmarks.filter((b) => !b.test_key.startsWith('dim:'));
  if (benchmarks.length === 0) {
    return html`<section class="record-section" id="benchmarks" aria-labelledby="benchmarks-title">
      <h2 class="record-section__title" id="benchmarks-title">Testing and benchmarks</h2>
      <p class="record-section__note">No benchmark results are recorded for this product. We do not estimate performance figures.</p>
      <p class="record-section__note"><a href="/labs">How Potato Labs publishes results</a>.</p>
    </section>`;
  }
  return html`<section class="record-section" id="benchmarks" aria-labelledby="benchmarks-title">
    <h2 class="record-section__title" id="benchmarks-title">Testing and benchmarks</h2>
    ${dimensions.length > 0
      ? html`<div class="lab-dims">
          <h3 class="spec-group__title">Potato Labs dimension results</h3>
          <div class="lab-dims__grid">
            ${dimensions.map(
              (dim) => html`<div class="lab-dim">
                <span class="lab-dim__label">${dim.test_label}</span>
                <span class="lab-dim__value">${formatNumber(dim.value, 0)}<span class="lab-dim__scale">/100</span></span>
                <span class="lab-dim__verification">${statusTag(dim.verification)}</span>
              </div>`,
            )}
          </div>
        </div>`
      : null}
    ${results.length > 0
      ? html`<div class="table-wrap">
          <table class="data-table data-table--numeric">
            <thead><tr><th scope="col">Test</th><th scope="col">Result</th><th scope="col">Configuration</th><th scope="col">Verification</th><th scope="col">Recorded</th></tr></thead>
            <tbody>
              ${results.map(
                (row) => html`<tr>
                  <td>${row.test_label}${row.metric ? html`<span class="muted"> · ${row.metric}</span>` : null}</td>
                  <td><strong>${formatNumber(row.value, row.value % 1 === 0 ? 0 : 1)}</strong> ${row.unit ?? ''}</td>
                  <td>${row.config ?? html`<span class="is-missing">Not recorded</span>`}</td>
                  <td>${statusTag(row.verification)}</td>
                  <td>${formatDate(row.recorded_at)}</td>
                </tr>`,
              )}
            </tbody>
          </table>
        </div>`
      : null}
    <p class="evidence-note">
      Only verified in-house or independently reproduced results count toward the labs channel. Third-party figures are
      labelled and excluded from scoring.
    </p>
  </section>`;
}

function reviewsSection(reviews: ReviewRow[]): RawHtml {
  const accepted = reviews.filter((review) => review.status === 'accepted');
  const pending = reviews.filter((review) => review.status === 'pending');
  return html`<section class="record-section" id="reviews" aria-labelledby="reviews-title">
    <h2 class="record-section__title" id="reviews-title">Independent reviews</h2>
    ${reviews.length === 0
      ? emptyState('No independent reviews logged', 'We have not recorded a review of this product yet. The rating stays unrated until evidence exists.')
      : html`<ol class="review-list">
          ${reviews.map(
            (review) => html`<li class="review-item">
              <div class="review-item__head">
                <a class="review-item__title" href="${review.url}" rel="noopener noreferrer nofollow">${review.title}</a>
                ${review.score_pct !== null
                  ? html`<span class="review-score" title="Publisher's score, normalised to a 0–100 scale. Not a SpudScore.">${review.score_pct.toFixed(0)}<span class="review-score__scale">/100</span></span>`
                  : html`<span class="is-missing">No numeric score</span>`}
              </div>
              <p class="review-item__meta">
                ${review.publisher}${review.author ? html` · ${review.author}` : null}
                ${review.published_at ? html` · ${formatDate(review.published_at)}` : null}
                ${review.reliability !== null && review.reliability !== undefined ? html` · source reliability ${review.reliability}/100` : null}
              </p>
              ${review.excerpt ? html`<blockquote class="review-item__excerpt">${review.excerpt}</blockquote>` : null}
              ${review.summary ? html`<p class="review-item__summary">${review.summary}</p>` : null}
              <p class="review-item__flags">
                ${review.status === 'accepted' ? html`<span class="tag tag--s-accepted">Counted</span>` : html`<span class="tag tag--s-pending">Pending editorial check</span>`}
                ${review.coi_flag ? html`<span class="tag tag--paid">Conflict disclosed</span>` : null}
                ${review.version_note ? html`<span class="tag">${review.version_note}</span>` : null}
                <span class="review-item__origin">Publisher score, normalised to 0–100 where a scale is published. It is not a SpudScore. Excerpts and summaries only; full text stays with the publisher.</span>
              </p>
            </li>`,
          )}
        </ol>`}
    ${pending.length > 0
      ? html`<p class="evidence-note">${pending.length} further review${pending.length === 1 ? '' : 's'} recorded but awaiting editorial verification.</p>`
      : null}
    ${accepted.length === 0 && reviews.length > 0
      ? html`<p class="evidence-note">No review has passed the editorial check yet, so none is counted toward the score.</p>`
      : null}
  </section>`;
}

function communitySection(reviews: CommunityReviewRow[], isDemo: boolean): RawHtml {
  const average =
    reviews.length > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null;
  return html`<section class="record-section" id="community" aria-labelledby="community-title">
    <h2 class="record-section__title" id="community-title">Community reviews</h2>
    <p class="record-section__note">
      Reader opinion, moderated. ${COMMUNITY_RULES.minReviewsForRated} approved ratings are needed before the community
      channel is rated, and small samples are pulled toward the category prior.
    </p>
    ${reviews.length === 0
      ? emptyState('No community reviews yet', 'Community reviews appear after moderation. Ownership and usage disclosures are shown with each review.')
      : html`<div class="community-summary">
          <p class="community-summary__value">${average === null ? '—' : average.toFixed(1)}<span>/10</span></p>
          <p class="community-summary__count">${reviews.length} approved review${reviews.length === 1 ? '' : 's'}</p>
        </div>
        <ol class="community-list">
          ${reviews.map(
            (review) => html`<li class="community-item">
              <div class="community-item__head">
                <span class="community-item__author">${review.display_name ?? 'Reader'}</span>
                <span class="community-item__rating">${review.rating}/10</span>
                ${isDemo ? html`<span class="tag tag--demo">Demo</span>` : null}
              </div>
              <h3 class="community-item__title">${review.title}</h3>
              <p class="community-item__body">${review.body}</p>
              <p class="community-item__meta">
                Owned: ${ownershipLabel(review.ownership)}
                ${review.usage_period ? html` · Used for ${review.usage_period}` : null}
                ${review.disclosure ? html` · Disclosure: ${review.disclosure}` : null}
                · ${formatDate(review.created_at)}
              </p>
              <p class="community-item__votes">${review.helpful_yes} found this helpful</p>
            </li>`,
          )}
        </ol>`}
    <p class="evidence-note">
      We do not label any review as a verified purchase unless a purchase verification mechanism exists.
      <a href="/couch-potatoes">How community reviews work</a>.
    </p>
  </section>`;
}

function ownershipLabel(value: string): string {
  const map: Record<string, string> = {
    bought: 'purchased by the reviewer',
    gifted: 'supplied free',
    borrowed: 'borrowed',
    unspecified: 'not stated',
  };
  return map[value] ?? value;
}

function articlesSection(articles: ArticleRow[]): RawHtml {
  if (articles.length === 0) return html``;
  return html`<section class="record-section">
    ${sectionHeader('Related coverage')}
    <ul class="related-list">
      ${articles.map(
        (article) => html`<li>
          <span class="kicker kicker--${article.division}">${article.division.replace(/_/g, ' ')}</span>
          <a href="/article/${article.slug}">${article.title}</a>
          <span class="related-list__date">${formatDate(article.published_at)}</span>
        </li>`,
      )}
    </ul>
  </section>`;
}

function alternativesSection(product: ProductRow, alternatives: ProductRow[]): RawHtml {
  return html`<section class="record-section">
    ${sectionHeader('Alternatives in this category', { href: `/category/${product.category_slug}`, linkText: 'All in category' })}
    ${alternatives.length === 0
      ? html`<p class="record-section__note">No other products recorded in this category yet.</p>`
      : html`<div class="alt-grid">
          ${alternatives.map(
            (alt) => html`<article class="alt-card">
              <div class="alt-card__head">
                ${scoreBadge(alt.spudscore, alt.score_status, { size: 'sm' })}
                <span class="alt-card__status">${statusTag(alt.status)}</span>
              </div>
              <h3 class="alt-card__title"><a href="/product/${alt.slug}">${alt.name}</a></h3>
              <p class="alt-card__meta">${alt.company_name ?? 'Unknown maker'}</p>
              <p class="alt-card__price">${alt.price_cents === null ? 'Price not verified' : formatPrice(alt.price_cents, alt.price_currency, alt.price_period)}</p>
              <a class="alt-card__compare" href="/compare?products=${product.slug},${alt.slug}">Compare with ${product.name} →</a>
            </article>`,
          )}
        </div>`}
  </section>`;
}

function correctionsSection(corrections: { id: string; summary: string; detail: string | null; created_at: string }[]): RawHtml {
  if (corrections.length === 0) return html``;
  return html`<section class="record-section">
    ${sectionHeader('Corrections to this record')}
    <ul class="corrections-list">
      ${corrections.map(
        (correction) => html`<li>
          <p class="corrections-list__summary">${correction.summary}</p>
          ${correction.detail ? html`<p>${correction.detail}</p>` : null}
          <p class="corrections-list__date">${formatDate(correction.created_at)}</p>
        </li>`,
      )}
    </ul>
  </section>`;
}

function limitationsLists(product: ProductRow): RawHtml {
  const limitations = parseJson<string[]>(product.limitations, []);
  const issues = parseJson<string[]>(product.known_issues, []);
  const supported = parseJson<string[]>(product.marketing_claims, []);
  return html`<section class="record-section">
    ${sectionHeader('Limitations and known issues')}
    <div class="limits">
      <div class="limits__col">
        <h3 class="limits__title">Documented limitations</h3>
        ${limitations.length === 0
          ? html`<p class="is-missing">None recorded.</p>`
          : html`<ul class="limits__list">${limitations.map((item) => html`<li>${item}</li>`)}</ul>`}
      </div>
      <div class="limits__col">
        <h3 class="limits__title">Known issues</h3>
        ${issues.length === 0
          ? html`<p class="is-missing">None recorded.</p>`
          : html`<ul class="limits__list limits__list--issues">${issues.map((item) => html`<li>${item}</li>`)}</ul>`}
      </div>
    </div>
    ${supported.length > 0
      ? html`<div class="claim-unverified claim-unverified--soft">
          <p class="claim-unverified__label">Manufacturer headline claims on record</p>
          <ul class="claim-unverified__list">${supported.map((claim) => html`<li>${claim}</li>`)}</ul>
        </div>`
      : null}
  </section>`;
}

export function productBody(bundle: ProductBundle): RawHtml {
  const { product, snapshot, specs, reviews, benchmarks, claims, articles, alternatives, corrections, community } = bundle;
  const profile = profileFor(product.category_slug);
  const description = product.description ?? product.summary ?? '';
  const scope = SCOPE_LABELS[product.evaluation_scope] ?? SCOPE_LABELS.not_tested!;
  const fallbackClaims = parseJson<string[]>(product.marketing_claims, []);
  const lastUpdated = product.updated_at;
  const methodologyVersion = snapshot?.methodology_version ?? METHODOLOGY_VERSION;

  return html`
  <article class="product">
    <div class="container">
      <nav class="crumbs" aria-label="Breadcrumb">
        <ol>
          <li><a href="/">Home</a></li>
          <li><a href="/products">Products</a></li>
          <li><a href="/category/${product.category_slug}">${product.category_name ?? product.category_slug}</a></li>
          <li aria-current="page">${product.name}</li>
        </ol>
      </nav>

      <header class="product-head">
        <div class="product-head__main">
          <p class="eyebrow">
            ${product.category_name ?? product.category_slug}
            ${product.is_demo ? html`<span class="tag tag--demo">Demo record</span>` : null}
          </p>
          <h1 class="product-head__title">${product.name}</h1>
          ${product.summary ? html`<p class="product-head__summary">${product.summary}</p>` : null}
          ${vendoredInfo(product)}
          <p class="product-head__scope" title="${scope.note}">${scope.label}</p>
          <div class="product-head__actions">
            <button class="btn btn--ghost btn--sm" type="button" data-compare-add="${product.slug}" data-compare-label aria-pressed="false">Add to comparison</button>
            <a class="btn btn--ghost btn--sm" href="/compare?products=${product.slug}">Compare this product</a>
            ${product.website ? html`<a class="product-head__link" href="${product.website}" rel="noopener noreferrer nofollow">Official site</a>` : null}
            ${product.docs_url ? html`<a class="product-head__link" href="${product.docs_url}" rel="noopener noreferrer nofollow">Documentation</a>` : null}
          </div>
        </div>
        <div class="product-head__score">
          ${scorePanel(bundle)}
        </div>
      </header>

      <div class="product-layout">
        <div class="product-main">
          <section class="record-section">
            <h2 class="record-section__title">Overview</h2>
            <div class="prose product-prose">
              ${description ? markdown(description) : html`<p class="is-missing">No description recorded.</p>`}
            </div>
            <dl class="factline">
              <div><dt>Licence</dt><dd>${product.license ?? html`<span class="is-missing">Not recorded</span>`}</dd></div>
              <div><dt>Platforms</dt><dd>${parseJson<string[]>(product.platforms, []).join(', ') || html`<span class="is-missing">Not recorded</span>`}</dd></div>
              <div><dt>Pricing model</dt><dd>${product.pricing_model.replace(/_/g, ' ')}</dd></div>
              <div><dt>Evidence sources</dt><dd>${reviews.length} review${reviews.length === 1 ? '' : 's'}, ${claims.length} claim check${claims.length === 1 ? '' : 's'}</dd></div>
            </dl>
            ${product.system_requirements
              ? html`<div class="requirements">
                  <h3 class="spec-group__title">System requirements</h3>
                  <p>${product.system_requirements}</p>
                </div>`
              : null}
          </section>

          ${limitationsLists(product)}
          ${priceSection(bundle)}
          ${specsSection(specs)}
          ${claimsSection(claims, fallbackClaims)}
          ${benchmarksSection(benchmarks)}

          <section class="record-section" id="scoring">
            <h2 class="record-section__title">Scoring detail</h2>
            <p class="record-section__note">
              Category profile: <strong>${profile.label}</strong>. Dimension weights published in the methodology.
            </p>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th scope="col">Dimension</th><th scope="col">Weight</th></tr></thead>
                <tbody>
                  ${profile.dimensions.map(
                    (dimension) => html`<tr><td>${dimension.label}${dimension.hint ? html`<span class="muted"> · ${dimension.hint}</span>` : null}</td><td>${dimension.weight}%</td></tr>`,
                  )}
                </tbody>
              </table>
            </div>
            <p class="evidence-note">
              Minimum evidence for a rated reviewer channel: ${REVIEWER_RULES.minReviewsForRated} reviews from
              ${REVIEWER_RULES.minDistinctSourcesForRated} distinct sources, average reliability
              ${REVIEWER_RULES.minAverageReliabilityForRated}, published within ${REVIEWER_RULES.maxAgeMonths} months.
              Score shown: ${product.spudscore === null ? 'none' : `${product.spudscore.toFixed(1)} (${scoreLabel(product.spudscore)}, ${product.score_status})`}.
            </p>
          </section>

          ${reviewsSection(reviews)}
          ${communitySection(community, product.is_demo === 1)}
          ${articlesSection(articles)}
          ${alternativesSection(product, alternatives)}
          ${correctionsSection(corrections)}
        </div>

        <aside class="product-aside">
          ${provenanceLegend()}
          <div class="aside-box">
            <h2 class="aside-box__title">Record data</h2>
            <dl class="aside-box__list">
              <div><dt>Last updated</dt><dd>${formatDate(lastUpdated)}</dd></div>
              <div><dt>Last verified</dt><dd>${product.last_verified_at ? formatDate(product.last_verified_at) : html`<span class="is-missing">Not verified</span>`}</dd></div>
              <div><dt>Methodology</dt><dd class="mono">${methodologyVersion}</dd></div>
              <div><dt>Record ID</dt><dd class="mono">${product.slug}</dd></div>
            </dl>
            <p class="aside-box__note">
              Spotted an error? <a href="/corrections">Send a correction</a>. Corrections are logged against the record.
            </p>
          </div>
          ${snapshot
            ? html`<div class="aside-box">
                <h2 class="aside-box__title">Score snapshot</h2>
                <p class="aside-box__note">Computed ${formatDate(snapshot.computed_at)}. Method ${snapshot.methodology_version}.</p>
                <dl class="aside-box__list">
                  <div><dt>Reviewer channel</dt><dd>${snapshot.reviewer === null ? '—' : snapshot.reviewer.toFixed(1)} <span class="tag tag--s-${snapshot.reviewer_status}">${snapshot.reviewer_status}</span></dd></div>
                  <div><dt>Community channel</dt><dd>${snapshot.community === null ? '—' : snapshot.community.toFixed(1)} <span class="tag tag--s-${snapshot.community_status}">${snapshot.community_status}</span></dd></div>
                  <div><dt>Labs channel</dt><dd>${snapshot.labs === null ? '—' : snapshot.labs.toFixed(1)} <span class="tag tag--s-${snapshot.labs_status}">${snapshot.labs_status}</span></dd></div>
                  <div><dt>Confidence</dt><dd>${confidenceTag(snapshot.confidence)}</dd></div>
                </dl>
              </div>`
            : null}
          <div class="aside-box aside-box--muted">
            <h2 class="aside-box__title">Trademarks</h2>
            <p class="aside-box__note">
              Product names and marks belong to their owners. The Rotten Potato is independent and is not affiliated
              with, endorsed by, or sponsored by ${product.company_name ?? 'the maker'}.
            </p>
          </div>
        </aside>
      </div>
    </div>
  </article>`;
}

/** JSON-LD for a product record. Deliberately excludes aggregateRating. */
export function productJsonLd(bundle: ProductBundle, origin: string): unknown {
  const { product } = bundle;
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.summary ?? product.description ?? undefined,
    url: `${origin}/product/${product.slug}`,
    category: product.category_name ?? product.category_slug,
  };
  if (product.company_name) {
    data.brand = { '@type': 'Brand', name: product.company_name };
  }
  if (product.price_cents !== null && product.price_currency) {
    data.offers = {
      '@type': 'Offer',
      price: (product.price_cents / 100).toFixed(2),
      priceCurrency: product.price_currency,
      availability: product.status === 'discontinued' ? 'https://schema.org/Discontinued' : 'https://schema.org/InStock',
      url: product.website ?? `${origin}/product/${product.slug}`,
    };
  }
  if (product.release_date) data.releaseDate = product.release_date;
  if (product.version) data.version = product.version;
  // No aggregateRating: our score is an editorial aggregation of third-party
  // reviews, not a user rating. Publishing it as aggregateRating would be
  // misleading review markup.
  return data;
}
