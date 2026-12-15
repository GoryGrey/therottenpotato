import { Hono, type Context } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import { hasRole } from '../lib/auth';
import { checkMutation, str } from '../lib/forms';
import { audit } from '../lib/db';
import {
  OUTREACH_SEGMENTS,
  OUTREACH_STATUSES,
  STATUS_LABELS,
  createProspect,
  deleteProspect,
  getProspect,
  listProspects,
  nextStatusOptions,
  outreachCounts,
  renderOutreachTemplate,
  setProspectStatus,
  updateProspect,
  type OutreachProspect,
  type OutreachSegment,
  type OutreachStatus,
} from '../lib/outreach';
import { OUTREACH_TEMPLATES, templatesForSegment } from '../../data/outreach-templates';
import { outreachDetailPage, outreachPage, type OutreachTemplatePreview } from '../views/admin-outreach';

/**
 * Private outreach studio routes (v0.7.0).
 *
 * Same guard pattern as the newsletter studio: every path under
 * /admin/outreach requires an editor or the owner, every mutation runs through
 * checkMutation() (role, same origin, CSRF) and every mutation writes an audit
 * row. No route sends email or contacts a company. Deleting a record is
 * owner-only.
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

routes.use('/admin/outreach', guard('editor'));
routes.use('/admin/outreach/*', guard('editor'));

function noticeOf(c: Context<AppEnv>): string | undefined {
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

function formStrings(form: Record<string, string | string[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(form)) {
    if (key === '_csrf') continue;
    out[key] = Array.isArray(value) ? value[0] ?? '' : value;
  }
  return out;
}

function orderedTemplates(segment: OutreachSegment) {
  const matching = templatesForSegment(segment);
  const rest = OUTREACH_TEMPLATES.filter((template) => !matching.some((entry) => entry.id === template.id));
  return [...matching, ...rest];
}

function detailHtml(
  c: Context<AppEnv>,
  prospect: OutreachProspect,
  extra: {
    notice?: string;
    errors?: string[];
    form?: Record<string, string>;
    templateId?: string;
  } = {},
): string {
  const user = c.get('user');
  const templates = orderedTemplates(prospect.segment);
  let preview: OutreachTemplatePreview | null = null;
  if (extra.templateId) {
    const selected = OUTREACH_TEMPLATES.find((template) => template.id === extra.templateId);
    if (selected) {
      const rendered = renderOutreachTemplate(selected, {
        company: prospect.company_name,
        contact_name: prospect.contact_name || 'there',
        sender_name: user?.displayName ?? '',
        product_interest: (c.req.query('product') ?? '').trim().slice(0, 200),
      });
      preview = {
        templateId: selected.id,
        name: selected.name,
        subject: rendered.subject,
        body: rendered.body,
        missing: rendered.missing,
        unknown: rendered.unknown,
      };
    }
  }
  return outreachDetailPage(c, {
    prospect,
    statusOptions: nextStatusOptions(prospect.status),
    templates: templates.map((template) => ({ id: template.id, name: template.name, segment: template.segment })),
    preview,
    notice: extra.notice,
    errors: extra.errors,
    canDelete: hasRole(user, 'owner'),
    form: extra.form,
  }).toString();
}

// ---------------------------------------------------------------------------
// List and create
// ---------------------------------------------------------------------------

routes.get('/admin/outreach', async (c) => {
  const statusRaw = c.req.query('status');
  const status: OutreachStatus | 'all' = OUTREACH_STATUSES.includes(statusRaw as OutreachStatus)
    ? (statusRaw as OutreachStatus)
    : 'all';
  const segmentRaw = c.req.query('segment');
  const segment: OutreachSegment | 'all' = OUTREACH_SEGMENTS.includes(segmentRaw as OutreachSegment)
    ? (segmentRaw as OutreachSegment)
    : 'all';
  const query = (c.req.query('q') ?? '').trim().slice(0, 100);
  const [counts, prospects] = await Promise.all([
    outreachCounts(c.env.DB),
    listProspects(c.env.DB, { status, segment, query, limit: 200 }),
  ]);
  const error = errorOf(c);
  return c.html(
    outreachPage(c, {
      prospects,
      counts,
      filter: { status, segment, query },
      notice: noticeOf(c),
      errors: error ? [error] : undefined,
    }).toString(),
  );
});

routes.post('/admin/outreach', async (c) => {
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/outreach' });
  if (!guardResult.ok) return guardResult.response;
  const result = await createProspect(c.env.DB, guardResult.form);
  if (!result.ok || !result.prospect) {
    const [counts, prospects] = await Promise.all([
      outreachCounts(c.env.DB),
      listProspects(c.env.DB, { limit: 200 }),
    ]);
    return c.html(
      outreachPage(c, {
        prospects,
        counts,
        filter: { status: 'all', segment: 'all', query: '' },
        errors: result.errors,
        form: formStrings(guardResult.form),
      }).toString(),
      400,
    );
  }
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    'outreach.create',
    'outreach_prospects',
    result.prospect.id,
    `${result.prospect.company_name} · ${result.prospect.segment} · ${result.prospect.status}`,
  );
  return c.redirect(`/admin/outreach/${result.prospect.id}?notice=${encodeURIComponent('Prospect saved. Nothing was sent.')}`, 303);
});

// ---------------------------------------------------------------------------
// Detail, edit, status, delete
// ---------------------------------------------------------------------------

routes.get('/admin/outreach/:id', async (c) => {
  const prospect = await getProspect(c.env.DB, c.req.param('id'));
  if (!prospect) return c.notFound();
  const error = errorOf(c);
  return c.html(
    detailHtml(c, prospect, {
      notice: noticeOf(c),
      errors: error ? [error] : undefined,
      templateId: c.req.query('template'),
    }),
  );
});

routes.post('/admin/outreach/:id', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/outreach/${id}` });
  if (!guardResult.ok) return guardResult.response;
  const result = await updateProspect(c.env.DB, id, guardResult.form);
  if (!result.ok || !result.prospect) {
    const existing = await getProspect(c.env.DB, id);
    if (!existing) return c.notFound();
    return c.html(
      detailHtml(c, existing, {
        errors: result.errors.length > 0 ? result.errors : ['No prospect with that record.'],
        form: formStrings(guardResult.form),
      }),
      400,
    );
  }
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    'outreach.update',
    'outreach_prospects',
    id,
    `${result.prospect.company_name} · ${result.prospect.status}`,
  );
  return c.redirect(`/admin/outreach/${id}?notice=${encodeURIComponent('Record saved. Nothing was sent.')}`, 303);
});

routes.post('/admin/outreach/:id/status', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'editor', loginNext: `/admin/outreach/${id}` });
  if (!guardResult.ok) return guardResult.response;
  const existing = await getProspect(c.env.DB, id);
  if (!existing) return c.notFound();
  const requested = str(guardResult.form, 'status');
  const result = await setProspectStatus(c.env.DB, id, requested);
  if (!result.ok || !result.prospect) {
    return c.redirect(
      `/admin/outreach/${id}?error=${encodeURIComponent(result.errors[0] ?? 'Could not change status.')}`,
      303,
    );
  }
  await audit(
    c.env.DB,
    actorOf(guardResult.user),
    'outreach.status',
    'outreach_prospects',
    id,
    `${result.prospect.company_name} · ${existing.status} → ${result.prospect.status}`,
  );
  return c.redirect(
    `/admin/outreach/${id}?notice=${encodeURIComponent(`Status recorded as ${STATUS_LABELS[result.prospect.status]}. Nothing was sent.`)}`,
    303,
  );
});

routes.post('/admin/outreach/:id/delete', async (c) => {
  const id = c.req.param('id');
  const guardResult = await checkMutation(c, { minRole: 'owner', loginNext: `/admin/outreach/${id}` });
  if (!guardResult.ok) return guardResult.response;
  const existing = await getProspect(c.env.DB, id);
  if (!existing) return c.notFound();
  const deleted = await deleteProspect(c.env.DB, id);
  if (deleted) {
    await audit(c.env.DB, actorOf(guardResult.user), 'outreach.delete', 'outreach_prospects', id, existing.company_name);
  }
  return c.redirect(`/admin/outreach?notice=${encodeURIComponent('Prospect record deleted.')}`, 303);
});
