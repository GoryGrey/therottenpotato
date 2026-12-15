# Automation on Cloudflare: what can run where

Status: **planning document, nothing deployed.** No Cloudflare resource, cron
trigger, domain or Worker was created for this version. This page describes how
the research workflow should operate when the publication is deployed, and what
must change first.

Producer limits below were read from Cloudflare's documentation on 15 December
2026. They are provider limits, not measurements of this application: the
application has not been run against production D1 or a Cron Trigger.

Sources:

- Workers limits: <https://developers.cloudflare.com/workers/platform/limits/>
- Cron Triggers: <https://developers.cloudflare.com/workers/configuration/cron-triggers/>
- D1 limits: <https://developers.cloudflare.com/d1/platform/limits/>
- D1 Time Travel: <https://developers.cloudflare.com/d1/reference/time-travel/>
- D1 import and export: <https://developers.cloudflare.com/d1/best-practices/import-export-data/>
- D1 pricing: <https://developers.cloudflare.com/d1/platform/pricing/>

## The one fact that decides the architecture

> The local SQLite file `.data/rottenpotato.db` and the production D1 database
> do **not** synchronise. They are two separate databases.

Nothing copies rows between them. A daemon cycle on the owner's machine writes
to `.data/rottenpotato.db` and leaves production untouched. An editor action in
the deployed studio writes to D1 and leaves the local file untouched. Data moves
only by an explicit export and import, described below.

The local daemon (`scripts/research-daemon.ts`) also cannot run inside a
Cloudflare Worker:

- it is a long-lived loop with cycles and waits, while a Worker invocation is
  short-lived;
- it reads and writes local files (lock file, JSONL log, heartbeat file,
  report under `.data/logs/`) and spawns other Bun processes for the review,
  score and catalogue steps;
- the local pipeline uses `bun:sqlite` through `scripts/d1-shim.ts`, while the
  deployed Worker uses the `DB` binding to D1.

So "scheduled automation" has two possible homes, and the choice is per task.

## Provider limits that matter (checked 15 December 2026)

| Limit | Workers Free | Workers Paid |
| --- | --- | --- |
| Cron Triggers per account | 5 | Much higher (1,000 on the limits page checked) |
| CPU time per cron invocation | **10 ms** | 30 s for schedules under 1 hour, 15 min for hourly or less frequent |
| Wall time per invocation | 15 min | 15 min |
| Subrequests per invocation | 50 | 10,000 |
| D1 database size | 500 MB per database (5 GB storage per account) | 10 GB per database |
| D1 rows read | 5 million per day | 25 billion per month included |
| D1 rows written | 100,000 per day | 50 million per month included |
| D1 queries per Worker invocation | 50 | 1,000 |
| D1 Time Travel history | 7 days | 30 days |
| Cron finest resolution | 1 minute, UTC only | 1 minute, UTC only |
| Cron trigger change propagation | up to 15 minutes | up to 15 minutes |

Two consequences follow directly from the table:

1. **A Cron Trigger is a clock, not a worker process.** On the Free plan each
   scheduled invocation gets 10 ms of CPU. Fetching an RSS feed is waiting (I/O),
   but parsing a 400-item XML document or hashing every headline is CPU work and
   can exceed 10 ms. A cron handler must do one tiny bounded thing per tick, or
   call an existing authenticated endpoint.
2. **The 100,000 rows-written-per-day budget is shared by the whole database.**
   A daily summary or a review acceptance writes almost nothing. A full feed
   sweep that stores hundreds of `news_items` can spend a noticeable part of a
   day's write allowance if it runs often.

Cloudflare's docs also note that a failed cron run is not retried
automatically. Our own daemon retries a failed step once and records the
failure; a cloud worker would need the same reporting in `audit_log` or a small
`settings` heartbeat before it could be trusted.

## Which tasks should run where

| Task | Home now | Cloudflare-native option later | Why |
| --- | --- | --- | --- |
| Fetch mainstream RSS/Atom feeds and store new items | Local daemon (`newsroom` step) | `scheduled()` handler with a small per-tick feed budget, or an external cron calling `POST /api/ingest/sweep` with `INGEST_TOKEN` | XML parsing and fuzzy duplicate checks are CPU-heavy for a 10 ms Free budget. I/O waits are not charged, so one or two small feeds per tick may fit on Paid; on Free, test before relying on it. |
| Specialized discovery (14 beats, GitHub search) | Local daemon (`discovery` step) | Same as above, ideally one source per invocation | Many feeds/queries in one run would exceed Free CPU and the 50-subrequest limit. |
| Draft generation from stored leads | Local daemon (`drafts` step) | Not recommended on Free | Reads and writes article rows and runs the brand-voice check. Free CPU is too tight for a batch. Keep human review in the loop either way. |
| Review harvesting and acceptance | Local daemon (`reviews` step) | Possible on Paid only | Fetches publisher pages, checks robots.txt and parses JSON-LD. Each page is a subrequest; 50 per run on Free is the hard cap. |
| Score verification and recalculation | Local daemon (`scores` step) | Optional, paid, or manual | Every scored product is recomputed against stored reviews. Writes a verification row per product. |
| Catalogue refresh | Local daemon (`catalog` step) | Not needed | Reads the seed files in `data/`, which exist only in the repository, not in D1. |
| Media acquisition | Owner only | Never automatic | Every image needs a human approval decision. |
| Daily report and daemon heartbeat | Local daemon | Cloudflare log push or a `scheduled()` heartbeat row | The report is a local Markdown file under `.data/logs/reports/`. The daemon now also stores its heartbeat in `settings` (`daemon.heartbeat`), which the deployed Worker can read. |
| Newsletter issue sending | Disabled | Not yet | No email provider is connected; sending stays blocked. |
| Cleansing / retention of old leads | Local CLI | Optional | No production schedule is required for this yet. |

The dashboard at `/admin/newsroom` reads the same stored rows in either
environment. It does not require a local daemon to be running; a Worker
deployment reads the `daemon.heartbeat` row saved by the last local cycle and
flags it when it is stale (over 36 hours by default) or failed.

## Three workable operating models

### Model A — local research, deliberate publish (recommended first)

1. The owner-machine daemon runs one bounded live cycle every 30 minutes through
   Windows Task Scheduler (not registered yet; see `docs/AUTOMATION_SCHEDULING.md`).
2. It writes only to `.data/rottenpotato.db`: new leads, cited drafts, review
   candidates, verification rows and the daily report. It never publishes.
3. The owner reviews drafts in the local studio. When content is ready to go
   live, it is promoted to the production D1 database by a deliberate export
   and import (below), followed by a normal deploy.
4. Production stays read-mostly. This keeps the Free plan limits away from the
   heavy research work and means the public site cannot be changed by a buggy
   scheduled job.

Trade-off: moving content to production is a manual step. No rows appear on the
live site until that step is run.

### Model B — production studio, local research

1. Editors use the deployed studio. Reviews, corrections and editorial
   decisions are written directly to D1.
2. Research still runs locally, but local rows are not automatically in
   production. Either an editor re-creates the draft in the production studio,
   or the owner imports only the needed rows.
3. Better than Model A for a team, but local and production drift apart unless
   one direction is chosen as the source of truth for each table.

### Model C — Cloudflare-native lighter automation

1. Add a `scheduled(controller, env, ctx)` export to the Worker alongside
   `app.fetch`. The current entry point does not have one.
2. Configure at most a few Cron Triggers (5 per account on Free) and run a
   small bounded unit per tick using the D1 binding.
3. Keep the local daemon only for the parts that need files or subprocesses
   (catalogue refresh, media, long reports).

This is a real code change and needs testing on workerd with real D1, not just
on the local Bun shim. It should not be switched on before that test.

## Moving data between local SQLite and D1

These are the documented paths. None of them has been run against a production
database in this version, and none should be run without an owner decision and
a backup first.

### Local SQLite backup (works today)

```bash
bun run scripts/backup.ts --label pre-import
bun run scripts/restore-check.ts
```

`scripts/backup.ts` uses `VACUUM INTO` and writes a SHA-256 manifest with row
counts. Keep that backup until the import is verified.

### Local data to D1 (for an initial or staged import)

A plain SQL dump of the local database can be produced with SQLite tooling
(`sqlite3 .data/rottenpotato.db .dump > .data/import.sql`) or with a small
exporter. Then:

```bash
# Apply the schema migrations first (0001..0005), then import data.
wrangler d1 migrations apply rotten-potato --remote
wrangler d1 execute rotten-potato --remote --file=.data/import.sql
```

Caveats to check before running:

- A full SQLite `.dump` includes `BEGIN TRANSACTION`/`COMMIT` and table DDL.
  Check that the dump excludes sqlite internal tables and that D1 accepts the
  file within the import size limit (Cloudflare documents up to 5 GiB through
  `wrangler d1 execute --file`).
- Do not import operational tables that contain secrets or personal data into a
  public-facing database without a reason. `sessions`, `users` and
  `newsletter_subscribers` are the sensitive ones. In particular, never import a
  test account or a local owner password hash into production; create the
  production owner separately.
- Importing an existing database over a live one can overwrite rows. Take a D1
  export first:

  ```bash
  wrangler d1 export rotten-potato --remote --output=.data/backups/d1-before-import.sql
  ```

- The local schema is created idempotently by the application at runtime
  (`ensureSchema` plus module-level `ensure...Schema` functions). Migrations
  `0001`–`0005` describe the same schema for a fresh D1 database, but the
  runtime bootstrap is what currently creates late columns such as `article`
  series/voice columns and `news_items.beat`. Verify the target schema before
  importing data that depends on those columns.

### D1 back to local or staging

```bash
wrangler d1 export rotten-potato --remote --output=.data/d1-export.sql
```

The result is SQL, not a SQLite file. It can be applied to a fresh local
database with `bun`/SQLite tooling or to a local wrangler D1 database with
`wrangler d1 execute <name> --local --file=...`. It is also the format to keep
for an off-account backup.

### Point-in-time recovery (D1 Time Travel)

D1 keeps automatic history: 7 days on Free, 30 days on Paid. It is always on
and restoring does not cost extra. Use it for an accidental delete or bad
migration before trying a manual restore:

```bash
wrangler d1 time-travel --help
```

(Check the exact subcommand against your installed Wrangler version; this
version did not run it against a real D1 database.)

## Required worker-side changes before any cloud schedule

1. **`scheduled` handler.** `src/index.ts` exports the Hono app as the default
   export. A Worker Cron Trigger needs `export default { fetch: app.fetch,
   scheduled(controller, env, ctx) { ... } }` (or an additional named handler
   wired in the Wrangler entry). Not implemented in this version.
2. **A bounded cloud job runner.** Reuse `runDue()` from `src/lib/scheduler.ts`
   inside the scheduled handler with a small `maxSources` and `budgetMs`, and
   write a heartbeat/audit row so a failure is visible. It must not call the
   local daemon scripts.
3. **Secrets.** `SESSION_SECRET`, `INGEST_TOKEN` and any future email key go in
   `wrangler secret put`, never in the repository. The local `.env` is ignored
   by Git.
4. **Test on workerd with local D1** before deploying a trigger:
   `wrangler dev` and a manual trigger invocation, then check the writes and
   the audit row.
5. **Keep the owner approval gate.** Providing `Cron Triggers` in
   `wrangler.jsonc` is a deployment choice. Nothing in this repository or task
   script registers a cloud schedule automatically.

## What is not done

- No `scheduled()` handler, no `triggers.crons` entry, no deployed Worker.
- No production D1 database, no secret set, no import or export run against
  Cloudflare.
- The daemon heartbeat is stored in local `settings` only after a cycle runs
  with the new daemon. The production database will show "not stored in this
  database yet" until a heartbeat row is written there.
- No automated sync between `.data/rottenpotato.db` and D1 exists, by design.
