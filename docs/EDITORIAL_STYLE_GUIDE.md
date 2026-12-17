# The Rotten Potato — Editorial Style Guide

Version `1.0.0`. Applies to articles, reviews, product records, community copy
and the studio. Voice rules live in `docs/BRAND_VOICE.md`; this file is about
the craft and the constraints.

---

## 1. The article contract

Every factual article answers, in this order and without headings unless it is
long enough to need them:

1. What happened, in the first two sentences.
2. Why it matters to a person who might spend money or time on it.
3. What is technically interesting about it.
4. What is uncertain, disputed or missing.
5. What the reader should do with the information.

If a paragraph could be deleted without losing a fact, delete it. No summary at
the end that repeats the beginning.

## 2. Headlines and deks

- Headline: the news plus the angle. Under 70 characters where possible.
- A pun is allowed when the story is strange. One per page. Never on a serious
  failure, an outage, a death or a legal matter.
- The dek adds what the headline could not say. It does not restate it.
- No clickbait that the article does not pay off. No "you won't believe".

## 3. Sourcing

- Every factual claim has a link to its primary source: the vendor page, the
  filing, the repository, the paper, the mailing list, the spec sheet.
- Prefer primary over secondary. If only a secondary source exists, say so and
  name it.
- Keep the date we read the source. A link that dies is a citation that dies.
- Quotations are verbatim and attributed. Never invent, merge or tidy a quote.
- Numbers keep their unit and their context: "2.5 Tb per die", not "huge".
- "Reported by X" is not the same as "confirmed". Use the right one.

## 4. What we may claim

| Claim | Allowed when |
| --- | --- |
| "We tested…" | A Potato Labs record exists with method and verification status. |
| "Our benchmark shows…" | The benchmark row exists and says how it was verified. |
| "Reviewers found…" | At least one accepted review is linked on the product page. |
| "The company says…" | The statement is quoted and linked. |
| "This is better value" | Price and the comparison are on the page, dated. |
| "It feels cheap" | Someone here actually handled it, and the article says so. |

We do not claim to have used, bought, owned or broken hardware unless a record
says we did. Aggregated scores are described as aggregated.

## 5. Division guides

**The Daily Rot** — news, 300–700 words. What happened, what the document
actually says, what the press release left out. Skeptical, not hostile. Fast is
useful; wrong is not.

**Deep Fried** — investigation, 900–2,000 words. Evidence first, humour second.
Show the claim, then the test or the document, then the gap. Publish the
limitation.

**Fresh Spuds** — discovery, 400–900 words. Why this project is interesting, who
made it, what it needs, what it does not do yet. Enthusiasm is allowed and
should be specific.

**Potato Labs** — method, setup, numbers, variance, limits. No adjectives doing
the work of a measurement. If a result is preliminary, label it.

**The Couch Potatoes** — community copy. Ask for specifics: how long they owned
it, what broke, what they paid, what they would buy again. Reject generic star
ratings with no text.

**The Rot Index** — the score view. State the evidence count and the confidence.
Never present a provisional score as a verdict.

**What the Spud?!** — the running series for genuinely strange technology.
Reported facts in a rude voice. Satire is labelled as satire. We do not invent a
product, a statement or an event to make the joke work.

## 6. Mechanics

- British English spelling, US spelling inside product names and quotes.
- Dates: `14 Dec 2026`. Times in UTC with the zone stated.
- Prices: currency symbol, thousands separator, and the date checked.
- Units: GB vs GiB as the source used them; do not silently convert.
- Numbers up to nine in words, 10 and above in digits, except measurements.
- Serial comma, no. Oxford comma, also no, unless it prevents ambiguity.
- Em dashes: two per article, maximum. Prefer a full stop.
- Links: descriptive text, `rel="noopener noreferrer nofollow"` on external.
- Product names: as the maker writes them, including capitalisation.
- Scores: one decimal, always with the verdict label and the status.

## 7. Corrections

- A factual error gets a visible correction note with date and what changed.
- The original claim stays in the record for 30 days before it is rewritten.
- A correction that changes a score triggers a recalculation from stored
  evidence, and the change is logged.
- Serious corrections use neutral language. No jokes in a correction.

## 8. Independence and disclosure

Advertising, affiliate links, review units, travel and sponsorship are disclosed
on the page where they appear. The score engine never reads commercial data. See
`docs/BRAND_VOICE.md` §6 for the full policy.

## 9. Automation and authorship

- Automated research may propose a story and an angle. It may not publish.
- Automated drafts carry their sources and a `voice-1.0.0` review status.
- Publication requires the editorial gate (`editorial-gate-1.0.0`) and explicit owner approval. The record names the reviewer and fact-checker; never describe a human edit or human fact-check that did not happen.
- Reviews carry the byline **By The Rotten Potato**. Reviews involving experimental work under the Larity Labs partnership add **Research & testing by Larity Labs** linked to https://whatslari.com. Benchmark graphics, methodology pages and video credits use **Potato Labs — powered by Larity Labs**.
- Freebuff is an internal tool for research, testing, editorial assistance and multimedia production. It is not the public-facing identity of the publication. Remove unnecessary article-level explanations of internal workflow; keep only an accurate, understated AI-assistance disclosure where policy requires one.
- If the runtime cannot write natural prose, we do not pretend it can. The owner rewrites the draft. See `docs/EDITORIAL_AUTOMATION.md`.

## 10. Accessibility and clarity

- Link text says where it goes. "Read the methodology", not "click here".
- Images have a description of what is shown, or an empty alt when decorative.
- Colour is never the only signal for a score or a status.
- Headings run in order. Controls keep their standard names.
- Screen-reader text is neutral, even when the visible copy is expressive.

## 11. Video and multimedia standards

The permanent workflow, narration package format, brand rules, storage layout and approval gate for review videos are in `docs/EDITORIAL_AND_PRODUCTION_STANDARD.md`. A full review video ships as 1920×1080 H.264 MP4 without generated voice narration, with `narration.md`, `narration.txt`, `narration.srt` and `timeline.json` synchronized to the rendered file. Promotional versions carry their own packages. Never deploy an unreviewed video or article to public preview or production.
