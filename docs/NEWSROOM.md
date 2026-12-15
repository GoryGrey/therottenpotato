# The Newsroom

Status: **working locally** on 14 December 2026. It discovers real stories from
real feeds, deduplicates them and prepares editor-ready drafts. It has **not**
published anything, and it cannot publish: a draft waits in the normal editorial
queue until a human approves it.

## What it does

1. **Discover.** Fetch every enabled feed in the registry, one request at a time,
   with an identifying user agent.
2. **Normalise.** Strip tracking parameters, trailing slashes and `www.` from
   every URL, so the same story is one row.
3. **Deduplicate.** Reject an item when its canonical URL exists, or when its
   title is a near-duplicate of a story seen in the last seven days (token
   overlap of 0.6 or more). The same check runs inside a single cycle, so two
   feeds carrying one story produce one row.
4. **Cross-reference.** Store related stories (token overlap of 0.34 or more) in
   `news_items.raw_meta.related`. The draft lists them so an editor can compare
   and report a conflict instead of picking one version.
5. **Match a product.** Match the story text against the product catalogue,
   including maker-stripped aliases ("Pi 5", "RTX 4070 Super"). A match links the
   product page. No match means the draft says so.
6. **Choose a division.** `deep_fried` for investigation, teardown, analysis,
   benchmark or audit wording; `fresh_spuds` for a launch or announcement that
   names a product (release feeds are excluded, because a version bump is not a
   launch); `daily_rot` otherwise.
7. **Draft.** Create an `articles` row with `status = 'draft'`,
   `is_demo = 0`, `ai_assisted = 1`, byline "The Rotten Potato Newsroom" and the
   role "Automated research desk, human-edited". The body has three parts:
   *What happened* (the feed's own summary, attributed and dated),
   *Why it matters* (names our product record or says there is none), and
   *Sources* (every URL with its date). No numbers, quotes, benchmarks or
   reactions are generated. If the feed has no summary, the draft says that and
   asks the editor for reporting.
8. **Stop.** Drafts are never approved, scheduled or published by this tool.

## Commands

Dry run is the default for `--run` and `--drafts`. `--check` writes feed health
only. `DB_PATH` selects another database.

```bash
bun run scripts/newsroom.ts --list-sources
bun run scripts/newsroom.ts --check
bun run scripts/newsroom.ts --run                      # dry run
bun run scripts/newsroom.ts --run --live
bun run scripts/newsroom.ts --run --live --limit 5 --per-source 10
bun run scripts/newsroom.ts --drafts --limit 10        # dry run
bun run scripts/newsroom.ts --drafts --limit 10 --live
bun run scripts/newsroom.ts --status
bun run scripts/newsroom.ts --status --json

# v0.7.0: what needs a human, ranked topics and research packets
bun run scripts/newsroom-attention.ts
bun run scripts/newsroom-attention.ts --json
bun run scripts/newsroom-attention.ts --topics --limit 5
bun run scripts/newsroom-attention.ts --packet <news_item_id>
bun run scripts/research-daemon.ts --attention
```

## Quality first: topic selection, research packets and the attention queue (v0.7.0)

The newsroom now ranks before it drafts and shows what needs a person:

- **Editorial topic selection.** Unused leads are ranked by stored relevance,
  then freshness, then date. Unranked mainstream leads come after ranked
  discovery leads. Popularity, star counts and page views are never inputs; stars
  are stored as context only. `src/lib/newsroom-attention.ts` exposes
  `selectEditorialTopics()` and the `/admin/newsroom` page shows the top five.
- **Quality-first drafting.** `buildDrafts()` now ignores leads older than 21
  days by default (`maxAgeDays`) and orders ranked leads before unranked ones
  (`qualityFirst`, both options additive). The 15 stale unused leads in the
  current store are not drafted. Drafts are still never published
  automatically and every draft keeps its source links.
- **Research packet preparation.** `buildResearchPacket()` assembles a packet
  from stored fields only: lead metadata, source URL, the feed's own summary
  (labelled as attributed, not verified), ranking notes, related coverage,
  product match and a verification checklist. The CLI prints it as Markdown and
  `--write-packet` saves it under `.data/research-packets/`. It does not read the
  article body beyond the feed summary and does not verify a claim.
- **Attention queue.** `newsroomAttention()` powers the `Needs attention` panel
  on `/admin/newsroom` and `bun run scripts/newsroom-attention.ts`. It lists
  drafts awaiting an editor with voice/fact-check/source problems, failing or
  stale feeds, failed ingestion jobs and failed newsroom cycles, score
  verifications that are not `ok` or are older than 72 hours, review candidates
  awaiting a decision, stale lead backlog, and the daemon heartbeat (missing,
  failed, failed steps, or older than 36 hours).

Nothing in this section adds an automatic publication step. The final quality,
fact-check and publishing decisions remain human actions in the studio or the
publishing CLI.

See [`docs/AUTOMATION_SCHEDULING.md`](AUTOMATION_SCHEDULING.md) for the daemon
heartbeat and recovery behaviour and [`docs/CLOUDFLARE_AUTOMATION.md`](CLOUDFLARE_AUTOMATION.md)
for how these queues behave after deployment.

## Feed registry and measured health (14 December 2026)

`--check` fetched every row once. Results are stored in `news_sources`.

| Feed | Kind | HTTP | Items | State |
| --- | --- | --- | --- | --- |
| the-verge | RSS | 200 | 10 | enabled |
| arstechnica | RSS | 200 | 20 | enabled |
| tomshardware | RSS | 200 | 50 | enabled (redirects) |
| phoronix | RSS | 200 | 32 | enabled |
| techmeme | RSS | 200 | 15 | enabled |
| github-blog | RSS | 200 | 10 | enabled |
| rust-blog | RSS | 200 | 10 | enabled |
| arxiv-cs-ai | RSS | 200 | 381 | enabled |
| huggingface-blog | RSS | 200 | 937 | enabled |
| openai-news | RSS | 200 | 1,459 | enabled |
| google-ai-blog | RSS | 200 | 20 | enabled |
| nvidia-technical-blog | Atom | 200 | 100 | enabled |
| raspberry-pi-news | RSS | 200 | 10 | enabled |
| apple-newsroom | RSS | 200 | 20 | enabled |
| ollama-releases | Atom | 200 | 10 | enabled |
| llama-cpp-releases | Atom | 200 | 10 | enabled |
| intel-newsroom | RSS | 404 | 0 | disabled: no working feed |
| anthropic-news | — | 200 HTML | 0 | disabled: no RSS or Atom feed |
| amd-newsroom | RSS | timeout | 0 | disabled: no response |

Intel, Anthropic and AMD therefore contribute **no** stories yet. They stay in
the registry, disabled, with the reason recorded.

Feeds are machine-readable syndication endpoints, so robots.txt does not gate
them. Any future HTML fetch must check robots.txt first; the existing
`scripts/discover-media.ts` already refuses pages that disallow it.

## Real results from the first cycle

* `--check`: 19 feeds checked, 16 answered with HTTP 200, 3 disabled.
* `--run --live`: 282 items found, **280 stored**, 2 duplicates rejected (Rust
  Blog repeated two posts inside its own feed).
* `--drafts --limit 12 --live`: **12 draft articles** created, all
  `status = 'draft'`, `is_demo = 0`. Titles included "Open-source project splits
  one GeForce RTX 3090 between four virtual machines without Nvidia's vGPU
  license" (Tom's Hardware) and "BRCMAX Linux Driver Posted For Reverse-Engineered
  Broadcom BCM47622 802.11ax MAC" (Phoronix).
* `--status`: 280 items, 12 drafted, 0 published.

## What this pipeline does not do

These are deliberate limits, not hidden features:

* **No language model writes the copy.** Drafts are extractive: the sentence
  comes from the feed and is attributed. The editor writes the analysis. This is
  why a draft can read thinly: a feed summary is a headline, not a report.
* **No automated claim verification.** The fact-check column stays `unchecked`
  until a person reads the source. The attention panel flags every draft whose
  fact check is not `verified`.
* **No automatic topic-to-publication path.** Topic selection and research
  packets prepare a lead; an editor still decides whether to write it, and the
  publishing gate still runs on the text.
* **No HTML scraping.** Publisher pages need a robots.txt check and a parser per
  site; only feeds are read.
* **No cloud schedule.** `runDue` in `src/lib/scheduler.ts` and this CLI are
  triggered by the owner or by an external cron calling the authenticated
  ingest endpoint. Cloudflare's free plan has no cron trigger here.
* **No thumbnail.** Drafts carry no hero image, so the article page uses its
  neutral cover. Only an approved `product_media` row may supply a photograph.

## Tables

`news_sources`, `news_items`, `news_runs`. See `migrations/0004_newsroom.sql`
and `NEWSROOM_SQL` in `src/lib/newsroom.ts`.

`news_items.status` moves `new` → `used` when a draft is created. `duplicate`
and `rejected` are available for manual triage.

## Next steps

1. Approve or reject drafts in the editorial queue. Publishing stays a human act.
2. Add Anthropic and Intel once a lawful feed exists.
3. Add a robots-aware article fetcher so a draft can quote the source's own
   number, with the sentence recorded as evidence.
