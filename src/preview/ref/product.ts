import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, markdown, truncate } from '../../lib/html';
import { all } from '../../lib/db';
import { refShell } from './layout';
import { loadPreviewProduct, money, demoTag, mediaSrc } from '../shared';
import { breadcrumbNav, icon, listText, productRecordInfo, productVisual, spudPanel } from './parts';
import { verdictFor } from '../../lib/brand';
import { formatDate, DIVISIONS, type DivisionKey } from '../../lib/format';
import type { ProductBundle } from '../../lib/repo';
import { breadcrumbNode, jsonLdGraph, organizationNode, productNode } from './seo';

export const product = new Hono<AppEnv>();

function specRows(bundle: { specs: ProductBundle['specs'] }): { label: string; value: string }[] {
  const rows = bundle.specs.map((spec) => ({ label: spec.label, value: spec.value + (spec.unit ? ` ${spec.unit}` : '') }));
  return rows.slice(0, 8);
}

interface SnapshotDetails {
  reviewer?: {
    sampleSize?: number;
    distinctSources?: number;
    averageReliability?: number;
    notes?: string[];
  };
  confidence?: { tier?: string; score?: number; reasons?: string[] };
  channelWeightsUsed?: Record<string, number>;
  notes?: string[];
}

function parseDetails(raw: string | null): SnapshotDetails | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SnapshotDetails) : null;
  } catch {
    return null;
  }
}

interface SnapshotHistoryRow {
  overall: number | null;
  overall_status: string;
  confidence: string;
  sample_size: number;
  methodology_version: string;
  computed_at: string;
  reviewer: number | null;
  community: number | null;
  labs: number | null;
}

function confidenceMeaning(tier: string | null | undefined): string {
  if (tier === 'high') return 'Several independent sources support this result.';
  if (tier === 'moderate') return 'Enough evidence for a result, but a thin spread of sources.';
  return 'Low confidence: treat the result as an early signal, not a settled verdict.';
}

function channelName(key: string): string {
  if (key === 'reviewer') return 'Independent reviews';
  if (key === 'community') return 'Community reviews';
  if (key === 'labs') return 'Potato Labs';
  return key;
}

product.get('/product/:slug', async (c) => {
  const demo = c.get('demoMode');
  const slug = c.req.param('slug');
  const bundle = await loadPreviewProduct(c.env.DB, slug, demo);
  if (!bundle) return c.notFound();
  const p = bundle.product;
  const accepted = bundle.reviews.filter((review) => review.status === 'accepted');
  const counted = accepted.filter((review) => !review.coi_flag && review.score_pct != null);
  const verdict = verdictFor(
    p.spudscore,
    p.score_status === 'rated' || p.score_status === 'provisional' ? p.score_status : 'unrated',
  );
  const details = parseDetails(bundle.snapshot?.details ?? null);
  const history = await all<SnapshotHistoryRow>(
    c.env.DB,
    `SELECT overall, overall_status, confidence, sample_size, methodology_version, computed_at, reviewer, community, labs
       FROM score_snapshots
      WHERE product_id = ? AND (? = 1 OR is_demo = 0)
      ORDER BY computed_at DESC LIMIT 12`,
    [p.id, demo ? 1 : 0],
  );
  const distinctSources = new Set(accepted.map((review) => review.source_name ?? review.publisher).filter(Boolean)).size;
  const origin = (c.get('origin') ?? '').replace(/\/+$/, '');
  const categoryName = p.category_name ?? p.category_slug;
  const mediaUrl = bundle.media ? mediaSrc(bundle.media) : null;
  const recordInfo = productRecordInfo(p.category_slug);
  const compareWith = bundle.alternatives[0] ?? null;
  const crumbs = [
    { name: 'Home', href: '/' },
    { name: categoryName, href: `/category/${p.category_slug}` },
    { name: p.name },
  ];
  const whyNotes = [
    ...(details?.reviewer?.notes ?? []),
    ...(details?.notes ?? []),
    ...(verdict.provisional ? ['This is a provisional score, not a settled verdict.'] : []),
  ].filter((line, index, list) => line.trim().length > 0 && list.indexOf(line) === index);
  const weightEntries = Object.entries(details?.channelWeightsUsed ?? {}).filter(([, value]) => typeof value === 'number');

  const body = html`
  ${breadcrumbNav(crumbs)}

  <article class="rp-wrap rp-product">
    <section class="rp-product__hero">
      <div class="rp-product__media">
        ${productVisual({ name: p.name, media: bundle.media, size: 'hero', eager: true, category: p.category_slug })}
        <p class="rp-photo-note">${bundle.media
          ? `Image: ${bundle.media.attribution ?? bundle.media.license_name ?? 'source recorded in the media library'}.`
          : recordInfo
            ? `${recordInfo.label} record illustration. No authorised logo or screenshot is on file; this panel is generated from the category, not a product screenshot.`
            : 'No licensed photo of this product yet. We will not substitute a generated or borrowed picture.'}</p>
      </div>
      <div class="rp-product__intro">
        <p class="rp-kicker">${categoryName} ${demoTag(p.is_demo)}</p>
        <h1>${p.name}</h1>
        ${p.summary ? html`<p class="rp-product__summary">${p.summary}</p>` : null}
        <div class="rp-product__score ${p.spudscore == null ? 'is-empty' : ''}">
          <span class="rp-product__number">${p.spudscore == null ? '—' : p.spudscore.toFixed(1)}</span>
          <span class="rp-product__scoremeta">
            <b>SpudScore™</b>
            <em>${p.spudscore == null ? verdict.label : `${p.score_status === 'rated' ? 'Rated' : 'Provisional'} · ${p.score_confidence ?? 'low'} confidence`}</em>
            <em>${counted.length} independent review${counted.length === 1 ? '' : 's'} counted</em>
          </span>
        </div>
        <p class="rp-product__verdict"><b>${verdict.label}</b> · ${verdict.line}</p>
        <dl class="rp-facts">
          <div><dt>Price</dt><dd>${money(p)}</dd></div>
          <div><dt>Maker</dt><dd>${p.company_slug ? html`<a class="rp-companylink" href="/company/${p.company_slug}">${p.company_name ?? 'Independent'}</a>` : (p.company_name ?? 'Independent')}</dd></div>
          <div><dt>Released</dt><dd>${p.release_date ?? 'Not recorded'}</dd></div>
          <div><dt>Verdict</dt><dd>${verdict.label}${verdict.provisional ? ' · provisional' : ''}</dd></div>
        </dl>
        <div class="rp-product__actions">
          ${compareWith
            ? html`<a class="rp-btn rp-btn--primary" href="/compare?a=${p.slug}&amp;b=${compareWith.slug}">Compare with ${truncate(compareWith.name, 28)} ${icon('compare')}</a>`
            : null}
          <a class="rp-btn rp-btn--ghost" href="#why">Why this score</a>
          ${p.website ? html`<a class="rp-btn rp-btn--ghost" href="${p.website}" rel="noopener noreferrer nofollow">Official site</a>` : null}
        </div>
      </div>
    </section>

    <div class="rp-product__layout">
      <div class="rp-product__main">
        <section class="rp-block">
          <h2 class="rp-h2">What the evidence supports</h2>
          <p class="rp-lede">${p.description ?? p.summary ?? 'No description is on file for this product yet.'}</p>
          ${bundle.claims.length
            ? html`<ul class="rp-claims">
                ${bundle.claims.slice(0, 4).map(
                  (claim) => html`<li class="rp-claim rp-claim--${claim.status}">
                    ${icon(claim.status === 'supported' ? 'check' : claim.status === 'contradicted' || claim.status === 'unsupported' ? 'cross' : 'potato')}
                    <span><b>${claim.claim}</b><em>${claim.measured ?? claim.evidence ?? 'No measurement recorded'}</em></span>
                  </li>`,
                )}
              </ul>`
            : html`<p class="rp-empty">No marketing claim for this product has been checked yet. When one is, the measurement appears here.</p>`}
          ${(() => {
            const against = [...listText(p.limitations), ...listText(p.known_issues)];
            const best = [...counted].sort((a, b) => (b.score_pct ?? 0) - (a.score_pct ?? 0))[0];
            const bestQuote = best?.excerpt ?? best?.verdict ?? null;
            if (!against.length && !bestQuote) return null;
            return html`<div class="rp-proscons">
              ${best && bestQuote
                ? html`<div class="rp-proscons__col rp-proscons__col--for">
                    <h3>The case for it</h3>
                    <p>“${bestQuote}”</p>
                    <span>${best.source_name ?? best.publisher}, ${best.score_raw == null ? 'no score published' : `${best.score_raw}${best.score_scale ? `/${best.score_scale}` : ''}`}</span>
                  </div>`
                : null}
              ${against.length
                ? html`<div class="rp-proscons__col rp-proscons__col--against">
                    <h3>The case against it</h3>
                    <ul>${against.map((item) => html`<li>${item}</li>`)}</ul>
                    <span>Recorded limitations, not our opinion.</span>
                  </div>`
                : null}
            </div>`;
          })()}
        </section>

        <section class="rp-block" id="why">
          <h2 class="rp-h2">Why this score</h2>
          ${p.spudscore == null
            ? html`<div class="rp-why">
                <div class="rp-why__row"><b>Status:</b><span>Still in the Dirt. No number is shown because the evidence bar is not met.</span></div>
                <div class="rp-why__row"><b>Accepted reviews:</b><span>${accepted.length} on file · ${counted.length} comparable and counted from ${distinctSources} source${distinctSources === 1 ? '' : 's'}</span></div>
                <div class="rp-why__row"><b>What would change it:</b><span>The reviewer channel needs at least 3 comparable independent scored reviews from 3 distinct sources (average reliability 55 or higher) for a rated score. One or two comparable reviews can produce a provisional score. Nothing here is padded to reach that bar.</span></div>
                ${whyNotes.length ? html`<ul class="rp-why__notes">${whyNotes.map((note) => html`<li>${note}</li>`)}</ul>` : null}
              </div>`
            : html`<div class="rp-why">
                <div class="rp-why__row"><b>Status:</b><span>${p.score_status === 'rated' ? 'Rated' : 'Provisional'} · ${p.spudscore.toFixed(1)}/100 · ${p.score_confidence ?? 'low'} confidence. ${confidenceMeaning(p.score_confidence)}</span></div>
                <div class="rp-why__row"><b>Evidence counted:</b><span>${counted.length} independent review${counted.length === 1 ? '' : 's'} from ${distinctSources} distinct source${distinctSources === 1 ? '' : 's'}${accepted.length - counted.length > 0 ? ` · ${accepted.length - counted.length} accepted review${accepted.length - counted.length === 1 ? '' : 's'} not counted` : ''}</span></div>
                ${weightEntries.length
                  ? html`<div class="rp-why__row"><b>Channel weights in method:</b><span>${weightEntries.map(([key, value]) => `${channelName(key)} ${Math.round(value * 100)}%`).join(' · ')}. A channel with no evidence is left out and the remaining weights are normalised, so this score rests on the channels shown below.</span></div>`
                  : null}
                ${bundle.snapshot
                  ? html`<div class="rp-why__row"><b>Record:</b><span>Snapshot computed ${formatDate(bundle.snapshot.computed_at)} with method ${bundle.snapshot.methodology_version} · sample size ${bundle.snapshot.sample_size}</span></div>`
                  : null}
                ${details?.confidence?.reasons && details.confidence.reasons.length
                  ? html`<ul class="rp-why__notes">${details.confidence.reasons.map((reason) => html`<li>${reason}</li>`)}</ul>`
                  : null}
                ${whyNotes.length ? html`<ul class="rp-why__notes">${whyNotes.map((note) => html`<li>${note}</li>`)}</ul>` : null}
                <p class="rp-fineprint">The score never includes a manufacturer's own numbers, reviews that disclose a conflict of interest, or Potato Labs results that have not been verified. Read the <a href="/methodology">full method</a>.</p>
              </div>`}
        </section>

        ${history.length
          ? html`<section class="rp-block">
              <h2 class="rp-h2">Score history</h2>
              <div class="rp-table-wrap" role="region" aria-label="Score history table" tabindex="0">
                <table class="rp-table rp-history">
                  <caption>Stored score snapshots for this product, newest first. Every row can be recomputed from the evidence on file.</caption>
                  <thead><tr><th scope="col">Date</th><th scope="col">Overall</th><th scope="col">Status</th><th scope="col">Confidence</th><th scope="col">Method</th></tr></thead>
                  <tbody>
                    ${history.map(
                      (row) => html`<tr>
                        <th scope="row">${formatDate(row.computed_at)}</th>
                        <td>${row.overall == null ? '—' : row.overall.toFixed(1)}</td>
                        <td>${row.overall_status === 'rated' ? 'Rated' : row.overall_status === 'provisional' ? 'Provisional' : row.overall_status}</td>
                        <td>${row.confidence}</td>
                        <td>${row.methodology_version}</td>
                      </tr>`,
                    )}
                  </tbody>
                </table>
              </div>
            </section>`
          : null}

        <section class="rp-block">
          <h2 class="rp-h2">Key specifications</h2>
          ${bundle.specs.length
            ? html`<div class="rp-table-wrap" role="region" aria-label="Specifications table" tabindex="0"><table class="rp-table"><tbody>
                ${specRows(bundle).map((row) => html`<tr><th scope="row">${row.label}</th><td>${row.value}</td></tr>`)}
              </tbody></table></div>`
            : html`<p class="rp-empty">The maker has not published specifications we can check.</p>`}
          <p class="rp-fineprint">Manufacturer-published values. Not independently tested unless a Potato Labs result is shown.</p>
        </section>

        <section class="rp-block">
          <h2 class="rp-h2">Independent reviews <span class="rp-count">${accepted.length}</span></h2>
          <p class="rp-fineprint">Third-party publisher reviews, aggregated into the reviewer channel. This is not our own testing. ${accepted.length} accepted on file; ${counted.length} counted toward the score; ${accepted.length - counted.length} listed but not counted.</p>
          ${accepted.length
            ? html`<ol class="rp-reviews">
                ${accepted.map((review) => {
                  const linked = /^https?:\/\//i.test(review.url ?? '');
                  const contribution = !review.coi_flag && review.score_pct != null;
                  return html`<li class="rp-review">
                    <div class="rp-review__head">
                      <span class="rp-review__pub">${review.source_name ?? review.publisher}</span>
                      <span class="rp-review__score">${review.score_raw == null ? 'No score' : `${review.score_raw}${review.score_scale ? `/${review.score_scale}` : ''}`}</span>
                    </div>
                    <p class="rp-review__title">${review.title}</p>
                    ${review.excerpt ?? review.verdict
                      ? html`<blockquote>“${truncate((review.excerpt ?? review.verdict) as string, 220)}”</blockquote>`
                      : null}
                    <p class="rp-review__meta">
                      <span>${formatDate(review.published_at)}${review.author ? ` · ${review.author}` : ''}</span>
                      ${contribution
                        ? html`<span class="rp-tag rp-tag--green">Counted${review.score_pct != null ? ` · ${review.score_pct.toFixed(0)}%` : ''}</span>`
                        : html`<span class="rp-tag rp-tag--muted">Not counted</span>`}
                      ${review.coi_flag ? html`<span class="rp-tag rp-tag--amber">Supplied sample: excluded from the score</span>` : null}
                      ${review.version_note ? html`<span class="rp-tag rp-tag--muted">${review.version_note}</span>` : null}
                      ${linked
                        ? html`<a href="${review.url}" rel="noopener noreferrer nofollow">Read at ${review.source_name ?? review.publisher}</a>`
                        : html`<span>Source link not recorded</span>`}
                    </p>
                  </li>`;
                })}
              </ol>`
            : html`<p class="rp-empty">No independent review has been accepted for this product. That is why it has no score, and why we are not inventing one.</p>`}
        </section>

        ${bundle.community.length
          ? html`<section class="rp-block">
              <h2 class="rp-h2">Community reviews <span class="rp-count">${bundle.community.length}</span></h2>
              <p class="rp-fineprint">Written by owners. Moderated, and never counted in the SpudScore unless the community channel reaches its own minimum sample.</p>
              <div class="rp-community-list">
                ${bundle.community.slice(0, 4).map(
                  (row) => html`<article class="rp-copy">
                    <div class="rp-copy__head">
                      <span class="rp-copy__who">${row.display_name ?? 'Owner'} <em>on</em> ${p.name}</span>
                      <span class="rp-copy__rating">${row.rating}/10</span>
                    </div>
                    <h2>${row.title}</h2>
                    <p>${truncate(row.body, 220)}</p>
                    <p class="rp-copy__meta">${row.ownership}${row.usage_period ? ` · ${row.usage_period}` : ''}${row.disclosure ? ` · ${row.disclosure}` : ''}</p>
                  </article>`,
                )}
              </div>
            </section>`
          : null}

        <section class="rp-block" id="labs">
          <h2 class="rp-h2">Potato Labs results ${bundle.benchmarks.length ? html`<span class="rp-count">${bundle.benchmarks.length}</span>` : null}</h2>
          ${bundle.benchmarks.length
            ? html`<div class="rp-table-wrap" role="region" aria-label="Potato Labs results table" tabindex="0">
                <table class="rp-table">
                  <thead><tr><th scope="col">Test</th><th scope="col">Result</th><th scope="col">Verification</th><th scope="col">Recorded</th></tr></thead>
                  <tbody>
                    ${bundle.benchmarks.map(
                      (row) => html`<tr><th scope="row">${row.test_label}</th><td>${row.value}${row.unit ? ` ${row.unit}` : ''}</td><td>${row.verification.replace(/_/g, ' ')}</td><td>${formatDate(row.recorded_at)}</td></tr>`,
                    )}
                  </tbody>
                </table>
              </div>
              <p class="rp-fineprint">${p.evaluation_scope === 'labs_tested' ? html`<b>Tested by Potato Labs on the bench.</b> ` : null}Our own measurements on our own bench, with the machine, method and raw log on file. Potato Labs is a separate evidence channel from third-party review scores and from community ratings. <a href="/labs">More from the bench</a> · <a href="/labs/how-it-works">How results are checked</a></p>`
            : html`<p class="rp-fineprint">No original Potato Labs measurement is on file for this product yet. Third-party review scores are aggregated separately and are never presented as our own testing. <a href="/labs">See the lab desk</a> for tests that have been run.</p>`}
        </section>

        ${bundle.articles.length
          ? html`<section class="rp-block">
              <h2 class="rp-h2">Related coverage</h2>
              <ul class="rp-list">
                ${bundle.articles.map(
                  (article) => html`<li><a href="/article/${article.slug}"><span class="rp-list__main"><b>${article.title}</b><em>${DIVISIONS[article.division as DivisionKey]?.name ?? article.division} · ${formatDate(article.published_at)}</em></span></a></li>`,
                )}
              </ul>
            </section>`
          : null}
      </div>

      <div class="rp-product__side">
        ${spudPanel({
          product: p,
          bars: [
            { label: 'Independent reviews', value: bundle.snapshot?.reviewer ?? null, note: 'No score' },
            { label: 'Community reviews', value: bundle.snapshot?.community ?? null, note: 'No data' },
            { label: 'Potato Labs', value: bundle.snapshot?.labs ?? null, note: bundle.benchmarks.length > 0 ? 'Preliminary only' : 'Not tested' },
          ],
          reviewsLabel: `${counted.length} counted`,
          compact: true,
        })}
        <div class="rp-evidence">
          <h2>Evidence on file</h2>
          <ul>
            <li><b>${accepted.length}</b> accepted review${accepted.length === 1 ? '' : 's'}</li>
            <li><b>${counted.length}</b> counted toward the score</li>
            <li><b>${accepted.filter((review) => review.coi_flag).length}</b> excluded for a disclosed conflict</li>
            <li><b>${bundle.benchmarks.length}</b> Potato Labs measurement${bundle.benchmarks.length === 1 ? '' : 's'}</li>
            <li><b>${bundle.claims.length}</b> claim${bundle.claims.length === 1 ? '' : 's'} checked</li>
            <li><b>${bundle.specs.length}</b> published specification${bundle.specs.length === 1 ? '' : 's'}</li>
          </ul>
          <p class="rp-fineprint">Confidence: <b>${p.score_confidence ?? 'low'}</b>. ${p.spudscore == null ? 'No score is shown.' : 'Confidence measures the evidence behind the number, not how good the product is.'}</p>
          <a href="/methodology">Read the methodology</a>
        </div>
        ${bundle.alternatives.length
          ? html`<div class="rp-alt">
              <h2>Alternatives</h2>
              <ul>
                ${bundle.alternatives.slice(0, 4).map(
                  (alt) => html`<li>
                    <a href="/product/${alt.slug}">${alt.name}</a>
                    <span>${alt.spudscore == null ? 'Unrated' : alt.spudscore.toFixed(1)}</span>
                    <em><a href="/compare?a=${p.slug}&amp;b=${alt.slug}">Compare</a></em>
                  </li>`,
                )}
              </ul>
            </div>`
          : null}
      </div>
    </div>
  </article>`;

  // The Product node carries only facts stored on the record. There is no
  // aggregateRating block: SpudScore is not a customer rating and must not be
  // marked up as one.
  return c.html(
    refShell(
      c,
      {
        title: p.name,
        description:
          p.summary ??
          p.description ??
          `${p.name} product record: evidence status ${p.score_status}, ${counted.length} independent review${counted.length === 1 ? '' : 's'} counted.`,
        canonical: `/product/${p.slug}`,
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          productNode({
            origin,
            slug: p.slug,
            name: p.name,
            summary: p.summary,
            description: p.description,
            categoryName: p.category_name ?? p.category_slug,
            companyName: p.company_name ?? null,
            priceCents: p.price_cents,
            priceCurrency: p.price_currency,
            spudscore: p.spudscore,
            scoreStatus: p.score_status,
            scoreConfidence: p.score_confidence,
            imageUrl: mediaUrl,
          }),
          breadcrumbNode(origin, crumbs),
        ),
      },
      body,
    ).toString(),
  );
});
