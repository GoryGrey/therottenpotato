# Changelog

All notable changes to this project are documented here. The format follows Keep a Changelog. This project uses semantic versioning once it has a public release; until then, minor versions mark milestones.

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

**Visual identity**
- Homepage hierarchy rewritten: compact front plate, recently rated rail, most watched, popular comparisons, editorial lead and story list, category tiles with illustration slots, real counts.
- More recognisable score plates (tone block, tone edge, provisional marker) with an unchanged `scoreBadge` API.
- Six generated editorial illustrations in `public/img/editorial/`: lab bench lead, mascot illustration, and four category images. Illustrations, not photography.

**Runtime, backup and operations**
- `wrangler.jsonc` and a workerd + local D1 test path.
- `scripts/backup.ts` (VACUUM INTO plus a JSON manifest with per-table counts and SHA-256) and `scripts/restore-check.ts` (restore into a scratch database and verify every table).
- `docs/RUNTIME_VERIFICATION.md` with the route matrix, timings, quota facts and the backup/restore drill.

### Changed
- **Methodology v1.1.0.** The review recency window moved from 36 to 48 months, so unrevised hardware keeps its evidence; recency weighting still halves an old review's weight every 24 months. A strong reviewer channel (3+ distinct sources, mean reliability ≥65) can now carry a `rated` overall on its own and is labelled **reviewer-led**. Full change log in `SCORING_METHODOLOGY.md` and on `/methodology`.
- Source registry grew to 44 real sources; 4 metadata sources are enabled (three GitHub release repositories and one npm package). All editorial and RSS sources remain disabled until their terms are checked.
- Homepage query set expanded (recently rated, trending by review count, category counts) and all of it is demo-filtered.

### Fixed
- **Production-blocking:** D1 rejected `PRAGMA foreign_keys = ON;` inside `exec()` and failed the multi-statement schema. Under workerd every route returned 500 until both were fixed (`src/lib/schema.ts`, `src/lib/db.ts`). The Bun dev server hid the defect.
- Release draft generator no longer creates a draft for every historical version it backfills.
- **Ingestion cursor ordering.** The ETag/Last-Modified cursor was saved immediately after the fetch and before the items were stored. A write failure would have made the next run answer `304 Not Modified` and lose that release for good. The cursor now advances only after all items and versions are committed (`src/lib/ingest.ts`).
- **Duplicate queue growth.** Every re-sweep inserted a fresh `'duplicate'` row per item, so a feed without conditional support grew the queue without limit. Duplicates now update the existing row instead of appending (`src/lib/ingest.ts`).
- **Garbled draft text.** Release notes kept markdown link syntax and URL fragments, which produced unreadable sentences. Links become their labels, bare URLs are removed, and excerpts now end at a sentence boundary (`src/lib/editorial.ts`).
- **Draft selection order.** A backfill inserts many rows in one second, so drafts were generated for the oldest releases in the batch. Candidates are now ordered by the recorded release date, newest first, giving Ollama 0.40.22 before 0.35.0.

### Security
- Authentication, RBAC, CSRF, same-origin checks and demonstration-data isolation re-verified under workerd with a temporary owner account (removed afterwards).
- Ingested content remains data only: cleaned, truncated and queued for a human. Nothing auto-publishes.

### Docs
- New: `docs/INGESTION.md`, `docs/EDITORIAL_AUTOMATION.md`, `docs/RUNTIME_VERIFICATION.md`.
- Updated: README, project state, roadmap, data sources, scoring methodology, asset manifest, operations.

### Known limitations
- No licensed product photography; all imagery is original illustration.
- No cron on Workers or Freebuff Sites; sweeps need the local worker or an external trigger.
- Template drafts, not model-written prose; sources are cited but the copy is formulaic.
- Most products remain unrated because two or more independent scored reviews do not exist.

## [0.1.0] — 2026-12-12

First working platform: schema, scoring engine, public catalogue, comparison, editorial CMS, divisions, research pipeline, accounts, community and administration. Not deployed; no real evidence collected yet.

### Added

**Platform and data**
- Hono application for Cloudflare Workers with a local Bun runtime, server-rendered HTML, one small client script and a hand-written CSS design system.
- SQLite/D1 schema v1 with 30 tables: products, specs, pricing history, companies, company evidence, categories, sources, reviews, benchmarks, claim checks, score snapshots, articles, article revisions, article tags and relations, experiments, community reviews and votes, saved products, moderation reports, ingestion jobs and items, corrections, media, settings, sessions, users, audit log.
- Idempotent runtime schema creation plus a generated `migrations/0001_init.sql` mirror.
- Query layer with bound parameters throughout, and demonstration-row filtering on every public query.

**Scoring**
- SpudScore methodology v1.0.0: three separate channels (independent reviewers, community, Potato Labs), recency and reliability weighted reviewer aggregation, Bayesian shrinkage for community ratings, verified-only lab results, per-category dimension weights and channel weights, confidence tiers, and explicit provisional/unrated states.
- Score runner writing versioned snapshots and denormalised product columns.
- Published methodology page generated from the same constants the engine uses, and a hype-analysis page describing claim statuses and their limits.
- 24 scoring tests covering thresholds, conflict-of-interest exclusion, version mismatch, duplicate sources, staleness, small samples and determinism.

**Public surface**
- Homepage built around search, a rating ledger, latest ratings, divisions, labs records, comparisons and an evidence statement.
- Product index with search, category, maker, pricing, evidence and platform filters, seven sorts, pagination and filter chips; category pages with their scoring dimensions; company index and profiles; global search across products, articles and companies.
- Product records with separated score channels, provenance legend, specifications, pricing basis and history, marketing claims against evidence, benchmarks with verification level, independent review list, community reviews, alternatives, corrections and last-verified data. No product is described as tested unless it was.
- Comparison engine for two to four products with compatibility checks, grouped matrices, explicit "No data" states and shareable URLs.
- Potato Labs index and experiment records with configuration, method, results tables and charts, limitations and reproduction notes.
- Rot Index of company records with evidence statuses, sources and company responses; no opaque corporate score.
- Editorial divisions (The Daily Rot, Deep Fried, Fresh Spuds), article pages with Markdown rendering, revision counts, correction notices, sponsored and AI-assisted disclosure.
- Static policy pages: about, contact, manufacturers, media kit, advertise, data sources, editorial policy, privacy, terms, accessibility, corrections.

**Editorial and administration**
- Markdown editor with drafts, review, scheduling, publishing, retraction and revision history.
- Product, company, category, source, claim, settings, user, media, audit and ingestion-job administration under role-based access control (owner, editor, moderator, member).
- Corrections log and moderation queue with audit entries for every mutation.
- Accounts with PBKDF2-SHA256 passwords, server-side sessions, CSRF tokens, same-origin checks and self-service deletion.
- Community reviews with ownership and usage disclosure, helpful voting, reporting and moderation; saved products.

**Research**
- Source registry with reliability, permission status, schedule and last-run status.
- Ingestion adapters for GitHub releases, npm versions and opt-in RSS with a permission gate, 15-second timeout, item cap, HTML stripping, duplicate detection, product matching and per-run job logs.
- Nothing publishes automatically. Items enter an editorial queue only.
- Local research worker CLI with dry-run default; authenticated ingestion and recalculation API for external workers.
- JSON API (`/api/health`, `/api/products`, `/api/products/:slug`, `/api/sources`), sitemap, RSS, robots and generated SVG social cards.

**Security**
- CSP, frame denial, nosniff, referrer and permissions policies on every response.
- Escaping template helper; conservative Markdown renderer that never passes raw HTML through.
- Fail-closed administrative writes when `SESSION_SECRET` is absent.
- Rate limiting on authentication, review submission, reports and ingestion endpoints.
- Externally retrieved content treated as data only; no instruction following, no credentials, no execution.

**Content**
- 43 real product records across AI coding agents, assistants, subscriptions, local models, GPUs, mini PCs, single-board computers, homelab software and hosting.
- 31 companies, 13 categories, 20 sources with reliability notes, 193 specification rows, 14 launch-MSRP price rows, 10 recorded marketing claims (all marked insufficient evidence) and 2 planned experiments with no results.
- Isolated demonstration fixtures (reviews, ratings, articles, experiments, accounts) behind `--demo`, refused when `NODE_ENV=production`, and excluded from public queries.

### Changed
- Branding centralised in `src/lib/site.ts` and the settings table so a name or domain change is configuration, not a rewrite.
- Local development serves the same application code as the Worker through a D1-compatible `bun:sqlite` adapter.

### Security
- No secrets in source; environment-only configuration; no default administrator account.
- Upload and ingestion paths validate input and cap size and count.

### Docs
- README, architecture, project state, roadmap, deployment, operations, changelog and an asset manifest.
- Public methodology, hype, editorial policy, data source and policy pages.

### Known limitations
- Not deployed; no domain purchased.
- No real reviews, benchmarks, tests or articles.
- UI verified by HTTP and unit tests only; no browser or assistive-technology review yet.
- Ingestion never executed against the network in this environment.
- In-memory rate limiting, `LIKE` search, no email delivery, no media upload path.
