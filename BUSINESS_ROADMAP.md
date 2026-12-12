# Business roadmap

Status: pre-launch. No revenue, no sponsor, no partner, no paid product.

Every number in this document is an **assumption** unless it is labelled as an observed fact. There are no forecasts presented as facts, and no traffic or revenue figures are claimed.

---

## 1. Position and audience

**Who it is for:** people about to spend money on technology — a GPU, a mini PC, an AI subscription, a hosted service — who suspect the reviews they are reading are shaped by access and affiliate revenue.

**What they get:** a product record with the score, the evidence behind it, the marketing claims checked against that evidence, and a clear statement when the evidence is missing.

**Positioning sentence:** the independent record of what technology actually delivers, with the evidence attached.

**Not the position:** a news aggregator, a deal site, a YouTube channel, a benchmark database with no editorial layer, or a review site that scores everything to fill a grid.

**Audience segments, in launch order**

1. Homelab and self-hosting buyers (mini PCs, SBCs, storage, Proxmox, Immich). High research intent, small budgets, vocal community.
2. AI tool buyers (coding agents, subscriptions, local models). Fast-moving, high subscription churn, weak existing comparison data.
3. Budget hardware buyers (mid-range GPUs, used market, accessories). Large audience, strong affiliate intent, fierce competition.
4. Manufacturer and agency readers (competitor intelligence, review-unit coordination). Small but willing to pay for research.

## 2. Revenue streams, ordered by independence risk

Lowest risk first. A stream moves down the list only when it threatens the no-paid-scores rule.

| # | Stream | Independence risk | Gate |
| --- | --- | --- | --- |
| 1 | Disclosed affiliate links | Low, if link presence never correlates with score | No affiliate module inside a score panel |
| 2 | Newsletter sponsorship | Low–medium, if the sponsor is named at the top | Named sponsor, editorial separation |
| 3 | Clearly labelled display advertising | Medium, if advertisers get no say in coverage | No targeted ads before a consent decision |
| 4 | Sponsored editorial, labelled | Medium–high | Never about a scored product; no score; visible label |
| 5 | Premium research reports | Low | Must be genuinely deeper than free content |
| 6 | API access to the structured database | Low | Public rate limits stay generous |
| 7 | Memberships | Low | No paywalled scores |
| 8 | Merchandise | None | Print-on-demand only |
| 9 | Licensing rating awards | **Prohibited** | Selling an award destroys the product |

Explicitly refused: paid reviews, paid rankings, "editor's choice" placement for sale, certification marks sold to vendors, and data licensing that lets a buyer hide a low score.

Monetization toggles exist in the admin settings (`monetization.affiliate`, `.ads`, `.sponsorships`, `.memberships`). They record intent only. No advertising network, affiliate network, payment processor or newsletter provider is integrated. Nothing is active.

## 3. Cost base

### At zero (current)

| Item | Cost | Confidence |
| --- | --- | --- |
| Cloudflare Workers + Sites hosting, free tier | $0 | Assumed; free-tier quotas must be re-verified against current documentation before launch |
| D1 database, free tier | $0 | Assumed; storage and read/write limits must be re-verified |
| R2 (only if media uploads begin) | $0 within free tier | Assumed |
| Domain `therottenpotato.com` | ~$10–15/year | Estimate; not purchased |
| Email (contact + newsletter) | $0–$20/month | Assumption |
| Fonts | $0 (open licence) | Verified by licence, not by contract |
| Total | **$0/month + domain** | — |

### At the first real traffic step

| Item | Monthly estimate | Assumption |
| --- | --- | --- |
| Workers paid plan | $5 | For predictable limits above free tier |
| D1 paid usage | $5–25 | Depends on read volume; caching and pagination are implemented but untested at scale |
| Email/newsletter | $0–30 | List under ~2,000 |
| Object storage/CDN overage | $0–10 | Only if media library grows |
| Research worker hardware | $0 (owner hardware) | Runs locally, no cloud GPU |
| Accounting/legal | $50–150 amortised | One-off reviews amortised monthly |
| Total | **~$60–220/month** | — |

### First-party testing

Hardware is the largest genuine cost and the one that most improves the product.

| Item | Estimate | Assumption |
| --- | --- | --- |
| Power measurement rig (meter, load, logging) | $300–700 | One-off |
| Test bench (CPU, board, RAM, PSU, case) | $900–1,500 | One-off, reused |
| Reference GPU | $400–1,600 | One-off |
| Mini PC / SBC sample budget | $100–400 per unit | Per review |
| Storage for test images and results | $100–300 | One-off |
| Annual refresh budget | $1,000–2,000 | Assumption |

The launch plan below does **not** require this spend. It requires enough evidence from permitted sources to rate products honestly, and it says so on the page when we have not tested something.

## 4. Unit economics, as assumptions

These are sanity checks, not projections.

- **Affiliate:** assume 1–4% commission on hardware and 10–30% on software subscriptions. Assume 1–3% of product-page visitors click an affiliate link and 1–5% of those convert. At 20,000 monthly product-page visits, that is roughly $50–$600/month. The range is wide because it depends on category mix.
- **Newsletter sponsorship:** assume $20–$40 CPM for a niche technical list. A 2,000-subscriber issue at a single sponsor slot is roughly $40–$80.
- **Display advertising:** assume $3–$10 RPM for a technical audience without behavioural targeting. At 50,000 page views that is $150–$500, and it is the stream most likely to degrade the reading experience.
- **Premium research:** assume $15–$40 per report or $5–$10/month membership, with 0.3–1% of monthly readers converting.

Break-even at the first-step cost base (~$100/month) needs very little revenue. Break-even including hardware testing needs either a sponsor or roughly 10× the traffic. **The plan does not depend on advertising to survive; it depends on the database being good enough that people return.**

## 5. Manufacturer programme

Order of operations:

1. Publish `/manufacturers` with review-unit rules and disclosure policy. **Done.**
2. Publish the SpudScore methodology so a manufacturer can see exactly how a score is earned. **Done.**
3. Accept review-unit requests by email once the contact address is configured. No form submissions until a mailbox exists so nothing is silently lost.
4. Track each unit in the product record: purchased, loaned, gifted, or supplied pre-launch.
5. Refuse conditions that limit what may be reported; disclose any condition that is accepted.
6. Never let a manufacturer see a score before publication. Never offer a preview as a relationship perk.

Revenue from manufacturers is limited to: nothing that touches a score. Permitted: sponsorship of the newsletter or a non-scored editorial series, and paid access to the API or research reports like any other customer.

## 6. Launch sequencing

**Stage 1 — credibility (now)**

- 43 real product records, evidence-thin and mostly unrated by design.
- Methodology, editorial policy, source registry and corrections log published.
- No articles, no reviews, no community ratings in the production seed. Anything shown otherwise is demo fixture data and must stay off production.

**Stage 2 — soft launch**

- 100 products across the priority categories.
- 25 products with enough independent evidence to be rated.
- 10 editorial pieces: 4 news, 3 comparisons derived from records, 2 Fresh Spuds, 1 investigation only if sourcing is complete.
- Newsletter capture on the homepage and article pages, with a clear privacy statement.
- Owner runs the first ingestion jobs against one permitted API source, dry, and reads the log.

**Stage 3 — audience**

- Weekly newsletter.
- Comparison pages as the shareable unit ("X vs Y") because they answer a buying question directly.
- Community reviews seeded by real readers, not fixtures, with moderation visible.
- One reproducible Potato Labs experiment published with raw data and instructions.

**Stage 4 — commercial**

- Affiliate disclosure page and affiliate links, enabled only after a score exists on the page and links sit outside the score panel.
- First newsletter sponsor, named at the top of the issue.
- Premium research report as a paid product, only when the free version is genuinely useful.

**Stage 5 — scale**

- API access with published terms.
- Manufacturer relationships that never include score influence.
- Testing programme with purchased and loaned units, disclosed per record.

## 7. Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Brand name fails legal clearance | Medium | Name, domain and tagline are configurable in `src/lib/site.ts` and settings; do not buy merchandise or signage yet |
| A manufacturer disputes a finding | High, eventually | Evidence-first records, right of reply, corrections log, legal review before investigations |
| Defamation exposure from an investigation | Medium | No accusations of fraud; measurable comparisons only; company response attached; lawyer review |
| Traffic depends on search | High | Comparison pages and product records are the durable asset; newsletter reduces single-channel dependency |
| Editorial capacity is one person | High | Automation proposes, humans approve; publish fewer, better records; never fill pages with generated filler |
| Review aggregation is legally contested | Medium | Excerpts and summaries only, no full text, link and attribute, honour removal requests |
| Community brigading | Medium | Moderation queue, rate limits, disclosure fields; no verified-purchase claims |
| Free-tier limits are lower than assumed | Medium | Verify quotas before launch; the app paginates and caches; a paid Workers plan is ~$5/month |
| Demo data reaches production | Low | `is_demo` filter on every public query, `DEMO_MODE` unset in production, seed refuses `--demo` in production; must be re-tested at deploy |

## 8. Ninety-day owner action list

Days 1–14

- Confirm or replace the brand name and commission the trademark search.
- Purchase or park the domain.
- Create the owner account (`bun run scripts/create-owner.ts`) and store the password.
- Configure `SESSION_SECRET`, `INGEST_TOKEN` and `CONTACT_EMAIL`.
- Decide the hosting plan and verify current free-tier quotas in writing.

Days 15–30

- Legal review of the privacy and terms drafts; decide jurisdiction and data-controller identity.
- Configure the contact mailbox and test every route on `/contact`.
- Enable database backups and complete one restore rehearsal.
- Run the pre-launch security checklist in `SECURITY.md`.

Days 31–60

- Grow the dataset to 100 products with verified specifications.
- Register and dry-run one permitted API source; read the ingestion log.
- Publish the first 10 editorial pieces with real bylines.
- Draft the newsletter, choose a provider, and write a plain consent statement.

Days 61–90

- Recruit the first 25 real community reviewers; moderate them properly.
- Publish one Potato Labs experiment with raw data.
- Decide the affiliate policy and enable links only if the disclosure is live.
- Agree the first sponsor rate card, or decide not to sell advertising yet.
- Review measured costs against the assumptions in section 3 and update this document.

## 9. What we will not do

- Sell a score, a ranking, a certification or a favourable review.
- Let an advertiser, sponsor or manufacturer see editorial copy or a score before publication.
- Publish a rating without evidence, or a test result we did not produce.
- Invent an author, a partnership, an award or a traffic figure.
- Paywall a score or hide a low score behind a subscription.
- Add behavioural advertising or third-party tracking before a consent decision and a privacy review.
- Deploy publicly or incur recurring costs without the owner's explicit approval.
- Present this roadmap's assumptions as guarantees.
