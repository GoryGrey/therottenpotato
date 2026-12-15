import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, truncate } from '../../lib/html';
import { refShell, readMinutes } from './layout';
import { breadcrumbNav, icon, sectionHead } from './parts';
import { breadcrumbNode, collectionPageNode, jsonLdGraph, organizationNode } from './seo';
import { formatDate, DIVISIONS } from '../../lib/format';
import { SERIES, activeSeries, listSeries, seriesBySlug, type SeriesArticle, type SeriesDef } from '../../lib/series';
import { getArticleHero, HERO_KIND_LABELS } from '../../lib/article-media';

/**
 * Editorial series archive and series pages.
 *
 * One route handles every series through the registry in src/lib/series.ts.
 * The old /what-the-spud URL stays as an alias so existing links keep working.
 */

export const series = new Hono<AppEnv>();

const kicker = (text: string) => html`<p class="rp-kicker">${text}</p>`;

function seriesKicker(def: SeriesDef): string {
  return DIVISIONS[def.division]?.name ?? 'News';
}

function leadCard(row: SeriesArticle, def: SeriesDef, heroUrl: string | null, heroKind: string | null) {
  return html`<article class="rp-lead ${heroUrl ? '' : 'rp-lead--text'}">
    ${heroUrl
      ? html`<a class="rp-lead__media" href="/article/${row.slug}">
          <img src="${heroUrl}" alt="${heroKind ?? 'Illustration'} for ${row.title}" width="640" height="400" loading="eager" decoding="async" />
          <span class="rp-ecard__kind">${heroKind ?? 'Illustration'}</span>
        </a>`
      : null}
    <div class="rp-lead__body">
      <p class="rp-kicker">${def.name} · ${seriesKicker(def)}</p>
      <h3><a href="/article/${row.slug}">${row.title}</a></h3>
      <p class="rp-lead__dek">${truncate(row.dek ?? '', 200)}</p>
      <p class="rp-lead__meta">${readMinutes(row.body_md)} min read · ${formatDate(row.published_at)} · <a href="/article/${row.slug}">Read it ${icon('arrow')}</a></p>
    </div>
  </article>`;
}

async function renderSeries(c: Context<AppEnv>, def: SeriesDef): Promise<Response> {
  const demo = c.get('demoMode');
  const [rows, active] = await Promise.all([listSeries(c.env.DB, def.slug, demo, 40), activeSeries(c.env.DB, demo)]);
  const lead = rows[0] ?? null;
  const others = active.filter((entry) => entry.slug !== def.slug);
  let leadHero: string | null = null;
  let leadKind: string | null = null;
  if (lead) {
    const hero = await getArticleHero(c.env.DB, lead.id).catch(() => null);
    if (hero) {
      leadHero = hero.url;
      leadKind = HERO_KIND_LABELS[hero.kind];
    }
  }
  const origin = c.get('origin') ?? '';
  const crumbs = [
    { name: 'Home', href: '/' },
    { name: 'Series', href: '/series' },
    { name: def.name },
  ];
  const body = html`
  ${breadcrumbNav(crumbs)}
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Series')}
      <h1 class="rp-masthead__title">${def.name}</h1>
      <p class="rp-masthead__lede">${def.description}</p>
      <p class="rp-chiprow">
        <span class="rp-tag rp-tag--blue">${rows.length} ${rows.length === 1 ? 'story' : 'stories'}</span>
        <span class="rp-tag rp-tag--muted">${def.tagline}</span>
        <a class="rp-tag rp-tag--blue" href="/series">All series ${icon('arrow')}</a>
      </p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    <div class="rp-notice" role="note">
      <b>The rule for this series:</b> ${def.evidenceRule}
    </div>
    <h2 class="rp-sr">Stories in ${def.name}</h2>
    ${lead
      ? html`<div class="rp-latest">
          <div class="rp-latest__cards">${leadCard(lead, def, leadHero, leadKind)}</div>
        </div>
        <div class="rp-divlist">
          ${rows.slice(1).map(
            (row) => html`<article class="rp-strow">
              <p class="rp-kicker">${def.name} · ${seriesKicker(def)}</p>
              <h3><a href="/article/${row.slug}">${row.title}</a></h3>
              <p class="rp-strow__dek">${truncate(row.dek ?? '', 120)}</p>
              <p class="rp-strow__meta">${readMinutes(row.body_md)} min read · ${formatDate(row.published_at)}</p>
            </article>`,
          )}
        </div>`
      : html`<div class="rp-emptyband">
          <p class="rp-kicker">${def.name}</p>
          <h3>Nothing here yet.</h3>
          <p>${def.name} only runs when we have a real story that meets the rule above. A running feature does not get to invent its own subjects.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/daily-rot">The Daily Rot</a><a class="rp-tag rp-tag--blue" href="/fresh-spuds">Fresh Spuds</a></p>
        </div>`}
    ${others.length
      ? html`<div class="rp-series-more">
          <h2 class="rp-h2">Other series</h2>
          <p class="rp-chiprow">
            ${others.map((entry) => html`<a class="rp-tag rp-tag--blue" href="/series/${entry.slug}">${entry.name} <span>(${entry.count})</span></a>`)}
          </p>
        </div>`
      : null}
    <p class="rp-fineprint">Every story keeps its source links and dates on the page. ${icon('potato')}</p>
  </section>`;
  return c.html(
    refShell(
      c,
      {
        title: def.name,
        description: def.description,
        canonical: `/series/${def.slug}`,
        active: 'daily',
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          collectionPageNode({
            origin,
            path: `/series/${def.slug}`,
            name: def.name,
            description: def.description,
            items: rows.slice(0, 12).map((row) => ({ name: row.title, slug: row.slug })),
          }),
          breadcrumbNode(origin, crumbs),
        ),
      },
      body,
    ).toString(),
  );
}

/** The old What the Spud?! URL renders the same series page. */
series.get('/what-the-spud', (c) => renderSeries(c, SERIES[0] as SeriesDef));

series.get('/series', async (c) => {
  const demo = c.get('demoMode');
  const active = await activeSeries(c.env.DB, demo);
  const planned = SERIES.filter((def) => !active.some((entry) => entry.slug === def.slug));
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Series')}
      <h1 class="rp-masthead__title">The running series.</h1>
      <p class="rp-masthead__lede">Recurring features, each with a rule about what gets in. Only a series with a real published story is listed here.</p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${active.length
      ? html`<div class="rp-grid rp-grid--3">
          ${active.map(
            (entry) => html`<article class="rp-series-card">
              <p class="rp-kicker">${entry.count} ${entry.count === 1 ? 'story' : 'stories'} · ${seriesKicker(entry)}</p>
              <h2><a href="/series/${entry.slug}">${entry.name}</a></h2>
              <p class="rp-series-card__tag">${entry.tagline}</p>
              <p>${truncate(entry.description, 150)}</p>
              ${entry.latest
                ? html`<p class="rp-series-card__latest"><b>Latest:</b> <a href="/article/${entry.latest.slug}">${entry.latest.title}</a></p>`
                : null}
              <p class="rp-series-card__rule"><b>Rule:</b> ${entry.evidenceRule}</p>
              <p class="rp-series-card__go"><a class="rp-btn rp-btn--ghost" href="/series/${entry.slug}">Read the series ${icon('arrow')}</a></p>
            </article>`,
          )}
        </div>`
      : html`<p class="rp-empty">No series has a published story yet. We will list them when they do.</p>`}
    ${planned.length && active.length
      ? html`<p class="rp-fineprint">Series with no published story yet are left out of this page: ${planned.map((def) => def.name).join(', ')}. A running feature does not advertise subjects it does not have.</p>`
      : null}
    ${sectionHead('Every story', { href: '/daily-rot', link: 'The Daily Rot' })}
    <p class="rp-fineprint">Series share the same article database, feeds and corrections log as the rest of the publication. There is no separate publishing system to go stale.</p>
  </section>`;
  const origin = c.get('origin') ?? '';
  return c.html(
    refShell(
      c,
      {
        title: 'Series',
        description: 'The recurring editorial series of The Rotten Potato: What the Spud?!, Straight Outta GitHub, Cheap Shit That Works and more.',
        canonical: '/series',
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          breadcrumbNode(origin, [{ name: 'Home', href: '/' }, { name: 'Series', href: '/series' }]),
        ),
      },
      body,
    ).toString(),
  );
});

series.get('/series/:slug', (c) => {
  const def = seriesBySlug(c.req.param('slug'));
  if (!def) return c.notFound();
  return renderSeries(c, def);
});
