import { Hono, type Context } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import { hasRole } from '../lib/auth';
import { checkMutation, str } from '../lib/forms';
import { audit, one } from '../lib/db';
import {
  composeWeeklyIssue,
  deleteSubscriber,
  ensureNewsletterSchema,
  getIssue,
  listIssues,
  listSubscribers,
  previousCompleteWeek,
  setIssueStatus,
  subscriberCounts,
  unsubscribeByToken,
  updateIssue,
  type SubscriberStatus,
} from '../lib/newsletter';
import { issuePage, issuesPage, subscribersPage } from '../views/admin-newsletter';
import { summariseRecipients } from '../lib/newsletter-provider';

/**
 * Studio routes for Get the Dirt.
 *
 * Same guard pattern as the other studio routers: these paths sit under
 * /admin/newsletter and need their own role check. Every mutation also passes
 * checkMutation(), which re-checks role, origin and CSRF.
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

routes.use('/admin/newsletter', guard('editor'));
routes.use('/admin/newsletter/*', guard('editor'));

function notice(c: Context<AppEnv>): string | undefined {
  const value = c.req.query('notice');
  return value ? value.slice(0, 400) : undefined;
}

function errorOf(c: Context<AppEnv>): string | undefined {
  const value = c.req.query('error');
  return value ? value.slice(0, 400) : undefined;
}

function actorOf(user: SessionUser) {
  return { id: user.id, label: user.displayName };
}

// ---------------------------------------------------------------------------
// Subscribers
// ---------------------------------------------------------------------------

routes.get('/admin/newsletter', async (c) => {
  await ensureNewsletterSchema(c.env.DB);
  const statusRaw = c.req.query('status');
  const filter: SubscriberStatus | 'all' =
    statusRaw === 'subscribed' || statusRaw === 'unsubscribed' ? statusRaw : 'all';
  const query = (c.req.query('q') ?? '').trim().slice(0, 100);
  const [counts, subscribers, allSubscribers] = await Promise.all([
    subscriberCounts(c.env.DB),
    listSubscribers(c.env.DB, { status: filter, query, limit: 200 }),
    listSubscribers(c.env.DB, { limit: 1000 }),
  ]);
  const error = errorOf(c);
  return c.html(
    subscribersPage(c, {
      counts,
      recipients: summariseRecipients(allSubscribers),
      subscribers,
      filter,
      query,
      notice: notice(c),
      errors: error ? [error] : undefined,
    }).toString(),
  );
});

routes.post('/admin/newsletter/subscribers/:id/unsubscribe', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor' });
  if (!guardResult.ok) return guardResult.response;
  const id = c.req.param('id');
  const row = await one<{ token: string }>(c.env.DB, 'SELECT token FROM newsletter_subscribers WHERE id = ?', [id]);
  if (!row) {
    return c.redirect(`/admin/newsletter?error=${encodeURIComponent('No subscriber with that record.')}`, 303);
  }
  const result = await unsubscribeByToken(c.env.DB, row.token);
  if (!result.ok) {
    return c.redirect(`/admin/newsletter?error=${encodeURIComponent(result.error)}`, 303);
  }
  await audit(c.env.DB, actorOf(guardResult.user), 'newsletter.admin_unsubscribe', 'newsletter_subscribers', id, 'operator action');
  const note = result.already ? 'That address was already unsubscribed.' : 'Address unsubscribed. The record keeps the date.';
  return c.redirect(`/admin/newsletter?notice=${encodeURIComponent(note)}`, 303);
});

routes.post('/admin/newsletter/subscribers/:id/delete', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor' });
  if (!guardResult.ok) return guardResult.response;
  const id = c.req.param('id');
  const deleted = await deleteSubscriber(c.env.DB, id);
  if (deleted) {
    await audit(c.env.DB, actorOf(guardResult.user), 'newsletter.admin_delete', 'newsletter_subscribers', id, 'record deleted');
    return c.redirect(`/admin/newsletter?notice=${encodeURIComponent('Subscriber record deleted.')}`, 303);
  }
  return c.redirect(`/admin/newsletter?error=${encodeURIComponent('No subscriber with that record.')}`, 303);
});

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

routes.get('/admin/newsletter/issues', async (c) => {
  await ensureNewsletterSchema(c.env.DB);
  const issues = await listIssues(c.env.DB);
  const week = previousCompleteWeek();
  const error = errorOf(c);
  return c.html(
    issuesPage(c, {
      issues,
      defaultWeekStart: week.weekStart,
      defaultWeekEnd: week.weekEnd,
      notice: notice(c),
      errors: error ? [error] : undefined,
    }).toString(),
  );
});

routes.post('/admin/newsletter/issues/compose', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor' });
  if (!guardResult.ok) return guardResult.response;
  const weekStart = str(guardResult.form, 'week_start').trim();
  const weekEnd = str(guardResult.form, 'week_end').trim();
  try {
    const result = await composeWeeklyIssue(c.env.DB, {
      weekStart,
      weekEnd,
      demo: c.get('demoMode'),
      preparedBy: guardResult.user.displayName,
    });
    const parts = [`${result.counts.articles} article(s)`, `${result.counts.reviews} review(s)`, `${result.counts.scores} score update(s)`];
    const note = result.skippedReason
      ? result.skippedReason
      : result.created
        ? `Draft issue created from ${parts.join(', ')}.`
        : `Existing draft updated from ${parts.join(', ')}.`;
    return c.redirect(`/admin/newsletter/issues/${result.issue.id}?notice=${encodeURIComponent(note)}`, 303);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const week = previousCompleteWeek();
    return c.html(
      issuesPage(c, {
        issues: await listIssues(c.env.DB),
        defaultWeekStart: weekStart || week.weekStart,
        defaultWeekEnd: weekEnd || week.weekEnd,
        errors: [message],
      }).toString(),
      400,
    );
  }
});

routes.get('/admin/newsletter/issues/:id', async (c) => {
  await ensureNewsletterSchema(c.env.DB);
  const issue = await getIssue(c.env.DB, c.req.param('id'));
  if (!issue) return c.notFound();
  const error = errorOf(c);
  return c.html(
    issuePage(c, { issue, notice: notice(c), errors: error ? [error] : undefined }).toString(),
  );
});

routes.post('/admin/newsletter/issues/:id', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor' });
  if (!guardResult.ok) return guardResult.response;
  const id = c.req.param('id');
  const existing = await getIssue(c.env.DB, id);
  if (!existing) return c.notFound();
  const subject = str(guardResult.form, 'subject').trim() || null;
  const preheader = str(guardResult.form, 'preheader').trim() || null;
  const bodyMd = str(guardResult.form, 'body_md');
  const note = str(guardResult.form, 'note').trim() || null;
  try {
    const updated = await updateIssue(c.env.DB, id, { subject, preheader, body_md: bodyMd, note });
    if (!updated) return c.notFound();
    await audit(c.env.DB, actorOf(guardResult.user), 'newsletter.issue.update', 'newsletter_issues', id, 'draft edited');
    return c.redirect(`/admin/newsletter/issues/${id}?notice=${encodeURIComponent('Draft saved. Nothing was sent.')}`, 303);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return c.html(issuePage(c, { issue: existing, errors: [message] }).toString(), 400);
  }
});

routes.post('/admin/newsletter/issues/:id/status', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor' });
  if (!guardResult.ok) return guardResult.response;
  const id = c.req.param('id');
  const requested = str(guardResult.form, 'status');
  if (requested !== 'draft' && requested !== 'ready') {
    return c.redirect(`/admin/newsletter/issues/${id}?error=${encodeURIComponent('Unknown issue status.')}`, 303);
  }
  const updated = await setIssueStatus(c.env.DB, id, requested);
  if (!updated) return c.notFound();
  const note = requested === 'ready' ? 'Issue marked ready for review. Nothing was sent.' : 'Issue moved back to draft.';
  return c.redirect(`/admin/newsletter/issues/${id}?notice=${encodeURIComponent(note)}`, 303);
});
