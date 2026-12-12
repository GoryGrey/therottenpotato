import { Hono, type Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { hasRole } from '../lib/auth';
import { audit, exec, one } from '../lib/db';
import { checkMutation, str } from '../lib/forms';
import {
  ensureEditorialSchema,
  generateComparisonUpdate,
  generateDailyBrief,
  generateReleaseDrafts,
  listGeneratedDrafts,
  listQueueItems,
  queueCounts,
  type DraftResult,
} from '../lib/editorial';
import { queuePage, type QueueDraftView } from '../views/queue';
import { webError } from '../views/admin';

/**
 * Editorial automation routes. Mounted by the parent at '/'.
 * Every route requires the 'editor' role, a same-origin request and a CSRF
 * token, and every mutation writes an audit entry.
 */

export const routes = new Hono<AppEnv>();

async function editorGuard(c: Context<AppEnv>, next: () => Promise<void>) {
  const user = c.get('user');
  if (!user) {
    const url = new URL(c.req.url);
    return c.redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`, 303);
  }
  if (!hasRole(user, 'editor')) {
    return c.html(
      webError(
        c,
        'Editorial queue',
        'Access denied',
        'The editorial queue is limited to editors and the owner. Ask the owner for the editor role.',
      ).toString(),
      403,
    );
  }
  if (!c.env.SESSION_SECRET && c.env.DEMO_MODE !== '1') {
    return c.html(
      webError(
        c,
        'Editorial queue',
        'Server configuration is incomplete',
        'SESSION_SECRET is not set. Editorial writes fail closed until the owner configures it. See DEPLOYMENT.md.',
      ).toString(),
      503,
    );
  }
  await next();
}

routes.use('/admin/queue', editorGuard);
routes.use('/admin/queue/*', editorGuard);

async function renderQueue(c: Context<AppEnv>, result: DraftResult | null = null, error: string | null = null) {
  const db = c.env.DB;
  await ensureEditorialSchema(db);
  const statusParam = c.req.query('status') ?? 'needs_review';
  const draftId = c.req.query('draft') ?? null;

  const [counts, items, drafts] = await Promise.all([
    queueCounts(db),
    listQueueItems(db, statusParam, 50),
    listGeneratedDrafts(db, 30),
  ]);

  let draft: QueueDraftView | null = null;
  if (draftId) {
    draft = await one<QueueDraftView>(
      db,
      `SELECT a.id, a.title, a.slug, a.body_md, a.status, a.hero_note, a.created_at,
              ed.kind, ed.source_urls
       FROM articles a LEFT JOIN editorial_drafts ed ON ed.article_id = a.id
       WHERE a.id = ?`,
      [draftId],
    );
  }

  return c.html(
    queuePage(c, {
      counts,
      items,
      drafts,
      itemStatus: statusParam,
      draft,
      result,
      error,
    }).toString(),
  );
}

routes.get('/admin/queue', async (c) => renderQueue(c));

routes.post('/admin/queue/generate', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/queue' });
  if (!check.ok) return check.response;

  const kind = str(check.form, 'kind');
  const dryRun = str(check.form, 'dryRun') === '1' || str(check.form, 'dryRun') === 'on';
  const category = str(check.form, 'category') || undefined;
  const now = new Date();

  let result: DraftResult;
  try {
    if (kind === 'releases') {
      result = await generateReleaseDrafts(c.env.DB, { now, dryRun, limit: 8 });
    } else if (kind === 'brief') {
      result = await generateDailyBrief(c.env.DB, { now, dryRun });
    } else if (kind === 'comparison') {
      result = await generateComparisonUpdate(c.env.DB, { now, dryRun, categorySlug: category });
    } else {
      return renderQueue(c, null, 'Unknown generator.');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await audit(c.env.DB, { id: check.user.id, label: check.user.displayName }, 'editorial.generate_failed', 'articles', null, `${kind}: ${message}`);
    return renderQueue(c, null, `The generator failed: ${message}`);
  }

  await audit(
    c.env.DB,
    { id: check.user.id, label: check.user.displayName },
    'editorial.generate',
    'articles',
    result.created[0]?.articleId ?? null,
    `${kind}: created=${result.created.length} skipped=${result.skipped}${dryRun ? ' (dry run)' : ''}`,
  );

  return renderQueue(c, result);
});

routes.post('/admin/queue/items/:id', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/queue' });
  if (!check.ok) return check.response;

  const id = c.req.param('id');
  const allowed = new Set(['linked', 'ignored', 'needs_review']);
  const status = str(check.form, 'status');
  if (!allowed.has(status)) {
    return renderQueue(c, null, 'Choose a valid decision for the item.');
  }
  const note = str(check.form, 'note').trim().slice(0, 200);

  const item = await one<{ id: string; title: string }>(c.env.DB, 'SELECT id, title FROM ingestion_items WHERE id = ?', [id]);
  if (!item) return renderQueue(c, null, 'That queue item does not exist.');

  await exec(c.env.DB, 'UPDATE ingestion_items SET status = ?, note = COALESCE(?, note) WHERE id = ?', [
    status,
    note || null,
    id,
  ]);
  await audit(
    c.env.DB,
    { id: check.user.id, label: check.user.displayName },
    'editorial.queue_item',
    'ingestion_items',
    id,
    `${status}${note ? `: ${note}` : ''}`,
  );

  return c.redirect('/admin/queue?status=needs_review', 303);
});

/** Last time the desk generated anything; used by other admin surfaces. */
export async function queueLastRun(c: Context<AppEnv>): Promise<string | null> {
  const row = await one<{ generated_at: string }>(
    c.env.DB,
    'SELECT generated_at FROM editorial_drafts ORDER BY generated_at DESC LIMIT 1',
  );
  return row?.generated_at ?? null;
}
