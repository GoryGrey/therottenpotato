# The Rotten Potato

**Digging beneath the hype.**

An independent technology intelligence platform: evidence-backed product ratings, reproducible testing and investigations into what AI tools, hardware, software and subscriptions actually deliver.

The review and comparison database is the product. Editorial content supports it. No paid scores, no corporate favoritism, no bullshit.

## What exists today

- A server-rendered platform on Hono + Cloudflare D1 with 43 real product records, 31 companies, 193 specification rows, 20 registered sources and 10 recorded marketing claims.
- A published, reproducible SpudScore methodology: independent reviewer aggregation, community ratings and Potato Labs verification as **separate channels**, with explicit evidence thresholds, confidence tiers and an honest "unrated" state.
- Product records, a comparison engine, category and company pages, search and filtering, an editorial CMS, four editorial divisions, Potato Labs records, the Rot Index, accounts, community reviews, moderation and a role-guarded admin dashboard.
- A research ingestion pipeline (GitHub releases, npm, opt-in RSS) with permission gating, dry runs, job logs and a local worker CLI. Nothing publishes itself.
- 59 automated tests, a clean type check and a deployable Worker bundle.

What deliberately does not exist: real independent reviews, real benchark results, real articles, a deployed site, a purchased domain, and any legal sign-off. The seeded catalogue is real; the evidence is not yet collected. Every product therefore shows as unrated. That is the honest state, not an unfinished feature.

## Quick start

```bash
bun install
bun run db:seed          # real product records only
bun run db:seed:demo     # adds clearly labelled demonstration fixtures
bun run dev              # http://127.0.0.1:8787
bun run verify           # type check + tests
bun run build            # dist/worker.js + dist/manifest.json
```

Requires Bun 1.1+ (developed on Bun 1.4). No other services.

Create the owner account before using the admin:

```bash
OWNER_PASSWORD='a long unique password' bun run scripts/create-owner.ts you@example.com
```

`create-owner.ts` is not a package script; it runs directly.

## Repository map

```
src/
  index.ts            app shell: middleware, security headers, routes, errors
  lib/                schema, queries, auth, scoring, ingestion, formatting
  routes/             catalog, product, compare, editorial, pages, auth,
                      community, admin, api, feeds, home
  views/              layout and HTML composition per area
data/                 seed definitions (real product facts; demo fixtures separate)
public/               css, js, img, og, manifest
scripts/              dev server, build, seed, schema export, owner creation,
                      research worker, feed smoke check
migrations/           0001_init.sql — generated mirror of src/lib/schema.ts
```

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Local server on 127.0.0.1:8787, demo mode on by default |
| `bun run db:seed` | Insert/refresh real records only; removes demo fixtures |
| `bun run db:seed:demo` | Real records plus labelled demo fixtures (refused when NODE_ENV=production) |
| `bun run test` | `bun test` — unit and render tests |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run verify` | typecheck then tests |
| `bun run build` | Bundle the Worker and write `dist/manifest.json` |
| `bun run schema:export` | Regenerate `migrations/0001_init.sql` from `src/lib/schema.ts` |

Environment: `DEMO_MODE=0` hides every fixture row. Production must leave `DEMO_MODE` unset.

## Status

Development environment only. Not deployed. No domain has been bought. No real evidence has been collected. See `PROJECT_STATE.md` for the exact status of each subsystem and `ROADMAP.md` for what comes next.

## Documentation

- `ARCHITECTURE.md` — stack, conventions, rendering and security contracts
- `PROJECT_STATE.md` — persistent project memory: verified, unverified, deferred
- `ROADMAP.md` — directive phases and the next 12 months
- `DEPLOYMENT.md` — Freebuff Sites path, secrets, domain, rollback, costs
- `OPERATIONS.md` — runbook, backups, incidents, quotas
- `CHANGELOG.md` — what shipped in 0.1.0
- `SCORING_METHODOLOGY.md` — the published scoring method, in full
- `EDITORIAL_POLICY.md` — independence, sourcing, disclosure, corrections
- `DATA_SOURCES.md` — source registry, permissions and ingestion rules
- `BRAND_GUIDELINES.md` — identity, voice and asset rules as implemented
- Public methodology and policy pages are generated at `/methodology`, `/hype`, `/editorial-policy`, `/data-sources`, `/privacy`, `/terms`

## Owner actions before launch

1. **Create the owner account** with `scripts/create-owner.ts` and a unique password. There is no default administrator.
2. **Set `SESSION_SECRET`** (32+ random characters). Admin writes fail closed without it.
3. **Set `SITE_ORIGIN`** to the canonical origin so canonical URLs, sitemap and feeds are absolute.
4. **Legal review** of the privacy and terms drafts, the editorial policy and the brand/domain clearance.
5. **Authorise deployment** and domain purchase. Neither has been done.
6. **Decide which sources to enable** for ingestion, after confirming their terms.

Nothing in this repository authorises a public launch.
