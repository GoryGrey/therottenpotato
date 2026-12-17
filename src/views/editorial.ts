import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, jsonLd, markdown, type RawHtml } from '../lib/html';
import { layout } from './layout';
import { articleItem, emptyState, pagination, scoreBadge, statusTag } from './components';
import { formatDate, pluralize, type DivisionKey } from '../lib/format';
import type { ArticleRow, BenchmarkRow, CompanyRow, ExperimentRow, ProductRow } from '../lib/repo';
import { aiDisclosureOverride, articleResearchCredit } from '../lib/article-disclosure';

/* ------------------------------------------------------------------ */
/* Division configuration                                              */
/* ------------------------------------------------------------------ */

export const DIVISION_INFO: Record<
  DivisionKey,
  { name: string; tagline: string; intro: string; standard: string }
> = {
  daily_rot: {
    name: 'The Daily Rot',
    tagline: 'Technology news, minus the press release.',
    intro:
      'Announcements, releases and industry moves, summarised with the marketing language removed. We add context, link the primary source, and say what is not yet known.',
    standard:
      'News is sourced from the primary announcement, filing or documentation. Where only a company claim exists, the article says so. Corrections are logged on the corrections page.',
  },
  deep_fried: {
    name: 'Deep Fried',
    tagline: 'Investigations into the claims.',
    intro:
      'Longer investigations into misleading marketing, hidden limits, pricing games and the gap between what a product promises and what it does.',
    standard:
      'Investigations hold a higher evidence bar. Every factual allegation is checked against a primary source, companies are given a chance to respond, and uncertain claims are labelled as uncertain.',
  },
  fresh_spuds: {
    name: 'Fresh Spuds',
    tagline: 'New technology worth watching.',
    intro:
      'Emerging products, open-source projects, startups and research that may matter, with an honest view of how early it all is.',
    standard:
      'Early-stage coverage is a guess about potential, not a rating. Nothing here receives a SpudScore on the strength of a launch post.',
  },
  labs: {
    name: 'Potato Labs',
    tagline: 'Reproducible testing and research.',
    intro:
      'Experiments we ran ourselves, with the configuration, method, data and limitations published so someone else can repeat them.',
    standard:
      'We publish the method before the conclusion. Third-party results are labelled as third-party. Failed runs stay on the record.',
  },
};

const FORMAT_LABELS: Record<string, string> = {
  news: 'News',
  review: 'Review',
  investigation: 'Investigation',
  guide: 'Buying guide',
  comparison: 'Comparison',
  interview: 'Interview',
  tutorial: 'Tutorial',
  opinion: 'Opinion',
  labs: 'Lab report',
  correction: 'Correction',
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function crumb(path: string, label: string, trail: { href: string; label: string }[]): RawHtml {
  return html`<nav class="breadcrumbs container" aria-label="Breadcrumb">
    <a href="/">Home</a>
    ${trail.map((item) => html`<span class="breadcrumbs__sep">/</span><a href="${item.href}">${item.label}</a>`)}
    <span class="breadcrumbs__sep">/</span>
    <span aria-current="page">${label}</span>
  </nav>`;
}

function divisionHref(division: string): string {
  const map: Record<string, string> = {
    daily_rot: '/daily-rot',
    deep_fried: '/deep-fried',
    fresh_spuds: '/fresh-spuds',
    labs: '/labs',
  };
  return map[division] ?? '/daily-rot';
}

function divisionName(division: string): string {
  return DIVISION_INFO[division as DivisionKey]?.name ?? division;
}

function demoTag(isDemo: number | boolean | null | undefined): RawHtml {
  return isDemo ? html`<span class="tag tag--demo">Demo data</span>` : html``;
}

/** ExperimentRow does not yet expose is_demo in the shared repo types. */
function experimentIsDemo(experiment: ExperimentRow): boolean {
  return Number((experiment as unknown as { is_demo?: number }).is_demo ?? 0) === 1;
}

function dateLine(article: ArticleRow): RawHtml {
  const published = article.published_at ? `Published ${formatDate(article.published_at)}` : 'Unpublished';
  const updated = article.updated_at && article.updated_at !== article.published_at ? ` · updated ${formatDate(article.updated_at)}` : '';
  return html`<span>${published}${updated}</span>`;
}

export function renderEditorialNotFound(c: Context<AppEnv>, message: string): string {
  return layout(
    c,
    { title: 'Not found', path: '/404', noindex: true },
    html`<div class="container page">
      <p class="eyebrow">Not found</p>
      <h1 class="page__title">Nothing here.</h1>
      <p class="page__lede">${message}</p>
      <p class="page__actions">
        <a class="btn" href="/daily-rot">Read The Daily Rot</a>
        <a class="btn btn--ghost" href="/products">Browse products</a>
      </p>
    </div>`,
  ).toString();
}

/* ------------------------------------------------------------------ */
/* Division index                                                      */
/* ------------------------------------------------------------------ */

export interface DivisionData {
  division: DivisionKey;
  rows: ArticleRow[];
  page: number;
  pages: number;
  total: number;
}

export function renderDivision(c: Context<AppEnv>, data: DivisionData): string {
  const info = DIVISION_INFO[data.division];
  const [lead, ...rest] = data.rows;
  const otherDivisions = (Object.keys(DIVISION_INFO) as DivisionKey[]).filter((key) => key !== data.division);

  const body = html`
  <section class="division-hero division-hero--${data.division}">
    <div class="container division-hero__grid">
      <div>
        <p class="eyebrow">Division</p>
        <h1 class="division-hero__title">${info.name}</h1>
        <p class="division-hero__tagline">${info.tagline}</p>
        <p class="division-hero__intro">${info.intro}</p>
      </div>
      <aside class="division-hero__aside">
        <h2>Editorial standard</h2>
        <p>${info.standard}</p>
        <p><a href="/editorial-policy">Read the full editorial policy</a></p>
      </aside>
    </div>
  </section>

  <div class="container">
    ${data.rows.length === 0
      ? emptyState(
          `No ${info.name} stories are published yet`,
          'This desk publishes only after sourcing and editing are complete. An empty page is more honest than a filled one.',
          { href: '/products', label: 'Browse product records instead' },
        )
      : html`<div class="division-layout">
          <div>
            ${lead
              ? html`<article class="division-lead">
                  <p class="article-meta">
                    <span class="kicker kicker--${data.division}">${divisionName(lead.division)}</span>
                    · ${FORMAT_LABELS[lead.format] ?? lead.format} · ${formatDate(lead.published_at)}
                  </p>
                  <h2 class="division-lead__title"><a href="/article/${lead.slug}">${lead.title}</a></h2>
                  ${lead.dek ? html`<p class="division-lead__dek">${lead.dek}</p>` : null}
                  <p class="division-lead__meta">${lead.author_name}${lead.ai_assisted ? ' · AI-assisted, editor-reviewed' : ''}</p>
                </article>`
              : null}
            <div class="stack">
              ${rest.map((article) => articleItem(article))}
            </div>
            ${pagination(data.page, data.pages, `/${divisionSlug(data.division)}`)}
          </div>
          <aside class="division-rail">
            <div class="division-rail__section">
              <p class="division-rail__title">Other desks</p>
              <ul class="division-rail__list">
                ${otherDivisions.map((key) => html`<li><a href="${divisionHref(key)}">${DIVISION_INFO[key].name}</a></li>`)}
                <li><a href="/labs">Potato Labs</a></li>
                <li><a href="/rot-index">The Rot Index</a></li>
              </ul>
            </div>
            <div class="division-rail__section">
              <div class="standard-note">
                <strong>How this desk works</strong>
                ${info.standard}
                <p style="margin-top:0.75rem"><a href="/corrections">Corrections log</a></p>
              </div>
            </div>
          </aside>
        </div>`}
  </div>
  `;

  return layout(
    c,
    {
      title: `${info.name} · ${info.tagline}`,
      description: info.intro,
      path: divisionHref(data.division),
      type: 'website',
    },
    body,
  ).toString();
}

function divisionSlug(division: DivisionKey): string {
  return division === 'daily_rot'
    ? 'daily-rot'
    : division === 'deep_fried'
      ? 'deep-fried'
      : division === 'fresh_spuds'
        ? 'fresh-spuds'
        : 'labs';
}

/* ------------------------------------------------------------------ */
/* Article                                                             */
/* ------------------------------------------------------------------ */

export interface ArticlePageData {
  article: ArticleRow;
  products: ProductRow[];
  tags: string[];
  related: ArticleRow[];
  revisions: number;
  corrections: CorrectionRow[];
  live: boolean;
}

export interface CorrectionRecord {
  id: string;
  summary: string;
  detail: string | null;
  created_at: string;
  published_at: string | null;
  article_slug?: string | null;
  article_title?: string | null;
  product_slug?: string | null;
  product_name?: string | null;
}

export type CorrectionRow = CorrectionRecord;

export function renderArticle(c: Context<AppEnv>, data: ArticlePageData): string {
  const { article } = data;
  const origin = c.get('origin');
  const authorType = article.author_name.toLowerCase().includes('desk') ? 'Organization' : 'Person';

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': article.format === 'news' ? 'NewsArticle' : 'Article',
    headline: article.title,
    description: article.seo_description ?? article.dek ?? undefined,
    datePublished: article.published_at ?? undefined,
    dateModified: article.updated_at ?? article.published_at ?? undefined,
    author: { '@type': authorType, name: article.author_name },
    publisher: { '@type': 'Organization', name: 'The Rotten Potato', url: origin },
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${origin}/article/${article.slug}` },
    isAccessibleForFree: true,
    isPartOf: { '@type': 'WebSite', name: 'The Rotten Potato', url: origin },
  };

  const body = html`
  ${data.live ? '' : html`<div class="draft-banner" role="status">Draft preview · status: ${article.status}${article.scheduled_for ? ` · scheduled for ${formatDate(article.scheduled_for)}` : ''}. This page is not public.</div>`}
  <div class="container">
    ${crumb(`/article/${article.slug}`, article.title, [
      { href: divisionHref(article.division), label: divisionName(article.division) },
    ])}
  </div>
  <div class="container article-page">
    <article class="article">
      <header class="article-header">
        <div class="article-kicker">
          <a class="kicker kicker--${article.division}" href="${divisionHref(article.division)}">${divisionName(article.division)}</a>
          <span class="article-format">${FORMAT_LABELS[article.format] ?? article.format}</span>
          ${article.sponsored ? html`<span class="tag tag--paid">Sponsored</span>` : null}
          ${article.ai_assisted ? html`<span class="tag">AI-assisted</span>` : null}
          ${demoTag(article.is_demo)}
        </div>
        <h1 class="article-title">${article.title}</h1>
        ${article.dek ? html`<p class="article-dek">${article.dek}</p>` : null}
        <p class="article-byline">
          <span>By <strong>${article.author_name.replace(/^by\s+/i, '')}</strong>${article.author_role ? `, ${article.author_role}` : ''}</span>
          ${dateLine(article)}
        </p>
        ${articleResearchCredit(article)
          ? html`<p class="article-research">Research &amp; testing by <a href="${articleResearchCredit(article)!.url}" rel="noopener noreferrer">${articleResearchCredit(article)!.name}</a></p>`
          : null}
        ${data.tags.length > 0
          ? html`<ul class="article-tags" aria-label="Tags">
              ${data.tags.map((tag) => html`<li><a href="/search?q=${encodeURIComponent(tag)}">${tag}</a></li>`)}
            </ul>`
          : null}
        ${article.sponsored
          ? html`<p class="article-disclosure">
              <strong>Paid placement.</strong> This article was paid for and is labelled as sponsored content. It is not an independent review, it carries no SpudScore, and it does not affect any rating on this site.
            </p>`
          : null}
        ${article.ai_assisted
          ? aiDisclosureOverride(article)
            ? html`<p class="article-disclosure article-disclosure--ai">${aiDisclosureOverride(article)}</p>`
            : html`<p class="article-disclosure article-disclosure--ai">
              <strong>AI-assisted.</strong> A large language model helped draft or structure this article. A human editor checked the factual claims against the linked sources before publication. See the <a href="/editorial-policy">editorial policy</a>.
            </p>`
          : null}
      </header>

      <div class="article-body prose">
        ${article.body_md.trim().length > 0 ? markdown(article.body_md) : html`<p>This article has no body copy yet.</p>`}
      </div>

      <footer class="article-footer">
        ${data.corrections.length > 0
          ? html`<div class="article-note">
              <p class="article-note__title">Corrections</p>
              ${data.corrections.map(
                (correction) => html`<p><strong>${formatDate(correction.published_at ?? correction.created_at)}</strong> — ${correction.summary}${correction.detail ? html`<br /><span class="muted">${correction.detail}</span>` : null}</p>`,
              )}
            </div>`
          : null}
        ${article.correction_note ? html`<div class="article-note"><p class="article-note__title">Editor's note</p><p>${article.correction_note}</p></div>` : null}
        <p>
          ${data.revisions > 0
            ? html`This article has ${pluralize(data.revisions, 'revision')} on record. `
            : html`This is the first published version of this article. `}
          Spotted an error? <a href="/corrections">Report it through the corrections process</a>.
        </p>
        <p class="muted">
          Independent editorial content. The Rotten Potato does not accept payment for coverage or for scores. Products linked from this article may appear in our product database; their ratings follow the
          <a href="/methodology">published methodology</a>.
        </p>
      </footer>
    </article>

    <aside class="article-rail">
      ${data.products.length > 0
        ? html`<section class="article-rail__section">
            <h2 class="article-rail__title">Products in this article</h2>
            ${data.products.map(
              (product) => html`<div class="rail-product">
                <div>
                  <a class="rail-product__name" href="/product/${product.slug}">${product.name}</a>
                  <span class="rail-product__meta">${product.company_name ?? 'Maker unknown'}</span>
                </div>
                ${scoreBadge(product.spudscore, product.score_status, { size: 'sm' })}
              </div>`,
            )}
          </section>`
        : null}
      <section class="article-rail__section">
        <h2 class="article-rail__title">About this story</h2>
        <p class="muted" style="font-size:0.8125rem">
          Desk: ${divisionName(article.division)}<br />
          Format: ${FORMAT_LABELS[article.format] ?? article.format}<br />
          First published: ${formatDate(article.published_at)}<br />
          Last updated: ${formatDate(article.updated_at)}
        </p>
        <p style="font-size:0.8125rem"><a href="/editorial-policy">Editorial policy</a> · <a href="/corrections">Corrections</a></p>
      </section>
      ${data.related.length > 0
        ? html`<section class="article-rail__section">
            <h2 class="article-rail__title">More from ${divisionName(article.division)}</h2>
            <ul class="division-rail__list">
              ${data.related.map((item) => html`<li><a href="/article/${item.slug}">${item.title}</a></li>`)}
            </ul>
          </section>`
        : null}
    </aside>
  </div>
  <script type="application/ld+json">${jsonLd(articleSchema)}</script>
  `;

  return layout(
    c,
    {
      title: article.seo_title ?? article.title,
      description: article.seo_description ?? article.dek ?? undefined,
      path: `/article/${article.slug}`,
      type: 'article',
      noindex: !data.live,
      image: `/og/article-${article.slug}.svg`,
    },
    body,
  ).toString();
}

/* ------------------------------------------------------------------ */
/* Potato Labs                                                         */
/* ------------------------------------------------------------------ */

export function renderLabsIndex(c: Context<AppEnv>, experiments: ExperimentRow[]): string {
  const body = html`
  <div class="container">
    <section class="labs-intro">
      <div>
        <p class="eyebrow">Potato Labs</p>
        <h1 class="labs-intro__title">Testing, with the working shown.</h1>
        <p class="labs-intro__body">
          Each experiment records the question, the hardware and software configuration, the method, the raw results
          and the limitations. If someone else cannot repeat it, it is not a result.
        </p>
        <p class="labs-intro__body">
          We distinguish our own testing from third-party reports and from preliminary runs. Where a product was
          supplied by a manufacturer, the disclosure is on the record.
        </p>
      </div>
      <aside class="labs-intro__rules">
        <p class="mono" style="color:var(--spud);margin-bottom:0.5rem">Lab rules</p>
        <ul>
          <li>No result is published without a method.</li>
          <li>Third-party figures are labelled as third-party.</li>
          <li>Failed runs stay published.</li>
          <li>No score without repeatable evidence.</li>
        </ul>
        <p style="margin:0"><a href="/methodology">SpudScore methodology</a></p>
      </aside>
    </section>

    ${experiments.length === 0
      ? emptyState(
          'No experiments published yet',
          'Potato Labs publishes an experiment only when a run is complete and the method is written up. There are no results to show.',
          { href: '/products', label: 'Browse product records' },
        )
      : html`<div class="labs-grid">
          ${experiments.map(
            (experiment) => html`<a class="experiment-card" href="/labs/${experiment.slug}">
              <span class="experiment-card__meta">
                ${statusTag(experiment.verification)}
                <span>${formatDate(experiment.experiment_date ?? experiment.created_at)}</span>
                ${experimentIsDemo(experiment) ? html`<span class="tag tag--demo">Demo data</span>` : null}
              </span>
              <span class="experiment-card__title">${experiment.title}</span>
              ${experiment.question ? html`<span class="experiment-card__q">${experiment.question}</span>` : null}
              <span class="experiment-card__meta">Status: ${experiment.status}</span>
            </a>`,
          )}
        </div>`}
  </div>
  `;

  return layout(
    c,
    {
      title: 'Potato Labs — reproducible testing',
      description:
        'Independent hardware and software experiments from The Rotten Potato: method, configuration, results, limitations and reproduction instructions.',
      path: '/labs',
    },
    body,
  ).toString();
}

export function renderExperiment(
  c: Context<AppEnv>,
  experiment: ExperimentRow,
  benchmarks: BenchmarkRow[],
): string {
  const hardware = configEntries(experiment.hardware);
  const software = configEntries(experiment.software);
  const results = parseResults(experiment.results);
  const scope = scopeStatement(experiment.verification);

  const body = html`
  <div class="container">
    ${crumb(`/labs/${experiment.slug}`, experiment.title, [{ href: '/labs', label: 'Potato Labs' }])}
  </div>
  <div class="container experiment-page">
    <div class="experiment-page__main">
      <p class="article-meta">
        <a class="kicker kicker--labs" href="/labs">Potato Labs</a>
        · ${formatDate(experiment.experiment_date ?? experiment.created_at)}
        ${experimentIsDemo(experiment) ? html`<span class="tag tag--demo">Demo data</span>` : null}
      </p>
      <h1 class="experiment-title">${experiment.title}</h1>
      <p class="article-meta">${statusTag(experiment.verification)} <span class="tag">Status: ${experiment.status}</span></p>

      ${experiment.question ? html`<p class="experiment-question">${experiment.question}</p>` : null}

      <div class="scope-statement">
        <strong>What this experiment is</strong>
        ${scope}
      </div>

      ${hardware.length > 0 || software.length > 0
        ? html`<section class="experiment-section">
            <h2 class="experiment-section__title">Configuration</h2>
            ${hardware.length > 0 ? html`<h3 class="mono" style="font-size:0.75rem;color:var(--muted)">Hardware</h3>${configTable(hardware)}` : null}
            ${software.length > 0 ? html`<h3 class="mono" style="font-size:0.75rem;color:var(--muted)">Software</h3>${configTable(software)}` : null}
          </section>`
        : null}

      ${experiment.methodology
        ? html`<section class="experiment-section">
            <h2 class="experiment-section__title">Method</h2>
            <div class="prose">${markdown(experiment.methodology)}</div>
          </section>`
        : null}

      ${experiment.dataset
        ? html`<section class="experiment-section">
            <h2 class="experiment-section__title">Dataset and inputs</h2>
            <div class="prose">${markdown(experiment.dataset)}</div>
          </section>`
        : null}

      <section class="experiment-section">
        <h2 class="experiment-section__title">Results</h2>
        ${results
          ? html`${renderResults(results)}${benchmarks.length > 0 ? renderBenchmarks(benchmarks) : null}`
          : html`<p class="muted">
              No results have been published for this experiment yet.${experiment.status === 'planned' || experiment.status === 'running' ? ' The run is not complete.' : ''}
            </p>`}
      </section>

      ${experiment.limitations
        ? html`<section class="experiment-section">
            <h2 class="experiment-section__title">Limitations</h2>
            <div class="prose">${markdown(experiment.limitations)}</div>
          </section>`
        : null}

      ${experiment.repro
        ? html`<section class="experiment-section">
            <h2 class="experiment-section__title">Reproduce this experiment</h2>
            <pre class="repro-block">${experiment.repro}</pre>
          </section>`
        : null}

      ${experiment.artifacts || experiment.code_url
        ? html`<section class="experiment-section">
            <h2 class="experiment-section__title">Artifacts</h2>
            <ul>
              ${experiment.code_url ? html`<li><a href="${experiment.code_url}" rel="noopener noreferrer nofollow">Source code and scripts</a></li>` : null}
              ${configEntries(experiment.artifacts).map(
                (entry) => (entry.value.startsWith('http')
                  ? html`<li><a href="${entry.value}" rel="noopener noreferrer nofollow">${entry.label}</a></li>`
                  : html`<li>${entry.label}: <span class="mono">${entry.value}</span></li>`),
              )}
            </ul>
          </section>`
        : null}

      <p class="article-meta" style="margin-top:2rem">
        Published by Potato Labs. Third-party results are labelled and never merged into a first-party score. See the
        <a href="/methodology">methodology</a> for how lab results enter a SpudScore.
      </p>
    </div>

    <aside class="article-rail">
      <section class="article-rail__section">
        <h2 class="article-rail__title">Record</h2>
        <dl class="config-list">
          <dt>Identifier</dt><dd>${experiment.slug}</dd>
          <dt>Status</dt><dd>${experiment.status}</dd>
          <dt>Verification</dt><dd>${experiment.verification.replace(/_/g, ' ')}</dd>
          <dt>Date</dt><dd>${formatDate(experiment.experiment_date ?? experiment.created_at)}</dd>
        </dl>
      </section>
      <section class="article-rail__section">
        <h2 class="article-rail__title">Standards</h2>
        <p class="muted" style="font-size:0.8125rem">
          No test result on this page was invented or estimated. Where a figure came from a third party, the record
          says so. If a figure is missing, that is because we did not measure it.
        </p>
      </section>
    </aside>
  </div>
  `;

  return layout(
    c,
    {
      title: `${experiment.title} — Potato Labs`,
      description: experiment.question ?? experiment.title,
      path: `/labs/${experiment.slug}`,
      image: `/og/lab-${experiment.slug}.svg`,
    },
    body,
  ).toString();
}

function scopeStatement(verification: string): RawHtml {
  const map: Record<string, string> = {
    internal_verified:
      'Potato Labs ran this experiment in house, on hardware and software we controlled. The configuration is listed below and the method is reproducible.',
    reproduced:
      'This experiment reproduces a test that was first published elsewhere. We ran it ourselves and record where our numbers differ from the original.',
    third_party_reported:
      'These figures were reported by a third party. The Rotten Potato did not run this test. Treat the numbers as a report, not as our own measurement.',
    preliminary:
      'This is a preliminary run. The method is not final and the figures may change. It is not used in any SpudScore.',
    failed:
      'This run failed or was abandoned. It is published so the record is complete, and it produces no score.',
  };
  return html`${map[verification] ?? 'The verification status of this experiment is not recorded.'}`;
}

interface ConfigEntry {
  label: string;
  value: string;
}

function configEntries(json: string | null | undefined): ConfigEntry[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((item, index) =>
        typeof item === 'object' && item !== null
          ? { label: String((item as Record<string, unknown>).label ?? (item as Record<string, unknown>).key ?? `Item ${index + 1}`), value: String((item as Record<string, unknown>).value ?? '') }
          : { label: `Item ${index + 1}`, value: String(item) },
      );
    }
    if (typeof parsed === 'object' && parsed !== null) {
      return Object.entries(parsed as Record<string, unknown>).map(([key, value]) => ({
        label: key,
        value: typeof value === 'object' ? JSON.stringify(value) : String(value),
      }));
    }
    return [{ label: 'Value', value: String(parsed) }];
  } catch {
    return [{ label: 'Value', value: json }];
  }
}

function configTable(entries: ConfigEntry[]): RawHtml {
  return html`<dl class="config-list">
    ${entries.map((entry) => html`<dt>${entry.label}</dt><dd>${entry.value}</dd>`)}
  </dl>`;
}

interface ResultsData {
  columns: string[];
  rows: (string | number)[][];
  notes: string[];
}

function parseResults(json: string | null | undefined): ResultsData | null {
  if (!json) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!parsed) return null;
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return null;
    const rows = parsed.map((row) => (Array.isArray(row) ? row.map(cellValue) : [cellValue(row)]));
    const columns = rows.length > 0 ? (rows[0] as (string | number)[]).map((_, i) => `Column ${i + 1}`) : [];
    return { columns, rows, notes: [] };
  }
  if (typeof parsed === 'object') {
    const object = parsed as Record<string, unknown>;
    const columns = Array.isArray(object.columns) ? object.columns.map(String) : [];
    const rawRows = Array.isArray(object.rows) ? object.rows : [];
    const rows = rawRows.map((row) => (Array.isArray(row) ? row.map(cellValue) : [cellValue(row)]));
    const notes = Array.isArray(object.notes) ? object.notes.map(String) : [];
    if (columns.length === 0 && rows.length === 0) return null;
    return { columns, rows, notes };
  }
  return null;
}

function cellValue(value: unknown): string | number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (value === null || value === undefined) return '—';
  return String(value);
}

function renderResults(results: ResultsData): RawHtml {
  const numeric = results.rows
    .map((row) => ({ label: String(row[0] ?? ''), value: typeof row[1] === 'number' ? row[1] : Number.parseFloat(String(row[1] ?? '')) }))
    .filter((entry) => Number.isFinite(entry.value));
  const max = numeric.reduce((maxValue, entry) => Math.max(maxValue, Math.abs(entry.value)), 0);

  return html`
    ${results.columns.length > 0
      ? html`<div class="table-wrap"><table class="data-table data-table--numeric">
          <thead><tr>${results.columns.map((column) => html`<th scope="col">${column}</th>`)}</tr></thead>
          <tbody>
            ${results.rows.map((row) => html`<tr>${row.map((cell) => html`<td>${cell}</td>`)}</tr>`)}
          </tbody>
        </table></div>`
      : null}
    ${numeric.length > 1 && max > 0
      ? html`<div class="bar-chart" role="img" aria-label="Bar chart of experiment results">
          ${numeric.map(
            (entry) => html`<div class="bar">
              <span class="bar__label">${entry.label}</span>
              <span class="bar__track"><span class="bar__fill" style="width:${Math.max(1, (Math.abs(entry.value) / max) * 100).toFixed(1)}%"></span></span>
              <span class="bar__value">${entry.value}</span>
            </div>`,
          )}
        </div>`
      : null}
    ${results.notes.length > 0
      ? html`<ul class="result-notes">${results.notes.map((note) => html`<li>${note}</li>`)}</ul>`
      : null}
  `;
}

function renderBenchmarks(benchmarks: BenchmarkRow[]): RawHtml {
  return html`<h3 class="mono" style="font-size:0.75rem;color:var(--muted);margin-top:1.5rem">Raw measurements</h3>
    <div class="table-wrap"><table class="data-table data-table--numeric">
      <thead><tr><th>Test</th><th>Metric</th><th>Value</th><th>Verification</th></tr></thead>
      <tbody>
        ${benchmarks.map(
          (benchmark) => html`<tr>
            <td>${benchmark.test_label}</td>
            <td>${benchmark.metric ?? '—'}</td>
            <td>${benchmark.value} ${benchmark.unit ?? ''}</td>
            <td>${statusTag(benchmark.verification)}</td>
          </tr>`,
        )}
      </tbody>
    </table></div>`;
}

/* ------------------------------------------------------------------ */
/* The Rot Index                                                       */
/* ------------------------------------------------------------------ */

export function renderRotIndex(
  c: Context<AppEnv>,
  companies: (CompanyRow & { product_count: number })[],
  evidenceCounts: Record<string, number>,
): string {
  const withEvidence = companies.filter((company) => (evidenceCounts[company.id] ?? 0) > 0);

  const body = html`
  <div class="container">
    <section class="rot-intro">
      <p class="eyebrow">The Rot Index</p>
      <h1 class="rot-intro__title">The record behind the product.</h1>
      <p class="rot-intro__body">
        Documented privacy policies, subscription practices, security incidents, regulatory actions and public
        controversies, with the source for each entry. This is a record of evidence, not a morality score.
      </p>
    </section>

    <div class="evidence-standards">
      <strong class="mono" style="color:var(--spud);text-transform:uppercase;letter-spacing:0.08em;font-size:0.6875rem">Evidence standards</strong>
      <p style="margin:0.5rem 0 0">
        We separate a verified finding (a court filing, a regulator's decision, a company's own disclosure) from a
        reported incident and from an allegation. Companies get a right of response, and a response is published
        next to the entry. We do not publish an overall corporate morality score.
      </p>
    </div>

    ${companies.length === 0
      ? emptyState('No company records yet', 'Company records appear once we have documented evidence to publish.')
      : html`<div class="company-grid">
          ${companies.map(
            (company) => html`<a class="company-card" href="/rot-index/${company.slug}">
              <span class="company-card__name">${company.name}</span>
              <span class="company-card__count">${evidenceCounts[company.id] ?? 0} record${(evidenceCounts[company.id] ?? 0) === 1 ? '' : 's'}</span>
              <span class="company-card__meta">${company.product_count} product${company.product_count === 1 ? '' : 's'} tracked</span>
            </a>`,
          )}
        </div>`}

    <p class="muted" style="margin-top:2rem;font-size:0.8125rem">
      ${withEvidence.length} of ${companies.length} companies have at least one documented record. A company with no
      entries is not being praised; it means we have not published evidence about it yet.
    </p>
  </div>
  `;

  return layout(
    c,
    {
      title: 'The Rot Index — corporate accountability records',
      description:
        'Documented corporate accountability records: privacy policies, security incidents, subscription practices and regulator actions, with sources and company responses.',
      path: '/rot-index',
    },
    body,
  ).toString();
}

export interface EvidenceRow {
  id: string;
  topic: string;
  title: string;
  summary: string | null;
  status: string;
  source_url: string | null;
  evidence_date: string | null;
  severity: string | null;
  response_note: string | null;
}

const EVIDENCE_LABELS: Record<string, string> = {
  verified: 'Verified finding',
  reported: 'Reported',
  alleged: 'Alleged',
  response: 'Company response',
};

export function renderCompanyRecord(
  c: Context<AppEnv>,
  company: CompanyRow,
  evidence: EvidenceRow[],
  products: ProductRow[],
): string {
  const body = html`
  <div class="container">
    ${crumb(`/rot-index/${company.slug}`, company.name, [{ href: '/rot-index', label: 'The Rot Index' }])}
    <header class="company-header">
      <h1 class="company-header__title">${company.name}</h1>
      <div class="company-header__meta">
        ${company.website ? html`<a href="${company.website}" rel="noopener noreferrer nofollow">Official website</a>` : html`<span>No verified website on record</span>`}
        ${company.hq ? html`<span>${company.hq}</span>` : null}
        ${company.founded_year ? html`<span>Founded ${company.founded_year}</span>` : null}
        <span>${products.length} product${products.length === 1 ? '' : 's'} tracked</span>
      </div>
    </header>

    <div class="company-layout">
      <div>
        ${company.description ? html`<p class="page__lede" style="max-width:70ch">${company.description}</p>` : null}

        <h2 class="experiment-section__title" style="margin-top:2rem">Accountability record</h2>
        ${evidence.length === 0
          ? html`<p class="muted">No evidence entries are published for this company yet. That is not a clean bill of health; it means we have no documented finding on record.</p>`
          : html`<ul class="evidence-list">
              ${evidence.map(
                (item) => html`<li class="evidence-item">
                  <div class="evidence-item__head">
                    <span class="tag tag--e-${item.status}">${EVIDENCE_LABELS[item.status] ?? item.status}</span>
                    <span class="mono muted">${item.topic}${item.evidence_date ? ` · ${formatDate(item.evidence_date)}` : ''}</span>
                  </div>
                  <h3 class="evidence-item__title">${item.title}</h3>
                  ${item.summary ? html`<p class="evidence-item__body">${item.summary}</p>` : null}
                  ${item.response_note
                    ? html`<div class="evidence-response"><strong>Company response</strong>${item.response_note}</div>`
                    : null}
                  <div class="evidence-item__foot">
                    ${item.source_url
                      ? html`<a href="${item.source_url}" rel="noopener noreferrer nofollow">Primary source</a>`
                      : html`<span>Source not published</span>`}
                    ${item.severity ? html`<span>Severity: ${item.severity}</span>` : null}
                  </div>
                </li>`,
              )}
            </ul>`}

        <div class="evidence-standards" style="margin-top:1.5rem">
          <p style="margin:0">
            An entry here is a documented record, not an accusation of illegality. Allegations are labelled as such,
            and the company's published response is shown when one exists. To submit a correction or a response, see
            the <a href="/corrections">corrections process</a>.
          </p>
        </div>
      </div>

      <aside class="article-rail">
        <section class="article-rail__section">
          <h2 class="article-rail__title">Products tracked</h2>
          ${products.length === 0
            ? html`<p class="muted" style="font-size:0.8125rem">No products from this company are in the database yet.</p>`
            : products.map(
                (product) => html`<div class="rail-product">
                  <div>
                    <a class="rail-product__name" href="/product/${product.slug}">${product.name}</a>
                    <span class="rail-product__meta">${product.price_cents === null ? 'Price not verified' : ''}</span>
                  </div>
                  ${scoreBadge(product.spudscore, product.score_status, { size: 'sm' })}
                </div>`,
              )}
        </section>
        <section class="article-rail__section">
          <h2 class="article-rail__title">About this index</h2>
          <p class="muted" style="font-size:0.8125rem">
            Records are added when a source can be linked and dated. The index does not rank companies and has no
            aggregate score.
          </p>
        </section>
      </aside>
    </div>
  </div>
  `;

  return layout(
    c,
    {
      title: `${company.name} — The Rot Index`,
      description: company.description ?? `Documented accountability record for ${company.name}.`,
      path: `/rot-index/${company.slug}`,
    },
    body,
  ).toString();
}

/* ------------------------------------------------------------------ */
/* Corrections                                                        */
/* ------------------------------------------------------------------ */

export function renderCorrections(c: Context<AppEnv>, corrections: CorrectionRecord[]): string {
  const body = html`
  <div class="container policy-page">
    <header class="policy-header">
      <p class="eyebrow">Transparency</p>
      <h1 class="policy-title">Corrections</h1>
      <p class="policy-meta">Public log · every correction stays on the record</p>
    </header>

    <div class="policy-body">
      <p>
        We make mistakes. When we do, we fix the article and record the change here rather than editing quietly.
        Corrections are dated, tied to the article or product record, and kept permanently.
      </p>
      <h2>How to report an error</h2>
      <p>
        Send the page address, the sentence you believe is wrong, and a source that demonstrates the correct fact.
        Reports go through the contact route listed on the <a href="/contact">contact page</a>. If the contact address
        is not yet configured, that page says so.
      </p>
      <h2>What happens next</h2>
      <ul>
        <li>An editor checks the claim against the source.</li>
        <li>If the article is wrong, it is corrected and the correction is logged with a date.</li>
        <li>If the error changes the substance of a rating, the affected score is recalculated and its history shows the change.</li>
        <li>If a correction cannot be verified, we explain that in the response.</li>
      </ul>
      <h2>Retractions</h2>
      <p>
        If an article's central claim cannot be supported, it is retracted rather than deleted. The retraction notice
        stays on the page with the reason. Deleting an article would erase the record of what we published.
      </p>
    </div>

    <h2 class="experiment-section__title" style="margin-top:2.5rem">Published corrections</h2>
    ${corrections.length === 0
      ? html`<p class="muted">No corrections have been published yet.</p>`
      : html`<ul class="corrections-list">
          ${corrections.map(
            (correction) => html`<li class="correction-item">
              <p class="correction-item__date">${formatDate(correction.published_at ?? correction.created_at)}</p>
              <p class="correction-item__summary">${correction.summary}</p>
              ${correction.detail ? html`<p class="correction-item__detail">${correction.detail}</p>` : null}
              <p class="mono" style="font-size:0.6875rem;margin:0">
                ${correction.article_slug
                  ? html`<a href="/article/${correction.article_slug}">${correction.article_title ?? 'Affected article'}</a>`
                  : correction.product_slug
                    ? html`<a href="/product/${correction.product_slug}">${correction.product_name ?? 'Affected product'}</a>`
                    : html`<span>Record not linked</span>`}
              </p>
            </li>`,
          )}
        </ul>`}
  </div>
  `;

  return layout(
    c,
    {
      title: 'Corrections',
      description: 'Public corrections log for The Rotten Potato: dated changes, corrections and retractions.',
      path: '/corrections',
    },
    body,
  ).toString();
}
