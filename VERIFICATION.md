# Independent Verification Report

**Project:** The Rotten Potato (`D:\TheRottenPotato`)
**Verification date:** 12 December 2026
**Verifier role:** independent verification agent. No source, CSS, data or script was modified.
**Scope:** the running application, the local D1 adapter, the seed process, the scoring output, authentication, and the research worker.

---

## 1. Summary verdict

The platform is a real, working, server-rendered application. The core loop works end to end: a seeded product database renders listings, records, comparisons, editorial pages and admin screens; scores come from stored evidence and are absent when evidence is missing; authentication, role checks, CSRF, same-origin checks and rate limiting behave correctly; and the research pipeline completed a genuine ingestion run against the public GitHub Releases API with de-duplication on the second run.

It is **not** ready to launch as verified. Four defects matter:

1. **Demo data leaks into public pages when `DEMO_MODE=0` while demo rows are present.** Demo companies appear on `/companies` and `/rot-index`, and demo products appear as "alternatives" on real product pages, complete with demo scores and compare links. The production seed removes demo rows, so a clean production database is not affected — but the isolation guard the acceptance criteria require is not implemented on those three paths.
2. **The local dev server returns 404 for every dynamic `.txt`, `.xml` and `.svg` route** (`/robots.txt`, `/sitemap.xml`, `/rss.xml`, `/og/product-*.svg`) because its static-file branch shadows them. The application handlers themselves return 200; only the dev server is wrong.
3. **A GPU and a single-board computer are classified as "related" and compared**, with the page marked `index, follow`. The warning text is present, but the classification is too permissive for a consumer-facing comparison.
4. **No seeded source can run as-is.** The seed's `github-releases` row uses `kind: 'github'` and endpoint `https://api.github.com`, while the adapter requires `kind: 'github_releases'` and endpoint `owner/repo`; `npm-registry` has the same mismatch. A correctly configured temporary row worked immediately, so this is a data-contract defect, not a pipeline defect.

No invented scores, reviews, benchmarks, partnerships or authors were found in the production seed. Production seeds 43 real products, all unrated, with zero reviews, benchmarks or articles — which is the correct honest state.

---

## 2. Environment

| Item | Value |
| --- | --- |
| OS | Windows 11, Git Bash |
| Runtime (local) | Bun 1.4.2 (Node v24.21.0 available) |
| Framework | Hono 4.13.26, TypeScript 5.9.3 |
| Database (local) | `bun:sqlite` through `scripts/d1-shim.ts` (D1-compatible API) |
| Server | `bun run dev` on `127.0.0.1:8999` (DEMO_MODE=0), `:8998` (DEMO_MODE=1), `:8997` (DEMO_MODE=0, security sweep) |
| Database file | `.data/verify.db` (seeded fresh for this report) |
| Secrets used | throwaway `SESSION_SECRET`, throwaway owner passwords |
| Not available | a browser, Cloudflare Workers/workerd, real D1, R2, an external mail service |

The Cloudflare Workers runtime was **not** exercised. All results come from Bun + the SQLite adapter, which uses the same application code and SQL.

---

## 3. Automated checks (exact results)

```
bun run typecheck   -> tsc --noEmit, exit 0, no diagnostics
bun test            -> 59 pass, 0 fail, 151 expect() calls, 4 files, ~1.35 s
```

Files with tests: `src/lib/spudscore.test.ts`, `src/lib/ingest.test.ts`, `src/routes/catalog.test.ts`, `src/views/product.test.ts`.

Seed verification:

```
DB_PATH=.data/verify.db bun run db:seed        -> 43 products, 181 specs, 20 sources, 13 categories,
                                                  10 claims, 14 pricing records, 2 planned experiments,
                                                  0 reviews, 0 benchmarks, 0 articles, 0 community ratings,
                                                  0 demo rows
DB_PATH=.data/verify.db bun run db:seed:demo   -> +3 demo companies, 6 demo products, 14 demo reviews,
                                                  11 demo community ratings, 2 demo experiments,
                                                  12 demo lab dimensions, 4 demo articles, 6 demo snapshots
DB_PATH=.data/verify.db bun run db:seed (again)-> demo counts all return to 0; real counts unchanged
```

Column check on the real dataset: every one of the 43 products has `spudscore = NULL`, `score_status = 'unrated'`. No score was computed from nothing.

---

## 4. Route matrix

All requests unauthenticated with `DEMO_MODE=0` unless stated. "Assertion" is what was actually found in the body or headers.

| Path | Status | Assertion | Result |
| --- | --- | --- | --- |
| `/` | 200 | "The Ledger" present; no demo bar; no numeric score plate for unrated products | PASS |
| `/products` | 200 | 20 record links on page 1; 43 records reported | PASS |
| `/products?category=gpus` | 200 | 7 GPU records, 0 demo rows | PASS |
| `/products?rating=rated` | 200 | honest empty state (no real product is rated) | PASS |
| `/products?sort=score` | 200 | sorts without inventing scores | PASS |
| `/products?page=2` | 200 | second page of the same set | PASS |
| `/products?page=9999` | 200 | empty result, no error. Returns 200 rather than 404 — recorded as an observation, not scored as a failure | PASS (note) |
| `/products?category=nope&rating=bogus&sort=whatever` | 200 | filters dropped, no crash, no injection | PASS |
| `/product/nvidia-geforce-rtx-4090` | 200 | main plate `—`, "Unrated"; 0 numeric `score__value`; price basis stated; JSON-LD parses; **demo alternatives present** | FAIL (demo leak, see D1) |
| `/product/raspberry-pi-5-8gb` | 200 | unrated, no numeric score | PASS |
| `/product/does-not-exist` | 404 | site 404 page with search | PASS |
| `/categories` | 200 | 13 categories with counts | PASS |
| `/category/gpus` | 200 | category record, dimensions, scoped listing | PASS |
| `/category/nope` | 404 | site 404 | PASS |
| `/companies` | 200 | 31 real companies **plus 2 demo companies** | FAIL (demo leak, D1) |
| `/company/nvidia` | 200 | profile, products, Rot Index link | PASS |
| `/search?q=raspberry` | 200 | grouped results | PASS |
| `/search?q=zzzz` | 200 | no-results state, `noindex` | PASS |
| `/search?q=<script>alert(1)</script>` | 200 | payload escaped (`&lt;script&gt;alert(1)`), no executable script | PASS |
| `/compare?products=rtx-4090,rtx-4060` | 200 | grouped matrix, "No data" for absent values | PASS |
| `/compare?products=rtx-4090,raspberry-pi-5-8gb` | 200 | compared as "related"; `index, follow` | FAIL (D3) |
| `/compare?products=rtx-4090` (one) | 200 | picker instead of a fake comparison | PASS |
| `/daily-rot`, `/deep-fried`, `/fresh-spuds` | 200 | division pages with desk-standard empty states | PASS |
| `/labs` | 200 | experiment index | PASS |
| `/rot-index` | 200 | company list **plus 2 demo companies** | FAIL (D1) |
| `/rot-index/nvidia` | 200 | evidence list, standards notice, no morality score | PASS |
| `/article/demo-fixture-daily-rot-story` (DEMO_MODE=0) | 404 | demo article inaccessible | PASS |
| `/methodology` | 200 | real thresholds from `spudscore.ts` | PASS |
| `/hype` | 200 | claim statuses and limitations | PASS |
| `/about`, `/privacy`, `/terms`, `/corrections` | 200 | privacy and terms carry the legal-review notice | PASS |
| `/robots.txt` (dev server) | **404** | app handler returns 200 with correct body | FAIL (D2) |
| `/sitemap.xml` (dev server) | **404** | app handler returns 200, 113 URLs, 0 demo refs | FAIL (D2) |
| `/rss.xml` (dev server) | **404** | app handler returns 200, valid empty feed | FAIL (D2) |
| `/og/product-nvidia-geforce-rtx-4090.svg` (dev server) | **404** | app handler returns 200, 2,830-byte SVG | FAIL (D2) |
| `/og/default.svg` | 200 | static file served from `public/` | PASS |
| `/og/article-demo-fixture-*.svg` (DEMO_MODE=0) | 404 | demo card refused | PASS |
| `/api/health` | 200 | `{"ok":true,"schemaVersion":1,...}` | PASS |
| `/api/products?limit=2` | 200 | JSON, `spudscore:null`, `scoreStatus:"unrated"`, `Cache-Control: public, max-age=300, s-maxage=300` | PASS |
| `/api/products/nvidia-geforce-rtx-4090` | 200 | JSON record | PASS |
| `/api/products/does-not-exist` | 404 | JSON error, not HTML | PASS |
| `/login`, `/register` | 200 | forms with CSRF field | PASS |
| `/admin` (anonymous) | 303 | `Location: /login?next=%2Fadmin` | PASS |
| `/couch-potatoes` | 200 | community hub with rules and disclosure text | PASS |

Additional app-level checks performed directly against `app.fetch` (bypassing the dev server static branch, which is what D2 is about): `/robots.txt` 200 `text/plain`, `/sitemap.xml` 200 `application/xml` with 113 `<loc>` entries and no demo reference, `/rss.xml` 200 `application/rss+xml` with 0 items, `/og/product-…svg` 200 `image/svg+xml`.

JSON-LD: 55 blocks across the fetched pages parsed as valid JSON; 0 failures. The product page contains no `aggregateRating`.

---

## 5. Security checks

| Check | Result |
| --- | --- |
| CSP | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), interest-cohort=()` |
| Session cookie | `rp_session=…; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`. **No `Secure` flag over plain HTTP** (expected on localhost; cannot confirm it appears over HTTPS without deploying) |
| Login with foreign `Origin: https://evil.example` | 403 |
| Admin mutation without `_csrf` | 403 |
| Admin mutation with valid `_csrf`, no `Origin` | accepted by design (CSRF token is the control; same-origin check is defence in depth) |
| XSS via search query | escaped, no execution |
| SQL injection probe `?category=gpus' OR 1=1--` | 200; the parameter is dropped by a slug whitelist and the query uses bound parameters — no injected rows observed |
| Path traversal `/../package.json`, `/css/../../package.json` | 404, no file disclosure |
| Login rate limit | 401 ×6 then 429 ×9 with continued attempts — limiter engaged |
| Public API auth (`POST /api/ingest/run`) | 401 JSON with no token, 401 with a wrong token |
| Admin area without session | 303 to login, no admin markup in response body |
| Member account vs admin | 403 on `GET /admin` and on `POST /admin/settings` |

CSP weakness worth noting, not a defect in itself: `script-src 'unsafe-inline'` is required by the inline JSON-LD blocks and the inline `data-csrf` element. It weakens the CSP. Nonce-based JSON-LD would remove the need.

---

## 6. Demo-data isolation

**Works:**
- `DEMO_MODE=0`: `/`, `/products`, `/products?category=gpus`, `/category/gpus`, `/search`, `/api/*` exclude demo rows (verified 7 real GPUs, 0 demo references on those pages).
- `DEMO_MODE=0`: demo articles 404, demo OG cards 404, demo products 404 (`/product/demo-fixture-gpu-alpha`).
- `DEMO_MODE=1`: the demonstration bar renders, demo articles return 200 and carry DEMO labels, demo products render real computed scores (74.5 rated, 70.1 provisional), demo companies appear.
- Running `bun run db:seed` on the demo-laden database deletes every demo row (`products/reviews/articles/companies/score_snapshots = 0`), and the demo pages immediately 404. This satisfies "demonstration data cannot leak into production" **for the deploy path**, because production is seeded without `--demo`.

**Fails:**
- With demo rows present and `DEMO_MODE=0`, demo companies and demo products are publicly reachable and rendered (see D1). The guard is per-query and three queries lack it.

---

## 7. Authentication and RBAC

| Step | Observed |
| --- | --- |
| `bun run scripts/create-owner.ts owner@example.invalid` with `OWNER_PASSWORD` | creates owner, no default password |
| Owner login | 303 → `/account`; session cookie set |
| `/admin` as owner | 200 with admin navigation |
| `/admin/products`, `/admin/articles`, `/admin/reviews`, `/admin/settings`, `/admin/audit`, `/admin/sources`, `/admin/jobs` as owner | all 200 |
| Product edit form `/admin/products/prd_nvidia-geforce-rtx-4090` | 200, 30 form fields |
| Product edit POST | 303 → `?saved=1`; row updated in SQLite; `audit_log` gained `product.update`; public page reflected the new summary |
| Settings POST with CSRF | 303 (saved) |
| Settings POST without CSRF | 403 |
| Registration without `password_confirm` / `accept_terms` | 400 (validation) |
| Registration with both, 12+ char password | 303 → `/account` |
| Member `GET /admin` | 403 |
| Member `POST /admin/settings` | 403 |
| Member `GET /account` | 200 |
| Community review submit (body < 60 chars) | 400 with "Review must be at least 60 characters." |
| Community review submit (valid) | 303 → `?review=pending`; DB row `status='pending'`, `is_demo=0`; **not** shown on the public product page |
| Logout | 303 → `/`; subsequent `/admin` 303 to `/login?next=%2Fadmin` |
| Login attempt flood | 429 after 6 failures |

Not exercised: account deletion (parent workstream reported it; I did not reproduce it), password reset (no such feature exists), scheduled publishing, media upload.

---

## 8. Ingestion

| Check | Observed |
| --- | --- |
| `bun run scripts/worker.ts --list` | 23 source rows listed, all `disabled`; three are demo fixtures |
| Dry-run on a disabled source | `[SKIPPED]`, `error=source disabled`, nothing queued |
| Seeded `github-releases` row | `kind='github'`, `endpoint='https://api.github.com'`; adapter requires `github_releases` and `owner/repo` → **cannot run as seeded** (D4) |
| Temporary correctly-configured row (`kind='github_releases'`, endpoint `ollama/ollama`, permission `api_terms`), dry run | **Real network call succeeded**: 10 GitHub releases fetched, all linked to the existing `ollama` product, `created=0` queued |
| Live run | 10 items created, status `linked`, job `success` |
| Second live run | 10 items recorded as `duplicate`, `created=0`; job reports `items_updated=10` | de-duplication works |
| Job log | `ingestion_jobs` rows with `dry_run`, `items_found`, `items_created`, `items_updated`, readable log lines, timestamps |
| API `POST /api/ingest/run` without token / wrong token | 401 JSON both times |
| Failure path | covered by `src/lib/ingest.test.ts` (12 tests) with an injected 500 response; not re-run live |

Minor observation: duplicate items are inserted as new `ingestion_items` rows (`duplicate` status) rather than updating the original row, so the queue grows by 10 rows per repeat run. Not harmful, but it will need pruning.

---

## 9. Accessibility spot checks

Checked on `/`, `/products`, `/product/nvidia-geforce-rtx-4090`, `/compare?...`:

- One `skip-link` per page ("Skip to content") pointing to `#main`.
- Exactly one `<h1>` per page; `<main>`, `<header>`, `<nav>`, `<footer>` landmarks present.
- No `<img>` without `alt` in the fetched pages.
- No text/search/email/password input without an `id`/`aria-label`.
- `lang="en-GB"`, `<meta name="color-scheme" content="dark">`.
- Tables sit in `.table-wrap` (horizontal scroll on small screens) according to the markup.
- Reduced-motion rules exist in CSS.

Not verified: contrast ratios, focus order, screen-reader announcement quality, keyboard-only operation of the compare tray, actual mobile layout. These need a browser and are outside what curl can show.

---

## 10. Performance spot checks

Measured with `curl -w` against the local Bun server, first request cold, `DEMO_MODE=0`:

| Route | Time | Bytes |
| --- | --- | --- |
| `/` (cold) | 34.2 ms | 20,660 |
| `/` (warm) | 7–13 ms | ~20,700 |
| `/products` | 13.2 ms | 35,144 (largest HTML observed) |
| `/product/nvidia-geforce-rtx-4090` | 14.4 ms | 31,279 |
| `/compare?products=…, …` | 15.3 ms | 25,319 |
| `/methodology` | 5.1 ms | 26,397 |
| `/api/health` | 3.1 ms | 93 |
| Fastest observed | 2.7 ms | `/rss.xml` (app-level) |

No route exceeded 35 ms locally. Query count per page is moderate (product records issue ~10 parallel queries). Row counts are small, so these numbers say little about behaviour at 10,000 products; there is no index-based load test.

---

## 11. Defects found

### D1 — Demo companies and demo products leak into public pages when `DEMO_MODE=0` (High)

Demo rows exist in the database (e.g. after `bun run db:seed --demo`), the server runs with `DEMO_MODE=0`:

```
GET /companies                      -> lists "Fixture Silicon Collective (demo)", "Fixture Software Guild (demo)"
GET /rot-index                      -> same two demo companies as Rot Index cards
GET /product/nvidia-geforce-rtx-4090-> "Alternatives" shows "Fixture GPU Alpha (demo)" with score 74.5
                                       and a compare link to /compare?products=nvidia-geforce-rtx-4090,demo-fixture-gpu-alpha
GET /company/demo-fixture-silicon   -> 200, full company page
GET /rot-index/demo-fixture-silicon -> 200, full Rot Index record
```

Suspected causes (read, then confirmed by the reproduction):

- `src/lib/repo.ts:393` — alternatives query `WHERE p.category_slug = ? AND p.id != ?` has no `AND p.is_demo = 0`.
- `src/lib/repo.ts:424-428` — `listCompanies(db, demo)` accepts a `demo` flag and never uses it in the SQL; both `/companies` and `/rot-index` call it.
- `src/routes/catalog.ts:489` — `/company/:slug` does not check `is_demo` for the resolved company.

Impact: a demo row in a production database becomes a public, indexable page with a fabricated score. The production seed deletes demo rows, so a correctly seeded production database is safe — but the acceptance criterion "demonstration data cannot leak into production" is not enforced on these paths. Fix: apply the same `demo` predicate as `listProducts`/`searchAll` in all three places, and 404 demo entities when `demoMode` is false.

### D2 — Dev server returns 404 for dynamic `.txt`, `.xml`, `.svg` routes (Medium)

```
PORT=8999 DEMO_MODE=0 bun run dev
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8999/robots.txt   -> 404 (9-byte "Not found")
curl … /sitemap.xml -> 404 ; /rss.xml -> 404 ; /og/product-nvidia-geforce-rtx-4090.svg -> 404
```

The same paths through `app.fetch` return 200 with the correct content type and body.

Suspected cause: `scripts/dev.ts:46-52`. Any pathname ending in `.css|js|svg|png|webp|woff2|json|webmanifest|txt|xml|ico` is treated as a static file; when `public/<path>` does not exist it returns 404 instead of falling through to `app.fetch`.

Impact: every feed, sitemap and generated social card is untestable locally, and a developer may wrongly conclude they are broken. Fix: fall through to `app.fetch` when the file does not exist, or restrict the static branch to `/css`, `/js`, `/img` prefixes.

### D3 — Incompatible products are compared and indexed as "related" (Medium)

```
GET /compare?products=nvidia-geforce-rtx-4090,raspberry-pi-5-8gb
```

Renders a full matrix under the heading "NVIDIA GeForce RTX 4090 vs Raspberry Pi 5 (8GB)" with the notice "Related but not identical categories … Price and specifications are comparable", and the page carries `<meta name="robots" content="index, follow">`.

Suspected cause: `src/routes/compare.ts:21-22` treats any two categories sharing a `parent_slug` as `related` — GPUs and single-board computers both have parent `hardware`. `compare.ts:66` sets `noindex` only when the classification is `mixed`.

Impact: a shareable, indexable page invites a meaningless comparison. Benchmarks are currently empty, so no numbers are compared, but spec rows are. Fix: define an explicit compatibility group list (GPU↔GPU, SBC↔SBC, GPU↔mini-PC maybe) rather than parent-category equality, and mark cross-group comparisons `noindex` with a refusal notice.

### D4 — Seeded source registry does not match the ingestion adapter contract (Medium)

`data/sources.ts:104-111` and `:114-121`:

```
github-releases: kind 'github',       endpoint 'https://api.github.com'   (adapter needs kind 'github_releases', endpoint 'owner/repo')
npm-registry:    kind 'api',          endpoint 'https://registry.npmjs.org' (adapter needs 'npm_package' and a package name)
```

`bun run scripts/worker.ts --source github-releases --dry-run` → `Unknown source` / `refused` and, if enabled, `source endpoint must be "owner/repo"`.

A temporary row with `kind='github_releases'`, `endpoint='ollama/ollama'`, `permission_status='api_terms'`, `enabled=1` ran successfully (10 items, dry run and live). So the pipeline is fine; the seed data is wrong.

Impact: "research ingestion works against at least one permitted real source" cannot be reproduced from a clean seed without manual SQL editing. Fix: one row per actual feed (e.g. `ollama-releases` with `ollama/ollama`), correct `kind` values, and a short comment in `sources.ts` mapping `kind` to adapter.

### D5 — Minor and observational (Low)

- The research worker's `--list` shows the three demo fixture sources and does not indicate they are demo rows.
- Duplicate ingestion items are appended as new rows instead of updating the original (queue growth).
- `/products?page=9999` returns 200 with an empty page instead of 404/redirect.
- `/admin/products/:id` uses internal IDs (`prd_…`), not slugs; correct, but it 404s for anyone expecting the public slug.
- CSP `script-src 'unsafe-inline'` is needed by the inline JSON-LD; a nonce would be stronger.
- `robots.txt` disallows `/search`, which is a reasonable choice but means search result pages cannot be indexed even when useful.
- The ingestion tests leave their temporary databases behind in `.data/` (`tmp-ingest-*.db` plus `-shm`/`-wal`). One full `bun test` run left 96 files. They are gitignored, but they should be removed in a teardown.

---

## 12. Implemented but not verified

- **Visual design and layout.** No browser was available. Every page returned correct markup but I have not seen it rendered. Mobile breakpoints, contrast, typography, the compare tray, the ledger rail and the mascot rendering are unverified.
- **Cloudflare Workers runtime.** Only Bun + the SQLite shim. `workerd`/Wrangler semantics, `crypto.subtle` availability, D1 SQL differences, cold starts and module limits are untested.
- **Production D1 and R2.** No remote database or bucket was used. Schema bootstrap was exercised only against SQLite.
- **HTTPS cookie `Secure` flag.** The cookie was `HttpOnly; SameSite=Lax` without `Secure` on HTTP; the production behaviour depends on the origin check in `cookieOptions`.
- **Scheduled publishing and scheduled ingestion.** No cron or queue mechanism exists to test.
- **Email, newsletter, contact delivery.** Nothing sends mail.
- **Backup and restore.** Not exercised.
- **Account deletion.** Reported by the parent workstream; not reproduced here.
- **Product creation flow.** Only product editing was exercised; creation shares the same guard code.

---

## 13. Demonstration-only functionality

Everything below is `is_demo=1`, is clearly labelled in the UI, and is deleted by a plain `bun run db:seed`:

- 6 demo products with computed scores (74.5 / 70.1 / 72.2 / 61.1 / 69.6 / 66.0) across GPUs, coding agents, mini PCs and local models.
- 14 demo independent reviews under fictional publishers ("Demo Hardware Digest (fixture)" etc.).
- 11 demo community ratings from fictional users at `@example.invalid`.
- 2 demo Potato Labs experiments with 12 `dim:*` verified dimensions.
- 4 demo articles, one per division, bylined "The Rotten Potato Editorial Desk (demo)".
- 3 demo sources and 6 demo score snapshots.

No demo row uses a real publication, person or company name.

---

## 14. Deferred functionality

- Community discussions, comments and user-contributed benchmarks.
- Saved products / watchlists UI beyond the existing save toggle.
- Media library uploads to R2 (table exists; no upload path exercised).
- Newsletter capture and delivery.
- Monetization activation (affiliate, ads, sponsorships, memberships, API tiers): settings keys exist but no provider is connected.
- Automated publication of editorial content (deliberately off; queue only).
- Scheduled jobs for discovery and price monitoring.
- User reputation, reviewer profiles, contributor recognition.

---

## 15. Infrastructure limitations observed

- **Rate limiting is per isolate, in memory.** It worked (429 after 6 login attempts) but resets on restart and does not coordinate across instances. Needs Durable Objects or KV for real enforcement.
- **Single database file, single region.** No read replicas, no backup automation in the app.
- **No scheduler or queue.** Ingestion must be triggered by the owner's machine or an authenticated request; there is no cron in the platform.
- **No media storage path exercised** (R2 binding optional and unused in the verified flows).
- **Search is `LIKE`-based**, not FTS. Fine at 43 products; untested at scale.
- **Admin and public site share one Worker process**; there is no separate deployment target, so admin traffic competes with public traffic.

---

## 16. Required owner actions before launch

1. Approve or change the brand name and acquire the domain; update `src/lib/site.ts` and `SITE_ORIGIN`.
2. Set a real `SESSION_SECRET` (32+ bytes) in the hosting environment; never run admin features without it.
3. Create the owner account with `bun run scripts/create-owner.ts <email>` and a strong password.
4. Fix D1–D4 before any public deployment, then re-run this matrix against the deployed Worker.
5. Deploy to Freebuff Sites, add the D1 binding, verify the schema bootstrap on first request, then verify HTTPS cookies and the real D1 behaviour.
6. Have a lawyer review `/privacy` and `/terms` (both carry a draft notice) and the editorial policy.
7. Verify retail prices before presenting any price as current; the seed marks prices as launch MSRP only.
8. Enable research sources one at a time, after checking each site's terms, and keep `dryRun` on until the queue is reviewed.
9. Decide whether to collect any personal data beyond an email address; there is currently no analytics or third-party tracking, and keeping it that way is cheaper legally.
10. Confirm the editorial byline policy: no author identities exist yet, and the platform must not invent them.

---

## Appendix: how to reproduce this report

```bash
cd /d/TheRottenPotato
bun install
bun run typecheck && bun test
rm -f .data/verify.db*
DB_PATH=.data/verify.db bun run db:seed
DB_PATH=.data/verify.db bun run db:seed:demo
DB_PATH=.data/verify.db OWNER_PASSWORD='<pw>' bun run scripts/create-owner.ts owner@example.invalid
PORT=8999 DEMO_MODE=0 DB_PATH=.data/verify.db SESSION_SECRET='<32+ chars>' bun run dev
# then curl the matrix above; use DEMO_MODE=1 to see the demonstration dataset
DB_PATH=.data/verify.db bun run scripts/worker.ts --list
DB_PATH=.data/verify.db bun run db:seed     # removes demo rows
```

The verification database was deleted after this report. No project file was modified.
