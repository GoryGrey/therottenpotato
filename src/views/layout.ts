import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, jsonLd, raw, type RawHtml } from '../lib/html';
import { BRAND, FOOTER_LINKS, LEGAL_LINKS, NAV } from '../lib/site';

export interface PageMeta {
  title: string;
  description?: string;
  /** Canonical path, e.g. /product/raspberry-pi-5 */
  path: string;
  type?: 'website' | 'article' | 'product';
  noindex?: boolean;
  image?: string;
  jsonLd?: unknown[];
  bodyClass?: string;
}

function navLink(href: string, label: string, current: string): RawHtml {
  const active = current === href || (href !== '/' && current.startsWith(href));
  return html`<a class="nav__link ${active ? 'is-active' : ''}" href="${href}" ${active ? raw('aria-current="page"') : null}>${label}</a>`;
}

export function layout(c: Context<AppEnv>, meta: PageMeta, body: unknown): RawHtml {
  const user = c.get('user');
  const demo = c.get('demoMode');
  const csrf = c.get('csrf');
  const origin = c.get('origin');
  const siteName = c.get('siteName') || BRAND.name;
  const siteTagline = c.get('tagline') || BRAND.tagline;
  const canonical = `${origin}${meta.path}`;
  const description = meta.description ?? BRAND.description;
  const ogImage = meta.image ? (meta.image.startsWith('http') ? meta.image : `${origin}${meta.image}`) : `${origin}/og/default.svg`;
  const title = meta.title.includes(siteName) ? meta.title : `${meta.title} · ${siteName}`;
  const searchAction = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteName,
    url: origin,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return html`<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<meta name="description" content="${description}" />
<link rel="canonical" href="${canonical}" />
${meta.noindex ? html`<meta name="robots" content="noindex, nofollow" />` : html`<meta name="robots" content="index, follow, max-image-preview:large" />`}
<meta name="theme-color" content="#111214" />
<meta name="color-scheme" content="dark" />
<meta property="og:site_name" content="${siteName}" />
<meta property="og:title" content="${meta.title}" />
<meta property="og:description" content="${description}" />
<meta property="og:type" content="${meta.type ?? 'website'}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:image" content="${ogImage}" />
<meta property="og:image:alt" content="${BRAND.mascotAlt}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${meta.title}" />
<meta name="twitter:description" content="${description}" />
<meta name="twitter:image" content="${ogImage}" />
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="alternate" type="application/rss+xml" title="${BRAND.name} — all articles" href="/rss.xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/css/tokens.css" />
<link rel="stylesheet" href="/css/base.css" />
<link rel="stylesheet" href="/css/components.css" />
<link rel="stylesheet" href="/css/pages.css" />
<link rel="stylesheet" href="/css/catalog.css" />
<link rel="stylesheet" href="/css/product.css" />
<link rel="stylesheet" href="/css/editorial.css" />
<link rel="stylesheet" href="/css/admin.css" />
<link rel="stylesheet" href="/css/queue.css" />
<script type="application/ld+json">${jsonLd(searchAction)}</script>
${(meta.jsonLd ?? []).map((block) => html`<script type="application/ld+json">${jsonLd(block)}</script>`)}
</head>
<body class="${meta.bodyClass ?? ''}">
<a class="skip-link" href="#main">Skip to content</a>
${demo ? html`<div class="demo-bar" role="status">Demonstration dataset active. Reviews, scores and articles marked <strong>DEMO</strong> are fixtures for development and are excluded from production.</div>` : null}
<div class="masthead">
  <div class="container masthead__inner">
    <span class="masthead__motto">Independent. Evidence first. No paid scores.</span>
    <nav class="masthead__links" aria-label="Secondary">
      <a href="/methodology">Methodology</a>
      <a href="/editorial-policy">Editorial policy</a>
      <a href="/corrections">Corrections</a>
    </nav>
  </div>
</div>
<header class="site-header">
  <div class="container site-header__inner">
    <a class="logo" href="/" aria-label="${siteName} home">
      <img class="logo__mark" src="/img/logo-mark.svg" alt="" width="40" height="40" />
      ${siteName === BRAND.name
        ? html`<span class="logo__text">
            <span class="logo__the">The</span>
            <span class="logo__name">Rotten Potato</span>
          </span>`
        : html`<span class="logo__text"><span class="logo__name">${siteName}</span></span>`}
    </a>
    <form class="search-form search-form--header" action="/search" method="get" role="search">
      <label class="visually-hidden" for="site-search">Search products, reviews and articles</label>
      <input class="search-form__input" id="site-search" type="search" name="q" placeholder="Search products, AI models, reviews…" autocomplete="off" />
      <button class="search-form__button" type="submit">Search</button>
    </form>
    <div class="header-actions">
      <a class="header-actions__link" href="/compare" data-compare-link>Compare<span class="compare-count" data-compare-count hidden>0</span></a>
      ${user
        ? html`<a class="header-actions__link" href="/account">${user.displayName}</a>${user.role !== 'member' ? html`<a class="header-actions__link header-actions__link--admin" href="/admin">Admin</a>` : null}`
        : html`<a class="header-actions__link" href="/login">Sign in</a>`}
    </div>
  </div>
  <nav class="nav" aria-label="Primary">
    <div class="container nav__inner">
      ${NAV.map((item) => navLink(item.href, item.label, meta.path))}
    </div>
  </nav>
</header>
<main id="main" class="site-main">
${body}
</main>
<footer class="site-footer">
  <div class="container site-footer__top">
    <div class="site-footer__brand">
      <img src="/img/logo-mark.svg" alt="" width="52" height="52" />
      <p class="site-footer__name">${siteName}</p>
      <p class="site-footer__tagline">${siteTagline}</p>
      <p class="site-footer__note">No paid scores. No corporate favoritism. No bullshit.</p>
    </div>
    ${Object.entries(FOOTER_LINKS).map(
      ([heading, links]) => html`<div class="site-footer__col">
        <h2 class="site-footer__heading">${heading}</h2>
        <ul class="site-footer__list">
          ${links.map((l) => html`<li><a href="${l.href}">${l.label}</a></li>`)}
        </ul>
      </div>`,
    )}
  </div>
  <div class="container site-footer__bottom">
    <p class="site-footer__legal">© ${new Date().getUTCFullYear()} ${siteName}. Brand and domain pending final legal clearance.</p>
    <p class="site-footer__legal site-footer__legal--links">
      ${LEGAL_LINKS.map((l, i) => html`${i > 0 ? raw(' · ') : null}<a href="${l.href}">${l.label}</a>`)}
    </p>
  </div>
  <div class="container">
    <p class="site-footer__disclaimer">
      The Rotten Potato publishes independent ratings and testing. It does not accept payment for scores. Where a product was supplied by a manufacturer, the product page records that fact. Prices are marked as launch MSRP or verified retail and may be out of date. Nothing here is financial or legal advice.
    </p>
  </div>
</footer>
<input type="hidden" name="_csrf" value="${csrf}" data-csrf />
<script src="/js/app.js" defer></script>
</body>
</html>`;
}

export function simplePage(c: Context<AppEnv>, meta: PageMeta, content: unknown): RawHtml {
  return layout(
    c,
    meta,
    html`<div class="container page">
      <header class="page__header">
        <p class="eyebrow">${meta.title}</p>
        <h1 class="page__title">${meta.title}</h1>
      </header>
      <div class="prose">${content}</div>
    </div>`,
  );
}
