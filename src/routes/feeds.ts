import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { all } from '../lib/db';
import { getArticleBySlug, getProductBySlug, listArticles, listCategories, listExperiments, listCompanies } from '../lib/repo';
import { esc } from '../lib/html';
import { BRAND } from '../lib/site';
import { SERIES } from '../lib/series';
import { formatDate } from '../lib/format';

/**
 * Machine-readable surface: robots, sitemap, RSS and generated social cards.
 * Demo rows are excluded everywhere so fixture data cannot be indexed.
 */

export const routes = new Hono<AppEnv>();

// Canonical, indexable pages only. Redirects (/products, /categories,
// /rot-index, /couch-potatoes) and the /what-the-spud alias (canonical
// /series/what-the-spud) are deliberately left out of the sitemap.
const STATIC_PATHS = [
  '/',
  '/companies',
  '/compare',
  '/labs',
  '/labs/how-it-works',
  '/daily-rot',
  '/deep-fried',
  '/fresh-spuds',
  '/series',
  '/newsletter',
  '/newsletter/issues',
  '/methodology',
  '/corrections',
  '/data-sources',
  '/about',
  '/contact',
  '/manufacturers',
  '/media-kit',
  '/advertise',
  '/editorial-policy',
  '/privacy',
  '/terms',
  '/accessibility',
];

routes.get('/robots.txt', (c) => {
  const origin = c.get('origin');
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api',
    'Disallow: /api/',
    'Disallow: /account',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /logout',
    'Disallow: /search',
    'Disallow: /newsletter/unsubscribe',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
  c.header('Content-Type', 'text/plain; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=3600');
  return c.body(body, 200);
});

routes.get('/sitemap.xml', async (c) => {
  const origin = c.get('origin');
  const [products, articles, categories, experiments, companies, seriesRows, issueRows] = await Promise.all([
    all<{ slug: string; updated_at: string }>(
      c.env.DB,
      'SELECT slug, updated_at FROM products WHERE is_demo = 0 ORDER BY updated_at DESC LIMIT 4000',
    ),
    all<{ slug: string; updated_at: string; published_at: string | null }>(
      c.env.DB,
      "SELECT slug, updated_at, published_at FROM articles WHERE is_demo = 0 AND status = 'published' ORDER BY published_at DESC LIMIT 4000",
    ),
    listCategories(c.env.DB),
    listExperiments(c.env.DB, false),
    listCompanies(c.env.DB, false),
    all<{ series: string }>(
      c.env.DB,
      "SELECT DISTINCT series FROM articles WHERE is_demo = 0 AND status = 'published' AND series IS NOT NULL",
    ).catch(() => []),
    all<{ slug: string; updated_at: string }>(
      c.env.DB,
      "SELECT slug, updated_at FROM newsletter_issues WHERE status = 'published' ORDER BY updated_at DESC LIMIT 500",
    ).catch(() => []),
  ]);

  const publishedSeries = new Set(seriesRows.map((row) => row.series));
  const urls: { loc: string; lastmod?: string }[] = [
    ...STATIC_PATHS.map((path) => ({ loc: path })),
    // A series page is listed once it holds at least one real published story.
    ...SERIES.filter((def) => publishedSeries.has(def.slug)).map((def) => ({ loc: `/series/${def.slug}` })),
  ];
  for (const category of categories) urls.push({ loc: `/category/${category.slug}` });
  for (const company of companies) urls.push({ loc: `/company/${company.slug}` });
  for (const product of products) urls.push({ loc: `/product/${product.slug}`, lastmod: product.updated_at });
  for (const article of articles) urls.push({ loc: `/article/${article.slug}`, lastmod: article.updated_at });
  for (const experiment of experiments) urls.push({ loc: `/labs/${experiment.slug}`, lastmod: experiment.created_at });
  for (const issue of issueRows) urls.push({ loc: `/newsletter/issues/${issue.slug}`, lastmod: issue.updated_at });

  const seen = new Set<string>();
  const entries = urls
    .filter((entry) => {
      if (seen.has(entry.loc)) return false;
      seen.add(entry.loc);
      return true;
    })
    .slice(0, 5000)
    .map(
      (entry) =>
        `  <url>\n    <loc>${esc(`${origin}${entry.loc}`)}</loc>${
          entry.lastmod ? `\n    <lastmod>${esc(entry.lastmod.slice(0, 10))}</lastmod>` : ''
        }\n  </url>`,
    );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
  c.header('Content-Type', 'application/xml; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=900');
  return c.body(xml, 200);
});

function divisionLabel(division: string): string {
  if (division === 'labs') return 'Potato Labs';
  if (division === 'deep_fried') return 'Deep Fried';
  if (division === 'fresh_spuds') return 'Fresh Spuds';
  return 'The Daily Rot';
}

function rssSeriesName(article: unknown): string | null {
  const series = (article as { series?: string | null } | null)?.series;
  if (!series) return null;
  return SERIES.find((def) => def.slug === series)?.name ?? null;
}

routes.get('/rss.xml', async (c) => {
  const origin = c.get('origin');
  const { rows } = await listArticles(c.env.DB, { limit: 40, demo: false });
  const items = rows
    .map((article) => {
      const link = `${origin}/article/${article.slug}`;
      return `    <item>
      <title>${esc(article.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>
      <pubDate>${new Date(article.published_at ?? article.created_at).toUTCString()}</pubDate>
      <description>${esc(article.dek ?? '')}</description>
      <category>${esc(divisionLabel(article.division))}</category>${rssSeriesName(article) ? `\n      <category>${esc(rssSeriesName(article) as string)}</category>` : ''}
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(BRAND.name)}</title>
    <link>${esc(origin)}</link>
    <description>${esc(BRAND.description)}</description>
    <language>en-gb</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${esc(`${origin}/rss.xml`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
  c.header('Content-Type', 'application/rss+xml; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=900');
  return c.body(xml, 200);
});

// ---------------------------------------------------------------------------
// Social cards
// ---------------------------------------------------------------------------

function svgToResponse(c: Context<AppEnv>, svg: string) {
  c.header('Content-Type', 'image/svg+xml; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=86400, s-maxage=604800');
  return c.body(svg, 200);
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.55 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function shell(inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" role="img">
<rect width="1200" height="630" fill="#111214"/>
<rect x="0" y="0" width="1200" height="10" fill="#91C9E8"/>
<g stroke="#24282D" stroke-width="1">
<path d="M0 120h1200M0 240h1200M0 360h1200M0 480h1200"/>
<path d="M120 0v630M360 0v630M600 0v630M840 0v630M1080 0v630"/>
</g>
<text x="64" y="86" font-family="JetBrains Mono, monospace" font-size="20" letter-spacing="5" fill="#91C9E8">THE ROTTEN POTATO</text>
${inner}
<text x="1136" y="590" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="18" fill="#7B8790">therottenpotato.com</text>
</svg>`;
}

function mascot(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" aria-hidden="true">
<path d="M80 32C105 29 126 47 128 73C130 100 110 123 82 126C55 129 32 108 30 82C28 55 55 35 80 32Z" fill="#B99A66" stroke="#111214" stroke-width="4"/>
<ellipse cx="62" cy="76" rx="11.5" ry="12.5" fill="#F2F2EF"/>
<ellipse cx="98" cy="76" rx="11.5" ry="12.5" fill="#F2F2EF"/>
<circle cx="65" cy="78.5" r="5.2" fill="#111214"/>
<circle cx="95" cy="78.5" r="5.2" fill="#111214"/>
<path d="M46 60L70 68M114 60L90 68" stroke="#111214" stroke-width="6.5" stroke-linecap="round"/>
<path d="M67 103c7.5-8.5 17.5-8.5 25 0" stroke="#111214" stroke-width="5.5" fill="none" stroke-linecap="round"/>
<path d="M25 80C25 41 48 20 80 20C112 20 135 41 135 80" stroke="#91C9E8" stroke-width="10" fill="none" stroke-linecap="round"/>
<rect x="9" y="62" width="25" height="40" rx="12.5" fill="#91C9E8" stroke="#111214" stroke-width="4"/>
<rect x="126" y="62" width="25" height="40" rx="12.5" fill="#91C9E8" stroke="#111214" stroke-width="4"/>
</g>`;
}

routes.get('/og/:name', async (c) => {
  const name = c.req.param('name').replace(/\.svg$/i, '');
  const [kind, ...rest] = name.split('-');
  const slug = rest.join('-');

  if (kind === 'product' && slug) {
    const product = await getProductBySlug(c.env.DB, slug);
    if (!product || product.is_demo === 1) return c.notFound();
    const hasScore = product.spudscore !== null && product.score_status !== 'unrated';
    const tone = !hasScore ? '#8794A0' : product.spudscore! >= 80 ? '#7CC39A' : product.spudscore! >= 65 ? '#A9C46C' : product.spudscore! >= 50 ? '#CBB268' : '#C9796A';
    const scoreText = hasScore ? product.spudscore!.toFixed(1) : '—';
    const status = hasScore ? product.score_status : 'Unrated';
    return svgToResponse(
      c,
      shell(`
<text x="64" y="190" font-family="Bebas Neue, Impact, sans-serif" font-size="90" fill="#F2F2EF">${esc(truncate(product.name, 26))}</text>
<text x="64" y="236" font-family="Inter, system-ui, sans-serif" font-size="28" fill="#9AA5AD">${esc(
        `${product.company_name ?? 'Unknown maker'} · ${product.category_name ?? product.category_slug}`,
      )}</text>
<text x="64" y="330" font-family="Inter, system-ui, sans-serif" font-size="30" fill="#D7D9D6">${esc(
        truncate(product.summary ?? 'No summary recorded.', 105),
      )}</text>
<g>
  <rect x="64" y="400" width="300" height="140" fill="none" stroke="${tone}" stroke-width="2"/>
  <text x="88" y="490" font-family="JetBrains Mono, monospace" font-size="64" font-weight="700" fill="${tone}">${scoreText}</text>
  <text x="88" y="522" font-family="JetBrains Mono, monospace" font-size="18" letter-spacing="3" fill="${tone}">SPUDSCORE · ${esc(
        status.toUpperCase(),
      )}</text>
</g>
<text x="404" y="452" font-family="JetBrains Mono, monospace" font-size="20" fill="#9AA5AD">${esc(
        product.price_cents === null ? 'Price not verified' : `${(product.price_cents / 100).toFixed(2)} ${product.price_currency ?? 'USD'} (${product.price_kind ?? 'price'})`,
      )}</text>
<text x="404" y="486" font-family="JetBrains Mono, monospace" font-size="20" fill="#9AA5AD">Confidence: ${esc(product.score_confidence)}</text>
<text x="404" y="520" font-family="JetBrains Mono, monospace" font-size="20" fill="#7B8790">Last verified ${esc(formatDate(product.last_verified_at))}</text>
${mascot(900, 100, 2.2)}
`),
    );
  }

  if (kind === 'article' && slug) {
    const article = await getArticleBySlug(c.env.DB, slug);
    if (!article || article.is_demo === 1 || article.status !== 'published') return c.notFound();
    const divisions: Record<string, string> = {
      daily_rot: 'THE DAILY ROT',
      deep_fried: 'DEEP FRIED',
      fresh_spuds: 'FRESH SPUDS',
      labs: 'POTATO LABS',
    };
    return svgToResponse(
      c,
      shell(`
<text x="64" y="164" font-family="JetBrains Mono, monospace" font-size="22" letter-spacing="4" fill="#B99A66">${esc(
        divisions[article.division] ?? article.division.toUpperCase(),
      )}</text>
<text x="64" y="286" font-family="Bebas Neue, Impact, sans-serif" font-size="86" fill="#F2F2EF">${esc(
        truncate(article.title, 44),
      )}</text>
<text x="64" y="380" font-family="Inter, system-ui, sans-serif" font-size="28" fill="#D7D9D6">${esc(
        truncate(article.dek ?? '', 120),
      )}</text>
<text x="64" y="500" font-family="JetBrains Mono, monospace" font-size="20" fill="#9AA5AD">${esc(article.author_name)}</text>
<text x="64" y="536" font-family="JetBrains Mono, monospace" font-size="20" fill="#7B8790">${esc(formatDate(article.published_at))}</text>
${mascot(900, 150, 2.2)}
`),
    );
  }

  return svgToResponse(
    c,
    shell(`
<text x="64" y="286" font-family="Bebas Neue, Impact, sans-serif" font-size="86" fill="#F2F2EF">Your favorite tech company's</text>
<text x="64" y="376" font-family="Bebas Neue, Impact, sans-serif" font-size="86" fill="#F2F2EF">least favorite website.</text>
<rect x="64" y="408" width="320" height="6" fill="#91C9E8"/>
<text x="64" y="470" font-family="Inter, system-ui, sans-serif" font-size="28" fill="#D7D9D6">Independent reviews. Evidence first. No paid scores.</text>
${mascot(900, 120, 2.2)}
`),
  );
});
