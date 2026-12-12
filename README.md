# The Rotten Potato

**Digging beneath the hype.**

An independent technology intelligence platform: evidence-backed product ratings, reproducible testing and investigations into what AI tools, hardware, software and subscriptions actually deliver.

The review and comparison database is the product. Editorial content supports it. No paid scores, no corporate favoritism, no bullshit.

## What exists today (version 0.2.0)

- A server-rendered platform on Hono + Cloudflare D1 with 43 real product records, 31 companies, 193 specification rows and 44 registered sources.
- **34 real, published independent reviews** from 22 source records, imported with publisher, author, date, exact score and quote. Five products now carry a **rated** SpudScore (Raspberry Pi 5 94.2, RTX 4070 Super 84.2, Mac mini M4 83.7, Arc B580 81.3, RTX 4060 67.3); three are provisional; the rest stay unrated.
- A published, reproducible methodology (v1.1.0): independent reviewer aggregation, community ratings and Potato Labs verification as separate channels, explicit evidence thresholds, confidence tiers and an honest "unrated" state.
- A scheduled research engine: six adapter types, conditional requests, per-source backoff, version detection, dedupe and a time-budgeted sweep. Two consecutive live cycles against GitHub Releases were verified (25 items and 25 versions, then `304` with zero duplicates).
- Source-grounded editorial automation: template generators for release drafts, a daily brief and comparison updates. Every claim is cited, every draft ends with a Sources list, and a human must approve it in the queue.
- Product records, comparison engine, category and company pages, search, editorial CMS, four divisions, Potato Labs, the Rot Index, accounts, community reviews, moderation and a role-guarded admin desk.
- Six original editorial illustrations, a rewritten homepage hierarchy and a documented asset library.
- 93 automated tests, a clean type check, a Worker bundle, and a verified workerd + D1 run with a backup/restore drill.

What deliberately does not exist: real product photography (all imagery is illustration), any published article (four machine-prepared drafts await approval), a deployed site, a purchased domain, laboratory testing, and legal sign-off. Most products are unrated because the independent evidence is not there yet. That is the honest state, not a broken feature.

## Quick start

```bash
bun install
bun run db:seed                                  # real product records only
bun run scripts/import-evidence.ts               # 34 verified reviews, then recalculate scores
bun run db:seed:demo                             # adds labelled demonstration fixtures
bun run scripts/worker.ts --due --dry-run        # what a research sweep would run
bun run dev                                      # http://127.0.0.1:8787
bun run scripts/generate-drafts.ts --kind releases   # draft machine-prepared articles
bun run verify                                   # type check + 93 tests
bun run build                                    # dist/worker.js + dist/manifest.json
bun run scripts/backup.ts                        # VACUUM INTO + row-count manifest
```

Requires Bun 1.1+ (developed on Bun 1.4). `wrangler dev` must run under **Node**, not Bun; see `docs/RUNTIME_VERIFICATION.md`.

`package.json` defines `db:seed`, `db:seed:demo`, `dev`, `build`, `test`, `typecheck`, `verify` and `schema:export`. The evidence import, research worker, draft generator, backup and restore checks are run directly as scripts; they are not aliased yet.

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
migrations/           0001_init.sql, 0002_phase2.sql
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
| `bun run test` / `typecheck` / `verify` | 93 tests, `tsc --noEmit`, both |
| `bun run build` | Bundle the Worker and write `dist/manifest.json` |
| `bun run schema:export` | Regenerate `migrations/0001_init.sql` from `src/lib/schema.ts` |

Environment: `DEMO_MODE=0` hides every fixture row. Production must leave `DEMO_MODE` unset.

## Status

Development environment only. Not deployed. No domain has been bought. No article has been published. See `PROJECT_STATE.md` for the status of each subsystem and `ROADMAP.md` for what comes next.

## Documentation

- `ARCHITECTURE.md` — stack, conventions, rendering and security contracts
- `PROJECT_STATE.md` — persistent project memory: verified, unverified, deferred
- `ROADMAP.md` — directive phases, evidence for each status, next 90 days
- `DEPLOYMENT.md` — Freebuff Sites path, secrets, domain, rollback, costs
- `OPERATIONS.md` — research scheduling, evidence refresh, queue triage, backups, incidents
- `CHANGELOG.md` — 0.1.0 and 0.2.0
- `SCORING_METHODOLOGY.md` — the published method, including the 1.1.0 change log
- `EDITORIAL_POLICY.md` — independence, sourcing, disclosure, corrections
- `DATA_SOURCES.md` — source registry, permissions, adapters, evidence rules
- `ASSET_MANIFEST.md` — brand assets and the generated editorial illustrations
- `docs/INGESTION.md`, `docs/EDITORIAL_AUTOMATION.md`, `docs/RUNTIME_VERIFICATION.md`

## Owner actions before launch

1. **Create the owner account** with `scripts/create-owner.ts` and a unique password. There is no default administrator.
2. **Set `SESSION_SECRET`** (32+ random characters). Admin writes fail closed without it.
3. **Set `SITE_ORIGIN`** to the canonical origin so canonical URLs, sitemap and feeds are absolute.
4. **Approve or reject the six generated illustrations**, especially the mascot illustration, which is an interpretation of your kit rather than the kit itself.
5. **Legal review** of the privacy and terms drafts, the editorial policy, publisher excerpt use and brand/domain clearance.
6. **Authorise deployment** and domain purchase. Neither has been done.
7. **Decide on a research trigger**: a local scheduled job or a free external cron calling `POST /api/ingest/sweep` with `INGEST_TOKEN`.

Nothing in this repository authorises a public launch.
