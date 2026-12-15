import { html, raw, type RawHtml } from '../../lib/html';
import type { ProductRow, ArticleRow } from '../../lib/repo';
import { truncate } from '../../lib/html';
import { IMG, mediaSrc, demoTag, money, type ApprovedMedia } from '../shared';
import { verdictFor } from '../../lib/brand';

/** Pieces shared by every reference-design page. */

export function icon(name: 'chip' | 'flask' | 'layers' | 'doc' | 'arrow' | 'check' | 'cross' | 'potato' | 'compare' | 'star' | 'cpu' | 'software' | 'future' | 'terminal' | 'cloud'): RawHtml {
  const paths: Record<string, string> = {
    chip: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    flask: '<path d="M9 3h6M10 3v5L4.6 17.4A2 2 0 0 0 6.4 20h11.2a2 2 0 0 0 1.8-2.6L14 8V3"/><path d="M7.5 14h9"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    doc: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v5h4M9 12h6M9 16h6"/>',
    arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    cross: '<path d="M5 5l14 14M19 5 5 19"/>',
    potato: '<path d="M12 3c5 0 9 3 9 8s-4 10-9 10-9-4-9-9 4-9 9-9Z"/><circle cx="9" cy="10" r="1"/><circle cx="14" cy="14" r="1"/>',
    compare: '<path d="M4 7h10M4 17h10M17 4l3 3-3 3M17 14l3 3-3 3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8L12 3Z"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    software: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 8h18M8 20h8"/>',
    terminal: '<rect x="3" y="4" width="18" height="15" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18Z"/>',
    future: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/><circle cx="12" cy="12" r="3"/>',
  };
  return raw(
    `<svg class="rp-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`,
  );
}

/** Some fields hold a JSON array of short strings; render them as a list. */
export function listText(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  } catch {
    /* plain text, not JSON */
  }
  return [value];
}

export type ProductRecordKind = 'software' | 'service' | 'model';

export interface ProductRecordInfo {
  kind: ProductRecordKind;
  label: string;
}

/**
 * Categories whose records are software, services or downloadable models rather
 * than physical products. They get a category illustration instead of an
 * empty photo frame. No manufacturer logo or product screenshot is implied.
 */
export const PRODUCT_RECORD_CATEGORIES: Record<string, ProductRecordInfo> = {
  'ai-coding-agents': { kind: 'software', label: 'AI coding agent' },
  'ai-assistants': { kind: 'software', label: 'AI assistant tool' },
  'developer-tools': { kind: 'software', label: 'Developer tool' },
  'operating-systems': { kind: 'software', label: 'Operating system' },
  'homelab-software': { kind: 'software', label: 'Homelab software' },
  'ai-applications': { kind: 'software', label: 'AI application' },
  'local-ai-models': { kind: 'model', label: 'Local AI model' },
  'ai-subscriptions': { kind: 'service', label: 'AI subscription' },
  hosting: { kind: 'service', label: 'Hosting service' },
  software: { kind: 'software', label: 'Software' },
};

export function productRecordInfo(category: string | null | undefined): ProductRecordInfo | null {
  if (!category) return null;
  return PRODUCT_RECORD_CATEGORIES[category] ?? null;
}

export function categoryIcon(slug: string): RawHtml {
  const record = productRecordInfo(slug);
  if (record) {
    if (record.kind === 'model') return icon('layers');
    if (record.kind === 'service') return icon('cloud');
    if (slug === 'ai-coding-agents' || slug === 'ai-assistants' || slug === 'developer-tools') return icon('terminal');
    return icon('software');
  }
  if (slug === 'ai') return icon('cpu');
  if (slug === 'hardware') return icon('chip');
  return icon('future');
}

/** The database stores the status as text; the verdict bands take a closed set. */
function statusOf(status: string): 'rated' | 'provisional' | 'unrated' {
  return status === 'rated' || status === 'provisional' ? status : 'unrated';
}

/**
 * Colour tone for a score. Thresholds follow the verdict bands in brand.ts, so
 * a blue chip and the words next to it cannot disagree.
 */
export function tone(score: number | null): 'great' | 'good' | 'meh' | 'bad' | 'none' {
  if (score == null) return 'none';
  const band = verdictFor(score, 'rated').key;
  if (band === 'golden-spud') return 'great';
  if (band === 'crispy' || band === 'decent-tater') return 'good';
  if (band === 'half-baked') return 'meh';
  return 'bad';
}

/**
 * Score chip. The number, then the verdict label from the central bands. The
 * title carries the evidence status, so a provisional score is never mistaken
 * for a settled verdict on a crowded card.
 */
export function scoreChip(product: Pick<ProductRow, 'spudscore' | 'score_status'>): RawHtml {
  const value = product.spudscore;
  const verdict = verdictFor(value, statusOf(product.score_status));
  const statusNote = value == null ? 'No score yet' : product.score_status === 'provisional' ? 'Provisional score' : 'Rated';
  const title =
    value == null
      ? `${verdict.label}. ${verdict.line} Not enough evidence for a SpudScore.`
      : `${statusNote}: SpudScore ${value.toFixed(1)} · ${verdict.label}. ${verdict.line}`;
  return html`<span class="score-chip score-chip--${tone(value)} score-chip--${product.score_status}" title="${title}">
    <b>${value == null ? '—' : value.toFixed(1)}</b>
    <span>${verdict.label}</span>
  </span>`;
}

export function tag(text: string, variant: 'blue' | 'green' | 'amber' | 'muted' = 'blue'): RawHtml {
  return html`<span class="rp-tag rp-tag--${variant}">${text}</span>`;
}

/** One abstract category illustration, built from CSS and markup only. */
function recordIllustration(kind: ProductRecordKind): RawHtml {
  if (kind === 'model') {
    return html`<span class="rp-precord rp-precord--model" aria-hidden="true">
      <span class="rp-precord__window">
        <span class="rp-precord__chrome"><i></i><i></i><i></i></span>
        <span class="rp-precord__layers"><span></span><span></span><span></span></span>
      </span>
    </span>`;
  }
  if (kind === 'service') {
    return html`<span class="rp-precord rp-precord--service" aria-hidden="true">
      <span class="rp-precord__window">
        <span class="rp-precord__chrome"><i></i><i></i><i></i></span>
        <span class="rp-precord__nodes">
          <span class="rp-precord__node"></span><span class="rp-precord__link"></span>
          <span class="rp-precord__node rp-precord__node--core"></span><span class="rp-precord__link"></span>
          <span class="rp-precord__node"></span>
        </span>
      </span>
    </span>`;
  }
  return html`<span class="rp-precord rp-precord--software" aria-hidden="true">
    <span class="rp-precord__window">
      <span class="rp-precord__chrome"><i></i><i></i><i></i></span>
      <span class="rp-precord__body">
        <span class="rp-precord__row"><span class="rp-precord__prompt">&gt;</span><span class="rp-precord__bar"></span></span>
        <span class="rp-precord__row"><span class="rp-precord__bar"></span></span>
        <span class="rp-precord__row"><span class="rp-precord__bar"></span></span>
        <span class="rp-precord__row"><span class="rp-precord__prompt">&gt;</span><span class="rp-precord__cursor"></span></span>
      </span>
    </span>
  </span>`;
}

/**
 * The only allowed ways to show a product: an approved, provenance-checked
 * image from product_media, a category illustration for software/service/model
 * records, or an honest branded placeholder for physical products. There is no
 * fallback photo and no generated product render anywhere in this design.
 */
export function productVisual(opts: {
  name: string;
  media: ApprovedMedia | null | undefined;
  size?: 'card' | 'hero' | 'compare';
  eager?: boolean;
  category?: string | null;
}): RawHtml {
  const size = opts.size ?? 'card';
  const src = opts.media ? mediaSrc(opts.media) : null;
  if (opts.media && src) {
    const kind = opts.media.kind === 'logo' ? 'Logo' : opts.media.kind === 'screenshot' ? 'Screenshot' : 'Photograph';
    const sizeAttrs = opts.media.width && opts.media.height ? raw(`width="${opts.media.width}" height="${opts.media.height}"`) : null;
    return html`<img
      src="${src}"
      alt="${kind} of ${opts.name}"
      ${sizeAttrs}
      loading="${opts.eager ? 'eager' : 'lazy'}"
      decoding="async"
    />`;
  }
  const record = productRecordInfo(opts.category);
  if (record) {
    const kindLabel = record.kind === 'service' ? 'Service' : record.kind === 'model' ? 'Model' : 'Software';
    return html`<span class="rp-pmedia rp-pmedia--${size} rp-pmedia--record rp-pmedia--${record.kind}" role="img" aria-label="${record.label} category illustration for ${opts.name}. No verified logo or screenshot is on file.">
      ${recordIllustration(record.kind)}
      <span class="rp-pmedia__copy">
        <span class="rp-pmedia__flag">${kindLabel} record · illustration</span>
        <span class="rp-pmedia__line">${size === 'hero'
          ? `${record.label}. No authorised logo or screenshot is on file; this panel is a category illustration, not a product screenshot.`
          : `${record.label}. No verified logo or screenshot on file.`}</span>
      </span>
    </span>`;
  }
  return html`<span class="rp-pmedia rp-pmedia--${size}" role="img" aria-label="No verified product image is available for ${opts.name}">
    ${size === 'hero' ? null : html`<span class="rp-pmedia__glyph" aria-hidden="true">${categoryIcon(opts.category ?? '')}</span>`}
    <img
      class="${size === 'hero' ? 'rp-pmedia__art' : 'rp-pmedia__mark'}"
      src="${size === 'hero' ? IMG.mascotCloseUp480 : '/img/logo-mark.svg'}"
      alt=""
      ${size === 'hero' ? raw('width="480" height="444"') : raw('width="72" height="72"')}
      loading="lazy"
      decoding="async"
    />
    <span class="rp-pmedia__copy">
      <span class="rp-pmedia__flag">No verified image</span>
      <span class="rp-pmedia__line">${size === 'hero'
        ? 'We publish a photo only when we can verify the product, the source and the licence.'
        : 'No verified photo yet. We do not fake one.'}</span>
    </span>
  </span>`;
}

/** Visible breadcrumb trail; pair it with breadcrumbNode() in JSON-LD. */
export function breadcrumbNav(items: { name: string; href?: string }[]): RawHtml {
  return html`<nav class="rp-wrap rp-crumbs" aria-label="Breadcrumb">
    ${items.map((item, index) =>
      html`${index > 0 ? html`<span aria-hidden="true">/</span>` : null}${item.href
        ? html`<a href="${item.href}">${item.name}</a>`
        : html`<b aria-current="page">${item.name}</b>`}`,
    )}
  </nav>`;
}

export function sectionHead(title: string, opts: { href?: string; link?: string; note?: string } = {}): RawHtml {
  return html`<div class="rp-section-head">
    <h2>${title}</h2>
    ${opts.note ? html`<p>${opts.note}</p>` : null}
    ${opts.href ? html`<a class="rp-section-head__link" href="${opts.href}">${opts.link ?? 'See all'} ${icon('arrow')}</a>` : null}
  </div>`;
}

export function productCard(product: ProductRow & { review_count?: number | null; media?: ApprovedMedia | null }, opts: { readTime?: string } = {}): RawHtml {
  return html`<article class="rp-pcard">
    <a class="rp-pcard__media" href="/product/${product.slug}">
      ${productVisual({ name: product.name, media: product.media ?? null, category: product.category_slug })}
      ${scoreChip(product)}
      ${demoTag(product.is_demo)}
    </a>
    <div class="rp-pcard__body">
      <p class="rp-kicker">${product.category_name ?? product.category_slug}</p>
      <h3><a href="/product/${product.slug}">${product.name}</a></h3>
      <p class="rp-pcard__meta">
        <span>${product.company_name ?? 'Independent'}</span>
        <span>${money(product)}</span>
        ${product.review_count
          ? html`<span>${product.review_count} independent review${product.review_count === 1 ? '' : 's'}</span>`
          : null}
      </p>
      ${opts.readTime ? html`<p class="rp-pcard__foot">${opts.readTime}</p>` : null}
    </div>
  </article>`;
}

function divisionLabel(division: string): string {
  if (division === 'labs') return 'Potato Labs';
  if (division === 'deep_fried') return 'Deep Fried';
  if (division === 'fresh_spuds') return 'Fresh Spuds';
  return 'The Daily Rot';
}

/** Lead editorial story: one image, one headline, no card chrome. */
/**
 * Lead story. A provenanced image is used when there is one; otherwise the
 * cover is typographic. The mascot is not the default illustration for news.
 */
export function leadStory(article: ArticleRow, opts: { image?: string; minutes: number; imageKind?: string; imageCredit?: string | null }): RawHtml {
  // No provenanced image: lead with the words, not with an empty picture frame.
  if (!opts.image) {
    return html`<article class="rp-lead rp-lead--text">
      <div class="rp-lead__body">
        <p class="rp-kicker">${divisionLabel(article.division)} ${demoTag(article.is_demo)}</p>
        <h3><a href="/article/${article.slug}">${article.title}</a></h3>
        <p class="rp-lead__dek">${truncate(article.dek ?? '', 200)}</p>
        <p class="rp-lead__meta">${opts.minutes} min read · <a href="/article/${article.slug}">Read it ${icon('arrow')}</a></p>
      </div>
    </article>`;
  }
  const fit = opts.imageKind === 'Diagram' || opts.imageKind === 'Chart' ? ' rp-lead__media--fit' : '';
  return html`<article class="rp-lead">
    <a class="rp-lead__media${fit}" href="/article/${article.slug}">
      <img src="${opts.image}" alt="${opts.imageKind ?? 'Illustration'} for ${article.title}" width="640" height="420" fetchpriority="high" decoding="async" />
      <span class="rp-ecard__kind">${opts.imageKind ?? 'Illustration'}</span>
    </a>
    <div class="rp-lead__body">
      <p class="rp-kicker">${divisionLabel(article.division)} ${demoTag(article.is_demo)}</p>
      <h3><a href="/article/${article.slug}">${article.title}</a></h3>
      <p class="rp-lead__dek">${truncate(article.dek ?? '', 170)}</p>
      <p class="rp-lead__meta">${opts.minutes} min read${opts.imageCredit ? ` · ${opts.imageCredit}` : ''}</p>
    </div>
  </article>`;
}

/** Compact editorial row: typography only, so the lead story keeps the image. */
export function storyRow(article: ArticleRow, opts: { minutes: number }): RawHtml {
  return html`<article class="rp-strow">
    <p class="rp-kicker">${divisionLabel(article.division)} ${demoTag(article.is_demo)}</p>
    <h3><a href="/article/${article.slug}">${article.title}</a></h3>
    <p class="rp-strow__dek">${truncate(article.dek ?? '', 95)}</p>
    <p class="rp-strow__meta">${opts.minutes} min read</p>
  </article>`;
}

export function articleCard(article: ArticleRow, opts: { image?: string; imageKind?: string; minutes: number; kind?: string }): RawHtml {
  const fit = opts.imageKind === 'Diagram' || opts.imageKind === 'Chart' ? ' rp-ecard__media--fit' : '';
  return html`<article class="rp-ecard">
    <a class="rp-ecard__media${fit}" href="/article/${article.slug}">
      ${opts.image
        ? html`<img src="${opts.image}" alt="${opts.imageKind ?? 'Illustration'} for ${article.title}" width="640" height="420" loading="lazy" decoding="async" />
            <span class="rp-ecard__kind">${opts.imageKind ?? 'Illustration'}</span>`
        : html`<span class="rp-ecard__noimg"><span>${divisionLabel(article.division)}</span></span>`}
      <span class="rp-ecard__tag">${article.division === 'labs' ? 'Labs' : article.division === 'deep_fried' ? 'Deep Fried' : article.division === 'fresh_spuds' ? 'Fresh Spuds' : 'News'} ${demoTag(article.is_demo)}</span>
    </a>
    <div class="rp-ecard__body">
      <h3><a href="/article/${article.slug}">${article.title}</a></h3>
      <p>${truncate(article.dek ?? '', 120)}</p>
      <p class="rp-ecard__meta">${opts.minutes} min read</p>
    </div>
  </article>`;
}

export interface ChannelBar {
  label: string;
  value: number | null;
  note?: string;
}

/** SpudScore panel: only real channel values, bars scaled 0–100. */
export function spudPanel(opts: {
  product: ProductRow;
  bars: ChannelBar[];
  reviewsLabel: string;
  compact?: boolean;
}): RawHtml {
  const value = opts.product.spudscore;
  const state = tone(value);
  const verdict = verdictFor(value, statusOf(opts.product.score_status));
  const mascot = state === 'bad' ? IMG.mascotNo480 : value == null ? IMG.mascotCloseUp480 : null;
  return html`<div class="rp-spud ${opts.compact ? 'rp-spud--compact' : ''}">
    <div class="rp-spud__head">
      <img src="/img/logo-mark.svg" alt="" width="44" height="44" />
      <span class="rp-spud__title">SpudScore<sup>™</sup></span>
      <span class="rp-spud__status">${value == null ? 'No score' : opts.product.score_status === 'rated' ? 'Rated' : 'Provisional'}</span>
    </div>
    <p class="rp-spud__product"><a href="/product/${opts.product.slug}">${opts.product.name}</a></p>
    <div class="rp-spud__numrow">
      <p class="rp-spud__number ${value == null ? 'is-empty' : ''}">${value == null ? '—' : value.toFixed(1)}<span>/100</span></p>
      ${mascot ? html`<img class="rp-spud__mascot" src="${mascot}" alt="" width="90" height="82" loading="lazy" decoding="async" />` : null}
    </div>
    <p class="rp-spud__verdict"><b>${verdict.label}</b> ${verdict.line}</p>
    <ul class="rp-bars">
      ${opts.bars.map(
        (bar) => html`<li class="rp-bar rp-bar--${bar.value == null ? 'none' : tone(bar.value)}">
          <span class="rp-bar__label">${bar.label}</span>
          <span class="rp-bar__value">${bar.value == null ? (bar.note ?? 'No data') : `${bar.value.toFixed(0)}%`}</span>
          <span class="rp-bar__track"><span class="rp-bar__fill" style="width:${bar.value == null ? 0 : Math.max(2, Math.min(100, bar.value))}%"></span></span>
        </li>`,
      )}
    </ul>
    <p class="rp-spud__foot">${opts.reviewsLabel} · <a href="/methodology">How we score</a></p>
  </div>`;
}
