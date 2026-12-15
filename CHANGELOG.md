# Changelog

All notable changes to this project are documented here. The format follows Keep a Changelog. This project uses semantic versioning once it has a public release; until then, minor versions mark milestones.

## [0.8.0] — 2026-12-15

**The First Harvest.** Freebuff Sites now hosts a published preview, public content can be synchronised and rolled back safely, Freebuff is documented as the operational newsroom, software/service records get honest visuals, and the remaining practical security and release checks are closed. Production is not deployed and nothing is pushed to GitHub.

### Added

- **Freebuff Sites preview** at `https://therottenpotato-dg702w-preview.freebuff.site` with a preview D1 database, five preview secrets, and the bundled public snapshot applied idempotently on first request. Production environment exists but is not deployed/published; `therottenpotato.freebuff.page` is not active. Verified allowances and deploy/rollback steps are in `docs/FREEBUFF_SITES.md`.
- **Authenticated content sync** (`src/lib/content-sync.ts`, `src/routes/content-sync.ts`, `scripts/sync-hosted.ts`): stable IDs, incremental upserts, duplicate prevention, public-table allowlist, no deletes, score and media verification, publication history, before-image rollback, sync logs and private-table protection. CLI: `sync:check`, `sync:hosted`, `sync:status`, `sync:rollback`. `docs/CONTENT_SYNC.md`.
- **Bundled preview seed** (`src/lib/bundled-seed.ts`, `data/seed/public-media-manifest.json`): the public seed and actual published-media digests ship with the Worker so a preview can seed itself when the owner's network cannot reach the host. Score-verification rows are now public evidence in the seed.
- **Newsroom operating procedure**: `docs/NEWSROOM_OPERATIONS.md` and `prompts/DAILY_NEWSROOM.md`, `WEEKLY_NEWSROOM.md`, `PRODUCT_RESEARCH.md`, `POTATO_LABS.md`; Freebuff is the owner-initiated newsroom, with no arbitrary publication quotas.
- **Software/service record visuals**: 37 software/service/model records use category-specific CSS/HTML illustrations (terminal, service-node, model-layer) labelled as illustrations; no fake commercial imagery.
- **PotatoBench 1.1.0**: storage cache-policy and write-sync options, Linux cache drop, per-write sync, counter fix, portable local-AI benchmark plan and instructions for the owner's other machines. Existing 12 results remain preliminary `labs-1.0.0` evidence.

### Changed

- `bun run build` now writes root `site.manifest.json` for Freebuff Sites; deploy checks and docs use it.
- Newsletter public collection is disabled when no provider is configured: the page says signup is paused and `POST /newsletter/subscribe` returns 503 without storing an address.
- `esbuild` upgraded to 0.28.2; `bun audit` reports 0 vulnerabilities.
- Local QA owner `owner@example.invalid` and its sessions removed from `.data/rottenpotato.db`.

### Fixed

- **Redirect validation:** server-side fetches use `fetchWithSafeRedirects`, validating every redirect hop and blocking private/loopback/downgrade targets.
- **D1/workerd schema bootstrap:** `ensurePhase2Schema` no longer sends multi-statement SQL through `db.exec`; it uses individual prepared statements.
- **Preview media verification:** asset checks use the site origin rather than an arbitrary host, and compare published WebP bytes against the media manifest.
- **Fresh-database SpudScore audit:** score-verification evidence is included in the public seed and importer, so a clean reconstruction passes.

### Security

- Content sync fails closed without a token, uses constant-time comparison, rate limiting and `no-store`; private tables are never written.
- Withdrawn AI product renders removed from the current tree (they remain in Git history); benchmark machine label sanitised in the current tree.
- Secret scan PASS; backup + restore drill PASS; fresh DB content audit 0 failures/4 warnings; SpudScore audit PASS with one warning.

### Checks

- `bun run typecheck` exit 0; `bun test` **306 pass / 0 fail / 4,035 assertions / 20 files**; `bun run build` exit 0; `bun audit` 0 vulnerabilities; browser smoke 24 routes PASS.

## [0.7.0] — 2026-12-15

**The Road to Launch.** Every published article is reviewed against its sources, a reusable editorial gate blocks unreviewed automated drafts, Potato Labs has its first real measured results, and the repository, security, accessibility, automation, outreach, newsletter, deployment and CI foundations are ready for owner review. Still not deployed; email delivery is still blocked; nothing was pushed to GitHub.

### Added

- **Git checkpoints.** `v0.6.0` checkpoint commit (`9bd6b9e`) tagged `v0.6.0`, official remote `origin` configured (not pushed), development on `release/0.7.0`; `.gitignore` tightened. Database backups in `.data/backups/` with restore drill.
- **Editorial quality gate** (`src/lib/editorial-gate.ts`, `editorial-gate-1.0.0`, 11 tests): structure, minimum substance, source requirements, repetition, clickbait, placeholder/scaffold detection, hands-on claim ban and human sign-off rules. Automated/AI-assisted drafts require a named fact-checker, a named reviewing editor and a review note. Wired into `scripts/publish-article.ts`, the admin article editor and `scripts/audit-content.ts`; the admin form gained an editorial angle field.
- **Editorial review of all 41 published articles** (`docs/EDITORIAL_REVIEW_070.md`, `data/editorial-review/v0.7.0/`): 27 keep (copy-desk corrections applied), 14 rewritten, 0 unpublished; 46 corrections, 153 source checks (145 verified, 6 partial, 2 DB checks). All 41 bodies were re-published through the gated CLI. `docs/EDITORIAL_STANDARDS.md` added.
- **Potato Labs real results** (`data/labs/results/cybergeek-l1-2026-12-15.json`, raw logs under `data/labs/results/raw/`): 12 measured tests on the verified CyberGeek L1 (AMD Ryzen 7 5700U, 32 GB DDR4-3200, Windows 11 Pro, ADATA LEGEND 700 GOLD NVMe) — STREAM-style Copy 12.718 GB/s and Triad 15.952 GB/s, pointer-chase latency 112.446 ns, SHA-256 275.909 MB/s single-thread / 1370.055 MB/s 16 threads, gzip 74.680 MB/s compress / 218.404 MB/s decompress, clean Rust build 4.139 s, storage 5353.126 MB/s cached read / 35.219 MB/s fresh-file write / 144,963 read IOPS / 138,577 write IOPS. All 12 rows are `preliminary` (single machine, not reproduced). The 8 raw logs are versioned in `data/labs/results/raw/cybergeek-l1-2026-12-15/` (`.gitignore` carries an exception for them).
- **Portable benchmark runner** (`labs/bench-runner/`): dependency-free Rust (std only), subcommands `mem`, `latency`, `sha256`, `storage`, `info`, plus `run-all.sh` / `run-all.ps1`, README. Four new test definitions in `src/lib/labs.ts`: `cpu.sha256_single_mb_s`, `cpu.sha256_multi_mb_s`, `software.gzip_compress_mbs`, `software.gzip_decompress_mbs` (29 tests total). New catalogue product `cybergeek-nano-l1` (63 products, 46 companies) and completed experiment `cybergeek-l1-platform-baseline-2026-12`.
- **First original Potato Labs articles**: `potato-labs-cybergeek-l1-first-benchmarks` (with original SVG chart `public/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg`) and `potato-labs-portable-runner-method-and-limits` — published count 41 → 43. `docs/POTATO_LABS_METHODOLOGY.md` added.
- **More authentic product imagery**: 12 of 63 products now have approved provenanced photos (was 10); added CC0 Wikimedia Commons photos for NVIDIA GeForce RTX 5070 (Striker9498) and Framework Laptop 13 (Junaruga). 51 products keep the honest placeholder; 37 are software/service records where no photo is appropriate. `docs/MEDIA_IMAGE_COVERAGE_070.md`.
- **SpudScore audit** (`docs/SPUDSCORE_AUDIT_070.md`, `scripts/audit-spudscore.ts`): all 63 products reproduce from stored evidence, all 15 scored products verified `ok`, 54/54 accepted reviews have complete provenance and live URLs, 47/47 numeric scores normalise, 0 duplicate URLs, 2 COI reviews and 1 version-mismatch review excluded, all 12 benchmarks `preliminary` and in no score. 4 new scoring regression tests (31 total in `spudscore.test.ts`).
- **Public experience, SEO, accessibility, performance** (`docs/PUBLIC_EXPERIENCE_AND_A11Y.md`): homepage editorial hierarchy, series links, "On the bench" experiments strip; article breadcrumbs/transparency block, product cards, Potato Labs links; product page "Why this score", score history, counted/not-counted labels, real source links, maker links; updated media kit/manufacturer/legal copy; unique titles/descriptions/canonicals on 29 routes, Open Graph/Twitter tags, Organization/WebSite/NewsArticle/Product/BreadcrumbList/CollectionPage JSON-LD (`src/preview/ref/seo.ts`), robots.txt, cleaned sitemap, richer RSS; accessibility fixes with axe-core 4.10.2 showing 0 violations across 15 pages × 2 widths after fixes, 60 layout checks at 390/768/1440 px with 0 overflow; self-hosted Archivo/Inter WOFF2 fonts (removed Google Fonts requests). Local headless LCP max desktop 264 ms, CLS 0, TBT 31 ms; mobile home LCP 668 ms.
- **Operational newsroom attention** (`src/lib/newsroom-attention.ts`, `scripts/newsroom-attention.ts`): real attention queues (drafts by voice/fact-check/source issues, failing/stale sources, failed jobs, score verification problems, review candidates, stale leads, daemon heartbeat), editorial topic selection and research packets; `/admin/newsroom` renders "Needs attention" and "Editorial topic selection"; daemon heartbeat saved in `settings` and mirrored in the daily report; quality-first drafting (21-day max age). Temporary Windows task registration was tested end-to-end (last result 0) and removed; permanent task not registered. `docs/CLOUDFLARE_AUTOMATION.md` added.
- **Get the Dirt. provider boundary** (`src/lib/newsletter-provider.ts`, 20 tests): fail-closed sending (requires `NEWSLETTER_SEND_ENABLED=1`, provider, approver, real From address, plus API key/postal address for Resend); sandbox adapter never touches the network; branded HTML + plain-text email template with mobile layout, escaping and unsubscribe placeholder; studio sandboxed iframe preview; delivery eligibility counts. No send route exists. Verified provider pricing/costs for Resend, Brevo, Buttondown, MailerLite, Amazon SES and Cloudflare Email Service documented in `docs/NEWSLETTER.md`; delivery remains blocked.
- **Manufacturer outreach workflow** (`src/lib/outreach.ts`, `src/routes/admin-outreach.ts`, `src/views/admin-outreach.ts`, `data/outreach-templates.ts`, `outreach_prospects` table + `migrations/0006_outreach.sql`, `docs/MANUFACTURER_OUTREACH.md`): private editor-only `/admin/outreach` studio with interviews, status transitions, audit rows, follow-up counts, template preview and claim linter; four segment templates. No sending, no seeded contact data. 19 tests.
- **Production deployment and costs** (`docs/PRODUCTION_DEPLOYMENT.md`, `docs/OPERATING_COSTS.md`, `docs/LAUNCH_CHECKLIST.md`, `wrangler.staging.jsonc`, `wrangler.production.jsonc`, `.env.example`, `scripts/launch-check.ts`, `scripts/deploy-check.ts`): environment separation with placeholder IDs, runtime config guard in `src/lib/env.ts` (refuses demo mode, weak secrets, non-HTTPS/placeholder origins in staging/production; wired into `src/index.ts`), verified Cloudflare/D1/R2/registrar/email pricing dated 15 December 2026, cost model at 1k/10k/100k/1M monthly visitors, owner launch guide. No deploy, domain, DNS or paid service created.
- **CI and release engineering** (`.github/workflows/ci.yml`, `docs/CI_AND_RELEASE.md`, `scripts/export-public-seed.ts`, `scripts/import-public-seed.ts`, `scripts/init-fresh-db.ts`, `scripts/smoke.ts`, `scripts/check-secrets.ts`, `data/seed/public-content.json`): public-safe seed with private tables excluded, idempotent import, clean-install reconstruction proof, workflow for typecheck/tests/build/audit/smoke and security checks. `src/lib/public-seed.test.ts`, `src/lib/env.test.ts`.

### Changed

- Security hardening: SSRF host/URL guards (`src/lib/security.ts`), 2 MiB request body limit, safe cookie parsing, same-origin redirect checks, COOP/CORP/HSTS/`no-store` headers, invisible-character stripping, media storage-key validation, fail-closed password-hash verify. `docs/SECURITY_AUDIT.md` (8 issues fixed, 1 dev-only advisory open, 3 accepted risks; 24 regression tests).
- CSP no longer allows Google Fonts origins (fonts are self-hosted).
- Version `0.7.0`; new npm script aliases for seed export/import, fresh DB init, SpudScore audit, secret scan, smoke test, launch/deploy checks.
- Public catalogue media: 12 approved media, 51 placeholders; 12 product image files under `public/media/products/`.

### Fixed

- Published articles with duplicated leading `#` headings or CRLF endings cleaned across all 41 reviewed bodies.
- Factual corrections across 14 rewritten and 27 copy-desk articles: BRCMAX test board chip + firmware blob limitation; SWUpdate advisory severities/types; RTX 4060 MSRP vs current price and unverified quote; ChatGPT Plus provisional rule and misquote; Retros Deck unsupported toolchain claim; OpenKumite v0.9.2 status; MNT open-hardware caveat; plus minor copy-desk corrections (`docs/EDITORIAL_REVIEW_070.md`).
- `scripts/smoke.ts` type error resolved; admin publish form now records editorial angle and enforces the editorial gate.

### Verified

- `bun run typecheck` exit 0; `bun test` **292 pass, 0 fail** (18 files, 3,898 assertions); `bun run build` writes `dist/worker.js`; `bun run audit:content` exit 0 with **0 failures, 4 warnings**; fresh reconstructed DB from `data/seed/public-content.json` matches 63 products / 54 reviews / 43 articles / 12 media / 12 benchmarks / 3 experiments and audits with 0 failures.
- Public route check on the final dev server (127.0.0.1:8788): 24 public routes return 200; `/admin`, `/admin/outreach`, `/admin/newsroom` return 303 to login. Final screenshots `.data/shots/v7-*.png` (10 desktop + 10 mobile).
- Database backup + restore drill at the v0.6.0 checkpoint and again for the v0.7.0 candidate (`.data/backups/`).

### Known gaps and blockers

- **Not pushed** to GitHub (public repository approval gate). Nothing committed for 0.7.0 until the local release commit; no tag pushed.
- **No email delivery provider**: newsletter sends are blocked, no provider account/API key/domain; no confirmed double opt-in route; 0 subscribers.
- **No permanent scheduled task registered**; local newsroom heartbeat empty until the owner runs the daemon or installs the task.
- **51 of 63 products** still use the honest placeholder; 37 are software/service records without a meaningful photo.
- **No deployment, domain, DNS or legal sign-off**; owner actions listed in `docs/LAUNCH_CHECKLIST.md`.
- **Single-machine preliminary lab results**: no second-machine reproduction, no power/thermal/local-AI benchmarks, storage figures carry cache-warm/flush caveats.
- **Accessibility**: automated axe-core clean on tested pages; no screen-reader/manual keyboard audit; browser checks used headless Chrome only; no real-device or Firefox/Safari testing.
- **Dependency advisory**: `bun audit` reports one moderate dev-only `esbuild <= 0.24.2` advisory through `wrangler`; owner may bump dev dependencies.
- **Local dev database contains one local test owner account** (`owner@example.invalid`); it is excluded from the public seed and flagged by `scripts/launch-check.ts`; remove before production.
- 4 audit warnings remain: 1 price without verification date, 21 products without release date, 7 accepted reviews without a numeric score, 3 deliberate `http://` links (Orange Pi 5, two duskos.org pages).

## [0.6.0] — 2026-12-15

**Build a Publication Worth Visiting.** The seven legacy pages move into the public design, seven series and 41 published stories go live locally, the homepage gains provenanced imagery and a rotating series feature, and the catalogue, discovery, automation, newsletter and lab framework expand. Not deployed; newsletter delivery is blocked; zero lab benchmarks.

### Added

- `src/lib/series.ts` and `src/preview/ref/series.ts`: registry of seven editorial series (`what-the-spud`, `straight-outta-github`, `cheap-shit-that-works`, `corporate-compost`, `the-potato-patch`, `worth-a-damn`, `the-weekend-fry-up`), `/series`, `/series/:slug` and the `/what-the-spud` alias. Every listed series has published stories.
- 36 new sourced, voice-passed articles (41 published in total): Daily Rot 19, Fresh Spuds 15, Deep Fried 7; series counts 5/3/3/3/3/2/1 for the seven series plus 21 untagged. Source drafts in `.data/articles/`.
- `src/preview/ref/legal.ts`: `/privacy`, `/terms`, `/accessibility`, `/data-sources`, `/contact`, `/media-kit` and `/manufacturers` in the public design; independent manufacturer and media-kit copy that promises no coverage or endorsement.
- `src/lib/newsletter.ts`, `src/preview/ref/newsletter.ts`, `src/routes/admin-newsletter.ts`, `src/views/admin-newsletter.ts`, `scripts/newsletter.ts`, `docs/NEWSLETTER.md`: "Get the Dirt." subscriber list with explicit consent record, unsubscribe tokens, weekly issue composer, studio list/issues/edit/preview and public archive (published issues only). 18 tests.
- `src/lib/labs.ts`, `src/lib/labs-import.ts`, `scripts/import-lab-results.ts`, `scripts/labs-export-env.ts`, `src/preview/ref/labs.ts`, `data/labs/`, `docs/POTATO_LABS.md`: 7 categories, 25 defined tests, procedure `labs-1.0.0`, import validation, blank environment sheet and blank templates. Zero measurements. 18 tests.
- `src/lib/discovery.ts`, `scripts/discover.ts`, `scripts/seed-discovery-sources.ts`, `docs/DISCOVERY.md`: 14 specialized beats and 49 discovery sources (39 feeds + 10 GitHub search queries), stored as `news_items.beat`/`relevance`. 18 tests.
- `scripts/add-products.ts`, `docs/CATALOG_EXPANSION.md`: catalogue grows to 62 products, 45 companies, 22 categories, 54 accepted reviews (47 scored), 10 approved product media.
- Article heroes: `public/img/editorial/diagrams/*.svg` (6 original diagrams) and `public/img/editorial/charts/kernel-fixes-2026.svg` (1 original chart), plus two provenanced product photos; 9 published articles now have heroes.
- Homepage (`src/preview/ref/home.ts`): lead and three image cards from published article heroes, customer-facing "Fresh out of the fryer", rotating daily series feature, "Recently published", "What moved on the scoreboard" from stored `score_updated_at`, WebSite JSON-LD.
- Article pages (`src/preview/ref/pages.ts`): canonical, Open Graph/Twitter, NewsArticle JSON-LD, series kicker, newsletter CTA, "More in <series>", related reading, share links.
- Footer newsletter signup band (`src/preview/ref/layout.ts`), Newsletter item in the admin navigation, `/newsletter` and `/series` in the sitemap, RSS alternate link and canonical/OG/JSON-LD support in the ref layout.
- Daemon steps `discovery`, `drafts`, `catalog`; `scores` runs `verify-scores --fix` in live mode; daily summary report at `.data/logs/reports/daily-YYYY-MM-DD.md`; `research:report`, `research:daemon:live`, `discover*`, `newsletter*`, `labs*` and `catalog:add` scripts.

### Changed

- Content audit extended to series, article hero provenance and file existence, approved-media provenance, newsletter consent, discovery registry/relevance/duplicates, daemon heartbeat and lab verification; placeholder-host check now parses the hostname instead of matching `localhost` in a path.
- `scripts/publish-article.ts` gained `--series` and `--series-order`; `scripts/install-task.ps1` lists the full daemon steps (still not registered).
- `src/lib/article-media.ts` accepts original `diagram`, `chart` and `illustration` heroes without a source URL.
- `.rp-section` sets only vertical padding so `.rp-wrap rp-section` keeps its horizontal padding; long article and prose URLs wrap at 390 px; base `.rp-ico` size restored.
- Product and review positions: 5 rated (Pi 5 90.2, RTX 4070 Super 85.3, Mac mini M4 84.6, Arc B580 80.9, RTX 4060 69.7), 10 provisional (RX 9070 XT, Ryzen 7 9800X3D and ChatGPT Plus at 90.0; Beelink SER8 82.4; RTX 5090 and Hetzner Cloud 80.0; RX 7600 79.4; Arc B570 and Claude Pro 70.0; RTX 5070 65.6), 47 unrated. All 15 scored products verified `ok`.
- 180 tests pass (was 126); typecheck clean; `dist/worker.js` builds; audit 0 failures, 4 warnings.

### Fixed

- Daemon daily summary now counts products, scores, reviews, articles, news items, benchmarks and subscribers correctly (the `COUNT(*)` alias bug returned dashes).
- Audit false positive on GitHub paths containing `localhost`.
- Mobile article width (432 px → 390 px) from long source URLs.
- Icon sizing in series chips and fine print, and horizontal padding on inner pages at mobile widths.

### Known gaps

- 52 of 62 products have no approved image and use the honest placeholder.
- No email provider: newsletter signup, consent, unsubscribe and draft composition work; delivery does not.
- No Windows scheduled task registered; no deployment or domain.
- Zero Potato Labs benchmarks; two planned experiments only.
- No new review candidates in the live cycle; no new benchmark evidence.

## [0.5.0] — 2026-12-14

The publication gets a voice of its own, and the editorial pipeline learns to apply it. Not deployed.

### Added

- `docs/BRAND_VOICE.md`, `docs/EDITORIAL_STYLE_GUIDE.md`, `docs/MASCOT_PERSONALITY.md`: the authoritative voice, craft and character specifications.
- `src/lib/brand.ts`: official identity, tone levels, ~40-slot language library with variants, SpudScore verdict bands, and the voice linter used by tests and the newsroom.
- `src/lib/brand.test.ts`: 14 checks, including one verdict band for each of 1,001 one-decimal scores and a scan that fails if a banned phrase or the retired slogan returns.
- `src/lib/editorial-voice.ts` (`voice-1.0.0`): the 12-stage workflow, division guidance, angle selection, style-only refinement and validators for invented quotes, unsupported figures, hands-on claims and dropped sources. 20 new tests.
- `/what-the-spud`: the What the Spud?! series page, backed by `articles.series` (`src/lib/series.ts`), with an honest empty state.
- `/about`, `/advertise`, `/editorial-policy`, `/corrections` in the public design, with the independence policy written down.
- `scripts/research-daemon.ts`: owner-machine worker with lock file, retry with backoff, JSONL logs, heartbeat and bounded cycles.
- `scripts/install-task.ps1` (not run) and `docs/AUTOMATION_SCHEDULING.md`.
- `scripts/acquire-commons.ts`: Wikimedia Commons acquisition with licence, creator and page recorded.

### Changed

- Official slogan is now "Your favorite tech company's least favorite website." The previous slogan is retired from the site, OG image, brand SVGs, seed defaults and the settings row.
- Homepage hero, section headings, empty states, buttons, footer, 404 and search copy rewritten in the brand voice. Verdict labels appear next to every score.
- Product pages show the verdict, its line and its status; unrated products show "Still in the Dirt" and no number.
- Reviews: sitemap discovery added; 39 → 48 accepted reviews, 32 → 41 scored, rated/provisional/unrated 5/3/35 → 5/6/32.
- Media: 5 → 6 approved photographs; 38 → 37 placeholders.
- Editorial: the two original articles rewritten; three new sourced articles published; 12 weak drafts archived with reasons.
- Studio shows angle, voice status, fact-check status, scheduling health and publication history.
- Typecheck clean; 126 tests pass (was 93).

### Fixed

- Article bodies no longer repeat their own title as a heading or restate the standfirst in the first paragraph.
- A lead story with no provenanced image no longer renders an empty picture frame.
- Removed every claim that the site runs its own benchmarks; the bench is empty and the copy says so.
- Two headlines claimed more than their articles supported; both were rewritten.
- Bare URLs in article bodies are autolinked, so citations are clickable.
- Publishing no longer erases `angle_note`; the write uses `COALESCE`.
- Verdict ranges print 80–89.9 / 90–100 instead of overlapping at the boundary.
- Score colours and the legacy score labels derive from the one verdict table.
- The media row that named the owner as the visual reviewer now names the assistant who checked it.
- `pick()` rotates variants by day, so the approved lines actually appear.
- Byline no longer repeats the role when it is part of the author name.

## [0.4.0] — 2026-12-14

The approved design becomes the canonical local site, and the platform starts operating on real data: authentic photography, a live newsroom, a review harvest and an editorial studio. Not deployed.

### Added

**Authentic product media**
- `scripts/acquire-media.ts`: Openverse (Creative Commons) acquisition with machine-read licence, creator, landing page and dimensions. Rejects NC/ND licences, wrong variants (Ti, laptop, Pro), group photographs, packaging and video frames.
- `scripts/approve-media.ts`: records the reviewer and the visual check, refuses approval when provenance checks fail, writes an audit row.
- Five approved photographs: Raspberry Pi 5 (CC BY 4.0), Pi Zero 2 W (CC BY-SA 4.0), Mac mini M4 (CC BY-SA 4.0), Arc B580 (CC0), RTX 4090 (CC BY-SA 4.0).

**Newsroom**
- `src/lib/newsroom.ts`, `scripts/newsroom.ts`, `migrations/0004_newsroom.sql`: 19 real sources (RSS, Atom, arXiv), dependency-free parser, URL and title deduplication, product matching, division choice, cross-referencing and cited draft creation.
- `docs/NEWSROOM.md`.

**Review aggregation**
- `src/lib/review-harvest.ts`, `scripts/harvest-reviews.ts`, `scripts/verify-scores.ts`, `migrations/0005_review_harvest.sql`: robots-aware page fetch, JSON-LD rating extraction, score normalisation, candidate queue, acceptance gate, and evidence verification for every stored score.
- `docs/REVIEW_AGGREGATION.md`.

**Editorial studio**
- `/admin/newsroom`, `/admin/reviews`, `/admin/health` with source health, research runs, editorial queue, score verification verdicts, storage use, broken media and audit history.
- `docs/STUDIO.md`.
- `scripts/publish-article.ts`: publishing gate (https sources cited in the body, minimum length, revision and audit rows) and `scripts/purge-demo.ts`.

**Editorial imagery**
- Article hero fields with kind, credit, source and licence (`src/lib/article-media.ts`). A factual article with no provenanced image gets a typographic cover, not a mascot.

**Content**
- Two sourced articles published locally: VRAMShare cross-vendor memory sharing and Solidigm's 2.5 Tb PLC NAND.

### Changed

- The approved design serves the canonical routes. `/products`, `/categories`, `/couch-potatoes` and `/rot-index` redirect; `/companies` and `/company/:slug` are rebuilt in the public design.
- Demo fixtures seed into `.data/demo.db` by default and are purged from the working database.
- Demonstration articles are drafts and demonstration products are unrated, in every database.

### Fixed

- Product page horizontal overflow at 390 px: single-column grids now cap their track at `minmax(0, 1fr)`.
- Product hero photographs no longer letterbox inside a fixed aspect box.
- Article pages without an image show a typographic division cover.

## [0.3.0] — 2026-12-14

Brand and media pass on the reference-led public design. Still preview only: the live public routes are unchanged and nothing is deployed.

### Added

**Approved mascot artwork**
- Five owner-supplied mascot poses (`thumbs-down`, `close-up`, `arms-crossed`, `hood-up`, `standing`) preserved byte-for-byte under `public/img/brand/mascot/source/`, with trimmed WebP derivatives at 1000/640/480 px and 900 px press PNGs.
- `scripts/build-mascot-assets.py`: validates genuine alpha, trims, resizes without stretching and writes `public/img/brand/mascot/manifest.json` (sources, SHA-256, dimensions, alt text, intended use).
- Mascot in the homepage hero, editorial lead, community band, unrated/poor SpudScore states and the "no verified image" product placeholder.

**Product media provenance**
- `product_media` table (schema v3) with source, organisation, licence, attribution, verification status, storage key, dimensions, hash and primary flag. Applied idempotently; mirrored in `migrations/0003_product_media.sql`.
- `src/lib/media.ts`: candidate creation, approval that fails closed without source/licence/attribution/file, rejection, primary selection, duplicate-hash detection and broken-file detection.
- `/admin/media`: filterable library, pending queue, full provenance detail, approve/reject/primary/delete, products with no approved media, duplicates and broken files. Every mutation is audited; deletion is owner-only.
- `scripts/discover-media.ts`: robots-respecting discovery that records `og:image` **candidates** only. It never downloads, publishes or bypasses access controls.
- `docs/MEDIA_PROVENANCE.md`.

**Content integrity**
- `scripts/audit-content.ts` and `docs/CONTENT_AUDIT.md`: read-only audit of products, reviews, scores, demo isolation, editorial, images and links.

### Changed

- Typography: Archivo 600–900 italic replaces Barlow Condensed for the wordmark, hero and headlines; Inter stays for body. New wordmark lockup with a blue full stop.
- Homepage hierarchy: one image-led lead story, two typographic story rows, new hero composition built as live HTML with the mascot cutout, live product/score counts.
- SpudScore bars now read the stored reviewer, community and Labs channels instead of reusing the overall score.
- Mobile navigation is a native `<details>` menu instead of a jump link.
- Product pages add community reviews and Potato Labs results when the database has them.

### Removed

- The slug-to-image map (`productImage()`) and every generated product render. `public/img/preview/` leaves the served tree; nine files move to `docs/quarantine/ai-product-renders/` with a README.
- The superseded `mascot-editorial.webp` from the live stylesheet.

### Fixed

- The legacy `/admin/media` route that queried the unused `media` table no longer shadows the provenance library.
- Missing mascot asset references that returned 404s.

### Verified

- `bun run typecheck` clean, `bun test` 93 pass / 0 fail, production build writes `dist/worker.js`.
- Desktop and 390 px screenshots of the homepage, product, article and comparison pages; admin media library returned HTTP 200 with honest empty states.
- Content audit: generated product imagery in use fell from 7 files to 0; two demo-isolation failures remain and are recorded.

## [0.2.0] — 2026-12-12

Phase II: real review evidence, a scheduled research engine, editorial automation, a stronger visual identity, and verification on the actual Workers runtime. Still not deployed. No domain. No legal sign-off.

### Added

**Research engine (schema v2)**
- Three new tables: `product_versions` (detected releases per product), `ingestion_cursors` (ETag / Last-Modified for incremental fetches) and `ingestion_sweeps` (sweep summaries).
- Source health and retry columns (`consecutive_failures`, `next_run_at`, `last_error`, `last_item_count`) and job columns (`attempts`, `budget_ms`, `adapter`, `items_skipped`).
- Adapters for Hugging Face models, arXiv Atom and a generic HTTPS JSON feed, alongside GitHub releases, npm packages and RSS.
- Conditional requests: ETag/Last-Modified stored per source, `304 Not Modified` recorded as a success with zero rows written.
- Per-source exponential backoff (1h, 4h, 12h, 24h cap), `next_run_at` scheduling, and sweeps that run due sources sequentially inside a time budget.
- Dedupe on external id or canonical URL per source, plus a unique `(product_id, version, source_url)` constraint on detected versions.
- `GET /api/ingest/status`, `POST /api/ingest/sweep` (bearer `INGEST_TOKEN`, dry run by default) and `GET /api/releases`.
- Worker CLI modes `--due`, `--sweep`, `--health`, `--max`, `--budget`, and `scripts/phase2-cycle.ts` for a repeatable two-cycle demonstration.
- `docs/INGESTION.md`.

**Real review evidence and first ratings**
- `data/evidence/reviews.ts`: 34 real published reviews across 14 products, with publisher, author, date, exact score, scale, short quote, reviewed variant and disclosed conflicts of interest. 19 publishers were added to the source registry for this pass.
- `scripts/import-evidence.ts`: idempotent import that upserts publishers, inserts or updates reviews, and recalculates the affected products.
- First genuinely evidence-backed scores: Raspberry Pi 5 94.2, RTX 4070 Super 84.2, Mac mini M4 83.7, Arc B580 81.3 and RTX 4060 67.3 are **rated**; ChatGPT Plus 90.0, Beelink SER8 82.4 and Claude Pro 70.0 are **provisional** (single scored review). 35 products stay unrated.

**Editorial automation**
- `src/lib/editorial.ts`: deterministic, source-grounded generators for release drafts, the daily brief and a category comparison update. No LLM call, no API key, no cost.
- Every paragraph carries a citation marker and every draft ends with a numbered Sources list containing real URLs and retrieval dates. Drafts are created `in_review`, `ai_assisted = 1`, with a visible machine-prepared banner.
- Idempotent via dedupe keys; release drafts are capped at the two newest per product per run.
- Editorial queue at `/admin/queue` with generation, ingestion-item resolution and links into the existing article editor; every action is audited.
- `scripts/generate-drafts.ts` and `docs/EDITORIAL_AUTOMATION.md`.

**Public design (reference-led preview)**
- `/preview/ref` and its page set: homepage, reviews, product, comparison, category, article, community.
- Black and baby-blue palette, italic display type, editorial cards, SpudScore panel.
- `docs/DESIGN_REFERENCE.md`.
