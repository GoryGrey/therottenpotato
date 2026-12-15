/**
 * Structured data and URL helpers for the public site.
 *
 * Pure functions only: every page builds its JSON-LD from real stored rows
 * (or from nothing). There is no invented rating, review count, author or
 * social profile in any node here.
 */
import { BRAND } from '../../lib/site';
import { BRAND_IDENTITY } from '../../lib/brand';

export type JsonLdNode = Record<string, unknown>;

export function absoluteUrl(origin: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = origin.replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function organizationId(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/#organization`;
}

export function organizationNode(origin: string): JsonLdNode {
  const base = origin.replace(/\/+$/, '');
  return {
    '@type': 'Organization',
    '@id': `${base}/#organization`,
    name: BRAND.name,
    url: `${base}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${base}/img/logo-mark.svg`,
    },
    slogan: BRAND_IDENTITY.slogan,
    description: BRAND.description,
    foundingDate: BRAND_IDENTITY.founded,
  };
}

export function webSiteNode(origin: string): JsonLdNode {
  const base = origin.replace(/\/+$/, '');
  return {
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    name: BRAND.name,
    url: `${base}/`,
    description: BRAND.description,
    inLanguage: 'en-GB',
    publisher: { '@id': `${base}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${base}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export interface Crumb {
  name: string;
  href?: string;
}

export function breadcrumbNode(origin: string, crumbs: Crumb[]): JsonLdNode {
  const base = origin.replace(/\/+$/, '');
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      ...(crumb.href ? { item: crumb.href.startsWith('http') ? crumb.href : `${base}${crumb.href}` } : {}),
    })),
  };
}

/** Wrap one or more nodes in a single JSON-LD graph. */
export function jsonLdGraph(...nodes: (JsonLdNode | null | undefined)[]): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@graph': nodes.filter((node): node is JsonLdNode => Boolean(node)),
  };
}

export function isoDuration(minutes: number): string {
  return `PT${Math.max(1, Math.round(minutes))}M`;
}

export interface ArticleLdInput {
  origin: string;
  slug: string;
  title: string;
  dek: string | null;
  authorName: string;
  authorRole?: string | null;
  published: string;
  modified?: string | null;
  divisionName: string;
  seriesName?: string | null;
  heroUrl?: string | null;
  wordCount: number;
  minutes: number;
  products?: { name: string; slug: string }[];
}

export function newsArticleNode(input: ArticleLdInput): JsonLdNode {
  const base = input.origin.replace(/\/+$/, '');
  const url = `${base}/article/${input.slug}`;
  const image = input.heroUrl
    ? [input.heroUrl.startsWith('http') ? input.heroUrl : `${base}${input.heroUrl}`]
    : [`${base}/og/article-${input.slug}.svg`];
  return {
    '@type': 'NewsArticle',
    '@id': `${url}#article`,
    headline: input.title,
    description: input.dek ?? undefined,
    url,
    datePublished: input.published,
    dateModified: input.modified ?? input.published,
    author: {
      '@type': 'Organization',
      name: input.authorName,
      url: `${base}/about`,
    },
    publisher: { '@id': organizationId(base) },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image,
    articleSection: input.divisionName,
    ...(input.seriesName ? { keywords: input.seriesName } : {}),
    wordCount: input.wordCount,
    timeRequired: isoDuration(input.minutes),
    inLanguage: 'en-GB',
    isAccessibleForFree: true,
    ...(input.products && input.products.length > 0
      ? {
          about: input.products.map((product) => ({
            '@type': 'Product',
            name: product.name,
            url: `${base}/product/${product.slug}`,
          })),
        }
      : {}),
  };
}

export interface ProductLdInput {
  origin: string;
  slug: string;
  name: string;
  summary: string | null;
  description: string | null;
  categoryName: string | null;
  companyName: string | null;
  priceCents: number | null;
  priceCurrency: string | null;
  spudscore: number | null;
  scoreStatus: string;
  scoreConfidence: string | null;
  imageUrl: string | null;
}

export function productNode(input: ProductLdInput): JsonLdNode {
  const base = input.origin.replace(/\/+$/, '');
  const url = `${base}/product/${input.slug}`;
  const statusLabel =
    input.spudscore == null || input.scoreStatus === 'unrated'
      ? 'Unrated'
      : input.scoreStatus === 'provisional'
        ? 'Provisional'
        : 'Rated';
  return {
    '@type': 'Product',
    '@id': `${url}#product`,
    name: input.name,
    description: input.summary ?? input.description ?? undefined,
    url,
    ...(input.companyName ? { brand: { '@type': 'Brand', name: input.companyName } } : {}),
    ...(input.categoryName ? { category: input.categoryName } : {}),
    ...(input.imageUrl
      ? { image: [input.imageUrl.startsWith('http') ? input.imageUrl : `${base}${input.imageUrl}`] }
      : {}),
    ...(input.priceCents != null
      ? {
          offers: {
            '@type': 'Offer',
            price: (input.priceCents / 100).toFixed(2),
            priceCurrency: input.priceCurrency ?? 'USD',
            url,
          },
        }
      : {}),
    additionalProperty: [
      {
        '@type': 'PropertyValue',
        name: 'SpudScore',
        value: input.spudscore == null ? 'Unrated' : input.spudscore.toFixed(1),
      },
      {
        '@type': 'PropertyValue',
        name: 'Evidence status',
        value: statusLabel,
      },
      ...(input.scoreConfidence
        ? [
            {
              '@type': 'PropertyValue',
              name: 'Evidence confidence',
              value: input.scoreConfidence,
            },
          ]
        : []),
    ],
  };
}

export function collectionPageNode(opts: {
  origin: string;
  path: string;
  name: string;
  description: string;
  items?: { name: string; slug: string }[];
  /** Path prefix for items. Defaults to articles. */
  itemBase?: string;
}): JsonLdNode {
  const base = opts.origin.replace(/\/+$/, '');
  const url = `${base}${opts.path}`;
  return {
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    name: opts.name,
    description: opts.description,
    url,
    isPartOf: { '@id': `${base}/#website` },
    ...(opts.items && opts.items.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: opts.items.map((item, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              url: `${base}${opts.itemBase ?? '/article/'}${item.slug}`,
              name: item.name,
            })),
          },
        }
      : {}),
  };
}
