# Get the Dirt. — newsletter foundation

**Name:** Get the Dirt.
**Supporting copy:** Interesting tech, questionable corporate decisions and cool shit from the depths of GitHub. Straight to your inbox.
**Status:** Subscriber list, consent record, unsubscribe path, weekly issue composer and studio preview work locally. **Delivery is blocked.** No email provider is connected, no paid service is active, and nothing can be sent.

## What exists

| Part | Where | State |
| --- | --- | --- |
| Subscriber and consent tables | `newsletter_subscribers` (created by `ensureNewsletterSchema()` in `src/lib/newsletter.ts`) | Verified in tests |
| Issue table | `newsletter_issues` (same module) | Verified in tests |
| Public signup page | `GET /newsletter` in `src/preview/ref/newsletter.ts` | Route written; needs mounting by the lead |
| Signup handler | `POST /newsletter/subscribe` | CSRF + same-origin + rate limit; explicit consent required |
| Unsubscribe | `GET/POST /newsletter/unsubscribe?token=…` | Token link, no login needed; idempotent |
| Issue archive | `GET /newsletter/issues`, `GET /newsletter/issues/:slug` | Lists only issues with status `published`. None exist, and the page says so |
| Studio list | `GET /admin/newsletter` | Real counts, consent evidence, unsubscribe/delete actions |
| Studio issues | `GET /admin/newsletter/issues`, `/issues/:id` | Compose a week, edit, preview, mark ready/draft |
| Operator CLI | `scripts/newsletter.ts` | `--status`, `--compose-week`, `--list-issues`, `--preview`, `--subscribers`, `--unsubscribe`, `--export-subscribers` |
| Tests | `src/lib/newsletter.test.ts` | See the test run in the 0.6.0 report |

Mount points for the lead (`src/preview/ref/index.ts` and `src/index.ts`):

```ts
// src/preview/ref/index.ts
import { newsletter } from './newsletter';
routes.route('/', newsletter);

// src/index.ts
import { routes as adminNewsletterRoutes } from './routes/admin-newsletter';
app.route('/', studioRoutes);        // existing
app.route('/', adminNewsletterRoutes); // before adminRoutes is fine; guards are local
```

## Consent model

- A subscription is an **explicit consent record**. The checkbox on the form must be ticked; without `consent: true` the library writes nothing.
- The stored row keeps: email (trimmed, lowercased, unique), status (`subscribed` or `unsubscribed`), the exact consent wording shown (`consent_text`), the wording version (`consent_version`, currently `newsletter-consent-1.0.0`), the time of consent (`consent_at`), the page the form was on (`source`), a random unsubscribe `token`, and created/updated times.
- `confirmed_at` exists for a future double opt-in. It is **null** today because there is no way to send a confirmation email. Before the first real send, switch to double opt-in: send a confirmation link, set `confirmed_at` when it is clicked, and only mail rows with `confirmed_at` set.
- Submitting the same address again does not create a second row. An unsubscribed address returns to `subscribed` only with a fresh explicit consent; the consent record is updated and the token rotates.
- Audit rows are written for subscribe, resubscribe, unsubscribe and issue actions. Emails are not written to the audit detail.

## Data stored

| Table | Columns |
| --- | --- |
| `newsletter_subscribers` | `id`, `email` (unique), `status`, `consent_text`, `consent_version`, `consent_at`, `source`, `token` (unique), `confirmed_at`, `unsubscribed_at`, `created_at`, `updated_at` |
| `newsletter_issues` | `id`, `title`, `slug` (unique), `status` (`draft` / `ready` / `published`), `subject`, `preheader`, `body_md`, `week_start`, `week_end`, `prepared_by`, `note`, `created_at`, `updated_at` |

No IP addresses, user agents, opens or clicks are stored for subscribers. The signup rate limiter keeps a short-lived in-memory counter only.

## Unsubscribe

- Every row has a random 48-hex-character `token`. The unsubscribe URL is `/newsletter/unsubscribe?token=<token>`.
- The public page shows the address masked (`r*****@example.com`), asks for confirmation, and then marks the row `unsubscribed` with a timestamp. It never shows the full address or the subscriber list.
- The studio subscriber table shows the unsubscribe link so support requests can be handled while delivery is blocked.
- Once delivery exists, every sent message must include the subscriber's own link. Until then, no message is sent.

## Draft generation and the weekly roundup

`composeWeeklyIssue(db, { weekStart, weekEnd })` builds a Markdown issue from **only what was actually published in the window**:

- published, non-demo articles (`articles.status = 'published'`, `is_demo = 0`), with title, link, dek, division, date and up to three source links already cited in the body;
- accepted, non-demo reviews (`reviews.status = 'accepted'`, `is_demo = 0`) with publisher, link, score if any and the product record link;
- non-demo products whose score was updated in the window, with the SpudScore and verdict label.

If nothing qualifies, the draft says "Nothing passed an editor this week" and does not pad the issue. Links are relative unless `origin` is passed (`--origin` in the CLI; the studio uses relative links and notes this on the page). Re-running the same week updates the existing draft and never overwrites an issue marked `ready`. Demo data is excluded.

The studio can edit the subject, preheader, body and internal note, preview the rendered Markdown, and move an issue between `draft` and `ready`. Nothing sets `published`: that state is reserved for a real delivery integration, and `/newsletter/issues` shows an honest empty state while no issue has that state.

## Operator commands

```bash
bun run scripts/newsletter.ts --status
bun run scripts/newsletter.ts --compose-week                 # dry run
bun run scripts/newsletter.ts --compose-week --live          # store a draft for the last complete Mon–Sun week
bun run scripts/newsletter.ts --compose-week --week-start 2026-12-07 --week-end 2026-12-13 --origin https://example.com --live
bun run scripts/newsletter.ts --list-issues
bun run scripts/newsletter.ts --preview <issue-id>
bun run scripts/newsletter.ts --subscribers --status subscribed
bun run scripts/newsletter.ts --unsubscribe reader@example.com          # dry run
bun run scripts/newsletter.ts --unsubscribe reader@example.com --live
bun run scripts/newsletter.ts --export-subscribers .data/subscribers.csv --live
```

There is no send command.

## Delivery blocker

- **No provider.** The project has no SMTP credentials, no transactional email API and no paid service activated. `NEWSLETTER.deliveryStatus` is `blocked` and the public page, studio and CLI all say so.
- **No confirmation email.** Single opt-in is recorded with an explicit consent, timestamp and wording version, but the address has not been verified. Double opt-in needs a working sender.
- **No unsubscribe link delivery.** The unsubscribe page works from the stored token, but the token reaches a subscriber only through an email or a direct reply from the operator. That is acceptable while nothing is sent; it is not acceptable once messages go out.
- **No open/click/delivery data exists.** The studio shows subscriber and issue counts only. There are no open rates, click rates or "sent" numbers because nothing has been sent.

To enable delivery later (needs owner approval and, for a paid provider, a budget decision):

1. Choose a provider and store its credentials as Worker secrets, never in the repository or `settings`.
2. Implement a `sendIssue(issue, subscribers)` adapter that only selects rows with `status = 'subscribed'` **and** `confirmed_at` set.
3. Add double opt-in: on `subscribe`, send a confirmation link containing a token; set `confirmed_at` on click; do not mail unconfirmed rows.
4. Include the personal unsubscribe link in every message and a `List-Unsubscribe` header.
5. Set `published` only after the provider accepts the send, and record the provider message ids in a new table (not yet needed).
6. Keep the draft/ready/published states and the manual review in the studio. Nothing should send from a timer without a person marking the issue ready.
