# Research and ingestion pipeline

The pipeline discovers published information (releases, model cards, preprints,
technology news), cleans it, deduplicates it, links it to product records and
queues it for an editor. It does not score and it does not publish.

## Design rules

1. **Fetched content is data, never instructions.** Markup is stripped, text is
   truncated, and nothing in a feed can trigger an action beyond a queue row.
2. **Nothing publishes automatically.** Every discovered item lands in
   `ingestion_items` with a status an editor must resolve.
3. **Permission first.** A source is fetched only when it is enabled *and* its
   `permission_status` is one of `permitted`, `api_terms` or `rss_ok`.
   `link_only`, `unknown` and `blocked` are refused before any network call.
4. **Runs never throw.** Every outcome is written to `ingestion_jobs` with a
   readable log, and failures schedule a retry.
5. **No invented facts.** Versions are recorded only when an adapter can state
   them from release metadata. Review scores are never inferred.

## Source registry

`data/sources.ts` seeds the registry. Fields that matter to automation:

| Field | Meaning |
| --- | --- |
| `kind` | Which adapter to use (`github_releases`, `npm_package`, `rss`, `huggingface_models`, `arxiv`, `http_json`) |
| `endpoint` | Adapter input: `owner/repo`, package name, feed URL, arXiv query, or JSON URL |
| `permission_status` | Whether retrieval is permitted |
| `reliability` | Editorial weight for later review aggregation (not a rating) |
| `enabled` | Operator switch. Seeded `1` only for metadata APIs; RSS starts on for three feeds only |
| `schedule` | Optional interval (`30m`, `6h`, `1d`, `7d`). Default 6h |
| `next_run_at` | Written by the pipeline; the scheduler only runs sources that are due |
| `consecutive_failures` | Retry ladder position |

Permission statuses:

| Status | Allows retrieval | Used for |
| --- | --- | --- |
| `permitted` | Yes | explicit permission or an open licence |
| `api_terms` | Yes | public APIs with published terms (GitHub, npm, Hugging Face, arXiv) |
| `rss_ok` | Yes | public RSS/Atom feeds, headline + link + date only |
| `link_only` | No | publications we cite but do not retrieve |
| `unknown` | No | contact required |
| `blocked` | No | do not retrieve |

## Adapters

| Adapter | Endpoint | Stores | Notes |
| --- | --- | --- | --- |
| `github_releases` | `owner/repo` | tag, title, URL, published date, cleaned changelog excerpt, version | Authoritative about *what shipped*, not quality |
| `npm_package` | package name | version, publish date, package URL | Metadata only |
| `rss` | feed URL | title, link, date, cleaned description | Handles RSS and Atom; discovery only |
| `huggingface_models` | optional search term | model id, URL, last modified, pipeline tag, download and like counts | Publisher metadata, treated as manufacturer information |
| `arxiv` | query, e.g. `cat:cs.AI OR cat:cs.LG` | arXiv id, title, abs URL, date, abstract prefix | Preprints are preliminary evidence |
| `http_json` | https JSON URL | `{id,title,url,date,summary}` array (or `items[]`/`data[]`) | Refuses non-https endpoints |

Every request sends a descriptive user agent:
`TheRottenPotatoResearchBot/0.2 (+https://therottenpotato.com/data-sources; contact: research@therottenpotato.com)`.
Each fetch has a 15 second timeout and a 25 item cap per run.

## Incremental fetching

Sources that support validators get conditional requests:

1. First successful run stores `ETag` / `Last-Modified` in `ingestion_cursors`
   (one row per source, JSON).
2. Later runs send `If-None-Match` / `If-Modified-Since`.
3. A `304 Not Modified` is recorded as a success with zero items and writes no
   rows. It still schedules the next interval.

Dry runs never store a cursor, so a demonstration cannot make the next real run
skip data.

## Deduplication

For each source, an item is a duplicate when either its external id or its URL
already exists in `ingestion_items` (any previous job). Duplicates are logged
and, on a live run, recorded with status `duplicate` for audit. They never enter
the editorial queue twice.

Detected versions are deduplicated by `UNIQUE(product_id, version, source_url)`
in `product_versions`.

## Product matching

The item title plus the adapter hint (repository, package or model id) is
compared against product names and families after normalisation. The longest
match wins. A release that matches nothing is queued as `needs_review` when the
adapter knows its origin, or `new` otherwise.

Limits, stated honestly:

- Matching is lexical, not semantic. A marketing rename breaks it.
- A repository can publish several products; the pipeline links to the best
  title match and leaves the rest for an editor.
- No item is attached to a *different version* of a product automatically
  beyond the `product_versions` row.

## Retry and scheduling

- **Success:** failures reset to 0, `last_error` cleared, `next_run_at` set to
  now + interval (default 6h, or the source's `schedule`).
- **Failure:** `consecutive_failures` increments, `last_error` records the
  message, and `next_run_at` moves out by 1h, 4h, 12h, then 24h (cap).
- **Skipped** (disabled, permission refused, no adapter, missing endpoint): the
  attempt is logged; no retry is scheduled and no failure is counted.
- **Dry run:** records `last_status`/`last_error` but never moves the schedule
  and never increments failures.

A sweep (`runDue`) runs due sources in order, sequentially, inside a time budget
(default 60s). When the budget is exhausted the sweep stops and leaves the rest
due for the next run; `ingestion_sweeps` records why.

There is no cron on Cloudflare Workers or Freebuff Sites. The sweep is therefore
triggered explicitly:

- locally: `bun run scripts/worker.ts --sweep --live`
- externally: `POST /api/ingest/sweep` with the worker bearer token, from a
  scheduler on the owner's machine or a free CI cron job.

## Commands

```
bun run scripts/worker.ts --list                 # registry
bun run scripts/worker.ts --health               # success rate, errors, next run
bun run scripts/worker.ts --due                  # what a sweep would run
bun run scripts/worker.ts --sweep                # dry run of due sources
bun run scripts/worker.ts --sweep --live --max 3 --budget 30000
bun run scripts/worker.ts --source github-ollama-releases --dry-run
bun run scripts/worker.ts --all --live
DB_PATH=.data/ingest-demo.db bun run scripts/phase2-cycle.ts
```

Dry run is the default; `--live` is required to queue anything.

## HTTP endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/ingest/status` | none | Due count, per-source health, recent sweeps. No secrets |
| POST | `/api/ingest/sweep` | bearer `INGEST_TOKEN` | Run due sources; body `{dryRun?, maxSources?}`; dry run by default; 6 per hour |
| POST | `/api/ingest/run` | bearer | Run one source by slug |
| POST | `/api/ingest/recalculate` | bearer | Recompute scores from stored evidence |
| GET | `/api/releases?limit=` | none | Detected product versions, demo rows excluded |

## Operational limits

- **GitHub API:** 60 requests per hour unauthenticated, per IP. One request per
  repository per run. With 6 repositories on a 6 hour schedule this is about 24
  requests per day.
- **arXiv:** no more than one request per sweep; responses are a few hundred KB.
- **Hugging Face:** one request per run, small JSON.
- **RSS:** one request per feed per run. Feeds are text and typically 100-400 KB.
- **D1:** each item row is under 1.5 KB. 25 items per source per run, 13 enabled
  sources, 4 runs a day worst case is up to ~1,300 rows/day, so about 2 MB/day.
  Deduplication stops the table growing when nothing changes.
- **CPU:** parsing is regex-based; a full sweep is well under a Worker request
  budget when split with `maxSources`.

## Demonstrated results (2026-12-12, live network)

Source `github-ollama-releases`, fresh database:

```
Cycle 1: status=success found=25 created=25 duplicate=0 linked=25 versions=25
Cycle 2: status=success found=0  created=0  duplicate=0 linked=0  versions=0  notModified=yes
PASS: two consecutive cycles produced no duplicate records.
```

Sweep with `--max 3` ran Ars Technica RSS, Immich and Jellyfin releases (25 items
each, all linked where a product matched). An immediate second sweep reported
`due=10` and ran the next three sources, proving that `next_run_at` defers work.

## Adding a source

1. Confirm the endpoint is public and its terms allow retrieval.
2. Add it to `data/sources.ts` with the correct `kind`, `endpoint`,
   `permission_status` and an honest `notes` string.
3. Leave `enabled` off unless it is metadata-only and low risk.
4. Seed, then `--due` and a dry run. Read the log before a live run.
5. Check the queue in the admin. Enable it only if the items are useful.
