# Project state

**Date:** 2026-12-12
**Version:** 0.1.0
**Environment:** local development only. Not deployed. No domain. No legal sign-off.

This file is the persistent record of what is done, how it was checked, and what remains. Status labels are strict:

- **Verified** — checked by running it in this workspace (test, HTTP request, build, query).
- **Reported** — checked by the workstream that built it, not re-run independently.
- **Unverified** — implemented but not executed end to end.
- **Demo only** — exists only as isolated fixture data.
- **Deferred** — not built.

## 1. Status by subsystem

| Subsystem | Status | Evidence |
| --- | --- | --- |
| Database schema (30 tables, v1) | Verified | `bun run schema:export` writes `migrations/0001_init.sql`; local SQLite created from `src/lib/schema.ts`; `bun:sqlite` counts confirm rows |
| SpudScore engine | Verified | 24 scoring tests cover thresholds, exclusions, dedupe, recency weighting, Bayesian prior, channel separation, determinism |
| Score runner (snapshot + denormalised columns) | Reported | Used by `db:seed --demo`; 6 demo snapshots written; admin recalculation route exists |
| Real seed dataset | Verified | 43 real products, 31 companies, 13 categories, 20 sources, 193 specs, 14 MSRP rows, 10 claims, 2 planned experiments; zero real reviews, benchmarks, articles or ratings |
| Demo isolation | Verified | With `DEMO_MODE=0`: demo product slug returns 404, homepage contains zero "Fixture" strings, no demo bar. With `DEMO_MODE=1`: demo bar present, 33 fixture mentions, demo product 200. Non-demo seed deletes all demo rows |
| Homepage | Verified (HTTP) | `GET /` → 200; renders ledger, division lists, evidence notice, categories |
| Product catalogue, categories, companies, search | Verified (HTTP) + Reported | `/products`, `/categories`, `/category/:slug`, `/companies`, `/search` → 200; `/product/<real slug>` → 200; unknown slug → 404. 13 unit tests in `src/routes/catalog.test.ts` |
| Product record page | Verified (HTTP) + Reported | Renders from DB; 10 render tests assert no aggregateRating, no invented number when unrated, escaped output, "No data" wording |
| Comparison engine | Verified (HTTP) + Reported | `/compare` → 200; tests cover mixed-category blocking, missing data wording, single-product picker |
| Methodology and hype pages | Verified (HTTP) | `/methodology`, `/hype` → 200; generated from `CATEGORY_PROFILES` constants, not hand-written copy |
| Editorial divisions and article page | Verified (HTTP, empty state) | `/daily-rot`, `/deep-fried`, `/fresh-spuds` → 200 with no published articles; draft preview is role-gated in code (Reported) |
| Potato Labs | Verified (HTTP) | `/labs` and a planned experiment record render; no results fabricated |
| Rot Index | Verified (HTTP) | `/rot-index` → 200; evidence statuses, no morality score |
| Static policy pages | Verified (HTTP) | `/about`, `/contact`, `/privacy`, `/terms`, `/editorial-policy`, `/data-sources`, `/manufacturers`, `/media-kit`, `/advertise`, `/accessibility`, `/corrections` → 200 |
| Auth (register, login, logout, account, delete) | Reported | Workstream exercised register → login → logout → account deletion against a live server; not re-run in this session |
| Community reviews, votes, reports, saves | Reported | Submitted, moderated, approved, displayed; duplicate review refused with 409 |
| Admin dashboard and CMS | Reported | Workstream exercised product CRUD, article draft → publish, settings, audit log, 400/403/401 paths against a live server |
| Admin authorisation | Verified (HTTP) | `GET /admin` unauthenticated → 303 to login |
| Ingestion pipeline | Verified (unit) | 12 tests: dry run queues nothing, dedupe, permission refusal, disabled source refusal, HTML stripping, failure recorded not thrown |
| Live ingestion against a real endpoint | **Not run** | Tests use an injected fake fetch. No network ingestion has been performed |
| Public JSON API | Reported | `/api/health` → 200 locally; 401 without worker token; shapes asserted in the workstream |
| Feeds and social cards | Verified (HTTP) | `/robots.txt`, `/rss.xml`, `/sitemap.xml`, `/og/default.svg` → 200 with correct content types |
| Security headers / CSP | Verified (code + HTTP) | Set in `src/index.ts` middleware; CSP allows `'unsafe-inline'` scripts because JSON-LD is inline |
| Local backup and restore | Verified | `VACUUM INTO .data/backup-check.db`, reopened read-only: 49 products, 193 specs, schema version 1 |
| Type check | Verified | `bun run typecheck` exit 0 |
| Test suite | Verified | `bun test`: 59 pass, 0 fail, 151 assertions, 4 files |
| Worker build | Verified | `bun run build`: `dist/worker.js` 493.6 kb + `dist/manifest.json` |
| Workerd / D1 runtime behaviour | **Unverified** | Not deployed. D1-specific SQL behaviour, cold starts and binding semantics untested |
| Visual design in a browser | **Unverified** | No browser or screenshot was used. CSS, layout and contrast are unconfirmed. Only HTTP status and markup were checked |
| Accessibility with assistive technology | **Unverified** | Skip link, labels, table wrappers and focus styles are implemented; no screen-reader or automated audit was run |
| Real reviews, benchmarks, lab results | Deferred | Requires licensed sources, editorial work and physical testing |
| Payments, advertising, newsletters | Deferred | Settings flags only; no provider integrated and none may be activated without owner approval |
| Media uploads to R2 | Partial | Media table and admin listing exist; no upload path. `FILES` binding optional and unused |

## 2. Data state

The local database `.data/rottenpotato.db` is currently in **demo-seeded** state. Tables without an `is_demo` column (users, sources, categories, specs, pricing, claims) are cleaned by id prefix or left untouched by the non-demo seed:

| Table | Total | Demo |
| --- | --- | --- |
| products | 49 | 6 |
| companies | 33 | 2 |
| categories | 13 | 0 |
| sources | 23 | 3 (no `is_demo` column; demo sources use ids beginning `src_demo-fixture-`) |
| reviews | 14 | 14 |
| benchmarks | 12 | 12 |
| claim_checks | 10 | 0 |
| score_snapshots | 6 | 6 |
| articles | 4 | 4 |
| community_reviews | 11 | 11 |
| experiments | 4 | 2 |
| users | 3 | 0 (demo accounts use ids beginning `usr_demo_`) |
| product_specs | 193 | n/a |
| pricing_history | 14 | 0 |

Demo scores are only produced by the real engine over fixture evidence: one demo GPU is rated at 74.5, one demo mini PC at 69.6, the rest provisional.

Run `bun run db:seed` to return to the honest production state: 43 products, zero reviews, zero scores, zero articles.

## 3. Known defects and risks

**Resolved after the independent verification pass (2026-12-12):**

- Demo companies leaked on `/companies`, `/rot-index`, `/search`, `/company/:demo` and in product alternatives while `DEMO_MODE=0`. Fixed in `src/lib/repo.ts` (`listCompanies`, `getCompany`, `getProductBundle`, `searchAll` now filter `is_demo`). Re-checked with curl: 0 fixture strings, demo company and product pages return 404.
- `/compare` treated a GPU and a single-board computer as related because they share the `hardware` parent, and indexed the page. Fixed in `src/routes/compare.ts`: only same category or same scoring profile is related; everything else is mixed and `noindex`.
- No seeded source could actually run: the registry used non-adapter `kind` values and base API endpoints. Fixed in `data/sources.ts` (4 repos/packages and one RSS feed with adapter-ready kinds and endpoints; the GitHub and npm sources are enabled for metadata only) and `scripts/seed.ts` now honours the `enabled` flag.
- The local dev server intercepted any `.txt`/`.xml`/`.svg` path as a static file and returned 404 for feeds and OG cards. Fixed in `scripts/dev.ts` (falls through to the app when the file is absent, and sends `cache-control: no-store` for static files).
- The dev server read `PORT`, which some shells export, and collided with another process. It now uses `RP_PORT` (default 8787).
- The brand name and tagline from admin settings were not used by the page shell. `src/index.ts` now loads `site.name`/`site.tagline` (60s cache) and `src/views/layout.ts` renders them, falling back to `src/lib/site.ts`.

1. **Demo accounts have no `is_demo` column.** They are identified by the `usr_demo_` id prefix and removed by a non-demo seed run; login is impossible because the stored hash is a non-password string. A future migration should add `is_demo` to `users` so exclusion is structural, not by convention.
2. **Rate limiting is per isolate.** `rateLimit()` in `src/lib/auth.ts` uses an in-memory map: it resets on cold start and is not shared between isolates. Adequate for basic abuse control on a free tier; replace with Durable Objects or KV before serious traffic.
3. **Search is `LIKE`-based**, not FTS5. Correct but not ranked. Fine at hundreds of records; revisit at thousands.
4. **CSP allows `'unsafe-inline'` for scripts** because JSON-LD blocks are inline. Consider nonces before launch.
5. **No email delivery.** Password reset, verification and newsletter do not exist; no email provider is integrated.
6. **No media upload path.** The library lists records only.
7. **Demo products share the catalogue tables.** Every public query filters `is_demo = 0` and product/article/lab/company/search/alternative routes additionally 404 demo rows when demo mode is off. Verified by curl for products, articles, experiments, companies, Rot Index, search and alternatives; the guarantee still depends on that filter being kept in new queries (add a test when a new list query is introduced).
8. **Ingestion has never touched the network here.** Adapters are written to public APIs but only exercised with a fake fetch.
9. **Legal drafts are drafts.** Privacy and terms pages are written to be specific and honest but are not legal advice and have not been reviewed.
10. **Brand and domain clearance is unresolved.** The name, mascot rights and `therottenpotato.com` are unverified. Nothing depends on the domain at runtime: the name and tagline are configurable in `src/lib/site.ts` and the settings table.

## 4. Unresolved decisions

| Decision | Why it matters | Default taken |
| --- | --- | --- |
| Final brand name and domain | Rebranding after launch costs search equity | Keep branding configurable; do not buy the domain |
| Hosting provider | Freebuff Sites is the intended path; portability matters | Hono + D1 + static assets; Worker bundle is provider-neutral |
| Which sources to enable | Copyright, terms and robots compliance | All sources disabled; only `link_only`, `api_terms`, `permitted`, `rss_ok` can be fetched |
| Whether to publish AI-assisted articles | Editorial credibility | `ai_assisted` flag renders a disclosure; human approval required by default |
| Whether community reviews require accounts | Anti-abuse vs friction | Accounts required |
| Legal review scope | Privacy, terms, review aggregation, marketing claims | Drafts only, clearly labelled |
| Monetisation | Independence guarantees | Infrastructure only, all switches off |

## 5. Next steps in dependency order

1. Owner account + `SESSION_SECRET` + `SITE_ORIGIN`; smoke-test admin in a browser.
2. Visual and accessibility review of every page at mobile, tablet and desktop widths; fix what the review finds.
3. Add real evidence: enable one permitted source, run a dry run, then a live ingestion, triage the queue, accept the first independent reviews.
4. Author the first three editorial pieces through the CMS, including a correction example.
5. Run the first Potato Labs experiment and record it with its method and raw artifacts.
6. Legal review of privacy, terms, editorial policy and advertising rules.
7. Decide deployment and domain purchase; deploy to preview, then production.
8. Add structural demo exclusion for users and an automated test that asserts zero demo rows in production views.
9. Replace in-memory rate limiting before opening registration publicly.

## 6. How to re-check this document

```bash
bun run verify
bun run build
bun run db:seed            # production state: 43 products, no reviews
DEMO_MODE=0 bun run dev    # then check /products and a demo slug returns 404
bun run db:seed:demo       # demo state for layout review
```
