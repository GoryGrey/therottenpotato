# CI, release engineering and repository reconstruction

This document covers how the repository is installed, seeded, tested, audited, built and released.
It also records the public-seed separation, what would become public if the repository is pushed,
and the clean-room reconstruction proof run on 15 December 2026.

Nothing in this document authorises a push, a deploy, a domain purchase or a tag. Those remain
owner decisions (see `docs/PRODUCTION_DEPLOYMENT.md` and `docs/LAUNCH_CHECKLIST.md`).

## 1. What the repository contains and what it never contains

| Category | Where | Committed? |
| --- | --- | --- |
| Application source, routes, views, libraries | `src/` | yes |
| Scripts: seed, export/import, CI smoke, daemon, labs, audit | `scripts/` | yes |
| Public site assets: CSS, JS, fonts (with licences), images, approved media | `public/` | yes |
| Seed definitions and review evidence | `data/products.ts`, `data/companies.ts`, `data/categories.ts`, `data/sources.ts`, `data/evidence/reviews.ts`, `data/labs/` | yes |
| Public-safe database snapshot | `data/seed/public-content.json` | yes |
| Portable benchmark runner (Rust source) and raw lab logs | `labs/bench-runner/`, `data/labs/results/` | yes |
| Migrations and schema mirrors | `migrations/` | yes |
| Documentation | `docs/` and root `*.md` | yes |
| CI workflows | `.github/workflows/` | yes |
| Local database, WAL files, backups, QA scripts, logs, screenshots | `.data/` | **no** (ignored) |
| Build output, dependencies, Wrangler state, workspace tooling | `dist/`, `node_modules/`, `.wrangler/`, `.freebuff/`, `.cloud-attachments/` | **no** (ignored) |
| Secrets / environment values / keys | `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx` | **no** (ignored; `.env.example` only) |
| Private records (users, sessions, subscribers, newsletter issues, audit log, drafts, news items, review candidates) | `.data/rottenpotato.db` | **no** (never exported to the public seed) |

`scripts/check-secrets.ts` enforces two things over tracked plus untracked non-ignored files:
it refuses private file types (`.env`, databases, keys, logs, credential-like filenames) and it
scans text files for credential shapes (private keys, GitHub/Slack/OpenAI/Anthropic/Stripe/Google/AWS
tokens, hard-coded bearer tokens). Result on the release candidate: **PASS** — 275 text files scanned,
52 binary/large files skipped, 327 paths checked.

## 2. Clean installation

Requirements: Bun 1.4.x (developed on 1.4.2); Node is needed only for `wrangler dev` / Wrangler
deployments, not for the local Bun server. Optional local tools: Rust 1.85+ for `labs/bench-runner`,
Chrome/Chromium for the browser smoke flag and the deeper accessibility audit.

```bash
git clone <repository-url> therottenpotato
cd therottenpotato
bun install --frozen-lockfile
```

## 3. Database initialisation from repository files

The public site can be rebuilt without the owner's local database:

```bash
# One step: catalogue seed + public seed (reviews, scores, published articles, media provenance, labs, settings)
bun run scripts/init-fresh-db.ts --db .data/fresh.db

# Or run the two steps separately
DB_PATH=.data/fresh.db bun run db:seed
DB_PATH=.data/fresh.db bun run scripts/import-public-seed.ts
```

`scripts/init-fresh-db.ts` refuses to overwrite an existing non-empty database unless `--force`
is passed. It spawns `scripts/seed.ts` and `scripts/import-public-seed.ts` with `DB_PATH` set; it
does not copy `.data/rottenpotato.db`.

### 3.1 Public seed vs private operational state

`scripts/export-public-seed.ts` reads the working database read-only and writes
`data/seed/public-content.json` (schema `the-rotten-potato-public-seed-1`, deterministic ordering,
no export timestamp). It contains:

- `settings` — only the seven public rendering keys (`site.name`, `site.tagline`, `site.domain`,
  `methodology.version`, `home.popular_comparisons`, `editorial.auto_publish_enabled`,
  `editorial.default_require_review`).
- `categories`, `companies`, `sources`, `products`, `product_specs`, `pricing_history` — real
  non-demo records.
- `reviews` — accepted, non-demo review evidence (54).
- `claim_checks`, `score_snapshots`, `experiments`, `benchmarks` — real evidence and Potato Labs
  results (non-demo).
- `articles` — **only** `status = 'published' AND is_demo = 0` (43 at the time of the final export),
  plus `article_products`, `article_tags`, and the latest `article_revisions` row per published
  article (used as human-review evidence by the audit).
- `product_media` — approved provenance rows whose local file exists under `public/`.
- `corrections`.

It explicitly excludes: `users`, `sessions`, `newsletter_subscribers`, `newsletter_issues`,
`audit_log`, `editorial_drafts`, `news_items`, `news_runs`, `news_sources`, `review_candidates`,
`moderation_reports`, `saved_products`, `community_reviews`, `community_votes`, ingestion tables,
`product_versions`, `score_verifications` and `media`.

Before writing, the exporter scans the serialised seed and **fails closed** on unexpected email
addresses or secret shapes. Emails stripped from URLs are ignored (kernel mailing-list message IDs
are shaped like addresses); the public contacts allowed are `therottenpotato.com`, `kernel.org`,
`linux-foundation.org` and `example.*` domains. The current seed has three literal email-shaped
strings, all public source references: two `lore.kernel.org` message IDs in article bodies and
`security@kernel.org` in a quoted kernel security article. No private email address is present.

Import is idempotent: rows are upserted in dependency order on natural keys (`slug` where one
exists, otherwise `id`; reviews on `(product_id, url)` so an earlier `scripts/import-evidence.ts`
run does not cause duplicates), composite link tables use `ON CONFLICT DO NOTHING`, and a private
table name in the seed file causes a refusal before any write. Pre-flight checks refuse a seed that
would conflict with an existing row of a different id.

Typical seed sizes at export time: settings 7, categories 22, companies 46, sources 44, products 63,
product_specs 316, pricing_history 26, reviews 54, claim_checks 13, score_snapshots 171,
experiments 3, benchmarks 12, articles 43, article_products 7, article_tags 0, article_revisions 43,
product_media 10, corrections 0 (~1.1 MB).

**Always regenerate the seed before tagging a release** if any public content changed:

```bash
bun run scripts/export-public-seed.ts          # reads .data/rottenpotato.db, writes data/seed/public-content.json
bun run scripts/import-public-seed.ts --check  # validate schema and show counts
```

### 3.2 Schema and migrations

`src/lib/schema.ts` is the single source of truth. The runtime applies it idempotently
(`ensureSchema`, `ensurePhase2Schema`, `ensureMediaSchema`) and feature modules add their own
additive tables/columns on first use (`ensureLabsSchema`, `ensureSeriesSchema`,
`ensureEditorialVoiceSchema`, `ensureArticleMediaSchema`, `ensureReviewHarvestSchema`,
`ensureNewsletterSchema`, `ensureNewsroomSchema`, `ensureDiscoverySchema`, plus the outreach and
other feature schemas). `import-public-seed.ts` calls all of them before writing. `migrations/`
holds reviewed SQL mirrors; `bun run schema:export` regenerates `migrations/0001_init.sql`. For D1
deployment see `docs/PRODUCTION_DEPLOYMENT.md`.

### 3.3 Working database in development

The full working database (with drafts, news items, subscribers, audit log) stays in `.data/` and
is not in git. Owner backups use `bun run backup` and `bun run restore:check`. To move public
content from the working database into the repository, run the exporter above.

## 4. Development, verification and build

```bash
bun run dev                      # http://127.0.0.1:8787 (RP_PORT overrides; DEMO_MODE=0 for production-like)
bun run typecheck                # tsc --noEmit
bun test                         # unit + integration tests (306 at the time of writing)
bun run build                    # dist/worker.js + site.manifest.json
bun run sync:check               # validate public seed, scores and published-media manifest
bun run sync:status --url http://127.0.0.1:8789   # hosted sync status (local workerd example)
bun run audit:content            # read-only content integrity audit; exit 1 on a hard failure
bun run scripts/import-public-seed.ts --check
bun run scripts/init-fresh-db.ts --db .data/fresh.db
DB_PATH=.data/fresh.db bun run audit:content
bun run scripts/smoke.ts --db .data/fresh.db --port 8799 [--browser]
bun run scripts/check-secrets.ts
bun audit --audit-level=high     # blocks high/critical
bun audit                        # full report (currently 0 vulnerabilities)
bun run scripts/launch-check.ts --target production --config-only   # pre-launch, owner-pending fails by design
```

`scripts/smoke.ts` starts the real dev server on a spare loopback port with `DEMO_MODE=0`, checks
23 public routes + one published article route (200, non-trivial body, security headers on `/`),
checks signed-out `/admin*` routes redirect, and with `--browser` renders `/`, a published article
and `/reviews` in headless Chrome via `--dump-dom` (skips with a notice when no Chrome binary is
found). It stops the server before exiting and never mutates the database.

**Dependency audit note.** `bun audit` reports **0 vulnerabilities** (140 packages) after the
direct `esbuild` dependency was raised to 0.28.2. The dev-only advisory GHSA-67mh-4wv8-2f99 is
closed. CI still blocks on high/critical (`--audit-level=high`) and prints the full report.

## 5. CI workflows (`.github/workflows/ci.yml`)

Triggers: push to `main` or `release/**`, pull requests, manual `workflow_dispatch`. Permissions:
`contents: read` only. No repository secrets are referenced. Concurrency cancels superseded runs.
Bun 1.4.2 via `oven-sh/setup-bun@v2`; dependencies installed with `--frozen-lockfile`.

**Job `verify`** (Ubuntu, 25 min timeout):

1. `bun run typecheck`
2. `bun test`
3. `bun run build`
4. `bun run scripts/import-public-seed.ts --check`
5. `bun run scripts/init-fresh-db.ts --db "$RUNNER_TEMP/rp-ci.db"`
6. `DB_PATH=$RUNNER_TEMP/rp-ci.db bun run audit:content`
7. `bun run scripts/smoke.ts --db "$RUNNER_TEMP/rp-ci.db" --port 8799 --browser`

**Job `security`** (Ubuntu, 10 min timeout):

1. `bun run scripts/check-secrets.ts`
2. `bun audit --audit-level=high` (blocking for high/critical)
3. `bun audit` (informational warning for lower severities)
4. a `git ls-files` guard that fails if any `.env`, database, key, certificate or log file is tracked.

Workflows use no committed credentials and no private production data; the fresh database is built
from `data/seed/public-content.json` in the runner's temp directory. The richer accessibility and
Core Web Vitals audit (axe-core, 390/768/1440 px layouts in headless Chrome via CDP) lives in the
local pre-release QA scripts under `.data/` and is documented in
`docs/PUBLIC_EXPERIENCE_AND_A11Y.md`; it is not wired into CI because it depends on local QA
tooling, not repository files. CI's `--browser` smoke covers browser rendering of three routes.
YAML syntax was validated with Python's YAML parser; `actionlint` was not available locally.

## 6. Reconstruction proof (15 December 2026)

A clean copy of every file that would be committed was made in `.data/repo-reconstruction/app/`
(394 files copied with `git ls-files -co --exclude-standard -z | tar …`; no `.data/`, `node_modules/`,
`dist/` or `target/`; the raw benchmark logs keep their original SHA-256). From that directory the
documented commands were run; log: `.data/repo-reconstruction/logs/final-reconstruction-v2.log`
(not committed).

| Step | Command | Result |
| --- | --- | --- |
| Install | `bun install --frozen-lockfile` | exit 0 — 88 packages installed in 32.2 s |
| Typecheck | `bun run typecheck` | exit 0 |
| Tests | `bun test` | exit 0 — **306 pass, 0 fail**, 4,035 assertions, 20 files |
| Build | `bun run build` | exit 0 — `dist/worker.js` + `site.manifest.json` |
| Fresh database | `bun run scripts/init-fresh-db.ts --db .data/reconstruction.db --force` | exit 0 (seed + public seed imported) |
| Content audit | `DB_PATH=.data/reconstruction.db bun run audit:content` | **exit 0 — 0 hard failures, 4 warnings** |
| Smoke | `bun run scripts/smoke.ts --db .data/reconstruction.db --port 18806 --browser` | exit 0 — 24 public routes OK; Chrome rendered `/` (42,170 bytes), `/article/alpine-3-25-linux-7-3-postgresql-16` (18,927 bytes) and `/reviews` (31,819 bytes), each with an `h1` |

Fresh database parity with the working database at export time:

| Table | Fresh DB | Notes |
| --- | --- | --- |
| products (`is_demo = 0`) | 63 | matches exported seed |
| accepted reviews (`is_demo = 0`) | 54 | matches exported seed |
| published articles (`is_demo = 0`) | 43 | matches exported seed (includes 2 new Potato Labs articles published after the previous export) |
| approved product_media | 12 | files exist under `public/media/products/` |
| score_verifications | 88 | public score evidence, now included in the seed |
| benchmarks | 12 | original Potato Labs results |
| experiments (`is_demo = 0`) | 3 | 2 planned + 1 completed |
| users / newsletter_subscribers / newsletter_issues / news_items | 0 / 0 / 0 / 0 | private tables are not imported |

The earlier residual audit failure (`fresh-spuds-ladybird-alpha` duplicate `#` heading) was fixed by
the editorial copy-desk pass; the public seed was re-exported and the reconstruction above ran
clean: **exit 0, 0 hard failures, 4 warnings**.

Warnings on the fresh database: 4 (1 price without verification date, 21 products without a release
date, 7 accepted reviews without a numeric score, 3 deliberate `http://` source links). No demo rows,
users, subscribers or newsletter issues exist in the fresh database.

## 7. Local release checklist

Run from a feature/release branch (`release/0.8.0`). Do not push or tag without owner approval.

1. `git status --short` — review every changed/untracked path; nothing from `.data/` should appear.
2. If the working database changed: `bun run scripts/export-public-seed.ts`; inspect counts and the
   public seed scan result.
3. `bun run typecheck` — exit 0.
4. `bun test` — all pass.
5. `bun run build` — writes `dist/worker.js` + `site.manifest.json`.
6. `bun run scripts/import-public-seed.ts --check`.
7. `bun run scripts/init-fresh-db.ts --db .data/release-check.db --force`.
8. `DB_PATH=.data/release-check.db bun run audit:content` — exit 0, zero hard failures; review
   warnings. Also run `DB_PATH=.data/release-check.db bun run scores:audit` — PASS (one warning for
   the unrated CyberGeek product with no snapshot).
9. `bun run scripts/smoke.ts --db .data/release-check.db --port 8799 --browser` — exit 0.
10. `bun run scripts/check-secrets.ts` — exit 0.
11. `bun audit --audit-level=high` — exit 0; review full `bun audit` output.
12. If UI/content changed: run the headless accessibility and layout audit (`docs/PUBLIC_EXPERIENCE_AND_A11Y.md`),
    capture desktop/mobile screenshots into `.data/shots/` and inspect them.
13. Update `CHANGELOG.md`, `PROJECT_STATE.md`, `README.md`, `ASSET_MANIFEST.md` and the relevant
    `docs/` reports; record evidence paths and remaining blockers.
14. `git diff --stat` and `git diff --cached --check`; stage only release files; commit locally.
15. Tag the verified commit (annotated, e.g. `v0.8.0`).
16. **Owner approval gate:** `git push origin release/0.8.0 --tags` only after the owner has reviewed
    what would become public (section 8 and `docs/GITHUB_RELEASE_AUDIT_080.md`) and approved the
    repository contents. Never force-push.

## 8. What would become public if the repository is pushed

The v0.8.0 work is prepared locally on `release/0.8.0` (parent `1d308fa`, tag `v0.7.0`). The
tracked plus untracked non-ignored set is larger than the v0.7.0 tree; the exact audit and
history exposures are in `docs/GITHUB_RELEASE_AUDIT_080.md`. The tracked plus
untracked non-ignored set at v0.7.0 was **394 paths, about 14 MB**: `public/` 106 files, `src/` 94,
`data/` 65 (including the 8 published raw benchmark logs), `scripts/` 45, `docs/` 45, `labs/` 7,
`migrations/` 6, 25 root files/config, `.github/workflows/ci.yml`. Nothing from `.data/`, `dist/`,
`node_modules/` or `labs/bench-runner/target/` is included.

Public-safety review (no push performed):

- **No credentials.** `scripts/check-secrets.ts` passed (340 text files, 394 paths scanned);
  `.env.example` contains placeholder names only; `scripts/export-public-seed.ts` scan passed. No
  `.env`, database, key, scratch log or subscriber/user record is tracked. The only `.log` paths
  allowed by the checker are the published raw benchmark logs under `data/labs/results/raw/`.
- **No private operational state.** Users, sessions, subscribers, newsletter issues, audit log,
  drafts, news items, review candidates and moderation data exist only in `.data/rottenpotato.db`
  and are excluded from both git and the public seed.
- **Editorial content is public by design.** `data/seed/public-content.json` contains the 43
  published articles, accepted review evidence (publisher names, public review URLs, quotes,
  scores), approved product-media provenance and Potato Labs results. Article bodies contain public
  source URLs and three public-source email-shaped strings listed in section 3.1.
- **Raw benchmark evidence** under `data/labs/results/` (results JSON plus 8 raw logs in
  `data/labs/results/raw/cybergeek-l1-2026-12-15/`, kept byte-exact with a `.gitattributes`
  `-text` rule so their SHA-256 digests match) and the portable runner source under
  `labs/bench-runner/` would become public. They contain hardware/software details of the owner's
  CyberGeek L1 machine (CPU, RAM, SSD model, BIOS version) and measured results, but no serial
  numbers, hostnames, usernames or network details. Owner should confirm they want machine specs
  public (they are already in the published lab articles).
- **Brand and mascot assets.** `public/img/brand/mascot/source/` holds the owner-supplied master
  artwork (about 5 MB) and derivatives. They are site assets, but the owner should confirm
  redistribution under the public repository is intended.
- **Withdrawn AI product renders.** `docs/quarantine/ai-product-renders/` (284 KB, 9 files) is kept
  as a record of what was withdrawn. Exclude it from the push if the owner prefers not to publish
  the withdrawn images.
- **Internal working documentation.** `docs/` includes security audit findings, operational notes and
  owner runbooks. Check `docs/SECURITY_AUDIT.md` (remaining risks, admin paths, rate-limit and MFA
  notes) before making the repository public; it is written to be honest rather than exploitable,
  but publication is the owner's call.
- **No license file** is present at the repository root; a public repository without a licence
  defaults to all rights reserved. Add a licence (or keep the repository private) as the owner
  decides.

## 9. Version and tag procedure

- `v0.6.0` is an annotated tag on commit `9bd6b9e` (`v0.6.0: Build a Publication Worth Visiting`).
- `v0.7.0` is an annotated tag on commit `1d308fa` (`v0.7.0: The Road to Launch`).
- `v0.8.0` is prepared on `release/0.8.0` (parent `1d308fa`); tag it only after the final checks.
- Existing history: `73ba960` (foundation) → `01936f7` (Phase II) → `9bd6b9e` (v0.6.0) → `1d308fa` (v0.7.0) → v0.8.0.
- Remote `origin` is `https://github.com/GoryGrey/therottenpotato.git`; it was reachable and empty
  at the start of this release. Nothing has been pushed.
- Synchronise only after the owner approves the public contents and reads `docs/GITHUB_RELEASE_AUDIT_080.md`:

```bash
# Only after owner approval. Never force-push:
git push origin release/0.8.0 --tags
```

Never rewrite or force-push existing history; `main` fast-forwards from the release branch when the
owner is ready.

## 10. Deployment handoff

The Freebuff Sites preview is published at `https://therottenpotato-dg702w-preview.freebuff.site`;
production is not deployed. Deployment configuration, staging/production separation, demo guards,
cost estimates and the step-by-step launch guide live in `docs/FREEBUFF_SITES.md`,
`docs/PRODUCTION_DEPLOYMENT.md`, `docs/OPERATING_COSTS.md` and `docs/LAUNCH_CHECKLIST.md`. Pre-launch validation: `bun run scripts/launch-check.ts --target
production --config-only` (and without `--config-only` for database/backup checks). Placeholder
database ids and domains are expected to fail until the owner creates the D1 databases, buys the
domain and sets the secrets — do not deploy, modify DNS or purchase anything without explicit owner
approval. The local SQLite database and production D1 do not synchronise automatically; see
`docs/CLOUDFLARE_AUTOMATION.md` and the deployment guide for the export/import path.
