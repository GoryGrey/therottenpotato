# Changelog

All notable changes to this project are documented here. The format follows Keep a Changelog. This project uses semantic versioning once it has a public release; until then, minor versions mark milestones.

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
