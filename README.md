# The Rotten Potato

**Your favorite tech company's least favorite website.**

We like technology. We're just not particularly interested in kissing anyone's ass.

An independent technology publication: evidence-backed product ratings, sourced news, our own benchmarks, and investigations into what AI tools, hardware, software and subscriptions actually deliver. The voice and the rules behind it live in `docs/BRAND_VOICE.md`, `docs/EDITORIAL_STYLE_GUIDE.md` and `docs/MASCOT_PERSONALITY.md`.

The review and comparison database is the product. Editorial content supports it. No paid scores, no corporate favoritism, no bullshit.

## What exists today (version 0.6.0)

The approved design is the site: heavy italic headlines, the mascot, provenanced product photos and original SVG diagrams where they are honest. Product pages, reviews, comparisons, search, the editorial divisions and seven named series all read the live database. Everything below was checked locally on 15 December 2026; nothing is deployed.

- A server-rendered platform on Hono + Cloudflare D1 with **62 real product records** (5 rated, 10 provisional, 47 unrated), 45 companies, 22 categories and 68 monitored research sources (65 enabled).
- **54 accepted independent reviews**, 47 with a comparable score. Rated: Raspberry Pi 5 90.2, RTX 4070 Super 85.3, Mac mini M4 84.6, Arc B580 80.9, RTX 4060 69.7. All 15 scored products have a fresh `ok` verification against their evidence.
- **Authentic product photography**: 10 products have an approved, licence-checked image with attribution stored. The other 52 show the honest "no verified image" placeholder.
- **41 published sourced articles** in seven series (What the Spud?!, Straight Outta GitHub, Cheap Shit That Works, Corporate Compost, The Potato Patch, Worth a Damn?, The Weekend Fry-Up), all passed through the `voice-1.0.0` gate. Nine carry a hero: two provenanced product photos and seven original, clearly labelled SVG diagrams/charts.
- **Homepage** with "Fresh out of the fryer" image cards, a series feature that rotates daily, "Recently published" and "What moved on the scoreboard". Article pages add series navigation, related reading, share links and a newsletter call to action.
- **Get the Dirt. newsletter foundation**: signup with explicit consent record, unsubscribe tokens, weekly issue composer and studio preview. **Delivery is blocked**: no email provider is connected and no issue can be sent.
- **Potato Labs framework** (`labs-1.0.0`): 7 categories and 25 defined tests with import validation and provenance rules. Zero measurements exist; `benchmarks` is empty and the pages say so.
- **Specialized discovery**: 14 beats and 49 discovery sources (39 feeds + 10 GitHub search queries) feeding a relevance-ranked lead queue. 1,485 news items stored; discovery never publishes.
- **One live automation cycle** ran all eight steps with exit 0 (newsroom, discovery, drafts, reviews, scores, catalog, health, summary); a repeat cycle added zero new rows and wrote zero duplicate items. A Windows task is documented but not registered.
- **Legacy pages rewritten in the public design**: privacy, terms, accessibility, data sources, contact, media kit and manufacturers.
- **A published, reproducible methodology** (v1.1.0) with three separate channels and an honest "unrated" state; a role-guarded studio at `/admin/newsroom`, `/admin/reviews`, `/admin/health`, `/admin/media` and `/admin/newsletter`.
- **180 automated tests**, a clean type check, a Worker bundle, and a content audit that exits 0 with 0 failures and 4 warnings.

What deliberately does not exist: licensed imagery for most products, email delivery, a registered scheduler, lab benchmarks, a deployed site, a purchased domain and legal sign-off. Most products stay unrated because the independent evidence is not there yet. That is the honest state, not a broken feature.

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
bun run verify                                   # type check + 180 tests
bun run research:report                          # daily automation report
bun run discover:rank                            # rank discovery leads
bun run newsletter:status                        # Get the Dirt. list and issues
bun run labs:tests                               # Potato Labs test catalogue (zero results today)
bun run build                                    # dist/worker.js + dist/manifest.json
bun run scripts/backup.ts                        # VACUUM INTO + row-count manifest
```

Requires Bun 1.1+ (developed on Bun 1.4). `wrangler dev` must run under **Node**, not Bun; see `docs/RUNTIME_VERIFICATION.md`.

A production-like local run needs a signing secret, or every form fails closed:

```bash
DEMO_MODE=0 SESSION_SECRET='local-only-secret-at-least-32-chars' bun run dev
```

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
| `bun run test` / `typecheck` / `verify` | 180 tests, `tsc --noEmit`, both |
| `bun run build` | Bundle the Worker and write `dist/manifest.json` |
| `bun run schema:export` | Regenerate `migrations/0001_init.sql` from `src/lib/schema.ts` |

Environment: `DEMO_MODE=0` hides every fixture row. Production must leave `DEMO_MODE` unset.

## Status

Version 0.6.0, development environment only. Not deployed. No domain has been bought. No email is sent and no scheduled task is registered. 41 articles are published locally. See `PROJECT_STATE.md` for the status of each subsystem and `docs/OPERATIONAL_READINESS.md` for the 0.6.0 completion report.

## Documentation

- `ARCHITECTURE.md` — stack, conventions, rendering and security contracts
- `PROJECT_STATE.md` — persistent project memory: verified, unverified, deferred
- `ROADMAP.md` — directive phases, evidence for each status, next 90 days
- `DEPLOYMENT.md` — Freebuff Sites path, secrets, domain, rollback, costs
- `OPERATIONS.md` — research scheduling, evidence refresh, queue triage, backups, incidents
- `CHANGELOG.md` — every release up to 0.6.0
- `docs/OPERATIONAL_READINESS.md` — 0.6.0 completion report, counts, blockers and screenshots
- `docs/NEWSLETTER.md`, `docs/POTATO_LABS.md`, `docs/DISCOVERY.md`, `docs/CATALOG_EXPANSION.md`, `docs/AUTOMATION_SCHEDULING.md`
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
