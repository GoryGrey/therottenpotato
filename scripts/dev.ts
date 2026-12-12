import { mkdir } from 'node:fs/promises';
import { app } from '../src/index';
import { ensureSchema } from '../src/lib/db';
import type { ExecutionContext } from 'hono';
import type { Bindings } from '../src/lib/env';
import { createLocalD1 } from './d1-shim';

/** Local development server. Not used in production: Sites runs the Worker build. */

// Use RP_PORT rather than PORT: a shell-exported PORT (some IDEs set one) would
// silently collide with another process.
const port = Number(process.env.RP_PORT ?? 8787);
const hostname = process.env.HOST ?? '127.0.0.1';
const demo = process.env.DEMO_MODE ?? '1';
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);

const env: Bindings = {
  DB: db,
  DEMO_MODE: demo,
  SITE_ORIGIN: process.env.SITE_ORIGIN,
  SESSION_SECRET: process.env.SESSION_SECRET ?? (demo === '1' ? 'dev-local-only-secret-change-me' : undefined),
  INGEST_TOKEN: process.env.INGEST_TOKEN,
  CONTACT_EMAIL: process.env.CONTACT_EMAIL,
};

const MIME: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon',
};

const server = Bun.serve({
  port,
  hostname,
  async fetch(request) {
    const url = new URL(request.url);
    if (/[.](css|js|svg|png|webp|woff2|json|webmanifest|txt|xml|ico)$/.test(url.pathname)) {
      const safe = url.pathname.replace(/[.][.]/g, '');
      const file = Bun.file(`public${safe}`);
      if (await file.exists()) {
        const ext = safe.slice(safe.lastIndexOf('.'));
        return new Response(file, {
          headers: {
            'content-type': MIME[ext] ?? 'application/octet-stream',
            // Never cache in local development: stale CSS wastes debugging time.
            'cache-control': 'no-store',
          },
        });
      }
    }
    return app.fetch(request, env, {
      waitUntil() {},
      passThroughOnException() {},
    } as unknown as ExecutionContext);
  },
  error(error) {
    console.error('dev server error', error);
    return new Response('Server error', { status: 500 });
  },
});

console.log(`The Rotten Potato dev server: http://${server.hostname}:${server.port}`);
console.log(`Demo dataset: ${demo === '1' ? 'ON (fixture reviews and articles are visible)' : 'off'}`);
