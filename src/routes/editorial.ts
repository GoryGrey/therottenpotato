import { Hono, type Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { all, scalar } from '../lib/db';
import {
  getArticleBySlug,
  getArticleRelations,
  getCompany,
  getCompanyEvidence,
  getExperiment,
  getExperimentBenchmarks,
  listArticles,
  listCompanies,
  listExperiments,
  listProducts,
} from '../lib/repo';
import {
  renderArticle,
  renderCompanyRecord,
  renderCorrections,
  renderDivision,
  renderEditorialNotFound,
  renderExperiment,
  renderLabsIndex,
  renderRotIndex,
  type CorrectionRecord,
} from '../views/editorial';
import type { DivisionKey } from '../lib/format';
import { ensureArticleDisclosureSchema } from '../lib/article-disclosure';

export const routes = new Hono<AppEnv>();

function notFound(c: Context<AppEnv>, message: string): Response {
  return c.html(renderEditorialNotFound(c, message), 404);
}

function divisionRoute(division: DivisionKey) {
  return async (c: Context<AppEnv>) => {
    const requested = Number.parseInt(c.req.query('page') ?? '1', 10);
    const page = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 200) : 1;
    const result = await listArticles(c.env.DB, {
      division,
      status: 'published',
      demo: c.get('demoMode'),
      page,
      perPage: 10,
    });
    return c.html(
      renderDivision(c, {
        division,
        rows: result.rows,
        page: result.page,
        pages: result.pages,
        total: result.total,
      }),
    );
  };
}

routes.get('/daily-rot', divisionRoute('daily_rot'));
routes.get('/deep-fried', divisionRoute('deep_fried'));
routes.get('/fresh-spuds', divisionRoute('fresh_spuds'));

/* ------------------------------------------------------------------ */
/* Article                                                             */
/* ------------------------------------------------------------------ */

routes.get('/article/:slug', async (c) => {
  const slug = c.req.param('slug');
  const db = c.env.DB;
  await ensureArticleDisclosureSchema(db);
  const article = await getArticleBySlug(db, slug);
  if (!article) return notFound(c, 'That article does not exist, or it was never published.');

  const demo = c.get('demoMode');
  if (article.is_demo === 1 && !demo) {
    return notFound(c, 'That article is part of the demonstration dataset and is not published.');
  }

  const user = c.get('user');
  const canPreview = !!user && (user.role === 'owner' || user.role === 'editor');
  const scheduled = article.scheduled_for ? new Date(article.scheduled_for).getTime() > Date.now() : false;
  const live = article.status === 'published' && !scheduled;

  if (!live && !canPreview) {
    return notFound(c, 'That article is not published.');
  }

  const [{ products, tags }, related, revisionCount, corrections] = await Promise.all([
    getArticleRelations(db, article.id),
    listArticles(db, {
      division: article.division,
      status: 'published',
      demo,
      limit: 5,
    }),
    scalar(db, 'SELECT COUNT(*) AS c FROM article_revisions WHERE article_id = ?', [article.id]),
    all<CorrectionRecord>(
      db,
      `SELECT id, summary, detail, created_at, published_at
       FROM corrections WHERE article_id = ? ORDER BY created_at DESC`,
      [article.id],
    ),
  ]);

  return c.html(
    renderArticle(c, {
      article,
      products,
      tags,
      related: related.rows.filter((row) => row.slug !== article.slug).slice(0, 4),
      revisions: revisionCount,
      corrections,
      live,
    }),
  );
});

/* ------------------------------------------------------------------ */
/* Potato Labs                                                         */
/* ------------------------------------------------------------------ */

routes.get('/labs', async (c) => {
  const experiments = await listExperiments(c.env.DB, c.get('demoMode'));
  return c.html(renderLabsIndex(c, experiments));
});

routes.get('/labs/:slug', async (c) => {
  const slug = c.req.param('slug');
  const experiment = await getExperiment(c.env.DB, slug);
  if (!experiment) return notFound(c, 'That experiment record does not exist.');
  const isDemoExperiment = Number((experiment as unknown as { is_demo?: number }).is_demo ?? 0) === 1;
  if (isDemoExperiment && !c.get('demoMode')) {
    return notFound(c, 'That experiment is part of the demonstration dataset and is not published.');
  }
  const benchmarks = await getExperimentBenchmarks(c.env.DB, experiment.id);
  return c.html(renderExperiment(c, experiment, benchmarks));
});

/* ------------------------------------------------------------------ */
/* The Rot Index                                                       */
/* ------------------------------------------------------------------ */

routes.get('/rot-index', async (c) => {
  const db = c.env.DB;
  const demo = c.get('demoMode');
  const companies = await listCompanies(db, demo);
  const rows = await all<{ company_id: string; c: number }>(
    db,
    `SELECT company_id, COUNT(*) AS c FROM company_evidence ${demo ? '' : 'WHERE is_demo = 0'} GROUP BY company_id`,
  );
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.company_id] = row.c;
  return c.html(renderRotIndex(c, companies, counts));
});

routes.get('/rot-index/:slug', async (c) => {
  const slug = c.req.param('slug');
  const db = c.env.DB;
  const demo = c.get('demoMode');
  const company = await getCompany(db, slug, demo);
  if (!company) return notFound(c, 'That company record does not exist.');

  const [evidence, products] = await Promise.all([
    getCompanyEvidence(db, company.id),
    listProducts(db, { company: slug, demo, perPage: 24, sort: 'score' }),
  ]);

  return c.html(
    renderCompanyRecord(
      c,
      company,
      demo ? evidence : evidence.filter((item) => (item as { is_demo?: number }).is_demo !== 1),
      products.rows,
    ),
  );
});

/* ------------------------------------------------------------------ */
/* Corrections                                                         */
/* ------------------------------------------------------------------ */

routes.get('/corrections', async (c) => {
  const corrections = await all<CorrectionRecord>(
    c.env.DB,
    `SELECT cor.id, cor.summary, cor.detail, cor.created_at, cor.published_at,
            a.slug AS article_slug, a.title AS article_title,
            p.slug AS product_slug, p.name AS product_name
     FROM corrections cor
     LEFT JOIN articles a ON a.id = cor.article_id
     LEFT JOIN products p ON p.id = cor.product_id
     ORDER BY cor.created_at DESC
     LIMIT 100`,
  );
  return c.html(renderCorrections(c, corrections));
});
