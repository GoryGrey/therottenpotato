import { Hono, type Context } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import type { D1Database } from '../lib/d1';
import { hasRole } from '../lib/auth';
import { all, audit, one, scalar } from '../lib/db';
import { checkMutation, str } from '../lib/forms';
import { ensurePhase2Schema } from '../lib/schema';
import { ensureMediaSchema } from '../lib/schema';
import { listBrokenMedia, mediaStats } from '../lib/media';
import { articlesWithoutHero } from '../lib/article-media';
import {
  buildDrafts,
  ensureFeedRegistry,
  ensureNewsroomSchema,
  listFeedSources,
  newsroomStatus,
  runNewsroom,
} from '../lib/newsroom';
import {
  acceptCandidate,
  ensureReviewHarvestSchema,
  rejectCandidate,
} from '../lib/review-harvest';
import { recalculateProductScore } from '../lib/score-runner';
import { sourceHealth } from '../lib/scheduler';
import { newsroomAttention, selectEditorialTopics } from '../lib/newsroom-attention';
import {
  healthPage,
  newsroomPage,
  reviewsAggregationPage,
  type CandidateView,
  type ModerateReviewView,
  type ScoreCheckView,
} from '../views/admin-newsroom';

/**
 * The owner's editorial control centre: research desk, review aggregation and
 * automation health.
 *
 * Guards are declared here because Hono applies middleware per router; the
 * admin router's `/admin/*` middleware does not run for these paths. Mutations
 * also pass checkMutation(), which re-checks role, origin and CSRF.
 */

export const routes = new Hono<AppEnv>();

function guard(minRole: SessionUser['role']) {
  return async (c: Context<AppEnv>, next: () => Promise<void>) => {
    const user = c.get('user');
    if (!user) {
      const url = new URL(c.req.url);
      return c.redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`, 303);
    }
    if (!hasRole(user, minRole)) {
      return c.text('Your account does not have permission to open the editorial studio.', 403);
    }
    if (!c.env.SESSION_SECRET && c.env.DEMO_MODE !== '1') {
      return c.text('SESSION_SECRET is not set. Administrative writes fail closed. See DEPLOYMENT.md.', 503);
    }
    await next();
  };
}

routes.use('/admin/newsroom', guard('editor'));
routes.use('/admin/newsroom/*', guard('editor'));
routes.use('/admin/health', guard('moderator'));
routes.use('/admin/reviews', guard('moderator'));
routes.use('/admin/reviews/candidate/*', guard('editor'));

function actorOf(user: SessionUser) {
  return { id: user.id, label: user.displayName };
}

function queryNotice(c: Context<AppEnv>): string | undefined {
  const value = c.req.query('notice');
  return value ? value.slice(0, 400) : undefined;
}

function queryError(c: Context<AppEnv>): string | undefined {
  const value = c.req.query('error');
  return value ? value.slice(0, 400) : undefined;
}

async function count(db: D1Database, sql: string, params: unknown[] = []): Promise<number> {
  try {
    return await scalar(db, sql, params);
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Newsroom
// ---------------------------------------------------------------------------

/**
 * Draft rows for the editorial queue. The brand-voice and series columns are
 * added by other modules at their own pace, so a missing column must degrade to
 * an empty value, not a 500.
 */
interface DraftQueueRow {
  id: string;
  slug: string;
  title: string;
  division: string;
  status: string;
  created_at: string;
  published_at: string | null;
  body_md: string;
  series?: string | null;
  angle?: string | null;
  angle_note?: string | null;
  voice_status?: string | null;
  voice_version?: string | null;
  fact_check_status?: string | null;
}

async function draftQueue(db: D1Database): Promise<DraftQueueRow[]> {
  const where = "WHERE author_name = 'The Rotten Potato Newsroom' OR ai_assisted = 1";
  try {
    return await all<DraftQueueRow>(
      db,
      `SELECT id, slug, title, division, status, created_at, published_at, body_md,
              series, angle, angle_note, voice_status, voice_version, fact_check_status
         FROM articles ${where} ORDER BY created_at DESC LIMIT 30`,
    );
  } catch {
    return all<DraftQueueRow>(
      db,
      `SELECT id, slug, title, division, status, created_at, published_at, body_md
         FROM articles ${where} ORDER BY created_at DESC LIMIT 30`,
    );
  }
}

export async function renderNewsroom(c: Context<AppEnv>, error?: string): Promise<Response> {
  const db = c.env.DB;
  await ensureNewsroomSchema(db);
  await ensureFeedRegistry(db);
  await ensurePhase2Schema(db);

  const [status, sources, runRows, draftRows, draftTotal, missing, attention, topics] = await Promise.all([
    newsroomStatus(db),
    listFeedSources(db),
    all<{
      id: string;
      started_at: string;
      finished_at: string | null;
      status: string;
      sources_run: number;
      items_found: number;
      items_new: number;
      items_duplicate: number;
      items_queued: number;
    }>(db, 'SELECT * FROM news_runs ORDER BY started_at DESC LIMIT 5'),
    draftQueue(db),
    count(db, "SELECT COUNT(*) AS c FROM articles WHERE status = 'draft'"),
    articlesWithoutHero(db, 20),
    newsroomAttention(db).catch(() => null),
    selectEditorialTopics(db, { limit: 5 }).catch(() => []),
  ]);

  const drafts = draftRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    division: row.division,
    status: row.status,
    created_at: row.created_at,
    published_at: row.published_at,
    source_count: (row.body_md.match(/https?:\/\//g) ?? []).length,
    series: row.series ?? null,
    angle: row.angle ?? null,
    angle_note: row.angle_note ?? null,
    voice_status: row.voice_status ?? null,
    voice_version: row.voice_version ?? null,
    fact_check_status: row.fact_check_status ?? null,
  }));

  return c.html(
    newsroomPage(c, {
      items: status.items,
      byDivision: status.byDivision,
      drafts,
      draftTotal,
      missingHeroes: missing,
      sources,
      runs: runRows,
      attention,
      topics,
      notice: queryNotice(c),
      error: error ?? queryError(c),
    }).toString(),
  );
}

routes.get('/admin/newsroom', (c) => renderNewsroom(c));

routes.post('/admin/newsroom/run', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/newsroom' });
  if (!check.ok) return check.response;
  const limit = Math.min(Math.max(Number(str(check.form, 'limit')) || 4, 1), 6);
  const dryRun = str(check.form, 'dry_run') === '1';
  try {
    await ensureNewsroomSchema(c.env.DB);
    const result = await runNewsroom(c.env.DB, { dryRun, limit, perSource: 20 });
    await audit(
      c.env.DB,
      actorOf(check.user),
      dryRun ? 'newsroom.run.dry' : 'newsroom.run',
      'news_run',
      result.id,
      `${result.sourcesRun} feeds · found ${result.itemsFound} · new ${result.itemsNew} · duplicates ${result.itemsDuplicate}`,
    );
    return c.redirect(
      `/admin/newsroom?notice=${encodeURIComponent(
        `${dryRun ? 'Dry run' : 'Research cycle'} finished: ${result.sourcesRun} feed(s), ${result.itemsFound} item(s) found, ${result.itemsNew} new, ${result.itemsDuplicate} duplicate(s) rejected.`,
      )}`,
      303,
    );
  } catch (error) {
    await audit(c.env.DB, actorOf(check.user), 'newsroom.run.failed', 'news_run', null, String((error as Error).message ?? error).slice(0, 300));
    return c.redirect(`/admin/newsroom?error=${encodeURIComponent(`The research cycle failed: ${String((error as Error).message ?? error).slice(0, 240)}`)}`, 303);
  }
});

routes.post('/admin/newsroom/drafts', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/newsroom' });
  if (!check.ok) return check.response;
  const limit = Math.min(Math.max(Number(str(check.form, 'limit')) || 5, 1), 20);
  try {
    const created = await buildDrafts(c.env.DB, { limit, dryRun: false });
    await audit(c.env.DB, actorOf(check.user), 'newsroom.drafts', 'article', null, `${created.length} draft(s) from stored items`);
    return c.redirect(
      `/admin/newsroom?notice=${encodeURIComponent(
        created.length === 0
          ? 'No unused story was available. Run a research cycle first.'
          : `${created.length} draft(s) created. They are not published: open each one, check the sources and publish deliberately.`,
      )}`,
      303,
    );
  } catch (error) {
    return c.redirect(`/admin/newsroom?error=${encodeURIComponent(`Draft generation failed: ${String((error as Error).message ?? error).slice(0, 240)}`)}`, 303);
  }
});

// ---------------------------------------------------------------------------
// Review aggregation
// ---------------------------------------------------------------------------

export async function renderReviews(c: Context<AppEnv>, error?: string): Promise<Response> {
  const db = c.env.DB;
  await ensureReviewHarvestSchema(db);

  const [candidates, candidateCounts, scoreRows, reviewRows, reviewCounts] = await Promise.all([
    all<CandidateView>(
      db,
      `SELECT c.id, p.name AS product_name, c.publisher, c.url, c.title, c.published_at,
              c.score_raw, c.score_scale, c.score_pct, c.http_status, c.status, c.reject_reason,
              c.created_at, c.excerpt
         FROM review_candidates c JOIN products p ON p.id = c.product_id
        ORDER BY CASE c.status WHEN 'candidate' THEN 0 ELSE 1 END, c.created_at DESC
        LIMIT 120`,
    ),
    all<{ status: string; c: number }>(db, 'SELECT status, COUNT(*) AS c FROM review_candidates GROUP BY status'),
    all<ScoreCheckView>(
      db,
      `SELECT p.slug, p.name, p.spudscore, p.score_status,
              (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.status = 'accepted'
                 AND r.coi_flag = 0 AND r.score_pct IS NOT NULL AND r.is_demo = p.is_demo) AS counted,
              v.verdict, v.created_at AS verified_at, v.detail
         FROM products p
         LEFT JOIN score_verifications v ON v.id = (
           SELECT id FROM score_verifications WHERE product_id = p.id ORDER BY created_at DESC LIMIT 1
         )
        WHERE p.is_demo = 0 AND (p.spudscore IS NOT NULL OR p.score_status <> 'unrated')
        ORDER BY p.spudscore DESC`,
    ),
    all<ModerateReviewView>(
      db,
      `SELECT r.id, p.name AS product_name, r.publisher, r.title, r.url, r.published_at,
              r.score_pct, r.status, r.coi_flag
         FROM reviews r JOIN products p ON p.id = r.product_id
        WHERE r.is_demo = 0
        ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END,
                 r.published_at DESC LIMIT 40`,
    ),
    all<{ status: string; c: number }>(db, 'SELECT status, COUNT(*) AS c FROM reviews WHERE is_demo = 0 GROUP BY status'),
  ]);

  const candidateCount = (status: string) => Number(candidateCounts.find((row) => row.status === status)?.c ?? 0);
  const reviewCount = (status: string) => Number(reviewCounts.find((row) => row.status === status)?.c ?? 0);

  return c.html(
    reviewsAggregationPage(c, {
      candidates,
      counts: {
        candidate: candidateCount('candidate'),
        accepted: candidateCount('accepted'),
        rejected: candidateCount('rejected'),
      },
      scores: scoreRows,
      reviews: reviewRows,
      reviewCounts: {
        pending: reviewCount('pending'),
        accepted: reviewCount('accepted'),
        rejected: reviewCount('rejected'),
      },
      notice: queryNotice(c),
      error: error ?? queryError(c),
    }).toString(),
  );
}

routes.get('/admin/reviews', (c) => renderReviews(c));

routes.post('/admin/reviews/candidate/:id', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/reviews' });
  if (!check.ok) return check.response;
  await ensureReviewHarvestSchema(c.env.DB);
  const id = c.req.param('id');
  const decision = str(check.form, 'decision');
  const note = str(check.form, 'note').trim().slice(0, 300);

  const candidate = await one<{ product_id: string; url: string }>(
    c.env.DB,
    'SELECT product_id, url FROM review_candidates WHERE id = ?',
    [id],
  );
  if (!candidate) return c.redirect(`/admin/reviews?error=${encodeURIComponent('That candidate does not exist.')}`, 303);

  if (decision === 'accept') {
    const result = await acceptCandidate(c.env.DB, id);
    if (!result.accepted) {
      await audit(c.env.DB, actorOf(check.user), 'review.candidate.blocked', 'review_candidate', id, result.reason);
      return c.redirect(`/admin/reviews?error=${encodeURIComponent(`Not accepted: ${result.reason}`)}`, 303);
    }
    await recalculateProductScore(c.env.DB, candidate.product_id);
    await audit(c.env.DB, actorOf(check.user), 'review.candidate.accept', 'review_candidate', id, candidate.url);
    return c.redirect(
      `/admin/reviews?notice=${encodeURIComponent('Review accepted as evidence and the product score was recomputed.')}`,
      303,
    );
  }

  if (decision === 'reject') {
    await rejectCandidate(c.env.DB, id, note || 'Rejected by an editor');
    await audit(c.env.DB, actorOf(check.user), 'review.candidate.reject', 'review_candidate', id, note || candidate.url);
    return c.redirect(`/admin/reviews?notice=${encodeURIComponent('Candidate rejected. The reason is recorded.')}`, 303);
  }

  return c.redirect(`/admin/reviews?error=${encodeURIComponent('Choose accept or reject.')}`, 303);
});

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export async function renderHealth(c: Context<AppEnv>): Promise<Response> {
  const db = c.env.DB;
  await Promise.all([ensurePhase2Schema(db), ensureMediaSchema(db), ensureReviewHarvestSchema(db), ensureNewsroomSchema(db)]);

  const [sweeps, runs, media, broken, candidateRows, demo, pendingArticles, publishedArticles, auditRows] = await Promise.all([
    all<{
      id: string;
      started_at: string;
      finished_at: string | null;
      status: string;
      sources_due: number;
      sources_run: number;
      error: string | null;
    }>(db, 'SELECT id, started_at, finished_at, status, sources_due, sources_run, error FROM ingestion_sweeps ORDER BY started_at DESC LIMIT 10'),
    all<{
      id: string;
      started_at: string;
      finished_at: string | null;
      status: string;
      sources_run: number;
      items_found: number;
      items_new: number;
      items_duplicate: number;
      items_queued: number;
    }>(db, 'SELECT * FROM news_runs ORDER BY started_at DESC LIMIT 10'),
    mediaStats(db),
    listBrokenMedia(db),
    all<{ status: string; c: number }>(db, 'SELECT status, COUNT(*) AS c FROM review_candidates GROUP BY status'),
    one<{ products: number; reviews: number; articles: number; community: number }>(
      db,
      `SELECT (SELECT COUNT(*) FROM products WHERE is_demo = 1) AS products,
              (SELECT COUNT(*) FROM reviews WHERE is_demo = 1) AS reviews,
              (SELECT COUNT(*) FROM articles WHERE is_demo = 1) AS articles,
              (SELECT COUNT(*) FROM community_reviews WHERE is_demo = 1) AS community`,
    ),
    count(db, "SELECT COUNT(*) AS c FROM articles WHERE status IN ('draft','in_review','scheduled')"),
    count(db, "SELECT COUNT(*) AS c FROM articles WHERE status = 'published' AND is_demo = 0"),
    all<{
      id: string;
      actor_label: string;
      action: string;
      entity: string;
      entity_id: string | null;
      detail: string | null;
      created_at: string;
    }>(db, 'SELECT id, actor_label, action, entity, entity_id, detail, created_at FROM audit_log ORDER BY created_at DESC LIMIT 20'),
  ]);

  const candidateCount = (status: string) => Number(candidateRows.find((row) => row.status === status)?.c ?? 0);

  // Scheduling, failed jobs, workflow state and publication history. Every one
  // of these degrades to an empty list if its table or column is not there yet.
  const [health, failedJobs, publicationRows, seriesRows, workflowRows] = await Promise.all([
    sourceHealth(db, new Date()).catch(() => [] as Awaited<ReturnType<typeof sourceHealth>>),
    all<{ id: string; status: string; attempts: number | null; error: string | null }>(
      db,
      "SELECT id, status, attempts, error FROM ingestion_jobs WHERE status = 'failed' ORDER BY rowid DESC LIMIT 10",
    ).catch(() => [] as { id: string; status: string; attempts: number | null; error: string | null }[]),
    all<{ slug: string; title: string; division: string; published_at: string | null; correction_note: string | null }>(
      db,
      "SELECT slug, title, division, published_at, correction_note FROM articles WHERE status = 'published' AND is_demo = 0 ORDER BY published_at DESC LIMIT 12",
    ).catch(() => [] as { slug: string; title: string; division: string; published_at: string | null; correction_note: string | null }[]),
    all<{ slug: string; series: string | null }>(
      db,
      "SELECT slug, series FROM articles WHERE status = 'published' AND is_demo = 0 AND series IS NOT NULL",
    ).catch(() => [] as { slug: string; series: string | null }[]),
    all<{ voice_status: string | null; c: number }>(
      db,
      "SELECT voice_status, COUNT(*) AS c FROM articles WHERE status IN ('draft','in_review') GROUP BY voice_status",
    ).catch(() => [] as { voice_status: string | null; c: number }[]),
  ]);

  const seriesBySlug = new Map(seriesRows.map((row) => [row.slug, row.series]));
  const publications = publicationRows.map((row) => ({ ...row, series: seriesBySlug.get(row.slug) ?? null }));
  const dueSources = health.filter((source) => source.due).length;
  const failingSources = health.filter((source) => source.enabled && source.consecutiveFailures > 0).length;
  const workflow = Object.fromEntries(workflowRows.map((row) => [row.voice_status ?? 'not recorded', Number(row.c)]));

  return c.html(
    healthPage(c, {
      sweeps,
      runs,
      media,
      brokenMedia: broken.length,
      reviewCandidates: {
        candidate: candidateCount('candidate'),
        accepted: candidateCount('accepted'),
        rejected: candidateCount('rejected'),
      },
      demo: demo ?? { products: 0, reviews: 0, articles: 0, community: 0 },
      pendingArticles,
      publishedArticles,
      audit: auditRows,
      dueSources,
      failingSources,
      enabledSources: health.filter((source) => source.enabled).length,
      failedJobs,
      publications,
      workflow,
    }).toString(),
  );
}

routes.get('/admin/health', (c) => renderHealth(c));
