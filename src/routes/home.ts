import { Hono } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, raw } from '../lib/html';
import { layout } from '../views/layout';
import { homeData } from '../lib/repo';
import {
  articleItem,
  emptyState,
  productRowItem,
  scoreBadge,
  sectionHeader,
  statusTag,
} from '../views/components';
import { formatDate, formatNumber } from '../lib/format';
import { profileFor } from '../lib/spudscore';

export const routes = new Hono<AppEnv>();

routes.get('/', async (c) => {
  const demo = c.get('demoMode');
  const data = await homeData(c.env.DB, demo);
  const featured = data.comparisons[0] ?? null;
  const categoryLookup = new Map(data.categories.map((cat) => [cat.slug, cat]));

  const quickLinks = [
    { label: 'AI coding agents', href: '/category/ai-coding-agents' },
    { label: 'AI subscriptions', href: '/category/ai-subscriptions' },
    { label: 'Local AI models', href: '/category/local-ai-models' },
    { label: 'Mini PCs', href: '/category/mini-pcs' },
    { label: 'Single-board computers', href: '/category/single-board-computers' },
    { label: 'Homelab software', href: '/category/homelab-software' },
  ];

  const body = html`
  <section class="front">
    <div class="container front__grid">
      <div class="front__lead">
        <p class="eyebrow">Independent technology intelligence</p>
        <h1 class="front__title">Know what a product is <em>actually</em> worth before you pay for it.</h1>
        <p class="front__lede">
          Ratings built from independent reviews, reproducible tests and reader experience — with the evidence shown,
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
        <dl class="front__stats">
          <div><dt>Products tracked</dt><dd>${formatNumber(data.stats.products)}</dd></div>
          <div><dt>Rated with sufficient evidence</dt><dd>${formatNumber(data.stats.rated)}</dd></div>
          <div><dt>Independent reviews logged</dt><dd>${formatNumber(data.stats.reviews)}</dd></div>
        </dl>
      </div>
      <aside class="ledger" aria-labelledby="ledger-title">
        <div class="ledger__head">
          <h2 class="ledger__title" id="ledger-title">The Ledger</h2>
          <span class="ledger__note">Latest rating changes</span>
        </div>
        ${data.latestRated.length === 0
          ? emptyState('No ratings yet', 'Products appear here when evidence reaches the published threshold.')
          : html`<div class="ledger__rows">
              ${data.latestRated.map(
                (p) => html`<a class="ledger-row" href="/product/${p.slug}">
                  <span class="ledger-row__score">${scoreBadge(p.spudscore, p.score_status, { size: 'sm' })}</span>
                  <span class="ledger-row__main">
                    <span class="ledger-row__name">${p.name}</span>
                    <span class="ledger-row__meta">${p.company_name ?? 'Unknown maker'} · ${p.category_name ?? p.category_slug}</span>
                  </span>
                  <span class="ledger-row__arrow" aria-hidden="true">→</span>
                </a>`,
              )}
            </div>`}
        <div class="ledger__foot">
          <a href="/products?sort=recent">All recent rating changes</a>
          <span class="ledger__method">${data.latestRated.some((p) => p.score_status === 'provisional') ? 'Provisional scores are marked.' : 'Scores need at least three independent sources.'}</span>
        </div>
      </aside>
    </div>
  </section>

  <section class="band band--tight">
    <div class="container">
      <div class="band__inner">
        <div class="band__text">
          <h2 class="band__title">How a SpudScore is built</h2>
          <p class="band__body">
            Three separate channels: independent reviewer aggregation, community ratings, and Potato Labs testing.
            They are never silently blended, and a score needs enough evidence to earn the word “rated”.
          </p>
        </div>
        <img class="band__mascot" src="/img/mascot-mark.svg" alt="The Rotten Potato mascot" width="88" height="88" />
        <p class="band__cta"><a class="btn btn--ghost" href="/methodology">Read the methodology</a></p>
      </div>
    </div>
  </section>

  <section class="container section">
    <div class="section__split">
      <div class="section__main">
        ${sectionHeader('The Daily Rot', { href: '/daily-rot', linkText: 'All news', note: 'What happened, with the press release stripped out.' })}
        ${data.news.length === 0
          ? emptyState('No news published yet', 'Editorial publishing is enabled. The first verified stories will appear here.')
          : html`<div class="stack">${data.news.slice(0, 4).map((a) => articleItem(a))}</div>`}
        ${featured
          ? html`<div class="feature">
              <p class="kicker kicker--labs">Featured</p>
              <h3 class="feature__title"><a href="/article/${featured.slug}">${featured.title}</a></h3>
              <p class="feature__dek">${featured.dek}</p>
              <p class="feature__meta">${featured.author_name} · ${formatDate(featured.published_at)}</p>
            </div>`
          : null}
      </div>
      <aside class="section__aside">
        ${sectionHeader('Deep Fried', { href: '/deep-fried', linkText: 'Investigations' })}
        ${data.investigations.length === 0
          ? html`<div class="callout">
              <p class="callout__title">Nothing published yet</p>
              <p class="callout__body">Investigations are held to a higher evidence bar. They publish only after an editor signs off the sourcing.</p>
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
          <p class="callout__body">Documented privacy, policy and accountability records for the companies behind the products.</p>
          <a class="callout__link" href="/rot-index">Browse company records →</a>
        </div>
      </aside>
    </div>
  </section>

  <section class="container section">
    ${sectionHeader('Top rated right now', { href: '/products?sort=score', linkText: 'Full ranking', note: 'Only products that meet the evidence threshold carry a rating.' })}
    ${data.topRated.length === 0
      ? emptyState(
          'No product has earned a rating yet',
          'That is deliberate. The Rotten Potato does not invent scores to fill a homepage. Ratings appear when independent evidence exists.',
          { href: '/methodology', label: 'How ratings are earned' },
        )
      : html`<div class="grid grid--products">
          ${data.topRated.map(
            (p) => html`<article class="product-card">
              <div class="product-card__head">
                ${scoreBadge(p.spudscore, p.score_status, { size: 'md', confidence: p.score_confidence })}
                ${statusTag(p.status)}
              </div>
              <h3 class="product-card__title"><a href="/product/${p.slug}">${p.name}</a></h3>
              <p class="product-card__meta">${p.company_name ?? 'Unknown maker'} · ${categoryLookup.get(p.category_slug)?.name ?? p.category_slug}</p>
              <p class="product-card__summary">${p.summary ?? ''}</p>
              <p class="product-card__foot">
                <span class="mono">${p.price_cents === null ? 'Price not verified' : ''}</span>
                <a class="product-card__link" href="/product/${p.slug}">Open record</a>
              </p>
            </article>`,
          )}
        </div>`}
  </section>

  <section class="container section section--two">
    <div class="panel">
      ${sectionHeader('Fresh out of the lab', { href: '/labs', linkText: 'Potato Labs' })}
      ${data.experiments.length === 0
        ? html`<p class="muted">No experiments published yet. Potato Labs records include method, configuration, results and how to reproduce them.</p>`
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
  </section>

  ${data.popularComparisons.length > 0
    ? html`<section class="container section">
        ${sectionHeader('Popular comparisons', { href: '/compare', linkText: 'Build a comparison' })}
        <div class="compare-links">
          ${data.popularComparisons.map(
            (pair) => html`<a class="compare-links__item" href="/compare?products=${pair.a},${pair.b}">
              <span class="compare-links__label">${pair.label}</span>
              <span class="compare-links__go">Compare →</span>
            </a>`,
          )}
        </div>
      </section>`
    : null}

  <section class="container section">
    ${sectionHeader('Browse by category', { href: '/categories', linkText: 'All categories' })}
    <div class="cat-grid">
      ${data.categories
        .filter((cat) => !cat.parent_slug)
        .map(
          (cat) => html`<a class="cat-card" href="/category/${cat.slug}">
            <span class="cat-card__name">${cat.name}</span>
            <span class="cat-card__profile">${profileFor(cat.scoring_profile).dimensions.length} scoring dimensions</span>
            <span class="cat-card__go">→</span>
          </a>`,
        )}
    </div>
  </section>

  <section class="container section">
    <div class="notice notice--evidence">
      <h2 class="notice__title">What this site will not do</h2>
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
