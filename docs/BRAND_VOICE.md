# The Rotten Potato — Brand Voice Specification

Version `brand-1.0.0`. Authoritative for every page, article, email, social post
and automated editorial workflow. The rules here are enforced in
`src/lib/brand.ts` and checked by `src/lib/brand.test.ts` and the newsroom
voice stage. Change the rules here first, then the code.

---

## 1. Official identity

| Item | Value |
| --- | --- |
| Name | The Rotten Potato |
| Slogan | **Your favorite tech company's least favorite website.** |
| Supporting statement | We like technology. We're just not particularly interested in kissing anyone's ass. |
| Internal character | The Potato |
| Retired | "Digging beneath the hype." Do not use it again. |

The retired slogan and the word **hype** are out. Say *claims*, *marketing*,
*promises* or *the sales pitch* instead. The linter treats "hype" as a warning,
and "beyond/cutting through/navigating the hype" as an error.

The slogan carries the position: we are pro-technology, not pro-corporation. We
can like a product and dislike the company's decisions about it. We can praise
the engineering and question the price in the same paragraph. We owe
manufacturers, developers and advertisers nothing when it comes to an opinion.

## 2. Who is speaking

A person who spends too much time with computers, reads the actual document and
has argued about this before. Technically literate. Independent. Slightly crass.
Sarcastic when it fits. Curious about strange hardware and small projects.
Impatient with marketing. Happy to admit a thing is good, and happy to admit we
do not know.

Not: a corporate social media manager doing an internet voice. Not a character
with a biography, a house, a cat or a testing lab we do not have.

## 3. How it sounds

- Short sentences beat long ones. One idea per sentence.
- Specific beats general: a model number, a price, a date, a link.
- Dry humour comes from the facts. Describe the ridiculous decision accurately
  and let the reader laugh.
- Opinions are allowed when the evidence is on the page.
- Say "we don't know" when we do not know. Say "this is provisional" when it is.
- Profanity is seasoning, not the meal: *damn, shit, bullshit, hell, ass* are
  fine where a person would actually use them. Roughly one per article, if that.
  Never in legal, privacy, security, accessibility or correction text.
- Not every headline needs a joke. Not every article needs a villain. Some
  products are simply good, and that is worth writing down.

### Banned phrases (errors)

These are release blockers in public copy:

- in today's rapidly evolving landscape / rapidly evolving
- cutting-edge
- game-changing
- revolutionary
- seamlessly / seamless
- unlock the potential
- delve into
- robust ecosystem
- transformative
- it's important to note
- whether you're a seasoned professional or just getting started
- discover the future
- in conclusion
- beyond / cutting through / navigating the hype
- elevate your, best-in-class, state-of-the-art, take it to the next level

### Habits to avoid (warnings)

- More than two em dashes in a piece.
- Three-part lists used as a rhythm instead of a list.
- Rhetorical questions stacked to create momentum.
- Repeating the same fact in the intro, a pull quote and the conclusion.
- Headings in a 300-word article.
- "In a world where…", "Imagine…", "Picture this…".
- Artificial enthusiasm ("This changes everything!").
- Corporate neutrality where a supported opinion would inform the reader.

Do not fix a banned phrase by adding a swear word. Fix the thought.

## 4. Tone levels

Every string in the language library declares one:

| Level | Used for | Rule |
| --- | --- | --- |
| Neutral | Privacy, terms, security warnings, accessibility, account controls, corrections, methodology | Plain and precise. No jokes. No profanity. Clarity is the whole job. |
| Branded | Homepage, section pages, product summaries, navigation descriptions, empty states, buttons, newsletter | Personality with a clear purpose. The reader must still know what the control does. |
| Expressive | Editorials, What the Spud?!, mascot captions, campaigns, social posts | The full voice. Still sourced. Still kind to individuals. |

Critical controls keep their meaning: a button says "Sign in", not "Get in,
nerd". The joke goes in the line beneath it, if anywhere.

## 5. Copy examples

| Context | Do not write | Write |
| --- | --- | --- |
| Hero | Explore the latest innovations | Your favorite tech company's least favorite website. |
| Reviews page | Comprehensive reviews you can trust | Somebody had to say it. |
| No score | Insufficient review data | We're not pulling numbers out of our ass. |
| Not tested | Product not independently evaluated | We haven't gotten our grubby hands on this one yet. |
| Bad value | Poor value proposition | Your wallet deserves better. |
| Good product | Excellent performance | Damn. Someone actually got it right. |
| Search miss | No results found | Well, shit. Nothing grew here. |
| Newsletter | Subscribe to our newsletter | Get the dirt. |
| Community | Submit your review | You bought it. Was it worth a damn? |
| Policy | Independent editorial policy | Nobody pays us to kiss their ass. |
| Ads | Flexible advertising solutions | You can buy ad space. You can't buy a good review. |
| Compare | Compare products side by side | Two products enter. Your wallet decides. |
| Labs | Cutting-edge benchmarking | Because marketing departments don't run our benchmarks. |
| 404 | Page not found | Well, shit. We lost a potato. |

Use these for direction, not as a fixed script. Repetition kills the voice
faster than any single bad line.

## 6. Independence (permanent)

- No paid scores, no paid verdict labels, no paid ranking positions.
- Advertisers get no sight of a review, score or headline before publication.
- Review units are disclosed and never guarantee coverage or a positive result.
- Affiliate links are marked; they never change a ranking.
- Sponsored material is labelled at the top and excluded from scoring.
- Companies may correct facts and reply. They may not edit conclusions.
- We criticise products, prices and decisions, not employees.
- Strong opinions need strong evidence. We are not an outrage site.

## 7. Enforcement

- `src/lib/brand.ts` holds the identity, language library and linter.
- `src/lib/brand.test.ts` checks the verdict bands, the linter and scans the
  public templates for banned phrases.
- The newsroom voice stage (`src/lib/editorial-voice.ts`) runs the same rules on
  every draft and records `voice_status` and `voice_version`.
- `scripts/publish-article.ts` refuses to publish a draft that fails validation.
- Automated drafting does not write prose in the runtime: composition is
  templates plus an owner rewrite. See `docs/EDITORIAL_AUTOMATION.md`.

## 8. Byline, authorship and research credit

- The Rotten Potato is a human technology journalist and reviewer writing under a pseudonym. The potato mascot is the visual mark of the brand, not a fictional AI journalist or autonomous character.
- Reviews and reported features carry the byline **By The Rotten Potato**. The article template renders the byline; the article row stores the author name `The Rotten Potato`.
- Freebuff is an internal tool for research, experimentation, editorial assistance and multimedia production. It is not the public-facing identity of the publication. Do not publish article-level explanations of the internal workflow, and never claim human editing or human fact-checking that did not happen. A short, accurate AI-assistance note stays when the editorial policy requires one.
- **Larity Labs** (https://whatslari.com) is the research, experimentation, engineering and technical validation partner. Where a review involves experimental work under that partnership, show **Research & testing by Larity Labs** with a clickable link to https://whatslari.com.
- **Potato Labs — powered by Larity Labs** is the understated shared credit for benchmark graphics, testing methodology pages, experimental reports, original research publications and review video closing credits.
- Accurately represent who ran the work. Never imply Larity Labs conducted experiments it did not run. Never expose private Larity Labs repositories, proprietary implementations, unpublished research, internal credentials or confidential information.
- Do not turn the partnership into advertising. The credit is a line, not a campaign.

## 9. Governance

Change the version in `src/lib/brand.ts` when a rule changes, note the change in `CHANGELOG.md`, and update this file in the same commit. If a rule and the article disagree, the rule wins until someone changes both.
