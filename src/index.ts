import { Hono } from 'hono';
import type { ExecutionContext } from 'hono';
import type { AppEnv, Bindings } from './lib/env';
import { ensureSchema } from './lib/db';
import { getSettings } from './lib/repo';
import { BRAND } from './lib/site';
import { csrfToken, getSessionUser, SESSION_COOKIE } from './lib/auth';
import { layout } from './views/layout';
import { html } from './lib/html';

import { routes as homeRoutes } from './routes/home';
import { routes as catalogRoutes } from './routes/catalog';
import { routes as productRoutes } from './routes/product';
import { routes as compareRoutes } from './routes/compare';
import { routes as editorialRoutes } from './routes/editorial';
import { routes as authRoutes } from './routes/auth';
import { routes as communityRoutes } from './routes/community';
import { routes as adminRoutes } from './routes/admin';
import { routes as studioRoutes } from './routes/admin-newsroom';
import { routes as adminNewsletterRoutes } from './routes/admin-newsletter';
import { routes as apiRoutes } from './routes/api';
import { routes as feedsRoutes } from './routes/feeds';
import { routes as pagesRoutes } from './routes/pages';
import { routes as queueRoutes } from './routes/queue';
import { routes as mediaRoutes } from './routes/admin-media';
import { routes as publicRoutes } from './preview/ref';
import { notFoundBody, refShell } from './preview/ref/layout';

const app = new Hono<AppEnv>();

app.use('*', async (c, next) => {
  if (!c.env.DB) {
    return c.text('Database binding DB is not configured.', 500);
  }
  await ensureSchema(c.env.DB);
  const configuredOrigin = c.env.SITE_ORIGIN?.replace(/\/$/, '');
  c.set('origin', configuredOrigin ?? new URL(c.req.url).origin);
  c.set('demoMode', c.env.DEMO_MODE === '1');
  const branding = await brandingSettings(c.env.DB);
  c.set('siteName', branding.name);
  c.set('tagline', branding.tagline);

  const token = getCookie(c.req.header('cookie'), SESSION_COOKIE);
  const user = await getSessionUser(c.env.DB, token);
  c.set('user', user);
  c.set('csrf', await csrfToken(c.env, token));

  await next();

  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  c.header(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https:",
      "connect-src 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
    ].join('; '),
  );
});

// The approved public design serves the canonical routes. It is mounted first so
// its page set (home, reviews, product, article, comparison, category, search,
// division indexes, community) wins over the earlier research-design handlers.
app.route('/', publicRoutes);

app.route('/', pagesRoutes);
app.route('/', homeRoutes);
app.route('/', catalogRoutes);
app.route('/', productRoutes);
app.route('/', compareRoutes);
app.route('/', editorialRoutes);
app.route('/', authRoutes);
app.route('/', communityRoutes);
// The studio's research, aggregation and health pages are mounted before the
// main admin router so their /admin/newsroom, /admin/health and /admin/reviews
// pages win. The existing review moderation POSTs still reach the admin router.
app.route('/', adminNewsletterRoutes);
app.route('/', studioRoutes);
app.route('/', adminRoutes);
app.route('/', mediaRoutes);
app.route('/', queueRoutes);
app.route('/', apiRoutes);
app.route('/', feedsRoutes);

app.notFound((c) =>
  c.html(refShell(c, { title: 'Page not found', noindex: true, bodyClass: 'rp-page' }, notFoundBody()).toString(), 404),
);

app.onError((err, c) => {
  console.error('Unhandled error', err);
  const demo = c.env?.DEMO_MODE === '1';
  return c.html(
    layout(
      c,
      { title: 'Something broke', path: '/error', noindex: true },
      html`<div class="container page">
        <p class="eyebrow">500</p>
        <h1 class="page__title">The server dropped its spud.</h1>
        <p class="page__lede">An unexpected error occurred. The failure was logged. Please try again.</p>
        ${demo ? html`<pre class="debug">${String(err?.stack ?? err)}</pre>` : null}
        <p class="page__actions"><a class="btn" href="/">Back to the homepage</a></p>
      </div>`,
    ).toString(),
    500,
  );
});

/**
 * Brand name and tagline are configurable from the admin settings table, with
 * a short in-isolate cache so the shell does not query on every request.
 */
let brandingCache: { at: number; name: string; tagline: string } | null = null;

async function brandingSettings(db: Bindings['DB']): Promise<{ name: string; tagline: string }> {
  if (brandingCache && Date.now() - brandingCache.at < 60_000) {
    return { name: brandingCache.name, tagline: brandingCache.tagline };
  }
  try {
    const settings = await getSettings(db);
    const name = settings['site.name']?.trim() || BRAND.name;
    const tagline = settings['site.tagline']?.trim() || BRAND.tagline;
    brandingCache = { at: Date.now(), name, tagline };
    return { name, tagline };
  } catch {
    return { name: BRAND.name, tagline: BRAND.tagline };
  }
}

function getCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

export default {
  fetch(request: Request, env: Bindings, ctx: unknown) {
    return app.fetch(request, env, ctx as ExecutionContext);
  },
};

export { app };
