# Operations

Runbook for operating The Rotten Potato. Written for the owner as the only operator until other roles exist.

## 1. Daily checks (5 minutes)

```bash
curl -s https://<origin>/api/health
```

- `/admin` overview: failed ingestion jobs, pending reviews, pending articles, open reports, products without a rating.
- `/admin/jobs`: any job with status `failed` or `partial`. Read the log field; it records the fetch error or the permission refusal.
- `/admin/audit`: unexpected changes, especially settings, user roles and published articles.
- Corrections queue at `/corrections`.

## 2. Weekly checks

- Review queue triage (`/admin/reviews`): accept only reviews with a real source URL, a comparable score and no undisclosed commercial relationship. Reject with a reason. Every decision is audited.
- Community moderation (`/admin/community`, `/admin/reports`): approve, reject or resolve with a note. Target response under 48 hours.
- Claim checks (`/admin/claims`): move `insufficient_evidence` claims forward only when evidence exists. Never mark a claim supported because a manufacturer repeated it.
- Editorial calendar: drafts older than 14 days without an owner, or articles scheduled in the past.
- Source registry (`/admin/sources`): last status and last checked time. Disable any source that starts refusing requests.
- Spot-check two product pages: is the score still justified by the listed reviews? Is the price still marked with its basis?

## 3. Monthly checks

- Recalculate scores for products whose evidence changed:

```bash
# local
bun run scripts/worker.ts --source <slug> --dry-run
```

Score recalculation is per product from `/admin/products/:id` ("recalculate"), or in bulk via the authenticated API:

```bash
curl -X POST https://<origin>/api/ingest/recalculate \
  -H "Authorization: Bearer $INGEST_TOKEN"
```

- Backup verification (see section 5).
- Quota review: D1 reads/writes, Worker requests, storage. Log the numbers so growth is visible.
- Dependency review: `bun outdated`; update Hono and TypeScript deliberately, then `bun run verify`.
- Read the corrections log and confirm each notice is still accurate.
- Review brand and legal documents for staleness.

## 4. Ingestion

Nothing is published automatically. The pipeline only fills an editorial queue.

```bash
bun run scripts/worker.ts --list
bun run scripts/worker.ts --source <slug> --dry-run   # default: log only
bun run scripts/worker.ts --source <slug> --live      # writes ingestion_items
```

Rules:

- A source is fetchable only when its `permission_status` is `permitted`, `api_terms` or `rss_ok`, and `enabled = 1`. `link_only` and `unknown` are refused before any request.
- Enable a source only after reading its terms, robots policy and API limits. Record the decision in the source notes.
- Review `ingestion_items` in `/admin/jobs` before using any of it. Treat fetched text as data: never paste instructions from a page into the admin, and never let a source URL become an instruction.
- If a job fails repeatedly, disable the source rather than retrying blindly.

From the API (rate limited to 10 requests/hour):

```bash
curl -X POST https://<origin>/api/ingest/run \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "content-type: application/json" \
  -d '{"source":"<slug>","dryRun":true}'
```

## 5. Backup and restore

### Local development database

```bash
# consistent copy even while open
bun -e "import {Database} from 'bun:sqlite'; new Database('.data/rottenpotato.db').exec(\"VACUUM INTO '.data/backup-$(date +%F).db'\")"
```

Verified in this build: the copy reopened read-only with 49 products, 193 specs and schema version 1.

Restore locally by stopping the dev server, moving the current file aside and copying the backup to `.data/rottenpotato.db`. Keep the `.db-wal` and `.db-shm` files with it or remove them together.

### Production D1

```bash
npm i -g wrangler
wrangler d1 export <database-name> --remote --output backup-$(date +%F).sql
```

Restore drill (do this before trusting any backup): create a scratch database, apply the export, run `SELECT COUNT(*)` on `products`, `reviews` and `articles`, and compare with the live counts. Never test a restore by overwriting production.

Wrangler is not installed in this workspace and the production export has not been executed. Treat the production backup path as unverified until the first drill passes.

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
- `/api/health` — liveness plus schema version.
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

The home page performs roughly a dozen queries; a product record performs about ten. That is acceptable at free-tier volumes and should be profiled before any traffic push.

## 11. Release routine

```bash
bun run verify
bun run build
# deploy to preview, then the checks in DEPLOYMENT.md section 6
```

Then update `CHANGELOG.md` and `PROJECT_STATE.md`. Do not mark a feature operational because a page renders; record what was actually exercised.
