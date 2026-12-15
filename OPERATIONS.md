# Operations

Runbook for operating The Rotten Potato. Written for the owner as the only operator until other roles exist.

**Current state (v0.8.0):** the Freebuff Sites preview is published at `https://therottenpotato-dg702w-preview.freebuff.site`; production is not deployed. Public content is updated with the authenticated sync CLI, not by copying files or editing D1 directly.

## 1. Daily checks (5 minutes)

```bash
curl -s https://<origin>/api/health
```

- `/admin` overview: failed ingestion jobs, pending reviews, pending articles, open reports, products without a rating.
- `/admin/jobs`: any job with status `failed` or `partial`. Read the log field; it records the fetch error or the permission refusal.
- `/admin/audit`: unexpected changes, especially settings, user roles and published articles.
- `/admin/queue`: items needing review, machine-prepared drafts waiting for an editor, failed jobs.
- Corrections queue at `/corrections`.

## 1a. Content sync and rollback

```bash
bun run sync:check                                  # local validation: seed, scores, media hashes
bun run sync:status --url https://<origin>          # recent runs, counts, publication history
bun run sync:hosted --url https://<origin>          # apply the public seed incrementally
bun run sync:rollback --url https://<origin> --run <runId> --confirm
```

The token comes from `CONTENT_SYNC_TOKEN` or `.data/secrets/content-sync-token`; it is never printed. Sync only writes the public allowlist, never deletes remote rows, verifies scores and published-media digests, and records before-images for rollback. It never touches users, sessions, subscribers, newsletter issues, community, outreach or audit records. If the local network blocks the host, use a network that can reach it; the preview can also apply the bundled snapshot when `AUTO_APPLY_PUBLIC_SEED=1`.

Before a sync: run `bun run backup` and `bun run restore:check`. After a sync: check `/api/health`, the homepage, one product, one article and `/labs`. Roll back the run if the content is wrong; do not edit D1 by hand.

## 2. Weekly checks

- Review queue triage (`/admin/reviews`): accept only reviews with a real source URL, a comparable score and no undisclosed commercial relationship. Reject with a reason. Every decision is audited.
- Community moderation (`/admin/community`, `/admin/reports`): approve, reject or resolve with a note. Target response under 48 hours.
- Claim checks (`/admin/claims`): move `insufficient_evidence` claims forward only when evidence exists. Never mark a claim supported because a manufacturer repeated it.
- Editorial calendar: drafts older than 14 days without an owner, or articles scheduled in the past.
- Source registry (`/admin/sources`): last status and last checked time. Disable any source that starts refusing requests.
- Spot-check two product pages: is the score still justified by the listed reviews? Is the price still marked with its basis?

## 3. Monthly checks

- Refresh review evidence and recalculate. The import is idempotent: it upserts by `(product_id, url)` and recalculates the affected products.

```bash
DB_PATH=.data/rottenpotato.db bun run scripts/import-evidence.ts
```

Score recalculation is also available per product from `/admin/products/:id` ("recalculate"), or in bulk via the authenticated API:

```bash
curl -X POST https://<origin>/api/ingest/recalculate \
  -H "Authorization: Bearer $INGEST_TOKEN"
```

- Health of the research pipeline:

```bash
bun run scripts/worker.ts --health
curl -s https://<origin>/api/ingest/status | head
```

Watch `consecutive_failures`, `next_run_at` in the past for more than a day, and `last_item_count` dropping to zero for a source that used to return items.

- Backup verification (see section 5).
- Quota review: D1 reads/writes, Worker requests, storage. Log the numbers so growth is visible.
- Dependency review: `bun outdated`; update Hono and TypeScript deliberately, then `bun run verify`.
- Read the corrections log and confirm each notice is still accurate.
- Review brand and legal documents for staleness.

## 4. Research ingestion and scheduling

Nothing is published automatically. The pipeline only fills an editorial queue.

```bash
bun run scripts/worker.ts --list
bun run scripts/worker.ts --due                    # what is scheduled now
bun run scripts/worker.ts --sweep                  # dry run of due sources
bun run scripts/worker.ts --sweep --live --max 3 --budget 30000
bun run scripts/worker.ts --source <slug> --dry-run
bun run scripts/worker.ts --source <slug> --live   # writes ingestion_items and versions
bun run scripts/worker.ts --health                 # per-source success rate and staleness
```

**There is no cron in the product.** Freebuff Sites and Cloudflare Workers do not run the sweep for you. Choose one trigger and write it down:

- A scheduled task on the owner's machine: `bun run scripts/worker.ts --sweep --live` every 6 hours.
- An external free cron job: `POST /api/ingest/sweep` with `Authorization: Bearer $INGEST_TOKEN` and body `{"dryRun":false,"maxSources":5}`. The endpoint is dry-run by default and rate limited to 6 requests per hour.

A missed sweep is not a failure. Due sources stay due; `next_run_at` records when each should run, with backoff of 1h, 4h, 12h and 24h after failures.

Rules:

- A source is fetchable only when its `permission_status` is `permitted`, `api_terms` or `rss_ok`, and `enabled = 1`. `link_only` and `unknown` are refused before any request.
- Enable a source only after reading its terms, robots policy and API limits. Record the decision in the source notes.
- Review `ingestion_items` in `/admin/queue` before using any of it. Treat fetched text as data: never paste instructions from a page into the admin, and never let a source URL become an instruction.
- Conditional requests are automatic. A `304` is a healthy zero-item run, not an error.
- If a job fails repeatedly, disable the source rather than retrying blindly.

From the API (single source):

```bash
curl -X POST https://<origin>/api/ingest/run \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "content-type: application/json" \
  -d '{"source":"<slug>","dryRun":true}'
```

## 4a. Evidence refresh and the editorial queue

### Approving machine-prepared drafts

Drafts are created by deterministic templates from stored rows. They are accurate but formulaic, and they are never published automatically.

```bash
bun run scripts/generate-drafts.ts --kind releases --dry-run
bun run scripts/generate-drafts.ts --kind brief
bun run scripts/generate-drafts.ts --kind comparison --category gpus
```

The same actions are available at `/admin/queue` (editor or owner only, CSRF and same-origin checked, every action audited). Release drafts are capped at the two newest per product per run, and regeneration is idempotent.

Before approving a draft, check every one of these:

1. Every `[n]` resolves to a real URL in the Sources list, and the source supports the sentence.
2. No sentence claims a quality judgement, a score, a benchmark result or a price change that is not in the database.
3. The release version and date match the source, and the product is the one that was matched.
4. The "What we have not verified" paragraph is present and still true.
5. Rewrite the template prose where it reads like a template. The byline stays "The Rotten Potato Research Desk" and `ai_assisted` stays set, so the disclosure remains visible.

Then open the draft in `/admin/articles`, edit, and move it through review to published or scheduled. A correction after publication is recorded in the corrections log; never silently edit a published fact.

### Adding new review evidence

1. Open the publisher's review page and read the score. Do not infer, average or recall it.
2. Add a row to `data/evidence/reviews.ts` with publisher, author, exact URL, date, `scoreRaw`, `scoreScale`, a quote of 20 words or fewer, the exact variant reviewed, and `coi: true` if a sample was supplied.
3. If the outlet publishes no numeric score, set `scoreRaw` and `scoreScale` to `null`. The review still appears as coverage and contributes no weight.
4. Run `DB_PATH=.data/rottenpotato.db bun run scripts/import-evidence.ts`. Read the printed rating table; the import is idempotent.
5. If the score moved, check the snapshot history and any published article that quoted the old number. Correct it if needed.
6. Re-verify reviews as they age. The window is 48 months, so 2023 reviews of hardware that has since been revised need re-checking first.

Current state: 34 real reviews, 5 rated products, 3 provisional, 35 unrated, and 4 drafts waiting in the queue. None of the drafts is published.

## 5. Backup and restore

### Local development database

```bash
bun run scripts/backup.ts --label check
bun run scripts/restore-check.ts
```

`backup.ts` makes a consistent copy with `VACUUM INTO`, writes a JSON manifest with per-table
row counts, schema version, size and SHA-256, and refuses to overwrite an existing backup.
`restore-check.ts` restores the newest backup into a scratch database and verifies the SHA-256,
`PRAGMA integrity_check`, every table's row count and a few sample queries. It exits non-zero on
any mismatch.

Verified on 12 December 2026: 503,808-byte backup, SHA-256 matched, integrity `ok` on both
source and backup, all 30 tables matched. The source database was not modified.

Restore locally by stopping the dev server, moving the current file aside and copying the backup to `.data/rottenpotato.db`. Keep the `.db-wal` and `.db-shm` files with it or remove them together.

### Production D1

```bash
npm i -g wrangler
wrangler d1 export <database-name> --remote --output backup-$(date +%F).sql
```

Restore drill (do this before trusting any backup): create a scratch database, apply the export, run `SELECT COUNT(*)` on `products`, `reviews` and `articles`, and compare with the live counts. Never test a restore by overwriting production.

Wrangler 4.173.1 is installed as a devDependency and was used for the local workerd run. The
production D1 export has **not** been executed, because production is not deployed. The preview
D1 is live; treat the production remote path as unverified until the first drill passes. Workerd must be run with Node, not Bun
(`node node_modules/wrangler/bin/wrangler.js dev`).

## 6. Corrections

1. Confirm the error against the original source.
2. Fix the record (product field, claim status, article body).
3. Add a correction row with a plain description and date. Article corrections appear on the article and in `/corrections`; product corrections appear on the product record.
4. Never silently edit a published claim. If the conclusion changes, the correction says so.
5. If a score changes materially, recalculate and let the snapshot history show when.

## 7. Incidents

| Symptom | First action |
| --- | --- |
| 500 on every page | Check `/api/health`; if the database is unreachable, stop writes (unpublish if necessary) and check the D1 binding and quota |
| Admin writes rejected with a configuration error | `SESSION_SECRET` is missing or shorter than 16 characters. Set it and redeploy |
| All logins fail | Session table damage or a secret change; check `sessions` expiry. Rotating `SESSION_SECRET` does not invalidate sessions, so investigate the database |
| Suspected review bombing | Set the affected reviews to pending, pause new registrations if needed (no switch exists yet: restrict by disabling the review form or IP-level blocking at the edge), then investigate accounts |
| Abuse or spam wave | Rate limits are per isolate and reset on cold start; add edge-level protection, then fix in code |
| Source serves malicious content | Disable the source immediately; do not open its items in a browser session with admin rights |
| Leaked ingest token | Rotate `INGEST_TOKEN` in secrets and redeploy |
| Accidental demo data in production | Unpublish immediately, run the non-demo seed cleanup against the production database only with owner approval, then verify demo slugs return 404 |

There is no on-call rota and no external alerting. Detection depends on the owner checking the dashboard and health endpoint.

## 8. Secret rotation

| Secret | Cadence | Effect |
| --- | --- | --- |
| `INGEST_TOKEN` | Every 90 days or on suspicion | Workers using the old token get 401 |
| `SESSION_SECRET` | Annually or on suspicion | Outstanding CSRF tokens invalid; users reload forms; sessions survive |
| Owner password | On suspicion | Use the owner account flow; server-side sessions can be revoked by deleting rows in `sessions` |

Never put a secret in a source file, a commit, a log line or a screenshot. Rotate after any accidental exposure.

## 9. Monitoring available today

- `audit_log` — every administrative mutation with actor, entity and time (`/admin/audit`).
- `ingestion_jobs` and `ingestion_items` — every run, its counts, status, error and log (`/admin/jobs`).
- `/admin` counts — pending work and failed jobs.
- `/admin/queue` — ingestion items awaiting review and machine-prepared drafts.
- `/api/health` — liveness plus schema version.
- `/api/ingest/status` — due count, per-source health, last error and recent sweeps (public, no secrets).
- `ingestion_sweeps` — why a sweep stopped, and what it skipped.
- Application error logging — `console.error` from the Worker; available in the host's log view only.

Missing: uptime monitoring, error tracking, real-user performance metrics, alerting, log retention policy, traffic analytics and per-query timing. Adding uptime checks and error tracking is the highest-value operational gap.

## 10. Quotas to watch

| Resource | Why it matters | Mitigation |
| --- | --- | --- |
| Worker requests/day | Every page view is a request | Cache public pages at the edge; keep HTML small |
| D1 row reads/day | Catalogue and home queries read many rows | Add indexes (already present on slugs, categories, scores); cache aggregates |
| D1 row writes/day | Ingestion and community submissions | Batch seed writes; cap ingestion items |
| D1 storage | Reviews, articles, job logs grow forever | Prune `ingestion_items` older than 90 days; archive `audit_log` |
| R2 storage (if enabled) | Media assets | Compress before upload; set a retention rule |

The home page performs roughly a dozen queries; a product record performs about ten. That is acceptable at free-tier volumes and should be profiled before any traffic push. Verified free-tier figures (Workers 100k requests/day and 10 ms CPU, D1 5M rows read/day, 100k rows written/day, 5 GB; R2 10 GB) are recorded with documentation links in `docs/RUNTIME_VERIFICATION.md`. The schema bootstrap now runs statements one at a time and is cached per isolate, but 10 ms CPU has not been measured on Cloudflare.

## 11. Release routine

```bash
bun run verify
bun run build
# optional: verify on the real runtime first (Node, not Bun)
node node_modules/wrangler/bin/wrangler.js dev --port 8792 --local
# then the checks in DEPLOYMENT.md section 6
```

Then update `CHANGELOG.md` and `PROJECT_STATE.md`. Do not mark a feature operational because a page renders; record what was actually exercised.
