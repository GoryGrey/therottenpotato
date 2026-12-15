# Production deployment guide — Cloudflare Workers + D1

**Status:** preview deployed; production not deployed. A published Freebuff Sites preview runs at `https://therottenpotato-dg702w-preview.freebuff.site` with its own D1 database and secrets. Production (`https://therottenpotato-dg702w.freebuff.site`) is not deployed or published; no domain has been bought and no paid service is active. Every production command below requires explicit owner approval first. Verified allowances are in `docs/FREEBUFF_SITES.md`; content sync is in `docs/CONTENT_SYNC.md`.

**Last checked:** 15 December 2026 (Wrangler 4.173.1 is the installed devDependency; Cloudflare documentation links are listed in `docs/OPERATING_COSTS.md`). This guide complements the older `DEPLOYMENT.md` and `OPERATIONS.md`; where they disagree, this document and `docs/CLOUDFLARE_AUTOMATION.md` are the current plan.

---

## 1. Architecture

```
Browser
  │  HTTPS (Cloudflare edge, free Universal SSL)
  ▼
Worker "rotten-potato" (src/index.ts, Hono)
  ├─ Workers Static Assets (binding ASSETS, directory ./public)  → CSS, JS, fonts, images, robots.txt
  ├─ D1 binding DB → database "rotten-potato-prod"               → products, reviews, articles, leads, users, subscribers
  ├─ Secrets (SESSION_SECRET, CONTENT_SYNC_TOKEN, optional INGEST_TOKEN) → CSRF signing / authenticated sync and sweeps
  └─ Optional later: R2 binding FILES                            → media uploads (not enabled)
Local owner machine (not in the request path)
  ├─ .data/rottenpotato.db (SQLite) — research daemon, editorial studio experiments, backups
  ├─ scripts/launch-check.ts, scripts/deploy-check.ts — pre-deploy gates
  └─ Authenticated content sync (scripts/sync-hosted.ts) to move approved public content into D1
```

What each piece needs:

| Requirement | Decision for this app | Status |
| --- | --- | --- |
| Compute | Cloudflare Worker built from `src/index.ts` (bundled by Wrangler; `scripts/build.ts` produces the equivalent `dist/worker.js`) | Preview deployed; production not deployed |
| Database | One D1 database per environment, bound as `DB` | Preview D1 exists and is seeded; production database not created |
| Media and assets | Static assets served from `./public` via the `ASSETS` binding. Current library is 103 files / ~7.8 MiB, largest 0.78 MiB — well inside limits (20,000 files Free / 100,000 Paid, 25 MiB per file). R2 is optional and **not** configured | Preview deployed; production not deployed |
| Scheduled automation | Local Windows task for the research daemon. No Cron Trigger in config and no `scheduled()` handler in the Worker (`docs/CLOUDFLARE_AUTOMATION.md`) | Local only; not registered |
| Custom domain + HTTPS | Cloudflare custom domain route after the domain is bought; Universal SSL is automatic | Not purchased / not configured |
| Email delivery | Cloudflare Email Routing (inbound only) can forward contact mail; newsletter sending needs a chosen provider (Resend, Brevo, MailerLite or Cloudflare Email Sending). **No provider is connected** | Blocked on owner decision |
| Backups | Local SQLite `VACUUM INTO` + manifest (verified); production D1 exports and Time Travel (7 days Free / 30 days Paid) | Local verified; D1 paths untested |
| Logging / monitoring | `observability.enabled: true` in Wrangler config; Cloudflare Workers Logs is included on both plans (since 1 Dec 2026: Free 0.5 GB/day ingestion, 7-day retention; Paid 50 GB/cycle + 10 GB-month). `/api/health`, `/admin/health`, audit log | Config present; no live monitoring yet |
| Deployment / rollback | Freebuff Sites deploy/rollback; `wrangler deploy` / `wrangler versions` / `wrangler rollback` for the portable path | Preview deployed; production not deployed. Content rollback is available through `sync:rollback` |

### Local SQLite and D1 do not sync

`.data/rottenpotato.db` and production D1 are separate databases. Nothing copies rows between them automatically. Moving public content is a deliberate, authenticated sync step (`bun run sync:hosted --url <origin>`), and secrets/operational tables (`sessions`, `users`, `newsletter_subscribers`, `.data/logs/`) never travel in a content sync. Full detail: `docs/CONTENT_SYNC.md` and `docs/CLOUDFLARE_AUTOMATION.md`.

---

## 2. Environment separation

| Environment | Wrangler config | Runtime | Database | Demo mode | Purpose |
| --- | --- | --- | --- | --- | --- |
| Development | `wrangler.jsonc` | `bun run dev` (local Bun + SQLite) or `wrangler dev --local` | `.data/rottenpotato.db` or local D1 | `DEMO_MODE=1` allowed (local) | Daily work, fixtures, tests |
| Staging | `wrangler.staging.jsonc` | Cloudflare Worker `rotten-potato-staging` | D1 `rotten-potato-staging` | **must be 0** | Rehearse migrations, deploy, domain, auth and content import with non-production data |
| Production | `wrangler.production.jsonc` | Cloudflare Worker `rotten-potato` | D1 `rotten-potato-prod` | **must be 0** | Public site after owner approval |

Rules:

- **Secrets never live in any config file.** `SESSION_SECRET` and `INGEST_TOKEN` go through `wrangler secret put` per environment. `wrangler.staging.jsonc` and `wrangler.production.jsonc` intentionally contain only placeholders (`<REPLACE_...>`).
- **Environment marker.** Each config sets `vars.APP_ENV` (`staging` or `production`) and `vars.DEMO_MODE = "0"`.
- **Runtime guard.** `src/lib/env.ts` exports `validateRuntimeConfig()` and `assertRuntimeConfig()`. In staging and production they reject: `DEMO_MODE=1`, a missing or under-32-character `SESSION_SECRET`, a known development secret, and a missing, placeholder, non-HTTPS or path-bearing `SITE_ORIGIN`. `scripts/launch-check.ts` and `scripts/deploy-check.ts` call it before anything is uploaded. **Integration note:** call `assertRuntimeConfig(c.env)` at the top of the Worker's first middleware in `src/index.ts` as a runtime backstop (the helper is imported from `src/lib/env.ts`).
- **No demo data anywhere near production.** `scripts/seed.ts --demo` refuses `NODE_ENV=production`; launch checks fail if any `is_demo = 1` row exists; the deployment checklist requires a clean `launch-check` run.

### Development config

`wrangler.jsonc` is the existing local/workerd configuration (placeholder D1 id, no vars). `bun run dev` uses `scripts/dev.ts`: `RP_PORT` (default 8787), `DB_PATH` (default `.data/rottenpotato.db`), `DEMO_MODE` (default `1` locally), `SESSION_SECRET` (falls back to a local-only value only when demo mode is on).

### `.env.example`

A committed `.env.example` documents expected local variables (no real values). `.env*` is gitignored. Copy it to `.env` for local work; never upload it.

---

## 3. Prerequisites (owner actions)

1. A Cloudflare account (the Free plan is sufficient to start; Workers Paid costs a minimum of **$5 USD/month per account** — see `docs/OPERATING_COSTS.md`).
2. Node.js 20+ and the project dependencies installed: `bun install` (Wrangler is already a devDependency). The existing runtime notes say `wrangler dev` must run under **Node**, not Bun.
3. Wrangler authenticated on the owner's machine: `npx wrangler login` then `npx wrangler whoami`.
4. A domain (Cloudflare Registrar at cost, e.g. `.com` $11.17/year, or another registrar). **Not purchased.**
5. Owner decisions recorded: launch approval, domain choice, newsletter provider (or explicit "stay blocked"), Cloudflare plan (Free vs Paid), whether to enable Cron Triggers later, legal review of privacy/terms/editorial policy.

---

## 4. Step-by-step deployment (staging first, then production)

> Do not run production step 4 onward until the owner has approved each action marked **[OWNER]**. The preview has been deployed through Freebuff Sites; the production commands below have not been executed.

### 4.1 Pre-flight on the owner machine

```bash
bun install
bun run scripts/backup.ts --label pre-deploy     # local SQLite backup + manifest
bun run scripts/restore-check.ts                 # verified restore drill
bun run scripts/launch-check.ts --target production --db .data/rottenpotato.db
bun run scripts/deploy-check.ts --target production
```

`launch-check` validates the Wrangler config and the local database (demo rows, test accounts, content audit, backup freshness, newsletter blocker). `deploy-check` runs typecheck, tests, build, content audit and the target config check; it never deploys.

### 4.2 Create the D1 databases **[OWNER]**

```bash
npx wrangler d1 create rotten-potato-staging
npx wrangler d1 create rotten-potato-prod
```

Paste each returned `database_id` into `wrangler.staging.jsonc` / `wrangler.production.jsonc` (replacing the `<REPLACE_...>` placeholder). `scripts/launch-check.ts --target <env> --config-only` will still fail while any placeholder or fake ID remains.

### 4.3 Apply migrations **[OWNER]**

```bash
# staging first
npx wrangler d1 migrations apply rotten-potato-staging --remote --config wrangler.staging.jsonc
# then production
npx wrangler d1 migrations apply rotten-potato-prod --remote --config wrangler.production.jsonc
```

Notes:

- `migrations/0001_init.sql` is generated from `src/lib/schema.ts` (`bun run schema:export`); `0002`–`0005` (and any later files) are additive mirrors of runtime `ensure…Schema()` helpers. The application also bootstraps the schema idempotently at runtime, because D1 has no migration daemon. Verify a migration locally against local D1 (`--local`) before applying to remote.
- Check the exact flags of the installed Wrangler version (`npx wrangler d1 migrations apply --help`). Wrangler 4.173.1 is the declared version; remote commands have not been run here.
- If a later release adds a table/column via a runtime-only `ALTER`, add a mirror migration first and test it on staging.

### 4.4 Set secrets **[OWNER]**

```bash
# generate once per environment, store in a password manager
openssl rand -base64 48   # SESSION_SECRET (48 bytes -> 64 chars)
openssl rand -hex 32      # INGEST_TOKEN (optional, separate value)

npx wrangler secret put SESSION_SECRET --config wrangler.production.jsonc
npx wrangler secret put INGEST_TOKEN --config wrangler.production.jsonc    # optional
npx wrangler secret list --config wrangler.production.jsonc                # names only
```

Do the same for staging with `--config wrangler.staging.jsonc` using different values. Never put these in `.env` on a server, in `wrangler.*.jsonc`, in a commit or in a screenshot. Evidence that a value passes the length/known-secret guard (without printing it):

```bash
SESSION_SECRET='<value>' bun run scripts/launch-check.ts --target production --config-only
```

### 4.5 Deploy (staging first) **[OWNER]**

```bash
npx wrangler deploy --config wrangler.staging.jsonc
```

Then repeat the smoke checks in section 5 against the staging workers.dev URL. The first deploy also uploads `./public` as static assets.

### 4.6 Production data (no demo fixtures, no local users)

Production starts as an empty schema. Choose one path and record which was used:

- **Path A — public-safe content import (recommended).**   Export only public catalogue, reviews, media provenance and published editorial rows from the local database with the release's public-safe export tooling (see the README and `data/` for the seed files), then import the resulting SQL/seed into D1 with Wrangler (command shape below; replace the file path with the export produced by the documented tooling):
  ```bash
  npx wrangler d1 execute rotten-potato-prod --remote --config wrangler.production.jsonc --file=<export>.sql
  ```
  Never import `sessions`, `users` or `newsletter_subscribers`. Do not import `is_demo = 1` rows.
- **Path B — create content through the studio.** Deploy, create the owner account, and enter content through the admin (slow; only for very small datasets).

Take a D1 export before any import (`section 7`) and verify counts afterwards:

```bash
npx wrangler d1 execute rotten-potato-prod --remote --config wrangler.production.jsonc \
  --command "SELECT (SELECT COUNT(*) FROM products) AS products, (SELECT COUNT(*) FROM articles WHERE status='published') AS published, (SELECT COUNT(*) FROM users) AS users"
```

### 4.7 Owner account

There is no default administrator and no seeded password. Create the production owner with a unique long password (12+ characters; 20+ recommended). If a one-off script is used against production D1, use a temporary copy or a protected endpoint; never import the local `users` table:

```bash
OWNER_PASSWORD='<long unique password>' bun run scripts/create-owner.ts owner@your-domain.example
```

The local `owner@example.invalid` account used in QA is a test account and **must not** reach production (`scripts/launch-check.ts` fails if any test-looking account is present in the database it checks).

### 4.8 Domain, HTTPS and `SITE_ORIGIN` **[OWNER]**

1. Register the domain (Cloudflare Registrar is at cost; the domain must use Cloudflare nameservers if registered there).
2. Add the domain to the Worker: dashboard → Workers & Pages → `rotten-potato` → Settings → Domains & Routes → **Add custom domain** (or uncomment `routes` with `custom_domain: true` in `wrangler.production.jsonc`).
3. Cloudflare issues and renews the TLS certificate automatically; `http://` redirects to `https://` at the edge. `src/index.ts` emits HSTS only when the serving origin is HTTPS.
4. Replace the `SITE_ORIGIN` placeholder in `wrangler.production.jsonc` with the final origin (`https://therottenpotato.com`, no trailing slash, no path) and redeploy so canonical URLs, sitemap, RSS, Open Graph and OG cards use it.
5. Update the `site.domain` / `site.name` settings in the admin if they differ.
6. Decide `www` vs apex (one canonical host; redirect the other at the edge) and record it.
7. Verify: `curl -sI https://<domain>/` shows 200 with CSP/HSTS and `cache-control`; `https://www.<domain>` redirects consistently.

### 4.9 Post-deploy smoke checks

```bash
curl -s  https://<origin>/api/health                 # {"ok":true,"service":"the-rotten-potato",...}
curl -sI https://<origin>/ | head -20                # 200, CSP, HSTS, security headers
curl -s  https://<origin>/robots.txt
curl -s  https://<origin>/sitemap.xml | head
curl -s  https://<origin>/rss.xml | head
curl -s -o /dev/null -w '%{http_code}\n' https://<origin>/admin     # 303 to /login when signed out
curl -s -o /dev/null -w '%{http_code}\n' https://<origin>/article/<known-published-slug>
```

Then in a browser: sign in as owner, open `/admin`, `/admin/newsroom`, `/admin/health`, write and save a harmless draft, confirm the audit row exists, check `/admin/audit`; verify the public pages at mobile 390 px, tablet 768 px and desktop 1440 px; check keyboard focus and the skip link. A demo slug must 404 with `DEMO_MODE=0`. Keep the staging environment up for rehearsals; it is not indexed (`robots.txt` blocks private paths; do not link staging publicly).

---

## 5. Email

- **Inbound contact mail:** Cloudflare Email Routing (free, unlimited, both plans) forwards `contact@<domain>` to a verified personal inbox. It does not provide an inbox. Add MX/SPF/DKIM records via the Cloudflare dashboard.
- **Newsletter ("Get the Dirt."):** still **blocked**. No provider is connected, no sending domain is verified, `NEWSLETTER_SEND_ENABLED` stays `0`, and issues stay `draft`. The newsletter workstream documents provider boundaries, templates and costs; the owner must choose a provider and approve it before any switch is turned on. See `docs/NEWSLETTER.md` and `docs/OPERATING_COSTS.md` §email. Never send real emails during testing.
- Recommended prerequisites when the owner approves a provider: verify the sending domain (SPF, DKIM, DMARC), add a privacy-compliant unsubscribe link (the app already stores explicit consent and unsubscribe tokens), start with small volumes to protect sender reputation.

---

## 6. Scheduled automation: local vs Cloudflare

No cloud schedule is enabled and no Windows task is registered. The tested model and limits are in `docs/CLOUDFLARE_AUTOMATION.md` and `docs/AUTOMATION_SCHEDULING.md`.

- **Now / recommended first:** run the local daemon (owner machine, Windows Task Scheduler) against `.data/rottenpotato.db`; review drafts locally; promote approved content to D1 deliberately.
- **Later, optional (owner approval required):** add a `scheduled(controller, env, ctx)` handler and Cron Triggers. Free plan: 5 cron triggers, **10 ms CPU per cron invocation**, 50 subrequests; Paid: up to 1,000 triggers, 30 s default CPU per invocation. Do not enable a cron trigger until a workerd + real-D1 test proves the handler fits the CPU budget and writes an audit/heartbeat row. Failed cron runs are **not** retried automatically.

---

## 7. Backups, exports and restore

### Local SQLite (verified)

```bash
bun run scripts/backup.ts --label pre-deploy     # VACUUM INTO + manifest (row counts, schema version, SHA-256)
bun run scripts/restore-check.ts                  # SHA-256, integrity_check, every table count, sample queries
```

The v0.7.0 checkpoint backup and restore drill passed (backup files and manifests in `.data/backups/`).

### Production D1

```bash
# logical export (free) before every import/deploy that changes data
npx wrangler d1 export rotten-potato-prod --remote --config wrangler.production.jsonc \
  --output=.data/backups/d1-rotten-potato-prod-$(date +%F).sql

# restore drill: import into a scratch D1 database first, compare row counts, never test on production
npx wrangler d1 create rotten-potato-restore-drill
npx wrangler d1 execute rotten-potato-restore-drill --remote --file=.data/backups/<export>.sql

# point-in-time recovery (7 days Free / 30 days Paid)
npx wrangler d1 time-travel --help                # check subcommands for installed Wrangler
```

Keep exports outside the repository (`.data/` is gitignored). Document each backup's date, size and SHA-256 in the operating log. Restore production only with owner approval and after taking a fresh export.

---

## 8. Monitoring and logging

- `/api/health` — liveness and schema version; ideal for an external uptime check (e.g. a free uptime monitor, alert to owner email).
- `observability.enabled: true` in both target configs turns on Workers Logs. Since 1 December 2026 Workers Logs follows Cloudflare Observability pricing: Free includes 0.5 GB/day ingestion with 7-day retention; Paid includes 50 GB per billing cycle and 10 GB-month storage, then $0.25/GB ingested and $0.10/GB-month stored. At this site's volume logs are well inside the allowances (see `docs/OPERATING_COSTS.md`), but confirm in **Billable Usage** after launch.
- `npx wrangler tail --config wrangler.production.jsonc` for live logs during a deploy/incident.
- Admin: `/admin/health` (source health, score verifications, storage), `/admin/newsroom` (needs-attention queue + daemon heartbeat), `/admin/audit` (every admin mutation).
- Cloudflare dashboard: Workers Analytics (requests, errors, CPU time quantiles) and D1 metrics (rows read/written, storage). Record the first week's numbers — the cost model's CPU/row assumptions are unprofiled estimates until then.
- Billing alerts: set a budget/notification in the Cloudflare dashboard before enabling Workers Paid or any paid provider.
- Missing today: external uptime alert, error-tracking service, real-user Core Web Vitals. Each is an owner decision; local synthetic checks are in `docs/PUBLIC_EXPERIENCE_AND_A11Y.md`.

---

## 9. Rollback

1. **Worker code rollback:** `npx wrangler deployments list --config wrangler.production.jsonc`, then `npx wrangler rollback --config wrangler.production.jsonc [deployment-id]` (or Cloudflare dashboard → Deployments → Rollback). Versions are retained for 30 days. Confirm `/api/health` and key pages after rollback.
2. **Static assets** are versioned with the Worker deployment and roll back with it.
3. **Schema changes are additive.** Never drop columns in the same release that changes behaviour; ship a compatibility release first. A rollback of code does not undo additive columns, which older code ignores.
4. **Data damage:** stop writes (owner signs out / disable ingest token), take an export if possible, restore the last verified export or use D1 Time Travel, then redeploy the matching code version. Verify row counts and `/api/health` afterwards.
5. **Domain/DNS:** keep the previous working host until the new one is verified. DNS changes at Cloudflare are instant but cached by clients; do not delete the old route until smoke checks pass.
6. **Staging first:** run the release on staging, then production; never test a restore against production.

---

## 10. Troubleshooting

| Symptom | Likely cause | Action |
| --- | --- | --- |
| `launch-check` fails on D1 `database_id` / `SITE_ORIGIN` | Placeholders in `wrangler.*.jsonc` | Create the database / set the real origin; never commit the real domain as a guess |
| Every page returns 500, `/api/health` fails | D1 binding missing/wrong, migration not applied, or daily limits exceeded on Free | Check `wrangler tail`, confirm binding `DB`, apply migrations, check D1 metrics |
| Admin writes rejected / CSRF fails | `SESSION_SECRET` missing or <32 chars in production, or rotated mid-form | Set/rotate secret with `wrangler secret put`; reload forms |
| `413 Request body is too large` | Body exceeds 2 MiB limit (expected) | Not a bug; keep forms small |
| Demo content visible | `DEMO_MODE=1` set in vars or local seed imported | Remove `vars.DEMO_MODE=1`; redeploy; `launch-check` fails until fixed |
| Newsletter cannot send | No provider integrated (known blocker) | See `docs/NEWSLETTER.md`; do not flip flags without owner approval |
| Static asset 404 or stale CSS | Asset path missing from `public/`, or cached HTML refers to old asset | Check `public/` exists in repo and was uploaded; redeploy; check cache headers |
| `wrangler d1 migrations apply` errors about existing columns | Mirror migrations re-run on a database already bootstrapped at runtime | Inspect the statement; additive duplicates are expected only if the runtime created them; verify on staging |
| Scheduled job does nothing | No `scheduled()` handler configured, or Cron Trigger not deployed | Expected today; see `docs/CLOUDFLARE_AUTOMATION.md` |

---

## 11. Release routine (checklist summary)

```bash
bun run scripts/backup.ts --label release
bun run scripts/restore-check.ts
bun run scripts/deploy-check.ts --target staging
# owner approval -> deploy staging -> smoke checks -> import test content -> verify
bun run scripts/deploy-check.ts --target production
# owner approval -> deploy production -> smoke checks -> monitor
```

Full launch gates are in `docs/LAUNCH_CHECKLIST.md`. Costs and assumptions are in `docs/OPERATING_COSTS.md`. The security review is in `docs/SECURITY_AUDIT.md`. What remains unbuilt for cloud automation is in `docs/CLOUDFLARE_AUTOMATION.md`.

## 12. Explicit owner approval gates

These actions are **not** performed by the repository, scripts or CI. They require the owner's explicit approval, in writing:

1. Publishing the GitHub repository or making private material public; pushing release commits.
2. Creating the Cloudflare account resources (D1 databases, Worker, R2 bucket) and enabling Workers Paid ($5/month minimum).
3. Purchasing or renewing a domain and changing DNS/nameservers.
4. Setting production secrets and creating the production owner account.
5. Deploying to staging or production and attaching the custom domain.
6. Enabling Cron Triggers (cloud schedules) or registering the Windows scheduled task.
7. Choosing and paying for an email/newsletter provider and sending any real email.
8. Legal sign-off on privacy, terms, editorial policy and publisher excerpt use; trademark/name clearance.
