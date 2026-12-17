# Project state

**Date:** 2026-12-17
**Version:** 0.8.0 (The First Harvest)
**Environment:** Freebuff Sites preview published and audited; production not deployed. No domain. No legal sign-off. Pushed to GitHub branch `release/0.8.0` on 17 December 2026.

This file is the persistent record of what is done, how it was checked, and what remains. Status labels are strict:

- **Verified** — checked by running it in this workspace (test, HTTP request, build, query, browser session, live fetch).
- **Reported** — checked by the workstream that built it, not re-run independently.
- **Unverified** — implemented but not executed end to end.
- **Demo only** — exists only as isolated fixture data.
- **Deferred** — not built.

## 0. Visual, content-authenticity and production-readiness audit (17 December 2026)

Full report: `docs/CONTENT_AUTHENTICITY_AUDIT_2026-12-17.md`. Preview deploy `audit-visuals-preview-20261217b` (deployment `0a95012f-c896-4aad-9dab-1094c507453a`, 10:46:02Z). Production untouched.

| Item | Status | Evidence |
| --- | --- | --- |
| Live preview content and database | **Verified** | Hosted preview seeded from the re-exported public seed: 64 products, 54 accepted reviews, 171 snapshots, 88 score verifications, 4 experiments (2 completed, 2 planned), 17 benchmark rows, 44 published articles, 12 approved product media, 0 demo rows, 0 mock records. |
| Missing visuals fixed | **Verified** | Added BEN3 experiment record and linked 5 orphaned benchmark rows (page was 404, now 200 with chart, table, conditions, artifacts); chart thumbnails on `/labs` and home; charts on both completed experiment pages; new data-driven chart `ben3-labs-benchmarks-2026.svg`; 6 evidence figures embedded in the BEN3 review article with credit/licence/source; new original explainer diagram hero `potato-labs-runner-flow.svg`; relative links replace preview-origin links. |
| Authenticity corrections | **Verified** | 43 articles' default AI disclosure changed from a human-edit claim to "AI-assisted research, drafting and source checks."; `evaluation_scope = 'labs_tested'` set for BEN3 and CyberGeek Nano L1 with "Preliminary only" and "Tested by Potato Labs on the bench." on product pages; 17 benchmark attachment paths repo-relative; stale demo-fixture wording removed from `/reviews`, `/labs` and `/labs/how-it-works`; machine count now groups by hardware identity ("2 products on 1 machine"). |
| Live browser and asset verification | **Verified** | Static crawl 220/220 pages 200, 51/51 assets 200, 823 image tags, 0 missing alt. Headless Chrome 22 routes × desktop 1440 px and mobile 390 px (44 renders): 0 broken images, 0 HTTP errors, 0 console errors, 0 page overflow. Charts, figures, photos, placeholders and product record illustrations viewed in screenshots (`.data/audit/shots/`). |
| Media provenance | **Verified** | 12 approved product photos for 12 of 64 products; 52 products without photos (6 scored hardware show the placeholder; software/services use labelled record illustrations). Openverse/Wikimedia search found no exact-model photos and nothing was approved. `docs/MEDIA_PROVENANCE.md`, `ASSET_MANIFEST.md`. |
| Bootstrap, queries and free tier | **Verified** | Bootstrap fast path preserved; first request applies bundle once when seed digest changes; warm query counts 2–18 per page; hosted quota inspected (1,490 monthly requests used, 15,053.83 ms monthly CPU used, 2.26 MB D1). No paid service or second host. |
| Checks | **Verified** | `bun run verify` **315 pass / 0 fail / 4,110 assertions / 22 files**; `audit:content` exit 0, 0 failures, 4 warnings; `scores:audit` PASS, 0 failures, 1 warning (unrated BEN3/CyberGeek have no snapshot by design); `sync:check` exit 0; `secrets:check` PASS; asset SVG check 45 files, 0 failures; `bun run build` writes `dist/worker.js` (SHA-256 `5f90a588866de5233c39cf453443f9630adb2cfd6e263aa4acd0a653e5207c0e`). |
| Git and deployment sync | **Verified** | All website changes, docs, public review media and lab results committed on `release/0.8.0` and pushed to https://github.com/GoryGrey/therottenpotato; rebuild from the committed tree matches the deployed worker hash; local staging folder `reviews/` stays git-ignored. |
| Remaining gaps | **Open** | 52 products lack photos; 32 of 44 articles use typographic covers; 4 review source URLs return bot-block 403; 2 planned experiments unrun; 17 benchmark rows preliminary on one machine; newsletter paused; character voice narration and review-video replacement are owner actions; no screen-reader/non-Chromium pass. |

## 0. The First Harvest (15 December 2026, v0.8.0)

| Item | Status | Evidence |
| --- | --- | --- |
| Freebuff Sites preview | **Verified** | Published preview `https://therottenpotato-dg702w-preview.freebuff.site`; preview D1 seeded with 63 products, 43 published articles, 54 accepted reviews, 171 snapshots, 88 score verifications, 12 benchmarks and 12 approved media. Production `https://therottenpotato-dg702w.freebuff.site` is not deployed/published; `therottenpotato.freebuff.page` returns 404. `docs/FREEBUFF_SITES.md` |
| Hosted content sync | **Verified (local workerd)** | Authenticated `POST /api/content-sync/apply`, `POST /api/content-sync/rollback`, `GET /api/content-sync/status`; bearer token fails closed, rate limited and `no-store`. Public-table allowlist only; private tables untouched; no deletes; before-images and publication history; media hashes verified. Local demo: 882 unchanged, then 1 article update, then rollback restored 1. `docs/CONTENT_SYNC.md` |
| Preview bootstrap | **Verified** | Bundled public seed + published-media manifest applied idempotently on first preview request (`AUTO_APPLY_PUBLIC_SEED=1`). Preview home, product, Labs, article and signed-out admin redirect checked through an external reader. |
| Software/service visuals | **Verified (tests; not visually reviewed)** | 37 software/service/model records use category-specific CSS/HTML record illustrations (terminal, service-node, model-layer) labelled as illustrations; no fake product imagery. `src/lib/product-visual.test.ts` |
| PotatoBench 1.1.0 | **Verified (runner tests/build)** | Storage cache-policy and write-sync options, Linux `posix_fadvise` cache drop, per-write `sync_data`, counter fix; 3 Rust tests pass. Existing 12 results remain `labs-1.0.0` preliminary evidence; no new measurements claimed. `docs/POTATO_LABS_METHODOLOGY.md`, `docs/LOCAL_AI_BENCHMARKS.md` |
| Security | **Verified** | Redirect-hop validation (`fetchWithSafeRedirects`), esbuild 0.28.2 (`bun audit`: 0 vulnerabilities), content-sync auth/rate limit, newsletter collection gated off without a provider, local QA owner and sessions removed. Remaining: CSP `'unsafe-inline'`, per-isolate rate limiting, no hosted admin account, no root licence. `docs/SECURITY_AUDIT.md` |
| Checks | **Verified** | `bun run typecheck` exit 0; `bun test` **306 pass / 0 fail / 4,035 assertions / 20 files**; `bun run build` writes `dist/worker.js` + `site.manifest.json`; content audit 0 failures/4 warnings; SpudScore audit PASS (1 warning: `cybergeek-nano-l1` has no snapshot); fresh DB reconstruction + browser smoke PASS (24 routes); secret scan PASS; backup + restore drill PASS. |
| GitHub release | **Prepared, not pushed** | Audit in `docs/GITHUB_RELEASE_AUDIT_080.md`; remote is public and empty; owner approval required. Current tree sanitises the benchmark machine label and removes withdrawn AI renders; history still contains them. |
| Launch status | **NO-GO for public launch** | Preview only. Production, domain, GitHub push, email provider, legal review and owner approvals remain. |

## 0. The Road to Launch (15 December 2026, v0.7.0)

Everything below is local on branch `release/0.7.0`. Nothing was deployed, pushed, bought, registered as a permanent task, sent by email or contacted. Full evidence is in `docs/RELEASE_REPORT_070.md` and the topic reports.

| Item | Status | Evidence |
| --- | --- | --- |
| Git checkpoint and repository hygiene | **Verified** | v0.6.0 checkpoint commit `9bd6b9e` tagged `v0.6.0`; `origin` set to https://github.com/GoryGrey/therottenpotato.git (not pushed); `.gitignore` blocks `.data/`, `.freebuff/`, `.cloud-attachments/`, env/keys/logs; secret scan of 394 public-safe paths PASS (340 text files); database backup `.data/backups/` + restore drill PASS |
| Editorial review of all 41 published articles | **Verified** | Every cited URL checked by three reviewer groups; 27 keep (copy-desk corrections applied), 14 rewritten, 0 unpublished; 46 corrections; 153 source checks (145 verified, 6 partial, 2 read-only DB checks). Ledger: `docs/EDITORIAL_REVIEW_070.md`, records `data/editorial-review/v0.7.0/reviews/` |
| Reusable editorial quality gate | **Verified** | `src/lib/editorial-gate.ts` `editorial-gate-1.0.0` (11 tests). Enforced in `scripts/publish-article.ts`, the admin article form (`angle` field, gate on publish) and `scripts/audit-content.ts`. Automated/AI drafts need named fact-checker + reviewer + review note. All 41 reviewed bodies re-published through the gate (0 failures) |
| Potato Labs real results | **Verified (single machine, preliminary)** | 12 measured tests on CyberGeek L1 imported from raw logs (`data/labs/results/cybergeek-l1-2026-12-15.json`, 8 raw logs committed under `data/labs/results/raw/cybergeek-l1-2026-12-15/` with a `.gitignore` exception, `-text` attribute and SHA-256 match); 29 test definitions; 3 experiments (1 completed + 2 planned); runner `labs/bench-runner/` (Rust std only); all 12 rows `preliminary`; 2 original lab articles published |
| First Potato Labs articles | **Verified** | `potato-labs-cybergeek-l1-first-benchmarks` (original chart hero `public/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg`, CC BY 4.0) and `potato-labs-portable-runner-method-and-limits`; published total 43; gate PASS |
| Product imagery | **Verified** | 12 of 63 products have approved provenanced photos (was 10): added RTX 5070 and Framework Laptop 13 (both CC0 Wikimedia Commons, visually checked). 51 placeholders; 37 software/service records with no appropriate photo. `docs/MEDIA_IMAGE_COVERAGE_070.md` |
| SpudScore integrity | **Verified** | `scripts/audit-spudscore.ts` PASS 0 failures, 1 warning (new unrated product has no snapshot yet): 63/63 reproduce, 15/15 scored verified ok, 54/54 review provenance live, 47/47 normalization, 0 duplicate URLs, COI/version exclusions correct, 12 benchmarks in no score. `docs/SPUDSCORE_AUDIT_070.md`; 31 scoring tests |
| Public experience, SEO, accessibility, performance | **Verified (automated/headless)** | 29 routes unique title/description/canonical, structured data, robots.txt, cleaned sitemap, richer RSS; axe-core 4.10.2: 0 violations across 15 pages × 2 widths after fixes; 60 layout checks at 390/768/1440 px: 0 overflow; self-hosted fonts (no third-party requests); desktop LCP max 264 ms, CLS 0, TBT 31 ms (unthrottled local headless). `docs/PUBLIC_EXPERIENCE_AND_A11Y.md` |
| Newsroom automation and attention dashboard | **Verified** | `src/lib/newsroom-attention.ts` + `scripts/newsroom-attention.ts`; `/admin/newsroom` shows "Needs attention" + "Editorial topic selection" over real rows; daemon heartbeat in `settings`; quality-first drafting (21-day max age); temporary Windows task `RottenPotatoQATest-*` registered, started (last result 0), then removed and confirmed absent; permanent task NOT registered; `docs/CLOUDFLARE_AUTOMATION.md` added |
| Get the Dirt. newsletter readiness | **Verified (delivery blocked)** | Provider boundary `newsletter-provider-1.0.0`: sending fails closed unless explicitly enabled with provider/approver/from/postal; sandbox adapter never calls network; branded HTML + text template; studio sandboxed preview; delivery eligibility = 0 confirmed subscribers. HTTP flow re-verified on a DB copy (consent, duplicate, unsubscribe, admin, compose, preview, no send route). Provider pricing documented (Resend primary). 38 newsletter tests. `docs/NEWSLETTER.md` |
| Manufacturer outreach workflow | **Verified** | Private table `outreach_prospects` (`migrations/0006_outreach.sql`), editor-only `/admin/outreach` studio, status transitions, audit rows, 4 segment templates with claim linter and safe placeholders, 19 tests; HTTP drill 21/21 checks on a temp DB copy. No contact data seeded; no sending. `docs/MANUFACTURER_OUTREACH.md` |
| Security audit | **Verified (automated)** | 8 issues fixed (2 moderate, 6 low) with 24 regression tests (`src/lib/security.test.ts`): SSRF guards, 2 MiB body limit, cookie handling, same-origin redirects, security headers/`no-store`, invisible-char stripping, media path validation, hash verify fail-closed. 1 moderate dev-only esbuild advisory open; 3 low accepted risks (CSP inline scripts, per-isolate rate limit, redirect following). `docs/SECURITY_AUDIT.md` |
| Production deployment and costs | **Verified (config/docs only)** | Dev/staging/prod separation (`wrangler.staging.jsonc`, `wrangler.production.jsonc`, `.env.example`); runtime guard wired into `src/index.ts`; `scripts/launch-check.ts` and `scripts/deploy-check.ts`; verified pricing 15 Dec 2026; estimated ~$0.93/mo at 1k–10k visitors, ~$0.93–$25.93 at 100k, ~$25.04–$25.93 at 1M. `docs/PRODUCTION_DEPLOYMENT.md`, `docs/OPERATING_COSTS.md`, `docs/LAUNCH_CHECKLIST.md`. Nothing deployed/bought |
| CI and repository reconstruction | **Verified** | `.github/workflows/ci.yml` (verify + security jobs, no credentials); `scripts/export-public-seed.ts` / `import-public-seed.ts` / `init-fresh-db.ts` / `smoke.ts` / `check-secrets.ts`; `data/seed/public-content.json` excludes private tables; clean-room copy reconstruction (394 files): install, typecheck, **292 tests pass**, build, fresh DB, audit 0 failures/4 warnings, smoke 24 routes + Chrome render. `docs/CI_AND_RELEASE.md` |
| Checks | **Verified** | `bun run typecheck` exit 0; `bun test` 292 pass / 0 fail / 3,898 assertions / 18 files; `bun run build` writes `dist/worker.js`; `bun run audit:content` exit 0, 0 failures, 4 warnings; `scripts/audit-spudscore.ts` pass; `scripts/verify-scores.ts` dry run all ok; 24 public routes 200; admin routes 303 when signed out |
| Screenshots | **Verified (headless Chrome, desktop and mobile)** | `.data/shots/v7-{home,reviews,product,article,labs,experiment,series,newsletter,mediakit,manufacturers}-{d,m}.png`: 10 at 1440 px, 10 at 390 px. Viewed: home desktop/mobile (resized), product, article, labs, experiment, reviews desktop |
| Launch status | **NO-GO for public launch** | Local release candidate ready; blocked on owner approval for GitHub push, deployment/domain, email provider, legal review, permanent scheduler and removal of the local test owner account |

Remaining gaps: 51 placeholders; no email provider; no registered task; single-machine preliminary benchmarks (no power/thermal/AI/other two machines); no deployment/domain/legal sign-off; no screen-reader/manual accessibility or non-Chromium browser testing; one moderate dev-only esbuild advisory; local test owner account; 4 audit warnings (1 price without date, 21 release dates missing, 7 reviews unscored, 3 deliberate http links); `.data` QA evidence is not committed (only summaries, seed, raw lab logs and review records are).

## 0. Build a Publication Worth Visiting (15 December 2026, v0.6.0)

Everything below is local. Nothing was deployed, no domain was bought, no paid service was activated, no manufacturer was contacted and no Windows scheduled task was registered.

| Item | Status | Evidence |
| --- | --- | --- |
| Seven legacy pages in the public design | **Verified** | `/privacy`, `/terms`, `/accessibility`, `/data-sources`, `/contact`, `/media-kit`, `/manufacturers` served by `src/preview/ref/legal.ts`; each returns HTTP 200 with the official slogan and no retired copy |
| Seven editorial series live | **Verified** | `src/lib/series.ts` registry: What the Spud?!, Straight Outta GitHub, Cheap Shit That Works, Corporate Compost, The Potato Patch, Worth a Damn?, The Weekend Fry-Up. `/series`, `/series/:slug`, `/what-the-spud` all 200; every series has at least one published story (5/3/3/3/3/2/1, 20 series-tagged + 21 untagged = 41 published). No empty series page is listed |
| Published editorial | **Verified** | 41 published (was 5), all `voice_status = passed` on `voice-1.0.0`; divisions Daily Rot 19, Fresh Spuds 15, Deep Fried 7; 11 draft, 1 in review, 14 archived |
| Original homepage imagery | **Verified** | Fresh out of the fryer lead plus three image cards use nine published heroes: two provenanced product photos (Raspberry Pi 5, Pi Zero 2 W) and seven original SVGs (6 diagrams, 1 chart) in `public/img/editorial/diagrams/` and `charts/`. Each SVG is labelled original on the page, credit `The Rotten Potato`, licence `CC BY 4.0` |
| Homepage series feature | **Verified** | `src/preview/ref/home.ts` features one active series per day (`?series=slug` overrides), links every series, shows article heroes and "What moved on the scoreboard" from stored `score_updated_at` (no page-view tracking exists) |
| Catalogue and review expansion | **Verified** | 62 real products (was 43), 45 companies (31), 22 categories (13), 54 accepted reviews (48), 47 with a comparable score (41); 5 rated, 10 provisional, 47 unrated; 10 approved product media, 52 honest placeholders. Evidence: `docs/CATALOG_EXPANSION.md` |
| All 15 scored products verified | **Verified** | Newest `score_verifications` row is `ok` for each of the 5 rated and 10 provisional products (Pi 5 90.2; RX 9070 XT, Ryzen 7 9800X3D and ChatGPT Plus 90.0 provisional; RTX 4070 Super 85.3; Mac mini M4 84.6; RTX 4070 series unchanged) |
| Specialized discovery | **Verified** | 14 beats, 49 discovery sources (39 feeds + 10 GitHub search queries), 68 monitored sources in `news_sources` (65 enabled, 3 disabled with reasons); 1,485 `news_items` stored with `beat`/`relevance`; `docs/DISCOVERY.md` |
| Live research automation | **Verified** | `bun run scripts/research-daemon.ts --live --cycles 1 --budget 150000 --steps newsroom,discovery,drafts,reviews,scores,catalog,health,summary` exit 0 on 2026-12-15. Newsroom 68 found / 18 new; discovery 461 found / 1 new stored; drafts 8 prepared; reviews 0 new candidates; scores verified; catalog ok; summary report `.data/logs/reports/daily-2026-12-15.md` (`docs/AUTOMATION_SCHEDULING.md`) |
| Repeat execution is idempotent | **Verified** | Second live cycle (`newsroom,discovery,scores,health,summary`) exit 0: newsroom 68 found / 0 new / 68 duplicate; discovery 461 found / 0 new / 155 duplicate / 305 stale / 1 off-topic; stored 0; `news_items` stayed 1,485; published stayed 41; scores unchanged (`.data/logs/live-cycle-060-repeat.log`) |
| Get the Dirt. newsletter foundation | **Verified (delivery blocked)** | Over HTTP against the dev server: signup page 200; subscribe 303 and stored `subscribed` with `consent_version newsletter-consent-1.0.0`, consent time and source; repeat subscribe 303 with still one row; unsubscribe page 200 with the address masked; unsubscribe POST 303 and row `unsubscribed` with timestamp; owner login 303; `/admin/newsletter` 200 with the list; compose week 303, creating one draft issue from 40 articles, 0 reviews and 15 score updates (preview 200); public `/newsletter/issues` does not list the draft. Test subscriber and temporary owner were removed afterwards; the draft issue remains for owner preview. **No email provider exists, so nothing can be sent** (`docs/NEWSLETTER.md`) |
| Manufacturer and media-kit pages | **Verified** | `/manufacturers` and `/media-kit` return 200 in the public design; `/manufacturers` states no relationship, loan or press credential exists; `/media-kit` lists the real asset library and refuses endorsement use |
| Potato Labs framework | **Verified (zero results)** | `src/lib/labs.ts` procedure `labs-1.0.0`: 7 categories, 25 defined tests, environment schema, import validation and provenance rules; `/labs`, `/labs/how-it-works`, `/labs/:slug` 200; 2 planned experiments, 0 benchmarks, 0 lab measurements. Blank templates only in `data/labs/` (`docs/POTATO_LABS.md`) |
| Audience retention | **Verified** | Series pages with "Other series" chips, article "More in <series>", related reading, share links, newsletter signup band in every footer and on every article, RSS link in `<head>`, sitemap including `/series`, `/series/:slug`, `/what-the-spud` and `/newsletter` |
| Integrity safeguards | **Verified** | `scripts/audit-content.ts` extended for series, article hero provenance and files, approved-media provenance, newsletter consent, discovery registry/relevance/duplicates, daemon heartbeat and lab verification: **0 failures, 4 warnings**. 180 tests pass, `tsc --noEmit` clean, `dist/worker.js` builds. Brand scan still passes: no retired slogan or banned phrase in public templates |
| Mobile layout | **Verified** | At 390 px in headless Chromium, `/`, `/series`, `/series/what-the-spud`, `/article/forge-rust-compiler-backend-without-llvm`, `/newsletter`, `/newsletter/issues`, `/media-kit`, `/manufacturers`, `/labs`, `/privacy`, `/data-sources`, `/reviews`, `/daily-rot` all report scroll width 390 and no element wider than the viewport |
| Screenshots | **Verified (Chromium, desktop and mobile)** | `.data/shots/v6-*`: home, series index, What the Spud?!, article, newsletter, media kit, manufacturers, labs at 1440 px; home, series index, What the Spud?!, article, newsletter, media kit, manufacturers, labs at 390 px |
| Scheduled task | **Deferred** | `scripts/install-task.ps1` updated to the full step list but **not run**; the owner's machine was not changed |
| Email delivery | **Blocked** | No provider connected, no sending domain, no paid service. Issues stay `draft`; the public archive says nothing has gone out |
| Deployment and domain | **Deferred** | Owner approval not given; local only |

Defects found and fixed in this pass:

1. The daemon summary read `COUNT(*)` under the wrong column alias after the new catalogue tables were added, so the daily report printed dashes. Fixed in `scripts/research-daemon.ts` (`one()` + first value).
2. The content audit flagged `https://github.com/localhosthermit/crdesk` as a placeholder host because it matched `localhost` anywhere in the URL. Placeholder detection now parses the hostname and only matches real localhost, loopback, `.test` and example hosts.
3. Long source URLs widened the mobile layout on article pages to 432 px. `.rp-article__body` and `.rp-prose` now wrap long links (`overflow-wrap: anywhere`).
4. `.rp-section` set the shorthand `padding: 3.4rem 0` (and `2.4rem 0` on mobile), erasing the horizontal padding of any element using `.rp-wrap rp-section`. It now sets only top and bottom padding, so inner pages keep side padding at 390 px.
5. A base `.rp-ico` size rule was missing, so un-sized inline icons (series chips, labs flask) rendered at their intrinsic size. Fixed in `public/css/ref.css`.

Remaining gaps: 52 of 62 products still lack a licensable photo; the newsletter has no delivery provider; no scheduled task is registered; no Potato Labs benchmarks exist; no deployment or domain; the three `http://` links (Orange Pi 5 and two duskos.org pages) are deliberate because HTTPS fails there; 4 audit warnings remain (`products.price_without_verification_date` 1, `products.missing_release_date` 20, `reviews.accepted_without_numeric_score` 7, `links.not_https` 3); accessibility was checked by markup and layout, not by a screen reader; browser checks used headless Chromium only.

## 0. Brand voice and editorial identity (14 December 2026, v0.5.0)

| Item | Status | Evidence |
| --- | --- | --- |
| Official slogan and statement | **Verified** | `src/lib/brand.ts`; hero reads "Your favorite tech company's least favorite website.", supporting statement from the brief |
| Retired slogan gone | **Verified** | no live occurrence in public templates, OG image, brand SVGs, seed defaults or the `site.tagline` setting; `src/lib/brand.test.ts` enforces it |
| Voice specifications | **Verified** | `docs/BRAND_VOICE.md`, `docs/EDITORIAL_STYLE_GUIDE.md`, `docs/MASCOT_PERSONALITY.md` |
| Central language library | **Verified** | `LANG` with tone levels and variants; `pick()` is deterministic per seed |
| Verdict labels | **Verified** | `verdictFor()` on ranked bands; 1,001 one-decimal scores each match exactly one band (tested) |
| Public copy rewritten | **Verified** | home, reviews, divisions, product, compare, search, 404, community, makers, footer, about, advertise, editorial policy, corrections |
| What the Spud?! | **Verified (empty)** | `/what-the-spud` with an honest empty state; no qualifying sourced story was found |
| Newsroom voice stage | **Verified** | `src/lib/editorial-voice.ts` voice-1.0.0 with 12 stages and validators; publish gate refuses failing drafts |
| Articles rewritten | **Verified** | 2 originals rewritten, 3 new sourced articles published, 12 weak drafts archived, 4 left in the queue |
| Review expansion | **Verified** | sitemap discovery added; 48 accepted reviews, 41 scored; 6 provisional products |
| Media expansion | **Verified** | 6 approved images, 37 placeholders; Commons API tool added; no access control bypassed |
| Scheduled worker | **Verified (dry run only)** | `scripts/research-daemon.ts` ran 3 cycles with heartbeat and logs; no Task Scheduler job registered |
| Tests | **Verified** | 126 pass, 0 fail (was 93); typecheck clean |
| Deployment | **Deferred** | No deploy, no domain, no paid service |

## 0. Operational readiness (14 December 2026, v0.4.0)

The approved design is now the public site. The platform has acquired real product photography, a newsroom that reads real feeds, a review harvest and a studio. Nothing is deployed.

| Item | Status | Evidence |
| --- | --- | --- |
| Approved design on canonical routes | **Verified** | `/`, `/reviews`, `/product/:slug`, `/compare`, `/category/:slug`, `/article/:slug`, `/community`, `/search`, `/daily-rot`, `/deep-fried`, `/fresh-spuds`, `/labs`, `/companies`, `/company/:slug` all served by `src/preview/ref`, mounted first in `src/index.ts` |
| Legacy index routes | **Verified** | `/products`, `/categories`, `/couch-potatoes`, `/rot-index` return 301 to a canonical page; `/preview` is 404 |
| Authentic product photography | **Verified** | 5 of 43 real products have an approved, licence-checked photograph (Pi 5, Pi Zero 2 W, Mac mini M4, Arc B580, RTX 4090), acquired through Openverse and visually checked before approval. The other 38 keep the placeholder |
| Media acquisition pipeline | **Verified** | `scripts/acquire-media.ts` read licences from the Openverse API, rejected NC/ND, wrong variants, group photos and video frames, downloaded 22.9 MB and optimised to WebP; `scripts/approve-media.ts` recorded the reviewer and note |
| Demonstration isolation | **Verified** | `scripts/purge-demo.ts` removed every fixture; demo data now lives in `.data/demo.db` via `bun run db:seed:demo`. Content audit: 0 hard failures (was 2) |
| Newsroom | **Verified** | `scripts/newsroom.ts --run --live` fetched 19 sources, stored 282 items, rejected 2 duplicates, built 12 cited drafts; a second cycle found 2 new items and 280 duplicates |
| Review harvest | **Verified** | `scripts/harvest-reviews.ts` accepted 5 real publisher scores (39 reviews, 32 with a comparable score); `scripts/verify-scores.ts --fix` recomputed every real score, newest verification row for all 8 scored products is `ok` |
| Studio | **Verified** | `/admin/newsroom`, `/admin/reviews`, `/admin/health`, `/admin/media` return 200 for an owner; screenshots taken at 1440 px |
| Published editorial | **Verified** | 2 sourced articles published locally from edited research drafts; 10 drafts and 4 in-review items remain, 2 raw drafts archived as superseded |
| Mobile layout | **Verified** | No horizontal overflow at 390 px on home, reviews, search, compare and the product page after the grid-track fix |
| Test suite | **Verified** | 93 pass, 0 fail; typecheck clean; `dist/worker.js` builds |
| Deployment | **Deferred** | Owner approval not given; no domain, no paid service, no public deploy |

## 0.1 Brand and media pass (14 December 2026, v0.3.0)

| Item | Status | Evidence |
| --- | --- | --- |
| Approved mascot library | **Verified** | Five poses imported from the owner's files, alpha checked, derivatives built, `public/img/brand/mascot/manifest.json` written |
| Mascot in the public preview | **Verified** | Rendered in the homepage hero, editorial lead, community band and unrated/poor score states; screenshots at 1440 and 390 px |
| Typography system | **Verified** | Archivo italic display + Inter body; typecheck and browser render checked |
| Generated product imagery removed | **Verified** | `public/img/preview/` leaves the served tree; content audit reports 0 files used as product imagery (was 7) |
| Verified-media placeholder | **Verified** | Every one of the 49 product records renders the "No verified image" placeholder because no approved media row exists |
| `product_media` provenance | **Verified** | Table applied at runtime; admin library returns HTTP 200 with empty states; approve/reject/primary/dedup exercised in a throwaway database by the workstream |
| Discovery job | **Verified** | `scripts/discover-media.ts` dry run respected robots.txt and recorded nothing |
| Content audit | **Verified** | `scripts/audit-content.ts`: 2 hard failures (both demo-isolation), 9 warnings |
| Live routes unchanged | **Verified** | `/` and the production page routes are untouched; the work sits at `/preview/ref` |
| Approved product photography | **Deferred** | No licensed manufacturer media exists; all 49 products show the placeholder |
| Admin uploads | **Deferred** | Requires the R2 `FILES` binding, which is not configured |

## 1. Phase II outcome

The platform stopped being an empty catalogue. It now holds real review evidence, computes five rated products, runs a repeatable research cycle, and prepares source-cited drafts for a human editor. Nothing is deployed and nothing is published.

| Subsystem | Status | Evidence |
| --- | --- | --- |
| Schema v2 (34 tables) | Verified | 30 tables in `migrations/0001_init.sql`, 3 in `0002_phase2.sql`, plus `editorial_drafts` created by `ensureEditorialSchema()`. `ensurePhase2Schema()` applies additive ALTERs idempotently; local database reports schema version 2 |
| SpudScore engine v1.1.0 | Verified | 27 scoring tests; full suite 93 pass. Rated products recomputed from stored reviews with the published formula |
| Real review evidence | Verified | `data/evidence/reviews.ts`: 34 real reviews across 14 products. Imported with `scripts/import-evidence.ts`; database confirms 34 non-demo accepted reviews and 22 distinct source records |
| First evidence-backed ratings | Verified | 5 rated, 3 provisional, 35 unrated (table in section 3). Recomputation reproduced the printed numbers after a second run with no new inserts |
| Research engine (6 adapters) | Verified | GitHub releases, npm, RSS, Hugging Face, arXiv and HTTPS JSON adapters; 28 ingestion/scheduler tests |
| Live ingestion | Verified | `github-ollama-releases`: 25 items, 25 linked versions on cycle 1; cycle 2 returned `304 Not Modified`, 0 items, 0 versions, no duplicates. `product_versions` = 25, `ingestion_items` = 25 |
| Scheduling and retries | Verified (local) | `--due`/`--sweep` honour `next_run_at`; a second immediate sweep reported the next three sources due. Backoff 1h/4h/12h/24h covered by tests. **No cron exists on the host** (section 5) |
| Editorial automation | Verified | Generators create cited drafts; CLI run produced release drafts, a brief and a comparison. Browser: `/admin/queue` → “Release drafts” created drafts and redirected with a result. Second run skipped duplicates. 15 editorial tests |
| Editorial queue UI | Verified (Chromium) | Signed in as owner, queue rendered, generation action executed. No other browser interaction was tested |
| Admin auth and RBAC in a browser | Verified (Chromium) | Login → account → `/admin/queue` 200; unauthenticated `/admin/queue` → 303. Member/admin 403 paths were verified by HTTP tests, not by a second browser account |
| Workerd + D1 runtime | Verified | `wrangler dev` under Node: route matrix (home, catalogue, product, search, compare, methodology, labs, Rot Index, feeds, OG card, API), D1 persistence, login/logout, CSRF, origin checks, demo isolation. Two production-blocking defects fixed (section 6) |
| Backup and restore | Verified | `scripts/backup.ts` produced a 503,808-byte backup; `restore-check.ts` restored it, matched SHA-256, passed integrity check and matched all 30 tables’ row counts |
| Homepage and product record visuals | Verified (Chromium, desktop) | Screenshots at 1440 px of `/`, a rated product record and `/admin/queue`. Mobile widths, tablet widths and assistive technology remain unchecked |
| Test suite | Verified | `bun test`: 93 pass, 0 fail, 274 assertions, 5 files |
| Type check and bundle | Verified | `tsc --noEmit` clean; `bun run build` writes `dist/worker.js` + `dist/manifest.json` |
| Auth, community, admin CRUD | Reported | Exercised against a live server by the workstreams that built them; not re-run in this pass. Browser coverage is limited to the owner login and the queue |
| Accessibility with assistive technology | **Unverified** | Skip link, labels, table wrappers and focus styles exist; no screen-reader or automated audit has been run |
| Real product photography | Deferred | No licensed imagery exists. All editorial images are original illustrations |
| Published articles | None | 4 machine-prepared drafts are `in_review`; the only published articles are demonstration fixtures |
| Laboratory testing | Deferred | 2 planned experiments with method and no results. No physical unit has been tested |
| Payments, advertising, newsletter, media uploads | Deferred | Settings flags only; no provider integrated; no upload path |

## 2. Data state

`.data/rottenpotato.db` currently holds the real records plus the demonstration fixtures. Real and demo data share tables, separated by `is_demo`.

| Table | Total | Real | Demo |
| --- | --- | --- | --- |
| products | 49 | 43 | 6 |
| companies | 33 | 31 | 2 |
| categories | 13 | 13 | 0 |
| sources | 47 | 44 | 3 (id prefix `src_demo-fixture-`) |
| reviews | 48 | 34 accepted | 14 |
| score snapshots | 34 | 28 | 6 |
| articles | 8 | 4 in review | 4 published |
| community reviews | 11 | 0 | 11 |
| experiments | 4 | 2 planned | 2 with results |
| product_versions | 25 | 25 | 0 |
| ingestion_items / jobs | 25 / 3 | real | 0 |
| claim checks | 10 | 10 (all `insufficient_evidence`) | 0 |
| users | 4 | 1 local owner (test account) | 3 |
| product specs / pricing rows | 193 / 14 | real launch data | 0 |

Demo scores are produced by the real engine over fixture evidence. A non-demo seed removes every demo row; the guarantee depends on `is_demo` filters in each query.

## 3. Evidence ledger (real, as computed on 2026-12-12)

| Product | SpudScore | Status | Confidence | Scored reviews | Note |
| --- | --- | --- | --- | --- | --- |
| Raspberry Pi 5 (8GB) | 94.2 | rated | moderate | 3 | PCMag, Pocket-lint, XDA |
| ChatGPT Plus | 90.0 | provisional | low | 1 | CNET only |
| NVIDIA GeForce RTX 4070 Super | 84.2 | rated | high | 4 | Reviewer-led score |
| Apple Mac mini (M4) | 83.7 | rated | high | 4 | Reviewer-led score |
| Beelink SER8 | 82.4 | provisional | low | 2 | One review excluded: supplied sample |
| Intel Arc B580 | 81.3 | rated | moderate | 3 | One PCMag review excluded: supplied sample |
| Claude Pro | 70.0 | provisional | low | 1 | PCMag only |
| NVIDIA GeForce RTX 4060 | 67.3 | rated | moderate | 3 | TechSpot, KitGuru, PCGamesN |
| Raspberry Pi Zero 2 W | — | unrated | low | 0 counted | 4 reviews from 2021: three scored, all outside the 48-month window, plus one unscored |
| Orange Pi 5 | — | unrated | low | 0 counted | 1 scored review of the 16GB board (version mismatch) plus an unscored Phoronix review |
| Claude Code, GitHub Copilot, Cursor, Ollama | — | unrated | low | 0 | Independent coverage exists but publishes no numeric score |

35 real products remain unrated because two or more independent scored reviews do not exist. The engine shows that state rather than filling it.

## 4. Implemented but not verified end to end

- **Ingestion of editorial sources.** Eleven RSS/Atom feeds and 15 metadata endpoints were probed for reachability, but only the GitHub release source has been run consecutively in this pass. RSS items have not been reviewed by an editor.
- **Editorial publishing after approval.** Drafts can be generated and the article editor accepts them, but no draft has been approved through the full publish path in this pass.
- **Score recalculation at scale.** Eight products were recalculated; the bulk endpoint exists and is untested above that volume.
- **Scheduled operation.** `next_run_at` is honoured, but there is no scheduler process running anywhere.
- **Mobile and tablet layouts.** Not reviewed visually in this pass, on public or admin pages. The CSS has breakpoints, but no small-width screenshot was taken.
- **Accessibility.** Not audited with a browser tool or a screen reader.

## 5. Scheduling reality (important)

There is no cron on Cloudflare Workers and none in Freebuff Sites. Nothing runs on a timer inside the product. A sweep must be triggered:

- locally with `bun run scripts/worker.ts --sweep --live`, or
- externally by a scheduler on the owner’s machine or a free CI cron job calling `POST /api/ingest/sweep` with `Authorization: Bearer $INGEST_TOKEN`.

The API route is rate limited and dry-run by default. A missed sweep is not a failure state: due sources stay due.

## 6. Defects found and fixed in this phase

1. **Production-blocking:** `PRAGMA foreign_keys = ON;` inside `D1Database.exec()` made D1 reject the whole schema (`D1_EXEC_ERROR … incomplete input`). Removed from `SCHEMA_SQL`; D1 enforces foreign keys itself and the Bun shim sets the pragma on connect.
2. **Production-blocking:** D1 `exec()` also failed on the multi-statement schema. `ensureSchema` now splits the schema and runs statements individually. Without both fixes, every route returned HTTP 500 under workerd while the Bun server looked healthy.
3. The dev server intercepted `.txt/.xml/.svg` paths before the app and returned 404 for feeds; fixed earlier and re-confirmed.
4. Release drafts were generated for every backfilled historical version; the generator now keeps the two newest per product per run.
5. Demo companies and unscored demo companies leaked into `/companies`, `/rot-index`, `/search` and alternatives with demo mode off; fixed in `src/lib/repo.ts` and re-verified.
6. **Cursor ordering (audit follow-up).** The ETag/Last-Modified cursor was saved before the items were stored, so a failed write could hide a release permanently. It now advances only after all items and versions commit (`src/lib/ingest.ts`).
7. **Duplicate queue growth (audit follow-up).** Every re-sweep appended a `'duplicate'` row per item. Duplicates now update the existing row, keeping one row per discovered item.
8. **Draft text quality (audit follow-up).** Markdown link syntax and bare URLs leaked into generated sentences. The cleaner now keeps link labels, drops URLs, and ends excerpts at a sentence boundary (`src/lib/editorial.ts`).
9. **Draft ordering (audit follow-up).** A backfill inserts many rows in one second, so drafts were generated for the oldest releases. Candidates are ordered by recorded release date, newest first; current drafts are Ollama 0.40.22 and 0.40.21.

## 7. Known defects and risks

1. **No licensed product photography.** All 49 product records show the branded "No verified image" placeholder. The generated product renders are withdrawn and quarantined; the only expressive artwork in use is the owner-approved mascot set.
2. **No scheduler.** See section 5. Research is manual or externally triggered.
3. **Rate limiting is per isolate** (`rateLimit()` in `src/lib/auth.ts`): resets on cold start, not shared. Fine for an early site; replace with Durable Objects or KV before open registration.
4. **Thin evidence is the norm.** 35 products are unrated, 3 are provisional on a single review, and only 5 are rated. No product has a community or lab channel score, so every rated overall is reviewer-led.
5. **Drafts are template-generated, not model-written.** They are accurate and cited but formulaic; a comparison draft repeats stored launch MSRP rather than current retail.
6. **Review evidence ages.** The 48-month window keeps 2023 hardware reviews, but a 2023 score on a product that has since received a revision needs re-checking. Reviews must be re-verified before an editorial claim rests on them.
7. **Version matching is string-based.** `version_note` text is matched for mismatch phrases; a review of another variant that does not say so can slip through.
8. **CSP allows `'unsafe-inline'` scripts** because JSON-LD blocks are inline.
9. **Search is `LIKE`-based**, not FTS5. Correct, unranked, fine at this size.
10. **No email delivery and no media upload path.** Password reset, verification, newsletter and R2 uploads do not exist.
11. **Workers Free CPU limit.** 10 ms CPU per invocation; the schema bootstrap runs once per isolate. Local wall-clock timings do not measure CPU, so this must be checked in Workers Analytics before launch.
12. **Legal drafts are drafts.** Publisher excerpt use, privacy and terms need review.
13. **Brand and domain clearance is unresolved.** No trademark search has been done.

## 8. Unresolved decisions

| Decision | Why it matters | Default taken |
| --- | --- | --- |
| Final brand name and domain | Rebranding after launch costs search equity | Configurable in settings; domain not bought |
| Research trigger | No cron exists | Local worker or external cron calling the sweep endpoint |
| Whether to keep `'unsafe-inline'` in CSP | Security hardening | Kept for now because JSON-LD is inline |
| Which editorial sources to enable | Copyright, terms, robots compliance | Seven syndicated feeds and several metadata APIs registered; only metadata sources are enabled by default |
| Publisher excerpt policy | Legal exposure | Quote ≤20 words, link out, no republication; needs legal review |
| Illustration approval | Brand consistency | Mascot artwork approved and integrated; generated product renders withdrawn |
| Automated publication | Editorial credibility | Not supported; human approval required |
| Monetisation | Independence guarantees | Infrastructure only, all switches off |

## 9. Next steps in dependency order

1. Approve the preview for promotion, then move `/preview/ref` onto the public routes. Obtain licensed manufacturer media for the products that need it most.
2. Legal review of publisher excerpt use, privacy, terms, editorial policy and brand clearance.
3. Choose and document a research trigger; run a first week of daily sweeps and triage the queue.
4. Approve the four drafts through the editor, checking every citation, and publish the first real articles.
5. Refresh old review evidence (Pi 5, 4060, 4070 Super, Zero 2 W) and record re-verification dates.
6. Add a second evidence channel: either run the first Potato Labs experiment or collect approved community ratings, so a rated overall is not always reviewer-led.
7. Browser and accessibility review at 360/768/1024/1440 px for every public page.
8. Add monitoring (uptime, error tracking), then decide deployment and domain.

## 10. How to re-check this document

```bash
bun run verify
DB_PATH=.data/rottenpotato.db bun -e '
const {Database}=require("bun:sqlite");const d=new Database(process.env.DB_PATH,{readonly:true});
console.log(d.query("SELECT score_status, COUNT(*) n FROM products WHERE is_demo=0 GROUP BY 1").all());
console.log(d.query("SELECT COUNT(*) n FROM reviews WHERE is_demo=0 AND status=\"accepted\"").get());
'
bun run scripts/worker.ts --list
bun run scripts/worker.ts --due
bun run scripts/generate-drafts.ts --kind releases --dry-run
bun run scripts/backup.ts --label check && bun run scripts/restore-check.ts
DEMO_MODE=0 bun run dev    # a demo slug must return 404
```
