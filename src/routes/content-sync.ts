import { Hono, type Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { rateLimit } from '../lib/auth';
import {
  ContentSyncError,
  applyPublicSeed,
  rollbackContentSync,
  getContentSyncStatus,
  type MediaManifestEntry,
} from '../lib/content-sync';

/**
 * Authenticated content synchronisation endpoints.
 *
 *   POST /api/content-sync/apply     apply a public seed (incremental, no deletes)
 *   POST /api/content-sync/rollback  revert one successful run (confirm: true)
 *   GET  /api/content-sync/status    recent runs, counts, publication history
 *
 * Every route requires `Authorization: Bearer $CONTENT_SYNC_TOKEN`. The token
 * is never logged or returned. With no token configured the endpoints fail
 * closed with 503. Responses are never cached.
 */

export const routes = new Hono<AppEnv>();

function jsonError(c: Context<AppEnv>, status: number, code: string, message: string, details: unknown = null) {
  c.header('Cache-Control', 'no-store');
  return c.json({ error: { code, message, ...(details ? { details } : {}) } }, status as 400);
}

type AuthState = 'ok' | 'unconfigured' | 'unauthorized';

function authState(c: Context<AppEnv>): AuthState {
  const token = (c.env.CONTENT_SYNC_TOKEN ?? '').trim();
  if (token.length < 16) return 'unconfigured';
  const header = c.req.header('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return 'unauthorized';
  const provided = header.slice(7);
  if (provided.length !== token.length) return 'unauthorized';
  let diff = 0;
  for (let i = 0; i < token.length; i += 1) diff |= provided.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0 ? 'ok' : 'unauthorized';
}

function requireAuth(c: Context<AppEnv>): Response | null {
  const state = authState(c);
  if (state === 'unconfigured') {
    return jsonError(c, 503, 'sync_not_configured', 'CONTENT_SYNC_TOKEN is not set on this deployment. Content sync is disabled.');
  }
  if (state === 'unauthorized') {
    return jsonError(c, 401, 'unauthorized', 'A valid content sync bearer token is required.');
  }
  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'unknown';
  if (!rateLimit(`content-sync:${ip}`, 40, 3_600_000)) {
    return jsonError(c, 429, 'rate_limited', 'Too many content sync requests. Limit is 40 per hour.');
  }
  return null;
}

function errorStatus(code: string): number {
  if (code === 'no_rollback_target') return 404;
  if (code === 'internal_error') return 500;
  if (code === 'identifier_conflict') return 409;
  return 422;
}

function parseMediaManifest(value: unknown): MediaManifestEntry[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new ContentSyncError('invalid_manifest', 'mediaManifest must be an array.');
  if (value.length > 1000) throw new ContentSyncError('invalid_manifest', 'mediaManifest is too large.');
  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ContentSyncError('invalid_manifest', `mediaManifest[${index}] is not an object.`);
    }
    const record = entry as Record<string, unknown>;
    const storageKey = typeof record.storageKey === 'string' ? record.storageKey.trim() : '';
    const sha256 = typeof record.sha256 === 'string' ? record.sha256.trim().toLowerCase() : '';
    if (!storageKey || !/^[a-f0-9]{64}$/.test(sha256)) {
      throw new ContentSyncError('invalid_manifest', `mediaManifest[${index}] needs storageKey and a 64-char sha256.`);
    }
    const bytes = record.bytes === undefined || record.bytes === null ? null : Number(record.bytes);
    if (bytes !== null && (!Number.isInteger(bytes) || bytes < 0)) {
      throw new ContentSyncError('invalid_manifest', `mediaManifest[${index}].bytes is invalid.`);
    }
    return { storageKey, sha256, bytes };
  });
}

routes.post('/api/content-sync/apply', async (c) => {
  const denied = requireAuth(c);
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    const raw = (await c.req.json()) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return jsonError(c, 400, 'bad_request', 'Expected a JSON object.');
    }
    body = raw as Record<string, unknown>;
  } catch {
    return jsonError(c, 400, 'bad_request', 'Expected a JSON body: {"seed": {...}, "mediaManifest": [...]}');
  }
  const seed = body.seed && typeof body.seed === 'object' ? body.seed : body;
  try {
    const mediaManifest = parseMediaManifest(body.mediaManifest);
    const actor = typeof body.actor === 'string' ? body.actor : 'hosted-sync';
    const result = await applyPublicSeed(c.env.DB, seed as never, {
      mode: 'apply',
      actor,
      mediaManifest,
      env: { ASSETS: c.env.ASSETS, origin: c.get('origin') ?? new URL(c.req.url).origin, SITE_ORIGIN: c.env.SITE_ORIGIN },
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true, data: result });
  } catch (error) {
    if (error instanceof ContentSyncError) {
      return jsonError(c, errorStatus(error.code), error.code, error.message, error.details);
    }
    console.error('Content sync apply failed', error);
    return jsonError(c, 500, 'internal_error', 'Content sync failed. Nothing further was written; retry after checking the server log.');
  }
});

routes.post('/api/content-sync/rollback', async (c) => {
  const denied = requireAuth(c);
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    const raw = (await c.req.json()) as unknown;
    body = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  } catch {
    return jsonError(c, 400, 'bad_request', 'Expected a JSON body: {"runId": "...", "confirm": true}');
  }
  if (body.confirm !== true) {
    return jsonError(c, 400, 'confirmation_required', 'Set "confirm": true to roll back a content sync run.');
  }
  const runId = typeof body.runId === 'string' && body.runId.trim() ? body.runId.trim() : undefined;
  try {
    const result = await rollbackContentSync(c.env.DB, {
      runId,
      actor: typeof body.actor === 'string' ? body.actor : 'hosted-rollback',
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true, data: result });
  } catch (error) {
    if (error instanceof ContentSyncError) {
      return jsonError(c, errorStatus(error.code), error.code, error.message, error.details);
    }
    console.error('Content sync rollback failed', error);
    return jsonError(c, 500, 'internal_error', 'Rollback failed; inspect the sync log before retrying.');
  }
});

routes.get('/api/content-sync/status', async (c) => {
  const denied = requireAuth(c);
  if (denied) return denied;
  try {
    const status = await getContentSyncStatus(c.env.DB);
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true, data: status });
  } catch (error) {
    console.error('Content sync status failed', error);
    return jsonError(c, 500, 'internal_error', 'Could not read the content sync status.');
  }
});
