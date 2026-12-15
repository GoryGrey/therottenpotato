import { Hono } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, truncate } from '../lib/html';
import { layout } from '../views/layout';
import { emptyState } from '../views/components';
import { productBody, productJsonLd } from '../views/product';
import { getProductBundle, getProductBySlug } from '../lib/repo';
import { all } from '../lib/db';
import {
  CATEGORY_PROFILES,
  COMMUNITY_RULES,
  METHODOLOGY_PUBLISHED,
  METHODOLOGY_VERSION,
  REVIEWER_RULES,
  summariseHype,
  type ClaimStatus,
} from '../lib/spudscore';

export const routes = new Hono<AppEnv>();

routes.get('/product/:slug', async (c) => {
  const slug = c.req.param('slug');
  const demo = c.get('demoMode');
  const product = await getProductBySlug(c.env.DB, slug);
  if (!product || (product.is_demo === 1 && !demo)) {
    return c.html(
      layout(
        c,
        { title: 'Product not found', path: `/product/${slug}`, noindex: true },
        html`<div class="container page">
          <p class="eyebrow">404</p>
          <h1 class="page__title">No record for that product</h1>
          <p class="page__lede">The product may be recorded under a different name, or it may not be in the database yet.</p>
          <form class="search-form" action="/search" method="get" role="search">
            <label class="visually-hidden" for="missing-product-search">Search products</label>
            <input class="search-form__input" id="missing-product-search" type="search" name="q" placeholder="Search products…" />
            <button class="search-form__button" type="submit">Search</button>
          </form>
          <p class="page__actions"><a class="btn btn--ghost" href="/products">Browse all products</a></p>
        </div>`,
      ).toString(),
      404,
    );
  }

  const bundle = await getProductBundle(c.env.DB, product, demo);
  const description = truncate(product.summary ?? product.description ?? `${product.name} record on The Rotten Potato.`, 158);

  return c.html(
    layout(
      c,
      {
        title: `${product.name} — rating, specs and evidence`,
        description,
        path: `/product/${product.slug}`,
        type: 'product',
        noindex: product.is_demo === 1,
        jsonLd: [productJsonLd(bundle, c.get('origin'))],
      },
      productBody(bundle),
    ).toString(),
  );
});

routes.get('/methodology', (c) => {
  const profiles = Object.values(CATEGORY_PROFILES);
  const channelPct = (value: number) => `${Math.round(value * 100)}%`;

  const body = html`<div class="container page methodology">
    <nav class="crumbs" aria-label="Breadcrumb">
      <ol><li><a href="/">Home</a></li><li aria-current="page">Methodology</li></ol>
    </nav>
    <header class="page__header">
      <p class="eyebrow">SpudScore methodology · version ${METHODOLOGY_VERSION}</p>
      <h1 class="page__title">How a SpudScore is calculated</h1>
      <p class="page__lede">
        The SpudScore is an evidence-weighted rating of a product. It is not a popularity contest and it is not for sale.
        Every number on this site can be reproduced from the published inputs, and a product with thin evidence is
        labelled unrated instead of being given a confident-looking figure.
      </p>
      <p class="methodology__meta">Published ${METHODOLOGY_PUBLISHED} · Version ${METHODOLOGY_VERSION}</p>
    </header>

    <section class="method-section">
      <h2 class="method-section__title">1. Three channels, never silently merged</h2>
      <p>Each channel has its own inputs, its own status and its own sample size. They are displayed separately on every product page.</p>
      <div class="method-grid">
        <article class="method-card">
          <h3>Independent reviewers</h3>
          <p class="method-card__tag">Aggregation of published third-party scores</p>
          <ul>
            <li>Each review score is normalised to 0–100 where a published scale exists.</li>
            <li>Weight = (source reliability ÷ 100)<sup>1.5</sup> × recency decay.</li>
            <li>Recency decay halves weight every ${REVIEWER_RULES.recencyHalfLifeMonths} months, with a floor of 0.15.</li>
            <li>Only one review per source counts: the most recent.</li>
            <li>Reviews older than ${REVIEWER_RULES.maxAgeMonths} months are excluded from the aggregation.</li>
            <li>Disclosed or detected conflicts of interest are excluded.</li>
            <li>Reviews that clearly cover a different product version are excluded.</li>
            <li>Rated status needs ${REVIEWER_RULES.minReviewsForRated} counted reviews from ${REVIEWER_RULES.minDistinctSourcesForRated} distinct sources, with average reliability of at least ${REVIEWER_RULES.minAverageReliabilityForRated}.</li>
          </ul>
        </article>
        <article class="method-card">
          <h3>Community ratings</h3>
          <p class="method-card__tag">Approved reader ratings, 1–10</p>
          <ul>
            <li>Bayesian shrinkage toward the category prior, so small samples stay humble.</li>
            <li>Formula: (${COMMUNITY_RULES.priorWeight} × prior + sum of ratings × 10) ÷ (${COMMUNITY_RULES.priorWeight} + n).</li>
            <li>Rated status needs ${COMMUNITY_RULES.minReviewsForRated} approved ratings.</li>
            <li>Rejected and unapproved reviews never enter the calculation.</li>
            <li>We never label a review “verified purchase” without a purchase verification mechanism.</li>
          </ul>
        </article>
        <article class="method-card">
          <h3>Potato Labs</h3>
          <p class="method-card__tag">Verified testing only</p>
          <ul>
            <li>Only results recorded as internally verified or independently reproduced count.</li>
            <li>Third-party reported, preliminary and failed runs are shown but excluded from the score.</li>
            <li>Dimension results are weighted by the category profile below.</li>
            <li>Each experiment publishes its configuration, method, results and reproduction steps.</li>
          </ul>
        </article>
      </div>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">2. The overall score</h2>
      <p>
        The overall SpudScore is the weighted mean of the channels that carry evidence, renormalised over those channels.
        It is <strong>rated</strong> only when the reviewer channel is rated and at least two channels carry evidence.
        A single channel produces a <strong>provisional</strong> value. No evidence produces <strong>unrated</strong>.
      </p>
      <div class="method-formula">
        <p class="method-formula__line">overall = Σ(channel score × channel weight) ÷ Σ(channel weight), over channels with evidence</p>
        <p class="method-formula__note">Channel weights come from the category profile. Missing channels are dropped and the remaining weights are renormalised — never filled with an assumed value.</p>
      </div>
      <div class="status-explain">
        <div><span class="tag tag--s-rated">rated</span><p>Enough evidence for a verdict. Sample sizes and confidence are still shown.</p></div>
        <div><span class="tag tag--s-provisional">provisional</span><p>Some evidence, not enough for a verdict. Shown for context only.</p></div>
        <div><span class="tag tag--s-unrated">unrated</span><p>Not enough evidence. No number is shown. This describes our evidence, not the product.</p></div>
      </div>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">3. Confidence</h2>
      <p>Confidence is calculated from the amount and diversity of evidence. It is separate from the score: a low-confidence score is not “almost” a rating.</p>
      <div class="table-wrap">
        <table class="data-table data-table--numeric">
          <thead><tr><th scope="col">Factor</th><th scope="col">Effect on confidence</th><th scope="col">Cap</th></tr></thead>
          <tbody>
            <tr><td>Counted independent reviews</td><td>+9 points each</td><td>45</td></tr>
            <tr><td>Distinct sources</td><td>+8 points each</td><td>25</td></tr>
            <tr><td>Average source reliability ≥ 70 / ≥ 55</td><td>+10 / +5 points</td><td>10</td></tr>
            <tr><td>Approved community ratings</td><td>+2 points each</td><td>12</td></tr>
            <tr><td>Verified lab dimensions</td><td>+10 points each</td><td>20</td></tr>
          </tbody>
        </table>
      </div>
      <p class="method-note">
        Tiers: <strong>high</strong> at 70+, <strong>moderate</strong> at 40–69, <strong>low</strong> below 40.
      </p>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">4. Category profiles and weights</h2>
      <p>An AI coding agent is not judged with the criteria of a graphics card. Each category has its own dimensions, weights and channel balance.</p>
      ${profiles.map(
        (profile) => html`<div class="profile-card">
          <div class="profile-card__head">
            <h3 class="profile-card__title">${profile.label}</h3>
            <p class="profile-card__channels">
              <span class="mono">reviewers ${channelPct(profile.channels.reviewer)}</span>
              <span class="mono">community ${channelPct(profile.channels.community)}</span>
              <span class="mono">labs ${channelPct(profile.channels.labs)}</span>
              <span class="mono">community prior ${profile.prior}</span>
            </p>
          </div>
          <div class="table-wrap">
            <table class="data-table data-table--numeric">
              <thead><tr><th scope="col">Dimension</th><th scope="col">Weight</th><th scope="col">What it asks</th></tr></thead>
              <tbody>
                ${profile.dimensions.map(
                  (dimension) => html`<tr><td>${dimension.label}</td><td>${dimension.weight}%</td><td>${dimension.hint ?? '—'}</td></tr>`,
                )}
              </tbody>
            </table>
          </div>
        </div>`,
      )}
    </section>

    <section class="method-section">
      <h2 class="method-section__title">5. Reproducibility, versioning and corrections</h2>
      <ul class="method-list">
        <li>Every calculation produces a stored snapshot containing the channel scores, sample sizes, confidence and method version.</li>
        <li>Inputs are the recorded evidence: review rows with source reliability, community ratings that passed moderation, and verified lab results.</li>
        <li>Scores are recomputed after evidence changes. Old snapshots are retained, so a past rating can be audited.</li>
        <li>A methodology change gets a new version number. Scores are not silently recalculated under a new method without a recorded version.</li>
        <li>Corrections to a product record are logged publicly on the record and on the <a href="/corrections">corrections page</a>.</li>
      </ul>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">6. What the score is not</h2>
      <ul class="method-list">
        <li>It is not a prediction that you will like the product.</li>
        <li>It is not a measure of the maker's conduct. That is the <a href="/rot-index">Rot Index</a>, which is deliberately not a single morality score.</li>
        <li>It is not comparable across categories. Compare scores inside a category.</li>
        <li>It is not influenced by advertising, sponsorship, affiliate links or manufacturer relationships. Where a product was supplied for review, the record says so.</li>
      </ul>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">Change log</h2>
      <ol class="changelog">
        <li>
          <span class="changelog__version mono">v${METHODOLOGY_VERSION}</span>
          <span class="changelog__date">${METHODOLOGY_PUBLISHED}</span>
          <p class="changelog__note">Initial publication. Three channels, category profiles for ${profiles.length} categories, confidence model, hype claim statuses.</p>
        </li>
      </ol>
    </section>

    <div class="notice">
      <h2 class="notice__title">Checked the maths?</h2>
      <p class="notice__body">The scoring engine is covered by automated tests for empty samples, duplicate sources, stale reviews, conflicts of interest, version mismatches and small community samples. If you find a discrepancy, <a href="/corrections">send a correction</a>.</p>
    </div>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: `SpudScore methodology ${METHODOLOGY_VERSION}`,
        description:
          'The published method behind every SpudScore: channel rules, category weights, confidence model, versioning and corrections.',
        path: '/methodology',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'TechArticle',
            headline: 'SpudScore methodology',
            version: METHODOLOGY_VERSION,
            datePublished: METHODOLOGY_PUBLISHED,
          },
        ],
      },
      body,
    ).toString(),
  );
});

interface ClaimCountRow {
  status: ClaimStatus;
  c: number;
}

interface HypeProductRow {
  slug: string;
  name: string;
  total: number;
  checked: number;
  contradicted: number;
}

routes.get('/hype', async (c) => {
  const demo = c.get('demoMode');
  const demoClause = demo ? '' : 'AND p.is_demo = 0';
  const [counts, products] = await Promise.all([
    all<ClaimCountRow>(c.env.DB, 'SELECT status, COUNT(*) AS c FROM claim_checks GROUP BY status'),
    all<HypeProductRow>(
      c.env.DB,
      `SELECT p.slug, p.name, COUNT(cc.id) AS total,
              SUM(CASE WHEN cc.status != 'insufficient_evidence' THEN 1 ELSE 0 END) AS checked,
              SUM(CASE WHEN cc.status = 'contradicted' THEN 1 ELSE 0 END) AS contradicted
       FROM claim_checks cc JOIN products p ON p.id = cc.product_id
       WHERE 1 = 1 ${demoClause}
       GROUP BY p.id ORDER BY total DESC LIMIT 12`,
    ),
  ]);

  const byStatus = new Map<string, number>();
  for (const row of counts) byStatus.set(row.status, Number(row.c));
  const total = [...byStatus.values()].reduce((sum, value) => sum + value, 0);
  const summary = summariseHype(
    counts.flatMap((row) => Array.from({ length: Number(row.c) }, () => ({ status: row.status, measurable: true }))),
  );

  const statusDefinitions: { status: ClaimStatus; label: string; meaning: string }[] = [
    { status: 'supported', label: 'Supported', meaning: 'Independent evidence matches the claim within a stated tolerance.' },
    { status: 'partially_supported', label: 'Partly supported', meaning: 'The claim holds under some conditions, or only part of the claim holds.' },
    { status: 'unsupported', label: 'Unsupported', meaning: 'No evidence found that supports the claim. This is not proof the claim is false.' },
    { status: 'contradicted', label: 'Contradicted', meaning: 'Recorded evidence disagrees with the claim. Conditions are recorded with the evidence.' },
    { status: 'insufficient_evidence', label: 'No evidence yet', meaning: 'Nobody has checked it, or the available evidence cannot test it.' },
  ];

  const body = html`<div class="container page hype-page">
    <nav class="crumbs" aria-label="Breadcrumb">
      <ol><li><a href="/">Home</a></li><li aria-current="page">Claim checks</li></ol>
    </nav>
    <header class="page__header">
      <p class="eyebrow">Deep Fried · method</p>
      <h1 class="page__title">Claim checks: what they promised, what the evidence says</h1>
      <p class="page__lede">
        Marketing copy is recorded word for word, with its source. Each claim is then checked against independent
        evidence and given a transparent status. We publish the record; we do not accuse anyone of fraud.
      </p>
    </header>

    <section class="method-section">
      <h2 class="method-section__title">Claim statuses</h2>
      <div class="status-grid">
        ${statusDefinitions.map(
          (definition) => html`<div class="status-card">
            <p class="status-card__tag">${html`<span class="tag tag--claim tag--c-${definition.status}">${definition.label}</span>`}</p>
            <p class="status-card__meaning">${definition.meaning}</p>
            <p class="status-card__count">${byStatus.get(definition.status) ?? 0} on record</p>
          </div>`,
        )}
      </div>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">How a claim is checked</h2>
      <ol class="method-steps">
        <li><strong>Record the claim.</strong> The exact wording and a link to where the maker published it.</li>
        <li><strong>Decide whether it is testable.</strong> A measurable claim (“4× faster”, “unlimited”) differs from a taste claim (“beautiful”).</li>
        <li><strong>Collect evidence.</strong> Our own verified tests, reproduced results, or a named third party with a method we can inspect.</li>
        <li><strong>Compare conditions.</strong> Hardware, software version, settings and test workload must match the claim's context.</li>
        <li><strong>Assign a status.</strong> Insufficient evidence is a valid, common outcome and is shown as such.</li>
        <li><strong>Keep the trail.</strong> The claim, evidence, date and reviewer note stay attached to the product record.</li>
      </ol>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">What the numbers mean — and do not mean</h2>
      <div class="method-grid">
        <article class="method-card">
          <h3>Coverage</h3>
          <p>${summary.evidenceCoverage}% of ${total} recorded claim${total === 1 ? '' : 's'} currently have an evidence verdict. Claims with no verdict are counted, not ignored.</p>
        </article>
        <article class="method-card">
          <h3>The gap indicator</h3>
          <p>
            Where claims are measurable, a gap figure can be computed from the share of contradicted and unsupported
            claims against supported ones. It is only shown with its coverage and confidence, because a gap from two
            weak checks means nothing. Current confidence: <strong>${summary.confidence}</strong>.
          </p>
        </article>
        <article class="method-card">
          <h3>Limits</h3>
          <ul>
            <li>A single test result is not a universal truth.</li>
            <li>Firmware, drivers and models change; claims are dated.</li>
            <li>Subjective claims are labelled as opinion, not measured.</li>
            <li>Absence of evidence is not evidence of dishonesty.</li>
          </ul>
        </article>
      </div>
    </section>

    <section class="method-section">
      <h2 class="method-section__title">Records with claims</h2>
      ${products.length === 0
        ? emptyState('No claims recorded yet', 'Claim checks appear once editors log a manufacturer claim against a product.')
        : html`<div class="table-wrap">
            <table class="data-table data-table--numeric">
              <thead><tr><th scope="col">Product</th><th scope="col">Claims</th><th scope="col">Checked</th><th scope="col">Contradicted</th></tr></thead>
              <tbody>
                ${products.map(
                  (row) => html`<tr>
                    <td><a href="/product/${row.slug}">${row.name}</a></td>
                    <td>${Number(row.total)}</td>
                    <td>${Number(row.checked)}</td>
                    <td>${Number(row.contradicted)}</td>
                  </tr>`,
                )}
              </tbody>
            </table>
          </div>`}
    </section>

    <p class="evidence-note">
      Claim statuses describe evidence, not intent. Read the <a href="/editorial-policy">editorial policy</a> for how
      allegations and investigations are handled before publication.
    </p>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: 'Claim checks: marketing claims against evidence',
        description:
          'How The Rotten Potato records marketing claims, checks them against independent evidence and publishes transparent claim statuses.',
        path: '/hype',
      },
      body,
    ).toString(),
  );
});
