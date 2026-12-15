# Get the Dirt. — newsletter readiness

**Name:** Get the Dirt.
**Supporting copy:** Interesting tech, questionable corporate decisions and cool shit from the depths of GitHub. Straight to your inbox.
**Status (15 December 2026, v0.8.0):** subscriber list, consent record, unsubscribe path, weekly issue composer, studio preview, branded email template and a guarded provider boundary work locally. **Delivery is still blocked.** No provider account exists, no credentials are set, no send flag is on, and no route or command in the site calls the send function. Nothing can be sent.

**Public collection is gated.** When `NEWSLETTER_PROVIDER` is not `sandbox` or `resend`, the public `/newsletter` page says signup is paused and `POST /newsletter/subscribe` returns **503** without storing an address. The hosted preview has no provider configured, so it collects nothing. This is deliberate: no unnecessary personal data is collected before delivery exists.

## What exists

| Part | Where | State |
| --- | --- | --- |
| Subscriber and consent tables | `newsletter_subscribers` (via `ensureNewsletterSchema()` in `src/lib/newsletter.ts`) | Verified in tests and over HTTP |
| Issue table | `newsletter_issues` (same module) | Verified in tests and over HTTP |
| Public signup page | `GET /newsletter` in `src/preview/ref/newsletter.ts` | 200; when no provider is configured it states signup is paused and shows no form |
| Signup handler | `POST /newsletter/subscribe` | CSRF + same-origin + rate limit + honeypot; explicit consent required; **503 and no write when collection is disabled** |
| Unsubscribe | `GET/POST /newsletter/unsubscribe?token=…` | Token link, no login needed; masked address; idempotent |
| Issue archive | `GET /newsletter/issues`, `GET /newsletter/issues/:slug` | Lists only `published` issues; none exist and the page says so |
| Studio list and issues | `/admin/newsletter`, `/admin/newsletter/issues`, `/issues/:id` | Real counts, consent evidence, compose/edit/preview, ready/draft toggle |
| Email preview in the studio | `issuePage()` in `src/views/admin-newsletter.ts` | Sandboxed `<iframe sandbox="">` HTML preview, plain-text version, subject, preview notice |
| Provider boundary | `src/lib/newsletter-provider.ts` (`newsletter-provider-1.0.0`) | Config gate, sandbox adapter, Resend adapter, delivery planner; no route calls it |
| Branded email template | `renderNewsletterEmail()` / `renderNewsletterEmailPreview()` | HTML + plain text, inline styles, mobile width, unsubscribe link, no tracking pixels |
| Operator CLI | `scripts/newsletter.ts` | `--status`, `--compose-week`, `--list-issues`, `--preview`, `--subscribers`, `--unsubscribe`, `--export-subscribers`; there is no send command |
| Tests | `src/lib/newsletter.test.ts` (18) and `src/lib/newsletter-provider.test.ts` (20) | **38 pass, 0 fail**; `bun run typecheck` exit 0 |

## Consent, duplicate and unsubscribe model

- A subscription is an **explicit consent record**. The checkbox must be ticked; without `consent: true` the library writes nothing and the HTTP handler returns 400.
- Stored per row: email (trimmed, lowercased, unique), status (`subscribed` / `unsubscribed`), exact consent wording (`consent_text`), wording version (`newsletter-consent-1.0.0`), consent time, source page, a random 48-hex-character unsubscribe token, and created/updated times. `confirmed_at` exists for double opt-in and is **null today**.
- Submitting the same address again (in any letter case) does not create a second row. An unsubscribed address returns to `subscribed` only with fresh explicit consent; the token rotates.
- Invalid addresses are rejected with no write.
- The public unsubscribe page masks the address (`q******@example.invalid`), never prints the full address, asks for confirmation, then sets `unsubscribed` with a timestamp. Malformed tokens are rejected and their text is not reflected in the page.
- No IP addresses, user agents, opens or clicks are stored for subscribers. Audit rows never include the email address. The signup rate limiter is an in-memory counter only.
- The studio subscriber table shows the unsubscribe link for support requests while delivery is blocked; it is behind the editor role and is not public.

## Email template

`renderNewsletterEmail(issue, options)` renders two versions from the Markdown issue:

- **HTML**: a table-based, inline-styled email with the black header, baby-blue accent and off-white body. Maximum width 640 px, mobile viewport meta, hidden preheader, system font stack for display and body text (the site's self-hosted web fonts are not used in email), styled headings/paragraphs/lists/links, and a footer that states why the recipient is receiving the message.
- **Plain text**: the same content with Markdown links converted to `label (URL)`, headings underlined with dashes, and the same footer.
- **Unsubscribe link**: `options.unsubscribeUrl` for a real per-subscriber message; in a studio preview it is the literal placeholder `{{unsubscribe_url}}` and the page says it is replaced per subscriber. Footer site links use `options.origin` or `{{origin}}` in preview.
- **Privacy**: no tracking pixels, no open tracking, no click tracking, no images at all in the template.
- **Escaping**: every dynamic field is escaped. Markdown goes through the conservative renderer in `src/lib/html.ts`; subject, preheader, unsubscribe URL and postal address pass through `esc()`. Hostile `<script>`, `<img onerror>` and `javascript:` links are rendered as text, never as markup.
- **Preview honesty**: `preview: true` adds a visible "Preview only — not sent. Delivery is blocked" note. Real messages do not carry that note.
- **Postal address**: when `postalAddress` is set it is printed in the footer. A real provider configuration requires it (see below).

Studio issue pages show this HTML preview inside a sandboxed iframe (no scripts, no forms, no same-origin) and the plain-text version in a collapsible block. The existing "Site preview (Markdown)" panel remains for the public-page rendering.

## Provider boundary (`newsletter-provider-1.0.0`)

Delivery can only happen through `sendNewsletterMessage(env, message)`. It is the single function that can contact a provider, and it is not called by any route, CLI command, test or cron. Every guard fails closed:

| Env variable | Requirement |
| --- | --- |
| `NEWSLETTER_SEND_ENABLED` | Must be exactly `1`. Anything else (including unset) refuses every send. |
| `NEWSLETTER_PROVIDER` | `sandbox` or `resend`. Unknown or missing values refuse. |
| `NEWSLETTER_APPROVED_BY` | Non-empty name/note of the owner approval (at least 2 characters). |
| `NEWSLETTER_FROM_EMAIL` | A valid address on the real sending domain; `.example`, `.test`, `.invalid` addresses are rejected. |
| `NEWSLETTER_FROM_NAME` | Optional; defaults to The Rotten Potato. |
| `NEWSLETTER_REPLY_TO` | Optional; must be a valid email if set. |
| `NEWSLETTER_POSTAL_ADDRESS` | Required for `resend` (bulk email footer / CAN-SPAM). |
| `RESEND_API_KEY` | Required for `resend` (at least 12 characters). Never logged, never returned by the status helper. |

Adapters:

- **sandbox**: records the would-be message in an in-memory outbox (max 50 entries) and returns `{ ok: true, sent: false, simulated: true }`. It never calls `fetch`. `getSandboxOutbox()` / `clearSandboxOutbox()` exist for tests.
- **resend**: runs only when all guards pass. Posts to `https://api.resend.com/emails` with `Authorization: Bearer <key>`, `from`, `to`, `subject`, `html`, `text`, optional `reply_to`, and the headers `List-Unsubscribe: <personal URL>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`. Accepts an injected `fetch` in `deps` so the request shape is tested without touching the network. Non-2xx responses and exceptions are returned as errors.

**Recipient gate (double opt-in):** `isDeliverableSubscriber()` requires `status = 'subscribed'` **and** a non-null `confirmed_at` **and** a well-formed token. `planIssueSend(env, issue, subscribers, { origin })` refuses a draft issue, a disabled/partial provider configuration, a missing https origin, an empty subject/body, or a list with no confirmed recipients. Because there is no confirmation email yet, `confirmed_at` is null for every row: the plan selects zero recipients and says so.

`newsletterProviderStatus(env)` powers the studio panel. With the shipped environment it reports provider `none`, flag off, configuration incomplete, and lists the missing settings. It never includes a secret.

**Still not built (deliberately, needs owner approval):** a route or CLI command that actually sends; a confirmation-email flow that sets `confirmed_at`; bounce/complaint/suppression handling; storing provider message ids; setting an issue to `published` after a real send.

## Delivery provider research (checked 15 December 2026)

Prices below were read from the providers' own pages on 15 December 2026. Secondary sources are marked. Plans change; re-check before buying.

| Provider | Free tier | First paid step | Notes |
| --- | --- | --- | --- |
| **Resend** ([pricing](https://resend.com/pricing)) | $0: **3,000 emails/month, max 100/day**, 3 domains, 3 inboxes, 30-day logs; marketing plan free up to 1,000 contacts | Pro **$20/mo** for 50,000 emails/mo; marketing Pro $40/mo for 5,000 contacts | REST API, SPF/DKIM/DMARC, batch API. Free plan without a verified domain sends only to your own address (secondary source). |
| **Brevo** ([pricing](https://www.brevo.com/pricing/)) | Free after account approval: **300 emails/day** | Starter **$9/mo** for 5,000 emails/mo; Standard $18/mo | Free plan sends up to 300/day (FAQ on the pricing page). Secondary sources say free emails carry Brevo branding. |
| **MailerLite** ([pricing](https://www.mailerlite.com/pricing)) | Free: **250 subscribers, 2,500 emails/month** | Comfort from **$12/mo**, Power from **$25/mo** | All-in-one newsletter platform (forms, editor, campaigns), not just a sending API; paid price scales with subscriber tier and the page renders it dynamically. |
| **Buttondown** ([pricing](https://buttondown.com/pricing)) | **Free for the first 100 subscribers** | Paid tiers scale with active subscribers; exact prices are rendered dynamically and were not verified | Newsletter-first tool with hosted archives. Assumes at most one email per day. |
| **Amazon SES** ([pricing](https://aws.amazon.com/ses/pricing/)) | No monthly allowance; up to $200 AWS credits for new accounts (secondary) | Essentials **$0.16 per 1,000 emails** for the first 10M/month; Pro adds a $105/mo account fee | New accounts start in the sandbox (verified recipients only; 200/day, secondary source) until production access is granted. Cheapest at high volume. |
| **Cloudflare Email Service** ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)) | Workers Free: outbound **only to verified destination addresses** | Workers Paid: **3,000 emails/month included, then $0.35 per 1,000** | Email Routing is inbound only and free. Workers Free is not a bulk list sender. |
| **MailChannels** ([EOL notice](https://support.mailchannels.com/hc/en-us/articles/26814255454093-End-of-Life-Notice-Cloudflare-Workers)) | Free Workers relay **terminated 30 June 2024**; separate Email API free plan is 100/day and restricted to verified users until a payment method is added | — | Do not build on old `api.mailchannels.net` Workers tutorials. |

### Recommendation for a small independent publication

1. **Primary pick: Resend** — free at $0 up to 3,000 emails/month (100/day), which covers 100 subscribers and a weekly issue comfortably, and Pro at $20/month covers 50,000 emails (about 10,000 subscribers at 4–5 sends a month). It is an HTTP API that matches the existing adapter boundary, includes SPF/DKIM/DMARC, and does not require replacing the site's own signup and studio. Brevo Free (300/day) is the alternative at 100 subscribers if Resend's daily cap is uncomfortable; Brevo Starter at $9/month is the cheapest verified paid step at 1,000 subscribers.
2. **Second pick (small list): Buttondown** if the owner prefers a hosted newsletter product and the list stays under 100 subscribers (free). It would duplicate parts of the site's own list and studio, so it is not the default.
3. **Do not use** Cloudflare Email Service free tier for subscribers (verified destination addresses only), MailChannels' discontinued Workers relay, or MailerLite's free tier as a pure API (it is a full platform capped at 250 subscribers).

### Projected cost at 100 / 1,000 / 10,000 subscribers

**Usage assumption (not provider data):** one weekly issue = 4 sends per subscriber per month, plus 5% for confirmations. So 100 subscribers ≈ 420 emails/month; 1,000 ≈ 4,200; 10,000 ≈ 42,000. Real volume depends on how many issues actually go out; the composer only writes an issue when there is published work.

| Subscribers (≈ emails/month) | Resend | Brevo | Amazon SES (Essentials rate, no monthly fee) | Cloudflare Workers Paid (3,000 included, $0.35/1,000 after) |
| --- | --- | --- | --- | --- |
| 100 (≈ 420) | **$0** (Free: 3,000/mo, 100/day) | **$0** (Free: 300/day after approval) | ~**$0.07** | included allowance, plan fee separate |
| 1,000 (≈ 4,200) | **$20/mo Pro** (Free 3,000/mo and 100/day are not enough) | **$9/mo Starter** (5,000 emails) | ~**$0.67** | 3,000 included + ≈ 1,200 × $0.35/1,000 ≈ **$0.42** + plan fee |
| 10,000 (≈ 42,000) | **$20/mo Pro** (50,000 included) | Higher tier needed; page shows Standard $18/mo but its email allowance is not stated on the retrieved page | ~**$6.72** | 3,000 included + ≈ 39,000 × $0.35/1,000 ≈ **$13.65** + plan fee |

Verified pricing is the plan prices and included volumes from the provider pages above. The costs in the SES and Cloudflare columns for 1,000 and 10,000 subscribers are arithmetic over those verified unit rates using the stated usage assumption; they exclude taxes and any attachments. MailerLite's paid price for the 1,000- and 10,000-subscriber tiers was not readable from its dynamic pricing page; the page says Comfort starts at $12/month and Power from $25/month.

## Setup steps before delivery can be enabled (owner action required)

Nothing below has been done and none of it may be done without the owner's explicit approval.

1. **Owner chooses a provider and opens the account.** Do not register a paid service automatically. For Resend: create the account, then verify the sending domain (SPF, DKIM and a DMARC record; DNS changes belong to the owner).
2. **Add server secrets, never in the repository or the `settings` table:**
   `RESEND_API_KEY`, `NEWSLETTER_FROM_EMAIL` (on the verified domain), `NEWSLETTER_FROM_NAME`, `NEWSLETTER_REPLY_TO`, `NEWSLETTER_POSTAL_ADDRESS`, `NEWSLETTER_APPROVED_BY`.
3. **Implement double opt-in first.** On `subscribe`, send a confirmation message using this template with a signed token; add `/newsletter/confirm?token=…` which sets `confirmed_at` and rotates the unsubscribe token; never mail rows with `confirmed_at IS NULL`. This needs a new route and a confirmation template and does not exist yet.
4. **Add the send path as a separate approved change.** A studio action or operator CLI that requires an issue in `ready`, an owner confirmation, an https `SITE_ORIGIN`, and calls `planIssueSend()` then `buildMessageForSubscriber()` then `sendNewsletterMessage()` per recipient. No such route exists today; `POST /admin/newsletter/issues/:id/send` returns 404.
5. **Set `NEWSLETTER_PROVIDER=resend` and `NEWSLETTER_SEND_ENABLED=1` only after steps 1–4 are verified**, ideally starting with a single test address owned by the owner.
6. **Record what was sent and handle failures.** Persist provider message ids per recipient, honour bounces/complaints (suppress those addresses), keep `List-Unsubscribe` headers (already included), and only set an issue to `published` after the provider accepts the send. Update `/newsletter/issues` only then.
7. **Legal review.** Confirm privacy notice wording, lawful basis, data retention for subscriber rows, and the postal address required for bulk email. Legal drafts remain drafts.

## Verification evidence

**Unit and integration tests** (`bun run typecheck` exit 0; `bun test src/lib/newsletter-provider.test.ts src/lib/newsletter.test.ts`: **38 pass, 0 fail, 226 expect() calls**):

- config gate: empty env fails closed; send flag off fails even with complete config; sandbox passes with explicit flags; Resend requires key + postal address + real sender + valid reply-to; unknown provider rejected; status hides secrets.
- send boundary: default env refuses with zero fetch calls; sandbox records to memory with zero fetch calls; Resend payload, `List-Unsubscribe` / `List-Unsubscribe-Post` headers and injected-fetch response are asserted; HTTP 401 and incomplete messages return errors; no send when unsubscribe URL is missing.
- template: branded HTML, slogan, 640 px max width, preview notice, personal unsubscribe URL, postal address, escaped hostile inputs, plain-text links, no `<script>`/`<img>`.
- eligibility/plan: only subscribed + confirmed + valid-token rows are deliverable; drafts, disabled provider, missing origin and all-unconfirmed lists are refused; a valid plan returns one recipient and a count summary.

**HTTP verification** against the real dev server on port 8796 using a **copy** of the database (`.data/newsletter-v070/qa.db`, created with `VACUUM INTO`, deleted afterwards; the main `.data/rottenpotato.db` was not modified). Evidence: `.data/newsletter-v070/http-evidence.json`, `.data/newsletter-v070/http-test.ts`, `.data/newsletter-v070/http-run.log`. All checks passed:

| Check | Result |
| --- | --- |
| `GET /newsletter` | 200, consent wording shown |
| Subscribe without consent | 400, zero rows written |
| Subscribe with invalid address | 400, zero rows written |
| Subscribe with consent | 303 → `/newsletter?subscribed=1`; row `subscribed`, `consent_version newsletter-consent-1.0.0`, `consent_at` set, `source /newsletter`, `confirmed_at` null, token 48 chars |
| Duplicate subscribe (uppercase address) | 303; still one row |
| `GET /newsletter/unsubscribe?token=…` | 200; address masked as `q******@example.invalid`, full address absent |
| Unsubscribe POST | 303 → `/newsletter?unsubscribed=1`; row `unsubscribed` with timestamp |
| Re-subscribe | 303; row `subscribed`, token rotated, still one row |
| `/admin/newsletter` signed out | 303 → `/login?next=%2Fadmin%2Fnewsletter` |
| Owner login → `/admin/newsletter` | 303 then 200; "Delivery is blocked", provider boundary shows incomplete config, eligibility shows 0 confirmed / 1 unconfirmed, list has the subscriber |
| Compose week 8–15 Dec 2026 | 303; existing draft updated from 40 articles, 0 reviews, 15 score updates |
| Issue preview page | 200; "Email preview", sandboxed iframe (`sandbox=""`), preview notice, plain-text version with `{{unsubscribe_url}}`, site preview, delivery blocked notice |
| Public `/newsletter/issues` | 200; "Nothing has gone out yet."; draft not listed |
| `POST /admin/newsletter/issues/:id/send` | 404: no send route exists |
| Malformed token `GET /newsletter/unsubscribe` | 200 rejection page; script payload not reflected |
| Cleanup | Test subscriber and temporary owner deleted from copy DB; copy DB removed; server stopped; port 8796 free |

## Remaining blockers

1. **No email provider connected** — no account, no API key, no verified sending domain.
2. **No double opt-in** — `confirmed_at` is null for every subscriber; the plan selects zero recipients by design.
3. **No send route/CLI** — intentionally absent; the provider boundary exists but nothing calls it.
4. **No bounce/complaint handling or message-id storage.**
5. **Legal review** of consent wording, privacy notice and postal address requirement is outstanding.
6. `scripts/newsletter.ts --preview` still prints the Markdown issue and the site HTML, not the new email template; the studio shows the email preview. The CLI file was outside this workstream's file ownership and was not changed.
