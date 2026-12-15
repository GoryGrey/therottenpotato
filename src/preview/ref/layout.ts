import type { Context } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, jsonLd, type RawHtml } from '../../lib/html';
import { NEWSLETTER } from '../../lib/newsletter';
import { newsletterCollectionEnabled } from '../../lib/newsletter-provider';
import { BRAND } from '../../lib/site';
import { BRAND_IDENTITY, LANG, pick } from '../../lib/brand';

/** Shell for the public site. This is the canonical design. */

/**
 * The lockup carries a short line in the header, where space is tight, and the
 * official slogan in the footer. The full slogan still appears once per page,
 * so the shorter header line is not a second slogan.
 */
function brandLockup(tag: string = BRAND.shortSlogan): RawHtml {
  return html`<a class="brand" href="/" aria-label="${BRAND.name} home">
    <img class="brand__mark" src="/img/logo-mark.svg" alt="" width="56" height="56" />
    <span class="brand__text">
      <span class="brand__the">The</span>
      <span class="brand__name">Rotten Potato<span class="brand__dot">.</span></span>
      <span class="brand__tag">${tag}</span>
    </span>
  </a>`;
}

export interface RefMeta {
  title: string;
  description?: string;
  active?: 'reviews' | 'research' | 'labs' | 'daily' | 'deep' | 'fresh' | 'about' | 'community';
  bodyClass?: string;
  /** Keep a utility page out of search indexes (search results, account pages). */
  noindex?: boolean;
  /** Canonical path, e.g. /article/my-story. Defaults to the request path. */
  canonical?: string;
  /** Open Graph type. */
  type?: 'website' | 'article';
  /** Absolute or root-relative share image. */
  image?: string;
  published?: string | null;
  modified?: string | null;
  /** Article section, for og:article:section. */
  section?: string;
  /** Article tags/series names, for og:article:tag. */
  tags?: string[];
  /** Alt text for the share image. */
  imageAlt?: string;
  /** Structured data block for this page, when one is useful. */
  jsonLd?: unknown;
}

/**
 * Navigation. The label stays plain so nobody has to decode a joke to find the
 * reviews. The description is the place for personality, and it shows on hover
 * and to screen readers through the title.
 */
const NAV = [
  { key: 'reviews', href: '/reviews', label: 'Reviews', note: 'Scores, and the evidence behind them' },
  { key: 'daily', href: '/daily-rot', label: 'The Daily Rot', note: 'Tech news with a primary source attached' },
  { key: 'deep', href: '/deep-fried', label: 'Deep Fried', note: 'Longer investigations into the claims' },
  { key: 'fresh', href: '/fresh-spuds', label: 'Fresh Spuds', note: 'Small projects worth a look' },
  { key: 'labs', href: '/labs', label: 'Potato Labs', note: 'Method first, numbers second' },
] as const;

export function refShell(c: Context<AppEnv>, meta: RefMeta, body: RawHtml): RawHtml {
  const user = c.get('user');
  const demo = c.get('demoMode');
  const canEdit = user?.role === 'owner' || user?.role === 'editor' || user?.role === 'moderator';
  const origin = String(c.get('origin') ?? '').replace(/\/$/, '');
  const canonicalPath = meta.canonical ?? c.req.path;
  const canonicalUrl = origin + canonicalPath;
  const pageTitle = meta.title + ' · ' + BRAND.name;
  const pageDescription = meta.description ?? BRAND.description;
  const shareImage = meta.image ? (meta.image.startsWith('http') ? meta.image : origin + meta.image) : origin + '/og/default.svg';
  const shareAlt = meta.imageAlt ?? `${meta.title} · ${BRAND.name}`;
  const headMeta = html`<link rel="canonical" href="${canonicalUrl}" />
<link rel="alternate" type="application/rss+xml" title="${BRAND.name} articles" href="/rss.xml" />
<meta property="og:site_name" content="${BRAND.name}" />
<meta property="og:locale" content="en_GB" />
<meta property="og:type" content="${meta.type ?? 'website'}" />
<meta property="og:title" content="${pageTitle}" />
<meta property="og:description" content="${pageDescription}" />
<meta property="og:url" content="${canonicalUrl}" />
<meta property="og:image" content="${shareImage}" />
<meta property="og:image:alt" content="${shareAlt}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${pageTitle}" />
<meta name="twitter:description" content="${pageDescription}" />
<meta name="twitter:image" content="${shareImage}" />
<meta name="twitter:image:alt" content="${shareAlt}" />
${meta.type === 'article' && meta.published ? html`<meta property="article:published_time" content="${meta.published}" />` : null}
${meta.type === 'article' && meta.modified ? html`<meta property="article:modified_time" content="${meta.modified}" />` : null}
${meta.type === 'article' && meta.section ? html`<meta property="article:section" content="${meta.section}" />` : null}
${meta.type === 'article' && meta.tags
  ? meta.tags.map((tagName) => html`<meta property="article:tag" content="${tagName}" />`)
  : null}
${meta.jsonLd ? html`<script type="application/ld+json">${jsonLd(meta.jsonLd)}</script>` : null}`;
  return html`<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="${meta.noindex ? 'noindex, follow' : 'index, follow'}" />
<title>${meta.title} · ${BRAND.name}</title>
<meta name="description" content="${meta.description ?? BRAND.description}" />
<meta name="theme-color" content="#111214" />
${headMeta}
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
<link rel="preload" href="/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/archivo-latin-italic.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/css/ref.css" />
</head>
<body class="rp ${meta.bodyClass ?? ''}">
<a class="rp-skip" href="#main">Skip to content</a>
${demo ? html`<p class="rp-demo">Demonstration data is active. Items marked <b>Demo</b> are fixtures and do not describe real products or events.</p>` : null}
<header class="rp-header">
  <div class="rp-wrap rp-header__inner">
    ${brandLockup()}
    <nav class="rp-nav" aria-label="Primary">
      ${NAV.map(
        (item) => html`<a class="rp-nav__link ${meta.active === item.key ? 'is-active' : ''}" href="${item.href}" title="${item.note}"${meta.active === item.key ? html` aria-current="page"` : null}>${item.label}</a>`,
      )}
    </nav>
    <div class="rp-header__tools">
      <a class="rp-icon-btn" href="/search" aria-label="Search">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" stroke-linecap="round" /></svg>
      </a>
      <details class="rp-menu">
        <summary class="rp-icon-btn" aria-label="Open menu">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round" /></svg>
        </summary>
        <nav class="rp-menu__panel" aria-label="Sections">
          ${NAV.map((item) => html`<a href="${item.href}" title="${item.note}"${meta.active === item.key ? html` aria-current="page"` : null}>${item.label}</a>`)}
          <a href="/series">All series</a>
          <a href="/what-the-spud">What the Spud?!</a>
          <a href="/newsletter">Get the Dirt. newsletter</a>
          <a href="/community">The Couch Potatoes</a>
          <a href="/compare">Compare products</a>
          <a href="/about">About</a>
          <a class="rp-menu__signin" href="${user ? '/account' : '/login'}">${user ? user.displayName : 'Sign in'}</a>
        </nav>
      </details>
      ${user
        ? html`<a class="rp-signin" href="/account">${user.displayName}</a>`
        : html`<a class="rp-signin" href="/login">Sign in</a>`}
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<section class="rp-signup" aria-label="Newsletter">
  <div class="rp-wrap rp-signup__inner">
    <div>
      <p class="rp-kicker">The newsletter</p>
      <h2>${NEWSLETTER.name}</h2>
      <p>${NEWSLETTER.tagline}</p>
      ${newsletterCollectionEnabled(c.env as unknown as Record<string, string | undefined>)
        ? html`<p class="rp-signup__note">No issue is being sent yet: delivery is not active. Your address and consent are stored so the list is ready when delivery is approved. <a href="/newsletter">What gets stored</a>.</p>`
        : html`<p class="rp-signup__note">Signup is paused: no email provider is configured, so no address is collected. <a href="/newsletter">Read the status</a>.</p>`}
    </div>
    ${newsletterCollectionEnabled(c.env as unknown as Record<string, string | undefined>)
      ? html`<form class="rp-form rp-signup__form" action="/newsletter/subscribe" method="post" novalidate>
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
      <input type="hidden" name="source" value="footer" />
      <div class="rp-skip" aria-hidden="true">
        <label for="footer-nl-website">Leave this field empty</label>
        <input id="footer-nl-website" type="text" name="website" tabindex="-1" autocomplete="off" />
      </div>
      <label class="rp-label" for="footer-nl-email">Email address</label>
      <input class="rp-input" id="footer-nl-email" type="email" name="email" required maxlength="254" autocomplete="email" inputmode="email" placeholder="you@example.com" />
      <label class="rp-check"><input type="checkbox" name="consent" value="1" required /><span>${NEWSLETTER.consentText}</span></label>
      <button class="rp-btn rp-btn--primary" type="submit">Sign me up</button>
    </form>`
      : html`<p class="rp-signup__note"><a class="rp-btn rp-btn--ghost" href="/newsletter">Newsletter status</a></p>`}
  </div>
</section>
<footer class="rp-footer">
  <div class="rp-wrap rp-footer__grid">
    <div class="rp-footer__brand">
      ${brandLockup(BRAND_IDENTITY.slogan)}
      <p class="rp-footer__pitch">${pick(LANG.footerPitch, 'footer')}</p>
      <p class="rp-footer__note">${pick(LANG.footerNote, 'footer')} Mascot artwork is original to The Rotten Potato.</p>
    </div>
    <div>
      <h2 class="rp-footer__h">Reviews</h2>
      <ul>
        <li><a href="/reviews">All reviews</a></li>
        <li><a href="/compare">Compare products</a></li>
        <li><a href="/category/gpus">Graphics cards</a></li>
        <li><a href="/category/single-board-computers">Single-board computers</a></li>
      </ul>
    </div>
    <div>
      <h2 class="rp-footer__h">Sections</h2>
      <ul>
        <li><a href="/daily-rot">The Daily Rot</a></li>
        <li><a href="/deep-fried">Deep Fried</a></li>
        <li><a href="/fresh-spuds">Fresh Spuds</a></li>
        <li><a href="/labs">Potato Labs</a></li>
        <li><a href="/community">The Couch Potatoes</a></li>
        <li><a href="/what-the-spud">What the Spud?!</a></li>
        <li><a href="/series">All series</a></li>
        <li><a href="/newsletter">Get the Dirt. newsletter</a></li>
        <li><a href="/about">About us</a></li>
      </ul>
    </div>
    <div>
      <h2 class="rp-footer__h">How we work</h2>
      <ul>
        <li><a href="/methodology">SpudScore methodology</a></li>
        <li><a href="/editorial-policy">Editorial policy</a></li>
        <li><a href="/advertise">Advertising</a></li>
        <li><a href="/corrections">Corrections</a></li>
        <li><a href="/data-sources">Data sources</a></li>
        <li><a href="/media-kit">Media kit</a></li>
        <li><a href="/manufacturers">For manufacturers</a></li>
        ${canEdit ? html`<li><a href="/admin">Editorial studio</a></li>` : null}
      </ul>
    </div>
  </div>
  <div class="rp-wrap rp-footer__legal">
    <span>© ${new Date().getFullYear()} ${BRAND.name}. Independent. No paid scores.</span>
    <span><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/accessibility">Accessibility</a></span>
  </div>
</footer>
</body>
</html>`;
}

export function readMinutes(body: string): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.round(words / 220));
}

/** 404 in the public design, so a wrong link still looks like the site. */
export function notFoundBody(): RawHtml {
  return html`<section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">404</p>
      <h1 class="rp-masthead__title">${pick(LANG.notFound.title, '404')}</h1>
      <p class="rp-masthead__lede">${pick(LANG.notFound.lede, '404')}</p>
      <form class="rp-search" action="/search" method="get" role="search">
        <label class="rp-skip" for="notfound-q">Search products and articles</label>
        <input id="notfound-q" type="search" name="q" placeholder="Search products, articles, makers…" />
        <button class="rp-btn rp-btn--primary" type="submit">Search</button>
      </form>
      <p class="rp-chiprow">
        <a class="rp-tag rp-tag--blue" href="/reviews">All reviews</a>
        <a class="rp-tag rp-tag--blue" href="/daily-rot">The Daily Rot</a>
        <a class="rp-tag rp-tag--blue" href="/">Home</a>
      </p>
    </div>
  </section>`;
}
