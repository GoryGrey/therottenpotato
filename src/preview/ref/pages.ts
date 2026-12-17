import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { all } from '../../lib/db';
import { html, markdown, truncate } from '../../lib/html';
import { listProducts, getArticleBySlug, getArticleRelations } from '../../lib/repo';
import { SERIES, listSeries, seriesBySlug } from '../../lib/series';
import type { ArticleRow, ProductRow } from '../../lib/repo';
import { refShell, readMinutes } from './layout';
import { formatDate, DIVISIONS, type DivisionKey } from '../../lib/format';
import { searchAll } from '../../lib/repo';
import { loadPreview, loadPreviewProduct, IMG, demoTag, money } from '../shared';
import { getArticleHero, HERO_KIND_LABELS } from '../../lib/article-media';
import { DEFAULT_AI_DISCLOSURE, aiDisclosureOverride, articleResearchCredit, ensureArticleDisclosureSchema } from '../../lib/article-disclosure';
import { articleCard, breadcrumbNav, icon, productCard, productVisual, scoreChip, sectionHead, storyRow, tag, tone } from './parts';
import { breadcrumbNode, collectionPageNode, jsonLdGraph, newsArticleNode, organizationNode } from './seo';
import { BRAND } from '../../lib/site';
import { LANG, pick } from '../../lib/brand';

export const pages = new Hono<AppEnv>();

const PAGE_HEAD = 'rp-pagehead';

pages.get('/reviews', async (c) => {
  const demo = c.get('demoMode');
  const data = await loadPreview(c.env.DB, demo);
  const scored = data.products.filter((p) => p.spudscore != null);
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">${pick(LANG.reviews.kicker, 'reviews')}</p>
      <h1 class="rp-masthead__title">${pick(LANG.reviews.title, 'reviews')}</h1>
      <p class="rp-masthead__lede">${pick(LANG.reviews.lede, 'reviews')}</p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${sectionHead(`${scored.length} products with a score`, { note: `${data.rated.length} rated · ${scored.length - data.rated.length} provisional · every score links to its evidence` })}
    <div class="rp-grid rp-grid--4">${scored.map((p) => productCard(p))}</div>
    <h2 class="rp-h2 rp-h2--spaced">No score yet. That is the point.</h2>
    <p class="rp-fineprint">These records are real. No independent scored review sits inside the current evidence window, so they stay unrated. A blank is more useful than a number we cannot defend.</p>
    <ul class="rp-list rp-list--two">
      ${data.products.filter((p) => p.spudscore == null).slice(0, 10).map(
        (p) => html`<li><a href="/product/${p.slug}"><img src="/img/logo-mark.svg" alt="" width="34" height="34" /><span class="rp-list__main"><b>${p.name}</b><em>${p.category_name ?? p.category_slug}</em></span>${tag('Still in the Dirt', 'muted')}</a></li>`,
      )}
    </ul>
  </section>`;
  return c.html(
    refShell(
      c,
      {
        title: 'Reviews',
        description: 'Every product with an evidence-backed SpudScore, every product still waiting for enough evidence, and the method behind both.',
        active: 'reviews',
        canonical: '/reviews',
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(organizationNode(c.get('origin') ?? ''), breadcrumbNode(c.get('origin') ?? '', [{ name: 'Home', href: '/' }, { name: 'Reviews' }])),
      },
      body,
    ).toString(),
  );
});

pages.get('/category/:slug', async (c) => {
  const demo = c.get('demoMode');
  const data = await loadPreview(c.env.DB, demo);
  const slug = c.req.param('slug');
  const category = data.categories.find((row) => row.slug === slug);
  if (!category) return c.notFound();
  const listing = await listProducts(c.env.DB, { category: slug, demo, perPage: 24, sort: 'score' });
  const children = data.categories.filter((row) => row.parent_slug === slug);
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Category</p>
      <h1 class="rp-masthead__title">${category.name}</h1>
      <p class="rp-masthead__lede">${category.description ?? 'Every record we hold in this category, with whatever evidence exists. A blank score means a blank score.'}</p>
      ${children.length
        ? html`<p class="rp-chiprow">${children.map((child) => html`<a class="rp-tag rp-tag--blue" href="/category/${child.slug}">${child.name}</a>`)}</p>`
        : null}
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${sectionHead(`${listing.total} product${listing.total === 1 ? '' : 's'}`, { href: '/reviews', link: 'All scores' })}
    ${listing.rows.length ? html`<div class="rp-grid rp-grid--4">${listing.rows.map((p) => productCard(p))}</div>` : html`<p class="rp-empty">Nothing here yet. A product gets added when we hold a record and a source, not when a catalogue needs filling.</p>`}
  </section>`;
  const origin = c.get('origin') ?? '';
  return c.html(
    refShell(
      c,
      {
        title: category.name,
        description: `${category.name} records on The Rotten Potato: ${listing.total} product${listing.total === 1 ? '' : 's'} with evidence, scores and honest gaps.`,
        active: 'research',
        canonical: `/category/${category.slug}`,
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          collectionPageNode({
            origin,
            path: `/category/${category.slug}`,
            name: category.name,
            description: category.description ?? `${listing.total} product records in ${category.name}.`,
            items: listing.rows.slice(0, 12).map((row) => ({ name: row.name, slug: row.slug })),
            itemBase: '/product/',
          }),
          breadcrumbNode(origin, [{ name: 'Home', href: '/' }, { name: 'Categories', href: '/reviews' }, { name: category.name }]),
        ),
      },
      body,
    ).toString(),
  );
});

pages.get('/compare', async (c) => {
  const demo = c.get('demoMode');
  const aSlug = c.req.query('a') ?? 'nvidia-geforce-rtx-4070-super';
  const bSlug = c.req.query('b') ?? 'nvidia-geforce-rtx-4060';
  const [a, b] = await Promise.all([loadPreviewProduct(c.env.DB, aSlug, demo), loadPreviewProduct(c.env.DB, bSlug, demo)]);
  if (!a || !b) return c.notFound();
  const labels = new Map<string, string>();
  for (const spec of [...a.specs, ...b.specs]) labels.set(spec.label, spec.label);
  const specValue = (bundle: typeof a, label: string) => {
    const spec = bundle.specs.find((row) => row.label === label);
    return spec ? `${spec.value}${spec.unit ? ` ${spec.unit}` : ''}` : '—';
  };
  const row = (label: string, left: string, right: string, hero = false) => html`<tr class="${hero ? 'is-hero' : ''}"><th scope="row">${label}</th><td>${left}</td><td>${right}</td></tr>`;
  const statusText = (status: string) =>
    status === 'rated' ? 'Rated' : status === 'provisional' ? 'Provisional' : 'No score';
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Head to head</p>
      <h1 class="rp-masthead__title">${a.product.name} vs ${b.product.name}</h1>
      <p class="rp-masthead__lede">${pick(LANG.compare.lede, 'compare')}</p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    <div class="rp-vs">
      ${[a, b].map(
        (bundle) => html`<article class="rp-vs__card">
          <a href="/product/${bundle.product.slug}" class="rp-vs__media">${productVisual({ name: bundle.product.name, media: bundle.media, size: 'compare', category: bundle.product.category_slug })}</a>
          <p class="rp-kicker">${bundle.product.category_name ?? bundle.product.category_slug}</p>
          <h2><a href="/product/${bundle.product.slug}">${bundle.product.name}</a></h2>
          <div class="rp-vs__score">${scoreChip(bundle.product)}<span>${money(bundle.product)}</span></div>
        </article>`,
      )}
    </div>
    <div class="rp-table-wrap" role="region" aria-label="Comparison table" tabindex="0"><table class="rp-table rp-table--compare">
      <thead><tr><th scope="col">Measure</th><th scope="col">${a.product.name}</th><th scope="col">${b.product.name}</th></tr></thead>
      <tbody>
        ${row('SpudScore', a.product.spudscore?.toFixed(1) ?? 'Unrated', b.product.spudscore?.toFixed(1) ?? 'Unrated', true)}
        ${row('Evidence status', statusText(a.product.score_status), statusText(b.product.score_status))}
        ${row('Price', money(a.product), money(b.product))}
        ${row('Independent reviews counted', String(a.reviews.filter((r) => r.status === 'accepted' && r.score_pct != null && !r.coi_flag).length), String(b.reviews.filter((r) => r.status === 'accepted' && r.score_pct != null && !r.coi_flag).length))}
        ${[...labels.values()].slice(0, 10).map((label) => row(label, specValue(a, label), specValue(b, label)))}
      </tbody>
    </table></div>
    <p class="rp-fineprint">Specifications are manufacturer-published, not tested here. Scores use the published SpudScore method. <a href="/methodology">Read it</a>. No link on this page is an affiliate link.</p>
  </section>`;
  const origin = c.get('origin') ?? '';
  return c.html(
    refShell(
      c,
      {
        title: `${a.product.name} vs ${b.product.name}`,
        description: `${a.product.name} compared with ${b.product.name}: SpudScore, evidence status, price and published specifications. Every figure has its source.`,
        canonical: `/compare?a=${a.product.slug}&b=${b.product.slug}`,
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          breadcrumbNode(origin, [
            { name: 'Home', href: '/' },
            { name: 'Compare', href: '/compare' },
            { name: `${a.product.name} vs ${b.product.name}` },
          ]),
        ),
      },
      body,
    ).toString(),
  );
});

pages.get('/article/:slug', async (c) => {
  const demo = c.get('demoMode');
  const db = c.env.DB;
  await ensureArticleDisclosureSchema(db);
  const article = await getArticleBySlug(db, c.req.param('slug'));
  // Published real articles are public. A demonstration fixture is only ever
  // reachable inside the isolated demo dataset, and never leaves draft state.
  const readable = article && (article.status === 'published' ? !article.is_demo || demo : demo && article.is_demo === 1);
  if (!readable) return c.notFound();
  const row = article as ArticleRow & { series?: string | null };
  const relations = await getArticleRelations(db, article.id);
  const hero = await getArticleHero(db, article.id);
  const divisionName = DIVISIONS[article.division as DivisionKey]?.name ?? article.division.replace('_', ' ');
  const seriesSlug = row.series ?? null;
  const seriesDef = seriesSlug ? seriesBySlug(seriesSlug) : null;
  const seriesRows = seriesDef ? (await listSeries(db, seriesDef.slug, demo, 8)).filter((entry) => entry.slug !== article.slug).slice(0, 5) : [];
  const relatedBundles = (
    await Promise.all(relations.products.slice(0, 3).map((p) => loadPreviewProduct(db, p.slug, demo)))
  ).filter((bundle): bundle is NonNullable<typeof bundle> => Boolean(bundle));
  const labsBundles = relatedBundles.filter((bundle) => bundle.benchmarks.length > 0);
  const divisionPath =
    article.division === 'deep_fried'
      ? '/deep-fried'
      : article.division === 'fresh_spuds'
        ? '/fresh-spuds'
        : article.division === 'labs'
          ? '/labs'
          : '/daily-rot';
  const crumbs = [
    { name: 'Home', href: '/' },
    { name: divisionName, href: divisionPath },
    { name: article.title },
  ];
  const publishedDate = article.published_at ?? article.created_at;
  const updatedIso = article.updated_at ?? publishedDate;
  const showUpdated = updatedIso.slice(0, 10) > publishedDate.slice(0, 10);
  const wordCount = article.body_md.split(/\s+/).filter(Boolean).length;
  const minutes = readMinutes(article.body_md);
  const factStatus =
    (article as unknown as { fact_check_status?: string | null }).fact_check_status ?? null;
  const disclosureOverride = aiDisclosureOverride(article);
  const researchCredit = articleResearchCredit(article);
  const productIds = relations.products.map((p) => p.id);
  const candidates = await all<ArticleRow>(
    db,
    `SELECT * FROM articles WHERE status = 'published' AND id != ? AND (? = 1 OR is_demo = 0) AND (division = ? OR series = ?)
     ORDER BY COALESCE(published_at, created_at) DESC LIMIT 24`,
    [article.id, demo ? 1 : 0, article.division, seriesSlug ?? ''],
  );
  let sharedIds = new Set<string>();
  if (productIds.length > 0 && candidates.length > 0) {
    const links = await all<{ article_id: string }>(
      db,
      `SELECT DISTINCT article_id FROM article_products WHERE article_id IN (${candidates.map(() => '?').join(',')}) AND product_id IN (${productIds.map(() => '?').join(',')})`,
      [...candidates.map((entry) => entry.id), ...productIds],
    );
    sharedIds = new Set(links.map((link) => link.article_id));
  }
  const related = candidates
    .map((entry) => {
      const entrySeries = (entry as ArticleRow & { series?: string | null }).series ?? null;
      const score = (seriesSlug && entrySeries === seriesSlug ? 4 : 0) + (sharedIds.has(entry.id) ? 2 : 0) + (entry.division === article.division ? 1 : 0);
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((item) => item.entry);
  const origin = (c.get('origin') ?? '').replace(/\/$/, '');
  const permalink = `${origin}/article/${article.slug}`;
  const shareText = encodeURIComponent(article.title);
  const shareUrl = encodeURIComponent(permalink);
  const body = html`
  ${breadcrumbNav(crumbs)}
  <article class="rp-article">
    <div class="rp-wrap rp-article__head">
      <p class="rp-kicker">${divisionName}${seriesDef ? html` · <a href="/series/${seriesDef.slug}">${seriesDef.name}</a>` : null} ${demoTag(article.is_demo)}</p>
      <h1>${article.title}</h1>
      ${article.dek ? html`<p class="rp-article__dek">${article.dek}</p>` : null}
      <p class="rp-article__byline">${article.author_name.toLowerCase().startsWith('by ') ? article.author_name : `By ${article.author_name}`}${article.author_role && !article.author_name.toLowerCase().includes(article.author_role.toLowerCase()) ? ` · ${article.author_role}` : ''} · ${formatDate(publishedDate)}${showUpdated ? ` · Updated ${formatDate(updatedIso)}` : ''} · ${minutes} min read</p>
      ${researchCredit
        ? html`<p class="rp-article__research">Research &amp; testing by <a href="${researchCredit.url}" rel="noopener noreferrer">${researchCredit.name}</a></p>`
        : null}
      <p class="rp-article__note">
        <span>Published ${formatDate(publishedDate)}</span>
        ${showUpdated ? html`<span>Updated ${formatDate(updatedIso)}</span>` : null}
        ${factStatus === 'verified'
          ? html`<span>Sources checked against the cited documents</span>`
          : html`<span>Fact-check status: ${factStatus ?? 'not recorded'}</span>`}
        ${article.ai_assisted === 1 && !disclosureOverride ? html`<span>${DEFAULT_AI_DISCLOSURE}</span>` : null}
        ${article.ai_assisted === 1 && disclosureOverride ? html`<span>${disclosureOverride}</span>` : null}
        <span><a href="/editorial-policy">Editorial policy</a> · <a href="/corrections">Report a correction</a></span>
      </p>
    </div>
    <div class="rp-wrap">
      ${hero
        ? html`<figure class="rp-article__figure">
            <img class="rp-article__cover" src="${hero.url}" alt="${HERO_KIND_LABELS[hero.kind]} for ${article.title}" loading="eager" fetchpriority="high" decoding="async" />
            <figcaption class="rp-article__credit">
              ${HERO_KIND_LABELS[hero.kind]}${hero.credit ? html` · ${hero.credit}` : null}${hero.license ? html` · ${hero.license}` : null}${hero.source_url ? html` · <a href="${hero.source_url}" rel="noopener noreferrer nofollow">Source</a>` : null}
            </figcaption>
          </figure>`
        : html`<div class="rp-article__nographic" role="img" aria-label="No image is available for this story">
            <span>${divisionName}</span>
            <b>${BRAND.name}</b>
          </div>`}
      ${article.is_demo ? html`<p class="rp-fineprint">Demonstration fixture, never published: it describes no real product or event.</p>` : null}
    </div>
    <div class="rp-wrap rp-article__body">
      <h2 class="rp-sr">Full story</h2>
      ${markdown(article.body_md)}
      <section class="rp-article__signup">
        <p class="rp-kicker">The newsletter</p>
        <h2>Get the Dirt.</h2>
        <p>Interesting tech, questionable corporate decisions and cool shit from the depths of GitHub. Straight to your inbox — once delivery exists. No issue is being sent yet.</p>
        <p><a class="rp-btn rp-btn--primary" href="/newsletter">Sign up for the newsletter ${icon('arrow')}</a></p>
      </section>
      ${relatedBundles.length
        ? html`<section class="rp-article__related">
            <h2>Products in this story</h2>
            <div class="rp-grid rp-grid--3">
              ${relatedBundles.map((bundle) =>
                productCard({
                  ...bundle.product,
                  review_count: bundle.reviews.filter((review) => review.status === 'accepted').length,
                  media: bundle.media,
                }),
              )}
            </div>
            <p class="rp-chiprow">
              ${relatedBundles
                .filter((bundle) => bundle.product.company_slug)
                .map(
                  (bundle) =>
                    html`<a class="rp-tag rp-tag--muted" href="/company/${bundle.product.company_slug}">More from ${bundle.product.company_name ?? bundle.product.company_slug}</a>`,
                )}
              ${relatedBundles.length >= 2
                ? html`<a class="rp-tag rp-tag--blue" href="/compare?a=${relatedBundles[0]!.product.slug}&amp;b=${relatedBundles[1]!.product.slug}">Compare these products ${icon('compare')}</a>`
                : null}
            </p>
          </section>`
        : null}
      ${labsBundles.length
        ? html`<section class="rp-article__related">
            <h2>Potato Labs on these products</h2>
            <ul class="rp-list">
              ${labsBundles.map(
                (bundle) => html`<li><a href="/product/${bundle.product.slug}#labs">
                  <span class="rp-list__main"><b>${bundle.product.name}</b><em>${bundle.benchmarks.length} original Potato Labs measurement${bundle.benchmarks.length === 1 ? '' : 's'}: ${bundle.benchmarks
                    .slice(0, 2)
                    .map((row) => `${row.test_label} ${row.value}${row.unit ? ` ${row.unit}` : ''}`)
                    .join(' · ')}</em></span>
                </a></li>`,
              )}
            </ul>
            <p class="rp-fineprint">Our own measurements, kept separate from aggregated review scores. <a href="/labs">All lab results</a>.</p>
          </section>`
        : null}
      ${seriesRows.length && seriesDef
        ? html`<section class="rp-article__related">
            <h2>More in ${seriesDef.name}</h2>
            <ul class="rp-list">
              ${seriesRows.map(
                (entry) => html`<li><a href="/article/${entry.slug}">
                  <span class="rp-list__main"><b>${entry.title}</b><em>${truncate(entry.dek ?? '', 110)}</em></span>
                  <span class="rp-list__score">${formatDate(entry.published_at)}</span>
                </a></li>`,
              )}
            </ul>
            <p><a class="rp-tag rp-tag--blue" href="/series/${seriesDef.slug}">All of ${seriesDef.name} ${icon('arrow')}</a></p>
          </section>`
        : null}
      ${related.length
        ? html`<section class="rp-article__related">
            <h2>Related reading</h2>
            <ul class="rp-list">
              ${related.map(
                (entry) => html`<li><a href="/article/${entry.slug}">
                  <span class="rp-list__main"><b>${entry.title}</b><em>${DIVISIONS[entry.division as DivisionKey]?.name ?? entry.division} · ${formatDate(entry.published_at)}</em></span>
                </a></li>`,
              )}
            </ul>
            <p><a class="rp-tag rp-tag--blue" href="${divisionPath}">More from ${divisionName} ${icon('arrow')}</a></p>
          </section>`
        : null}
      <section class="rp-article__share">
        <h2>Share this story</h2>
        <p class="rp-chiprow">
          <a class="rp-tag rp-tag--blue" href="${permalink}" rel="bookmark">Permalink</a>
          <a class="rp-tag rp-tag--blue" href="mailto:?subject=${shareText}&amp;body=${shareUrl}" rel="noopener">Email</a>
          <a class="rp-tag rp-tag--blue" href="https://twitter.com/intent/tweet?text=${shareText}&amp;url=${shareUrl}" rel="noopener noreferrer nofollow">Share on X</a>
          <a class="rp-tag rp-tag--blue" href="https://mastodonshare.com/?text=${shareText}%20${shareUrl}" rel="noopener noreferrer nofollow">Share on Mastodon</a>
          <a class="rp-tag rp-tag--muted" href="/rss.xml">RSS</a>
        </p>
      </section>
    </div>
  </article>`;
  const activeKey = article.division === 'deep_fried' ? 'deep' : article.division === 'fresh_spuds' ? 'fresh' : article.division === 'labs' ? 'labs' : 'daily';
  return c.html(
    refShell(
      c,
      {
        title: article.title,
        description: article.dek ?? `${divisionName} story from ${BRAND.name}.`,
        active: activeKey,
        bodyClass: 'rp-page',
        canonical: `/article/${article.slug}`,
        type: 'article',
        image: `/og/article-${article.slug}.svg`,
        imageAlt: `Social card for: ${article.title}`,
        published: publishedDate,
        modified: updatedIso,
        section: divisionName,
        tags: [divisionName, ...(seriesDef ? [seriesDef.name] : [])],
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          newsArticleNode({
            origin,
            slug: article.slug,
            title: article.title,
            dek: article.dek,
            authorName: article.author_name,
            authorRole: article.author_role,
            published: publishedDate,
            modified: updatedIso,
            divisionName,
            seriesName: seriesDef?.name ?? null,
            heroUrl: hero?.url ?? null,
            wordCount,
            minutes,
            products: relatedBundles.map((bundle) => ({ name: bundle.product.name, slug: bundle.product.slug })),
          }),
          breadcrumbNode(origin, crumbs),
        ),
      },
      body,
    ).toString(),
  );
});

pages.get('/community', async (c) => {
  const demo = c.get('demoMode');
  const rows = await all<{
    id: string;
    title: string;
    body: string;
    rating: number;
    ownership: string;
    usage_period: string | null;
    disclosure: string | null;
    helpful_yes: number;
    created_at: string;
    display_name: string;
    product_name: string;
    product_slug: string;
    is_demo: number;
  }>(
    c.env.DB,
    `SELECT cr.id, cr.title, cr.body, cr.rating, cr.ownership, cr.usage_period, cr.disclosure,
            cr.helpful_yes, cr.created_at, u.display_name, p.name AS product_name, p.slug AS product_slug, p.is_demo
     FROM community_reviews cr
     JOIN users u ON u.id = cr.user_id
     JOIN products p ON p.id = cr.product_id
     WHERE cr.status = 'approved' AND (? = 1 OR p.is_demo = 0)
     ORDER BY cr.helpful_yes DESC, cr.created_at DESC LIMIT 12`,
    [demo ? 1 : 0],
  );
  const fixtures = rows.length > 0 && rows.every((row) => row.is_demo === 1);
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">The Couch Potatoes</p>
      <h1 class="rp-masthead__title">${pick(LANG.community.title, 'couch')}</h1>
      <p class="rp-masthead__lede">${pick(LANG.community.lede, 'community')}</p>
      ${fixtures ? html`<p class="rp-fineprint">Every review shown here is a demonstration fixture. They are not real owners.</p>` : null}
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${rows.length
      ? html`<div class="rp-community-list">
          ${rows.map(
            (row) => html`<article class="rp-copy">
              <div class="rp-copy__head">
                <span class="rp-copy__who">${row.display_name} <em>on</em> <a href="/product/${row.product_slug}">${row.product_name}</a></span>
                ${demoTag(row.is_demo)}
                <span class="rp-copy__rating">${row.rating}/10</span>
              </div>
              <h2>${row.title}</h2>
              <p>${truncate(row.body, 320)}</p>
              <p class="rp-copy__meta">${row.ownership}${row.usage_period ? ` · ${row.usage_period}` : ''}${row.disclosure ? ` · ${row.disclosure}` : ''}</p>
            </article>`,
          )}
        </div>`
      : html`<p class="rp-empty">No community review has been approved yet. When one arrives, a person reads it first. We are not going to invent owners to fill the page.</p>`}
  </section>`;
  return c.html(
    refShell(
      c,
      {
        title: 'Community reviews',
        description: 'Owner reviews from readers of The Rotten Potato. Moderated, disclosed, and kept separate from publisher review scores.',
        active: 'community',
        canonical: '/community',
        bodyClass: 'rp-page',
      },
      body,
    ).toString(),
  );
});

/**
 * Division index: one page per editorial section. Only published rows appear,
 * and demo fixtures are hidden unless DEMO_MODE is on.
 */
const DIVISION_PAGES = [
  { key: 'daily_rot', path: '/daily-rot', active: 'daily', lang: LANG.dailyRot },
  { key: 'deep_fried', path: '/deep-fried', active: 'deep', lang: LANG.deepFried },
  { key: 'fresh_spuds', path: '/fresh-spuds', active: 'fresh', lang: LANG.freshSpuds },
  { key: 'labs', path: '/labs', active: 'labs', lang: LANG.labs },
] as const;

for (const division of DIVISION_PAGES) {
  pages.get(division.path, async (c) => {
    const demo = c.get('demoMode');
    const meta = DIVISIONS[division.key];
    const rows = await all<ArticleRow>(
      c.env.DB,
      `SELECT a.* FROM articles a WHERE a.status = 'published' AND a.division = ? AND (? = 1 OR a.is_demo = 0)
       ORDER BY COALESCE(a.published_at, a.created_at) DESC LIMIT 40`,
      [division.key, demo ? 1 : 0],
    );
    const lead = rows[0] ?? null;
    const body = html`
    <section class="rp-masthead">
      <div class="rp-wrap">
        <p class="rp-kicker">${meta.name}</p>
        <h1 class="rp-masthead__title">${meta.tagline}</h1>
        <p class="rp-masthead__lede">${pick(division.lang.lede, division.key)}</p>
      </div>
    </section>
    <section class="rp-wrap rp-section">
      <h2 class="rp-sr">Latest in ${meta.name}</h2>
      ${lead
        ? html`<div class="rp-latest">
            <div class="rp-latest__cards">
              ${articleCard(lead, { minutes: readMinutes(lead.body_md), kind: meta.name })}
            </div>
          </div>
          <div class="rp-divlist">
            ${rows.slice(1).map((row) => storyRow(row, { minutes: readMinutes(row.body_md) }))}
          </div>`
        : html`<p class="rp-empty">Nothing is published here yet. Drafts arrive with their sources and wait for a person. An empty section is not a reason to publish something.</p>`}
      <p class="rp-fineprint">Every factual story keeps its source links and dates on the page. If we cannot evidence it, it does not go out.</p>
    </section>`;
    const origin = c.get('origin') ?? '';
    return c.html(
      refShell(
        c,
        {
          title: meta.name,
          description: `${meta.tagline}. ${pick(division.lang.lede, division.key)}`,
          active: division.active,
          canonical: division.path,
          bodyClass: 'rp-page',
          jsonLd: jsonLdGraph(
            organizationNode(origin),
            breadcrumbNode(origin, [{ name: 'Home', href: '/' }, { name: meta.name, href: division.path }]),
          ),
        },
        body,
      ).toString(),
    );
  });
}

/** Search. Same database as the rest of the site, no separate index. */
pages.get('/search', async (c) => {
  const demo = c.get('demoMode');
  const q = (c.req.query('q') ?? '').trim().slice(0, 80);
  const results = q.length >= 2 ? await searchAll(c.env.DB, q, demo) : { products: [], articles: [], companies: [] };
  // Search relevance: exact and prefix name matches first, then title matches,
  // then the rest. No click tracking, no hidden ranking model.
  const ql = q.toLowerCase();
  const productRank = (row: ProductRow): number => {
    const name = row.name.toLowerCase();
    let rank = 0;
    if (name === ql) rank += 100;
    else if (name.startsWith(ql)) rank += 60;
    else if (name.includes(ql)) rank += 30;
    if ((row.company_name ?? '').toLowerCase().includes(ql)) rank += 10;
    if (row.spudscore != null) rank += 1;
    return rank;
  };
  const articleRank = (row: ArticleRow): number => {
    const title = row.title.toLowerCase();
    let rank = 0;
    if (title.startsWith(ql)) rank += 40;
    else if (title.includes(ql)) rank += 25;
    if ((row.dek ?? '').toLowerCase().includes(ql)) rank += 10;
    return rank;
  };
  const sortedProducts = [...results.products].sort((a, b) => productRank(b) - productRank(a));
  const sortedArticles = [...results.articles].sort(
    (a, b) => articleRank(b) - articleRank(a) || String(b.published_at ?? '').localeCompare(String(a.published_at ?? '')),
  );
  const matchedSeries = q.length >= 2
    ? SERIES.filter((def) => `${def.name} ${def.tagline} ${def.description}`.toLowerCase().includes(ql)).slice(0, 4)
    : [];
  const total = results.products.length + results.articles.length + results.companies.length + matchedSeries.length;
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Search</p>
      <h1 class="rp-masthead__title">${q.length >= 2 ? `“${q}”` : 'Find a product, a story or a maker.'}</h1>
      <form class="rp-search" action="/search" method="get" role="search">
        <label class="rp-skip" for="search-q">Search products and articles</label>
        <input id="search-q" type="search" name="q" value="${q}" placeholder="Product, AI model, maker…" />
        <button class="rp-btn rp-btn--primary" type="submit">Search</button>
      </form>
      ${q.length >= 2 ? html`<p class="rp-fineprint" role="status">${total} result${total === 1 ? '' : 's'}: ${results.products.length} products, ${results.articles.length} articles, ${results.companies.length} makers${matchedSeries.length ? `, ${matchedSeries.length} series` : ''}. Sorted by name and title match.</p>` : null}
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${q.length < 2
      ? html`<p class="rp-empty">${pick(LANG.searchHint, 'search')}</p>`
      : total === 0
        ? html`<p class="rp-empty"><b>${pick(LANG.searchEmpty, q)}</b> We only index records we hold, so an empty result is a real answer. Try a shorter word, or the maker's name.</p>`
        : html`
          ${matchedSeries.length
            ? html`<h2 class="rp-h2">Series</h2>
                <ul class="rp-list rp-list--two">${matchedSeries.map(
                  (def) => html`<li><a href="/series/${def.slug}"><span class="rp-list__main"><b>${def.name}</b><em>${def.tagline}</em></span></a></li>`,
                )}</ul>`
            : null}
          ${sortedProducts.length ? html`<h2 class="rp-h2${matchedSeries.length ? ' rp-h2--spaced' : ''}">Products</h2><div class="rp-grid rp-grid--4">${sortedProducts.map((p) => productCard(p))}</div>` : null}
          ${sortedArticles.length
            ? html`<h2 class="rp-h2 rp-h2--spaced">Articles</h2>
                <ul class="rp-list">${sortedArticles.map(
                  (row) => html`<li><a href="/article/${row.slug}"><span class="rp-list__main"><b>${row.title}</b><em>${DIVISIONS[row.division as DivisionKey]?.name ?? row.division.replace('_', ' ')} · ${formatDate(row.published_at)}</em></span></a></li>`,
                )}</ul>`
            : null}
          ${results.companies.length
            ? html`<h2 class="rp-h2 rp-h2--spaced">Makers</h2>
                <ul class="rp-list rp-list--two">${results.companies.map(
                  (row) => html`<li><a href="/company/${row.slug}"><span class="rp-list__main"><b>${row.name}</b><em>${row.hq ?? 'Company'}</em></span></a></li>`,
                )}</ul>`
            : null}`}
  </section>`;
  return c.html(
    refShell(
      c,
      {
        title: q.length >= 2 ? `Search: ${q}` : 'Search',
        description: 'Search The Rotten Potato product records, reviews, articles, series and makers.',
        noindex: true,
        bodyClass: 'rp-page',
      },
      body,
    ).toString(),
  );
});

/**
 * Legacy index routes from the earlier design. They now redirect to the
 * canonical page, so no reader meets a second visual language.
 */
pages.get('/products', (c) => c.redirect('/reviews', 301));
pages.get('/categories', (c) => c.redirect('/reviews', 301));
pages.get('/couch-potatoes', (c) => c.redirect('/community', 301));
pages.get('/rot-index', (c) => c.redirect('/reviews', 301));

/** Maker index: every company we actually hold records for. */
pages.get('/companies', async (c) => {
  const demo = c.get('demoMode');
  const rows = await all<{ slug: string; name: string; hq: string | null; description: string | null; products: number }>(
    c.env.DB,
    `SELECT c.slug, c.name, c.hq, c.description,
            (SELECT COUNT(*) FROM products p WHERE p.company_id = c.id AND (? = 1 OR p.is_demo = 0)) AS products
       FROM companies c
      WHERE (? = 1 OR c.is_demo = 0)
      ORDER BY c.name`,
    [demo ? 1 : 0, demo ? 1 : 0],
  );
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Makers</p>
      <h1 class="rp-masthead__title">The makers on file.</h1>
      <p class="rp-masthead__lede">${rows.length} companies with a record here. A maker gets added when we hold a product, a source and a claim worth checking. Not a logo, not a press page: a record.</p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    <ul class="rp-list rp-list--two">
      ${rows.map(
        (row) => html`<li><a href="/company/${row.slug}">
          <img src="/img/logo-mark.svg" alt="" width="34" height="34" />
          <span class="rp-list__main"><b>${row.name}</b><em>${row.hq ?? 'Location not recorded'} · ${row.products} product${row.products === 1 ? '' : 's'}</em></span>
        </a></li>`,
      )}
    </ul>
  </section>`;
  return c.html(
    refShell(
      c,
      {
        title: 'Makers',
        description: 'The companies and makers with a product record on The Rotten Potato, and how many products each one has.',
        canonical: '/companies',
        bodyClass: 'rp-page',
      },
      body,
    ).toString(),
  );
});

/** One maker: their record plus the products we hold. */
pages.get('/company/:slug', async (c) => {
  const demo = c.get('demoMode');
  const company = await all<{ id: string; name: string; hq: string | null; description: string | null; website: string | null }>(
    c.env.DB,
    'SELECT id, name, hq, description, website FROM companies WHERE slug = ? AND (? = 1 OR is_demo = 0)',
    [c.req.param('slug'), demo ? 1 : 0],
  ).then((rows) => rows[0] ?? null);
  if (!company) return c.notFound();
  const products = await all<ProductRow>(
    c.env.DB,
    `SELECT p.*, cat.name AS category_name FROM products p
       LEFT JOIN categories cat ON cat.slug = p.category_slug
      WHERE p.company_id = ? AND (? = 1 OR p.is_demo = 0)
      ORDER BY (p.spudscore IS NULL), p.spudscore DESC, p.name`,
    [company.id, demo ? 1 : 0],
  );
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Maker</p>
      <h1 class="rp-masthead__title">${company.name}</h1>
      <p class="rp-masthead__lede">${company.description ?? 'No description is on file for this maker yet.'}</p>
      <p class="rp-chiprow">
        ${company.hq ? html`<span class="rp-tag rp-tag--muted">${company.hq}</span>` : null}
        <span class="rp-tag rp-tag--muted">${products.length} product${products.length === 1 ? '' : 's'} tracked</span>
        ${company.website ? html`<a class="rp-tag rp-tag--blue" href="${company.website}" rel="noopener noreferrer nofollow">Official site</a>` : null}
      </p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${products.length
      ? html`<div class="rp-grid rp-grid--4">${products.map((p) => productCard(p))}</div>`
      : html`<p class="rp-empty">No product from this maker is on file yet.</p>`}
  </section>`;
  const origin = c.get('origin') ?? '';
  return c.html(
    refShell(
      c,
      {
        title: company.name,
        description: `${company.description ? `${company.description.replace(/\s+$/, '')} ` : ''}${company.name}: ${products.length} product${products.length === 1 ? '' : 's'} on file with evidence and scores where they exist.`,
        canonical: `/company/${c.req.param('slug')}`,
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          breadcrumbNode(origin, [{ name: 'Home', href: '/' }, { name: 'Makers', href: '/companies' }, { name: company.name }]),
        ),
      },
      body,
    ).toString(),
  );
});
