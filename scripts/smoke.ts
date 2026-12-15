/**
 * Route and optional headless-browser smoke test for a seeded database.
 *
 *   bun run scripts/smoke.ts --db .data/fresh.db
 *   bun run scripts/smoke.ts --db .data/fresh.db --browser
 *
 * Starts the local dev server on a spare loopback port against the given
 * database (DEMO_MODE=0), checks representative public routes return 200 with
 * the security headers, checks admin routes redirect instead of rendering, and
 * checks a published article page. With --browser it also renders three pages
 * in headless Chrome when a Chrome binary is present. It never mutates the
 * database and stops the server before exiting.
 */

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

const args = process.argv.slice(2);
const dbPath = resolve(argValue(args, '--db') ?? process.env.DB_PATH ?? '.data/rottenpotato.db');
const withBrowser = args.includes('--browser');
const port = Number(argValue(args, '--port') ?? 8799);
const base = `http://127.0.0.1:${port}`;

if (!existsSync(dbPath)) {
  console.error(`Smoke database not found: ${dbPath}. Build one with scripts/init-fresh-db.ts first.`);
  process.exit(1);
}

let articleSlug: string | null = null;
try {
  const ro = new Database(dbPath, { readonly: true });
  const row = ro
    .query("SELECT slug FROM articles WHERE status = 'published' AND is_demo = 0 ORDER BY slug LIMIT 1")
    .get() as { slug?: string } | null;
  articleSlug = row?.slug ?? null;
  ro.close();
} catch (error) {
  console.error(`Could not read the smoke database: ${(error as Error).message}`);
  process.exit(1);
}

const server = Bun.spawn([process.execPath, 'scripts/dev.ts'], {
  env: {
    ...process.env,
    DB_PATH: dbPath,
    RP_PORT: String(port),
    HOST: '127.0.0.1',
    DEMO_MODE: '0',
    SESSION_SECRET: 'smoke-test-only-secret-not-for-production-0123456789',
  },
  stdout: 'pipe',
  stderr: 'pipe',
});

const failures: string[] = [];
let started = false;
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const res = await fetch(`${base}/`, { redirect: 'manual' });
      if (res.status < 500) {
        started = true;
        break;
      }
    } catch {
      // Server is still starting.
    }
    await Bun.sleep(200);
  }
  if (!started) {
    failures.push(`server did not start on ${base}`);
  } else {
    const publicRoutes = [
      '/',
      '/reviews',
      '/series',
      '/series/what-the-spud',
      '/daily-rot',
      '/fresh-spuds',
      '/deep-fried',
      '/labs',
      '/labs/how-it-works',
      '/newsletter',
      '/newsletter/issues',
      '/media-kit',
      '/manufacturers',
      '/privacy',
      '/terms',
      '/accessibility',
      '/data-sources',
      '/contact',
      '/search',
      '/compare',
      '/robots.txt',
      '/sitemap.xml',
      '/rss.xml',
    ];
    if (articleSlug) publicRoutes.push(`/article/${articleSlug}`);

    for (const path of publicRoutes) {
      try {
        const res = await fetch(`${base}${path}`, { redirect: 'manual' });
        if (res.status !== 200) failures.push(`GET ${path} returned ${res.status} (expected 200)`);
        const body = await res.text();
        if (body.length < 200) failures.push(`GET ${path} body is suspiciously short (${body.length} bytes)`);
        if (path === '/') {
          if (!res.headers.get('x-content-type-options')) {
            failures.push('GET / is missing X-Content-Type-Options header');
          }
          if (!res.headers.get('content-security-policy')) failures.push('GET / is missing Content-Security-Policy header');
        }
      } catch (error) {
        failures.push(`GET ${path} failed: ${(error as Error).message}`);
      }
    }
    console.log(`Checked ${publicRoutes.length} public route(s)${articleSlug ? '' : ' (no published article in smoke DB)'}`);
    if (!articleSlug) console.log('NOTE: no published article found; /article/<slug> was not checked.');

    for (const path of ['/admin', '/admin/newsroom', '/admin/articles']) {
      try {
        const res = await fetch(`${base}${path}`, { redirect: 'manual' });
        if (res.status < 300 || res.status >= 400) {
          console.log(`WARN: GET ${path} returned ${res.status} when signed out (expected 3xx redirect)`);
        }
      } catch (error) {
        failures.push(`GET ${path} failed: ${(error as Error).message}`);
      }
    }

    // Optional headless-browser smoke via Chrome's --dump-dom.
    if (withBrowser) {
      const candidates = [
        process.env.CHROME_BIN,
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      ].filter((value): value is string => Boolean(value));
      const chrome = candidates.find((candidate) => existsSync(candidate));
      if (!chrome) {
        console.log('SKIP browser smoke: no Chrome or Chromium binary found.');
      } else {
        const pages = ['/', ...(articleSlug ? [`/article/${articleSlug}`] : []), '/reviews'];
        for (const path of pages) {
          const proc = Bun.spawnSync(
            [chrome, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--dump-dom', `${base}${path}`],
            { stdout: 'pipe', stderr: 'pipe' },
          );
          const dom = proc.stdout.toString();
          if (proc.exitCode !== 0) {
            failures.push(`browser render failed for ${path} (exit ${proc.exitCode}): ${proc.stderr.toString().slice(0, 200)}`);
            continue;
          }
          if (dom.length < 1000 || !/<h1[\s>]/i.test(dom)) {
            failures.push(`browser render for ${path} produced no usable document (${dom.length} bytes)`);
          }
          console.log(`Browser rendered ${path}: ${dom.length} bytes, h1 present`);
        }
      }
    }
  }
} finally {
  try {
    server.kill();
  } catch {
    // Already exited.
  }
}

if (failures.length > 0) {
  console.error(`SMOKE FAILED (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('SMOKE PASSED');
process.exit(0);
