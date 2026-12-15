# Launch checklist — The Rotten Potato

**Status at v0.8.0 (15 December 2026): PREVIEW PUBLISHED; NOT READY FOR PRODUCTION LAUNCH.** The Freebuff Sites preview at `https://therottenpotato-dg702w-preview.freebuff.site` is published and seeded. Production is not deployed or published, no domain has been purchased, no email provider is connected and nothing is pushed to GitHub. The remaining launch gates are owner decisions and external dependencies listed below.

How to use: copy this file into the owner's launch log (or tick it in place) only when the evidence exists. Every box needs a date, a command output or a link — "looks fine" is not evidence.

Legend: `[ ]` open · `[x]` verified in this workspace (evidence path) · `[BLOCKED]` needs an owner decision or external service. Commands assume the repo root on the owner's machine.

---

## A. Release candidate gates (local, before any deployment)

- [x] Type check passes: `bun run typecheck` exit 0.
- [x] Full test suite passes: `bun test` — **306 pass, 0 fail, 4,035 assertions, 20 files**.
- [x] Production build succeeds: `bun run build` writes `dist/worker.js` + `site.manifest.json`.
- [x] Content integrity audit passes with **0 hard failures**: `bun run audit:content` exit 0 (warnings recorded in the completion report).
- [x] Editorial quality gate enforced at publish (CLI + admin editor): `src/lib/editorial-gate.ts`, tests in `src/lib/editorial-gate.test.ts`; audit fails on any published article that breaks it.
- [x] Every published article has a recorded editorial review (reviews + outcomes in `docs/EDITORIAL_REVIEW_070.md`; weak pieces rewritten or unpublished).
- [x] Every displayed SpudScore is recomputed from stored reviews and verified (`bun run scripts/verify-scores.ts`; newest verification row `ok` for every scored product).
- [x] All approved product imagery has provenance rows (`product_media`, source/licence/attribution) and no generated product renders are served.
- [x] Potato Labs results are real, imported through `labs:import` with raw logs attached, and marked preliminary until independently reproduced.
- [x] Security audit complete with no unresolved critical/high findings (`docs/SECURITY_AUDIT.md`); F9 esbuild advisory fixed (`bun audit` 0 vulnerabilities) and F12 redirect validation fixed.
- [x] Published preview checked at `https://therottenpotato-dg702w-preview.freebuff.site` (home, product, Labs, article, signed-out admin redirect); production is not deployed.
- [x] Authenticated content sync and rollback demonstrated on local workerd (882 unchanged, 1 article update, rollback restored 1).
- [x] Backup and restore demonstrated locally: `bun run scripts/backup.ts --label prelaunch` then `bun run scripts/restore-check.ts` pass; record the backup filename and SHA-256.
- [x] Public pages checked at 390 / 768 / 1440 px and automated accessibility checks run (`docs/PUBLIC_EXPERIENCE_AND_A11Y.md`); manual screen-reader pass still open (see E).
- [x] Desktop and mobile screenshots captured and inspected for the release report.
- [x] **Clean pre-launch state in the working database:** local QA owner `owner@example.invalid` and its sessions removed; 0 users, 0 sessions, 0 subscribers, 0 demo products/articles. The hosted seed contains no users or subscribers.
- [x] Fresh local backup taken after the final content edits (`bun run backup --label v080-clean`) and restore drill passed (SHA-256, integrity, 43 table counts).
- [ ] `bun run scripts/launch-check.ts --target production` passed with evidence for the final production config (owner action).

## B. Owner decisions (must be explicit before any cloud action)

- [ ] **[BLOCKED]** Approve public launch and approve making the GitHub repository public (`GoryGrey/therottenpotato` is currently public — confirm that is still intended and that no private operational file is tracked; `git ls-files` audit in `docs/CI_AND_RELEASE.md` section 8).
- [ ] **[BLOCKED]** Choose the production domain and buy it (Cloudflare Registrar at cost, `.com` $11.17/year; or another registrar). No domain has been purchased.
- [ ] **[BLOCKED]** Legal review and sign-off: privacy policy, terms, editorial policy, corrections policy, publisher excerpt/quotation policy, accessibility statement. Current pages are drafts.
- [ ] **[BLOCKED]** Trademark / brand-name clearance for "The Rotten Potato" and the domain.
- [ ] **[BLOCKED]** Cloudflare plan: stay on Workers Free or enable Workers Paid ($5/month minimum). Recommended: Free until traffic or CPU needs it; consider Paid at ~100k monthly visitors.
- [ ] **[BLOCKED]** Newsletter delivery provider decision: Resend (Free 3,000/month; Pro $20/month), Brevo (Free 300/day; Starter $9+/month), MailerLite (Free 250 subscribers/2,500 emails; Comfort $10.80+/month), or Cloudflare Email Sending (Paid plan, transactional terms), or remain blocked. No provider is connected and no email may be sent without this decision.
- [ ] **[BLOCKED]** Scheduled automation: approve registering the local Windows task `RottenPotatoResearch`, and separately decide whether cloud Cron Triggers are ever wanted. Neither is enabled today.
- [ ] **[BLOCKED]** Approve manufacturer outreach (sending any outreach email/contact). Drafts and templates only; nothing has been sent.
- [ ] **[BLOCKED]** Set the legal contact email (`CONTACT_EMAIL`) and privacy/terms contact details (no invented address is published today).
- [ ] **[BLOCKED]** Review remaining audit warnings and accept or fix them: price without verification date, products without release dates, accepted reviews with no numeric score, deliberate `http://` source links.

## C. Content and editorial

- [ ] All published articles read end to end after the editorial pass; corrections list reviewed by the owner.
- [ ] Every series has at least one genuine published story (or is hidden from navigation — empty series are never listed).
- [ ] Homepage hierarchy, related links, series feature and "On the bench" strip checked on the final database (not a demo copy).
- [ ] No article claims first-hand testing that was not done; Potato Labs articles quote only our measured data and state limits.
- [ ] Newsletter signup wording, unsubscribe flow and privacy notice link reviewed by the owner/lawyer.
- [ ] Copyright/licence check on all `product_media` assets and credited sources; attribution strings present on the pages.
- [ ] `robots.txt` and sitemap verified against the final production domain (not the local hostname).

## D. Infrastructure and configuration (staging first)

- [ ] `wrangler.staging.jsonc` and `wrangler.production.jsonc` placeholders replaced with real D1 `database_id` values and the real `SITE_ORIGIN`.
- [ ] D1 databases created: `npx wrangler d1 create rotten-potato-staging` and `npx wrangler d1 create rotten-potato-prod` (owner action).
- [ ] Migrations applied to staging and verified: `npx wrangler d1 migrations apply rotten-potato-staging --remote --config wrangler.staging.jsonc`; all tables and columns present.
- [ ] `SESSION_SECRET` set per environment via `wrangler secret put` (32+ random characters, different per environment, not a known dev secret); `INGEST_TOKEN` set or explicitly unused.
- [ ] `APP_ENV=staging|production` and `DEMO_MODE=0` confirmed in the deployed Worker vars; no secret exists in any `wrangler.*.jsonc`.
- [ ] `assertRuntimeConfig(c.env)` wired into the Worker's request middleware as the runtime backstop (helper in `src/lib/env.ts`; deploy checks call it, but runtime wiring is a code change to confirm).
- [ ] `bun run scripts/launch-check.ts --target production --config-only` has **0 failures** for the final config (with `SESSION_SECRET` supplied in the shell, never committed).
- [ ] `bun run scripts/deploy-check.ts --target staging` passes with 0 failures; then production.
- [ ] Staging deployment smoke-tested: `/api/health`, homepage, product record, article, compare, search, `/admin` redirect, `/robots.txt`, `/sitemap.xml`, `/rss.xml`, OG card, a demo slug returns 404.
- [ ] Production data imported through the public-safe path (or entered in the studio); no `users`, `sessions` or `newsletter_subscribers` rows imported from local; no `is_demo = 1` rows exist.
- [ ] Owner account created in production with a unique long password; no `owner@example.invalid` or other test account exists; local owner not copied.
- [ ] Custom domain added to the Worker, HTTPS active, `http://` and `www`/apex redirect consistently; `SITE_ORIGIN` matches the canonical host; redeployed after setting it.
- [ ] Production deployment smoke-tested with the same list as staging, plus one admin write and its audit row.
- [ ] Rollback rehearsed on staging: `wrangler deployments list` → `wrangler rollback`; confirm the previous version serves correctly.

## E. Security, privacy and compliance

- [x] Security findings report written (`docs/SECURITY_AUDIT.md`); no open critical/high issues.
- [x] Dependency advisory resolved: `esbuild` 0.28.2, lockfile refreshed, `bun audit` 0 vulnerabilities, typecheck/tests/build pass.
- [ ] CSP `'unsafe-inline'` migration completed or explicitly accepted in writing (JSON-LD nonce work).
- [ ] Distributed rate limiting / WAF choice decided before open registration; Cloudflare free managed rules considered.
- [ ] Email verification, password reset and MFA decision recorded (currently absent; requires an email provider).
- [ ] Subscriber data protection confirmed in production: only consented addresses stored, unsubscribe works, admin list is `no-store`, exports/backups kept out of the repo, privacy policy names the provider once chosen.
- [ ] Secrets rotation plan recorded (`INGEST_TOKEN` every 90 days or on suspicion; `SESSION_SECRET` annually or on suspicion).
- [ ] `.env*`, `.data/`, `*.db*` confirmed untracked in the release commit (`git check-ignore`).
- [ ] Manual accessibility check: keyboard-only pass and at least one screen-reader spot check on home, article, product and newsletter form; record gaps (automated axe checks are not full WCAG compliance).
- [ ] Legal pages and contact details final; form submissions and data retention documented.

## F. Monitoring, backup and operations

- [ ] External uptime check on `/api/health` with alert to the owner email (free service or Cloudflare notification).
- [ ] Cloudflare billing notification set before enabling any paid plan or provider.
- [ ] First-week metrics captured (Workers requests/CPU, D1 rows read/written/storage, log ingestion GB) and compared with `docs/OPERATING_COSTS.md` assumptions.
- [ ] Production D1 export run and restore-drill executed against a scratch database; export stored off-account (and outside git).
- [ ] D1 Time Travel retention noted (7 days Free / 30 days Paid) and an export schedule agreed.
- [ ] Local backup schedule agreed for `.data/rottenpotato.db`; restore procedure documented.
- [ ] Research daemon decision: leave manual, or owner runs the documented Windows task registration command after reading `docs/AUTOMATION_SCHEDULING.md` (`scripts/install-task.ps1`; not registered).
- [ ] Newsletter sending stays off until provider, domain authentication (SPF/DKIM/DMARC) and a test send to the owner's own address succeed; test sends use sandbox/verified destination only.
- [ ] Incident contacts and rollback owner recorded.

## G. Post-launch (first 14 days)

- [ ] Submit sitemap to Google Search Console / Bing Webmaster Tools; confirm robots and canonical host.
- [ ] Check 404s, 500s, Certificate transparency and redirect behaviour.
- [ ] Review first organic search queries and fix any misleading titles/descriptions.
- [ ] Review `/admin/newsroom` attention queue and D1 metrics weekly; record numbers.
- [ ] Confirm no demo or test data can be reached (spot-check a demo slug returns 404, `/admin` requires login).
- [ ] Decide on publishing the release notes / CHANGELOG entry once the launch is real.

## H. Go / No-Go

The release candidate is **GO for staging rehearsal** once sections A (clean database), B (launch/legal/domain/provider decisions) and D (config placeholders replaced, secrets set) are complete.

It is **NO-GO for public launch** until every `[BLOCKED]` owner decision in section B is resolved, the production data path is verified, the production owner account exists, and staging smoke tests plus a rollback rehearsal pass. Until then, the site stays local.
