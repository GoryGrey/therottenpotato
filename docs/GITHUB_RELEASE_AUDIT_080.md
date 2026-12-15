# GitHub release audit — v0.8.0 "The First Harvest"

**Date:** 15 December 2026
**Repository:** `https://github.com/GoryGrey/therottenpotato` (public; `origin` configured)
**Audit scope:** Entire local Git history, refs/tags, tracked files, current pending changes, ignored local files, and the published public seed. No push, force-push, remote change or history rewrite was performed.
**Method:** Read-only Git inspection (`git log`, `git rev-list`, `git grep` across every commit, `git fsck`, `git ls-remote`), `bun run scripts/check-secrets.ts`, public-seed checks, manual review of docs/media/configs, and a targeted current-tree sanitisation.

## 1. Bottom line

- **No credentials, private databases, subscriber records, user/admin accounts or real personal data were found in tracked files or in the four-commit history.**
- The remote is reachable but **empty (`git ls-remote origin` returned zero refs)**. Nothing has been pushed. The first push would publish **all four commits, both tags and the entire tracked tree**.
- Two machine/media sanitisation improvements were applied in the **current working tree only** (section 7). Because history must be preserved and force-pushing is forbidden, the old machine label, the withdrawn AI renders and the withdrawn AI mascot image **remain reachable in existing commits/tags** and would become public on a normal push.
- **Owner approval is required before any push**, in particular on history exposure, brand/mascot redistribution, the missing repository licence, and internal security/operations documentation.

## 2. Repository and history state

| Item | State |
| --- | --- |
| Branch `release/0.8.0` | At `1d308fa` (`v0.7.0`) with uncommitted v0.8.0 work |
| Branch `release/0.7.0` | `1d308fa` |
| Branch `main` | `9bd6b9e` (`v0.6.0`) |
| Tags (annotated, local) | `v0.6.0` → `9bd6b9e`; `v0.7.0` → `1d308fa` |
| Remote `origin` | `https://github.com/GoryGrey/therottenpotato.git`; public; **0 refs returned** |
| Commit history | 4 commits, ~12 MB `.git` |
| Tracked files at `1d308fa` | 394 files, ~13.0 MB tree |
| Commit metadata | `GoryGrey <124209770+GoryGrey@users.noreply.github.com>` for the last three commits; `The Rotten Potato <dev@therottenpotato.invalid>` for the first commit |
| Local-only state | `.data/` (working DB, `.data/secrets/` preview secrets, logs, screenshots), `.freebuff/sites.json`, `dist/`, `node_modules/`, `.wrangler/` — all ignored, none tracked |

History commits (oldest first):

| Commit | Subject | Files | Notes relevant to publication |
| --- | --- | --- | --- |
| `73ba960` | Build the platform foundation | 123 | Foundation code, catalogue, SpudScore, admin/research pipeline |
| `01936f7` | Phase II | 147 | Added `public/img/editorial/mascot-editorial.webp` (AI mascot interpretation, later deleted) |
| `9bd6b9e` (tag `v0.6.0`) | Build a Publication Worth Visiting | 279 | Added `docs/quarantine/ai-product-renders/*.webp` (9 withdrawn AI images); removed the earlier `public/img/editorial/mascot-editorial.webp` |
| `1d308fa` (tag `v0.7.0`) | The Road to Launch | 394 | Added `.env.example`, CI, security audit, editorial review records, 12 raw benchmark logs; contains old benchmark machine label in results JSON |

**Unreachable local objects:** `git fsck --unreachable --no-reflogs` lists 15 unreachable blobs (4.5–37 KB). These are prior working copies of files. A naive pattern scan hits one old copy of `scripts/check-secrets.ts` because it contains detector regex text (`github_pat_`, `sk-`, `AKIA`), not an actual credential. Unreachable objects are **not** part of any branch/tag and are not sent by a normal `git push`, but they do exist in the local object store; do not publish a raw copy of the workspace or `.git` directory.

## 3. Findings by category

| Category | Finding | Status / owner action |
| --- | --- | --- |
| Credentials / secrets | No real secret, token, password, private key or API key in tracked files or any commit. `scripts/check-secrets.ts` passes (401 paths at first audit pass; 408 paths / 354 text files on the final pass after parallel v0.8 docs were added). Only known development/test placeholders exist in tests, `src/lib/env.ts` and `scripts/dev.ts`; strict runtime config rejects them. `.env.example` contains names only. `wrangler*.jsonc` use placeholders. CI uses no repository secrets. | **Clear** (re-run scan after all v0.8 files are final) |
| Private databases | No `.db`, `.sqlite`, `.sqlite3`, `.db-wal` or backup files tracked in any commit. Working DB `.data/rottenpotato.db` is ignored. | **Clear** |
| Personal information | No private email addresses, names, addresses or subscriber data in tracked files. Emails found are placeholders (`example.com/.invalid/.test`), public role addresses (`research@`, `security@`, `editorial@` on project domains), or public mailing-list message-ID URLs (one contains `wafgo01@gmail.com` inside a `lore.kernel.org` URL in an article/review record). `owner@example.invalid` appears only in documentation/verification examples, not in the public seed or hosted seed. | **Clear**; owner may confirm the public mailing-list Message-ID is acceptable |
| Subscribers / community / admin accounts | No subscriber rows, sessions, users, admin accounts, moderation reports or audit log in Git or the public seed. `data/seed/public-content.json` excludes all private tables by allowlist and passed its sensitivity scan. The local QA owner `owner@example.invalid` and its sessions were removed from the ignored `.data/rottenpotato.db`; the hosted seed contains zero users, sessions and subscribers. | **Clear** |
| Machine-identifying information | Current tracked benchmark results file contained machine label `cybergeek-l1-owner-unit` (13 lines). **Sanitised in the current tree** to alias `potato-labs-unit-1`. The public seed already uses the alias and no local scratch paths in benchmark rows. Hardware/software specs (Ryzen 7 5700U, RAM, SSD model, BIOS, OS) remain in benchmark JSON, raw logs and published lab articles; no hostname, username, serial number or network detail was found. | **Current tree sanitised**; old label remains in commit `1d308fa` and tag `v0.7.0` |
| Restricted media | Withdrawn AI product renders (9 `.webp`, ~284 KB) under `docs/quarantine/ai-product-renders/` were tracked. Removed from the **current tree**; README retained with a note. Withdrawn AI mascot `public/img/editorial/mascot-editorial.webp` was tracked in `01936f7` and deleted in `9bd6b9e`; the quarantine copy was tracked from `9bd6b9e`. All remain in history. | **Current tree cleaned**; historical presence cannot be removed without rewriting history |
| Proprietary / licensed assets | 12 approved product photographs under `public/media/products/` use CC BY 4.0, CC BY-SA 4.0 or CC0 and are documented in `docs/MEDIA_PROVENANCE.md` and `ASSET_MANIFEST.md`. Fonts have `public/fonts/LICENSES.txt`. Brand/mascot artwork, logo variants, `public/img/brand/reference/brand-kit-v1.webp` and the owner-supplied master files in `public/img/brand/mascot/source/` (~5 MB) are included. Editorial diagrams/charts and placeholder SVGs are project originals per `ASSET_MANIFEST.md`. **There is no root `LICENSE` file**, so public redistribution defaults to all rights reserved. | **Owner action:** confirm right to publish mascot/brand/source masters and add a licence (or keep the repository private) |
| Unnecessary internal security details | `docs/SECURITY_AUDIT.md` (F1–F12, residual CSP/rate-limit/redirect risks and admin controls), `docs/PRODUCTION_DEPLOYMENT.md`, `docs/OPERATIONS.md`, `docs/LAUNCH_CHECKLIST.md`, `docs/RELEASE_REPORT_070.md`, `README.md`, `DEPLOYMENT.md`, `VERIFICATION.md` and `scripts/check-secrets.ts` expose internal runbooks, threat-model notes, admin bootstrap steps, test account names and scanner patterns. No live credentials or exploitable secrets were found, but these are internal working documents. | **Owner decision:** publish as-is for transparency, or move sensitive runbooks/audit details to a private operations repository before a public push |
| Pending v0.8.0 changes | At audit time the working tree has v0.8.0 code changes plus new files (`scripts/sync-hosted.ts`, `src/lib/bundled-seed.ts`, `src/lib/content-sync.ts`, `src/lib/content-sync.test.ts`, `src/lib/public-seed.ts`, `src/routes/content-sync.ts`, `data/seed/public-media-manifest.json`). No token, site ID or preview secret is hardcoded; preview secrets live only in ignored `.data/secrets/` and the Sites secret store. Additional newsroom docs, prompts and release reports being prepared in parallel must be included in the final pre-commit scan. | **Scan again before commit**; do not commit `.data/`, `.freebuff/`, `.dev.vars`, `dist/`, `site.manifest.json` |

## 4. Secret scan detail

- `bun run scripts/check-secrets.ts` → **PASS**: `Secret scan: 358 text file(s) scanned, 45 binary/large file(s) skipped, 403 path(s) checked.` (Final pass after all v0.8.0 docs and prompts were added.)
- Historical pattern sweep across all four commits found no real tokens/keys. The only textual pattern matches were the detector regexes in `scripts/check-secrets.ts` and `scripts/export-public-seed.ts`.
- Known throwaway values (`dev-local-only-secret-change-me`, `test-secret-value-that-is-long-enough`) appear only in development/test paths and are explicitly refused by `validateRuntimeConfig()` for `preview`, `staging` and `production`.
- `.git/config` has no credential helper token, OAuth header or embedded password; only the public `origin` URL.
- `.gitignore` covers `.data/`, `.env`, `.env.*` (except `.env.example`), keys/certificates, `*.db*`, logs (with a narrow raw-benchmark exception), `.wrangler/`, `.freebuff/`, `.cloud-attachments/`, `dist/`, `node_modules/` and `site.manifest.json`. Note: a root `.dev.vars` (Wrangler's default local secret file) is **not** currently ignored; this audit's local Wrangler run used `.data/dev.vars`, which is ignored. Add `.dev.vars` to `.gitignore` if that default location is ever used.

## 5. Public seed review

`data/seed/public-content.json` (and the new `data/seed/public-media-manifest.json`) contain only allowlisted public tables: 43 published articles, 63 products, 54 accepted reviews, 171 score snapshots, 88 public score-verification rows, 12 approved product-media records (with 12 published-file digests in the manifest), 12 benchmarks, 3 experiments and public settings. They contain no users, sessions, subscribers, newsletter issues, drafts, news items, review candidates, moderation data, outreach prospects or audit logs. The benchmark rows are already anonymised (`potato-labs-unit-1`), with attachment fields reduced to `raw/<filename>`; the article prose still mentions the local import command `.data/labs/raw/<run-id>/` as documentation of the procedure, not as a machine path. `scripts/sync-hosted.ts --check` validates the seed, scores and media manifest. Score-verification rows were added to the public allowlist so a fresh database can pass the SpudScore audit; they contain only product id, before/after score, counts, verdict, detail and timestamps.

## 6. History exposures that a normal push would publish

Because the brief requires preserving history/tags and forbids force-pushing, these are **not** removable from a normal first push:

1. `1d308fa` / tag `v0.7.0` (and `release/0.7.0`) contains `"cybergeek-l1-owner-unit"` in `data/labs/results/cybergeek-l1-2026-12-15.json` (13 lines: submitter string and 12 `machine_id` values).
2. `9bd6b9e` / tag `v0.6.0`, `1d308fa` / tag `v0.7.0` contain the nine withdrawn AI product-render images in `docs/quarantine/ai-product-renders/` (they were removed from the current tree only).
3. `01936f7` and `9bd6b9e` contain the withdrawn AI mascot image `public/img/editorial/mascot-editorial.webp` (added in `01936f7`, deleted in `9bd6b9e`).
4. All history contains the owner-supplied mascot/brand art and all internal operational/security documentation listed above.

If the owner requires a public repository with no historical exposure, the only options are to keep the repository private or to create a new clean repository/orphan history from a sanitised tree (which discards the existing commit history/tags and conflicts with the "preserve history" instruction). The current plan therefore requires **explicit owner acceptance of the historical items** before pushing.

## 7. Sanitisations performed in the current tree

1. `data/labs/results/cybergeek-l1-2026-12-15.json`
   - Replaced `"submitted_by": "Potato Labs (owner machine cybergeek-l1-owner-unit)"` with `"submitted_by": "Potato Labs (potato-labs-unit-1)"`.
   - Replaced all 12 `"machine_id": "cybergeek-l1-owner-unit"` values with `"potato-labs-unit-1"`.
   - Measurements, environment, configs and attachment hashes are unchanged; JSON still parses and has 12 runs. (The public seed already used the alias.)
2. `docs/quarantine/ai-product-renders/`
   - Removed the nine tracked `.webp` files from the current tree (`gpu`, `headphones`, `laptop`, `mascot-editorial`, `minipc`, `phone`, `sbc`, `vacuum`, `workspace`).
   - Retained `README.md` with a note that the images remain only in Git history (`9bd6b9e`).
   - No code or test referenced these images. Some docs still describe the quarantine directory historically (`ASSET_MANIFEST.md`, `CHANGELOG.md`, `docs/CI_AND_RELEASE.md`, `docs/CONTENT_AUDIT.md`, `docs/DESIGN_REFERENCE.md`, `docs/RELEASE_REPORT_070.md`); update wording in the release report if desired.
3. No mascot/brand masters, product photos, seed data, database, content-sync files or lab docs were changed by this audit.

## 8. Checks run

- `bun run scripts/check-secrets.ts` — PASS (final pass after all v0.8.0 docs: 403 paths checked, 358 text files scanned, 45 binary/large skipped).
- History pattern sweep over all commits (`git rev-list --all`) — no real credentials; only detector regex matches.
- `git grep -n 'cybergeek-l1-owner-unit'` in tracked worktree — none after sanitisation; JSON parse check confirms 12 runs with `potato-labs-unit-1`.
- `bun test src/lib/public-seed.test.ts src/lib/labs.test.ts` — 21 pass, 0 fail, 295 assertions.
- `git ls-remote origin` — exit 0, 0 refs (GitHub repository is public and empty; no push done).
- `git fsck --unreachable --no-reflogs` — 15 unreachable old blobs; one contains `scripts/check-secrets.ts` regex text only, not a secret.

## 9. Owner approvals required before the initial push

1. **Visibility choice:** confirm whether `https://github.com/GoryGrey/therottenpotato` stays public or is made private. If it stays public, approve publication of the internal security/operations docs, or request that they be moved/removed.
2. **History exposure:** explicitly accept or reject the historical items in section 6 (old machine label, withdrawn AI renders, withdrawn AI mascot, brand/mascot masters, full internal docs). They cannot be removed without rewriting history, which is out of scope.
3. **Brand/media licence:** confirm the right to redistribute the owner-supplied mascot/brand assets (including `public/img/brand/mascot/source/` masters and `brand-kit-v1.webp`) under the chosen repository visibility, and decide on adding a root `LICENSE`. The 12 product photos are CC0/CC BY/CC BY-SA with attribution recorded; keep attribution visible.
4. **Internal runbooks:** decide whether `docs/SECURITY_AUDIT.md`, `docs/PRODUCTION_DEPLOYMENT.md`, `docs/OPERATIONS.md`, `docs/RELEASE_REPORT_*.md`, `docs/CI_AND_RELEASE.md` and similar working documents should ship in the public repo or move to private operations storage.
5. **Final hygiene:** after all v0.8.0 docs/prompts are written, run `bun run scripts/check-secrets.ts`, confirm `.data/`, `.freebuff/`, `.dev.vars` and `site.manifest.json` are not staged, and remove/rotate any preview secret that was ever shared. Preview secrets created for this work live only in ignored local files and Sites' secret store.
6. **Push authorization:** only after items 1–5, commit the verified release on `release/0.8.0`, create tag `v0.8.0`, fast-forward `main` as agreed, and push **without force**. Example (do not run until authorized):

```bash
git push origin release/0.8.0
git push origin v0.8.0
# if main is to be the stable branch:
git branch -f main release/0.8.0   # local pointer only; or fast-forward main and push
git push origin main
```

Never use `--force`, `--force-with-lease`, `git filter-repo`/`filter-branch`, or rewrite existing tags as part of this release. If historical exposure is unacceptable, keep the repository private (or start a new sanitised repository by owner decision) instead of rewriting this one.
