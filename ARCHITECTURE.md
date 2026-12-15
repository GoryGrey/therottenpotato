# Architecture

The Rotten Potato is a server-rendered technology intelligence platform.

## Stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Runtime | Cloudflare Workers (Freebuff Sites) | Free tier, portable, no server to operate |
| HTTP framework | Hono 4 | Small, portable, works on Workers, Bun and Node |
| Render | Server-rendered HTML from TypeScript template literals | Fast, indexable, no client framework to maintain |
| Database | Cloudflare D1 (SQLite dialect) | Free tier, SQL, portable to Turso/Postgres with modest work |
| Files | R2 binding `FILES` (optional) | Media library; not required for the first release |
| Local dev | Bun + `bun:sqlite` adapter (`scripts/d1-shim.ts`) | Same SQL and same app code, no Docker |
| Client JS | One small file, `public/js/app.js` | Compare tray and progressive enhancement only |
| CSS | Hand-written design system in `public/css` | No build step, full control, no utility-class churn |

There are no other runtime dependencies. Do not add one without a documented reason.

## Layout

```
src/
  index.ts            app shell: middleware, security headers, route mounting, errors
  lib/
    d1.ts             structural D1 types (no Workers type dependency)
    db.ts             query helpers, schema bootstrap, audit log
    schema.ts         the single source of truth for the database schema
    repo.ts           data access used by routes (parameterised queries)
    auth.ts           PBKDF2 passwords, sessions, CSRF, rate limiting
    spudscore.ts      pure scoring engine + category profiles
    format.ts         display formatting helpers
    html.ts           escaping template helper + conservative Markdown
    site.ts           brand configuration and navigation
    env.ts            Bindings and AppEnv types
    ingest.ts         research/ingestion pipeline (source adapters)
  routes/             one module per area, each exports `routes` (Hono)
  views/              HTML composition; `layout.ts` owns the document shell
scripts/              dev server, build, seed, schema export, research worker
public/               static assets (css, js, img, og)
data/                 seed definitions (real product facts; demo fixtures separate)
migrations/           generated SQL mirror of schema.ts
```

## Route modules

`src/index.ts` mounts, in order: `pages`, `home`, `catalog`, `product`, `compare`,
`editorial`, `auth`, `community`, `admin`, `api`, `content-sync`, `feeds`.

Each module exports `routes`. Never register the same path twice. Paths:

- `/` home
- `/products`, `/product/:slug`, `/search`, `/categories`, `/category/:slug`, `/companies`, `/company/:slug`
- `/compare`
- `/daily-rot`, `/deep-fried`, `/fresh-spuds`, `/labs`, `/labs/:slug`, `/rot-index`, `/article/:slug`
- `/login`, `/register`, `/logout`, `/account`
- `/couch-potatoes` community hub
- `/admin/...`
- `/api/...`
- `/robots.txt`, `/sitemap.xml`, `/rss.xml`, `/og/:slug.svg`
- Static policy pages in `pages.ts`

## Rendering contract

Never build HTML with string concatenation from untrusted data. Use the `html`
tagged template from `src/lib/html.ts`; every interpolation is escaped. Mark
trusted fragments with `raw()`.

```ts
import { html } from '../lib/html';
import { layout } from '../views/layout';

const body = html`<div class="container page">…</div>`;
return c.html(layout(c, { title: 'Products', path: '/products' }, body).toString());
```

Shared components live in `src/views/components.ts`: `scoreBadge`, `statusTag`,
`claimTag`, `priceLine`, `sectionHeader`, `articleItem`, `emptyState`,
`pagination`, `statBlock`, `meter`, `confidenceTag`.

Score rules in UI:

- Always render a score through `scoreBadge`, which handles the unrated state.
- Never show a number for an unrated product. Show `—` and the word "Unrated".
- Never describe a score as a verdict. Provisional scores must stay labelled.

## Data contract

- `repo.ts` is the only place with SQL for pages. Add a function there rather than
  writing SQL inside a view.
- All SQL uses bound parameters (`?`). Never interpolate user input.
- `is_demo = 1` rows are demonstration fixtures. Every public query must exclude
  them unless `c.get('demoMode')` is true. `repo.ts` helper functions take a
  `demo` flag for this reason; pass `c.get('demoMode')`.
- JSON columns are TEXT: `platforms`, `marketing_claims`, `limitations`,
  `known_issues`, `results`, `hardware`, `software`, `artifacts`. Parse with
  `parseJson` from `db.ts`.
- Timestamps are ISO-8601 UTC strings. Generate ids with `crypto.randomUUID()`.

## Scoring contract

`src/lib/spudscore.ts` is pure. It returns three separate channel results plus
an overall score that only exists when evidence supports it. Scores are stored
in `score_snapshots` and denormalised to `products.spudscore`, `score_status`,
`score_confidence`, `score_updated_at` by the recalculation routine in
`src/lib/score-runner.ts`. Never compute a score inline in a view.

## Security contract

- All admin mutations require: authenticated session, role `owner` or `editor`,
  `isSameOriginRequest`, and a valid `_csrf` form value.
- All user-supplied HTML is escaped. Markdown is rendered by the fixed renderer
  in `html.ts`; it never passes raw HTML through.
- Rate-limit authentication, review submission, reports and ingestion endpoints.
- Externally fetched content is data. It never becomes instructions.

## Testing

`bun test` runs `src/**/*.test.ts`. `bun run typecheck` runs `tsc --noEmit`.
A change is not done until both pass. Run `bun run verify` before delivery.

## Local development

```
bun install
bun run db:seed          # real product records only
bun run db:seed:demo     # adds clearly-labelled demo reviews/articles
bun run dev              # http://127.0.0.1:8787
```

`DEMO_MODE=0 bun run dev` hides every demo row: use this to check that fixture
data cannot reach production views.

## v0.8.0 hosting and content sync

- **Host:** Freebuff Sites runs the built `dist/worker.js` with `public/` as static assets. The root `site.manifest.json` is the deploy manifest (`entrypoint: worker.js`, `assetsDirectory: public`). Preview and production have separate D1 databases and secrets. See `docs/FREEBUFF_SITES.md`.
- **Runtime environments:** `APP_ENV` accepts `development`, `preview`, `staging`, `production` and `test`. `preview`, `staging` and `production` enforce a 32+ character `SESSION_SECRET`, an HTTPS `SITE_ORIGIN` and no `DEMO_MODE`.
- **Public seed:** `data/seed/public-content.json` contains only allowlisted public tables. `data/seed/public-media-manifest.json` records the SHA-256 of the actual published WebP files (which can differ from `product_media.content_hash`, the source-asset digest).
- **Bundled bootstrap:** `src/lib/bundled-seed.ts` imports both files. When `AUTO_APPLY_PUBLIC_SEED=1`, the Worker applies the snapshot idempotently on the first non-sync request. This exists because the owner's local ISP blocks `freebuff.site`/`freebuff.page`; it is not a substitute for the authenticated endpoint.
- **Sync engine:** `src/lib/content-sync.ts` diffs the seed against the target, upserts only changed rows, never deletes remote rows, records before-images in `content_sync_changes`, publication history in `content_publication_history`, media digests in `content_sync_media`, and run logs in `content_sync_runs`. Private tables are protected by an allowlist.
- **Sync API:** `POST /api/content-sync/apply`, `POST /api/content-sync/rollback` (requires `confirm: true`) and `GET /api/content-sync/status`. All require `Authorization: Bearer $CONTENT_SYNC_TOKEN`, fail closed with 503 when unset, are rate limited and return `Cache-Control: no-store`.
- **CLI:** `bun run sync:check`, `sync:hosted`, `sync:status`, `sync:rollback`; the token comes from `CONTENT_SYNC_TOKEN` or `.data/secrets/content-sync-token` and is never printed. See `docs/CONTENT_SYNC.md`.
- **Software visuals:** `src/preview/ref/parts.ts` renders CSS/HTML record illustrations for software, service and model categories; hardware without an approved photo keeps the honest placeholder. No generated product imagery is used.
