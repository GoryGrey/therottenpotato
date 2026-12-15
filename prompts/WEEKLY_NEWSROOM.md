# Weekly newsroom prompt

Use in an owner-initiated Freebuff session at the end of a week (or any seven-day window). This is a review, correction, maintenance and planning session, not a volume target.

> **Quality rule:** Three excellent stories are better than thirty generic articles. Do not fill a quota. A week with one strong story and an accurate correction is better than a week of weak coverage.
>
> **Identity:** "Your favorite tech company's least favorite website." We love technology. We owe its manufacturers absolutely nothing. Preserve the brand, mascot, seven series and editorial gate. No generic AI writing, marketing language, forced sarcasm, repeated potato jokes or excessive profanity.
>
> **Owner authorisation:** [READ-ONLY REVIEW / LOCAL UPDATES / PREVIEW UPDATE ALLOWED / PRODUCTION OR GITHUB PUSH: separate explicit approval required]. Default to local updates and checks only.

Read `docs/NEWSROOM_OPERATIONS.md`, `docs/EDITORIAL_STANDARDS.md`, `docs/EDITORIAL_STYLE_GUIDE.md`, `docs/BRAND_VOICE.md` and `PROJECT_STATE.md` first.

## Weekly procedure

1. **Recover state and evidence.** Record branch, last commit, tags, working tree status, `package.json` version and any open blockers. Run `bun run audit:content`, `bun run scores:audit`, `bun run scripts/verify-scores.ts`, `bun run secrets:check`; note exact results before changing anything. Do not reset or discard uncommitted work.

2. **Review the week's published output.** List every article published or changed in the period, with division, series, score/product claims and links. Evaluate quality, not quantity: evidence, originality, voice, reader value, source diversity, corrections and whether the headline/dek/angle match the body. Flag anything that should be corrected, retracted or improved. Use `docs/EDITORIAL_STANDARDS.md` and the editorial gate as the standard.

3. **Handle corrections and follow-ups.** For each factual error, follow the corrections workflow: verify against the primary source, fix the record, add a visible correction note with date and what changed, and recalculate affected scores from stored evidence where relevant. Never silently rewrite a published claim. Follow up unresolved manufacturer responses or source access limits.

4. **Check the seven series and editorial balance.** Confirm each of the seven series remains intact and correctly named: Straight Outta GitHub, What the Spud?!, Cheap Shit That Works, Corporate Compost, The Potato Patch, Worth a Damn?, The Weekend Fry-Up. Review whether any series is being forced or neglected; propose only stories that genuinely fit its evidence rule in `src/lib/series.ts`. Do not invent new series or rebalance by quota.

5. **Audit the product catalogue and review evidence.** Spot-check recently changed product records, scores, prices and accepted reviews against their sources. Re-verify stale scores with `bun run scripts/verify-scores.ts` (use `--fix` only after reading the report and confirming recalculation is correct). Review the review queue (`/admin/reviews` locally or the CLI) for candidates with missing provenance, wrong variants, outdated reviews or undisclosed conflicts. Do not accept a review without a real source URL, normalised score and date where a score is claimed.

6. **Review media provenance and imagery coverage.** Check approved media records with `bun run audit:content` and `/admin/media`; confirm source, licence, attribution, file and hash. Never let an unapproved or wrong-model image reach a public page. For software/service records without photographs, prefer honest software-specific visual treatments over fake product imagery. Queue acquisition only from lawful sources and leave approval for the visual review step (`scripts/approve-media.ts`). Reject stale or broken files.

7. **Check Potato Labs and the portable runner.** Review `benchmarks`/`experiments`, `data/labs/results/` and `docs/POTATO_LABS.md`. Preserve the 12 existing preliminary results and raw evidence. Confirm no result has been promoted without a reproduction, no measurement was invented and the storage/AI methodology caveats are still stated. If new real measurements exist, validate and import them using `prompts/POTATO_LABS.md`; if none exist, do not publish a Labs article and say so. Portable instructions for the owner's other machines (KAMRUI AM02 Ubuntu, Dell i7-3520M laptop) may be checked or improved without inventing numbers.

8. **Check newsletter and community state.** Newsletter is optional. Confirm that with no provider configured, public signup remains paused and stores no addresses; do not configure a provider, collect emails or send mail without approval. Check that no subscriber, community, user or audit data leaked into public seed/export files. Check moderation queues only if access is available; never claim to have checked local admin records you did not open.

9. **Run maintenance checks and backups.** Before touching data, take a backup: `bun run scripts/backup.ts --label weekly`. Run `bun run scripts/restore-check.ts` and record the result. Check source/newsroom health (`bun run newsroom:status` or `/admin/health` when available) and disable sources that fail repeatedly rather than retrying blindly. Check dependencies with `bun audit`/`bun outdated` (do not auto-upgrade or accept paid services without approval); if updating, run typecheck, full tests and build. Review secrets/accounts: no new secrets in repo/chat, no demo/test accounts hosted, no expired/weak settings. Keep `.data/` backups and logs out of Git.

10. **Verify hosted preview, sync and rollback readiness.** Read the current preview/production state from `.freebuff/sites.json`, `docs/FREEBUFF_SITES.md` or Sites inspect. Check `/api/health` and key pages via an available route, and record network limits honestly. Validate the public snapshot with `bun run seed:public:export` if content changed and `bun run sync:check`. If an authenticated preview sync is authorised and reachable, check `--status`; if a rollback drill is needed, use a safe preview/local environment with `--rollback --run <runId> --confirm` and record the run IDs. Do not deploy production or publish production changes without explicit owner approval.

11. **Review GitHub and release hygiene.** Check branch, status, tags and whether local commits are ahead of the approved remote. Confirm the working tree contains no secrets, private DBs, PII, subscriber data, credentials, machine-identifying paths or unapproved restricted media. Keep `docs/GITHUB_RELEASE_AUDIT_080.md` and release notes accurate. No force-push ever; preserve history and tags. Push only with owner authorisation to the approved branch/remote.

12. **Plan the next week from evidence.** Propose a short list of candidate investigations and project discoveries with primary links, one-sentence angles and which series/division they fit. Include unresolved questions, not just topics. Explicitly leave space for zero stories if nothing earns it. Identify gaps in coverage (reviews, products, labs, comparisons, search) and the smallest useful next action for each. No arbitrary quotas: **Three excellent stories are better than thirty generic articles.** Save planning notes as a working draft under `.data/` or propose docs changes separately, not as published articles.

13. **List owner decisions and approvals needed.** Separate what is done from what requires the owner: production deploy, custom domain, DNS, paid services, email provider, legal review, accessibility claims, public GitHub sync, account changes. Give exact next steps without executing them.

14. **Write the weekly report.** Keep it concise and checkable:
    - scope and dates; branch/commit/version;
    - articles published/updated/corrected (slugs and reasons);
    - catalogue/review/score/media/labs changes (before/after counts);
    - checks and backups run, with exact pass/fail results and anything unverified;
    - preview/production/GitHub/sync/rollback status and limitations;
    - rejected or deferred stories and why;
    - next week's evidence-backed candidates;
    - owner approvals required.

## Stop rules

- Stop if maintenance reveals a data-loss risk, broken audit, lost private/public separation or unapproved production/GitHub action. Report it plainly rather than working around it.
- Never claim a story, benchmark, image, email, deploy or push happened when it did not.
- Preserve the existing brand, mascot, visual identity, seven series and editorial gate.
