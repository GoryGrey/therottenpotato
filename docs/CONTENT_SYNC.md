# Hosted content synchronisation (v0.8.0)

The local database is the editorial source of truth. The hosted D1 database is a
public-content mirror. GitHub pushes do **not** update D1. Content moves through
one authenticated, idempotent engine used by both the HTTP endpoint and the
bundled preview bootstrap.

## 1. What moves, and what never moves

`src/lib/public-seed.ts` is the allowlist. The seed contains only public tables:

- settings (whitelisted keys), categories, companies, sources;
- products, specs, pricing history;
- accepted reviews, claim checks, score snapshots, **score verifications**;
- experiments, benchmarks;
- published articles, article-product links, tags, latest revisions;
- approved product media provenance and corrections.

It never contains users, sessions, newsletter subscribers/issues, audit logs,
editorial drafts, newsroom queues, review candidates, moderation reports, saved
products, community reviews/votes, ingestion jobs/items/sweeps/cursors,
product versions, private media rows or outreach prospects. The sync engine
checks the allowlist before writing and refuses a seed that names a private
table. Private tables are never read for diffing and never written.

`data/seed/public-media-manifest.json` records the SHA-256 and byte size of the
**published** files under `public/media/`. This is separate from
`product_media.content_hash`, which is the original source-asset digest; WebP
optimisation can change the published bytes.

## 2. Identity, diff and deletion protection

- Stable IDs are kept. Natural keys are used where the schema has them:
  settings `key`; categories/companies/sources/products/experiments/articles
  `slug`; reviews `(product_id, url)`; article products `(article_id,
  product_id)`; article tags `(article_id, tag)`; everything else `id`.
- Each run reads the target rows, compares only the seed columns, and writes
  inserts or updates. Unchanged rows are counted and not rewritten.
- A row present remotely but absent from the seed is reported as `remoteExtra`
  and **left in place**. The sync never deletes content. Accidental local
  deletion cannot remove live content.
- A natural-key collision with a different target ID is refused before any
  write (`identifier_conflict`).
- Score evidence is checked before writing: product SpudScore must match the
  newest snapshot, and review `score_pct` must match raw/scale.
- Media is checked against the published manifest (and the `ASSETS` binding
  when available). A missing or mismatched file aborts the run before writes.

## 3. Audit trail and rollback

New tables, created idempotently in code:

| Table | Purpose |
| --- | --- |
| `content_sync_runs` | run id, mode (`apply`/`bundled`/`rollback`), status, actor, seed digest, payload bytes, summary, timestamps, rollback link |
| `content_sync_changes` | per-row before-image, action (`insert`/`update`), table, key, ordinal |
| `content_publication_history` | published/updated/rolled-back article history |
| `content_sync_media` | verified published media digest per run |

Rollback restores the before-image of updated rows and deletes rows that the
run inserted. It records a new rollback run and marks the reverted run. It only
touches allowlisted public tables. It does not restore private data and cannot
undo a manual database change made outside the sync engine.

## 4. HTTP API

All routes require `Authorization: Bearer $CONTENT_SYNC_TOKEN`.

| Method | Route | Body |
| --- | --- | --- |
| POST | `/api/content-sync/apply` | `{ "seed": {...}, "mediaManifest": [...], "actor": "..." }` |
| POST | `/api/content-sync/rollback` | `{ "runId": "...", "confirm": true, "actor": "..." }` |
| GET | `/api/content-sync/status` | none |

Security behaviour:

- no token configured → **503** (fail closed);
- missing/wrong token → **401**;
- constant-time token comparison; token never logged or returned;
- 40 requests/hour per client IP (in-memory per isolate);
- `Cache-Control: no-store` on every response;
- 2 MiB global body limit;
- validation/score/media failures → **422** with a stable error code;
- no rollback target → **404**; identifier conflict → **409**;
- unexpected errors → generic **500**; no internal details leak.

## 5. CLI

```bash
bun run sync:check                         # validate seed, scores, media manifest; no network
bun run sync:hosted -- --url https://...   # apply the seed
bun run sync:status -- --url https://...   # recent runs, counts, publication history
bun run sync:rollback -- --url https://... --run <runId>   # confirm is added by the script
```

`scripts/sync-hosted.ts` reads the token from `CONTENT_SYNC_TOKEN` or
`--token-file` (default `.data/secrets/content-sync-token`), never prints it,
and defaults the URL to the preview in `.freebuff/sites.json`. It refuses a
seed whose media manifest is missing or does not match `public/`.

## 6. Preview bootstrap without a reachable endpoint

`AUTO_APPLY_PUBLIC_SEED=1` makes the Worker apply the bundled seed on the first
non-sync request. It uses the same engine and records a `bundled` run. A later
isolate short-circuits when the latest successful, un-rolled-back run has the
same seed digest. This exists because Sites has no SQL console and the owner's
ISP blocks the preview host. It is a preview convenience, not a replacement for
the authenticated endpoint.

## 7. Demonstrated evidence (15 December 2026)

Local workerd (`127.0.0.1:8789`) with the real seed and D1:

1. `sync:check` — valid seed, 63 products / 54 reviews / 171 snapshots, 12 media files hashed and matching the manifest.
2. Idempotent apply — `inserted: 0, updated: 0, unchanged: 882, remoteExtra: 0`.
3. Incremental apply — one article title changed: `inserted: 0, updated: 1, unchanged: 881`; publication history recorded `updated: 1`; the rendered page showed the new title.
4. Rollback of that run — `restored: 1, deleted: 0, publications: 1`; the rendered page returned to the original title and the marker disappeared.
5. Private-table protection — the local run reported `privateTablesUntouched: true`; unit tests also verify users/subscribers survive apply and rollback.

The preview itself was seeded through the bundled path and renders 63 products,
43 articles, 54 reviews, 171 snapshots, 88 verification rows, 12 benchmarks and
12 media records. Direct CLI sync against the preview is blocked by the local
ISP, so it was not claimed as tested.

## 8. Limitations and owner actions

- No hosted admin account exists. Admin routes redirect to sign-in; a real owner
  account must be created deliberately in production, never seeded.
- Preview and production use separate D1 databases and secrets. Do not copy
  preview data or secrets to production.
- The sync token is a bearer secret. Rotate it if exposed; keep it out of Git,
  chat, screenshots and logs.
- Rate limiting is in-memory per isolate. It is a practical brake, not a global
  quota.
- A production sync must be preceded by a D1 backup and a restore drill.
