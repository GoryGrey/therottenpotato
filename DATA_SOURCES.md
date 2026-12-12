# Data sources and ingestion

How The Rotten Potato finds, retrieves, stores and verifies external information. This document describes what the code in `src/lib/ingest.ts`, `src/routes/api.ts` and `data/sources.ts` actually does.

**The short version:** every source is registered with a permission status. Automated retrieval runs only for enabled sources whose status allows it. Nothing is published automatically: discovered items land in an editorial queue. Fetched content is treated as untrusted data, cleaned and truncated.

---

## 1. Source registry

Every source has a row in `sources` with:

| Field | Meaning |
| --- | --- |
| `kind` | publication, youtube, community, benchmark_db, manufacturer, github, api, rss |
| `reliability` | 0–100 weighting used by the reviewer channel |
| `permission_status` | what we may do with it (below) |
| `notes` | why the weight was chosen, and the limits of the source |
| `endpoint` | repository, package or feed URL for automated retrieval |
| `schedule` | intended cadence; not yet executed by a scheduler |
| `enabled` | 0 by default. Retrieval is off until an administrator enables the source |
| `last_checked_at`, `last_status` | written after every run |

Reliability is an editorial estimate of how much weight a source deserves *for aggregation*, not a judgement of its journalism. It is published so readers can disagree with it.

## 2. Permission statuses

| Status | What it permits | Automated retrieval |
| --- | --- | --- |
| `permitted` | Explicit permission or an open licence | Allowed |
| `api_terms` | Public API with published terms; metadata only | Allowed |
| `rss_ok` | Feed published for syndication | Allowed |
| `link_only` | We link to and summarise; no text reuse | Refused |
| `unknown` | Contact required before automated retrieval | Refused |
| `blocked` | Do not retrieve | Refused |

The enforcement is a constant set in `src/lib/ingest.ts` (`FETCH_PERMITTED`): `permitted`, `api_terms`, `rss_ok`. A source with any other status is skipped and the refusal is recorded in the job log. `enabled` must also be 1. This is checked before any network request is made.

## 3. Copyright, paywalls and robots

- We never bypass paywalls, authentication, rate limits or anti-bot protections.
- We do not republish full articles. We store source metadata (publisher, author, title, URL, publication date, normalised score), a short permitted excerpt and our own summary.
- Summaries are capped at 280 characters by the ingestion cleaner; queue notes are capped at 1,000.
- Every stored item keeps its original URL and publisher. Attribution is never stripped.
- We honour `robots.txt` and published API terms. If a source's terms forbid retrieval, the source is registered as `link_only` or `blocked` and no adapter runs.
- Removal requests are honoured: the excerpt and link are removed, the review is marked rejected and scores are recalculated.

## 4. Ingestion lifecycle

```
discovery → retrieval → cleaning → product matching → dedupe → editorial queue
   → human verification → evidence extraction → score recalculation → publication
```

| Stage | Implementation |
| --- | --- |
| Discovery | Manual curation plus adapters for GitHub releases, npm packages and RSS feeds |
| Retrieval | 15-second timeout, descriptive User-Agent, maximum 25 items per run |
| Cleaning | HTML and script/style blocks stripped, entities decoded, whitespace collapsed, summaries truncated |
| Product matching | Normalised title/family match against known products; minimum token length 3; longest match wins |
| Dedupe | Per source, by external id or URL. A repeat run records `duplicate` instead of creating noise |
| Queue | `ingestion_items` rows with status `new`, `linked`, `needs_review` or `duplicate` |
| Verification | Human editor. Nothing is promoted from the queue automatically |
| Scoring | Explicit recalculation after evidence changes |
| Publication | Explicit editorial approval |

## 5. Dry run and failure handling

- `runIngestion()` defaults to **dry run**: it fetches, matches and logs, but does not write queue items.
- Every run writes an `ingestion_jobs` row with status (`running`, `success`, `partial`, `failed`, `skipped`), counts, error text, a plain-text log and the trigger.
- Runs never throw to the caller; failures are recorded as `failed` with the HTTP status or parse error, and the source's `last_status` is updated.
- Comparison workers can call `POST /api/ingest/run` with `Authorization: Bearer <INGEST_TOKEN>`, rate limited to 10 requests per hour per IP. Without a configured token the endpoint returns 401.
- Recalculation is available at `POST /api/ingest/recalculate` with the same authentication.
- The local worker CLI (`bun run scripts/worker.ts --list`, `--source <slug>`, `--all`) runs against the local database, defaulting to dry run.

## 6. What we do not ingest

- Personal data from third-party sites.
- Full article text, images or paywalled content.
- Anything requiring a login or a bypass.
- Community discussion as a scored source. Hacker News is registered for discovery only; it is never scored.
- Automated allegations. An allegation must be verified by a human before it enters an article or the Rot Index.

## 7. Registered sources

Real sources in `data/sources.ts`. None is enabled; no retrieval has been performed against them.

### Independent publications and testing

| Source | Reliability | Permission | Notes |
| --- | --- | --- | --- |
| AnandTech (archive) | 85 | link_only | Deep methodology; archive only since 2024, so recency weighting reduces influence |
| Gamers Nexus | 86 | link_only | Publishes thermal and power methodology; video-first, link and summarise only |
| TechPowerUp | 82 | link_only | Consistent GPU test suites and a public specifications database |
| ServeTheHome | 84 | link_only | Server, mini PC and homelab testing with power measurements |
| Tom's Hardware | 76 | link_only | Broad coverage; review quality varies by author, so individual reviews are assessed |
| Ars Technica | 80 | link_only | Strong reporting and policy analysis; weaker for repeatable benchmarks |
| The Verge | 70 | link_only | Consumer-facing; useful for usability and support, not measured performance |
| arXiv | 75 | permitted | Preprints; treated as preliminary until reproduced |
| Hugging Face model cards | 68 | api_terms | Publisher self-description: licence, weights, intended use |
| Hacker News | 45 | api_terms | Discovery and practitioner commentary only; never scored |

### Primary metadata and manufacturer documentation

| Source | Reliability | Permission | Notes |
| --- | --- | --- | --- |
| GitHub Releases | 78 | api_terms | Authoritative on what shipped, not on quality |
| npm registry | 70 | api_terms | Version and publish dates for JavaScript packages |
| NVIDIA documentation | 65 | link_only | Specifications and official claims; not independent evidence |
| AMD documentation | 65 | link_only | Specifications and official claims |
| Intel ARK | 66 | link_only | Official specification database |
| Raspberry Pi documentation | 68 | link_only | Official hardware documentation |
| Anthropic documentation | 68 | link_only | Product, pricing and usage documentation |
| OpenAI documentation | 68 | link_only | API and product documentation; prices and limits change often |
| Google AI documentation | 68 | link_only | Gemini API documentation and model cards |
| Meta Llama documentation | 68 | link_only | Model cards and licence text |

Manufacturer sources carry a lower weight than independent testing by design: they are authoritative about specifications and claims, not about how a product behaves.

Demo fixtures use fictional publishers with a `demo-fixture` prefix and `is_demo = 1`. They are removed by a non-demo seed and never appear in the public source registry.

## 8. Retention

- Ingestion jobs and items are kept for audit, including failures and duplicates.
- Source rows are never deleted when a source fails; `last_status` records the failure.
- Review metadata is kept while the review is part of a published score. Removing a review keeps the audit record and recalculates.
- Correction and audit records are permanent.

## 9. Owner actions before ingestion can run

1. Register or confirm each source's terms and set `permission_status` accordingly.
2. Replace the placeholder research contact in the ingestion User-Agent (`research@therottenpotato.com`) with a monitored mailbox.
3. Set `INGEST_TOKEN` as a secret and keep it out of source control.
4. Enable one source at a time, run dry, read the job log, then enable live queueing.
5. Decide whether any low-risk structured update may ever publish without a human. The current code does not support automated publication, and the default should stay "human approval" for the first year.
