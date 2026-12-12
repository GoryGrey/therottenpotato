# Privacy policy — working draft

> **NOT LEGAL ADVICE. DRAFT FOR OWNER AND LEGAL REVIEW.**
> This draft describes what the code actually does today. It must be reviewed by a qualified lawyer in the operating jurisdiction before launch. Bracketed items are decisions the owner must make. Nothing here is final.

Last technical review: 12 December 2026. Version 0.1.

---

## 1. Who is responsible

The data controller is **[ENTITY NAME, registered address, company number]**, operating The Rotten Potato at `therottenpotato.com`.

Contact for privacy requests: **[PRIVACY EMAIL — configure `CONTACT_EMAIL`]**. The published contact page currently states that no public address is configured; that must be fixed before launch.

## 2. What we collect

We collect only what the features require.

| Data | When | Why | Legal basis (proposed) |
| --- | --- | --- | --- |
| Email address | Registration | Sign-in, account recovery, essential notices | Contract |
| Display name | Registration | Attribution on your reviews | Contract |
| Password hash (PBKDF2-SHA256, per-user salt) | Registration | Authentication | Contract |
| Session record: session id, user id, issue time, expiry, last seen, browser user-agent | Sign-in | Keep you signed in, detect session abuse | Legitimate interest |
| Community reviews: rating, title, body, ownership answer, usage period, optional disclosure text | You submit a review | Publish a moderated reader review | Consent by submission |
| Helpful votes | You vote | Order reviews | Legitimate interest |
| Saved products | You save a product | Your own list | Contract |
| Abuse reports | You report content | Moderation | Legitimate interest |
| Administrative audit log: actor, action, entity, time | Admin action | Accountability for editorial changes | Legitimate interest |
| Server logs at the hosting provider | Any request | Security, debugging, quota | Legitimate interest, provider-controlled |

We do **not** collect: payment details (no payments exist), postal address, phone number, government identifiers, precise location, biometric data, or special-category data.

We do **not** run third-party analytics, advertising networks, tracking pixels, session recording or cross-site profiling.

## 3. Cookies and local storage

| Name | Purpose | Type | Duration |
| --- | --- | --- | --- |
| `rp_session` | Keeps you signed in | First-party, HttpOnly, SameSite=Lax, Secure over HTTPS | Up to 30 days |
| `localStorage: rp-compare` | Comparison tray selections | First-party, browser-only | Until you clear it |

The comparison tray never leaves your device. There is no consent banner because there are no non-essential cookies; if analytics or advertising are added, this section and the consent position must be revisited.

## 4. Third-party requests

- **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`) serves the typefaces. That request discloses your IP address and browser information to Google. Self-hosting the fonts is a planned change and would remove the request.
- **Outbound links.** Product and article pages link to manufacturer and publication sites. Those sites apply their own policies; we do not control them.
- **Hosting.** The site and database are hosted by Cloudflare (or the selected provider), which processes requests on our behalf.
- No other third party receives request data from the site.

## 5. Published content and personal data

Reviews, ratings and display names are published. Treat anything you submit for publication as public:

- Your display name and review text appear on the product page and in listings.
- Your email address is never published.
- Moderation records, reports and votes are not published, though counts are shown.

Do not include personal data about other people in a review. We may remove it.

## 6. Retention

| Data | Retention |
| --- | --- |
| Account, profile, sessions | While the account exists; sessions deleted shortly after expiry |
| Published reviews | Kept after account deletion in anonymised form ("Deleted account") unless you request removal |
| Unpublished/rejected reviews | Kept for moderation history, then deleted with the account on request |
| Saved products, votes | Deleted with the account |
| Abuse reports | Kept while needed for moderation, with reporter identity removed on deletion |
| Audit log | Retained for editorial accountability; contains no IP addresses |
| Corrections | Retained permanently as a public record |
| Ingestion jobs and source metadata | Retained for audit; contains no reader personal data |

## 7. Deletion and your rights

You can delete your account from the account page. Deletion removes the profile, all sessions and authentication data, saved products and votes. Published reviews are anonymised, and you may request removal instead.

Other rights, subject to local law: access, correction, export, restriction, objection, and complaint to a supervisory authority.

Requests: see the privacy route on the contact page. We aim to respond within **[30] days**. We will state what was deleted and what had to be retained, and why.

## 8. Security

- Passwords are stored as PBKDF2-SHA256 hashes (210,000 iterations, per-user salt). Plaintext passwords are never stored.
- Session tokens are stored only as SHA-256 hashes; the cookie is HttpOnly, SameSite=Lax and Secure over HTTPS.
- Administrative actions require a role, an authenticated session, a same-origin request and a CSRF token.
- Access to production data is limited to the owner and, if appointed, editors with the necessary role.
- No system is perfectly secure. If you find a vulnerability, use the security route on the contact page.

We will notify affected users and the relevant authority of a personal-data breach where the law requires it.

## 9. Children

The platform is not directed at children. Accounts are intended for people aged **16 or over [confirm age threshold per jurisdiction]**. We do not knowingly collect data from children. If you believe a child has created an account, contact us and we will remove it.

## 10. International transfers

Hosting and email may process data outside your country. **[Confirm provider regions and the transfer mechanism, for example standard contractual clauses.]**

## 11. Changes

Material changes will be dated and recorded on the corrections page. Continued use after a change means acceptance of the updated policy.

## 12. Open questions for a lawyer

1. Which jurisdiction and legal entity is the data controller, and which supervisory authority applies?
2. Is a Data Protection Officer or EU/UK representative required at the expected scale?
3. What is the lawful basis for publishing reader reviews — consent, contract, or legitimate interest — and does that differ per jurisdiction?
4. Age threshold and verification approach for account creation.
5. Cookie consent: is the current position (only a strictly necessary cookie plus local storage) sufficient, and would newsletter or embedded media change it?
6. Retention periods for rejected reviews, moderation records and abuse reports.
7. Defamation and consumer-review liability for reader content, including notice-and-takedown posture and safe-harbour requirements.
8. Liability for aggregated third-party review metadata, excerpts and normalised scores.
9. Cross-border transfer mechanism for hosting and email providers.
10. Whether the privacy notice must be available in additional languages.
11. Breach notification obligations and timelines.
12. Whether an accessibility statement is legally required in the target markets.
