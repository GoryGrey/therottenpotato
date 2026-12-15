# SpudScore integrity audit — 15 December 2026 (v0.7.0)

**Methodology:** `spudscore-1.1.0` · **Audit script:** `scripts/audit-spudscore.ts` (`spudscore-audit-1.0.0`) · **Database:** `.data/rottenpotato.db` (opened with `readonly: true`) · **Code:** `src/lib/spudscore.ts`

This audit was run read-only against the live local catalogue. It recalculated every
non-demo product with the published pure scoring engine, compared the results with the
stored `products` row and the newest `score_snapshots` row, inspected every non-demo
review, and checked the newest `score_verifications` row for every scored product.
Nothing in the database was changed by this audit.

**Verdict: PASS — 0 hard failures, 1 warning.** Every one of the 63 products reproduces
exactly from stored evidence: score, status and confidence (63/63). All 15 scored
products have a newest verification verdict of `ok`.

## 1. What was checked

| Area | Check | Result |
| --- | --- | --- |
| Reproducibility | Stored SpudScore = fresh recalculation from stored evidence | **63 / 63 match** (15 scored, 48 unrated) |
| Status rules | `rated` / `provisional` / `unrated` thresholds: ≥3 counted reviews, ≥3 distinct sources, mean reliability ≥55, reviewer-led rule ≥65 | **63 / 63 match** |
| Confidence | Stored `score_confidence` = recalculated tier (`high` ≥70, `moderate` ≥40, `low` <40) | **63 / 63 match** |
| Minimum evidence | No number without at least one counted review or another channel | Pass — no product has a score without counted evidence |
| Review provenance | URL, matching source registry row, publisher, date, title/context present | **54 / 54 accepted reviews complete** |
| Review links live | Every unique accepted review URL requested on 15 Dec 2026 | **54 / 54 returned HTTP 200/206** |
| Normalisation | `score_raw / score_scale × 100 = score_pct` (tolerance 0.51) | **47 / 47 consistent** |
| Duplicate detection | Same normalised URL twice for one product; duplicate source per product | **0 duplicate URLs**; 0 duplicate sources per product |
| Conflicts of interest | `coi_flag = 1` accepted reviews excluded from the score | **2 accepted, 2 excluded** |
| Version matching | `version_note` names a different/previous version → excluded | **1 accepted, 1 excluded** (Orange Pi 5 16 GB review) |
| Review age | More than 48 months older than the audit date → excluded | **10 accepted are older than 48 months; none counted** |
| Source independence | One counted review per publisher; duplicate reviewer publishers/hosts in registry | **0 duplicate reviewer names or hosts** |
| Verification trail | Newest `score_verifications` row = `ok` for every scored product | **15 / 15 ok** (78 ok / 10 historical stale rows in total) |
| Snapshots | Newest snapshot matches product row, recalculated score, status, confidence, sample size and parseable details | **62 / 62 present snapshots match**; 1 new unrated product has no snapshot yet |
| Channel separation | Potato Labs results and community ratings may not enter a SpudScore unless verified | **0 dimension benchmarks, 0 community ratings**; all 12 real benchmarks are `preliminary` and count for nothing |
| New product | CyberGeek Nano L1 is unrated, no invented score, no counted reviews | Pass (unrated, no score) |

## 2. Products with a score (15 of 63)

Catalogue totals: **63 products** — 5 rated, 10 provisional, 48 unrated; 54 accepted
reviews (47 with a comparable numeric score); 0 community ratings; 12 benchmark rows
(0 `dim:*` dimensions).

| Product | SpudScore | Status | Confidence | Counted / accepted | Distinct sources | Mean reliability | Newest review | Newest verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Raspberry Pi 5 (8GB) | 90.2 | rated | moderate | 4 / 4 | 4 | 68.0 | 2024-02-07 | ok (15 Dec 2026) |
| NVIDIA GeForce RTX 4070 Super | 85.3 | rated | high | 5 / 5 | 5 | 72.8 | 2024-01-16 | ok (15 Dec 2026) |
| Apple Mac mini (M4) | 84.6 | rated | high | 5 / 5 | 5 | 71.6 | 2024-11-21 | ok (15 Dec 2026) |
| Intel Arc B580 | 80.9 | rated | moderate | 4 / 5 | 4 | 69.0 | 2024-12-20 | ok (15 Dec 2026) |
| NVIDIA GeForce RTX 4060 | 69.7 | rated | high | 4 / 4 | 4 | 73.5 | 2023-07-03 | ok (15 Dec 2026) |
| AMD Ryzen 7 9800X3D | 90.0 | provisional | low | 1 / 1 | 1 | 76.0 | 2024-11-06 | ok (15 Dec 2026) |
| AMD Radeon RX 9070 XT | 90.0 | provisional | low | 1 / 1 | 1 | 76.0 | 2025-03-05 | ok (15 Dec 2026) |
| ChatGPT Plus | 90.0 | provisional | low | 1 / 1 | 1 | 72.0 | 2025-06-16 | ok (15 Dec 2026) |
| Beelink SER8 | 82.4 | provisional | low | 2 / 3 | 2 | 57.5 | 2024-07-08 | ok (15 Dec 2026) |
| NVIDIA GeForce RTX 5090 | 80.0 | provisional | low | 1 / 1 | 1 | 76.0 | 2025-01-23 | ok (15 Dec 2026) |
| Hetzner Cloud | 80.0 | provisional | low | 1 / 1 | 1 | 70.0 | 2026-12-05 | ok (15 Dec 2026) |
| AMD Radeon RX 7600 | 79.4 | provisional | moderate | 2 / 2 | 2 | 73.0 | 2023-05-24 | ok (15 Dec 2026) |
| Intel Arc B570 | 70.0 | provisional | low | 1 / 1 | 1 | 76.0 | 2025-01-16 | ok (15 Dec 2026) |
| Claude Pro | 70.0 | provisional | low | 1 / 1 | 1 | 78.0 | 2026-02-04 | ok (15 Dec 2026) |
| NVIDIA GeForce RTX 5070 | 65.6 | provisional | moderate | 2 / 2 | 2 | 75.0 | 2025-03-04 | ok (15 Dec 2026) |

Notes:

- All five rated products are **reviewer-led**: no community ratings or Potato Labs
  dimensions exist yet, so the rated status rests on the independent reviewer channel
  alone, under the published rule (≥3 counted reviews, ≥3 distinct sources, mean
  reliability ≥65). This is labelled on the product pages.
- Intel Arc B580 counts 4 of 5 accepted reviews: PCMag's review is excluded for a
  disclosed conflict (`coi_flag = 1`, supplied sample).
- Beelink SER8 counts 2 of 3: Notebookcheck's review is excluded for a disclosed
  conflict (`coi_flag = 1`, test device supplied by Beelink).

## 3. Unrated products that have reviews on file (9)

The remaining 39 unrated products have no accepted review on file. These 9 do, and the
published rules correctly keep them unrated:

| Product | Accepted | Counted | Why the reviews do not count |
| --- | --- | --- | --- |
| AMD Radeon RX 7900 XTX | 2 | 0 | Both reviews (Dec 2022) are older than the 48-month window |
| NVIDIA GeForce RTX 4090 | 2 | 0 | Both reviews (Oct 2022) are older than the 48-month window |
| Samsung 990 Pro 2TB | 2 | 0 | Both reviews (Oct–Dec 2022) are older than the 48-month window |
| Raspberry Pi Zero 2 W | 4 | 0 | 3 scored reviews (Oct–Nov 2021) are older than the window; 1 review has no numeric score |
| Orange Pi 5 | 2 | 0 | Magazin Mehatronika reviewed the 16 GB board — excluded as a different version; Phoronix published no numeric score |
| Claude Code | 2 | 0 | Both reviews are qualitative ("not a product review", no numeric score) |
| Cursor | 1 | 0 | Qualitative first-person test, no numeric score |
| GitHub Copilot | 1 | 0 | No numeric score published |
| Ollama | 1 | 0 | Hands-on with no numeric score |

Seven of the 54 accepted reviews carry no comparable numeric score. They are stored and
shown as qualitative coverage, never converted into a score.

## 4. Snapshots and verification history

- **171 score snapshots** for non-demo products: 157 under `spudscore-1.1.0`, 14 kept from
  `spudscore-1.0.0`. Old snapshots are preserved, not rewritten.
- Every product with a snapshot has its newest snapshot matching the product row and the
  fresh recalculation (score, status, confidence, sample size, parseable details).
- **62 of 63 products** have a snapshot. The exception is the newly added
  `cybergeek-nano-l1` record, which is unrated and has never been scored. When it is next
  recalculated it will get an `unrated` snapshot with no number. This is recorded as a
  warning, not a failure.
- **score_verifications:** 88 rows in total — 78 `ok`, 10 historical `stale` rows from
  earlier recalculation changes. The newest row for each of the 15 scored products is
  `ok` and matches the recalculated value (computed 15 Dec 2026 03:51 UTC by the live
  cycle's `scores` step).
- Running the same recalculation "as of now" produces 0.0 drift and no status changes on
  the audit date.

## 5. Evidence integrity details

- **Review authenticity / provenance:** all 54 accepted reviews have a valid https review
  URL, a matching row in the source registry, a publisher name, an   ISO publication date, and stored context (20 carry a short excerpt, 34 carry a verdict
  summary and author). The 34 without an excerpt come from the hand-curated evidence
  ledger, which stores a verdict line and author instead; every review has at least one of
  title, author, verdict or excerpt.
- **Live links:** all 54 unique accepted review URLs returned HTTP 200/206 to a bounded
  range request with an identified user agent on 15 December 2026
  (`.data/spudscore-audit-070/url-check.json`). This confirms the source pages are online;
  it does not re-verify every published rating value today. The review contents quoted in
  the v0.7.0 articles were checked separately during the editorial review.
- **Score normalisation:** 47 of 47 numeric reviews match `raw / scale × 100`. Examples:
  4.5/5 → 90, 77/100 → 77, 4.63/5 → 92.6, 6/10 → 60. No raw score exceeds its scale.
- **Duplicate detection:** no two reviews for a product share a normalised URL; no product
  has two accepted reviews from the same source in the current data. The engine also
  keeps one review per source (newest) and this behaviour is covered by tests.
- **Product identity:** every accepted review names its product or an explicitly noted
  partner card of the same GPU. The one variant mismatch (Orange Pi 5 16 GB review vs
  the 8 GB catalogue record) is explicitly excluded as a different version. Partner cards
  (RTX 4060 Ventus 2X, Arc B580) are recorded in `version_note` as the same GPU.
- **Source independence:** no reviewer publisher name or host appears on two source rows.
  (Duplicate hosts in the broader source registry are feed endpoints — Hacker News RSS,
  GitHub Releases, npm — not review publishers, and are not counted as reviewers.)
- **No demo contamination:** all checks restricted to `is_demo = 0`.

## 6. Potato Labs separation

- 12 genuine Potato Labs benchmark rows are on file for the CyberGeek Nano L1
  (2026-12-15), all with `verification = preliminary`. None is a `dim:*` SpudScore
  dimension result, none is `internal_verified` or `reproduced`, and **0 benchmarks
  contribute to any SpudScore**. The CyberGeek Nano L1 product is **unrated** with no
  number.
- No community ratings exist (0 rows), so no community channel contributes to any score.
- Every scored value is therefore **third-party review aggregation only**. Reader-facing
  pages label rated products as reviewer-led and state that Potato Labs testing is not
  part of the score.

## 7. Failures, warnings and issues found

- **Hard failures: 0.**
- **Warnings: 1** — `snapshot.not_yet_computed`: `cybergeek-nano-l1` is unrated and has no
  score snapshot yet. Not a score integrity problem; next recalculation will add one.
- No scoring code defect was found. The maths in `src/lib/spudscore.ts` were left
  untouched. Additional regression tests were added to `src/lib/spudscore.test.ts`:
  exact weighted channel blend and rounding, same-publisher deduplication and mean
  reliability over the counted set, and the confidence point table / tier boundaries.
  The scoring test file now has 31 passing tests (was 27).
- No live database repair was needed, so no `verify-scores --fix` command was run against
  `.data/rottenpotato.db`.

## 8. Limitations (carried from the methodology)

1. Every score is an aggregation of third-party publisher reviews. It is not original
   lab testing; those are separate channels and currently empty.
2. Source reliability weights (45–84) are editorial judgements, published in the source
   registry.
3. Publisher ratings are different instruments (4/5 versus 77/100); normalisation makes
   them comparable in scale, not identical in meaning.
4. Recency weighting and the 48-month window mean old reviews expire. For example, the
   counted RX 7600 reviews (May 2023) leave the 48-month window in May 2027 and the RTX
   4060 reviews (June–July 2023) in mid-2027; the next recalculation will then reduce
   those samples unless newer independent reviews exist.
5. Version matching is string-based (`different version` / `previous version` in
   `version_note`); a review of another variant that does not say so could slip through.
6. Only 5 of 63 products are rated; 10 are provisional on 1–2 reviews. This is the
   evidence state, not a scoring bug. No confidence interval is published; small
   differences between scores are not meaningful. Cross-category comparison is invalid.
7. The live URL check confirms reachability only; it is not a re-check of page content or
   a legal review of publisher terms.

## 9. Manufacturer independence

A manufacturer cannot buy, influence or remove a SpudScore. No payment, sponsorship,
affiliate arrangement or manufacturer-supplied review enters the scoring inputs.
Scores are calculated by one deterministic function from stored, dated, cited reviews
from independent publishers; the only way to change a score is to correct the underlying
evidence (a wrong fact, a misattributed review, a withdrawn source), and corrections are
recorded through `/corrections`. Disclosure conflicts of interest (`coi_flag`) exclude a
review from the count; two reviews are excluded on that basis today. Manufacturers may
submit corrections to factual details, not to a score they dislike.

## 10. How to re-run this audit

```bash
# Read-only audit: prints the table and findings, exits 1 on a hard failure
bun run scripts/audit-spudscore.ts --out .data/spudscore-audit-070/spudscore-audit.json

# Scoring unit tests (31 pass, 0 fail)
bun test src/lib/spudscore.test.ts

# Full recalculation comparison on a throwaway copy (never on the live DB for a check)
cp .data/rottenpotato.db .data/spudscore-audit-070/copy.db
DB_PATH=.data/spudscore-audit-070/copy.db bun run scripts/verify-scores.ts
```

Evidence saved on 15 December 2026 under `.data/spudscore-audit-070/`:
`spudscore-audit.json` (full machine-readable report), `audit-run.log` (console output),
`url-check.json` (live link status for 54 unique review URLs).
