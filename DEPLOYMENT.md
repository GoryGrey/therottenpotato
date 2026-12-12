# Deployment

**Status: not deployed.** No host has been configured, no domain has been bought, no production database exists. Deployment, publishing and domain purchase require the owner's explicit authorisation.

This document describes the intended path and what has actually been verified.

## 1. What the build produces

```bash
bun run build
```

Outputs:

- `dist/worker.js` — single ES-module Worker bundle (about 494 kB, unminified, no source maps, no secrets).
- `dist/manifest.json`:

```json
{
  "entrypoint": "dist/worker.js",
  "compatibilityDate": "2025-09-01",
  "modules": [{ "name": "worker.js", "type": "esm", "path": "dist/worker.js" }],
  "assetsDirectory": "public",
  "spa": false
}
```

Everything in `public/` is uploaded as static assets: CSS, client JS, SVG logo and mascot, favicon, OG cards and the web manifest. There is no server-side build step on the host and no Node server.

## 2. Prerequisites

- A Freebuff Sites project with a preview and a production environment.
- A D1 database bound as `DB` (required — the app returns 500 without it).
- `SESSION_SECRET` (required before admin use; admin writes fail closed without it).
- `SITE_ORIGIN` (recommended: canonical absolute URLs for sitemap, RSS, Open Graph, CSRF-safe redirects).
- Optional: `INGEST_TOKEN` for external research workers, `CONTACT_EMAIL` for the contact page, `FILES` (R2) if media uploads are added later.

`DEMO_MODE` must **not** be set in production. Leaving it unset hides every demonstration row.

## 3. Storage

Add D1 storage to the project with the binding name `DB`, for both preview and production. The application creates its schema on first use from `src/lib/schema.ts` (idempotent `CREATE TABLE IF NOT EXISTS` plus a schema version row). `migrations/0001_init.sql` is the reviewed mirror for tooling and code review; regenerate it with `bun run schema:export` after schema changes.

Do not populate production with the demo fixtures. Initial real data:

```bash
# against the local database (default path .data/rottenpotato.db)
bun run db:seed
```

Production data is created through the admin interface and the ingestion queue. `--demo` is refused when `NODE_ENV=production`, but that guard is defence in depth: never run it against a production database.

## 4. Secrets

Set these in Sites → Secrets (or `sites_setup` with `set_secret`), never in the repository:

| Name | Required | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | Yes, before admin use | 32+ random characters, e.g. `openssl rand -base64 48`. Signs CSRF tokens. Admin writes refuse to run without it |
| `SITE_ORIGIN` | Recommended | e.g. `https://therottenpotato.com`, no trailing slash |
| `INGEST_TOKEN` | Optional | Bearer token for `/api/ingest/*`. Generate separately from the session secret |
| `CONTACT_EMAIL` | Optional | Published contact address. No address is invented if unset |
| `DEMO_MODE` | Must stay unset | `1` exposes demonstration fixtures |

Rotate `SESSION_SECRET` by setting a new value; all sessions remain valid (sessions are not signed with it) but outstanding CSRF tokens become invalid and forms must be reloaded. Rotate `INGEST_TOKEN` by setting a new value and updating workers.

## 5. Owner account

There is no default administrator and no seeded password.

```bash
# local database
OWNER_PASSWORD='a long unique password' bun run scripts/create-owner.ts owner@example.com
```

For production, either create the owner against a copy of the production D1 database with the same script pointed at it (`DB_PATH`), or plan a one-off protected bootstrap run before opening registration. Record which method was used.

## 6. Deploy steps

1. `bun run verify` — type check and tests must pass.
2. `bun run build` — writes `dist/`.
3. Deploy the bundle to the **preview** environment with `dist/manifest.json`.
4. Open the preview and check: homepage, a product record, comparison, search, `/api/health`, `/robots.txt`, `/rss.xml`, `/sitemap.xml`, an OG card, and a signed-out `/admin` redirect.
5. Create the owner account, sign in, and confirm a write works (for example, edit a product summary) and that it appears in the audit log.
6. Confirm `DEMO_MODE` is absent and that a demo slug returns 404.
7. Only then publish to production, after explicit owner approval.

The platform has not been deployed, so steps 3–7 have not been executed.

## 7. Custom domain

1. Buy the domain (owner authorisation required; nothing has been purchased).
2. Add it to the hosting project and follow the provider's DNS instructions.
3. Set `SITE_ORIGIN` to the final `https://` origin and redeploy so canonical URLs, sitemap and feeds use it.
4. Verify HTTPS, that `http://` redirects, and that `www` and apex behave consistently.
5. Update `site.domain` in admin settings so the interface matches.
6. Keep the old origin working until search engines have recrawled the sitemap.

## 8. Post-deploy checks

```bash
curl -sI https://<origin>/ | head -20          # 200, CSP, HSTS at the edge
curl -s  https://<origin>/api/health           # {"ok":true,...}
curl -s  https://<origin>/robots.txt
curl -s  https://<origin>/sitemap.xml | head
curl -s -o /dev/null -w '%{http_code}\n' https://<origin>/admin   # 303
```

Then in a browser: keyboard navigation, focus order, the compare tray, a mobile width, and a slow connection. None of these have been performed as part of this build.

## 9. Rollback

- Redeploy the previous `dist/manifest.json` build. The Worker and assets are versioned by the host; there is no in-place migration to undo.
- Schema changes are additive by convention. Never drop columns in the same release that changes behaviour; ship a compatibility release first.
- If data is damaged, restore the last verified D1 export (see `OPERATIONS.md`) before redeploying.

## 10. Alternative path (portability)

The application is plain Hono + D1-compatible SQL and a static asset directory. It also runs on Wrangler and, in principle, any Workers-compatible host:

```bash
npm i -g wrangler
wrangler d1 create rotten-potato
wrangler d1 execute rotten-potato --file=migrations/0001_init.sql --remote
wrangler deploy --assets public --name rotten-potato
```

Add the D1 binding in `wrangler.jsonc`/`wrangler.toml` as `DB`, set secrets with `wrangler secret put`, and keep `compatibility_date` aligned with `scripts/build.ts`. Wrangler is not installed in this workspace and this path has not been executed.

Leaving Workers means replacing `src/lib/d1.ts` and the query layer's binding type; the SQL is SQLite-dialect and portable to Turso, or translatable to Postgres with a query audit.

## 11. Free-tier costs

All figures are the published free-tier shape at the time of writing and must be re-verified against the provider's current pricing before launch.

| Resource | Free-tier assumption | What happens at the limit |
| --- | --- | --- |
| Worker requests | ~100,000/day | Requests are rejected or billed |
| D1 storage | ~5 GB | Writes fail; reads continue |
| D1 row reads | ~5,000,000/day | Queries fail |
| D1 row writes | ~100,000/day | Writes fail; the app logs the error |
| R2 storage | ~10 GB (if used) | Uploads fail |

Scaling thresholds for this application: catalogue pages read dozens of rows per request, so request volume, not row count, is the first limit. Ingestion jobs read and write in small batches. The likely first paid costs are D1 reads (heavily cached pages reduce them) and Worker requests. There is no background job runner on the free tier; ingestion must be triggered by the owner.

Estimated current operating cost: **£0 / $0**, because nothing is deployed. Expected first paid tier: one Worker + D1 paid plan, order of a few dollars per month, plus the domain.
