# Product research prompt

Use in an owner-initiated Freebuff session to verify and update product records, independent review evidence, SpudScores and authorised media. This is evidence work, not catalogue padding and not marketing.

> **Standard:** Every record must be true, sourced and dated. No paid scores, no invented products or reviews, no inferred scores from headlines, no fake product imagery. If evidence is missing, leave the product unrated and say why.
>
> **Visual rule:** 37 software/service records do not need photographs. Use honest software-specific visual treatment (for example a designed monogram, category mark or clearly labelled generic visual) and never generate fake commercial product imagery or pretend an unauthorised logo/screenshot is ours. All visual changes preserve the approved brand, mascot and design system.
>
> **Owner authorisation:** [CHECK-ONLY / LOCAL UPDATES / PREVIEW UPDATE ALLOWED / PRODUCTION OR GITHUB PUSH: explicit approval required]. Default to local updates and checks; no paid services, no email, no public launch.

Read `docs/NEWSROOM_OPERATIONS.md`, `docs/EDITORIAL_STANDARDS.md`, `docs/REVIEW_AGGREGATION.md`, `SCORING_METHODOLOGY.md`, `docs/MEDIA_PROVENANCE.md` and `docs/SPUDSCORE_AUDIT_070.md` first.

## Procedure

1. **Scope and baseline.** State which products, categories or companies you will work on and why (new legitimate product, stale spec/price, missing independent reviews, wrong score evidence, missing provenance, software visual treatment). Record current counts and audit baseline:
   ```bash
   bun run audit:content
   bun run scores:audit
   bun run scripts/verify-scores.ts
   ```
   Do not touch unrelated records, existing scores without evidence or fixed media rows.

2. **Research the product from primary sources.** Verify maker, exact model/version, category, release date, specs, price (state launch MSRP/current retail/used and the date checked), official docs and what the product actually is. Use the manufacturer page, spec sheet, repository, filing or regulator document; note conflicts and missing details. Do not copy affiliate or SEO filler. For software/services, verify licence/pricing model and hosting/account requirements.

3. **Add or update the product record honestly.** Add missing companies/categories/products in `data/companies.ts`, `data/categories.ts` and `data/products.ts` or through the reviewed workflow. Run:
   ```bash
   bun run scripts/add-products.ts --dry-run
   bun run scripts/add-products.ts
   ```
   This inserts missing rows and never overwrites existing product records except linking a missing company where documented. Review changes; never hand-edit a SpudScore field. If a spec or price is unverified, leave it out or state the uncertainty; do not guess. Preserve real unrated products.

4. **Find independent review evidence.** Prefer independent publisher reviews with a real URL, publication date, reviewer when available, exact variant reviewed, raw score and scale and a short verbatim excerpt. Use the review harvester or evidence workflow only with source checks:
   ```bash
   bun run scripts/harvest-reviews.ts --product <slug>            # dry run
   bun run scripts/harvest-reviews.ts --product <slug> --live     # candidates only
   ```
   `--accept` accepts only candidates that pass all checks; inspect first. Alternatively add verified entries to `data/evidence/reviews.ts` and import with `bun run scripts/import-evidence.ts`. Never invent, average from memory, guess a missing score or treat a manufacturer claim as a review. Disclose supplied units/conflicts (`coi_flag`). If there is no numeric score, record coverage with null score; do not fake one.

5. **Recalculate and verify scores.** After accepted evidence changes, recalculate through the existing engine (`scripts/import-evidence.ts` updates affected products; studio/scripts recalculate where relevant). Never hand-set a score. Then run:
   ```bash
   bun run scripts/verify-scores.ts
   bun run scripts/verify-scores.ts --fix   # only after reading and confirming the report
   bun run scores:audit
   ```
   Check that score snapshots, confidence and rated/provisional/unrated labels match stored evidence. Re-read any published article quoting an old score and correct it visibly if needed. No paid scores or ranking changes.

6. **Acquire authorised media only when justified.** Existing approved media and public-domain/compatible-licence images are preferred. Check source page, licence, creator/attribution, exact model and variant. Candidate tools (`scripts/discover-media.ts`, `scripts/acquire-commons.ts`, `scripts/acquire-media.ts`) create candidates; they do not approve. Inspect the actual image by eye. Approve only when provenance is complete:
   ```bash
   bun run scripts/approve-media.ts --list
   bun run scripts/approve-media.ts --product <slug> --note "<what the image shows and why it is the right model/licence>"
   ```
   Reject wrong-model, low-quality or unlicensed assets with `--reject --note "..."`. Do not bypass 403s, paywalls or robots restrictions; do not use random photos for software/service records; do not generate fake product photos. If no authorised asset exists, keep the honest placeholder or software-specific visual treatment. The 37 software/service records should not be treated as missing-photo failures.

7. **Check related public content and links.** If a score, price or product status changed materially, check linked published articles, comparisons and series entries for stale numbers or claims. Draft a correction or update through the editorial gate; never silently edit a published fact. Confirm product slugs used in article `--product` links exist.

8. **Update the public snapshot and check integrity.** After local database changes:
   ```bash
   bun run seed:public:export
   bun run sync:check
   bun run audit:content
   bun run scores:audit
   bun run secrets:check
   ```
   Confirm private tables (users, sessions, subscribers, newsletter issues, community, outreach, audit log) are absent from `data/seed/public-content.json`. Confirm `data/seed/public-media-manifest.json` matches files under `public/`. Run relevant tests/full `bun run test` when code changed. Never fix a failing audit by lowering the standard.

9. **Preview update only when authorised.** If the owner authorised a preview update: `bun run build`, deploy the preview via the Freebuff Sites workflow with `site.manifest.json` (or authenticated `scripts/sync-hosted.ts --url <origin>` when reachable and configured), then verify `/api/health`, product pages, changed scores and media. Never touch production or push to GitHub without separate explicit approval. Record any unreachable host or unverified check honestly.

10. **Report exact changes.** List products added/updated (slug, field, source, date checked), reviews accepted/rejected with URLs, score before/after and verification result, media approved/rejected with licence, visual treatments added, files changed, commands and pass/fail results, seed/sync/preview status and remaining gaps. State explicitly if no new evidence justified a rating or image.

## Hard rules

- No fabricated products, reviews, scores, quotes, images, people or URLs.
- No paid scores, verdicts or ranking positions; no manufacturer edits to conclusions.
- No database hand-editing of scores, private tables or production D1 directly.
- No uploading/committing subscriber, user, session or community data; no secrets in chat, repo or logs.
- Stop and report if provenance is incomplete, an audit fails, or an image/model cannot be verified.
