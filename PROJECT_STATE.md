# Project state

**Date:** 2026-12-12
**Version:** 0.2.0 (Phase II)
**Environment:** local development only. Not deployed. No domain. No legal sign-off.

This file is the persistent record of what is done, how it was checked, and what remains. Status labels are strict:

- **Verified** — checked by running it in this workspace (test, HTTP request, build, query, browser session, live fetch).
- **Reported** — checked by the workstream that built it, not re-run independently.
- **Unverified** — implemented but not executed end to end.
- **Demo only** — exists only as isolated fixture data.
- **Deferred** — not built.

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

1. **No licensed product photography.** Every image is an original illustration. Product pages have no photograph of the product, and nothing pretends otherwise. `public/img/editorial/mascot-editorial.webp` is a generated interpretation and needs owner approval.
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
| Illustration approval | Brand consistency | Six generated images in use as editorial art, mascot pending approval |
| Automated publication | Editorial credibility | Not supported; human approval required |
| Monetisation | Independence guarantees | Infrastructure only, all switches off |

## 9. Next steps in dependency order

1. Approve or reject the six illustrations; replace `mascot-editorial.webp` if it does not match the approved character.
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
