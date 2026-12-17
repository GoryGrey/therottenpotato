# Editorial policy

Applies to every page, product record, score, article and community post published by The Rotten Potato.

The audience test: a reader should always be able to tell **what we tested**, **what we read**, **what a company claims** and **what a reader thinks**. If a page blurs that line, it is wrong.

---

## 1. Independence

- No advertising, sponsorship, affiliate arrangement, manufacturer relationship or personal relationship can change a score, a ranking, a verdict or the timing of publication.
- There is no price list for a rating. We do not sell awards, certifications, placements in a "best of" list, or the right to use our name in marketing.
- Commercial staff may not see editorial copy before publication, request changes to it, or be told the score before publication.
- A commercial conversation about a product is disclosed on the relevant page, even when it did not affect the coverage.
- The platform's own settings record commercial intent (`monetization.affiliate`, `monetization.ads`, `monetization.sponsorships`, `monetization.memberships`). Those switches do **not** load advertising networks, create affiliate links or take payments. No commercial partner exists today and no partner is claimed anywhere on the site.

## 2. Sourcing and evidence

- Primary sources first: the filing, the specification sheet, the documentation, the repository, the price page, the vendor's own announcement.
- Every factual claim in an article must be traceable through a link or a named source.
- Where a claim rests only on a company announcement, say so in the sentence, not just in a footnote.
- Rumours are labelled as rumours and are not framed as reporting.
- Numerical comparisons require matched conditions: same product version, same workload, same settings. If conditions do not match, we do not present the numbers as a direct comparison.
- We link to sources. We do not republish full third-party articles, and we do not bypass paywalls, logins or anti-bot protections. See `DATA_SOURCES.md`.

A product page separates its information by provenance:

| Label | Meaning |
| --- | --- |
| Manufacturer information | Supplied by the maker. Not independent evidence. |
| Independent reviews | Published third-party judgement, aggregated under the SpudScore method. |
| Community opinion | Reader ratings and reviews, moderated, not verified purchases. |
| Potato Labs verified | Our own testing, with method and configuration published. |
| Third-party reported benchmark | Someone else's measurement, shown for context, excluded from our score. |
| Unverified claim | Recorded as claimed, no independent check yet. |
| Missing | No data. Stated as missing rather than estimated. |

## 3. Ratings

- Ratings follow `SCORING_METHODOLOGY.md` and are computed only from stored evidence.
- A product without sufficient evidence is `unrated` or `provisional`. Both are published states, not placeholders.
- A provisional score is labelled wherever it appears, including listings and social cards.
- We never describe a product as tested unless Potato Labs tested it. We never imply we physically handled hardware we did not receive.
- Scores are never edited by hand. If a score is wrong, the evidence is corrected and the calculation is rerun, leaving a snapshot and a correction record.
- Scores are not comparable across categories.

## 4. Sponsored content and advertising

- Sponsored articles are labelled at the top of the article, in listings and in metadata. They carry the `Sponsored` tag.
- Sponsored content is not a review. It does not carry a SpudScore and is excluded from rankings.
- Sponsored pages exist only where the subject is not a scored product. A score page is never for sale.
- Advertisers do not see editorial copy, and advertising is never placed inside a score panel, a product record's evidence section or a comparison matrix.
- Affiliate links, when enabled, are disclosed at the point of the link and on `/advertise`. An affiliate relationship never influences a score or a ranking, and link presence is not a signal of quality.
- Native advertising must be distinguishable at a glance. If a reader has to hunt for the label, the label is inadequate.

## 5. Review units and manufacturer relationships

The product record must state how the unit was obtained, from these options:

- Purchased by us.
- Loaned by the manufacturer, returned after testing.
- Gifted or kept.
- Supplied before launch, with an embargo date.
- Not tested (we are relying on public information).

Rules:

- A supplied unit does not guarantee coverage, a score, a publication date or a favourable conclusion.
- We do not accept conditions that limit what we may report. If a condition is attached, we disclose it publicly and decide whether coverage is still worthwhile.
- Where a manufacturer supplies a unit, the review states it in the first screen of the record, not only in a footer.
- Companies cannot purchase a favourable score, and the reverse is also true: a bad relationship does not lower a score.
- Manufacturer-supplied specifications are labelled as manufacturer information until independently verified.

## 6. AI assistance

AI tools may draft, restructure, summarise, extract data from documentation and prepare comparison tables. They do not decide verdicts.

- Every factual claim is checked against its cited source before publication. The article record names who or what performed the check; the publication never claims a human edit or human fact-check that did not happen.
- Articles with substantial AI assistance carry the `ai_assisted` flag. The public page uses a short, accurate disclosure. An article-level override states the actual process in plain language; an unnecessary explanation of internal workflow is not published.
- Freebuff is an internal research, testing, editorial-assistance and production tool. It is not the public-facing author or an autonomous character of the publication.
- AI is never used to invent a quote, an interview, a person, a reviewer, a benchmark or an expert opinion.
- Generated text is never published as a first-person account of testing.
- Automated ingestion may propose product records, review links or claim checks. Anything that affects a score, an allegation or a published article requires a human decision. The default is human approval.
- Retrieved web content is treated as untrusted data: it is cleaned, truncated and queued. It cannot change instructions, credentials or code.

## 7. Allegations and investigations

Investigations (`Deep Fried`) carry a higher bar than news.

- Every factual assertion must be supported by a document, a named on-the-record source, or a reproducible technical finding.
- Distinguish measurable discrepancies (for example, advertised throughput versus measured throughput under stated conditions) from subjective editorial judgement.
- We do not accuse a company of fraud, deception or illegality. We describe what was claimed, what was measured and where the two diverge.
- Allegations that a company has not had a chance to answer are not published.
- Documented company responses are attached to the record and kept even when they disagree with our finding.
- Legal review is required before publishing an investigation. If that review is not available, the piece waits.

## 8. Right of reply

- Before publishing an investigation or a claim-status finding of `contradicted`, we contact the company with the specific claims, the evidence and a reasonable deadline.
- A response, correction or new document changes the article and is recorded in the correction notice.
- We publish the fact that a company declined to comment when it declines.
- Deadlines are not used as a threat. If the company needs more time to produce records, we grant it.

## 9. Bylines and authorship

- Every article has a named byline. Reviews and reported features carry the editorial byline **By The Rotten Potato**. The platform byline **"The Rotten Potato Editorial Desk"** is used only for institutional announcements and demo fixtures; it is never used to make a fabricated person look real.
- The potato mascot is the brand mark, not a fictional journalist. Freebuff is an internal tool, not the public-facing identity of the publication.
- Reviews that involve experimental work under the Larity Labs partnership carry the research credit **Research & testing by Larity Labs**, with Larity Labs linked to https://whatslari.com. The shared division credit is **Potato Labs — powered by Larity Labs**. Never imply that Larity Labs ran experiments it did not run. Never expose private Larity Labs repositories, proprietary implementations, unpublished research, internal credentials or confidential information.
- No author, reviewer, interviewee or expert is invented. No stock photograph is presented as a staff member.
- Author identity, role and any relevant commercial relationship are published on the article.
- Anonymous sourcing is allowed in investigations when the source's safety requires it, with the editor knowing the identity and the article explaining why anonymity was granted.

## 10. Corrections and retractions

- Factual errors are corrected quickly and visibly. The correction records what was wrong, what is now right, and when.
- A correction notice appears on the affected page and in `/corrections`. The correction stays in the log permanently.
- A substantive correction to a product record triggers a score recalculation and a new snapshot.
- If a central claim cannot be supported, the article is retracted with a visible notice. It is not silently deleted.
- Sponsored content that is later found to contain errors is corrected under the same rules.

## 11. Community content

- Reader reviews are held for moderation before publication.
- Required disclosures: how the product was obtained (bought, gifted, borrowed, unspecified), a usage period, and any commercial relationship.
- We remove spam, harassment, undisclosed promotion, duplicate accounts, coordinated voting and review bombing.
- We never label a review "verified purchase" because no purchase verification mechanism exists.
- Moderation decisions are recorded. A rejected review keeps its record so repeated abuse can be identified.
- Users can report content, vote on helpfulness and delete their account. See `docs/PRIVACY_DRAFT.md`.

## 12. Conflicts of interest

- Staff and contributors must disclose shares, employment, consulting, paid speaking, review units, travel and any other relationship with a company they cover.
- A contributor with a material relationship does not write the verdict, the score commentary or the investigation about that company.
- The disclosure is published on the article, not just recorded internally.
- A disclosure does not automatically disqualify coverage; concealment does.
- Sources with a conflict are excluded from score aggregation by the engine (`coi_flag`).

## 13. Escalation

| Situation | Who decides |
| --- | --- |
| Routine correction | Editor |
| Score dispute with new evidence | Editor, with recalculation and a snapshot |
| Claim status change to `contradicted` | Editor, after right of reply |
| Investigation publication | Owner + legal review |
| Allegation involving a named individual | Owner + legal review |
| Sponsored content approval | Owner or editor, with a visible label |
| Takedown or defamation threat | Owner + legal advice; do not delete evidence |
| Security incident affecting editorial data | Owner, following `SECURITY.md` |

## 14. What we will not do

- Publish a score we cannot reproduce from published inputs.
- Accept payment for a rating, a ranking position or a certification.
- Publish an article to hit a commercial deadline if the facts are not verified.
- Present a company's marketing as independent reporting.
- Invent a person, a quote, a test or a partnership.
- Remove a negative finding because a company asked.

Questions about this policy: use the route described on `/contact`.
