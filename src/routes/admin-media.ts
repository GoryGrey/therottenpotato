import { Hono, type Context } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import { hasRole } from '../lib/auth';
import type { D1Database } from '../lib/d1';
import { all, audit } from '../lib/db';
import { Form, checkMutation, str } from '../lib/forms';
import {
  MEDIA_KINDS,
  MediaError,
  approveMedia,
  createCandidate,
  deleteMedia,
  findDuplicates,
  getMedia,
  hashLocalAsset,
  isMediaKind,
  isMediaStatus,
  listBrokenMedia,
  listMedia,
  listProductsAwaitingMedia,
  mediaStats,
  rejectMedia,
  setPrimary,
  verifyMedia,
  type MediaFilters,
  type MediaKind,
  type MediaStatus,
} from '../lib/media';
import { mediaDetailPage, mediaLibraryPage } from '../views/media-admin';
import { ensureMediaSchema } from '../lib/schema';

/**
 * Media provenance administration.
 *
 * Access control is enforced here rather than relying on another router's
 * middleware chain, because Hono applies middleware per router. Mutations also
 * pass through checkMutation(), which re-checks the session, role, origin and
 * CSRF token.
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
      return c.text('Your account does not have permission to manage media.', 403);
    }
    if (!c.env.SESSION_SECRET && c.env.DEMO_MODE !== '1') {
      return c.text(
        'SESSION_SECRET is not set. Administrative writes fail closed until the owner configures it. See DEPLOYMENT.md.',
        503,
      );
    }
    await next();
  };
}

routes.use('/admin/media', guard('editor'));
routes.use('/admin/media/*', guard('editor'));

function actorOf(user: SessionUser) {
  return { id: user.id, label: user.displayName };
}

function queryNotice(c: Context<AppEnv>): string | undefined {
  const value = c.req.query('notice');
  return value ? value.slice(0, 300) : undefined;
}

function queryError(c: Context<AppEnv>): string | undefined {
  const value = c.req.query('error');
  return value ? value.slice(0, 400) : undefined;
}

function parseStatus(value: string | undefined): MediaStatus | 'all' {
  return value && isMediaStatus(value) ? value : 'all';
}

function parseKind(value: string | undefined): MediaKind | 'all' {
  return value && isMediaKind(value) ? value : 'all';
}

async function productOptions(db: D1Database): Promise<{ id: string; name: string }[]> {
  return all<{ id: string; name: string }>(db, 'SELECT id, name FROM products ORDER BY name LIMIT 500');
}

async function renderLibrary(c: Context<AppEnv>, filters: MediaFilters, errors?: string[]): Promise<Response> {
  await ensureMediaSchema(c.env.DB);
  const [rows, stats, products, awaiting, duplicates, broken] = await Promise.all([
    listMedia(c.env.DB, { ...filters, limit: 200 }),
    mediaStats(c.env.DB),
    productOptions(c.env.DB),
    listProductsAwaitingMedia(c.env.DB, 50),
    findDuplicates(c.env.DB),
    listBrokenMedia(c.env.DB),
  ]);
  const page = mediaLibraryPage(c, {
    rows,
    stats,
    filters,
    products,
    awaiting,
    duplicates,
    broken,
    storageReady: Boolean(c.env.FILES),
    notice: queryNotice(c),
    errors: errors ?? (queryError(c) ? [queryError(c) as string] : undefined),
  });
  return c.html(page.toString(), errors ? 400 : 200);
}

routes.get('/admin/media', async (c) => {
  const filters: MediaFilters = {
    status: parseStatus(c.req.query('status')),
    kind: parseKind(c.req.query('kind')),
    q: c.req.query('q')?.slice(0, 120),
    productId: c.req.query('product')?.slice(0, 80),
  };
  return renderLibrary(c, filters);
});

routes.get('/admin/media/:id', async (c) => {
  await ensureMediaSchema(c.env.DB);
  const row = await getMedia(c.env.DB, c.req.param('id'));
  if (!row) return c.notFound();
  const page = mediaDetailPage(c, {
    row,
    verification: verifyMedia(row),
    storageReady: Boolean(c.env.FILES),
    notice: queryNotice(c),
    errors: queryError(c) ? [queryError(c) as string] : undefined,
  });
  return c.html(page.toString());
});

routes.post('/admin/media/candidate', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/media' });
  if (!check.ok) return check.response;
  await ensureMediaSchema(c.env.DB);

  const form = new Form(check.form);
  const productId = form.value('product_id');
  if (!productId) form.fail('Choose the product this asset belongs to.');
  const kindRaw = form.pick('kind', MEDIA_KINDS, 'product_photo');
  const sourceUrl = form.url('source_url', 'The source page');
  const licenseUrl = form.url('license_url', 'The licence URL');
  const externalUrl = form.url('external_url', 'The asset URL');
  const width = form.int('width', { label: 'Width', min: 1, max: 100000 });
  const height = form.int('height', { label: 'Height', min: 1, max: 100000 });
  const bytes = form.int('bytes', { label: 'File size', min: 0, max: 500_000_000 });
  const storageKey = form.optional('storage_key', { max: 300 });
  if (!sourceUrl && !externalUrl) form.fail('Record a source page or an external asset URL.');

  if (!form.ok) {
    return renderLibrary(
      c,
      { status: 'all', kind: 'all' },
      form.errors,
    );
  }

  let createdId: string;
  try {
    const created = await createCandidate(c.env.DB, {
      productId,
      kind: kindRaw,
      sourceUrl,
      sourceOrg: form.optional('source_org', { max: 140 }),
      sourceTitle: form.optional('source_title', { max: 200 }),
      licenseName: form.optional('license_name', { max: 160 }),
      licenseUrl,
      attribution: form.optional('attribution', { max: 300 }),
      acquiredAt: form.date('acquired_at', 'Acquired date') ?? undefined,
      verificationNote: form.optional('verification_note', { max: 500 }),
      storageKey,
      externalUrl,
      width,
      height,
      format: form.optional('format', { max: 20 }),
      bytes,
      contentHash: (await hashLocalAsset(storageKey)) ?? form.optional('content_hash', { max: 64 }),
    });
    createdId = created.id;
  } catch (error) {
    if (error instanceof MediaError) {
      return renderLibrary(c, { status: 'all', kind: 'all' }, [error.message]);
    }
    throw error;
  }

  await audit(c.env.DB, actorOf(check.user), 'media.create', 'product_media', createdId, kindRaw);
  return c.redirect(
    `/admin/media/${createdId}?notice=${encodeURIComponent('Media candidate saved. It is not public until you approve it.')}`,
    303,
  );
});

routes.post('/admin/media/:id/approve', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/media' });
  if (!check.ok) return check.response;
  await ensureMediaSchema(c.env.DB);
  const id = c.req.param('id');
  const note = str(check.form, 'note').trim().slice(0, 500) || null;
  try {
    const row = await approveMedia(c.env.DB, id, actorOf(check.user), note);
    await audit(c.env.DB, actorOf(check.user), 'media.approve', 'product_media', id, `${row.product_name}: ${row.kind}`);
  } catch (error) {
    if (error instanceof MediaError) {
      return c.redirect(`/admin/media/${id}?error=${encodeURIComponent(error.message)}`, 303);
    }
    throw error;
  }
  return c.redirect(`/admin/media/${id}?notice=${encodeURIComponent('Asset approved.')}`, 303);
});

routes.post('/admin/media/:id/reject', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/media' });
  if (!check.ok) return check.response;
  await ensureMediaSchema(c.env.DB);
  const id = c.req.param('id');
  const note = str(check.form, 'note').trim().slice(0, 500) || null;
  try {
    await rejectMedia(c.env.DB, id, note);
    await audit(c.env.DB, actorOf(check.user), 'media.reject', 'product_media', id, note);
  } catch (error) {
    if (error instanceof MediaError) {
      return c.redirect(`/admin/media/${id}?error=${encodeURIComponent(error.message)}`, 303);
    }
    throw error;
  }
  return c.redirect(`/admin/media/${id}?notice=${encodeURIComponent('Asset rejected. It cannot be published.')}`, 303);
});

routes.post('/admin/media/:id/primary', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/media' });
  if (!check.ok) return check.response;
  await ensureMediaSchema(c.env.DB);
  const id = c.req.param('id');
  try {
    const row = await setPrimary(c.env.DB, id);
    await audit(c.env.DB, actorOf(check.user), 'media.primary', 'product_media', id, row.product_name);
  } catch (error) {
    if (error instanceof MediaError) {
      return c.redirect(`/admin/media/${id}?error=${encodeURIComponent(error.message)}`, 303);
    }
    throw error;
  }
  return c.redirect(`/admin/media/${id}?notice=${encodeURIComponent('This asset is now the primary image.')}`, 303);
});

routes.post('/admin/media/:id/delete', async (c) => {
  const check = await checkMutation(c, { minRole: 'owner', loginNext: '/admin/media' });
  if (!check.ok) return check.response;
  await ensureMediaSchema(c.env.DB);
  const id = c.req.param('id');
  if (str(check.form, 'confirm') !== '1') {
    return c.redirect(`/admin/media/${id}?error=${encodeURIComponent('Tick the confirmation box before deleting a record.')}`, 303);
  }
  try {
    const row = await deleteMedia(c.env.DB, id);
    await audit(
      c.env.DB,
      actorOf(check.user),
      'media.delete',
      'product_media',
      id,
      `${row.product_name}: ${row.kind} (${row.storage_key ?? row.external_url ?? 'no file'})`,
    );
  } catch (error) {
    if (error instanceof MediaError) {
      return c.redirect(`/admin/media?error=${encodeURIComponent(error.message)}`, 303);
    }
    throw error;
  }
  return c.redirect(`/admin/media?notice=${encodeURIComponent('Media record deleted.')}`, 303);
});

/**
 * Discovery is not run from a request: a sweep needs network access, a budget
 * and the CLI. This endpoint states that plainly instead of pretending to work.
 */
routes.post('/admin/media/discover', async (c) => {
  const check = await checkMutation(c, { minRole: 'editor', loginNext: '/admin/media' });
  if (!check.ok) return check.response;
  await audit(c.env.DB, actorOf(check.user), 'media.discover', 'product_media', null, 'Requested from admin; runs from CLI.');
  return c.redirect(
    `/admin/media?notice=${encodeURIComponent(
      'Discovery runs from the command line: bun run scripts/discover-media.ts --dry-run. It records candidate sources only and never publishes an image.',
    )}`,
    303,
  );
});

