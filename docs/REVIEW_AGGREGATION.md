# Independent review aggregation

Status: **working**, run against the local database on 14 December 2026.
Owner: research pipeline. Related: `SCORING_METHODOLOGY.md`, `DATA_SOURCES.md`.

## What this does

The SpudScore is only as good as the reviews behind it. This pipeline finds
independent publisher reviews, reads the publisher's own published rating from
the page, records the provenance, and only then lets the review count.

It is deliberately narrow. A review is accepted when **all** of these are true:

1. The page was fetched by this pipeline and returned HTTP 200.
2. `robots.txt` allows the path for `TheRottenPotatoBot/1.0`.
3. The publisher terms do not forbid automated collection.
4. The page publishes a numeric rating in machine-readable form.
5. The page publishes a date, and the publisher and URL are recorded.
6. An excerpt of at most 240 characters was captured. The full review stays at
   the publisher.

Anything else stays a candidate with a written reason. No score is ever copied
from a search result, a snippet or a headline.

## Discovery

Three sources feed the candidate table:

- **Curated starting points.** Real review URLs that were requested by hand and
  confirmed to carry a machine-readable rating before being added to
  `CURATED_CANDIDATES` in `src/lib/review-harvest.ts`.
- **Publisher feeds.** RSS/Atom feeds from Tom's Hardware, Ars Technica, The
  Verge, Phoronix and TechSpot. An item becomes a candidate only when its title
  or link names a tracked product **and** the wording says review, hands-on or
  tested. Feeds are scanned, never mirrored.
- **Publisher sitemaps** (`--sitemaps`). Monthly sitemaps for the product's
  release month, one month before and four after, from Tom's Hardware, TechRadar
  and PC Gamer. A URL becomes a candidate only when the product alias starts
  within the first 30 characters of the path, the path says review or tested,
  and the path names no other variant (Ti, Super, laptop, XT, an AIB card) and
  no news, deal or opinion section. Page 2 of a review is refused: it is the
  same source. Sitemaps are never used to guess a score; the page must publish
  one.

The feed scan is the continuous part. The sitemap pass finds reviews the feed
has already forgotten, which is how the 2023 RX 7600 and 2025 RTX 5070 reviews
were found on 14 December 2026.

## Terms and robots

- `robots.txt` is fetched once per origin and parsed per RFC 9309: longest
  match wins, `Allow` wins a tie, `*` and `$` are supported.
- A missing `robots.txt` allows access; an unreadable one blocks the fetch.
- **TechPowerUp is excluded.** Its `robots.txt` reserves text and data mining
  and prohibits automated access without written permission. Its reviews stay
  link-only and are never fetched. The exclusion list lives in
  `TERMS_EXCLUDED_PUBLISHERS`.
- Pages that block the bot (Trusted Reviews returned 403) are not retried with
  a disguise. They are reported and skipped.

## Reading the score

1. **schema.org JSON-LD first.** The pipeline walks every
   `application/ld+json` block for a `Review` node with `reviewRating`. It
   records `ratingValue`, `bestRating`, `datePublished`, `author`, `publisher`
   and `itemReviewed`.
2. **Explicit rating line second.** Only when no JSON-LD rating exists, the
   visible text is searched for one unambiguous line such as `Rating: 8.5 /10`.
   The match must sit next to the words rating or score and must be in range.
3. **Nothing third.** No rating badge image, no JavaScript score, no estimate.

Normalisation keeps the raw value and its scale, for example
`4.5 / 5 → 90`, `77 / 100 → 77`, `9 / 10 → 90`. A score whose raw value
exceeds its own scale is refused, not clamped.

## Evidence read in this cycle

| Product | Publisher | Rating on page | Normalised | Date |
| --- | --- | --- | --- | --- |
| Raspberry Pi 5 (8GB) | Tom's Hardware | 4 / 5 | 80 | 2023-10-23 |
| RTX 4070 Super | TechRadar | 4.5 / 5 | 90 | 2024-01-16 |
| RTX 4060 | PC Gamer | 77 / 100 | 77 | 2023-06-28 |
| Arc B580 | Tom's Hardware | 4 / 5 | 80 | 2024-12-12 |
| Mac mini (M4) | XDA Developers | 9 / 10 | 90 | 2024-11-21 |
| RX 7600 | Tom's Hardware | 3.5 / 5 | 70 | 2023-05-24 |
| RX 7600 | TechRadar | 4.5 / 5 | 90 | 2023-05-24 |
| RTX 5070 | Tom's Hardware | 3.5 / 5 | 70 | 2025-03-04 |
| RTX 5070 | PC Gamer | 61 / 100 | 61 | 2025-03-04 |
| Hetzner Cloud | TechRadar | 4 / 5 | 80 | 2026-12-05 |
| RTX 4090 | Tom's Hardware | 4.5 / 5 | 90 | 2022-10-11 |
| RTX 4090 | TechRadar | 4.5 / 5 | 90 | 2022-10-11 |
| RX 7900 XTX | TechRadar | 5 / 5 | 100 | 2022-12-12 |
| RX 7900 XTX | PC Gamer | 81 / 100 | 81 | 2022-12-12 |

The last four are stored and displayed, but they fall outside the 48-month
window in the methodology, so they do not count toward a score. The RTX 4090
and RX 7900 XTX therefore stay unrated with reviews on file.

The Notebookcheck Beelink SER8 page returned HTTP 200 but publishes its rating
only as a badge image, so it stays a candidate with the reason "No
machine-readable rating". TechPowerUp is still never requested, because its
terms exclude automated collection.

The feed scan read 277 items across six feeds and matched no review of a
tracked product in this cycle. The sitemap pass found nine review URLs the feed
had dropped, plus the two RTX 4090 pages.

## Recalculation and verification

`scripts/verify-scores.ts` does not reimplement the methodology. It calls the
existing engine (`recalculateProductScore`) for every real product that has a
score, compares the result with the stored value, and writes a
`score_verifications` row. Without `--fix` it restores the previous product row
and deletes the snapshot it just wrote, so a check cannot quietly change a
published score.

Result after the sitemap harvest, `recalculateAll` and a read-only verification:

| Product | Score | Status | Counted reviews |
| --- | --- | --- | --- |
| Raspberry Pi 5 (8GB) | 90.2 | rated | 4 of 4 |
| ChatGPT Plus | 90.0 | provisional | 1 of 1 |
| RTX 4070 Super | 85.3 | rated | 5 of 5 |
| Mac mini (M4) | 84.6 | rated | 5 of 5 |
| Beelink SER8 | 82.4 | provisional | 2 of 3 (one conflict) |
| Arc B580 | 80.9 | rated | 4 of 5 (one conflict) |
| Hetzner Cloud | 80.0 | provisional | 1 of 1 |
| RX 7600 | 79.4 | provisional | 2 of 2 |
| Claude Pro | 70.0 | provisional | 1 of 1 |
| RTX 4060 | 69.7 | rated | 4 of 4 |
| RTX 5070 | 65.6 | provisional | 2 of 2 |

`scripts/verify-scores.ts` reports **11 of 11 products ok**: every stored score
equals a fresh recalculation. No product scored without evidence.

Totals after the run: **48 accepted reviews, 41 with a comparable score**, 11
products with a score (5 rated, 6 provisional) and 32 unrated. Before the run:
39 reviews, 32 scored, 5 rated, 3 provisional, 35 unrated. The audit still
reports 7 accepted reviews with no numeric score: they are qualitative and are
shown, not counted.

## Honest limits

- **Three products are one review short of a rating.** RX 7600, RTX 5070 and
  Hetzner Cloud each have 1-2 counted reviews and stay provisional until a third
  independent source publishes a machine-readable score. That is the rule
  working, not a bug.
- **ChatGPT Plus and Claude Pro have one scored review each.** Both stay
  provisional. PCMag's Claude review covers the chatbot as a whole, which is why
  the product page labels it as such.
- **Seven accepted reviews carry no numeric score.** They are qualitative
  (verdict text only) and are listed on the product page but cannot count. They
  are reported by the audit as a warning, not hidden.
- **IGN, KitGuru and Trusted Reviews were not usable**: IGN publishes its score
  only through JavaScript, Trusted Reviews blocks the bot, and KitGuru's rating
  is plain text in an unusual layout that the conservative parser does not
  accept.
- **Publisher rating semantics differ.** A "4/5" from Tom's Hardware and a
  "77/100" from PC Gamer are not the same instrument. Normalisation makes them
  comparable in scale, not identical in meaning; the methodology's reliability
  and recency weights are the only correction applied.

## Running it

```bash
bun run scripts/harvest-reviews.ts                 # dry run, nothing written
bun run scripts/harvest-reviews.ts --live --accept  # store and accept what passes
bun run scripts/harvest-reviews.ts --live --feeds   # include publisher feeds
bun run scripts/harvest-reviews.ts --sitemaps       # find reviews in publisher sitemaps
bun run scripts/harvest-reviews.ts --sitemaps --live --accept
bun run scripts/harvest-reviews.ts --product raspberry-pi-5-8gb
bun run scripts/verify-scores.ts                    # verify, change nothing
bun run scripts/verify-scores.ts --fix              # keep recalculated values
```

Both scripts open `.data/rottenpotato.db` (or `DB_PATH`) through the local D1
shim. Neither touches production.
