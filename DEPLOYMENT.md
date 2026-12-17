# Deployment

**Status: preview deployed and audited; production not deployed.** A published Freebuff Sites preview runs at `https://therottenpotato-dg702w-preview.freebuff.site` with its own D1 database. Latest preview deploy: `audit-visuals-preview-20261217b` (deployment `0a95012f-c896-4aad-9dab-1094c507453a`, 17 December 2026). Production (`https://therottenpotato-dg702w.freebuff.site`) is not deployed or published, no domain has been bought and no paid service is active. Production publishing and domain purchase require the owner's explicit authorisation.

This document describes the path and what has actually been verified. Verified allowances and the current deployment IDs are in `docs/FREEBUFF_SITES.md`; content sync is in `docs/CONTENT_SYNC.md`.

## 1. What the build produces

```bash
bun run build
```

Outputs:

- `dist/worker.js` — single ES-module Worker bundle (about 2.3 MB with the bundled public seed, unminified, no source maps, no secrets).
- `site.manifest.json` (repository root):

```json
{
  "entrypoint": "worker.js",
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
- `SITE_ORIGIN` (required in preview/staging/production: canonical absolute URLs for sitemap, RSS, Open Graph, CSRF-safe redirects).
- `CONTENT_SYNC_TOKEN` (required for authenticated content sync; the endpoints fail closed without it).
- Optional: `AUTO_APPLY_PUBLIC_SEED=1` for a preview that should seed itself from the bundled snapshot; `INGEST_TOKEN` for external research workers; `CONTACT_EMAIL` for the contact page; `FILES` (R2) if media uploads are added later.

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
| `SITE_ORIGIN` | Yes in preview/staging/production | e.g. `https://therottenpotato-dg702w-preview.freebuff.site`, no trailing slash |
| `CONTENT_SYNC_TOKEN` | Yes for content sync | 16+ random characters. Bearer token for `/api/content-sync/*`; never logged |
| `AUTO_APPLY_PUBLIC_SEED` | Optional (preview only) | `1` applies the bundled public snapshot idempotently on first request |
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
2. `bun run build` — writes `dist/worker.js` and `site.manifest.json`.
3. Deploy the bundle to the **preview** environment with `site.manifest.json`.
4. Open the preview and check: homepage, a product record, comparison, search, `/api/health`, `/robots.txt`, `/rss.xml`, `/sitemap.xml`, an OG card, and a signed-out `/admin` redirect.
5. Create the owner account, sign in, and confirm a write works (for example, edit a product summary) and that it appears in the audit log.
6. Confirm `DEMO_MODE` is absent and that a demo slug returns 404.
7. Only then publish to production, after explicit owner approval.

The preview has been deployed and checked. The 17 December 2026 audit crawled 220/220 pages and 51/51 assets and rendered 44 desktop/mobile browser views with 0 broken images (`docs/CONTENT_AUTHENTICITY_AUDIT_2026-12-17.md`). Production steps have not been executed; there is no hosted admin account yet, so step 5 remains an owner action.

## 7. Custom domain

1. Buy the domain (owner authorisation required; nothing has been purchased).
2. Add it to the hosting project and follow the provider's DNS instructions.
3. Set `SITE_ORIGIN` to the final `https://` origin and redeploy so canonical URLs, sitemap and feeds use it.
4. Verify HTTPS, that `http://` redirects, and that `www` and apex behave consistently.
5. Update `site.domain` in admin settings so the interface matches.
6. Keep the old origin working until search engines have recrawled the sitemap.

## 8. Post-deploy checks

```bash
curl -sI https://therottenpotato-dg702w-preview.freebuff.site/ | head -20
curl -s  https://therottenpotato-dg702w-preview.freebuff.site/api/health   # {"ok":true,...}
curl -s  https://therottenpotato-dg702w-preview.freebuff.site/robots.txt
curl -s  https://therottenpotato-dg702w-preview.freebuff.site/sitemap.xml | head
curl -s -o /dev/null -w '%{http_code}\n' https://therottenpotato-dg702w-preview.freebuff.site/admin   # 303
```

Then in a browser: keyboard navigation, focus order, the compare tray, a mobile width, and a slow connection. Desktop and mobile rendering were checked by headless browser on 17 December 2026; keyboard order, the compare tray and throttled connections have not been checked.

## 9. Rollback

- Redeploy the previous `site.manifest.json` build. The Worker and assets are versioned by the host; there is no in-place migration to undo.
- Content rollback: `bun run sync:rollback --url <origin> --run <runId> --confirm` restores the before-images of one successful sync run. It never touches private tables.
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

Add the D1 binding in `wrangler.jsonc`/`wrangler.toml` as `DB`, set secrets with `wrangler secret put`, and keep `compatibility_date` aligned with `scripts/build.ts`. Wrangler 4.173.1 is installed locally and was used for the workerd verification; the alternative host path itself has not been executed.

Leaving Workers means replacing `src/lib/d1.ts` and the query layer's binding type; the SQL is SQLite-dialect and portable to Turso, or translatable to Postgres with a query audit.

## 11. Free-tier costs

All figures are the published free-tier shape at the time of writing and must be re-verified against the provider's current pricing before launch.

Verified Freebuff Sites preview allowances (15 December 2026; see `docs/FREEBUFF_SITES.md` for the full list):

| Resource | Allowance |
| --- | --- |
| Site requests | 200,000/month; 20,000/day |
| CPU time | 10,000,000 ms/month; 1,000,000 ms/day |
| D1 storage | 200,000,000 bytes |
| D1 reads | 100,000,000 rows/month |
| D1 writes | 200,000/month; 20,000/day |
| R2 storage | 2,000,000,000 bytes (if used) |
| Secrets | 25 across environments |
| Published sites | 20 free sites |

Scaling thresholds for this application: catalogue pages read dozens of rows per request, so request volume and D1 writes are the first limits. Ingestion jobs read and write in small batches. There is no background job runner on the free tier; ingestion must be triggered by the owner.

Current operating cost: **$0**. No paid service or domain has been purchased. Production publishing remains an owner decision.
