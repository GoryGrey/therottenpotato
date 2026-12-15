import { Hono, type Context } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import { hasRole } from '../lib/auth';
import { audit, all, exec, one, nowIso } from '../lib/db';
import {
  Form,
  checkMutation,
  commaList,
  lineList,
  priceToCents,
  str,
} from '../lib/forms';
import {
  adminOverview,
  getCategory,
  getProductsBySlugs,
  listArticles,
  listCategories,
  listCompanies,
  listProducts,
  listSources,
  recentActivity,
  type ArticleRow,
  type CategoryRow,
  type CompanyRow,
  type ProductRow,
} from '../lib/repo';
import { recalculateProductScore } from '../lib/score-runner';
import { isSafeExternalUrl } from '../lib/security';
import { ensureEditorialVoiceSchema } from '../lib/editorial-voice';
import { evaluateEditorialGate } from '../lib/editorial-gate';
import {
  articleFormPage,
  articlesPage,
  auditPage,
  claimsPage,
  communityModerationPage,
  emptyArticleForm,
  emptyProductForm,
  jobsPage,
  overviewPage,
  productFormPage,
  productsPage,
  reportsPage,
  reviewsQueuePage,
  settingsPage,
  sourcesPage,
  usersPage,
  webError,
  type AdminClaim,
  type AdminSource,
  type ArticleFormValues,
  type ModerationRow,
  type ProductFormValues,
  type AdminCounts,
  type QueueReview,
  type ReportRow,
} from '../views/admin';

export const routes = new Hono<AppEnv>();

/**
 * Role guards run as middleware, so a route cannot forget them. Mutations call
 * checkMutation() as well, which re-checks the session, the role, the origin and
 * the CSRF token.
 */
function guard(minRole: SessionUser['role']) {
  return async (c: Context<AppEnv>, next: () => Promise<void>) => {
    const user = c.get('user');
    if (!user) {
      const url = new URL(c.req.url);
      return c.redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`, 303);
    }
    if (!hasRole(user, minRole)) {
      return c.html(
        webError(
          c,
          'Administration',
          'Access denied',
          'Your account does not have permission to open this part of the dashboard.',
        ).toString(),
        403,
      );
    }
    if (!c.env.SESSION_SECRET && c.env.DEMO_MODE !== '1') {
      return c.html(
        webError(
          c,
          'Administration',
          'Server configuration is incomplete',
          'SESSION_SECRET is not set. Administrative writes fail closed until the owner configures it. See DEPLOYMENT.md.',
        ).toString(),
        503,
      );
    }
    await next();
  };
}

routes.use('/admin', guard('moderator'));
routes.use('/admin/*', guard('moderator'));
for (const prefix of ['products', 'articles', 'sources', 'claims', 'jobs', 'settings', 'audit', 'media']) {
  routes.use(`/admin/${prefix}`, guard('editor'));
  routes.use(`/admin/${prefix}/*`, guard('editor'));
}
routes.use('/admin/users', guard('owner'));
routes.use('/admin/users/*', guard('owner'));

function actorOf(user: SessionUser) {
  return { id: user.id, label: user.displayName };
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

const COUNTABLE_TABLES = [
  'products',
  'reviews',
  'community_reviews',
  'articles',
  'sources',
  'benchmarks',
  'claim_checks',
  'score_snapshots',
  'ingestion_jobs',
  'audit_log',
] as const;

routes.get('/admin', async (c) => {
  const db = c.env.DB;
  const [counts, activity, lastJob] = await Promise.all([
    adminOverview(db),
    recentActivity(db, 10),
    one<{ status: string; kind: string; started_at: string; error: string | null }>(
      db,
      'SELECT status, kind, started_at, error FROM ingestion_jobs ORDER BY started_at DESC LIMIT 1',
    ),
  ]);

  const tableRows: { name: string; rows: number }[] = [];
  for (const table of COUNTABLE_TABLES) {
    const row = await one<{ c: number }>(db, `SELECT COUNT(*) AS c FROM ${table}`);
    tableRows.push({ name: table, rows: Number(row?.c ?? 0) });
  }

  return c.html(
    overviewPage(c, {
      counts: counts as unknown as AdminCounts,
      activity,
      tableRows,
      demoMode: c.get('demoMode'),
      secretConfigured: Boolean(c.env.SESSION_SECRET),
      reviewSamplePending: Number(counts.pending_reviews ?? 0),
      lastJob: lastJob ?? null,
    }).toString(),
  );
});

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

function productValuesFrom(form: Record<string, string | string[]>): ProductFormValues {
  const price = str(form, 'price');
  const cents = price ? priceToCents(price) : null;
  return {
    name: str(form, 'name'),
    slug: str(form, 'slug'),
    company_id: str(form, 'company_id'),
    category_slug: str(form, 'category_slug'),
    family: str(form, 'family'),
    version: str(form, 'version'),
    status: str(form, 'status') || 'released',
    release_date: str(form, 'release_date'),
    website: str(form, 'website'),
    docs_url: str(form, 'docs_url'),
    summary: str(form, 'summary'),
    description: str(form, 'description'),
    pricing_model: str(form, 'pricing_model') || 'unknown',
    price: cents === null ? '' : (cents / 100).toFixed(2),
    price_kind: str(form, 'price_kind'),
    price_period: str(form, 'price_period'),
    price_verified_at: str(form, 'price_verified_at'),
    price_note: str(form, 'price_note'),
    license: str(form, 'license'),
    platforms: str(form, 'platforms'),
    system_requirements: str(form, 'system_requirements'),
    limitations: str(form, 'limitations'),
    known_issues: str(form, 'known_issues'),
    evaluation_scope: str(form, 'evaluation_scope') || 'not_tested',
    last_verified_at: str(form, 'last_verified_at'),
    featured: str(form, 'featured') === '1' ? '1' : '',
  };
}

function productValuesFromRow(product: ProductRow): ProductFormValues {
  const parseList = (value: string | null): string => {
    if (!value) return '';
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.join(', ') : '';
    } catch {
      return '';
    }
  };
  const parseLines = (value: string | null): string => {
    if (!value) return '';
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.join('\n') : '';
    } catch {
      return '';
    }
  };
  return {
    name: product.name,
    slug: product.slug,
    company_id: product.company_id ?? '',
    category_slug: product.category_slug,
    family: product.family ?? '',
    version: product.version ?? '',
    status: product.status,
    release_date: product.release_date ? product.release_date.slice(0, 10) : '',
    website: product.website ?? '',
    docs_url: product.docs_url ?? '',
    summary: product.summary ?? '',
    description: product.description ?? '',
    pricing_model: product.pricing_model,
    price: product.price_cents === null ? '' : (product.price_cents / 100).toFixed(2),
    price_kind: product.price_kind ?? '',
    price_period: product.price_period ?? '',
    price_verified_at: product.price_verified_at ? product.price_verified_at.slice(0, 10) : '',
    price_note: product.price_note ?? '',
    license: product.license ?? '',
    platforms: parseList(product.platforms),
    system_requirements: product.system_requirements ?? '',
    limitations: parseLines(product.limitations),
    known_issues: parseLines(product.known_issues),
    evaluation_scope: product.evaluation_scope,
    last_verified_at: product.last_verified_at ? product.last_verified_at.slice(0, 10) : '',
    featured: product.featured ? '1' : '',
  };
}

interface ProductPayload {
  slug: string;
  name: string;
  companyId: string | null;
  categorySlug: string;
  family: string | null;
  version: string | null;
  status: string;
  releaseDate: string | null;
  website: string | null;
  docsUrl: string | null;
  summary: string | null;
  description: string | null;
  pricingModel: string;
  priceCents: number | null;
  priceKind: string | null;
  pricePeriod: string | null;
  priceVerifiedAt: string | null;
  priceNote: string | null;
  license: string | null;
  platforms: string;
  systemRequirements: string | null;
  limitations: string;
  knownIssues: string;
  evaluationScope: string;
  lastVerifiedAt: string | null;
  featured: number;
}

async function validateProduct(
  c: Context<AppEnv>,
  form: Record<string, string | string[]>,
  existingId?: string,
): Promise<{ errors: string[]; payload: ProductPayload | null }> {
  const parsed = new Form(form);
  const name = parsed.text('name', { label: 'Product name', required: true, min: 2, max: 140 });
  const slug = parsed.slug('slug', name);
  const categorySlug = parsed.value('category_slug');
  const category = categorySlug ? await getCategory(c.env.DB, categorySlug) : null;
  if (!category) parsed.fail('Choose a category.');

  const companyId = parsed.value('company_id') || null;
  if (companyId) {
    const company = await one<{ id: string }>(c.env.DB, 'SELECT id FROM companies WHERE id = ?', [companyId]);
    if (!company) parsed.fail('The selected company record does not exist.');
  }

  const clash = await one<{ id: string }>(c.env.DB, 'SELECT id FROM products WHERE slug = ?', [slug]);
  if (clash && clash.id !== existingId) parsed.fail('Another product already uses that web address.');

  const priceInput = parsed.value('price');
  const priceCents = priceInput ? priceToCents(priceInput) : null;
  if (priceInput && priceCents === null) parsed.fail('Price must be a number, for example 1599.00.');

  const priceVerifiedAt = parsed.date('price_verified_at', 'Price verification date');
  const releaseDate = parsed.date('release_date', 'Release date');
  const lastVerifiedAt = parsed.date('last_verified_at', 'Last verified date');

  const evaluationScope = parsed.pick(
    'evaluation_scope',
    ['not_tested', 'editorial_hands_on', 'labs_tested'],
    'not_tested',
  );
  const status = parsed.pick('status', ['released', 'beta', 'preview', 'announced', 'discontinued'], 'released');
  const pricingModel = parsed.pick(
    'pricing_model',
    ['one_time', 'subscription', 'free', 'freemium', 'usage_based', 'mixed', 'unknown'],
    'unknown',
  );
  const priceKind = parsed.pick('price_kind', ['', 'msrp_launch', 'list', 'observed'], '');
  const pricePeriod = parsed.pick('price_period', ['', 'month', 'year', 'one_time'], '');

  if (!parsed.ok) return { errors: parsed.errors, payload: null };

  return {
    errors: [],
    payload: {
      slug,
      name,
      companyId,
      categorySlug,
      family: parsed.optional('family', { max: 80 }),
      version: parsed.optional('version', { max: 80 }),
      status,
      releaseDate,
      website: parsed.url('website', 'Official website'),
      docsUrl: parsed.url('docs_url', 'Documentation link'),
      summary: parsed.optional('summary', { max: 280 }),
      description: parsed.optional('description', { max: 6000 }),
      pricingModel,
      priceCents,
      priceKind: priceKind || null,
      pricePeriod: pricePeriod || null,
      priceVerifiedAt,
      priceNote: parsed.optional('price_note', { max: 300 }),
      license: parsed.optional('license', { max: 160 }),
      platforms: JSON.stringify(commaList(form, 'platforms', 20)),
      systemRequirements: parsed.optional('system_requirements', { max: 500 }),
      limitations: JSON.stringify(lineList(form, 'limitations', 30)),
      knownIssues: JSON.stringify(lineList(form, 'known_issues', 30)),
      evaluationScope,
      lastVerifiedAt,
      featured: str(form, 'featured') === '1' ? 1 : 0,
    },
  };
}

async function productFormData(c: Context<AppEnv>): Promise<{ companies: CompanyRow[]; categories: CategoryRow[] }> {
  const [companies, categories] = await Promise.all([listCompanies(c.env.DB, true), listCategories(c.env.DB)]);
  return { companies, categories };
}

routes.get('/admin/products', async (c) => {
  const q = (c.req.query('q') ?? '').slice(0, 120);
  const rating = c.req.query('status') ?? '';
  const page = Math.max(1, Number(c.req.query('page') ?? 1) || 1);
  const result = await listProducts(c.env.DB, {
    q: q || undefined,
    rating: rating || undefined,
    page,
    perPage: 25,
    sort: 'recent',
    demo: true,
  });
  return c.html(
    productsPage(c, {
      rows: result.rows,
      total: result.total,
      page: result.page,
      pages: result.pages,
      q,
      status: rating,
    }).toString(),
  );
});

routes.get('/admin/products/new', async (c) => {
  const data = await productFormData(c);
  return c.html(
    productFormPage(c, { values: emptyProductForm(), companies: data.companies, categories: data.categories }).toString(),
  );
});

routes.post('/admin/products', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/products' });
  if (!guardResult.ok) return guardResult.response;

  const validation = await validateProduct(c, guardResult.form);
  if (!validation.payload) {
    const data = await productFormData(c);
    return c.html(
      productFormPage(c, {
        values: productValuesFrom(guardResult.form),
        companies: data.companies,
        categories: data.categories,
        errors: validation.errors,
      }).toString(),
      400,
    );
  }

  const p = validation.payload;
  const id = crypto.randomUUID();
  const now = nowIso();
  await exec(
    c.env.DB,
    `INSERT INTO products
      (id, slug, name, company_id, category_slug, family, version, status, release_date, website, docs_url,
       summary, description, pricing_model, price_cents, price_currency, price_kind, price_period,
       price_verified_at, price_note, license, platforms, system_requirements, marketing_claims,
       limitations, known_issues, evaluation_scope, rating_status, score_status, score_confidence,
       last_verified_at, featured, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, 'unrated', 'unrated', 'low', ?, ?, 0, ?, ?)`,
    [
      id,
      p.slug,
      p.name,
      p.companyId,
      p.categorySlug,
      p.family,
      p.version,
      p.status,
      p.releaseDate,
      p.website,
      p.docsUrl,
      p.summary,
      p.description,
      p.pricingModel,
      p.priceCents,
      p.priceKind,
      p.pricePeriod,
      p.priceVerifiedAt,
      p.priceNote,
      p.license,
      p.platforms,
      p.systemRequirements,
      p.limitations,
      p.knownIssues,
      p.evaluationScope,
      p.lastVerifiedAt,
      p.featured,
      now,
      now,
    ],
  );

  if (p.priceCents !== null) {
    await exec(
      c.env.DB,
      `INSERT INTO pricing_history (id, product_id, price_cents, currency, period, kind, recorded_at, source_url, note)
       VALUES (?, ?, ?, 'USD', ?, ?, ?, NULL, ?)`,
      [crypto.randomUUID(), id, p.priceCents, p.pricePeriod, p.priceKind, now, p.priceNote],
    );
  }

  await audit(c.env.DB, actorOf(guardResult.user), 'product.create', 'product', id, `${p.name} (${p.slug})`);
  return c.redirect(`/admin/products/${id}?created=1`, 303);
});

routes.get('/admin/products/:id', async (c) => {
  const id = c.req.param('id');
  const product = await one<ProductRow>(
    c.env.DB,
    'SELECT * FROM products WHERE id = ?',
    [id],
  );
  if (!product) return c.notFound();
  const data = await productFormData(c);
  return c.html(
    productFormPage(c, {
      values: productValuesFromRow(product),
      companies: data.companies,
      categories: data.categories,
      product,
      notice: c.req.query('created') ? 'Product created.' : c.req.query('saved') ? 'Changes saved.' : undefined,
    }).toString(),
  );
});

routes.post('/admin/products/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await one<ProductRow>(c.env.DB, 'SELECT * FROM products WHERE id = ?', [id]);
  if (!existing) return c.notFound();

  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/products/${id}` });
  if (!guardResult.ok) return guardResult.response;

  const validation = await validateProduct(c, guardResult.form, id);
  if (!validation.payload) {
    const data = await productFormData(c);
    return c.html(
      productFormPage(c, {
        values: productValuesFrom(guardResult.form),
        companies: data.companies,
        categories: data.categories,
        product: existing,
        errors: validation.errors,
      }).toString(),
      400,
    );
  }

  const p = validation.payload;
  const now = nowIso();
  await exec(
    c.env.DB,
    `UPDATE products SET
       slug = ?, name = ?, company_id = ?, category_slug = ?, family = ?, version = ?, status = ?,
       release_date = ?, website = ?, docs_url = ?, summary = ?, description = ?, pricing_model = ?,
       price_cents = ?, price_kind = ?, price_period = ?, price_verified_at = ?, price_note = ?,
       license = ?, platforms = ?, system_requirements = ?, limitations = ?, known_issues = ?,
       evaluation_scope = ?, last_verified_at = ?, featured = ?, updated_at = ?
     WHERE id = ?`,
    [
      p.slug,
      p.name,
      p.companyId,
      p.categorySlug,
      p.family,
      p.version,
      p.status,
      p.releaseDate,
      p.website,
      p.docsUrl,
      p.summary,
      p.description,
      p.pricingModel,
      p.priceCents,
      p.priceKind,
      p.pricePeriod,
      p.priceVerifiedAt,
      p.priceNote,
      p.license,
      p.platforms,
      p.systemRequirements,
      p.limitations,
      p.knownIssues,
      p.evaluationScope,
      p.lastVerifiedAt,
      p.featured,
      now,
      id,
    ],
  );

  if (p.priceCents !== null && p.priceCents !== existing.price_cents) {
    await exec(
      c.env.DB,
      `INSERT INTO pricing_history (id, product_id, price_cents, currency, period, kind, recorded_at, source_url, note)
       VALUES (?, ?, ?, 'USD', ?, ?, ?, NULL, ?)`,
      [crypto.randomUUID(), id, p.priceCents, p.pricePeriod, p.priceKind, now, p.priceNote],
    );
  }

  await audit(c.env.DB, actorOf(guardResult.user), 'product.update', 'product', id, `${p.name} (${p.slug})`);
  return c.redirect(`/admin/products/${id}?saved=1`, 303);
});

routes.post('/admin/products/:id/score', async (c) => {
  const id = c.req.param('id');
  const product = await one<{ id: string; name: string }>(c.env.DB, 'SELECT id, name FROM products WHERE id = ?', [id]);
  if (!product) return c.notFound();
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/products/${id}` });
  if (!guardResult.ok) return guardResult.response;

  const result = await recalculateProductScore(c.env.DB, id);
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    'product.score.recalculate',
    'product',
    id,
    result ? `${result.overallStatus} · ${result.overall ?? 'no score'} · confidence ${result.confidence.tier}` : 'failed',
  );
  return c.redirect(`/admin/products/${id}?saved=1`, 303);
});

routes.post('/admin/products/:id/archive', async (c) => {
  const id = c.req.param('id');
  const product = await one<{ id: string; name: string }>(c.env.DB, 'SELECT id, name FROM products WHERE id = ?', [id]);
  if (!product) return c.notFound();
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/products/${id}` });
  if (!guardResult.ok) return guardResult.response;

  await exec(c.env.DB, "UPDATE products SET status = 'discontinued', updated_at = ? WHERE id = ?", [nowIso(), id]);
  await audit(c.env.DB, actorOf(guardResult.user), 'product.archive', 'product', id, product.name);
  return c.redirect(`/admin/products/${id}?saved=1`, 303);
});

// ---------------------------------------------------------------------------
// Review queue
// ---------------------------------------------------------------------------

routes.get('/admin/reviews', async (c) => {
  const status = ['pending', 'accepted', 'rejected'].includes(c.req.query('status') ?? '')
    ? (c.req.query('status') as string)
    : 'pending';
  const rows = await all<QueueReview>(
    c.env.DB,
    `SELECT r.id, p.name AS product_name, p.slug AS product_slug, r.publisher, r.title, r.url,
            r.published_at, r.score_pct, s.reliability, r.coi_flag, r.version_note, r.excerpt, r.status, r.is_demo
     FROM reviews r
     JOIN products p ON p.id = r.product_id
     LEFT JOIN sources s ON s.id = r.source_id
     WHERE r.status = ?
     ORDER BY r.published_at DESC, r.created_at DESC
     LIMIT 60`,
    [status],
  );
  const pending = await one<{ c: number }>(c.env.DB, "SELECT COUNT(*) AS c FROM reviews WHERE status = 'pending'");
  return c.html(
    reviewsQueuePage(c, { rows, pending: Number(pending?.c ?? 0) }).toString(),
  );
});

routes.post('/admin/reviews/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'moderator', loginNext: '/admin/reviews' });
  if (!guardResult.ok) return guardResult.response;

  const review = await one<{ id: string; product_id: string; status: string; title: string }>(
    c.env.DB,
    'SELECT id, product_id, status, title FROM reviews WHERE id = ?',
    [id],
  );
  if (!review) return c.notFound();

  const action = str(guardResult.form, 'action');
  const note = str(guardResult.form, 'note').slice(0, 300) || null;

  if (action === 'accept') {
    await exec(c.env.DB, "UPDATE reviews SET status = 'accepted', coi_flag = 0 WHERE id = ?", [id]);
  } else if (action === 'reject') {
    await exec(c.env.DB, "UPDATE reviews SET status = 'rejected' WHERE id = ?", [id]);
  } else if (action === 'coi') {
    await exec(c.env.DB, "UPDATE reviews SET status = 'rejected', coi_flag = 1 WHERE id = ?", [id]);
  } else {
    return c.text('Unknown action.', 400);
  }

  await recalculateProductScore(c.env.DB, review.product_id);
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    `review.${action}`,
    'review',
    id,
    note ? `${review.title} — ${note}` : review.title,
  );
  return c.redirect('/admin/reviews', 303);
});

// ---------------------------------------------------------------------------
// Community moderation and reports
// ---------------------------------------------------------------------------

routes.get('/admin/community', async (c) => {
  const status = ['pending', 'approved', 'rejected'].includes(c.req.query('status') ?? '')
    ? (c.req.query('status') as string)
    : 'pending';
  const rows = await all<ModerationRow>(
    c.env.DB,
    `SELECT cr.id, p.name AS product_name, p.slug AS product_slug, u.display_name, cr.rating, cr.title, cr.body,
            cr.ownership, cr.usage_period, cr.disclosure, cr.status, cr.created_at, cr.is_demo
     FROM community_reviews cr
     JOIN products p ON p.id = cr.product_id
     JOIN users u ON u.id = cr.user_id
     WHERE cr.status = ?
     ORDER BY cr.created_at ASC
     LIMIT 60`,
    [status],
  );
  const pending = await one<{ c: number }>(c.env.DB, "SELECT COUNT(*) AS c FROM community_reviews WHERE status = 'pending'");
  return c.html(communityModerationPage(c, { rows, pending: Number(pending?.c ?? 0) }).toString());
});

routes.post('/admin/community/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'moderator', loginNext: '/admin/community' });
  if (!guardResult.ok) return guardResult.response;

  const review = await one<{ id: string; product_id: string; title: string }>(
    c.env.DB,
    'SELECT id, product_id, title FROM community_reviews WHERE id = ?',
    [id],
  );
  if (!review) return c.notFound();

  const action = str(guardResult.form, 'action');
  const note = str(guardResult.form, 'note').slice(0, 300) || null;
  if (action !== 'approve' && action !== 'reject') return c.text('Unknown action.', 400);

  await exec(c.env.DB, 'UPDATE community_reviews SET status = ?, moderation_note = ? WHERE id = ?', [
    action === 'approve' ? 'approved' : 'rejected',
    note,
    id,
  ]);
  await recalculateProductScore(c.env.DB, review.product_id);
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    `community.${action}`,
    'community_review',
    id,
    note ? `${review.title} — ${note}` : review.title,
  );
  return c.redirect('/admin/community', 303);
});

routes.get('/admin/reports', async (c) => {
  const rows = await all<ReportRow>(
    c.env.DB,
    `SELECT mr.id, mr.reason, mr.detail, mr.status, mr.created_at, cr.id AS review_id,
            cr.title AS review_title, p.slug AS product_slug, p.name AS product_name
     FROM moderation_reports mr
     JOIN community_reviews cr ON cr.id = mr.target_id
     JOIN products p ON p.id = cr.product_id
     WHERE mr.status = 'open'
     ORDER BY mr.created_at ASC
     LIMIT 100`,
  );
  return c.html(reportsPage(c, { rows }).toString());
});

routes.post('/admin/reports/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'moderator', loginNext: '/admin/reports' });
  if (!guardResult.ok) return guardResult.response;

  const action = str(guardResult.form, 'action');
  if (action !== 'resolve' && action !== 'dismiss') return c.text('Unknown action.', 400);
  const report = await one<{ id: string }>(c.env.DB, 'SELECT id FROM moderation_reports WHERE id = ?', [id]);
  if (!report) return c.notFound();

  await exec(c.env.DB, 'UPDATE moderation_reports SET status = ?, resolved_at = ? WHERE id = ?', [
    action === 'resolve' ? 'resolved' : 'dismissed',
    nowIso(),
    id,
  ]);
  await audit(c.env.DB, actorOf(guardResult.user), `report.${action}`, 'moderation_report', id, null);
  return c.redirect('/admin/reports', 303);
});

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

const ARTICLE_STATUSES = ['draft', 'in_review', 'scheduled', 'published', 'retracted'] as const;

routes.get('/admin/articles', async (c) => {
  const status = (ARTICLE_STATUSES as readonly string[]).includes(c.req.query('status') ?? '')
    ? (c.req.query('status') as string)
    : 'draft';
  const result = await listArticles(c.env.DB, { status, perPage: 50, demo: true });
  const counts = await all<{ status: string; c: number }>(
    c.env.DB,
    'SELECT status, COUNT(*) AS c FROM articles GROUP BY status',
  );
  const countMap: Record<string, number> = {};
  for (const row of counts) countMap[row.status] = Number(row.c);
  return c.html(articlesPage(c, { rows: result.rows, status, counts: countMap }).toString());
});

async function articleFormData(c: Context<AppEnv>) {
  const [products, categories] = await Promise.all([
    listProducts(c.env.DB, { perPage: 60, sort: 'name', demo: true }),
    listCategories(c.env.DB),
  ]);
  void categories;
  return { products: products.rows };
}

routes.get('/admin/articles/new', async (c) => {
  const user = c.get('user');
  const data = await articleFormData(c);
  return c.html(
    articleFormPage(c, {
      values: emptyArticleForm(user?.displayName ?? 'The Rotten Potato Editorial Desk', user?.role ?? 'editor'),
      products: data.products,
      revisions: [],
      canPublish: hasRole(user, 'editor'),
    }).toString(),
  );
});

interface ArticlePayload {
  slug: string;
  title: string;
  dek: string | null;
  division: string;
  format: string;
  authorName: string;
  authorRole: string | null;
  body: string;
  angle: string | null;
  heroNote: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  featured: number;
  sponsored: number;
  aiAssisted: number;
  correctionNote: string | null;
  scheduledFor: string | null;
  status: string;
}

function articleValuesFrom(form: Record<string, string | string[]>): ArticleFormValues {
  return {
    title: str(form, 'title'),
    slug: str(form, 'slug'),
    dek: str(form, 'dek'),
    angle: str(form, 'angle'),
    division: str(form, 'division') || 'daily_rot',
    format: str(form, 'format') || 'news',
    author_name: str(form, 'author_name'),
    author_role: str(form, 'author_role'),
    body_md: str(form, 'body_md'),
    hero_note: str(form, 'hero_note'),
    seo_title: str(form, 'seo_title'),
    seo_description: str(form, 'seo_description'),
    tags: str(form, 'tags'),
    products: str(form, 'products'),
    featured: str(form, 'featured'),
    sponsored: str(form, 'sponsored'),
    ai_assisted: str(form, 'ai_assisted'),
    correction_note: str(form, 'correction_note'),
    scheduled_for: str(form, 'scheduled_for'),
  };
}

function articleValuesFromRow(article: ArticleRow, tags: string[], products: string[]): ArticleFormValues {
  return {
    title: article.title,
    slug: article.slug,
    dek: article.dek ?? '',
    angle: article.angle ?? '',
    division: article.division,
    format: article.format,
    author_name: article.author_name,
    author_role: article.author_role ?? '',
    body_md: article.body_md,
    hero_note: article.hero_note ?? '',
    seo_title: article.seo_title ?? '',
    seo_description: article.seo_description ?? '',
    tags: tags.join(', '),
    products: products.join(', '),
    featured: article.featured ? '1' : '',
    sponsored: article.sponsored ? '1' : '',
    ai_assisted: article.ai_assisted ? '1' : '',
    correction_note: article.correction_note ?? '',
    scheduled_for: article.scheduled_for ? article.scheduled_for.slice(0, 16) : '',
  };
}

async function validateArticle(
  c: Context<AppEnv>,
  form: Record<string, string | string[]>,
  user: SessionUser,
  existingId?: string,
  existingAngle: string | null = null,
): Promise<{ errors: string[]; payload: ArticlePayload | null }> {
  const parsed = new Form(form);
  const title = parsed.text('title', { label: 'Title', required: true, min: 8, max: 180 });
  const slug = parsed.slug('slug', title);
  const body = parsed.text('body_md', { label: 'Body', required: true, min: 40, max: 60_000 });
  const authorName = parsed.text('author_name', { label: 'Byline', required: true, min: 2, max: 80 });
  const division = parsed.pick('division', ['daily_rot', 'deep_fried', 'fresh_spuds', 'labs'], 'daily_rot');
  const angle = parsed.optional('angle', { max: 300 }) || existingAngle || null;
  const format = parsed.pick(
    'format',
    ['news', 'review', 'investigation', 'guide', 'comparison', 'interview', 'tutorial', 'opinion', 'labs', 'correction'],
    'news',
  );
  const scheduledFor = parsed.value('scheduled_for') ? parsed.date('scheduled_for', 'Schedule date') : null;
  const action = str(form, 'action') || 'save';

  const clash = await one<{ id: string }>(c.env.DB, 'SELECT id FROM articles WHERE slug = ?', [slug]);
  if (clash && clash.id !== existingId) parsed.fail('Another article already uses that web address.');

  if (action === 'publish' && !hasRole(user, 'editor')) parsed.fail('Publishing requires the editor role.');
  if (action === 'schedule' && !scheduledFor) parsed.fail('Choose a date and time to schedule the article.');
  if (action === 'schedule' && !hasRole(user, 'editor')) parsed.fail('Scheduling requires the editor role.');
  if (action === 'publish' && parsed.value('hero_note') === '' && body.length < 200) {
    // Not blocking, but a very short publish is usually a mistake.
    parsed.fail('An article shorter than 200 characters needs a note explaining why it is publishable.');
  }
  if (action === 'publish' && hasRole(user, 'editor')) {
    // The same editorial gate the publish CLI uses. Automated or AI-assisted
    // drafts need a human reviewer, fact-checker and review note; the signed-in
    // editor is recorded as both here because the admin form is a human action.
    const aiAssisted = str(form, 'ai_assisted') === '1';
    const gate = evaluateEditorialGate({
      slug,
      title,
      dek: parsed.optional('dek', { max: 400 }),
      body,
      division: division as 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs',
      angle,
      aiAssisted,
      origin: aiAssisted ? 'automated' : 'human',
      factCheckedBy: user.displayName,
      reviewedBy: user.displayName,
      reviewRecord: `Admin editor publish by ${user.displayName}`,
    });
    for (const issue of gate.errors) parsed.fail(`Editorial gate: ${issue.message}`);
  }

  let status = 'draft';
  if (action === 'review') status = 'in_review';
  if (action === 'publish') status = 'published';
  if (action === 'schedule') status = 'scheduled';

  if (!parsed.ok) return { errors: parsed.errors, payload: null };

  return {
    errors: [],
    payload: {
      slug,
      title,
      dek: parsed.optional('dek', { max: 400 }),
      division,
      format,
      authorName,
      authorRole: parsed.optional('author_role', { max: 80 }),
      body,
      angle,
      heroNote: parsed.optional('hero_note', { max: 200 }),
      seoTitle: parsed.optional('seo_title', { max: 120 }),
      seoDescription: parsed.optional('seo_description', { max: 200 }),
      featured: str(form, 'featured') === '1' ? 1 : 0,
      sponsored: str(form, 'sponsored') === '1' ? 1 : 0,
      aiAssisted: str(form, 'ai_assisted') === '1' ? 1 : 0,
      correctionNote: parsed.optional('correction_note', { max: 500 }),
      scheduledFor,
      status,
    },
  };
}

async function syncArticleRelations(
  c: Context<AppEnv>,
  articleId: string,
  form: Record<string, string | string[]>,
): Promise<void> {
  const tags = commaList(form, 'tags', 12);
  const slugs = commaList(form, 'products', 12);

  await exec(c.env.DB, 'DELETE FROM article_tags WHERE article_id = ?', [articleId]);
  for (const tag of tags) {
    await exec(c.env.DB, 'INSERT OR IGNORE INTO article_tags (article_id, tag) VALUES (?, ?)', [
      articleId,
      tag.toLowerCase().slice(0, 40),
    ]);
  }

  await exec(c.env.DB, 'DELETE FROM article_products WHERE article_id = ?', [articleId]);
  const products = await getProductsBySlugs(c.env.DB, slugs);
  for (const product of products) {
    await exec(c.env.DB, 'INSERT OR IGNORE INTO article_products (article_id, product_id) VALUES (?, ?)', [
      articleId,
      product.id,
    ]);
  }
}

routes.post('/admin/articles', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/articles' });
  if (!guardResult.ok) return guardResult.response;
  const user = guardResult.user;
  await ensureEditorialVoiceSchema(c.env.DB);

  const validation = await validateArticle(c, guardResult.form, user);
  if (!validation.payload) {
    const data = await articleFormData(c);
    return c.html(
      articleFormPage(c, {
        values: articleValuesFrom(guardResult.form),
        products: data.products,
        revisions: [],
        errors: validation.errors,
        canPublish: hasRole(user, 'editor'),
      }).toString(),
      400,
    );
  }

  const a = validation.payload;
  const id = crypto.randomUUID();
  const now = nowIso();
  const publishedAt = a.status === 'published' ? now : null;

  await exec(
    c.env.DB,
    `INSERT INTO articles
      (id, slug, title, dek, body_md, angle, division, format, author_name, author_role, status, hero_note,
       seo_title, seo_description, featured, sponsored, ai_assisted, correction_note, published_at,
       scheduled_for, created_at, updated_at, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      id,
      a.slug,
      a.title,
      a.dek,
      a.body,
      a.angle,
      a.division,
      a.format,
      a.authorName,
      a.authorRole,
      a.status,
      a.heroNote,
      a.seoTitle,
      a.seoDescription,
      a.featured,
      a.sponsored,
      a.aiAssisted,
      a.correctionNote,
      publishedAt,
      a.scheduledFor,
      now,
      now,
    ],
  );

  await syncArticleRelations(c, id, guardResult.form);
  await exec(
    c.env.DB,
    `INSERT INTO article_revisions (id, article_id, title, body_md, editor, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), id, a.title, a.body, user.displayName, `${a.status} (created)`, now],
  );
  await audit(c.env.DB, actorOf(user), 'article.create', 'article', id, `${a.title} [${a.status}]`);
  return c.redirect(`/admin/articles/${id}?saved=1`, 303);
});

routes.get('/admin/articles/:id', async (c) => {
  const id = c.req.param('id');
  const article = await one<ArticleRow>(c.env.DB, 'SELECT * FROM articles WHERE id = ?', [id]);
  if (!article) return c.notFound();
  const [data, tags, related, revisions] = await Promise.all([
    articleFormData(c),
    all<{ tag: string }>(c.env.DB, 'SELECT tag FROM article_tags WHERE article_id = ? ORDER BY tag', [id]),
    all<{ slug: string }>(
      c.env.DB,
      'SELECT p.slug FROM article_products ap JOIN products p ON p.id = ap.product_id WHERE ap.article_id = ?',
      [id],
    ),
    all<{ editor: string; created_at: string; note: string | null }>(
      c.env.DB,
      'SELECT editor, created_at, note FROM article_revisions WHERE article_id = ? ORDER BY created_at DESC LIMIT 30',
      [id],
    ),
  ]);

  return c.html(
    articleFormPage(c, {
      values: articleValuesFromRow(
        article,
        tags.map((t) => t.tag),
        related.map((r) => r.slug),
      ),
      article,
      products: data.products,
      revisions,
      canPublish: hasRole(c.get('user'), 'editor'),
      notice: c.req.query('saved') ? 'Article saved.' : undefined,
    }).toString(),
  );
});

routes.post('/admin/articles/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await one<ArticleRow>(c.env.DB, 'SELECT * FROM articles WHERE id = ?', [id]);
  if (!existing) return c.notFound();

  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/articles/${id}` });
  if (!guardResult.ok) return guardResult.response;
  const user = guardResult.user;

  await ensureEditorialVoiceSchema(c.env.DB);
  const validation = await validateArticle(c, guardResult.form, user, id, existing.angle ?? null);
  if (!validation.payload) {
    const [data, tags, related, revisions] = await Promise.all([
      articleFormData(c),
      all<{ tag: string }>(c.env.DB, 'SELECT tag FROM article_tags WHERE article_id = ?', [id]),
      all<{ slug: string }>(
        c.env.DB,
        'SELECT p.slug FROM article_products ap JOIN products p ON p.id = ap.product_id WHERE ap.article_id = ?',
        [id],
      ),
      all<{ editor: string; created_at: string; note: string | null }>(
        c.env.DB,
        'SELECT editor, created_at, note FROM article_revisions WHERE article_id = ? ORDER BY created_at DESC LIMIT 30',
        [id],
      ),
    ]);
    return c.html(
      articleFormPage(c, {
        values: articleValuesFrom(guardResult.form),
        article: existing,
        products: data.products,
        revisions,
        errors: validation.errors,
        canPublish: hasRole(user, 'editor'),
      }).toString(),
      400,
    );
  }

  const a = validation.payload;
  const now = nowIso();

  // A published article stays published on a plain save; only explicit actions
  // move it between states.
  const action = str(guardResult.form, 'action') || 'save';
  let status = existing.status;
  if (action !== 'save' || existing.status === 'draft') {
    status = a.status;
  }

  const publishedAt =
    status === 'published' ? (existing.published_at ?? now) : existing.published_at;

  await exec(
    c.env.DB,
    `UPDATE articles SET
       slug = ?, title = ?, dek = ?, body_md = ?, angle = ?, division = ?, format = ?, author_name = ?, author_role = ?,
       status = ?, hero_note = ?, seo_title = ?, seo_description = ?, featured = ?, sponsored = ?, ai_assisted = ?,
       correction_note = ?, published_at = ?, scheduled_for = ?, updated_at = ?
     WHERE id = ?`,
    [
      a.slug,
      a.title,
      a.dek,
      a.body,
      a.angle,
      a.division,
      a.format,
      a.authorName,
      a.authorRole,
      status,
      a.heroNote,
      a.seoTitle,
      a.seoDescription,
      a.featured,
      a.sponsored,
      a.aiAssisted,
      a.correctionNote,
      publishedAt,
      a.scheduledFor,
      now,
      id,
    ],
  );

  await syncArticleRelations(c, id, guardResult.form);
  await exec(
    c.env.DB,
    `INSERT INTO article_revisions (id, article_id, title, body_md, editor, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), id, a.title, a.body, user.displayName, `${action} → ${status}`, now],
  );

  if (action === 'publish' && existing.status !== 'published') {
    await audit(c.env.DB, actorOf(user), 'article.publish', 'article', id, a.title);
  } else {
    await audit(c.env.DB, actorOf(user), 'article.update', 'article', id, `${a.title} [${status}]`);
  }
  return c.redirect(`/admin/articles/${id}?saved=1`, 303);
});

routes.post('/admin/articles/:id/retract', async (c) => {
  const id = c.req.param('id');
  const existing = await one<ArticleRow>(c.env.DB, 'SELECT * FROM articles WHERE id = ?', [id]);
  if (!existing) return c.notFound();
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/articles/${id}` });
  if (!guardResult.ok) return guardResult.response;

  const note = str(guardResult.form, 'note').slice(0, 300);
  if (!note) return c.text('A public reason is required to retract an article.', 400);

  await exec(c.env.DB, "UPDATE articles SET status = 'retracted', correction_note = ?, updated_at = ? WHERE id = ?", [
    note,
    nowIso(),
    id,
  ]);
  await exec(
    c.env.DB,
    'INSERT INTO corrections (id, article_id, product_id, summary, detail, created_at) VALUES (?, ?, NULL, ?, ?, ?)',
    [crypto.randomUUID(), id, `Retraction: ${existing.title}`, note, nowIso()],
  );
  await audit(c.env.DB, actorOf(guardResult.user), 'article.retract', 'article', id, note);
  return c.redirect(`/admin/articles/${id}?saved=1`, 303);
});

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

routes.get('/admin/sources', async (c) => {
  const rows = (await listSources(c.env.DB)) as AdminSource[];
  return c.html(sourcesPage(c, { rows }).toString());
});

routes.post('/admin/sources/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/sources' });
  if (!guardResult.ok) return guardResult.response;

  const source = await one<{ id: string; name: string; kind: string }>(
    c.env.DB,
    'SELECT id, name, kind FROM sources WHERE id = ?',
    [id],
  );
  if (!source) return c.notFound();

  const form = new Form(guardResult.form);
  const reliability = form.int('reliability', { label: 'Reliability', min: 0, max: 100, required: true });
  const permission = form.pick(
    'permission_status',
    ['permitted', 'api_terms', 'link_only', 'unknown', 'blocked'],
    'unknown',
  );
  const schedule = form.optional('schedule', { max: 60 });
  let endpoint = form.optional('endpoint', { max: 500 });
  const enabled = str(guardResult.form, 'enabled') === '1' ? 1 : 0;
  if (enabled && (permission === 'unknown' || permission === 'blocked')) {
    form.fail('A source cannot be enabled while its permission is unknown or blocked.');
  }
  // Feed and JSON endpoints are fetched by the server. Refuse loopback, private
  // networks and non-web schemes so an editor cannot turn ingestion into SSRF.
  if (endpoint) {
    const needsUrl = source.kind === 'rss' || source.kind === 'http_json';
    if (needsUrl || endpoint.includes('://')) {
      const safe = isSafeExternalUrl(endpoint, { httpsOnly: source.kind === 'http_json' });
      if (!safe) {
        form.fail('The endpoint must be a public http(s) web address. Local, private-network and non-web addresses are refused.');
        endpoint = null;
      }
    }
  }
  if (!form.ok) return c.text(form.errors.join(' '), 400);

  await exec(
    c.env.DB,
    'UPDATE sources SET reliability = ?, permission_status = ?, schedule = ?, endpoint = ?, enabled = ? WHERE id = ?',
    [reliability ?? 50, permission, schedule, endpoint, enabled, id],
  );
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    'source.update',
    'source',
    id,
    `${source.name} · reliability ${reliability} · ${permission} · ${enabled ? 'enabled' : 'disabled'}`,
  );
  return c.redirect('/admin/sources', 303);
});

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

routes.get('/admin/claims', async (c) => {
  const rows = await all<AdminClaim>(
    c.env.DB,
    `SELECT cc.id, p.name AS product_name, p.slug AS product_slug, cc.claim, cc.claim_source_url,
            cc.status, cc.measured, cc.evidence, cc.evidence_source_url, cc.checked_at, cc.is_demo
     FROM claim_checks cc JOIN products p ON p.id = cc.product_id
     ORDER BY (cc.status = 'insufficient_evidence') DESC, cc.checked_at DESC
     LIMIT 100`,
  );
  return c.html(claimsPage(c, { rows }).toString());
});

routes.post('/admin/claims/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/claims' });
  if (!guardResult.ok) return guardResult.response;

  const claim = await one<{ id: string; claim: string; product_id: string }>(
    c.env.DB,
    'SELECT id, claim, product_id FROM claim_checks WHERE id = ?',
    [id],
  );
  if (!claim) return c.notFound();

  const form = new Form(guardResult.form);
  const status = form.pick(
    'status',
    ['insufficient_evidence', 'supported', 'partially_supported', 'unsupported', 'contradicted'],
    'insufficient_evidence',
  );
  const evidence = form.optional('evidence', { max: 1000 });
  const measured = form.optional('measured', { max: 200 });
  const evidenceUrl = form.url('evidence_source_url', 'Evidence source');
  if (status !== 'insufficient_evidence' && !evidence && !evidenceUrl) {
    form.fail('A verdict other than “no evidence yet” needs an evidence summary or source.');
  }
  if (!form.ok) return c.text(form.errors.join(' '), 400);

  await exec(
    c.env.DB,
    'UPDATE claim_checks SET status = ?, measured = ?, evidence = ?, evidence_source_url = ?, checked_at = ? WHERE id = ?',
    [status, measured, evidence, evidenceUrl, nowIso(), id],
  );
  await audit(c.env.DB, actorOf(guardResult.user), 'claim.update', 'claim_check', id, `${status} · ${claim.claim.slice(0, 80)}`);
  return c.redirect('/admin/claims', 303);
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const SETTING_KEYS = [
  'site.name',
  'site.tagline',
  'site.domain',
  'site.contact',
  'monetization.affiliate',
  'monetization.ads',
  'monetization.sponsorships',
  'monetization.memberships',
  'editorial.autopublish_structured',
] as const;

routes.get('/admin/settings', async (c) => {
  const rows = await all<{ key: string; value: string }>(c.env.DB, 'SELECT key, value FROM settings');
  const settings: Record<string, string> = {};
  for (const row of rows) settings[row.key] = row.value;
  return c.html(
    settingsPage(c, { settings, secretConfigured: Boolean(c.env.SESSION_SECRET) }).toString(),
  );
});

routes.post('/admin/settings', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/settings' });
  if (!guardResult.ok) return guardResult.response;

  const form = new Form(guardResult.form);
  const siteName = form.text('site_name', { label: 'Site name', required: true, min: 2, max: 80 });
  const tagline = form.text('site_tagline', { label: 'Tagline', required: true, min: 2, max: 120 });
  const domain = form.text('site_domain', { label: 'Domain', required: true, min: 4, max: 120 });
  const contact = form.value('site_contact');
  if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact)) form.fail('Contact email is not valid.');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) form.fail('Domain must look like example.com.');

  if (!form.ok) {
    const rows = await all<{ key: string; value: string }>(c.env.DB, 'SELECT key, value FROM settings');
    const settings: Record<string, string> = {};
    for (const row of rows) settings[row.key] = row.value;
    return c.html(
      settingsPage(c, { settings, secretConfigured: Boolean(c.env.SESSION_SECRET) }).toString(),
      400,
    );
  }

  const updates: Record<string, string> = {
    'site.name': siteName,
    'site.tagline': tagline,
    'site.domain': domain,
    'site.contact': contact,
    'monetization.affiliate': str(guardResult.form, 'monetization.affiliate') === '1' ? '1' : '0',
    'monetization.ads': str(guardResult.form, 'monetization.ads') === '1' ? '1' : '0',
    'monetization.sponsorships': str(guardResult.form, 'monetization.sponsorships') === '1' ? '1' : '0',
    'monetization.memberships': str(guardResult.form, 'monetization.memberships') === '1' ? '1' : '0',
    'editorial.autopublish_structured': str(guardResult.form, 'editorial.autopublish_structured') === '1' ? '1' : '0',
  };

  const now = nowIso();
  for (const key of SETTING_KEYS) {
    await exec(
      c.env.DB,
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, updates[key] ?? '', now],
    );
  }

  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    'settings.update',
    'settings',
    null,
    `brand=${siteName}; monetisation: affiliate=${updates['monetization.affiliate']} ads=${updates['monetization.ads']} sponsorships=${updates['monetization.sponsorships']}`,
  );
  return c.redirect('/admin/settings?saved=1', 303);
});

// ---------------------------------------------------------------------------
// Audit, jobs, media, users
// ---------------------------------------------------------------------------

routes.get('/admin/audit', async (c) => {
  const rows = await all<{
    actor_label: string;
    action: string;
    entity: string;
    entity_id: string | null;
    detail: string | null;
    created_at: string;
  }>(c.env.DB, 'SELECT actor_label, action, entity, entity_id, detail, created_at FROM audit_log ORDER BY created_at DESC LIMIT 200');
  return c.html(auditPage(c, { rows }).toString());
});

routes.get('/admin/jobs', async (c) => {
  const jobs = await all<{
    id: string;
    kind: string;
    status: string;
    dry_run: number;
    started_at: string;
    finished_at: string | null;
    items_found: number;
    items_created: number;
    error: string | null;
    triggered_by: string | null;
    source_name: string | null;
  }>(
    c.env.DB,
    `SELECT j.id, j.kind, j.status, j.dry_run, j.started_at, j.finished_at, j.items_found, j.items_created,
            j.error, j.triggered_by, s.name AS source_name
     FROM ingestion_jobs j LEFT JOIN sources s ON s.id = j.source_id
     ORDER BY j.started_at DESC LIMIT 50`,
  );

  const selectedId = c.req.query('job') ?? null;
  let items: { title: string; url: string | null; status: string; product_slug: string | null; note: string | null }[] = [];
  if (selectedId) {
    items = await all(
      c.env.DB,
      'SELECT title, url, status, product_slug, note FROM ingestion_items WHERE job_id = ? ORDER BY created_at LIMIT 200',
      [selectedId],
    );
  }

  return c.html(jobsPage(c, { jobs, items, selectedId }).toString());
});

/** /admin/media is served by routes/admin-media.ts, which owns provenance. */

routes.get('/admin/users', async (c) => {
  const rows = await all<{
    id: string;
    email: string;
    display_name: string;
    role: string;
    status: string;
    created_at: string;
    review_count: number;
  }>(
    c.env.DB,
    `SELECT u.id, u.email, u.display_name, u.role, u.status, u.created_at,
            (SELECT COUNT(*) FROM community_reviews cr WHERE cr.user_id = u.id) AS review_count
     FROM users u ORDER BY u.created_at DESC LIMIT 200`,
  );
  return c.html(usersPage(c, { rows }).toString());
});

routes.post('/admin/users/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'owner', loginNext: '/admin/users' });
  if (!guardResult.ok) return guardResult.response;
  const actor = guardResult.user;

  const target = await one<{ id: string; role: string; status: string; display_name: string }>(
    c.env.DB,
    'SELECT id, role, status, display_name FROM users WHERE id = ?',
    [id],
  );
  if (!target) return c.notFound();

  const form = new Form(guardResult.form);
  const role = form.pick('role', ['member', 'moderator', 'editor', 'owner'], 'member');
  const status = form.pick('status', ['active', 'suspended'], 'active');

  if (target.id === actor.id && (role !== 'owner' || status !== 'active')) {
    form.fail('You cannot remove your own owner access or suspend yourself. Ask another owner first.');
  }
  if (target.role === 'owner' && role !== 'owner') {
    const owners = await one<{ c: number }>(c.env.DB, "SELECT COUNT(*) AS c FROM users WHERE role = 'owner' AND status = 'active'");
    if (Number(owners?.c ?? 0) <= 1) form.fail('This is the last active owner. Promote another owner before changing this one.');
  }
  if (!form.ok) return c.text(form.errors.join(' '), 400);

  await exec(c.env.DB, 'UPDATE users SET role = ?, status = ?, updated_at = ? WHERE id = ?', [
    role,
    status,
    nowIso(),
    id,
  ]);
  await audit(
    c.env.DB,
    actorOf(actor),
    'user.update',
    'user',
    id,
    `${target.display_name}: role ${target.role} → ${role}, status ${target.status} → ${status}`,
  );
  return c.redirect('/admin/users', 303);
});
