# The Rotten Potato

**Your favorite tech company's least favorite website.**

We like technology. We're just not particularly interested in kissing anyone's ass.

An independent technology publication: evidence-backed product ratings, sourced news, our own benchmarks, and investigations into what AI tools, hardware, software and subscriptions actually deliver. The voice and the rules behind it live in `docs/BRAND_VOICE.md`, `docs/EDITORIAL_STYLE_GUIDE.md` and `docs/MASCOT_PERSONALITY.md`.

The review and comparison database is the product. Editorial content supports it. No paid scores, no corporate favoritism, no bullshit.

## What exists today (version 0.8.0)

The approved design is the site: heavy italic headlines, the mascot, provenanced product photos, honest software/service record illustrations and original SVG diagrams/charts where they are honest. Product pages, reviews, comparisons, search, the editorial divisions and seven named series all read the live database. Everything below was checked on 15 December 2026. A **published preview** runs at `https://therottenpotato-dg702w-preview.freebuff.site`; production is not deployed and nothing is pushed to GitHub.

- A server-rendered platform on Hono + Cloudflare D1 with **63 real product records** (5 rated, 10 provisional, 48 unrated), 46 companies, 22 categories and 68 monitored research sources (65 enabled).
- **54 accepted independent reviews**, 47 with a comparable score. Rated: Raspberry Pi 5 90.2, RTX 4070 Super 85.3, Mac mini M4 84.6, Arc B580 80.9, RTX 4060 69.7. All 15 scored products have a fresh `ok` verification against their evidence; the read-only SpudScore audit reproduced all 63 products from stored evidence (0 failures).
- **Authentic product photography**: 12 products have an approved, licence-checked image with attribution stored. The other 51 keep an honest visual: 37 software/service/model records now use category-specific, CSS/HTML record illustrations (terminal, service-node and model-layer motifs) labelled as illustrations, not fake product photos; hardware records keep the "no verified image" placeholder.
- **43 published sourced articles**: the 41 existing stories received a full editorial review against their sources (27 kept with copy-desk corrections, 14 rewritten, 0 unpublished) plus two new Potato Labs articles. Seven series (What the Spud?!, Straight Outta GitHub, Cheap Shit That Works, Corporate Compost, The Potato Patch, Worth a Damn?, The Weekend Fry-Up) all have published stories. Every published article passes the new **editorial quality gate** (`editorial-gate-1.0.0`), which blocks unreviewed automated or AI-assisted drafts. Ten articles carry a hero: two provenanced product photos, six original SVG diagrams and two original SVG charts.
- **Homepage** with "Fresh out of the Fryer" lead and cards, rotating daily series feature, "On the bench" experiments strip, "Recently published", "What moved on the scoreboard" and real connections from articles to products/companies/research. Article pages carry a transparency block, breadcrumbs, related reading, product cards and share links.
- **Potato Labs is real**: 29 defined tests and **12 original measured results** from the verified CyberGeek L1 (Ryzen 7 5700U, 32 GB DDR4-3200, Windows 11 Pro, 1 TB NVMe) with raw logs, environment, method and limitations published. All results are `preliminary` until reproduced on a second machine. The portable dependency-free Rust runner is in `labs/bench-runner/`.
- **Get the Dirt. newsletter**: signup with explicit consent record, unsubscribe tokens, weekly issue composer, studio sandboxed email preview and a fail-closed provider boundary with a local sandbox adapter. **Delivery is blocked**: no email provider is connected and no issue can be sent.
- **Operational newsroom**: 14 beats, 49 discovery sources and 1,485 stored news items; `/admin/newsroom` now shows real "Needs attention" queues and editorial topic selection; the daemon records a heartbeat and prioritises quality over volume. A Windows task script exists but the permanent task is **not registered**.
- **Security audit** (`docs/SECURITY_AUDIT.md`): 10 issues fixed with 25 regression tests (SSRF guards, redirect-hop validation, body limit, cookie handling, headers, path validation and more). The esbuild advisory is cleared (`bun audit`: 0 vulnerabilities). Two low accepted risks remain: CSP `'unsafe-inline'` for JSON-LD and per-isolate rate limiting.
- **SEO, accessibility and performance** (`docs/PUBLIC_EXPERIENCE_AND_A11Y.md`): unique titles/descriptions/canonicals, structured data, robots.txt, sitemap and RSS verified; axe-core reported 0 violations on 15 pages at two widths after fixes; 60 layout checks at 390/768/1440 px had 0 overflow; Archivo and Inter are self-hosted.
- **Manufacturer outreach studio** (`/admin/outreach`) with four segment templates and a claim linter; **production deployment and cost guides**; **CI workflow** and a public-safe seed (`data/seed/public-content.json`) that rebuilds the site database from a clean checkout. The site is a published preview on branch `release/0.8.0`; production is not deployed.
- **306 automated tests** (4,035 assertions, 20 files), a clean type check, a Worker bundle, and a content audit that exits 0 with 0 failures and 4 warnings. A fresh database rebuilt from repository files passes the content audit, SpudScore audit (1 warning: one unrated product has no snapshot) and browser smoke test. `bun audit` reports 0 vulnerabilities.

What deliberately does not exist: email delivery, a registered scheduler, a **production** deployment, a purchased domain, legal sign-off, a GitHub push, independently reproduced lab results and photos for 51 products (37 of those have honest record illustrations instead). Most products stay unrated because the independent evidence is not there yet. That is the honest state, not a broken feature.

## Quick start

```bash
bun install
bun run db:seed                                  # real product records only
bun run scripts/import-evidence.ts               # 34 verified reviews, then recalculate scores
bun run db:seed:demo                             # demonstration fixtures, in .data/demo.db only
bun run newsroom:run                             # fetch real feeds, store new items
bun run newsroom:drafts --limit 10               # prepare cited drafts (never publishes)
bun run audit:content                            # integrity audit, exit 1 on a hard failure
bun run scripts/worker.ts --due --dry-run        # what a research sweep would run
bun run dev                                      # http://127.0.0.1:8787
bun run scripts/generate-drafts.ts --kind releases   # draft machine-prepared articles
bun run verify                                   # type check + 306 tests
bun run research:report                          # daily automation report
bun run discover:rank                            # rank discovery leads
bun run newsletter:status                        # Get the Dirt. list and issues
bun run labs:tests                               # Potato Labs test catalogue (29 tests, 12 imported results)
bun run scripts/init-fresh-db.ts --db .data/fresh.db   # seed + public content seed into a fresh DB
bun run scores:audit                             # read-only SpudScore integrity audit
bun run secrets:check                            # scan public files for secrets/private data
bun run smoke                                    # start a temp server and check public/admin routes
bun run build                                    # dist/worker.js + site.manifest.json
bun run scripts/deploy-check.ts                  # pre-deploy checks (never deploys)
bun run sync:check                               # validate public seed, scores and media manifest
bun run sync:status --url http://127.0.0.1:8789  # hosted sync status (local workerd example)
bun run scripts/backup.ts                        # VACUUM INTO + row-count manifest
```

Requires Bun 1.1+ (developed on Bun 1.4). `wrangler dev` must run under **Node**, not Bun; see `docs/RUNTIME_VERIFICATION.md`.

A production-like local run needs a signing secret, or every form fails closed:

```bash
DEMO_MODE=0 SESSION_SECRET='local-only-secret-at-least-32-chars' bun run dev
```

`package.json` defines the main commands plus `db:init:fresh`, `seed:public:export`, `seed:public:import`, `scores:audit`, `secrets:check`, `smoke`, `launch:check`, `deploy:check`, `backup` and `restore:check`. The evidence import, research worker, draft generator and lab import run as scripts; see `docs/CI_AND_RELEASE.md`.

Create the owner account before using the admin:

```bash
OWNER_PASSWORD='a long unique password' bun run scripts/create-owner.ts you@example.com
```

## Repository map

```
src/
  index.ts            app shell: middleware, security headers, routes, errors
  lib/                schema, queries, auth, scoring, ingestion, scheduler,
                      editorial generators, formatting
  routes/             home, catalog, product, compare, editorial, pages, auth,
                      community, admin, queue, api, feeds
  views/              layout and HTML composition per area
data/                 seed definitions and evidence/reviews.ts (real reviews)
docs/                 ingestion, editorial automation, runtime verification,
                      privacy and terms drafts
public/               css, js, img (brand, icons, editorial art), og
scripts/              dev server, build, seed, worker, phase2 cycle, evidence
                      import, draft generator, backup, restore check, owner
migrations/           0001_init.sql … 0006_outreach.sql
data/seed/            public-safe content seed (no users, subscribers or private state)
labs/bench-runner/    portable Rust benchmark runner (std only)
.github/workflows/    CI: verify + security jobs
```

## Scripts and commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Local server on 127.0.0.1:8787 (override with `RP_PORT`), demo mode on by default |
| `bun run db:seed` | Insert or refresh real records only; removes demo fixtures |
| `bun run db:seed:demo` | Real records plus labelled demo fixtures (refused when `NODE_ENV=production`) |
| `bun run scripts/import-evidence.ts` | Import `data/evidence/reviews.ts` and recalculate affected scores |
| `bun run scripts/worker.ts --list` | List sources, permission status and due state |
| `bun run scripts/worker.ts --due --dry-run` | Show what a sweep would fetch |
| `bun run scripts/worker.ts --sweep --live` | Run due sources inside the time budget |
| `bun run scripts/phase2-cycle.ts` | Two-cycle ingest demonstration with dedupe proof |
| `bun run scripts/generate-drafts.ts --kind releases\|brief\|comparison` | Generate source-cited drafts |
| `bun run scripts/backup.ts` / `restore-check.ts` | Consistent backup, then a verified restore drill |
| `bun run test` / `typecheck` / `verify` | 306 tests, `tsc --noEmit`, both |
| `bun run build` | Bundle the Worker and write `site.manifest.json` |
| `bun run sync:check` / `sync:hosted` / `sync:status` / `sync:rollback` | Validate, apply, inspect or roll back public content on a hosted Worker |
| `bun run schema:export` | Regenerate `migrations/0001_init.sql` from `src/lib/schema.ts` |
| `bun run labs:tests` / `labs:import` | Potato Labs test catalogue (29 tests) and validated result import |
| `bun run scripts/audit-spudscore.ts` | Read-only SpudScore reproducibility audit |
| `bun run seed:public:export` / `import` | Maintain and import the public-safe content seed |
| `bun run scripts/init-fresh-db.ts --db <path>` | Build a fresh database from repo files only |
| `bun run smoke` / `secrets:check` | Public route smoke test; tracked-file secret scan |
| `bun run launch:check` / `deploy:check` | Pre-launch and pre-deploy gates (never deploys) |

Environment: `DEMO_MODE=0` hides every fixture row. Production must leave `DEMO_MODE` unset.

## Status

Version 0.8.0 "The First Harvest" on branch `release/0.8.0`. The Freebuff Sites **preview** is published at `https://therottenpotato-dg702w-preview.freebuff.site` and holds 63 products, 43 published articles, 54 accepted reviews, 171 snapshots, 88 score verifications, 12 benchmarks and 12 approved media records. Production (`https://therottenpotato-dg702w.freebuff.site`) is **not deployed or published**; `therottenpotato.freebuff.page` is not active. Nothing is pushed to GitHub, no domain has been bought, no email is sent and no permanent scheduled task is registered. See `PROJECT_STATE.md`, `docs/FREEBUFF_SITES.md`, `docs/CONTENT_SYNC.md` and `docs/RELEASE_REPORT_080.md`.

## Documentation

- `ARCHITECTURE.md` — stack, conventions, rendering and security contracts
- `PROJECT_STATE.md` — persistent project memory: verified, unverified, deferred
- `ROADMAP.md` — directive phases, evidence for each status, next 90 days
- `DEPLOYMENT.md` — Freebuff Sites path, secrets, domain, rollback, costs
- `OPERATIONS.md` — research scheduling, evidence refresh, queue triage, backups, incidents
- `CHANGELOG.md` — every release up to 0.8.0
- `docs/FREEBUFF_SITES.md` — verified hosting allowances, preview/production state and deploy/rollback steps
- `docs/CONTENT_SYNC.md` — authenticated, idempotent public-content sync and rollback
- `docs/NEWSROOM_OPERATIONS.md` and `prompts/` — reusable Freebuff newsroom procedures
- `docs/GITHUB_RELEASE_AUDIT_080.md` — what would become public and the owner approvals still needed
- `docs/RELEASE_REPORT_080.md` — v0.8.0 release report with evidence, costs, screenshots, blockers and GO/NO-GO
- `docs/OPERATIONAL_READINESS.md` — readiness reports and counts
- `docs/EDITORIAL_STANDARDS.md`, `docs/EDITORIAL_REVIEW_070.md` — editorial rules, quality gate and the 41-article review ledger
- `docs/POTATO_LABS_METHODOLOGY.md`, `docs/SPUDSCORE_AUDIT_070.md`, `docs/MEDIA_IMAGE_COVERAGE_070.md`
- `docs/SECURITY_AUDIT.md`, `docs/PUBLIC_EXPERIENCE_AND_A11Y.md`
- `docs/PRODUCTION_DEPLOYMENT.md`, `docs/OPERATING_COSTS.md`, `docs/LAUNCH_CHECKLIST.md`, `docs/CI_AND_RELEASE.md`, `docs/MANUFACTURER_OUTREACH.md`, `docs/CLOUDFLARE_AUTOMATION.md`
- `docs/NEWSLETTER.md`, `docs/POTATO_LABS.md`, `docs/DISCOVERY.md`, `docs/CATALOG_EXPANSION.md`, `docs/AUTOMATION_SCHEDULING.md`
- `SCORING_METHODOLOGY.md` — the published method, including the 1.1.0 change log
- `EDITORIAL_POLICY.md` — independence, sourcing, disclosure, corrections
- `DATA_SOURCES.md` — source registry, permissions, adapters, evidence rules
- `ASSET_MANIFEST.md` — brand assets and the generated editorial illustrations
- `docs/INGESTION.md`, `docs/EDITORIAL_AUTOMATION.md`, `docs/RUNTIME_VERIFICATION.md`

## Owner actions before launch

Full checklist with evidence gates: `docs/LAUNCH_CHECKLIST.md` and `docs/PRODUCTION_DEPLOYMENT.md`.

1. **Review what would become public** and approve the first push to `https://github.com/GoryGrey/therottenpotato` (see `docs/CI_AND_RELEASE.md` section 8). The repository is public; nothing has been pushed.
2. **Create the owner account** with `scripts/create-owner.ts` and a unique password. The local QA owner `owner@example.invalid` and its sessions have been removed from the working database; the hosted preview has no user, subscriber or admin rows.
3. **Set `SESSION_SECRET`** (32+ random characters) and `SITE_ORIGIN` (https origin) in staging/production; the Worker now refuses to run staging/production with demo mode, a weak secret or a placeholder origin.
4. **Legal review** of the privacy and terms drafts, editorial policy, publisher excerpt use and brand/domain clearance.
5. **Approve production hosting and the domain.** The preview is deployed on Freebuff Sites with D1; production is not deployed and no domain has been purchased. Review `docs/FREEBUFF_SITES.md` and `docs/RELEASE_REPORT_080.md` before publishing production.
6. **Choose and enable an email provider** for Get the Dirt. (Resend recommended; pricing and boundary settings in `docs/NEWSLETTER.md`). Delivery stays blocked until you do.
7. **Decide on the research schedule**: register the permanent Windows task with `scripts/install-task.ps1` or use an authenticated external trigger; the permanent task is not registered.
8. **Optional**: review the two new CC0 product photos and the RTX 5070 retail-display shot; copy the local operational database to production D1 with the documented export/import path (local SQLite and D1 do not sync automatically). The esbuild advisory is already fixed (`esbuild` 0.28.2, `bun audit` clean).

Nothing in this repository authorises a public launch.
