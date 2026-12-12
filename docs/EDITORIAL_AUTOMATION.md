# Editorial automation

The research desk turns stored source rows into **cited drafts**. It does not write
opinion, does not judge products and cannot publish.

## What is automated

| Generator | Output | Source of every fact |
| --- | --- | --- |
| Release drafts | One news draft per linked release item not yet covered | `ingestion_items` (title, URL, captured date, summary), product record, source registry |
| Daily brief | One brief per calendar day, grouped by source | `ingestion_items` captured that day, plus the current pending count |
| Comparison update | One weekly guide draft per category | Product records: listed price, price basis, evidence status, claim-check counts |

Composition is deterministic TypeScript templates. There is **no language model
call and no API key**, so running the desk costs nothing beyond the database
query and the same output is produced from the same rows. That makes drafts
auditable: an editor can re-run a generator and compare.

## What is deliberately not automated

- **Ratings.** No score, rank or recommendation is generated. A comparison draft
  names which products are unrated and why, and never orders them by a number
  that does not exist.
- **Verification.** The desk cannot test a product, read a full review text or
  confirm a marketing claim. Generated text says so in a fixed paragraph.
- **Publishing.** Drafts are created with `status = 'in_review'`,
  `ai_assisted = 1` and `sponsored = 0`. An editor must open the normal article
  editor and approve. Nothing is scheduled or published by the generator.
- **News discovery.** The desk only summarises what an enabled, permitted source
  already returned through `src/lib/ingest.ts`.

## Citation rules

1. Every factual paragraph ends with an inline marker such as `[1]`.
2. The draft ends with `## Sources` listing each source with its URL and the
   retrieval date.
3. Text taken from a source is cleaned (markup stripped, markdown link syntax
   defused), truncated to 280 characters and attributed to that source.
4. If an item has no retrievable `http(s)` URL, no release draft is produced and
   the skip is reported.
5. Numeric facts (price) come only from the product record, and the draft states
   the price basis and that it may be out of date.
6. Dates are printed from the stored timestamp, never guessed.

## Idempotency

Each draft stores a dedupe key in `editorial_drafts`:

- release: `release:<product>:<external id or url hash>`
- brief: `brief:<YYYY-MM-DD>`
- comparison: `comparison:<category>:<ISO week>`

A second run of the same generator returns `skipped` and creates nothing. The
table is created by `ensureEditorialSchema()` in `src/lib/editorial.ts`; it
should be folded into `src/lib/schema.ts` at the next schema migration.

## Workflow

1. A source is enabled in the registry and run by the local worker or the
   authenticated API.
2. New items land in `ingestion_items` as `new`, `linked` or `needs_review`.
3. An editor opens `/admin/queue` and resolves unmatched items.
4. The editor runs a generator. Drafts appear in review with a preview.
5. The editor opens the draft in the article editor, checks each citation,
   edits, and publishes or schedules through the existing workflow.
6. Every action writes an `audit_log` row.

## Running it

```bash
# CLI (local, no network)
bun run scripts/generate-drafts.ts --kind releases --dry-run
bun run scripts/generate-drafts.ts --kind brief --date 2026-12-12
bun run scripts/generate-drafts.ts --kind comparison --category gpus

# Web UI (requires an editor account)
# GET  /admin/queue
# POST /admin/queue/generate      kind=releases|brief|comparison
# POST /admin/queue/items/:id     status=linked|ignored|needs_review
```

`--dry-run` reports what would be created and writes nothing.

## Failure modes

| Situation | Behaviour |
| --- | --- |
| No release items queued | No draft; a note explains the queue is empty |
| Item without a usable URL | Skipped, listed in the result notes |
| No items on the chosen day | No brief is created. The desk does not invent news |
| Category has fewer than two products | No comparison draft |
| Draft already exists for the key | Skipped, counted |
| Product record missing | Item cannot be linked, so it stays in the queue |
| Generator throws | Nothing is left behind; the failure is audited and shown |
| Database write fails after the article insert | The article is deleted so the queue cannot contain a draft without a dedupe record |

## Legal and editorial reasoning

- We store a headline, a link, a date and a short factual note. We do not copy
  review text or republish an article.
- Attribution is per sentence group and per source list entry, not a single
  footer credit.
- Quotes are limited to a short factual summary; the publisher's link is always
  present so a reader can check the original.
- Machine-prepared drafts carry a visible banner and a `hero_note` in the article
  record. The published article keeps `ai_assisted = 1`.
- A human editor is the publishing gate. This is deliberate: automatic
  publication of factual claims would make the platform liable for errors it
  cannot yet detect.

## Known limitations

- Release detection depends on the product-matching heuristic in
  `src/lib/ingest.ts`. A missed match leaves an item in `needs_review` rather
  than creating a wrong draft.
- The brief summarises whatever the source feed returned, including items that
  are only tangentially about a product.
- Comparison drafts do not fetch current retail prices; they repeat the stored
  price and its basis, and say so.
- No newsletter, social or scheduling automation is included.
