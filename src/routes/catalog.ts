import { Hono } from 'hono';
import type { AppEnv } from '../lib/env';
import { html } from '../lib/html';
import { layout } from '../views/layout';
import {
  categoryCounts,
  getCategory,
  getCompany,
  listCategories,
  listCompanies,
  listProducts,
  searchAll,
  type CategoryRow,
  type CompanyRow,
} from '../lib/repo';
import { formatNumber, pluralize } from '../lib/format';
import { profileFor } from '../lib/spudscore';
import { emptyState, pagination, sectionHeader } from '../views/components';
import {
  activeFilterChips,
  breadcrumb,
  breadcrumbJsonLd,
  buildUrl,
  catalogToolbar,
  categoryEntry,
  categorySuggestions,
  companyHeader,
  companyList,
  emptyProductState,
  filterPanel,
  groupCategories,
  itemListJsonLd,
  ledgerFootNote,
  parseListingQuery,
  productLedger,
  scoringDimensionsBlock,
  searchResultsBlock,
  CATEGORY_PER_PAGE,
  PRICING_OPTIONS,
  PRODUCTS_PER_PAGE,
  RATING_OPTIONS,
  SORT_OPTIONS,
  type ParsedListingQuery,
} from '../views/catalog';

export const routes = new Hono<AppEnv>();

/** Builds the removable filter chips for a listing. */
function chipsFor(
  path: string,
  filters: ParsedListingQuery,
  lookups: { categories?: CategoryRow[]; companies?: CompanyRow[] },
): { label: string; href: string }[] {
  const values: Record<string, string> = {
    q: filters.q,
    category: filters.category,
    company: filters.company,
    pricing: filters.pricing,
    rating: filters.rating,
    platform: filters.platform,
    sort: filters.sort,
  };
  const without = (key: string) => buildUrl(path, { ...values, [key]: '' });
  const chips: { label: string; href: string }[] = [];

  if (filters.q) chips.push({ label: `Search: “${filters.q}”`, href: without('q') });
  if (filters.category) {
    const name = lookups.categories?.find((cat) => cat.slug === filters.category)?.name ?? filters.category;
    chips.push({ label: `Category: ${name}`, href: without('category') });
  }
  if (filters.company) {
    const name = lookups.companies?.find((company) => company.slug === filters.company)?.name ?? filters.company;
    chips.push({ label: `Maker: ${name}`, href: without('company') });
  }
  if (filters.pricing) {
    const label = PRICING_OPTIONS.find((option) => option.value === filters.pricing)?.label ?? filters.pricing;
    chips.push({ label: `Pricing: ${label.toLowerCase()}`, href: without('pricing') });
  }
  if (filters.rating) {
    const label = RATING_OPTIONS.find((option) => option.value === filters.rating)?.label ?? filters.rating;
    chips.push({ label: `Status: ${label.split(':')[0]?.toLowerCase()}`, href: without('rating') });
  }
  if (filters.platform) chips.push({ label: `Platform: ${filters.platform}`, href: without('platform') });
  if (filters.sort !== 'relevance') {
    const label = SORT_OPTIONS.find((option) => option.value === filters.sort)?.label ?? filters.sort;
    chips.push({ label: `Sort: ${label}`, href: without('sort') });
  }
  return chips;
}

routes.get('/products', async (c) => {
  const demo = c.get('demoMode');
  const origin = c.get('origin');
  const filters = parseListingQuery(c.req.query());

  const [result, categories, companies] = await Promise.all([
    listProducts(c.env.DB, {
      q: filters.q || undefined,
      category: filters.category || undefined,
      company: filters.company || undefined,
      pricing: filters.pricing || undefined,
      rating: filters.rating || undefined,
      platform: filters.platform || undefined,
      sort: filters.sort,
      page: filters.page,
      perPage: PRODUCTS_PER_PAGE,
      demo,
    }),
    listCategories(c.env.DB),
    listCompanies(c.env.DB, demo),
  ]);

  const chips = chipsFor('/products', filters, { categories, companies });
  const pageUrl = buildUrl('/products', {
    q: filters.q,
    category: filters.category,
    company: filters.company,
    pricing: filters.pricing,
    rating: filters.rating,
    platform: filters.platform,
    sort: filters.sort,
  });

  const jsonLd: unknown[] = [];
  if (result.rows.length > 0 && !filters.hasFilters) {
    jsonLd.push(itemListJsonLd('All products tracked by The Rotten Potato', result.rows, origin, 1));
  }
  jsonLd.push(
    breadcrumbJsonLd(
      [
        { label: 'Home', href: '/' },
        { label: 'Products', href: '/products' },
      ],
      origin,
    ),
  );

  const body = html`<div class="container catalog-page">
    <header class="catalog-head">
      ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Products' }])}
      <p class="eyebrow">Product database</p>
      <h1 class="catalog-head__title">All products, with the evidence attached</h1>
      <p class="catalog-head__lede">
        Every record states what is known, what the maker claims, and what is still unverified. Products without
        enough independent evidence are marked unrated, and that is a valid result.
      </p>
      <p class="catalog-head__meta mono">
        ${pluralize(result.total, 'record')} · ${pluralize(categories.length, 'category', 'categories')} ·
        ${pluralize(companies.length, 'company', 'companies')}
      </p>
    </header>

    <div class="catalog">
      <aside class="catalog__rail">
        ${filterPanel({
          formId: 'product-filters',
          action: '/products',
          values: {
            q: filters.q,
            category: filters.category,
            company: filters.company,
            pricing: filters.pricing,
            rating: filters.rating,
            platform: filters.platform,
          },
          categories,
          companies,
          show: { q: true, category: true, company: true, pricing: true, rating: true, platform: true },
          hidden: filters.sort !== 'relevance' ? { sort: filters.sort } : undefined,
        })}
      </aside>

      <div class="catalog__main">
        ${activeFilterChips(chips, '/products')}
        ${catalogToolbar({
          total: result.total,
          page: result.page,
          perPage: result.perPage,
          shown: result.rows.length,
          sort: filters.sort,
          sortId: 'product-sort',
          action: '/products',
          hidden: {
            q: filters.q,
            category: filters.category,
            company: filters.company,
            pricing: filters.pricing,
            rating: filters.rating,
            platform: filters.platform,
          },
        })}
        ${result.rows.length === 0
          ? emptyProductState(filters.hasFilters, '/products')
          : productLedger(result.rows, { demo })}
        ${pagination(result.page, result.pages, pageUrl)}
        ${ledgerFootNote()}
      </div>
    </div>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: 'All products',
        description:
          'Browse every product record in The Rotten Potato database: ratings, evidence status, pricing and specifications, filtered by category, maker and platform.',
        path: '/products',
        noindex: filters.hasFilters,
        jsonLd,
      },
      body,
    ).toString(),
  );
});

routes.get('/categories', async (c) => {
  const demo = c.get('demoMode');
  const origin = c.get('origin');
  const [categories, counts] = await Promise.all([listCategories(c.env.DB), categoryCounts(c.env.DB, demo)]);
  const groups = groupCategories(categories);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  const body = html`<div class="container catalog-page">
    ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Categories' }])}
    <header class="catalog-head">
      <p class="eyebrow">Coverage</p>
      <h1 class="catalog-head__title">Categories</h1>
      <p class="catalog-head__lede">
        Coverage grows in the order the evidence exists: AI tools, AI subscriptions, local models, affordable
        hardware and homelab technology first. A category with no records is a gap we have not filled yet, not a
        verdict.
      </p>
      <p class="catalog-head__meta mono">
        ${pluralize(groups.length, 'top-level category', 'top-level categories')} · ${pluralize(total, 'product record')}
      </p>
    </header>

    ${groups.length === 0
      ? emptyState('No categories yet', 'Categories are seeded with the product database.')
      : html`<div class="cat-index">
          ${groups.map((group) => categoryEntry(group.category, group.children, counts))}
        </div>`}

    <div class="notice notice--evidence cat-index__note">
      <h2 class="notice__title">Why some categories look empty</h2>
      <p class="notice__body">
        Records are added when there is a public document, measurement or independent review to attach to them. We do
        not generate filler pages to look complete.
      </p>
      <p class="notice__foot"><a href="/products">Browse all ${formatNumber(total)} records</a> · <a href="/methodology">SpudScore methodology</a></p>
    </div>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: 'Technology categories',
        description:
          'Every technology category covered by The Rotten Potato, from AI coding agents and local models to mini PCs, single-board computers and homelab software.',
        path: '/categories',
        jsonLd: [
          breadcrumbJsonLd(
            [
              { label: 'Home', href: '/' },
              { label: 'Categories', href: '/categories' },
            ],
            origin,
          ),
        ],
      },
      body,
    ).toString(),
  );
});

routes.get('/category/:slug', async (c) => {
  const demo = c.get('demoMode');
  const origin = c.get('origin');
  const slug = c.req.param('slug');
  const category = await getCategory(c.env.DB, slug);
  if (!category) return c.notFound();

  const filters = parseListingQuery({ ...c.req.query(), category: '' });
  const [allCategories, result, ratedResult, companies] = await Promise.all([
    listCategories(c.env.DB),
    listProducts(c.env.DB, {
      category: category.slug,
      q: filters.q || undefined,
      company: filters.company || undefined,
      pricing: filters.pricing || undefined,
      rating: filters.rating || undefined,
      platform: filters.platform || undefined,
      sort: filters.sort,
      page: filters.page,
      perPage: CATEGORY_PER_PAGE,
      demo,
    }),
    listProducts(c.env.DB, { category: category.slug, rating: 'rated', perPage: 1, demo }),
    listCompanies(c.env.DB, demo),
  ]);

  const children = allCategories.filter((cat) => cat.parent_slug === category.slug);
  const parent = category.parent_slug
    ? (allCategories.find((cat) => cat.slug === category.parent_slug) ?? null)
    : null;
  const profile = profileFor(category.scoring_profile);
  const path = `/category/${category.slug}`;
  const chips = chipsFor(path, filters, { categories: allCategories, companies });
  const pageUrl = buildUrl(path, {
    q: filters.q,
    company: filters.company,
    pricing: filters.pricing,
    rating: filters.rating,
    platform: filters.platform,
    sort: filters.sort,
  });

  const crumbs = [
    { label: 'Home', href: '/' },
    { label: 'Products', href: '/products' },
    ...(parent ? [{ label: parent.name, href: `/category/${parent.slug}` }] : []),
    { label: category.name },
  ];

  const jsonLd: unknown[] = [
    breadcrumbJsonLd(
      crumbs.filter((crumb): crumb is { label: string; href: string } => Boolean(crumb.href)),
      origin,
    ),
  ];
  if (result.rows.length > 0 && !filters.hasFilters) {
    jsonLd.push(itemListJsonLd(`${category.name} tracked by The Rotten Potato`, result.rows, origin, 1));
  }

  const body = html`<div class="container catalog-page">
    ${breadcrumb(crumbs)}
    <header class="catalog-head">
      <p class="eyebrow">Category</p>
      <h1 class="catalog-head__title">${category.name}</h1>
      <p class="catalog-head__lede">
        ${category.description ??
        `Products tracked in ${category.name.toLowerCase()}. Each record carries its sources, its evidence status and any known limitations.`}
      </p>
      <p class="catalog-head__meta mono">
        ${pluralize(result.total, 'record')} · ${formatNumber(ratedResult.total)} rated with sufficient evidence ·
        ${pluralize(profile.dimensions.length, 'scoring dimension')}
      </p>
      ${children.length > 0
        ? html`<ul class="quicklinks cat-children" aria-label="Sub-categories">
            ${children.map(
              (child) => html`<li><a href="/category/${child.slug}">${child.name}</a></li>`,
            )}
          </ul>`
        : null}
    </header>

    <div class="catalog">
      <aside class="catalog__rail">
        ${filterPanel({
          formId: 'category-filters',
          action: path,
          values: {
            q: filters.q,
            company: filters.company,
            pricing: filters.pricing,
            rating: filters.rating,
            platform: filters.platform,
          },
          categories: allCategories,
          companies,
          show: { q: true, company: true, pricing: true, rating: true, platform: true },
          title: `Filter ${category.name.toLowerCase()}`,
          hidden: filters.sort !== 'relevance' ? { sort: filters.sort } : undefined,
        })}
      </aside>

      <div class="catalog__main">
        ${activeFilterChips(chips, path)}
        ${catalogToolbar({
          total: result.total,
          page: result.page,
          perPage: result.perPage,
          shown: result.rows.length,
          sort: filters.sort,
          sortId: 'category-sort',
          action: path,
          hidden: {
            q: filters.q,
            company: filters.company,
            pricing: filters.pricing,
            rating: filters.rating,
            platform: filters.platform,
          },
        })}
        ${result.rows.length === 0
          ? emptyProductState(filters.hasFilters, path)
          : productLedger(result.rows, { demo, showCategory: false })}
        ${pagination(result.page, result.pages, pageUrl)}
        ${ledgerFootNote()}
      </div>
    </div>

    <section class="section">
      ${scoringDimensionsBlock(profile)}
    </section>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: `${category.name} ratings and records`,
        description: `Independent ratings, specifications and evidence records for ${category.name.toLowerCase()} on The Rotten Potato. Unrated products are marked as unrated.`,
        path,
        noindex: filters.hasFilters,
        jsonLd,
      },
      body,
    ).toString(),
  );
});

routes.get('/companies', async (c) => {
  const demo = c.get('demoMode');
  const origin = c.get('origin');
  const companies = await listCompanies(c.env.DB, demo);

  const byLetter = new Map<string, (CompanyRow & { product_count: number })[]>();
  for (const company of companies) {
    const first = company.name.trim().charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '#';
    const bucket = byLetter.get(letter) ?? [];
    bucket.push(company);
    byLetter.set(letter, bucket);
  }
  const groups = Array.from(byLetter.entries())
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map(([letter, list]) => ({
      letter,
      companies: list.sort((a, b) => a.name.localeCompare(b.name)),
    }));

  const body = html`<div class="container catalog-page">
    ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Companies' }])}
    <header class="catalog-head">
      <p class="eyebrow">Who makes what</p>
      <h1 class="catalog-head__title">Companies</h1>
      <p class="catalog-head__lede">
        Makers, developers and providers behind the products in the database. Accountability records for these
        companies live in the Rot Index and are kept separate from product scores.
      </p>
      <p class="catalog-head__meta mono">${pluralize(companies.length, 'company', 'companies')} tracked</p>
    </header>

    ${companies.length === 0
      ? emptyState('No companies yet', 'Company records are created with the products they make.')
      : companyList(groups)}

    <p class="catalog-note">
      Company records are not advertisements. A company cannot pay for placement, and no company can pay for a
      rating. <a href="/rot-index">See the Rot Index</a>.
    </p>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: 'Companies',
        description: 'Companies and developers behind the technology tracked by The Rotten Potato, with accountability records.',
        path: '/companies',
        jsonLd: [
          breadcrumbJsonLd(
            [
              { label: 'Home', href: '/' },
              { label: 'Companies', href: '/companies' },
            ],
            origin,
          ),
        ],
      },
      body,
    ).toString(),
  );
});

routes.get('/company/:slug', async (c) => {
  const demo = c.get('demoMode');
  const origin = c.get('origin');
  const slug = c.req.param('slug');
  const company = await getCompany(c.env.DB, slug, demo);
  if (!company) return c.notFound();

  const result = await listProducts(c.env.DB, { company: company.slug, sort: 'score', perPage: 50, demo });
  const path = `/company/${company.slug}`;
  const website = company.website && /^https?:\/\//i.test(company.website) ? company.website : undefined;

  const jsonLd: unknown[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: company.name,
      ...(website ? { url: website } : {}),
      ...(company.description ? { description: company.description } : {}),
    },
    breadcrumbJsonLd(
      [
        { label: 'Home', href: '/' },
        { label: 'Companies', href: '/companies' },
        { label: company.name, href: path },
      ],
      origin,
    ),
  ];

  const body = html`<div class="container catalog-page">
    ${breadcrumb([
      { label: 'Home', href: '/' },
      { label: 'Companies', href: '/companies' },
      { label: company.name },
    ])}
    ${companyHeader(company, result.total)}

    <section class="section">
      ${sectionHeader('Products from this company', {
        href: buildUrl('/products', { company: company.slug }),
        linkText: 'Filter the index',
        note: 'Ratings appear only where the published evidence threshold is met.',
      })}
      ${result.rows.length === 0
        ? emptyState('No product records yet', 'Products from this company are added when there is verifiable public information to record.')
        : productLedger(result.rows, { demo })}
    </section>

    <p class="catalog-note">
      Product information on this page comes from manufacturer documentation and independent sources recorded on each
      product page. Commercial relationships are disclosed where they exist. <a href="/rot-index">Rot Index</a> ·
      <a href="/editorial-policy">Editorial policy</a>
    </p>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: `${company.name} products and records`,
        description: company.description ?? `Products made by ${company.name}, with ratings, evidence status and specifications.`,
        path,
        jsonLd,
      },
      body,
    ).toString(),
  );
});

routes.get('/search', async (c) => {
  const demo = c.get('demoMode');
  const q = (c.req.query('q') ?? '').trim().slice(0, 80);
  const [categories, results] = await Promise.all([
    listCategories(c.env.DB),
    q.length >= 2 ? searchAll(c.env.DB, q, demo) : Promise.resolve({ products: [], articles: [], companies: [] }),
  ]);
  const total = results.products.length + results.articles.length + results.companies.length;

  const body = html`<div class="container catalog-page">
    ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Search' }])}
    <header class="catalog-head">
      <p class="eyebrow">Search</p>
      <h1 class="catalog-head__title">Search the database</h1>
      <form class="search-form search-form--hero" action="/search" method="get" role="search">
        <label class="visually-hidden" for="search-page-q">Search products, articles and companies</label>
        <input class="search-form__input" id="search-page-q" type="search" name="q" value="${q}" placeholder="Product, AI model, maker…" />
        <button class="search-form__button" type="submit">Search</button>
      </form>
      ${q.length >= 2
        ? html`<p class="catalog-head__meta mono" role="status">
            ${formatNumber(total)} ${total === 1 ? 'result' : 'results'} for “${q}” · ${formatNumber(results.products.length)}
            products · ${formatNumber(results.articles.length)} articles · ${formatNumber(results.companies.length)} companies
          </p>`
        : null}
    </header>

    ${q.length < 2
      ? html`${categories.length > 0
            ? categorySuggestions(categories)
            : emptyState('No categories yet', 'Categories are seeded with the product database.')}
          <p class="catalog-note">
            Search matches product names, summaries, makers, families and article text. It does not search inside
            review quotations.
          </p>`
      : html`${searchResultsBlock(results, demo, q)}
          <p class="catalog-note">
            Product results are ranked by SpudScore where evidence exists, then by name. <a href="${buildUrl('/products', { q })}">Open this search in the product index</a> to filter further.
          </p>`}
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: q.length >= 2 ? `Search results for “${q}”` : 'Search',
        description: 'Search products, articles and companies tracked by The Rotten Potato.',
        path: buildUrl('/search', { q }),
        noindex: true,
      },
      body,
    ).toString(),
  );
});
