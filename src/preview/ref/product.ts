import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, markdown, truncate } from '../../lib/html';
import { refShell } from './layout';
import { loadPreviewProduct, money, demoTag } from '../shared';
import { icon, listText, productVisual, spudPanel } from './parts';
import { verdictFor } from '../../lib/brand';
import { formatDate } from '../../lib/format';
import type { ProductBundle } from '../../lib/repo';

export const product = new Hono<AppEnv>();

function specRows(bundle: { specs: ProductBundle['specs'] }): { label: string; value: string }[] {
  const rows = bundle.specs.map((spec) => ({ label: spec.label, value: spec.value + (spec.unit ? ` ${spec.unit}` : '') }));
  return rows.slice(0, 8);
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

  const body = html`
  <div class="rp-wrap rp-crumbs">
    <a href="/">Home</a><span>/</span>
    <a href="/category/${p.category_slug}">${p.category_name ?? p.category_slug}</a><span>/</span>
    <b>${p.name}</b>
  </div>

  <article class="rp-wrap rp-product">
    <section class="rp-product__hero">
      <div class="rp-product__media">
        ${productVisual({ name: p.name, media: bundle.media, size: 'hero', eager: true })}
        <p class="rp-photo-note">${bundle.media
          ? `Image: ${bundle.media.attribution ?? bundle.media.license_name ?? 'source recorded in the media library'}.`
          : 'No licensed photo of this product yet. We will not substitute a generated or borrowed picture.'}</p>
      </div>
      <div class="rp-product__intro">
        <p class="rp-kicker">${p.category_name ?? p.category_slug} ${demoTag(p.is_demo)}</p>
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
          <div><dt>Maker</dt><dd>${p.company_name ?? 'Independent'}</dd></div>
          <div><dt>Released</dt><dd>${p.release_date ?? 'Not recorded'}</dd></div>
          <div><dt>Verdict</dt><dd>${verdict.label}${verdict.provisional ? ' · provisional' : ''}</dd></div>
        </dl>
        <div class="rp-product__actions">
          <a class="rp-btn rp-btn--primary" href="/compare?a=${p.slug}&b=${p.category_slug === 'gpus' ? 'nvidia-geforce-rtx-4060' : 'raspberry-pi-5-8gb'}">Compare ${icon('compare')}</a>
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

        <section class="rp-block">
          <h2 class="rp-h2">Key specifications</h2>
          ${bundle.specs.length
            ? html`<div class="rp-table-wrap"><table class="rp-table"><tbody>
                ${specRows(bundle).map((row) => html`<tr><th scope="row">${row.label}</th><td>${row.value}</td></tr>`)}
              </tbody></table></div>`
            : html`<p class="rp-empty">The maker has not published specifications we can check.</p>`}
          <p class="rp-fineprint">Manufacturer-published values. Not independently tested unless a Potato Labs result is shown.</p>
        </section>

        <section class="rp-block">
          <h2 class="rp-h2">Independent reviews <span class="rp-count">${accepted.length}</span></h2>
          ${accepted.length
            ? html`<ol class="rp-reviews">
                ${accepted.map(
                  (review) => html`<li class="rp-review">
                    <div class="rp-review__head">
                      <span class="rp-review__pub">${review.source_name ?? review.publisher}</span>
                      <span class="rp-review__score">${review.score_raw == null ? 'No score' : `${review.score_raw}${review.score_scale ? `/${review.score_scale}` : ''}`}</span>
                    </div>
                    <p class="rp-review__title">${review.title}</p>
                    ${review.excerpt ?? review.verdict
                      ? html`<blockquote>“${truncate((review.excerpt ?? review.verdict) as string, 220)}”</blockquote>`
                      : null}
                    <p class="rp-review__meta">
                      <span>${formatDate(review.published_at)}</span>
                      ${review.coi_flag ? html`<span class="rp-tag rp-tag--amber">Supplied sample: excluded from the score</span>` : null}
                      ${review.version_note ? html`<span class="rp-tag rp-tag--muted">${review.version_note}</span>` : null}
                      <a href="${review.url}" rel="noopener noreferrer nofollow">Read at ${review.source_name ?? review.publisher}</a>
                    </p>
                  </li>`,
                )}
              </ol>`
            : html`<p class="rp-empty">No independent review has been accepted for this product. That is why it has no score, and why we are not inventing one.</p>`}
        </section>

        ${bundle.community.length
          ? html`<section class="rp-block">
              <h2 class="rp-h2">Community reviews <span class="rp-count">${bundle.community.length}</span></h2>
              <p class="rp-fineprint">Written by owners. Moderated, and never counted in the SpudScore.</p>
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

        ${bundle.benchmarks.length
          ? html`<section class="rp-block">
              <h2 class="rp-h2">Potato Labs results <span class="rp-count">${bundle.benchmarks.length}</span></h2>
              <div class="rp-table-wrap">
                <table class="rp-table">
                  <thead><tr><th scope="col">Test</th><th scope="col">Result</th><th scope="col">Verification</th></tr></thead>
                  <tbody>
                    ${bundle.benchmarks.map(
                      (row) => html`<tr><th scope="row">${row.test_label}</th><td>${row.value}${row.unit ? ` ${row.unit}` : ''}</td><td>${row.verification.replace(/_/g, ' ')}</td></tr>`,
                    )}
                  </tbody>
                </table>
              </div>
              <p class="rp-fineprint">Measurements from our own bench only. Scores and tests are never purchased.</p>
            </section>`
          : null}

        ${bundle.articles.length
          ? html`<section class="rp-block">
              <h2 class="rp-h2">Related coverage</h2>
              <ul class="rp-list">
                ${bundle.articles.map(
                  (article) => html`<li><a href="/article/${article.slug}"><span class="rp-list__main"><b>${article.title}</b><em>${article.division}</em></span></a></li>`,
                )}
              </ul>
            </section>`
          : null}
      </div>

      <aside class="rp-product__side">
        ${spudPanel({
          product: p,
          bars: [
            { label: 'Independent reviews', value: bundle.snapshot?.reviewer ?? null, note: 'No score' },
            { label: 'Community reviews', value: bundle.snapshot?.community ?? null, note: 'No data' },
            { label: 'Potato Labs', value: bundle.snapshot?.labs ?? null, note: 'Not tested' },
          ],
          reviewsLabel: `${counted.length} counted`,
          compact: true,
        })}
        <div class="rp-evidence">
          <h2>Evidence on file</h2>
          <ul>
            <li><b>${accepted.length}</b> accepted review${accepted.length === 1 ? '' : 's'}</li>
            <li><b>${accepted.filter((review) => review.coi_flag).length}</b> excluded for a disclosed conflict</li>
            <li><b>${bundle.claims.length}</b> claim${bundle.claims.length === 1 ? '' : 's'} checked</li>
            <li><b>${bundle.specs.length}</b> published specification${bundle.specs.length === 1 ? '' : 's'}</li>
          </ul>
          <a href="/methodology">Read the methodology</a>
        </div>
        ${bundle.alternatives.length
          ? html`<div class="rp-alt">
              <h2>Alternatives</h2>
              <ul>
                ${bundle.alternatives.slice(0, 3).map(
                  (alt) => html`<li>
                    <a href="/product/${alt.slug}">${alt.name}</a>
                    <span>${alt.spudscore == null ? 'Unrated' : alt.spudscore.toFixed(1)}</span>
                  </li>`,
                )}
              </ul>
            </div>`
          : null}
      </aside>
    </div>
  </article>`;

  return c.html(refShell(c, { title: p.name, description: p.summary ?? undefined, bodyClass: 'rp-page' }, body).toString());
});
