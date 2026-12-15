# Operating cost planning

**Status:** planning estimate only. Nothing is deployed, no paid service is active and no provider account exists. All provider prices were read from vendor documentation on **15 December 2026**; prices change and must be re-checked before purchase.

This document separates two things:

- **Verified provider pricing** — taken from the linked vendor pages on the date above.
- **Estimated usage assumptions** — estimates for this application, clearly not measurements. Cloudflare Workers Analytics and D1 metrics have never been observed for this app because it has never been deployed. Replace assumptions with real numbers after the first week live.

---

## 1. Verified provider pricing (15 December 2026)

### Cloudflare Workers

Source: <https://developers.cloudflare.com/workers/platform/pricing/> and <https://developers.cloudflare.com/workers/platform/limits/>.

| Item | Workers Free | Workers Paid |
| --- | --- | --- |
| Base price | $0 | **$5 USD / month minimum per account** |
| Requests | 100,000 per day (resets 00:00 UTC) | 10 million included per month, then **$0.30 per additional million** |
| CPU time | 10 ms per invocation | 30 million CPU ms included per month, then **$0.02 per additional million CPU ms**; max 5 min per invocation (default 30 s; 15 min for hourly+ cron) |
| Duration / bandwidth | No charge for duration; no charge for data transfer or egress | Same |
| Static Assets | Requests free; up to 20,000 files per version; 25 MiB per file | Requests free; up to 100,000 files per version; 25 MiB per file |
| Cron Triggers (per account) | 5 | 1,000 |
| CPU per Cron invocation | 10 ms | 30 s (intervals < 1 hour) / 15 min (intervals ≥ 1 hour) |

Cloudflare Workers Logs / Observability (effective 1 December 2026; source <https://developers.cloudflare.com/observability/pricing/>): Free includes 0.5 GB/day ingestion with 7-day retention; Paid includes 50 GB per billing cycle and 10 GB-month storage, then $0.25/GB ingested and $0.10/GB-month stored. Logs are GB-metered, not per event.

### Cloudflare D1

Source: <https://developers.cloudflare.com/d1/platform/pricing/>.

| Item | Workers Free | Workers Paid |
| --- | --- | --- |
| Rows read | 5 million per day | First 25 billion per month included, then **$0.001 per million rows** |
| Rows written | 100,000 per day | First 50 million per month included, then **$1.00 per million rows** |
| Storage | 5 GB total per account | First 5 GB included, then **$0.75 per GB-month** |
| Databases | 10 | 100,000 included, then $0.10 per database/month |
| Egress | No data transfer charges | No data transfer charges |

Exceeding a Free daily read/write limit makes queries fail until 00:00 UTC or until the account is upgraded. Indexes reduce rows read; each indexed write can count as an extra row written.

### Cloudflare R2 (optional, not used today)

Source: <https://developers.cloudflare.com/r2/pricing/>.

| Item | Free tier (Standard storage only) | Paid rate |
| --- | --- | --- |
| Storage | 10 GB-month per month | **$0.0185 / GB-month** for new/re-subscribed accounts on or after 1 Jan 2027 (accounts subscribed before 1 Jan 2027 keep $0.015 until 15 Mar 2027, then $0.0185) |
| Class A operations (writes/lists) | 1 million per month | $4.50 per million |
| Class B operations (reads) | 10 million per month | $0.36 per million |
| Egress | Free | Free |

This app serves its current 103 public files (~7.8 MiB) as static assets, so R2 is only needed if browser media uploads are enabled later. 10 GB of stored images would still cost $0 on the free tier.

### Domain names

Source: <https://pricing.registrar.cloudflare.com/> (Cloudflare Registrar sells at registry + ICANN cost with no markup; domains must use Cloudflare nameservers).

| Suffix | Register / renew / transfer (per year) |
| --- | --- |
| `.com` | **$11.17** |
| `.net` | $11.86 |
| `.org` | $8.50 first year, $11.20 renewal |
| `.dev` | $8.20 first year, $12.20 renewal |
| `.co.uk` | $5.30 |

Amortised `.com` cost: $11.17 / 12 ≈ **$0.93 per month**. Other registrars charge more on renewal (often $20+/year for `.com`), so verify before buying.

### Email and newsletter

| Provider / product | Free tier (verified) | Paid start (verified) | Source |
| --- | --- | --- | --- |
| Cloudflare Email Routing | Inbound routing/forwarding unlimited, both plans; no mailbox | — (inbound only) | <https://developers.cloudflare.com/email-service/platform/pricing> |
| Cloudflare Email Sending (beta) | Outbound only to **verified destination addresses in your own account**; not a public newsletter list | Workers Paid ($5/mo) includes 3,000 outbound emails/month, then **$0.35 per 1,000**; 50 recipients per email | same |
| Resend | 3,000 emails/month, 100/day | **Pro $20/mo** for 50,000 emails/month; overage $0.90 per 1,000 | <https://resend.com/pricing> |
| Brevo | 300 emails/day, up to 100,000 contacts; includes campaigns and transactional | Starter from **$9/mo** (from 5,000 emails/month; higher volume tiers priced on site) | <https://www.brevo.com/pricing>, <https://help.brevo.com/hc/en-us/articles/208589409> |
| MailerLite | Free changed July 2026: **250 active subscribers, 2,500 emails/month** | Comfort $10.80/mo billed yearly ($12 monthly): 500 subscribers, 5,000 emails/mo; Power $22.50/mo yearly ($25 monthly): 500 subscribers, unlimited emails | <https://www.mailerlite.com/pricing>, <https://www.mailerlite.com/help/free-plan-update-faq> |

What this means for "Get the Dirt.":

- A weekly issue to **1,000 subscribers** is ~4,300 emails/month. Resend Free (100/day, 3,000/month) cannot send a 1,000-recipient issue in one day. Brevo Free (300/day) cannot either. MailerLite Free caps subscribers at 250. The realistic first paid option is **Resend Pro $20/mo**, **Cloudflare Email Sending** (Workers Paid + $0.35/1,000 beyond 3,000 → about $5.47/mo for 4,300 sends, but Cloudflare Email Sending is a transactional sending API without newsletter list management/analytics; check its terms before using it for bulk editorial mail), or a Brevo paid tier starting at $9/mo (confirm the tier that covers 1,000 contacts / 5,000 sends when the owner signs up).
- A weekly issue to **10,000 subscribers** is ~43,300 emails/month: Resend Pro ($20/mo, 50,000 included) or Cloudflare Email Sending (~$19.11/mo: $5 Workers Paid + 40,300 × $0.35/1,000). MailerLite/Brevo prices at that subscriber count were not verified in this pass.
- Today the app sends **nothing**: no provider is connected, no sending domain is verified, `NEWSLETTER_SEND_ENABLED` stays `0`.

---

## 2. Estimated usage assumptions

These are **assumptions**, not measurements. They are chosen to be conservative for a small, read-heavy publication. Measure the real numbers with Workers Analytics, D1 metrics and `/api/health` after launch.

| Assumption | Value | Why |
| --- | --- | --- |
| Page views per visit | 2.5 | One article plus one or two index/product pages; one Worker HTML request per page view. Static assets are served without invoking the Worker and are free. |
| D1 rows read per page view | 120 | Home/catalogue queries read lists of 62 products, 41 articles and reviews; a dozen queries per page. **Unprofiled** — verify with D1 `meta.rows_read`. Sensitivity: at 300 rows/page, rows-read volumes are 2.5× higher. |
| D1 rows written per visit | 0.05 | Sessions, signups, community votes, newsletter subscriptions and occasional admin edits; public reads write nothing. |
| D1 storage per month | 10 MB (1k visits) → 500 MB (1M visits) | Current local database is ~5.0 MB with 42 tables and ~2,844 rows; growth comes from leads and editorial rows. |
| Worker CPU per request | 6 ms | Typical server-rendered Hono + a few D1 queries; **not measured** on Cloudflare. Must stay under 10 ms/request to use the Free plan. |
| Log volume | ~5 KB per request event | Cloudflare's average Workers log event is ~4.84 KB; observability allowance is measured in GB. |
| Newsletter subscribers | 1% of monthly visitors, weekly issue (4.33 sends/subscriber/month) | Illustrative only. Sends/month = subscribers × 4.33. Real subscriber counts are zero today. |

---

## 3. Monthly cost table

All amounts in USD per month unless stated. "Workers plan" is the platform plan (which also carries D1); domain is the amortised `.com` rate ($0.93/mo, paid $11.17/year); newsletter is the option for the estimated subscriber count. Values in brackets are the range when Free-plan CPU headroom fails and Paid is needed.

| | ~1,000 visitors/mo | ~10,000 visitors/mo | ~100,000 visitors/mo | ~1,000,000 visitors/mo |
| --- | --- | --- | --- | --- |
| Worker requests / month (est.) | 2,500 | 25,000 | 250,000 | 2,500,000 |
| Requests / day (est.) | ~83 | ~833 | ~8,300 | ~83,000 |
| Worker CPU ms / month (est., 6 ms/req) | 15,000 | 150,000 | 1,500,000 | 15,000,000 |
| D1 rows read / month (est.) | 300,000 | 3,000,000 | 30,000,000 | 300,000,000 |
| D1 rows read / day (est.) | 10,000 | 100,000 | 1,000,000 | **10,000,000** |
| D1 rows written / month (est.) | 50 | 500 | 5,000 | 50,000 |
| D1 storage (est.) | ~10 MB | ~25 MB | ~100 MB | ~500 MB |
| Fits Workers Free? | **Yes** | **Yes** | **Yes, with little CPU headroom** (8.3k/100k daily requests; 1M/5M daily rows read; needs CPU <10 ms/request). At 300 rows/page reads are 2.5M/day (50% of cap). | **No** — daily D1 rows read exceed 5M/day, and daily requests approach the 100k/day cap. |
| Workers plan required | Free | Free | Free or Paid (recommended Paid from here for CPU headroom) | **Paid** |
| Cloudflare platform cost | **$0** | **$0** | **$0 – $5.00** | **$5.00** (covers 10M requests, 30M CPU ms, 25B D1 rows read, 50M rows written, 5 GB storage, 50 GB logs) |
| D1 overage | $0 | $0 | $0 | $0 (usage far inside Paid allowances) |
| Domain (`.com`, amortised) | $0.93 | $0.93 | $0.93 | $0.93 |
| Est. newsletter subscribers (1% of visitors) | 10 | 100 | 1,000 | 10,000 |
| Est. newsletter sends / month (weekly) | ~43 | ~433 | ~4,333 | ~43,300 |
| Newsletter option & cost | Free tier of any provider: **$0** | Free tier: **$0** (Resend Free 3,000/mo & <100 sends/day; Brevo Free 300/day; MailerLite Free ≤250 subs) | Resend Pro **$20.00**; or Cloudflare Email Sending on Workers Paid **~$0.47** extra (3,000 included + 1,333 × $0.35/1k; transactional terms apply); Brevo paid from **$9** (tier to confirm) | Resend Pro **$20.00** (50k included); or Cloudflare Email Sending **~$14.11** extra on Workers Paid (≈$19.11 including the plan) |
| **Estimated total per month** | **≈ $0.93** | **≈ $0.93** | **≈ $0.93 – $25.93** | **≈ $25.93** (Resend) or **≈ $25.04** (Cloudflare Email Sending) |
| **Estimated total per year** | ≈ $11.17 | ≈ $11.17 | ≈ $11.17 – $311.16 | ≈ $300 – $311 |

Notes on the table:

- At 100k visitors, the **Free plan works on paper** if average Worker CPU stays under 10 ms per invocation and D1 row reads stay ≤120 per page view. Those are unmeasured assumptions; a single slow page can cross the CPU limit. Budgeting **$5/month** from 100k visitors removes that risk and is the recommended trigger point for Workers Paid.
- The million-visitor case needs Workers Paid mainly because of D1's Free **5 million rows read/day** cap (the estimate is 10M/day), not because of request volume (83k/day vs 100k/day Free cap — too close for safety). On Paid, 10M requests and 30M CPU ms included leave headroom (2.5M requests and 15M CPU ms estimated).
- Sensitivities: if pages read 300 rows instead of 120, the Free D1 ceiling arrives around **200,000 visitors/month** instead of 500,000; if CPU averages 12 ms instead of 6 ms, Free is not viable at any meaningful traffic and Paid ($5) is required at all levels. If pages per visit is 4 instead of 2.5, request and read figures rise by 60%.
- Not included: legal review, trademark search, accounting, design/artwork, paid research tools, or any paid API (the pipeline has no LLM calls). Cloudflare Registrar `.com` is $11.17/year; premium domains and `.io`/`.ai` names cost more.
- R2, if enabled later: current images (≤ 8 MiB) and even 10 GB of product photos stay in the free tier (10 GB-month, 1M Class A, 10M Class B); 20 GB would cost ≈ $0.19/month (10 GB billable × $0.0185) ignoring operations.

---

## 4. Cost controls

1. **Start on the Free plan** for staging and production. Upgrade to Workers Paid ($5/month) when (a) average Worker CPU approaches 10 ms, or (b) daily D1 row reads pass ~50% of 5M, or (c) the first paid newsletter provider is needed. Record the trigger in the launch log.
2. **Set billing notifications** in the Cloudflare dashboard (budget alert threshold e.g. $5–$10) before purchasing anything. Never enable paid R2/Workers features without the owner.
3. **Watch the four meters** weekly for the first month: Worker requests/day, CPU time (p50/p95), D1 rows read/day, D1 rows written/day (Cloudflare dashboard → Workers & Pages → Analytics; D1 → Metrics). Log them in `.data/logs/` or a plain operating note.
4. **Keep writes rare and bounded.** Draft generation and research ingestion must stay human-gated and rate-limited (daemon budget, `maxSources`, no automatic publishing). D1 Free caps rows written at 100,000/day shared by the whole database.
5. **Cache public responses.** Static assets are free; public API responses already send `Cache-Control: public, max-age=300, s-maxage=300`. Avoid personalized or cookie-varying HTML on public pages so edge caching can be added if traffic grows.
6. **Do not enable scheduled cloud jobs on the Free plan without measuring** the 10 ms CPU limit; each cron invocation counts as a request and extra subrequests may exceed 50. Prefer the local daemon until proven.
7. **Logs:** Observability is GB-metered since 1 Dec 2026. Watch Billable Usage; on Free, logging stops for the day at 0.5 GB ingestion (7-day retention). Avoid logging request bodies, emails or secrets.
8. **Newsletter:** keep double opt-in/consent records, send only on a weekly schedule, remove bounced/unsubscribed addresses, and stay under the chosen provider's daily cap. Do not upgrade to a paid provider before the list is real and the owner approves.
9. **Backups:** logical `wrangler d1 export` is free; keep at most a rolling set of exports locally (they are in gitignored `.data/backups/`). D1 Time Travel (7 days Free / 30 days Paid) costs nothing extra.
10. **Re-verify prices** at launch and after any provider announcement; this document is dated and pricing changes (R2 changes on 1 Jan 2027; Cloudflare Observability changed on 1 Dec 2026).
