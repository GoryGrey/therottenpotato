# Phase II verification report

Date: 2026-12-12. Scope: the Phase II directive. Phase I results are in `VERIFICATION.md`.

This report separates what I ran from what I only read. Nothing here was deployed. No domain was bought. No paid service was enabled.

## Summary

Phase II produced a working research engine, the first real evidence-backed ratings, a human-gated editorial pipeline, a stronger homepage and a verified Workers runtime. Two production-blocking runtime defects were found and fixed. Five products now carry a real SpudScore from 3–4 independent reviews each.

Known gaps that matter most: no licensed product photography, no cron on the host, most products remain unrated for lack of scored reviews, and generated drafts are formulaic and need an editor.

## Automated checks

| Check | Result |
| --- | --- |
| `bun run typecheck` | Pass, 0 errors |
| `bun test` | 93 pass, 0 fail, 274 assertions (5 files) |
| `bun run build` | Pass: `dist/worker.js` (about 507 kB) + `dist/manifest.json` |
| workerd + local D1 | Pass after two schema fixes (see below). Wrangler must run under Node, not Bun |

## Route matrix (curl, `DEMO_MODE=1`, port 8787)

| Route | Status | Note |
| --- | --- | --- |
| `/`, `/products`, `/products?category=gpus`, `?rating=rated`, `?sort=score&page=2` | 200 | rated filter returns the 5 evidence-backed products |
| `/categories`, `/category/gpus`, `/companies`, `/company/nvidia` | 200 | |
| `/product/nvidia-geforce-rtx-4070-super` | 200 | overall 84.2, rated, high confidence, 4 reviews |
| `/product/demo-fixture-gpu-alpha` | 200 | demo row visible only in demo mode |
| `/search?q=raspberry` | 200 | |
| `/compare?products=nvidia-geforce-rtx-4070-super,nvidia-geforce-rtx-4060` | 200 | |
| `/daily-rot`, `/deep-fried`, `/fresh-spuds`, `/labs`, `/rot-index`, `/methodology`, `/hype` | 200 | |
| `/about`, `/contact`, `/privacy`, `/terms`, `/corrections`, `/data-sources`, `/manufacturers`, `/media-kit`, `/advertise`, `/accessibility` | 200 | |
| `/robots.txt`, `/sitemap.xml`, `/rss.xml`, `/og/product-*.svg` | 200 | correct content types |
| `/api/health`, `/api/products`, `/api/releases` | 200 | JSON, no demo rows |
| `/admin`, `/admin/queue` signed out | 303 | redirect to login |
| `/nonsense-page` | 404 | |

## Browser session (real Chromium, Local browser tab)

1. Signed in at `/login` with a temporary owner account created by `scripts/create-owner.ts`.
2. `/account` loaded, session cookie set, header switched to the user menu.
3. `/admin/queue` rendered with the control-room nav, counters and generators.
4. Pressed **Release drafts**. The POST redirected with a result and drafts were created.
5. Confirmed in the database: drafts present, `ai_assisted = 1`, `status = in_review`, sources listed.

Not tested in a browser: community review submission and moderation, product editing, settings, article publishing, mobile layout of every page. Those were exercised over HTTP by the workstream that built them; treat the browser evidence as limited to the session above.

## Independent audit

An adversarial auditor recomputed a score by hand and compared it with the stored snapshot: RTX 4070 Super weights 0.2515 / 0.2138 / 0.1869 / 0.2710 give 84.19 against the stored 84.2. The auditor also confirmed that COI reviews are excluded but visible (Arc B580 counts 3 of 4), the version-mismatch review is excluded (Orange Pi 5 stays unrated), unscored reviews contribute nothing, demo isolation holds on 11 routes with `DEMO_MODE=0`, and CSRF, origin, RBAC, XSS and traversal probes all behave.

The audit found three correctness defects in the research engine. All three were fixed and re-checked:

1. The ingestion cursor was saved before the items were stored, so a failed write could hide a release permanently. The cursor now advances only after commit.
2. Duplicate re-sweeps appended a `'duplicate'` row per item, growing the queue without limit. Duplicates now update the existing row.
3. Release-note text reached drafts with markdown link syntax and URLs. The cleaner now removes them and ends excerpts at a sentence boundary.

It also found that draft candidates were ordered by insertion time, so a backfill drafted the oldest releases. Candidates are now ordered by recorded release date; the current drafts are Ollama 0.40.22 and 0.40.21.

Remaining audit findings, accepted and documented rather than fixed: no licensed product photography; `'unsafe-inline'` in the CSP for JSON-LD; in-memory rate limits; session rows are not revoked on every new login; `/api/ingest/status` is public; a dry-run sweep still writes job rows.

## Real evidence and ratings

34 published reviews from 19 outlets across 14 products were imported from `data/evidence/reviews.ts`. Every score was read on the publisher's page and every row links to it.

| Product | SpudScore | Status | Reviews counted |
| --- | --- | --- | --- |
| Raspberry Pi 5 (8GB) | 94.2 | rated | 3 (PCMag 5/5, Pocket-lint 4.5/5, XDA 9/10) |
| NVIDIA GeForce RTX 4070 Super | 84.2 | rated | 4 |
| Apple Mac mini (M4) | 83.7 | rated | 4 |
| Intel Arc B580 | 81.3 | rated | 3 of 4 (PCMag excluded: supplied sample) |
| NVIDIA GeForce RTX 4060 | 67.3 | rated | 3 |
| ChatGPT Plus | 90.0 | provisional | 1 |
| Beelink SER8 | 82.4 | provisional | 2 of 3 (Notebookcheck excluded: supplied sample) |
| Claude Pro | 70.0 | provisional | 1 |
| Claude Code, GitHub Copilot, Cursor, Ollama, Raspberry Pi Zero 2 W, Orange Pi 5 | — | unrated | no scored evidence in the window |

Six products that have real reviews but no numeric score stay unrated. That is the intended behaviour.

## Research cycles (live network)

Source: `github-ollama-releases` (public GitHub Releases API).

| Cycle | Result |
| --- | --- |
| 1 | 25 items fetched, 25 linked to the Ollama record, 25 `product_versions` rows |
| 2 | `304 Not Modified`, 0 new items, 0 duplicate versions, queue unchanged |

Second demonstration run on a separate seeded database: cycle 1 `found=25 created=25 linked=25 versions=25`; cycle 2 `notModified=yes`, no duplicates.

A sweep with a time budget ran three due sources and left the rest for later, proving `next_run_at` defers work instead of re-fetching everything.

## Runtime and backup

- `wrangler dev` under Bun returns 503 for every request; it works under Node 24. Documented in `docs/RUNTIME_VERIFICATION.md`.
- workerd served `/`, `/products`, product, search, compare, methodology, labs, rot index, feeds, OG card, API and static assets with the correct headers. Demo rows 404.
- D1 persistence proved with a settings write visible after restart.
- Backup: `VACUUM INTO` produced a 503,808-byte copy of 30 tables; restore check matched row counts and SHA-256 and reported `integrity ok`. Source database untouched.

## Working-tree fixes made during this verification

| Defect | File |
| --- | --- |
| Cursor saved before commit | `src/lib/ingest.ts` |
| Duplicate rows on every sweep | `src/lib/ingest.ts` |
| Markdown and URLs leaking into drafts | `src/lib/editorial.ts` |
| Oldest release drafted first | `src/lib/editorial.ts` |
| Six release drafts per backfill | `src/lib/editorial.ts` |
| Settings branding ignored by the shell | `src/index.ts`, `src/views/layout.ts` |

## Not verified

- Real Cloudflare D1 and R2 (only local workerd and the Bun shim).
- Production deploy, custom domain, HTTPS cookie flag.
- Email, password reset, newsletter.
- Scheduled execution: no cron exists on the host; this was not simulated as if it did.
- Screen-reader testing and a full accessibility audit.
- Mobile and tablet layout. Screenshots were taken at 1440 px only; the browser tool ignored the viewport override, so no small-width view exists.
- Licensed product photography, because no licensed photography exists.

## Required owner actions

1. Set `SESSION_SECRET` (32+ characters) and run `bun run scripts/backup.ts` before the first real content.
2. Decide the mascot illustration (approve or replace) and rule on licensed product imagery.
3. Authorise or reject deployment and domain purchase.
4. Choose the trigger for research sweeps: a local scheduled task or an external cron that calls `POST /api/ingest/sweep` with `INGEST_TOKEN`.
5. Legal review of the privacy and terms drafts before any public launch.

## Estimated cost

Zero at current scale on Freebuff Sites plus the native Cloudflare free tiers (Workers 100k requests/day, 10 ms CPU; D1 5M rows read/day, 100k rows written/day, 5 GB; R2 10 GB). The first limit growth will meet is D1 rows read, then Worker CPU. Verify against current provider pricing before launch.
