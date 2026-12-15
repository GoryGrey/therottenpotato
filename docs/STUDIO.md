# The editorial studio

The owner's control centre lives at `/admin`. Three pages make the automated
system observable, and one page manages the images.

| Page | Path | Role | What it answers |
| --- | --- | --- | --- |
| Newsroom | `/admin/newsroom` | editor | What did research find, what is drafted, which feeds are failing? |
| Reviews | `/admin/reviews` | moderator (decide: editor) | Which review candidates wait for a decision, and which scores are stale? |
| Health | `/admin/health` | moderator | What ran, what failed, how much media is stored, are fixtures present? |
| Media | `/admin/media` | editor | Which image is approved, with which source and licence? |

## Newsroom

- Stat strip: stories seen, waiting for a draft, drafted, duplicates rejected,
  drafts in the queue, feeds enabled.
- **Fetch feeds now** runs `runNewsroom()` for a few feeds (1–6, capped for a
  request budget) and stores new items. **Dry run** does the same without writing.
- **Build drafts** runs `buildDrafts()` on unused items. A draft carries its source
  URLs in the body, status `draft`, byline `The Rotten Potato Newsroom` and
  `ai_assisted = 1`.
- No action on this page publishes an article. Open the draft in
  `/admin/articles/:id`, check the evidence, then publish.
- Every action writes an `audit_log` row and redirects with a result notice.
- A full cycle with the whole registry runs from the server:
  `bun run scripts/newsroom.ts --run --live`.

## Reviews

- Candidates come from the harvester, which respects robots.txt and records the
  HTTP status of every page it read.
- **Accept** inserts the candidate into `reviews` as accepted evidence, only when
  the URL, publication date, publisher and normalised score are present, then
  recomputes that product's SpudScore.
- **Reject** records the reason. Nothing is deleted.
- The score table shows every product with a stored score, the number of counted
  reviews and the newest `score_verifications` verdict. Re-run the check with
  `bun run scripts/verify-scores.ts`; add `--fix` only after reading the output.
- Accepted-review moderation (accept, conflict, reject) is on the same page and
  posts to the existing `/admin/reviews/:id` handler.

## Health

Read-only. Shows the last ingestion sweeps, the last newsroom runs, media record
counts and approved bytes, approved records whose file is missing, review
candidate counts, demo row counts (must be zero in production), article counts
and the last 20 audit entries. If a job has never run, the page says so.

## Storage

- Images live under `public/media/products/` and are served from the same origin.
  There is no paid storage service in this setup.
- Uploads to an R2 bucket are not exposed: the `FILES` binding is not configured
  in `wrangler.jsonc`. The studio says so instead of failing silently.
- The R2 path exists in code (`FILES` in `src/lib/env.ts`, `media` table), so a
  binding can be added later without a schema change.

## Access

- The studio requires a signed-in owner, editor or moderator.
- Mutations pass `checkMutation()`: session, role, origin and CSRF token.
- Without `SESSION_SECRET` (and outside demo mode) admin writes fail closed with
  HTTP 503.
