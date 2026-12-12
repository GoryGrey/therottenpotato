# Runtime verification — Cloudflare Workers (workerd) and D1

Date: 2026-12-12. Author: independent runtime/backup audit workstream.
Scope: prove the application runs on the Workers runtime with a D1 binding, find
Workers-specific failures, and prove a backup can be restored. Nothing was
deployed to Cloudflare. No production data was touched.

This document records what was run, what passed, what failed, and what could not
be tested. Numbers are observations from one developer machine, not benchmarks.

## 1. Environment

| Item | Value |
| --- | --- |
| OS / shell | Windows, Git Bash |
| Bun | 1.4.2 |
| Node | v24.21.0 |
| wrangler | 4.173.1 (added as a devDependency for this audit) |
| workerd | 2026-12-08 (`@cloudflare/workerd-windows-64`) |
| Worker entry | `src/index.ts` (wrangler bundles TypeScript) |
| Compatibility date | 2025-09-01 |
| Bindings under test | `DB` (D1, local), `ASSETS` (static assets in `./public`) |
| Local D1 store | `.wrangler/state/...` (separate from the Bun dev database) |

`wrangler.jsonc` was added with a placeholder `database_id` for local use only.
It contains no secrets.

### Bun cannot run `wrangler dev`

`bun x wrangler dev` starts and then answers every request with HTTP 503:

> Wrangler can't forward requests to your Worker under Bun, because Bun's
> `fetch()` ignores the undici `dispatcher` that Miniflare routes them through
> (oven-sh/bun#39247). Run this using Node.js.

The Worker was therefore run with:
`node node_modules/wrangler/bin/wrangler.js dev --port 8792 --local`.

## 2. Defects found, and the minimal fixes applied

Both defects make **every** Worker route return HTTP 500 under workerd. The Bun
dev shim hid them, so they would have caused a total production outage on first
deploy.

### D1 — `PRAGMA` rejected by D1 `exec()` (high)

```
D1_EXEC_ERROR: Error in line 1: PRAGMA foreign_keys = ON;: incomplete input: SQLITE_ERROR
  at cloudflare-internal:d1-api
  at src/index.ts:29 (ensureSchema)
```

Fix (one line removed): `src/lib/schema.ts` no longer puts
`PRAGMA foreign_keys = ON;` at the top of `SCHEMA_SQL`. D1 enforces foreign keys
itself; the local `bun:sqlite` shim already sets the pragma when it connects.

### D2 — D1 `exec()` is unreliable for the multi-statement schema (high)

After removing the pragma, D1 still failed, this time on a SQL comment:

```
D1_EXEC_ERROR: Error in line 1: -- D1 enforces foreign keys itself ...: incomplete input: SQLITE_ERROR
```

Fix in `src/lib/db.ts` (`ensureSchema`): the schema is split into statements and
each one is prepared and run separately instead of one `db.exec(SCHEMA_SQL)`
call. The splitter is `split(/;\s*(?:\r?\n|$)/)`; the schema contains no
semicolons inside string literals. This also keeps working when a later schema
version adds statements.

Both edits are in shared files (`src/lib/schema.ts`, `src/lib/db.ts`). They were
the smallest change that made the application run on the target runtime. The Bun
test suite and dev server were re-run afterwards (see §7).

No other Workers-specific failure was found: no `node:` imports, no `Buffer`, no
unsupported globals. Crypto (`crypto.subtle`, `randomUUID`), PBKDF2, HMAC and
D1 prepared statements all behaved correctly.

## 3. Route matrix under workerd + local D1

Server: `--local`, `SESSION_SECRET` provided through `--var` for the auth checks.
`DEMO_MODE` deliberately unset (production posture). Database loaded from the
development database via a generated SQL export (49 products, 193 specs, 14 demo
reviews, 4 demo articles, 33 companies, 28 sources).

| Path | Status | Content type | Notes |
| --- | --- | --- | --- |
| `/api/health` | 200 | JSON | `{"ok":true,"schemaVersion":2,...}` |
| `/` | 200 | HTML | 26,370 bytes |
| `/products` | 200 | HTML | 36,248 bytes |
| `/products?category=gpus` | 200 | HTML | filter works |
| `/product/nvidia-geforce-rtx-4090` | 200 | HTML | 31,479 bytes, unrated state |
| `/search?q=raspberry` | 200 | HTML | |
| `/compare?products=…` | 200 | HTML | two products |
| `/methodology` | 200 | HTML | |
| `/labs`, `/rot-index`, `/daily-rot` | 200 | HTML | |
| `/robots.txt` | 200 | text/plain | dynamic route |
| `/sitemap.xml` | 200 | application/xml | dynamic route |
| `/rss.xml` | 200 | application/rss+xml | dynamic route |
| `/og/product-nvidia-geforce-rtx-4090.svg` | 200 | image/svg+xml | dynamic card |
| `/api/products` | 200 | application/json | |
| `/api/products/nvidia-geforce-rtx-4090` | 200 | JSON | |
| `/nonsense` | 404 | HTML | styled 404 |
| `/css/base.css` | 200 | text/css | served by the ASSETS binding |
| `/js/app.js` | 200 | text/javascript | served by the ASSETS binding |
| `/img/logo-mark.svg` | 200 | image/svg+xml | served by the ASSETS binding |

Assets were served by the Workers assets binding, not by the Worker: correct
content types, no Worker invocation.

Static asset routes worked before the D1 fixes (200); everything that touches
the database (including middleware) returned 500 until both fixes landed.

## 4. Security headers and output checks

Observed on `/`:

- `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`

`script-src` still allows `'unsafe-inline'` because JSON-LD is emitted inline.
This is a known, accepted risk recorded in `SECURITY.md`; nonces are the fix.

Other checks:

- XSS probe `/search?q=<script>alert(1)</script>` → escaped (`&lt;script&gt;`), 6 occurrences.
- Two JSON-LD blocks on the product page (WebSite + Product), both valid JSON.
- Unrated product renders "no evidence" and no score number.

## 5. Demonstration-data isolation under workerd

With `DEMO_MODE` unset:

- `/product/demo-fixture-gpu-alpha` → **404**
- `/article/fixture-hardware-news` → **404**
- `/products` → **0** occurrences of `demo-fixture`
- `/` → **0** occurrences of `fixture`

The demo bar was absent. Isolation therefore holds on the real runtime, not only
in the Bun dev server.

## 6. D1 persistence and authentication under workerd

### Persistence

1. Wrote a settings row through the D1 CLI:
   `INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('site.name', 'Runtime Test Brand', …)`.
2. Restarted the server (the branding cache is 60 s in-isolate).
3. The Worker rendered it:
   `<title>… · Runtime Test Brand</title>` and `<span class="logo__name">Runtime Test Brand</span>`.
4. Deleted the row and confirmed `SELECT … WHERE key='site.name'` returns 0 rows.

This proves the binding is a real D1 database with durable writes that the
Worker reads, and that branding overrides work in production mode.

### Authentication and authorisation

A temporary owner account (`usr_runtime_test`, PBKDF2 hash produced by
`src/lib/auth.ts`) was inserted for the test and deleted afterwards.

| Check | Result |
| --- | --- |
| `GET /admin` without a session | 303 → `/login?next=%2Fadmin` |
| `GET /login` CSRF token | 64 hex characters (HMAC bound to the session token) |
| `POST /login` correct password | 303 → `/account`; session cookie `rp_session` is `HttpOnly` |
| `GET /admin` with session | **200**, dashboard rendered |
| `POST /login` wrong password | 401 with a form error (no user enumeration) |
| `POST /login` from `https://evil.example` | 403 |
| `POST /login` without `_csrf` | 403 |
| `POST /logout` with a fresh CSRF token | 303 → `/` |
| `GET /admin` after logout | 303 → login |
| Session rows after logout | 0 |

Note: the CSRF token is bound to the session token, so a token fetched before
sign-in is rejected afterwards. That is correct behaviour, and it is why a
"wrong password" test must use a fresh anonymous session.

Not tested here: in-isolate rate limiting under workerd (it is per isolate by
design), account registration, moderation queues (covered by the browser audit
workstream).

## 7. What the two source edits did not break

- `bun run typecheck` — clean.
- `bun test` — the repository suite passes (see the parent report for the count
  at merge time; the scoring, product, catalog and ingestion suites do not touch
  `ensureSchema`'s exec path).
- Bun dev server (`bun run dev`) — still creates the schema, because the shim
  runs the same statements one by one.

## 8. Response times (wall clock, single machine)

Recorded with `curl -w '%{time_total}'` against local workerd. These are not
Cloudflare edge measurements and they are not CPU time.

| Route | Cold (first request after start) | Warm (3 runs) |
| --- | --- | --- |
| `/api/health` | ≈1,300 ms (runtime boot) | 15–30 ms |
| `/` | 113 ms | 46–56 ms |
| `/products` | 40 ms | 27–37 ms |
| `/product/nvidia-geforce-rtx-4090` | 50 ms | 40–52 ms |
| `/search?q=raspberry` | 29 ms | 31 ms |
| `/compare?products=…` | 76 ms | 28–77 ms |
| `/methodology` | 17 ms | 15–18 ms |
| `/og/product-…svg` | 19 ms | 20 ms |

Largest HTML responses: `/products` 36 KB, product page 31 KB, homepage 26 KB
(uncompressed, before gzip/Brotli at the edge).

Risk: the Workers **Free** plan allows 10 ms of CPU time per invocation. Wall
time here is dominated by I/O, but a page that renders ~15 D1 queries plus the
schema bootstrap on a cold isolate could exceed 10 ms of CPU. The schema
bootstrap runs once per isolate; afterwards it is a module-level cache. This
could not be measured under workerd and needs checking on the real platform
(Workers Analytics → CPU time) before launch. Mitigations if it is tight:
remove the runtime schema bootstrap in production (apply migrations at deploy
time), cache category/settings reads, and reduce queries per page.

## 9. Backup and restore drill

Tools added:

- `scripts/backup.ts` — consistent copy with `VACUUM INTO`, a JSON manifest
  (per-table row counts, schema version, size, SHA-256) and a refusal to
  overwrite an existing backup.
- `scripts/restore-check.ts` — copies a backup to a scratch file, verifies
  SHA-256, `PRAGMA integrity_check`, every table's row count against the
  manifest, and sample queries (schema version, a product, a spec join, score
  snapshots, articles, sources). Exits non-zero on any mismatch.

Run against `.data/rottenpotato.db` (the development database, which currently
holds the demonstration fixtures):

```
bun run scripts/backup.ts --label drill
bun run scripts/restore-check.ts
```

Observed:

| Item | Value |
| --- | --- |
| Backup file | `.data/backups/rottenpotato-2026-12-12_16-24-57-drill.db` |
| Size | 503,808 bytes |
| SHA-256 | matched the manifest on restore |
| Source integrity | `ok` |
| Backup integrity | `ok` |
| Tables with counts compared | 30 of 30 |
| Products in backup | 49 (43 real + 6 demo) |
| Specs | 193 |
| Sample join | `beelink-ser8` with 6 specs |
| Result | RESTORE CHECK PASSED |

Source database was opened read-only; nothing in it was modified or deleted.

Windows note: the scratch copy can stay locked for a moment after close, so the
script retries the delete and reports a lock instead of failing the drill.

Production equivalent: `wrangler d1 export` for a D1 database, or D1 Time Travel
(7 days of point-in-time recovery on the free plan). Neither could be tested
without a remote database.

## 10. Free-tier facts (accessed 2026-12-12)

Official documentation, not memory:

| Resource | Workers Free | Source |
| --- | --- | --- |
| Worker requests | 100,000 per day | https://developers.cloudflare.com/workers/platform/limits/ |
| CPU time | 10 ms per invocation | same |
| Memory | 128 MB | same |
| Subrequests | 50 per request | same |
| Worker bundle size | 64 MiB | same |
| Cron Trigger CPU | 10 ms per invocation | same |

| Resource | D1 Free | Source |
| --- | --- | --- |
| Rows read | 5,000,000 per day | https://developers.cloudflare.com/d1/platform/pricing/ |
| Rows written | 100,000 per day | same |
| Storage | 5 GB per account | same |
| Databases | 10 per account | same |
| Maximum database size | 500 MB | https://developers.cloudflare.com/d1/platform/limits/ |
| Queries per invocation | 50 | same |
| Time Travel (point-in-time restore) | 7 days | same |
| Egress | No charge | D1 pricing page |

| Resource | R2 Free | Source |
| --- | --- | --- |
| Storage | 10 GB-month | https://developers.cloudflare.com/r2/pricing/ |
| Class A operations | 1,000,000 per month | same |
| Class B operations | 10,000,000 per month | same |
| Egress | Free | same |

Note: Cloudflare announced an R2 Standard storage price change for paid
subscriptions from 2027 ($0.015 → $0.0185/GB-month). The free allowance is
unchanged. Free-tier numbers should be re-checked before launch because plans
change.

The Worker bundle built by `bun run build` is 506,638 bytes (0.5 MB), well under
64 MiB. The SQLite database is ~0.5 MB, well under the 500 MB per-database cap.

### Cost at zero and at defined traffic

All figures assume the invocations that actually execute the Worker (static
assets are free and unlimited on the assets binding).

| Scenario | Requests/day | Estimated rows read/day | Monthly cost |
| --- | --- | --- | --- |
| Pre-launch / demo | < 100 | < 50,000 | **$0** |
| Small publication | 10,000 page views | 2–6 million (at 200–600 rows/page) | **$0**, if rows read stay under 5M/day |
| Growth | 50,000 page views | 10–30 million | Exceeds the free row-read allowance → Workers Paid ($5/mo) plus D1 row overage |

Rows read per page is an estimate: a product page runs ~10 queries including
specs, reviews, claims, benchmarks, alternatives and articles. The first quota
to reach at scale is **D1 rows read**, not Worker requests. Add covering indexes
before optimising anything else.

Freebuff Sites hosting itself has no separate schedule for scheduled jobs
documented in the Sites guide, and the guide states that daemons and containers
are not supported. Research jobs must therefore run as the local worker
(`scripts/worker.ts`) or an external scheduler calling the authenticated
`/api/ingest/*` endpoints. See DEPLOYMENT.md.

## 11. Not tested (and why)

| Item | Status |
| --- | --- |
| Real Cloudflare D1 (remote) | Not tested — no account authorisation, project not deployed |
| R2 binding | Not tested — no bucket created; media library is unused |
| Custom domain, HTTPS, `Secure` cookie flag | Not tested — local HTTP only |
| Cron Triggers / scheduled execution | Not configured; Freebuff Sites does not document scheduled jobs |
| Production deploy and rollback | Not attempted (owner authorisation required) |
| CPU time per invocation | Cannot be measured locally; wall time only |
| Multi-isolate rate limiting | In-memory by design; single isolate locally |
| D1 Time Travel restore | Requires a remote database |
| Load or concurrency testing | Out of scope for this audit |

## 12. Reproduce

```bash
bun add -d wrangler
bun x wrangler d1 execute rotten-potato --local --file=migrations/0001_init.sql
# load fixture data (see the parent report) or start empty
node node_modules/wrangler/bin/wrangler.js dev --port 8792 --local
curl -s http://127.0.0.1:8792/api/health
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8792/product/nvidia-geforce-rtx-4090
bun run scripts/backup.ts --label drill
bun run scripts/restore-check.ts
```

Wrangler writes its local D1 state under `.wrangler/` (gitignored). Backup files
live under `.data/backups/` (gitignored).

### Follow-up for the owner

`migrations/0001_init.sql` still contains the old `PRAGMA foreign_keys = ON;`
line because it was generated before this fix. `wrangler d1 execute --file`
accepts it locally, but remote D1 rejects PRAGMA statements. Regenerate the file
with `bun run schema:export` (or delete that one line) before applying migrations
to a real database. Apply `0002_phase2.sql` after `0001_init.sql`.
