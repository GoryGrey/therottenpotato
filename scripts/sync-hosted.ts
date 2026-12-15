/**
 * Content sync client for a hosted Worker/D1 environment.
 *
 *   bun run scripts/sync-hosted.ts --check
 *   bun run scripts/sync-hosted.ts --url http://127.0.0.1:8789
 *   bun run scripts/sync-hosted.ts --status
 *   bun run scripts/sync-hosted.ts --rollback --confirm [--run <runId>]
 *
 * The token is read from CONTENT_SYNC_TOKEN or --token-file (default
 * .data/secrets/content-sync-token) and is never printed. The seed is validated
 * locally first: table allowlist, no private tables, public-only rows, score
 * evidence and media file hashes. With no --url and no RP_SYNC_URL, it uses the
 * preview address saved in .freebuff/sites.json.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import {
  validatePublicSeed,
  verifyScoreEvidence,
  type MediaManifestEntry,
} from '../src/lib/content-sync';
import type { PublicSeed } from '../src/lib/public-seed';

const args = process.argv.slice(2);
const hasFlag = (flag: string) => args.includes(flag);
const valueOf = (flag: string, fallback?: string): string | undefined => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const seedPath = resolve(valueOf('--seed') ?? 'data/seed/public-content.json');
const publicDir = resolve('public');

function readToken(): string {
  const fromEnv = (process.env.CONTENT_SYNC_TOKEN ?? '').trim();
  if (fromEnv) return fromEnv;
  const tokenFile = resolve(valueOf('--token-file') ?? '.data/secrets/content-sync-token');
  if (!existsSync(tokenFile)) {
    throw new Error(`No CONTENT_SYNC_TOKEN and no token file at ${tokenFile}.`);
  }
  const token = readFileSync(tokenFile, 'utf8').trim();
  if (token.length < 16) throw new Error('The content sync token is missing or too short (needs at least 16 characters).');
  return token;
}

function baseUrl(): string {
  if (valueOf('--url')) return (valueOf('--url') as string).replace(/\/+$/, '');
  if (process.env.RP_SYNC_URL) return process.env.RP_SYNC_URL.replace(/\/+$/, '');
  const sitesFile = resolve('.freebuff/sites.json');
  if (existsSync(sitesFile)) {
    try {
      const sites = JSON.parse(readFileSync(sitesFile, 'utf8')) as { preview?: { url?: string } };
      if (sites.preview?.url) return sites.preview.url.replace(/\/+$/, '');
    } catch {
      /* fall through */
    }
  }
  throw new Error('No target URL. Pass --url or set RP_SYNC_URL.');
}

function readSeed(): { seed: PublicSeed; sha256: string; bytes: number } {
  if (!existsSync(seedPath)) throw new Error(`Seed file not found: ${seedPath}`);
  const raw = readFileSync(seedPath);
  const seed = JSON.parse(raw.toString('utf8')) as PublicSeed;
  validatePublicSeed(seed);
  return {
    seed,
    sha256: createHash('sha256').update(raw).digest('hex'),
    bytes: raw.byteLength,
  };
}

function checkBundledMediaManifest(computed: MediaManifestEntry[]): void {
  const manifestPath = resolve(dirname(seedPath), 'public-media-manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing ${manifestPath}. Run bun run scripts/export-public-seed.ts to regenerate the seed and media manifest.`);
  }
  const stored = JSON.parse(readFileSync(manifestPath, 'utf8')) as MediaManifestEntry[];
  const canonical = (entries: MediaManifestEntry[]) =>
    JSON.stringify(
      [...entries]
        .map((entry) => ({ storageKey: entry.storageKey.startsWith('/') ? entry.storageKey : `/${entry.storageKey}`, sha256: entry.sha256.toLowerCase(), bytes: entry.bytes ?? null }))
        .sort((a, b) => a.storageKey.localeCompare(b.storageKey)),
    );
  if (canonical(stored) !== canonical(computed)) {
    throw new Error('public-media-manifest.json does not match the files under public/. Run bun run scripts/export-public-seed.ts.');
  }
}

function buildMediaManifest(seed: PublicSeed): MediaManifestEntry[] {
  const rows = seed.tables.product_media?.rows ?? [];
  const manifest: MediaManifestEntry[] = [];
  for (const row of rows) {
    const rawKey = typeof row.storage_key === 'string' ? row.storage_key.trim() : '';
    if (!rawKey) throw new Error(`product_media ${String(row.id)} has no storage_key.`);
    const key = rawKey.startsWith('/') ? rawKey : `/${rawKey}`;
    if (key.includes('..') || key.includes('\\') || key.includes('%')) {
      throw new Error(`product_media ${String(row.id)} has an unsafe storage_key: ${key}`);
    }
    const file = resolve(publicDir, key.replace(/^\/+/, ''));
    if (!file.startsWith(publicDir + sep) && file !== publicDir) {
      throw new Error(`Media path escapes public/: ${key}`);
    }
    if (!existsSync(file)) throw new Error(`Media file is missing under public/: ${key}`);
    const bytes = readFileSync(file);
    manifest.push({
      storageKey: key,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: statSync(file).size,
    });
  }
  return manifest;
}

async function request<T>(method: 'GET' | 'POST', path: string, token: string, body?: unknown): Promise<T> {
  const url = `${baseUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    throw new Error(
      `Could not reach ${url}${cause ? ` (${cause})` : ''}. Some networks block freebuff.site/freebuff.page; try a custom domain or a network that can reach the preview.`,
    );
  }
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const message =
      parsed && typeof parsed === 'object' && (parsed as { error?: { message?: string } }).error?.message
        ? (parsed as { error: { message: string } }).error.message
        : text.slice(0, 300);
    throw new Error(`HTTP ${response.status} from ${path}: ${message}`);
  }
  if (parsed === null) throw new Error(`Expected JSON from ${path}; got ${response.headers.get('content-type') ?? 'unknown content type'}.`);
  return parsed as T;
}

async function main(): Promise<void> {
  if (hasFlag('--status')) {
    const token = readToken();
    const result = await request<{ ok: boolean; data: unknown }>('GET', '/api/content-sync/status', token);
    console.log(JSON.stringify(result.data, null, 2));
    return;
  }

  if (hasFlag('--rollback')) {
    if (!hasFlag('--confirm')) {
      throw new Error('Rollback needs --confirm. It reverts one successful sync run and records a new rollback run.');
    }
    const token = readToken();
    const runId = valueOf('--run');
    const result = await request<{ ok: boolean; data: unknown }>('POST', '/api/content-sync/rollback', token, {
      ...(runId ? { runId } : {}),
      confirm: true,
      actor: valueOf('--actor') ?? 'local-freebuff-session',
    });
    console.log(JSON.stringify(result.data, null, 2));
    return;
  }

  const { seed, sha256 } = readSeed();
  const scores = verifyScoreEvidence(seed);
  if (scores.issues.length > 0) {
    throw new Error(`Score verification failed:\n  - ${scores.issues.join('\n  - ')}`);
  }
  const manifest = buildMediaManifest(seed);
  checkBundledMediaManifest(manifest);
  if (hasFlag('--check')) {
    console.log(`Public seed is valid: ${seedPath}`);
    console.log(`Seed sha256: ${sha256.slice(0, 16)}…`);
    console.log(`Score checks: ${scores.checkedProducts} products, ${scores.checkedReviews} reviews, ${scores.checkedSnapshots} snapshots, 0 issues`);
    console.log(`Media manifest: ${manifest.length} file(s), all present, hashed and equal to public-media-manifest.json`);
    for (const [name, table] of Object.entries(seed.tables)) {
      console.log(`  ${name.padEnd(20)} ${String(table.rows.length).padStart(5)}`);
    }
    return;
  }

  const token = readToken();
  const result = await request<{ ok: boolean; data: Record<string, unknown> }>('POST', '/api/content-sync/apply', token, {
    seed,
    mediaManifest: manifest,
    actor: valueOf('--actor') ?? 'local-freebuff-session',
  });
  const data = result.data;
  console.log(`Content sync succeeded: run ${String(data.runId)}`);
  console.log(`Seed sha256: ${String(data.seedSha256).slice(0, 16)}… · ${String(data.payloadBytes)} bytes`);
  console.log(`Totals: ${JSON.stringify(data.totals)}`);
  console.log(`Publications: ${JSON.stringify(data.publications)}`);
  console.log(`Media: ${JSON.stringify(data.media)}`);
  console.log(`Scores: ${scores.checkedProducts} products / ${scores.checkedReviews} reviews / ${scores.checkedSnapshots} snapshots, 0 issues`);
  const tables = data.tables as Record<string, { inserted: number; updated: number; unchanged: number; remoteExtra: number }>;
  for (const [name, counts] of Object.entries(tables)) {
    if (counts.inserted || counts.updated || counts.remoteExtra) {
      console.log(`  ${name.padEnd(20)} +${counts.inserted} ~${counts.updated} =${counts.unchanged} extra=${counts.remoteExtra}`);
    }
  }
  console.log(`Protection: ${JSON.stringify(data.protection)}`);
}

main().catch((error) => {
  console.error(`Content sync failed: ${(error as Error).message}`);
  process.exit(1);
});
