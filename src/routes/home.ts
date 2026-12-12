import { Hono } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, raw, type RawHtml } from '../lib/html';
import { layout } from '../views/layout';
import { homeData, categoryCounts, getProductsBySlugs } from '../lib/repo';
import { all } from '../lib/db';
import {
  articleLead,
  articleMini,
  emptyState,
  mediaBlock,
  productRailItem,
  scoreBadge,
  sectionHeader,
} from '../views/components';
import { formatDate, formatNumber } from '../lib/format';
import { profileFor } from '../lib/spudscore';
import type { D1Database } from '../lib/d1';

export const routes = new Hono<AppEnv>();

/** Accepted independent reviews per product, for evidence counts on rails. */
async function evidenceCounts(db: D1Database, demo: boolean): Promise<Map<string, number>> {
  const rows = await all<{ product_id: string; c: number }>(
    db,
    `SELECT r.product_id, COUNT(*) AS c
     FROM reviews r JOIN products p ON p.id = r.product_id
     WHERE r.status = 'accepted' AND (? = 1 OR (r.is_demo = 0 AND p.is_demo = 0))
     GROUP BY r.product_id`,
    [demo ? 1 : 0],
  );
  return new Map(rows.map((row) => [row.product_id, row.c]));
}

/**
 * "Most watched" is only ever real signal: products with the most accepted
 * independent reviews. With no evidence the section says so instead of
 * inventing a trend.
 */
async function trendingProducts(db: D1Database, demo: boolean) {
  const rows = await all<{ slug: string; c: number }>(
    db,
    `SELECT p.slug, COUNT(r.id) AS c
     FROM products p JOIN reviews r ON r.product_id = p.id AND r.status = 'accepted'
     WHERE (? = 1 OR (p.is_demo = 0 AND r.is_demo = 0))
     GROUP BY p.id
     HAVING c > 0
     ORDER BY c DESC, p.updated_at DESC
     LIMIT 5`,
    [demo ? 1 : 0],
  );
  if (rows.length === 0) return [];
  const products = await getProductsBySlugs(db, rows.map((row) => row.slug));
  const order = new Map(rows.map((row, index) => [row.slug, index]));
  return products
    .sort((a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99))
    .map((product) => ({ product, reviews: rows.find((row) => row.slug === product.slug)?.c ?? 0 }));
}

const CATEGORY_SLOT: Record<string, { slot: string; initial: string }> = {
  ai: { slot: 'ai', initial: 'AI' },
  hardware: { slot: 'hardware', initial: 'HW' },
  software: { slot: 'software', initial: 'SW' },
  emerging: { slot: 'emerging', initial: 'ET' },
};

function numbersStrip(stats: { products: number; rated: number; reviews: number; articles: number }): RawHtml {
  const items = [
    { value: stats.products, label: 'Products tracked', note: 'records with a source' },
    { value: stats.rated, label: 'Rated with evidence', note: 'scored, not guessed' },
    { value: stats.reviews, label: 'Independent reviews', note: 'accepted into the ledger' },
    { value: stats.articles, label: 'Editorial pieces', note: 'published after review' },
  ];
  return html`<section class="numbers" aria-label="Platform numbers">
    <div class="container numbers__grid">
      ${items.map(
        (item) => html`<div class="numbers__item">
          <span class="numbers__value">${formatNumber(item.value)}</span>
          <span class="numbers__label">${item.label}</span>
          <span class="numbers__note">${item.note}</span>
        </div>`,
      )}
    </div>
  </section>`;
}

routes.get('/', async (c) => {
  const demo = c.get('demoMode');
  const db = c.env.DB;
  const data = await homeData(db, demo);
  const categoryLookup = new Map(data.categories.map((cat) => [cat.slug, cat]));

  const [evidence, trending, counts] = await Promise.all([
    evidenceCounts(db, demo),
    trendingProducts(db, demo),
    categoryCounts(db, demo),
  ]);

  const lead = data.comparisons[0] ?? data.news[0] ?? null;
  const secondaryNews = data.news.filter((article) => article.id !== lead?.id).slice(0, 4);

  // Popular comparisons are seeded slugs; look the products up once and keep
  // the order the editorial settings give.
  const pairSlugs = Array.from(new Set(data.popularComparisons.flatMap((pair) => [pair.a, pair.b])));
  const pairProducts = pairSlugs.length > 0 ? await getProductsBySlugs(db, pairSlugs) : [];
  const pairLookup = new Map(pairProducts.map((product) => [product.slug, product]));

  const topLevel = data.categories.filter((cat) => !cat.parent_slug);
  const childrenByParent = new Map<string, typeof data.categories>();
  for (const cat of data.categories) {
    if (!cat.parent_slug) continue;
    const bucket = childrenByParent.get(cat.parent_slug) ?? [];
    bucket.push(cat);
    childrenByParent.set(cat.parent_slug, bucket);
  }

  const quickLinks = [
    { label: 'AI coding agents', href: '/category/ai-coding-agents' },
    { label: 'AI subscriptions', href: '/category/ai-subscriptions' },
    { label: 'Local models', href: '/category/local-ai-models' },
    { label: 'Mini PCs', href: '/category/mini-pcs' },
    { label: 'Single-board computers', href: '/category/single-board-computers' },
    { label: 'Homelab software', href: '/category/homelab-software' },
  ];

  const body = html`
  <section class="front">
    <div class="container front__grid">
      <div class="front__lead">
        <p class="front__kicker"><span>Independent technology intelligence</span><span>No paid scores</span></p>
        <h1 class="front__title">Know what a product is <em>actually</em> worth before you pay for it.</h1>
        <p class="front__standfirst">
          Ratings built from independent reviews, reproducible tests and reader experience — with the evidence shown
          and the marketing claims checked against it. Where the evidence is thin, we say so.
        </p>
        <form class="search-form search-form--hero" action="/search" method="get" role="search">
          <label class="visually-hidden" for="hero-search">Search the product database</label>
          <input class="search-form__input" id="hero-search" type="search" name="q" placeholder="Try “RTX 4060”, “Claude Code”, “Raspberry Pi 5”…" />
          <button class="search-form__button" type="submit">Dig in</button>
        </form>
        <ul class="quicklinks" aria-label="Popular categories">
          ${quickLinks.map((l) => html`<li><a href="${l.href}">${l.label}</a></li>`)}
        </ul>
        <div class="front__desk">
          ${mediaBlock({
            slot: 'mascot',
            alt: 'The Rotten Potato mascot at the editorial desk',
            initial: 'RP',
            ratio: 'square',
            className: 'media--avatar',
          })}
          <div class="front__desk-text">
            <p class="front__desk-title">The desk</p>
            <p class="front__desk-caption">
              A grumpy potato with headphones, reading the footnotes so you do not have to. Every score links to the
              sources behind it.
            </p>
            <p class="front__desk-links">
              <a href="/methodology">How a SpudScore is built</a> · <a href="/editorial-policy">Editorial policy</a>
            </p>
          </div>
        </div>
      </div>

      <aside class="ledger" aria-labelledby="ledger-title">
        <div class="ledger__head">
          <h2 class="ledger__title" id="ledger-title">The Ledger</h2>
          <span class="ledger__note">Latest rating changes</span>
        </div>
        ${data.latestRated.length === 0
          ? emptyState('No ratings yet', 'Products appear here when evidence reaches the published threshold.', {
              href: '/methodology',
              label: 'How ratings are earned',
            })
          : html`<div class="ledger__rows">
              ${data.latestRated.slice(0, 6).map(
                (p) => html`<a class="ledger-row" href="/product/${p.slug}">
                  <span class="ledger-row__score">${scoreBadge(p.spudscore, p.score_status, { size: 'sm' })}</span>
                  <span class="ledger-row__main">
                    <span class="ledger-row__name">${p.name}</span>
                    <span class="ledger-row__meta">${p.company_name ?? 'Unknown maker'}</span>
                  </span>
                  <span class="ledger-row__arrow" aria-hidden="true">→</span>
                </a>`,
              )}
            </div>`}
        <div class="ledger__foot">
          <a href="/products?sort=recent">All recent rating changes</a>
          <span class="ledger__method">
            ${data.latestRated.some((p) => p.score_status === 'provisional')
              ? 'Provisional scores are labelled until the evidence threshold is met.'
              : 'A rating needs at least three independent sources.'}
          </span>
        </div>
      </aside>
    </div>
  </section>

  ${numbersStrip(data.stats)}

  <section class="container section">
    ${sectionHeader('Recently rated', {
      href: '/products?sort=recent',
      linkText: 'Every rating change',
      note: 'Newest scores first. Provisional means the evidence is not yet enough for a verdict.',
    })}
    ${data.latestRated.length === 0
      ? emptyState(
          'No product has earned a score yet',
          'Evidence collection is running. Until three independent reviews exist for a product, it stays unrated — and that is the honest state.',
          { href: '/products', label: 'See what is tracked' },
        )
      : html`<div class="rail" role="list">
          ${data.latestRated.map(
            (p) => html`<div role="listitem" class="rail__item">
              ${productRailItem(p, {
                evidence: evidence.get(p.id) ?? 0,
                category: categoryLookup.get(p.category_slug)?.name ?? p.category_slug,
                demo: p.is_demo === 1,
              })}
            </div>`,
          )}
        </div>`}
  </section>

  <section class="container section">
    <div class="section__split section__split--editorial">
      <div class="section__main">
        ${sectionHeader('Latest from the divisions', {
          href: '/daily-rot',
          linkText: 'All stories',
          note: 'Reporters do not write the scores.',
        })}
        ${lead
          ? articleLead(lead)
          : emptyState(
              'Nothing published yet',
              'Editorial publishing is enabled and reviewed by a human. The first verified stories will appear here.',
              { href: '/editorial-policy', label: 'Read the editorial policy' },
            )}
        ${secondaryNews.length > 0
          ? html`<div class="story-list">
              ${secondaryNews.map((a) => articleMini(a))}
            </div>`
          : null}
      </div>
      <aside class="section__aside">
        ${sectionHeader('Deep Fried', { href: '/deep-fried', linkText: 'Investigations' })}
        ${data.investigations.length === 0
          ? html`<div class="callout">
              <p class="callout__title">Nothing published yet</p>
              <p class="callout__body">
                Investigations are held to a higher evidence bar. They publish only after an editor signs off the
                sourcing.
              </p>
            </div>`
          : html`<div class="stack stack--tight">
              ${data.investigations.map(
                (a) => html`<article class="aside-story">
                  <h3><a href="/article/${a.slug}">${a.title}</a></h3>
                  <p class="aside-story__meta">${formatDate(a.published_at)}</p>
                </article>`,
              )}
            </div>`}
        <div class="callout callout--stark">
          <p class="callout__title">The Rot Index</p>
          <p class="callout__body">
            Documented privacy, policy and accountability records for the companies behind the products.
          </p>
          <a class="callout__link" href="/rot-index">Browse company records →</a>
        </div>
      </aside>
    </div>
  </section>

  <section class="container section">
    <div class="section--two section--two--top">
      <div class="panel">
        ${sectionHeader('Most watched', { href: '/products?sort=score', linkText: 'Full index' })}
        ${trending.length === 0
          ? emptyState(
              'No reading signal yet',
              'This rail is ordered by accepted independent reviews. With none logged, it stays empty rather than showing a made-up trend.',
              { href: '/review-process', label: 'How reviews get accepted' },
            )
          : html`<ol class="watch-list">
              ${trending.map(
                (item, index) => html`<li class="watch-list__item">
                  <span class="watch-list__rank">${String(index + 1).padStart(2, '0')}</span>
                  <span class="watch-list__main">
                    <a class="watch-list__name" href="/product/${item.product.slug}">${item.product.name}</a>
                    <span class="watch-list__meta">${item.product.company_name ?? 'Unknown maker'} · ${item.product.category_name ?? item.product.category_slug}</span>
                  </span>
                  <span class="watch-list__evidence">${item.reviews} review${item.reviews === 1 ? '' : 's'}</span>
                  <span class="watch-list__score">${scoreBadge(item.product.spudscore, item.product.score_status, { size: 'sm' })}</span>
                </li>`,
              )}
            </ol>`}
      </div>
      <div class="panel">
        ${sectionHeader('Popular comparisons', { href: '/compare', linkText: 'Build one' })}
        ${data.popularComparisons.length === 0
          ? emptyState('No comparisons configured', 'Editorial picks for common buying decisions appear here.', {
              href: '/compare',
              label: 'Compare two products',
            })
          : html`<div class="pair-grid">
              ${data.popularComparisons.slice(0, 4).map((pair) => {
                const left = pairLookup.get(pair.a);
                const right = pairLookup.get(pair.b);
                return html`<a class="pair" href="/compare?products=${pair.a},${pair.b}">
                  <span class="pair__label">${pair.label}</span>
                  <span class="pair__row">
                    <span class="pair__side">
                      <span class="pair__name">${left?.name ?? pair.a}</span>
                      <span class="pair__state">${left ? (left.score_status === 'unrated' ? 'Unrated' : `${left.spudscore?.toFixed(1)} · ${left.score_status}`) : 'No record'}</span>
                    </span>
                    <span class="pair__vs" aria-hidden="true">vs</span>
                    <span class="pair__side">
                      <span class="pair__name">${right?.name ?? pair.b}</span>
                      <span class="pair__state">${right ? (right.score_status === 'unrated' ? 'Unrated' : `${right.spudscore?.toFixed(1)} · ${right.score_status}`) : 'No record'}</span>
                    </span>
                  </span>
                  <span class="pair__go">Open comparison →</span>
                </a>`;
              })}
            </div>`}
      </div>
    </div>
  </section>

  <section class="container section">
    ${sectionHeader('Browse by category', { href: '/categories', linkText: 'All categories' })}
    <div class="cat-grid cat-grid--editorial">
      ${topLevel.map((cat) => {
        const children = childrenByParent.get(cat.slug) ?? [];
        const count =
          (counts[cat.slug] ?? 0) + children.reduce((sum, child) => sum + (counts[child.slug] ?? 0), 0);
        const slot = CATEGORY_SLOT[cat.slug] ?? { slot: 'lead', initial: cat.name.slice(0, 2).toUpperCase() };
        return html`<article class="cat-tile">
          <a class="cat-tile__link" href="/category/${cat.slug}">
            ${mediaBlock({
              slot: slot.slot,
              alt: `${cat.name} illustration`,
              initial: slot.initial,
              ratio: 'wide',
              className: 'media--tile',
            })}
            <span class="cat-tile__body">
              <span class="cat-tile__name">${cat.name}</span>
              <span class="cat-tile__count">${formatNumber(count)} record${count === 1 ? '' : 's'}</span>
              <span class="cat-tile__children">
                ${children.slice(0, 3).map((child) => child.name).join(' · ')}
              </span>
              <span class="cat-tile__go">Browse ${profileFor(cat.scoring_profile).dimensions.length} scoring dimensions →</span>
            </span>
          </a>
        </article>`;
      })}
    </div>
  </section>

  <section class="container section">
    <div class="section--two section--two--top">
      <div class="panel">
        ${sectionHeader('Fresh out of the lab', { href: '/labs', linkText: 'Potato Labs' })}
        ${data.experiments.length === 0
          ? html`<p class="muted">
              No experiments published yet. Potato Labs records include the method, configuration, results and how to
              reproduce them.
            </p>`
          : html`<ul class="lab-list">
              ${data.experiments.map(
                (e) => html`<li class="lab-list__item">
                  <p class="lab-list__kicker">${e.status === 'planned' ? 'Planned' : e.verification === 'internal_verified' ? 'Verified in house' : e.verification.split('_').join(' ')} · ${formatDate(e.experiment_date ?? e.created_at)}</p>
                  <h3 class="lab-list__title"><a href="/labs/${e.slug}">${e.title}</a></h3>
                  ${e.question ? html`<p class="lab-list__q">${e.question}</p>` : null}
                </li>`,
              )}
            </ul>`}
      </div>
      <div class="panel">
        ${sectionHeader('Newest records', { href: '/products?sort=newest', linkText: 'All new' })}
        <div class="ledger__rows ledger__rows--plain">
          ${data.newest.map(
            (p) => html`<a class="ledger-row ledger-row--plain" href="/product/${p.slug}">
              <span class="ledger-row__main">
                <span class="ledger-row__name">${p.name}</span>
                <span class="ledger-row__meta">${p.company_name ?? 'Unknown maker'} · ${p.release_date ? formatDate(p.release_date) : 'Release date unknown'}</span>
              </span>
              <span class="ledger-row__status">${p.score_status === 'unrated' ? 'Unrated' : p.score_status}</span>
            </a>`,
          )}
        </div>
      </div>
    </div>
  </section>

  <section class="container section">
    <div class="notice notice--evidence">
      <h2 class="notice__title">What this site will not do</h2>
      <p class="notice__lede">
        The rating is not for sale. The evidence threshold is published, and a product without enough of it stays
        unrated.
      </p>
      <ul class="notice__list">
        <li>It will not sell a score, or accept payment to change one.</li>
        <li>It will not give a product a rating without enough independent evidence.</li>
        <li>It will not claim our lab tested something it did not test.</li>
        <li>It will not publish a claim as fact without a source you can check.</li>
      </ul>
      <p class="notice__foot"><a href="/editorial-policy">Editorial policy</a> · <a href="/methodology">SpudScore methodology</a> · <a href="/corrections">Corrections log</a></p>
    </div>
  </section>
  `;

  return c.html(
    layout(
      c,
      {
        title: 'The Rotten Potato — independent product ratings, testing and investigations',
        description:
          'Evidence-backed ratings for AI tools, hardware and software. Independent reviews, reproducible tests and checked marketing claims.',
        path: '/',
      },
      body,
    ).toString(),
  );
});
