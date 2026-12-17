# Content integrity audit

> **Update 17 December 2026:** this file records the 14 December baseline. The current visual, authenticity and production-readiness audit is `docs/CONTENT_AUTHENTICITY_AUDIT_2026-12-17.md` (`bun run audit:content`: exit 0, 0 failures, 4 warnings; 0 demo rows; 12 approved product media).

**Date:** 14 December 2026 · **Database:** `.data/rottenpotato.db` (local SQLite, opened `readonly: true`) · **Command:** `bun run scripts/audit-content.ts` · **Exit code:** `1` (hard failures present)

This audit answers one question: would anything shown to a reader be misleading? It does not fix anything. It reads the local database and the source tree, and it prints a table plus a JSON summary. Hard failures exit `1`; warnings exit `0`.

The run above is a snapshot. Re-run it after any seed, import or editorial publish:

```
bun run scripts/audit-content.ts            # table + JSON
bun run scripts/audit-content.ts --json     # JSON only
DB_PATH=.data/other.db bun run scripts/audit-content.ts
```

If the database file is missing the script exits `2` and checks nothing. That is deliberate: a silent "all clear" on a missing database would be worse than no report.

## Update after the brand pass (14 December 2026)

The audit was re-run after the mascot and media work. Two hard failures are fixed and two remain.

| Measure | Before | After |
| --- | --- | --- |
| Generated illustrations used as product imagery | **7** | **0** |
| Files used as product imagery | 7 | 0 |
| Hard failures | 3 | **2** |
| Warnings | 9 | **8** |
| Product records | 49 | 49 |
| Products with approved authentic media | 0 | **0** |
| Mascot assets integrated | 0 | **5 poses** (20 files) |

What changed:

- `productImage()` and the slug-to-image map were deleted. `public/img/preview/` was removed from the
  served tree and quarantined in `docs/quarantine/ai-product-renders/`. Product cards and product
  pages now render the branded "No verified image" placeholder until an approved `product_media`
  row exists.
- The superseded `mascot-editorial.webp` was withdrawn from the live stylesheet and replaced with the
  approved artwork.
- The three missing mascot references (`mascot-approved`, `mascot-mixed`, `mascot-rotten`) are gone,
  and the admin form placeholder no longer looks like a real path, so `media.referenced_but_missing`
  is now 0.
- The audit also checks `product_media`: an approved row without a source, licence or file is a hard
  failure. There are no approved rows yet, so the check passes on an empty set.

Still failing, and still not fixed by design work:

1. **`demo.article_published` (4).** Four fixture articles are stored as `published`. They are
   labelled Demo in the interface, but the status itself should not be reachable for a fixture.
   Fix in the seed and add a release check. Owner: data/editorial.
2. **`demo.scored_product` (6).** Six fixture products carry scores computed from fictional reviews.
   The engine is honest; the rows are invented. Fix by keeping fixture products unrated at rest.
   Owner: data.

Not measured: whether a licensed manufacturer image could be obtained for the 49 records. None was
available in this session, so every product correctly shows the placeholder. Directory scans still
list six files over 200 KB: the five press PNGs and the brand-kit reference sheet. The PNGs are
deliberate export assets; the brand kit is reference material that should move out of `public/`.

## What was checked

| Area | Checks |
| --- | --- |
| Products | Rated with a missing/sub-1 score; rated with no accepted conflict-free numeric review; score without any accepted review; score/status contradictions; score outside 0–100; rated below the three-review threshold; price without a verification date; price older than 365 days; missing maker; missing release date; duplicate slug; duplicate name |
| Reviews | Accepted with no URL; accepted with no publication date; normalised score outside 0–100; raw score above its own scale; accepted without a numeric score; duplicate source URL per product; conflicted (`coi_flag = 1`) review present in a stored score calculation |
| Scores | High confidence with fewer than three counted reviews; product row vs newest snapshot drift; score with no snapshot; snapshot older than the newest accepted review; score older than the newest accepted review |
| Demo isolation | Demo articles marked published; demo products carrying a score status; non-demo rows pointing at demo products; whether product queries still filter `is_demo = 0`; whether any public page asks for `demo: true` |
| Editorial | Published with an empty body; standfirst stored as a JSON array; publication date in the future; published without a date; news/investigation/labs article with no source link; demonstration byline |
| Media | Every raster under `public/img/preview` and `public/img/editorial`; whether any is returned by `productImage()` or placed in a product template (hard failure); literal image references that point at missing files; unreferenced files over 200 KB |
| Source links | External `http(s)` links across reviews, claims, products, sources and article bodies; non-HTTPS links; placeholder hosts |

## Numbers from the first run (13 December 2026, before the brand pass)

| Measure | Value |
| --- | --- |
| Product records | 49 |
| Real products (`is_demo = 0`) | 43 |
| Demo product fixtures | 6 |
| Rated | 7 (5 real, 2 demo) |
| Provisional | 7 (3 real, 4 demo) |
| Unrated | 35 |
| Review rows | 48 (34 real, 14 demo) |
| Accepted reviews without a numeric score | 7 |
| Accepted reviews with a conflict flag | 2 |
| Score snapshots | 34 |
| Articles | 8 (4 real `in_review`, 4 demo `published`) |
| Published real articles | **0** |
| Raster images audited | 14 (8 in `preview/`, 6 in `editorial/`) |
| Images used as product imagery | **7** |
| External links found | 262 |
| Hard failures | **3** |
| Warnings | 9 |

## Hard failures

### 1. Generated illustrations are presented as specific products (7 files)

**Finding `media.generated_image_as_product`.**

`productImage()` in `src/preview/shared.ts` maps product slugs to generated artwork, and the product card and product page render the result:

- `/img/preview/gpu.webp` stands in for RTX 4070 Super, RTX 4060, RTX 5070 and Arc B580.
- `/img/preview/minipc.webp` stands in for Mac mini M4 and Beelink SER8.
- `/img/preview/sbc.webp` stands in for Raspberry Pi 5, Pi Zero 2 W and Orange Pi 5.
- `/img/editorial/cat-ai.webp`, `cat-software.webp`, `cat-hardware.webp` and `cat-emerging.webp` stand in for ChatGPT Plus, Claude Pro, Claude Code, GitHub Copilot, Cursor and others.

This is the exact failure the brand rules forbid: an AI image representing named commercial hardware and software. It is worse than a missing image because a reader can reasonably read it as the product. The remaining five files (`headphones`, `laptop`, `phone`, `vacuum`, `workspace`) are not wired into the product mapper, but they are product-shaped illustrations sitting in a `preview/` folder with no provenance record.

The fix is removal, not a better illustration: delete or quarantine `public/img/preview/`, remove the mapper, and render the neutral branded placeholder until a verified manufacturer asset exists. Owner: frontend. Blocker: no licensed product photography and no media provenance pipeline yet.

### 2. Four fixture articles are marked published (4 files)

**Finding `demo.article_published`.**

`demo-fixture-daily-rot-story`, `demo-fixture-deep-fried-investigation`, `demo-fixture-fresh-spuds-story` and `demo-fixture-labs-report` all have `status = 'published'`, `is_demo = 1`, real-looking dates (5–26 November 2026) and a byline that says "The Rotten Potato Editorial Desk (demo)". They are the only published articles in the database. Every real article is still `in_review`.

They carry a `Demo` chip in the preview and are filtered out when `DEMO_MODE` is off (the filter was checked statically and is present). The failure is still recorded because publication state is stored in the row, not enforced by a gate: a delete, export or promotion that drops the `is_demo` filter exposes fictional stories as published journalism. The demonstration is convincing enough that this is not a theoretical risk.

### 3. Six demo products carry public score statuses

**Finding `demo.scored_product`.**

The demo GPU, mini PC, coding-agent and other fixtures have `spudscore` values and `rated`/`provisional` statuses. The scores were computed by the real SpudScore engine from fictional reviews, so the *engine* is behaving; the *data* is invented. The preview labels them, but a stored score on a demo row is one filter bug away from being displayed as a real verdict.

## Warnings

| Check | Count | Meaning |
| --- | --- | --- |
| `media.referenced_but_missing` | 4 | `/img/preview/mascot-approved.webp`, `mascot-mixed.webp`, `mascot-rotten.webp` and `/img/media/example.webp` are referenced in code but do not exist. Broken image or silent fallback. |
| `media.large_unreferenced` | 1 | `public/img/brand/reference/brand-kit-v1.webp` (795 KB) is not referenced by source or CSS. Reference material, but it ships in `public/`. |
| `products.price_without_verification_date` | 20 | A price is shown with no date it was checked (16 real, 4 demo). |
| `products.missing_company` | 3 | `aider`, `cline`, `continue` have no maker linked, so the page prints "Independent". |
| `products.missing_release_date` | 20 | Mostly software records; the page prints "Not recorded". |
| `reviews.accepted_without_numeric_score` | 7 | Accepted reviews that cannot be counted. They are listed but add no weight. Correct per methodology, weak for evidence. |
| `editorial.no_source_links` | 3 | Daily Rot, Deep Fried and Labs fixtures cite no external link. Fixtures, but they model the wrong behaviour. |
| `editorial.demo_byline` | 4 | The byline names a demonstration fixture. |
| `links.not_https` | 1 | Orange Pi product page is linked over plain `http://`. |

Placeholder links: 17 records point at `example.invalid` / `example.com`; all are labelled demo fixtures. No live record points at `localhost`, `127.0.0.1` or `.test`.

## What passed

These checks returned zero. They are the reason the platform is not in worse shape:

- No rated product without a score, and no rated real product with fewer than three counted reviews.
- No score without accepted evidence; no score/status contradiction; no score outside 0–100.
- No confidence labelled `high` with fewer than three counted reviews.
- No accepted review without a URL or publication date; no score outside its scale; no duplicate review URL per product.
- No conflicted review inside a stored score calculation, and no snapshot drift between product rows and snapshots.
- No non-demo record pointing at a demo product.
- No published article with an empty body or a future date; no JSON-array standfirst in this database.
- Product queries still filter `is_demo = 0`.

## Unverified — not checked by this audit

1. **Link rot and link content.** 262 external URLs were counted, not fetched. Whether a review link resolves, still matches the product version or still supports the quoted excerpt is unknown.
2. **Licensing and permission.** The audit cannot tell whether a publisher excerpt is within the platform's quotation policy, or whether any image is licensed. No licence records exist in the database.
3. **Image content.** The audit identifies generated images and their usage, but it did not compare any image with the real product. No authentic images exist to compare.
4. **Production D1.** Only the local SQLite file was read. The deployed database (if any) may differ.
5. **Manufacturer/model accuracy.** A product name may still be wrong or stale; the audit only checks internal consistency, duplicates and links.
6. **Claim accuracy.** 10 claim rows exist, all `insufficient_evidence`. Whether the marketing claims are true is untested.
7. **Admin rendering paths.** The media and editorial screens were not exercised; the audit reads data, not HTTP responses.
8. **Runtime demo gating.** `demo: true` was checked statically in source, not by running the app with `DEMO_MODE=0`.
9. **Accessibility, layout and performance.** Out of scope for this audit.
10. **Community reviews.** 11 rows exist; all 11 are demo fixtures already marked `approved`. There is no real owner review, so the community channel is entirely simulated and moderation was not exercised.

## Recommended fixes

| Priority | Fix | Owner | Exit criterion for this audit |
| --- | --- | --- | --- |
| 1 | Remove `productImage()` and the `public/img/preview/` files. Render the neutral "authentic image not yet available" placeholder on every product card and product page. | Frontend | `media.generated_image_as_product` = 0 |
| 2 | Give demo articles a non-published status (`demo` or `draft`) and make `published` unreachable with `is_demo = 1`. Add a release check that refuses to export demo rows. | Data / seed + editorial | `demo.article_published` = 0 |
| 3 | Keep demo products unrated in the stored row, or isolate the demo database entirely (`DEMO_MODE` DB, not a flag). Compute fixture scores at render time only. | Data / seed | `demo.scored_product` = 0 |
| 4 | Remove or correct the three missing mascot asset references, and quarantine the brand-kit reference out of `public/`. | Frontend / brand | `media.referenced_but_missing` = 0, `media.large_unreferenced` = 0 |
| 5 | Record `price_verified_at` for every displayed price, or hide the price. | Research editor | `products.price_without_verification_date` = 0 |
| 6 | Link `aider`, `cline` and `continue` to their makers; add release dates where public. | Data editor | `products.missing_company` = 0 |
| 7 | Publish the first real article only after its sources are linked, then delete the demo published rows from any non-demo database. | Editor | `editorial.no_source_links` = 0, published real articles ≥ 1 |
| 8 | Change the Orange Pi link to HTTPS. | Content editor | `links.not_https` = 0 |

Priorities 1–3 are credibility blockers: they are the difference between a labelled prototype and a platform that shows invented evidence. Priorities 4–8 are data hygiene and can follow.

## Reproducing this report

```
bun run scripts/audit-content.ts > .data/audit-content.out 2>&1
echo $?          # 1 while the failures above remain
```

The JSON block at the end of the output is the machine-readable record. It includes every metric, every finding, sample identifiers and the exit code, so a later run can be diffed against this one.
