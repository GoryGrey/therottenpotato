# Data sources, evidence and ingestion

How The Rotten Potato finds, retrieves and stores external information, and how published review evidence becomes a score. This document describes what `src/lib/ingest.ts`, `src/lib/scheduler.ts`, `src/routes/api.ts`, `data/sources.ts` and `data/evidence/reviews.ts` actually do.

**The short version:** every source is registered with a permission status. Automated retrieval runs only for enabled sources whose status allows it. Discovered items land in an editorial queue; nothing publishes automatically. Review evidence is a separate, curated record: publisher, author, date, exact score, short quote and link. We never republish an article.

---

## 1. Source registry

Each source is a row in `sources`:

| Field | Meaning |
| --- | --- |
| `kind` | Adapter to use: `github_releases`, `npm_package`, `rss`, `huggingface_models`, `arxiv`, `http_json`, or a non-fetchable type (`publication`, `youtube`, `community`, `benchmark_db`, `manufacturer`, `github`, `api`) |
| `reliability` | 0–100 weight used by the reviewer channel |
| `permission_status` | what we may do with it (section 2) |
| `notes` | why the weight was chosen and the limits of the source |
| `endpoint` | repository, package name, arXiv query or feed URL |
| `schedule` | intended minimum interval; the scheduler falls back to 6 hours |
| `enabled` | retrieval is off unless this is 1 |
| `last_checked_at`, `last_status` | written after every run |
| `consecutive_failures`, `next_run_at`, `last_error`, `last_item_count` | health and retry state written by the pipeline |

Reliability is an editorial estimate of how much weight a source deserves **for aggregation**. It is published so readers can disagree with it.

`data/sources.ts` currently defines 39 sources. The evidence import adds publisher records. The development database holds 44 real source records; 13 are marked enabled in code (7 GitHub repositories, 4 npm packages, Hugging Face, arXiv and 4 syndicated feeds), while the current database has 4 enabled because it was seeded before the last additions. A reseed brings the rest in.

## 2. Permission statuses

| Status | What it permits | Automated retrieval |
| --- | --- | --- |
| `permitted` | Explicit permission or an open licence | Allowed |
| `api_terms` | Public API with published terms; metadata only | Allowed |
| `rss_ok` | Feed published for syndication | Allowed |
| `link_only` | We link to and summarise; no text reuse | Refused |
| `unknown` | Contact required first | Refused |
| `blocked` | Do not retrieve | Refused |

Enforcement is a constant set in `src/lib/ingest.ts` (`FETCH_PERMITTED`). `enabled` must also be 1. Both checks happen before any network request, and a refusal is written to the job log.

## 3. Adapters

| `kind` | Endpoint format | What it returns | Editorial note |
| --- | --- | --- | --- |
| `github_releases` | `owner/repo` | Release tag, title, URL, date, notes | Authoritative on what shipped, not on quality |
| `npm_package` | package name | Versions and publish dates | Metadata only |
| `rss` | feed URL | Title, link, date, description | Discovery only; never a scored review |
| `huggingface_models` | optional search term | Model id, URL, last modified, pipeline tag, downloads, likes | Publisher metadata: manufacturer information |
| `arxiv` | query such as `cat:cs.AI OR cat:cs.LG` | arXiv id, title, abstract URL, date | Preprints are preliminary evidence |
| `http_json` | HTTPS URL returning `{id,title,url,date,summary}` or `items[]`/`data[]` | Normalised items | Refuses non-HTTPS endpoints |

Every adapter uses a descriptive User-Agent (currently `TheRottenPotatoResearchBot/0.1`, with a contact address the owner must replace), a 15-second timeout, a 25-item cap per run, HTML stripping and a 280-character summary limit.

## 4. Incremental retrieval, dedupe and retries

**Conditional requests.** The first successful run stores `ETag` and/or `Last-Modified` in `ingestion_cursors` and sends them on the next request. A `304 Not Modified` is recorded as a success with zero items and writes no rows. This is what made the second live cycle free.

**Dedupe.** Per source, on external id or canonical URL, checked against `ingestion_items`. Detected releases are also unique on `(product_id, version, source_url)` in `product_versions`. A repeat run records `duplicate`; it never creates a second row.

**Version detection.** When an item matches a known product, the pipeline records a `product_versions` row only if the adapter can state a version (release tag or package version). It never guesses a version from prose.

**Retries.** A failure increments `consecutive_failures`, writes `last_error`, and moves `next_run_at` out by 1 hour, then 4, 12 and 24 hours. A success resets the counter and schedules the next run. Dry runs never move the schedule.

**Sweeps.** `runDue` runs due sources sequentially inside a time budget (default 60 seconds). When the budget is exhausted it stops and leaves the rest due; `ingestion_sweeps` records why. Each source is isolated: one failure cannot abort the sweep.

**Scheduling reality.** There is no cron on Cloudflare Workers and none in Freebuff Sites. A sweep is triggered locally (`bun run scripts/worker.ts --sweep --live`) or externally by a scheduler calling `POST /api/ingest/sweep` with `Authorization: Bearer $INGEST_TOKEN`. The endpoint is dry-run by default and rate limited.

## 5. Lifecycle

```
discovery → retrieval → cleaning → product match → dedupe/versions → editorial queue
  → human verification → evidence entry → score recalculation → publication
```

| Stage | Implementation |
| --- | --- |
| Discovery | Adapters above, plus manual curation |
| Queue | `ingestion_items`: `new`, `linked`, `needs_review`, `ignored`, `duplicate` |
| Verification | A human editor. Nothing is promoted automatically |
| Evidence | `data/evidence/reviews.ts` for publisher reviews; admin forms for claims, pricing and labs |
| Scoring | Explicit recalculation (`scripts/import-evidence.ts`, admin button, or the API) |
| Publication | Explicit editorial approval |

## 6. Published review evidence

`data/evidence/reviews.ts` is a curated file, not a scraper. Every row was read on the publisher's own page. It holds:

| Field | Rule |
| --- | --- |
| Publisher, author, title, URL | Real values; the link is the attribution |
| Date | Publication date, or the visible update date if that is all that exists |
| `scoreRaw` / `scoreScale` | Exactly as published. `null` when the outlet publishes no numeric score |
| `quote` | Under 20 words, used for attribution and context, never the article |
| `variant` | The exact model or plan reviewed. A different variant is marked as a version mismatch and excluded from aggregation |
| `coi` | True where the outlet disclosed a supplied sample. Displayed, excluded from the score |

Rules the file follows:

- No inferred, averaged or remembered score. If it was not on the page, it is `null`.
- Unscored reviews are recorded as coverage. They appear on the product page and never contribute weight.
- No republication of article text or images. We store metadata, a short quote and our own summary.
- Aggregator sites that republish AI-written scores were excluded as unverifiable.

Current state: **34 reviews across 14 products**, attributed to 22 source records. Nineteen publishers were added in this pass. Five products are rated, three are provisional, and six stay unrated because the independent evidence is insufficient.

### Publisher registry (added for the evidence import)

| Publisher | Reliability | Note |
| --- | --- | --- |
| TechSpot | 82 | Consistent benchmark suites and published configurations |
| Notebookcheck | 84 | Measured testing; samples usually manufacturer-supplied, so excluded from aggregation |
| PCMag | 78 | Lab-based, named analysts; discloses supplied samples |
| KitGuru | 74 | Thermal and acoustic measurements, clear rating |
| PC Gamer | 74 | 100-point verdict score, disclosed affiliate links |
| WIRED | 74 | Editorial rating, stronger on usability than benchmarks |
| CNET | 72 | 10-point scale, disclosed affiliate links |
| TechRadar | 70 | Category sub-scores; some reviews update without changing the score |
| StorageReview | 70 | Homelab and enterprise testing; software hands-on is unscored |
| ZDNET | 68 | Hands-on reviews, some first-person commentary |
| Trusted Reviews | 66 | Five-star scale with testing notes |
| PCGamesN | 64 | Gaming GPU reviews, lighter methodology detail |
| Pocket-lint | 60 | Consumer reviews |
| XDA Developers | 58 | Practitioner reviews, often self-purchased |
| CGMagazine | 56 | Smaller testing operation |
| Tech4Gamers | 45 | Small outlet, unit sourcing not always stated |
| Pluralsight | 45 | Training-vendor blog; commentary only, never scored |
| Magazin Mehatronika | 40 | Single regional review; provisional evidence at best |
| Phoronix | 80 | Linux benchmarks, verdicts without numeric scores |

## 7. Automated sources

**Enabled in the current database (metadata only):**

| Source | Adapter | Endpoint | Reliability |
| --- | --- | --- | --- |
| GitHub Releases — Ollama | `github_releases` | `ollama/ollama` | 80 |
| GitHub Releases — Jellyfin | `github_releases` | `jellyfin/jellyfin` | 80 |
| GitHub Releases — Immich | `github_releases` | `immich-app/immich` | 78 |
| npm registry — ollama | `npm_package` | `ollama` | 70 |

**Enabled in code, pending a reseed:** `llama.cpp`, `vLLM`, ComfyUI and Home Assistant release feeds; npm packages for Continue and Cline; Hugging Face model metadata; an arXiv query; and RSS/Atom feeds for Ars Technica, Phoronix, ServeTheHome, the GitHub blog, the Cloudflare blog and The Verge.

**Registered but disabled:** Hacker News RSS (discovery only), publication and benchmark sources we only link to, and manufacturer documentation. They stay off until their terms are checked and an editor enables them individually.

**Not ingested:** personal data, full article text, images, paywalled content, anything requiring a login or a bypass, community discussion as a scored source, and unverified allegations.

## 8. Copyright, paywalls and robots

- We never bypass paywalls, authentication, rate limits or anti-bot protection.
- We do not republish articles. Metadata, a ≤20-word quote, our own summary and a link.
- Summaries are capped at 280 characters; queue notes at 1,000.
- Attribution is never stripped: publisher, author, title, date and URL travel with every record.
- A removal request removes the quote and link, marks the review rejected and recalculates the score.
- `robots.txt` and API terms are respected; a source that forbids retrieval is `link_only` or `blocked`.

## 9. Retention

- Jobs, sweeps and items are kept for audit, including failures and duplicates.
- Source rows are never deleted when a source fails; health fields record it.
- Review metadata is kept while a review contributes to a published score.
- Correction and audit records are permanent.

## 10. Owner actions before running research

1. Replace the research contact in the ingestion User-Agent with a monitored mailbox.
2. Confirm the terms for every RSS feed before enabling it; each is registered with a note.
3. Set `INGEST_TOKEN` as a secret; without it the sweep endpoint returns 401.
4. Run `bun run scripts/worker.ts --due --dry-run`, read the job log, then enable one source at a time.
5. Choose the trigger: a local scheduled job or a free external cron. There is no in-product scheduler.
6. Legal review of the excerpt policy before any publisher quote appears next to a score.
