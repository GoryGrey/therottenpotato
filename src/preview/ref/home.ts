import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, truncate } from '../../lib/html';
import { refShell, readMinutes } from './layout';
import { loadPreview, IMG } from '../shared';
import { LANG, pick } from '../../lib/brand';
import { BRAND } from '../../lib/site';
import { categoryIcon, icon, leadStory, productCard, sectionHead, spudPanel, storyRow, tag } from './parts';
import { activeSeries, seriesBySlug } from '../../lib/series';
import { jsonLdGraph, organizationNode, webSiteNode } from './seo';
import { getArticleHeroes, HERO_KIND_LABELS } from '../../lib/article-media';
import { labChartFor } from '../../lib/lab-visuals';
import { formatDate, DIVISIONS, type DivisionKey } from '../../lib/format';
import type { ArticleRow } from '../../lib/repo';

export const home = new Hono<AppEnv>();

const FEATURES = [
  { icon: 'chip' as const, title: 'Reviews', note: 'What they actually said', href: '/reviews' },
  { icon: 'flask' as const, title: 'Potato Labs', note: 'Our own tests and method', href: '/labs' },
  { icon: 'layers' as const, title: 'Deep Fried', note: 'Longer investigations', href: '/deep-fried' },
  { icon: 'doc' as const, title: 'The Daily Rot', note: 'News with sources', href: '/daily-rot' },
];

home.get('/', async (c) => {
  const demo = c.get('demoMode');
  const db = c.env.DB;
  const data = await loadPreview(db, demo);
  const hero = data.rated[0] ?? data.products[0];

  // One hero per story, from the same provenanced source the article page uses.
  const featured = data.articles.slice(0, 24);
  const heroById = await getArticleHeroes(db, featured.map((article) => article.id));
  const heroFor = new Map(
    featured.flatMap((article) => {
      const hero = heroById.get(article.id);
      return hero ? ([[article.slug, hero]] as const) : [];
    }),
  );
  const withHero = featured.filter((article) => heroFor.get(article.slug));
  const lead = withHero[0] ?? data.articles[0] ?? null;
  const leadHero = lead ? heroFor.get(lead.slug) ?? null : null;
  const stack = data.articles.filter((article) => article.slug !== lead?.slug).slice(0, 2);
  const pictureCards = withHero.filter((article) => article.slug !== lead?.slug).slice(0, 3);

  const topRated = data.rated.slice(0, 4);
  const recent = data.products.filter((p) => p.score_status !== 'rated').slice(0, 3);
  const topLevel = data.categories.filter((category) => !category.parent_slug);

  // A compact rotating feature: one series per day, only from series that
  // actually contain a published story. ?series=slug pins one for a link.
  const runningSeries = await activeSeries(db, demo);
  const dayIndex = Math.floor(Date.now() / 86_400_000);
  const requested = c.req.query('series');
  const featuredSeries = runningSeries.find((entry) => entry.slug === requested) ?? (runningSeries.length > 0 ? runningSeries[dayIndex % runningSeries.length] ?? null : null);
  const otherSeries = runningSeries.filter((entry) => entry.slug !== featuredSeries?.slug).slice(0, 5);

  // Genuine activity only: stored score recalculation times, never page views.
  const moved = [...data.products]
    .filter((product) => Boolean((product as unknown as { score_updated_at?: string | null }).score_updated_at))
    .sort((a, b) =>
      String((b as unknown as { score_updated_at?: string | null }).score_updated_at).localeCompare(
        String((a as unknown as { score_updated_at?: string | null }).score_updated_at),
      ),
    )
    .slice(0, 5);
  const recentArticles = data.articles.slice(0, 5);

  const body = html`
  <section class="rp-hero">
    <div class="rp-hero__glow" aria-hidden="true"></div>
    <div class="rp-wrap rp-hero__inner">
      <div class="rp-hero__copy">
        <p class="rp-hero__kicker">${pick(LANG.heroKicker, 'home')}</p>
        <h1>Your favorite<br />tech company's<br />least favorite<br /><span>website.</span></h1>
        <p class="rp-hero__lede">${pick(LANG.heroLede, 'home')}</p>
        <div class="rp-hero__actions">
          <a class="rp-btn rp-btn--primary" href="/reviews">${pick(LANG.ctaReviews, 'home')} ${icon('arrow')}</a>
          <a class="rp-btn rp-btn--ghost" href="/deep-fried">${pick(LANG.ctaDeepFried, 'home')}</a>
        </div>
        <p class="rp-hero__proof"><b>${data.products.length}</b> product records · <b>${data.rated.length + data.products.filter((p) => p.score_status === 'provisional').length}</b> with a score · <b>0</b> paid scores</p>
      </div>
      <div class="rp-hero__figure">
        <img
          src="${IMG.mascotHero}"
          srcset="${IMG.mascotHero480} 480w, ${IMG.mascotHero640} 640w, ${IMG.mascotHero} 1000w"
          sizes="(max-width: 720px) 70vw, 430px"
          alt="Illustration of the Rotten Potato mascot: a grumpy potato wearing baby-blue headphones and a dark hoodie, arms crossed."
          width="1000" height="1161" fetchpriority="high" decoding="async"
        />
        <p class="rp-hero__stamp"><b>No paid scores</b><span>Every rating comes from published evidence.</span></p>
      </div>
    </div>
  </section>

  <section class="rp-rail" aria-label="Sections">
    <div class="rp-wrap rp-rail__grid">
      ${FEATURES.map(
        (feature) => html`<a class="rp-rail__item" href="${feature.href}">
          ${icon(feature.icon)}
          <span><b>${feature.title}</b><em>${feature.note}</em></span>
        </a>`,
      )}
    </div>
  </section>

  <section class="rp-wrap rp-section">
    ${sectionHead('Fresh out of the Fryer', { href: '/series', link: 'All series' })}
    <div class="rp-latest">
      <div class="rp-latest__cards">
        ${lead
          ? html`${leadStory(lead, {
                minutes: readMinutes(lead.body_md),
                image: leadHero?.url,
                imageKind: leadHero ? HERO_KIND_LABELS[leadHero.kind] : undefined,
                imageCredit: leadHero?.credit ?? null,
              })}
              <div class="rp-latest__stack">
                ${stack.map((article) => storyRow(article, { minutes: readMinutes(article.body_md) }))}
              </div>`
          : html`<div class="rp-emptyband">
              <p class="rp-kicker">The newsroom</p>
              <h3>${pick(LANG.emptyDrafts, 'home-empty')}</h3>
              <p>Drafts arrive with their sources attached. Nothing appears here until a person has read the source and signed it off. We would rather show an empty page than a confident guess.</p>
              <p class="rp-chiprow">
                <a class="rp-tag rp-tag--blue" href="/reviews">Read the reviews</a>
                <a class="rp-tag rp-tag--blue" href="/daily-rot">The Daily Rot</a>
                <a class="rp-tag rp-tag--blue" href="/methodology">How we score</a>
              </p>
            </div>`}
      </div>
      ${hero
        ? spudPanel({
            product: hero,
            bars: [
              { label: 'Independent review score', value: hero.spudscore },
              { label: 'Community reviews', value: null, note: 'No data' },
              { label: 'Potato Labs', value: null, note: 'Not tested' },
            ],
            reviewsLabel: `${hero.review_count ?? 0} independent reviews`,
          })
        : null}
    </div>
    ${pictureCards.length
      ? html`<div class="rp-grid rp-grid--3 rp-fryer-cards">
          ${pictureCards.map((article) => {
            const entry = heroFor.get(article.slug);
            const fit = entry && (entry.kind === 'diagram' || entry.kind === 'chart') ? ' rp-ecard__media--fit' : '';
            return html`<article class="rp-ecard">
              <a class="rp-ecard__media${fit}" href="/article/${article.slug}">
                <img src="${entry?.url ?? ''}" alt="${entry ? HERO_KIND_LABELS[entry.kind] : 'Illustration'} for ${article.title}" width="640" height="420" loading="lazy" decoding="async" />
                <span class="rp-ecard__kind">${entry ? HERO_KIND_LABELS[entry.kind] : 'Illustration'}</span>
              </a>
              <div class="rp-ecard__body">
                <p class="rp-kicker">${DIVISIONS[article.division as DivisionKey]?.name ?? 'News'}</p>
                <h3><a href="/article/${article.slug}">${article.title}</a></h3>
                <p>${truncate(article.dek ?? '', 120)}</p>
                <p class="rp-ecard__meta">${readMinutes(article.body_md)} min read</p>
              </div>
            </article>`;
          })}
        </div>`
      : null}
    <p class="rp-fineprint">${pick(LANG.heroProof, 'home')} Story images are provenanced photographs, original diagrams or labelled illustrations. We do not fake product photos. Items marked <b>Demo</b> are layout fixtures, not real products.</p>
  </section>

  ${featuredSeries
    ? html`<section class="rp-band rp-band--blue rp-series" aria-label="Series">
        <div class="rp-wrap rp-section">
          <div class="rp-series__head">
            <div>
              <p class="rp-kicker">The running series · one of ${runningSeries.length}</p>
              <h2 class="rp-series__title"><a href="/series/${featuredSeries.slug}">${featuredSeries.name}</a></h2>
              <p class="rp-series__tag">${featuredSeries.tagline}</p>
              <p class="rp-series__desc">${featuredSeries.description}</p>
            </div>
            <div class="rp-series__latest">
              <p class="rp-kicker">${featuredSeries.count} ${featuredSeries.count === 1 ? 'story' : 'stories'} so far</p>
              ${featuredSeries.latest
                ? html`<h3><a href="/article/${featuredSeries.latest.slug}">${featuredSeries.latest.title}</a></h3>
                    <p>${truncate(featuredSeries.latest.dek ?? '', 140)}</p>`
                : null}
              <p><a class="rp-btn rp-btn--primary" href="/series/${featuredSeries.slug}">Read ${featuredSeries.name} ${icon('arrow')}</a></p>
            </div>
          </div>
          <p class="rp-series__rule"><b>The rule:</b> ${featuredSeries.evidenceRule}</p>
          ${otherSeries.length
            ? html`<p class="rp-chiprow rp-series__chips">
                <span class="rp-tag rp-tag--muted">Other series with stories:</span>
                ${otherSeries.map((entry) => html`<a class="rp-tag rp-tag--blue" href="/?series=${entry.slug}#series">${entry.name}</a>`)}
                <a class="rp-tag rp-tag--blue" href="/series">All series</a>
              </p>`
            : null}
        </div>
      </section>`
    : null}

  <section class="rp-wrap rp-section">
    ${sectionHead('The ones that earned it', { href: '/reviews', link: 'Every score' })}
    <div class="rp-grid rp-grid--4">
      ${topRated.map((product) => productCard(product))}
    </div>
  </section>

  ${data.experiments.length > 0
    ? html`<section class="rp-wrap rp-section">
        ${sectionHead('On the bench', {
          href: '/labs',
          link: 'Potato Labs',
          note: 'Our own test records. Planned means not run yet; results carry the machine, method and raw log.',
        })}
        <div class="rp-grid rp-grid--3">
          ${data.experiments.slice(0, 3).map((experiment) => {
            const chart = experiment.status !== 'planned' ? labChartFor(experiment.slug) : null;
            return html`<article class="rp-pcard">
              ${chart
                ? html`<a class="rp-pcard__media rp-pcard__media--fit" href="/labs/${experiment.slug}" aria-label="${experiment.title}">
                    <img src="${chart.url}" alt="${chart.alt}" width="1200" height="675" loading="lazy" decoding="async" />
                  </a>`
                : null}
              <div class="rp-pcard__body">
                <p class="rp-kicker">Potato Labs ${tag(experiment.status === 'planned' ? 'Planned' : experiment.status.replace(/_/g, ' '), experiment.status === 'planned' ? 'muted' : 'green')}</p>
                <h3><a href="/labs/${experiment.slug}">${experiment.title}</a></h3>
                ${experiment.question ? html`<p class="rp-pcard__meta">${truncate(experiment.question, 130)}</p>` : null}
                <p class="rp-pcard__foot"><a href="/labs/${experiment.slug}">Open the lab record ${icon('arrow')}</a></p>
              </div>
            </article>`;
          })}
        </div>
      </section>`
    : null}

  <section class="rp-wrap rp-section">
    <div class="rp-twocol">
      <div>
        ${sectionHead('Recently published', { href: '/series', link: 'Every section' })}
        <ul class="rp-list">
          ${recentArticles.map((article) => {
            const rowSeries = (article as unknown as { series?: string | null }).series ?? null;
            const seriesName = rowSeries ? seriesBySlug(rowSeries)?.name ?? null : null;
            return html`<li>
              <a href="/article/${article.slug}">
                <span class="rp-list__main"><b>${article.title}</b><em>${DIVISIONS[article.division as DivisionKey]?.name ?? 'News'}${seriesName ? ` · ${seriesName}` : ''} · ${formatDate(article.published_at ?? article.created_at)}</em></span>
              </a>
            </li>`;
          })}
        </ul>
      </div>
      <div>
        ${sectionHead('What moved on the scoreboard')}
        ${moved.length
          ? html`<ul class="rp-list">
              ${moved.map(
                (product) => html`<li>
                  <a href="/product/${product.slug}">
                    <img src="/img/logo-mark.svg" alt="" width="34" height="34" />
                    <span class="rp-list__main"><b>${product.name}</b><em>Recalculated ${formatDate((product as unknown as { score_updated_at?: string | null }).score_updated_at ?? null)}</em></span>
                    ${tag(product.score_status === 'provisional' ? 'Provisional' : product.score_status === 'rated' ? 'Rated' : 'Unrated', product.score_status === 'provisional' ? 'amber' : 'blue')}
                    <span class="rp-list__score">${product.spudscore == null ? '—' : product.spudscore.toFixed(1)}</span>
                  </a>
                </li>`,
              )}
            </ul>
            <p class="rp-fineprint">Ordered by the time the stored score was last recalculated, not by page views. We do not track you, so we have no view counts to rank.</p>`
          : html`<p class="rp-empty">No score has been recalculated yet.</p>`}
      </div>
    </div>
  </section>

  <section class="rp-wrap rp-section">
    <div class="rp-twocol">
      <div>
        ${sectionHead('Arguments we have already had')}
        <div class="rp-compares">
          ${data.comparisons.map(
            (pair) => html`<a class="rp-compare" href="/compare?a=${pair.a.slug}&b=${pair.b.slug}">
              <span class="rp-compare__label">${pair.label}</span>
              <span class="rp-compare__row">
                <span class="rp-compare__name">${pair.a.name}</span>
                <span class="rp-compare__score">${pair.a.spudscore == null ? '—' : pair.a.spudscore.toFixed(1)}</span>
              </span>
              <span class="rp-compare__row">
                <span class="rp-compare__name">${pair.b.name}</span>
                <span class="rp-compare__score">${pair.b.spudscore == null ? '—' : pair.b.spudscore.toFixed(1)}</span>
              </span>
              <span class="rp-compare__go">Open comparison ${icon('arrow')}</span>
            </a>`,
          )}
        </div>
      </div>
      <div>
        ${sectionHead('New to the scoreboard')}
        <ul class="rp-list">
          ${recent.map(
            (product) => html`<li>
              <a href="/product/${product.slug}">
                <img src="/img/logo-mark.svg" alt="" width="34" height="34" />
                <span class="rp-list__main"><b>${product.name}</b><em>${product.category_name ?? product.category_slug}</em></span>
                ${tag(product.score_status === 'provisional' ? 'Provisional' : 'Rated', product.score_status === 'provisional' ? 'amber' : 'blue')}
                <span class="rp-list__score">${product.spudscore == null ? '—' : product.spudscore.toFixed(1)}</span>
              </a>
            </li>`,
          )}
        </ul>
      </div>
    </div>
  </section>

  <section class="rp-band rp-band--blue">
    <div class="rp-wrap rp-section">
      ${sectionHead('Pick your poison', { href: '/reviews', link: 'Every category' })}
      <div class="rp-grid rp-grid--4 rp-cats">
        ${topLevel.map((category) => {
          const count =
            (data.counts[category.slug] ?? 0) +
            data.categories.filter((child) => child.parent_slug === category.slug).reduce((sum, child) => sum + (data.counts[child.slug] ?? 0), 0);
          return html`<a class="rp-cat" href="/category/${category.slug}">
            <span class="rp-cat__icon">${categoryIcon(category.slug)}</span>
            <b>${category.name}</b>
            <em>${count} product${count === 1 ? '' : 's'} tracked</em>
          </a>`;
        })}
      </div>
    </div>
  </section>

  <section class="rp-wrap rp-section">
    <div class="rp-community">
      <img class="rp-community__mascot" src="${IMG.mascotStanding480}" alt="Illustration of the Rotten Potato mascot with arms crossed" width="480" height="568" loading="lazy" decoding="async" />
      <div>
        <p class="rp-kicker">The Couch Potatoes</p>
        <h2>${pick(LANG.submitReview, 'home-community')}</h2>
        <p>Owner reviews are checked, moderated and kept separate from the publisher score. No stars for sale.</p>
      </div>
      <a class="rp-btn rp-btn--primary" href="/community">Read the community ${icon('arrow')}</a>
    </div>
  </section>`;

  const origin = (c.get('origin') ?? '').replace(/\/$/, '');
  return c.html(
    refShell(
      c,
      {
        title: BRAND.slogan,
        description: BRAND.description,
        bodyClass: 'rp-home',
        canonical: '/',
        jsonLd: jsonLdGraph(organizationNode(origin), webSiteNode(origin)),
      },
      body,
    ).toString(),
  );
});
