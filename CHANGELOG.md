# Changelog

All notable changes to this project are documented here. The format follows Keep a Changelog. This project uses semantic versioning once it has a public release; until then, minor versions mark milestones.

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
