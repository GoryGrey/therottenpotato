# Specialized discovery

The Rotten Potato should find things a reader is unlikely to meet on every
technology site. The mainstream newsroom (`src/lib/newsroom.ts`) watches a
handful of large feeds. This layer (`src/lib/discovery.ts`) adds fourteen
specialized beats, their own source registry, and a ranking pipeline that runs
before anything reaches the editorial queue.

Discovery only stores leads in `news_items` with `status = 'new'`. It never
publishes an article, never builds a draft on its own and never touches scores.

## Beats

| Beat slug | Name | What it covers |
| --- | --- | --- |
| `github-repositories` | GitHub repositories | New and active repositories picked for technical novelty, not star count |
| `independent-dev-blogs` | Independent developer blogs | People who build things and write down what happened |
| `linux-development` | Linux development | Kernel work, drivers, desktop plumbing |
| `alternative-os` | Alternative operating systems | Haiku, the BSDs, distro projects, hobby systems |
| `retro-computing` | Retro computing | Old machines, emulation, hardware history |
| `experimental-ai` | Experimental AI | Local inference, model research, preprints |
| `homelabs` | Homelabs | Self-hosted infrastructure, small servers, storage |
| `hardware-modifications` | Hardware modifications | Teardowns, firmware, soldering, mods |
| `computer-architecture` | Computer architecture | Microarchitecture, memory, interconnects, silicon |
| `affordable-technology` | Affordable technology | Budget and second-hand hardware, free software |
| `unusual-engineering` | Unusual engineering projects | Prototypes, contraptions, experiments |
| `open-source-research` | Open-source research | Papers, datasets, reproducible work |
| `repairability` | Repairability | Spare parts, service manuals, parts pairing, right to repair |
| `privacy-technology` | Privacy-focused technology | Encryption, tracking, telemetry, secure tools |

Keywords live in `BEATS` in `src/lib/discovery.ts`. They are used to detect the
beat from the text, not to filter the source.

## Source registry

Sources are rows in the existing `news_sources` table. Three additive columns
are created idempotently by `ensureDiscoverySchema()`:

- `news_sources.beats` — comma-separated beat slugs (a row with beats is a
  discovery source; the mainstream newsroom ignores non-`rss`/`atom` rows);
- `news_items.beat` — primary beat chosen for the item;
- `news_items.relevance` — final relevance score (0–100).

Every source has a reliability score and an operator note giving the reason.
The notes in `DISCOVERY_FEEDS` and `DISCOVERY_GITHUB_SOURCES` record that each
feed URL returned HTTP 200 with RSS/Atom content to the newsroom user agent
from the owner's machine on **15 December 2026**. Vendor and lab blogs are
marked as such in their note so their claims are treated as the owner's.

Registry on 15 December 2026: **49 sources**, **39 feeds** and **10 GitHub
search queries**, all enabled, covering all fourteen beats.

The 10 GitHub queries use the public search API without a token:

```
topic:homelab pushed:>{since} fork:false archived:false
topic:retrocomputing pushed:>{since} fork:false archived:false
topic:operating-system pushed:>{since} fork:false archived:false
topic:llm-inference pushed:>{since} fork:false archived:false
topic:right-to-repair pushed:>{since} fork:false archived:false
topic:privacy pushed:>{since} fork:false archived:false
topic:linux-kernel pushed:>{since} fork:false archived:false
topic:hardware-hacking pushed:>{since} fork:false archived:false
topic:computer-architecture pushed:>{since} fork:false archived:false
created:>{since} topic:developer-tools fork:false archived:false
```

`{since}` is the run date minus 30 days. The public GitHub search limit is 10
requests per minute; the runner waits 6.3 s between GitHub requests and reports
a 403/429 with the rate-limit reset time instead of pretending it has data.
Archived repositories and forks are rejected after the response arrives too.

Reachability notes from 15 December 2026: several candidates were left out
because they were not usable as feeds — `brendangregg.com/blog/feed.xml` (404),
`asahilinux.org/feed.xml` (404), `haiku-os.org/news/feed/` (404, the blog feed
works), `reactos.org/rss.xml` (404), `privacyguides.org` blog feed (404),
`techlore.tech/feed.xml` (404), `9to5linux.com/feed` (403), `openbsd.org/feeds.xml`
(404), `frame.work/blog/rss` (HTML, not a feed), `hackaday.io/feed` (HTML),
`theregister.com/tech/headlines.atom` (404). `collabora.com` returned HTTP 200
with an empty body, so it is not registered. Nothing was scraped, no paywall or
login was bypassed, and no robots.txt rule was overridden.

## The five gates

Before an item is stored, `runDiscovery()` applies these checks in order. The
rejection counts are printed by the CLI and summed in the run result.

### 1. Credibility

`checkCredibility()` fails closed. A source is accepted only when it is in the
registry, is not disabled, has an allowed permission status (`rss_ok`,
`api_terms` or `permitted`) and has reliability at least **55**. Every source
also needs at least one beat tag. A source that fails is listed as `skipped`
with the reason and contributes no items.

### 2. Freshness

`checkFreshness()` rejects undated items, unparseable dates, dates more than two
days in the future, and anything older than the age window (default **30
days**). A fresh item's score decays linearly from 100 to 0 across the window.
For GitHub repositories the push date (`pushed_at`) is the date.

### 3. Deduplication

`dedupeReason()` checks, in order:

1. **canonical URL** — tracking parameters (`utm_*`, `ref`, `fbclid`, …) and
   fragments are stripped, then compared. A shared page URL with a clearly
   different title is kept, because one newsflash page can hold several anchor
   entries (FreeBSD `newsflash/#date`);
2. **title hash** — the normalised content-token fingerprint from the newsroom;
3. **fuzzy title** — Jaccard similarity of content tokens at or above 0.6,
   across different sources.

The check runs against stored items from the last `max(maxAgeDays × 2, 14)`
days and against items already accepted earlier in the same run. A unique URL
constraint is the final backstop.

### 4. Relevance

`scoreRelevance()` returns a score from 0 to 100 and its components:

| Component | Weight | How it is measured |
| --- | --- | --- |
| Credibility | 0.30 | Source reliability, 0–100 |
| Freshness | 0.20 | Decay from `checkFreshness()`, 0 if stale |
| Beat match | 0.20 | 40 + 15 per keyword hit in the title (×2) or summary, capped at 100 |
| Technical specificity | 0.20 | Version numbers, units, and technical terms (kernel, firmware, PCIe, inference, RISC-V, …) |
| Clarity | 0.10 | Readable title length, summary present, licence, https, attribution |
| Penalty | −0 to −40 | Promotional wording, clickbait, all-caps titles, a GitHub repository with no description or no licence |

`score = 0.30·cred + 0.20·fresh + 0.20·beat + 0.20·tech + 0.10·clarity − penalty`

An item below the relevance floor (default **40**) is rejected and not stored.

**Popularity is not a term.** Star counts, forks, points and view counts are not
in the formula. A GitHub item's stars are written into `raw_meta` as context
only, and the note "stars N recorded as context only; not scored" is stored
next to it. `src/lib/discovery.test.ts` changes a repository from 1 star to
250,000 stars and asserts the score and every component are identical.

### 5. Ranking and storage

Accepted items are sorted by relevance (ties broken by title) and stored with
`beat`, `relevance` and a `raw_meta.discovery` object holding the components,
matched beats and notes. There is no per-source cap by default, so a repeat run
does not leave "winners" behind and look like new items. An optional
`--per-source N` cap exists for an operator who wants a narrower run.

The run writes one `news_runs` row with `detail.kind = 'discovery'`, per-beat
counts, rejection totals, the top ten ranked items and per-source status. Source
health (`last_status`, `last_http`, `consecutive_failures`, `items_total`) is
updated on the same row the mainstream newsroom uses.

## Commands

```bash
# Register or refresh the discovery sources (idempotent)
bun run scripts/seed-discovery-sources.ts
bun run scripts/seed-discovery-sources.ts --json

# Check feeds once without writing (add --github to spend search quota)
bun run scripts/discover.ts --check
bun run scripts/discover.ts --check --beats homelabs,retro-computing
bun run scripts/discover.ts --check --github --source gh-retro

# Dry run (default) then live
bun run scripts/discover.ts --run
bun run scripts/discover.ts --run --live
bun run scripts/discover.ts --run --live --beats privacy-technology
bun run scripts/discover.ts --run --live --source gh-homelab
bun run scripts/discover.ts --run --live --no-github
bun run scripts/discover.ts --run --live --max-github 3 --json

# Inspect stored results
bun run scripts/discover.ts --rank --limit 25
bun run scripts/discover.ts --rank --beat homelabs
bun run scripts/discover.ts --status
bun run scripts/discover.ts --status --json
```

`DB_PATH` overrides `.data/rottenpotato.db`. These commands are not yet wired
into `package.json`; the lead can add `discover:*` scripts there without any
code change.

The mainstream newsroom commands are unchanged:

```bash
bun run newsroom:check
bun run newsroom:run
bun run newsroom:status
```

`scripts/newsroom.ts` and `checkFeeds()` now skip `github_search` rows so the
old tools do not try to parse an API endpoint as an RSS feed.

## Observed live results (15 December 2026)

Run on `.data/rottenpotato.db` from the owner's machine. The GitHub quota was
spent only on the ten registered queries, spaced 6.3 s apart; all ten returned
HTTP 200. All 39 feeds returned HTTP 200.

| Run | Sources | Found | New (stored) | Duplicates | Rejected fresh | Rejected relevance | Stored total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dry run | 49 | 1,819 | 1,141 planned | 7 | 668 | 3 | 0 |
| Live 1 (with 12/source cap) | 49 | 1,819 | 389 | 14 | 668 | 3 | 389 |
| Live 2 (with 12/source cap) | 49 | 1,819 | 266 | 399 | 668 | 3 | 655 |
| Live 3 (cap removed) | 49 | 1,729 | 496 | 562 | 668 | 3 | 1,151 |
| Live 4 (same minute, feeds static) | 49 | 1,729 | **0** | 1,058 | 668 | 3 | 1,151 |
| Live 5 (after dedupe anchor fix) | 49 | 1,729 | 24 | 1,034 | 668 | 3 | 1,175 |
| Live 6 | 49 | 1,729 | 9 | 1,049 | 668 | 3 | 1,184 |

Live 4 is the idempotency check: with the same feed contents it stored **0**
rows and recorded 1,058 duplicates. The 24 items from Live 5 were distinct
anchor entries on shared page URLs that the earlier canonical-URL rule had
wrongly merged. The 9 items from Live 6 were genuinely new GitHub repositories
pushed between runs; the GitHub query is sorted by `updated`, so repos that
receive a push in the gap appear as new leads. No stored item was duplicated by
the pipeline (the only repeated `canonical_url` values are the four intentional
FreeBSD newsflash anchors, each with a different URL fragment and title).

Stored distribution after Live 6 (`--status`):

| Beat | Items | Top score | Average |
| --- | --- | --- | --- |
| open-source-research | 252 | 82 | 65.0 |
| experimental-ai | 207 | 85 | 73.6 |
| privacy-technology | 159 | 83 | 59.7 |
| linux-development | 131 | 85 | 65.6 |
| github-repositories | 90 | 82 | 69.6 |
| hardware-modifications | 68 | 83 | 66.2 |
| unusual-engineering | 61 | 82 | 62.2 |
| homelabs | 50 | 81 | 68.2 |
| computer-architecture | 37 | 85 | 67.7 |
| alternative-os | 30 | 87 | 71.3 |
| affordable-technology | 29 | 85 | 64.2 |
| independent-dev-blogs | 27 | 82 | 68.1 |
| repairability | 24 | 85 | 69.9 |
| retro-computing | 19 | 87 | 66.5 |

Top ranked examples (score and components stored with each row):

- **87** `[alternative-os]` `LiberNT/LiberNT: A free Windows-compatible Operating System` — GitHub, cred 70, fresh 100, beat 100, tech 81, clarity 100, penalty 0; 2,984 stars recorded as context only.
- **87** `[retro-computing]` `ThrudTheBarbarian/xc: A self-hosting Objective-C-flavoured compiler targeting arm64 M-series` — GitHub, stars 28, same component profile.
- **85** `[affordable-technology]` `Pironman 5 Ultra – A Raspberry Pi 5 enclosure with built-in UPS, two M.2 PCIe sockets…` — CNX Software, cred 72, fresh 98.
- **85** `[experimental-ai]` `Nacra: Toward Large-Scale, Open-Source Infrastructure for Agent Evaluation…` — arXiv cs.LG, cred 70, fresh 97.
- **85** `[linux-development]` `DrMeosch/ts219p-kernel: Build, install and roll back mainline LTS kernels (6.12.y)…` — GitHub, stars 0.
- **85** `[privacy-technology]` (e.g. EFF and Tor Project items) — RSS, cred 88/84.

The two top items have 2,984 and 28 stars respectively. That is the intended
behaviour: the score comes from the text, the source and the metadata, not from
popularity.

## Test coverage

`src/lib/discovery.test.ts` — 18 tests:

- credibility: permit, block, reliability floor, disabled, untagged, unknown;
- freshness: undated, stale, future, fresh decaying with age;
- dedupe: tracking-parameter canonical URL, title hash, cross-source fuzzy,
  same-source non-fuzzy, distinct anchors on a shared page;
- relevance: technical vs vague promotional text, stars cannot change the score,
  the published formula matches the components, stale loses to fresh, all
  fourteen beats exist and keyword detection works;
- GitHub: normalisation with and without a licence, archived/fork/malformed
  rejection, `{since}` substitution and `per_page` clamp;
- registry and run: idempotent seeding (all beats present, GitHub rows present),
  a filtered cycle with fake feeds that rejects stale, undated, promotional and
  low-trust items, stores ranked rows once, dedupes on a second run, and reports
  a GitHub 403 rate limit as a failed source with the reason.

`bun test src/lib/discovery.test.ts`: **18 pass, 0 fail**; `bun run typecheck`
clean.

## Limits

- **No language model and no summarisation of article bodies.** An item is a
  headline, a link, the feed's own summary (or GitHub metadata) and a date. An
  editor still has to open the source.
- **arXiv is noisy.** The cs.LG feed returns hundreds of preprints inside the
  30-day window, so `open-source-research` and `experimental-ai` hold most of
  the stored volume. They pass the filters honestly, but they are leads, not
  findings; treat preprints as unreviewed. An operator can tighten this with
  `--beats`, or disable `arxiv-lg` in `news_sources`.
- **Some curated feeds are quiet.** `danluu`, `jvns`, `fabiensanglard`,
  `realworldtech`, `semianalysis`, `vintagecomputing` and `jgc` returned items
  on 15 December 2026 but none inside 30 days, so they contributed 0 fresh
  items. They stay enabled for their next post; a frequency setting per source
  is not built yet.
- **GitHub search is unauthenticated.** The limit is 10 searches per minute and
  100 repository results per query; the runner spaces its ten queries and
  reports a 403/429. A token would raise the limit but is not configured.
- **README content is not fetched.** Licence, topics and description come from
  the search response. Whether the repository actually does what it says needs
  a human (or an article) to check.
- **The GitHub search is recency-sorted (`updated`), so repeated runs can pick
  up new pushes.** That is genuine new activity, not duplication.
- **Not wired to the research daemon.** `scripts/research-daemon.ts` still runs
  the mainstream newsroom. The lead owns that wiring; the `runDiscovery()`
  function is ready to be called from it.
- Discovery does not remove old `news_items`; retention/pruning of the queue is
  unchanged from the newsroom.
