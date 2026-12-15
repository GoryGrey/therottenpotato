# Independent reviews — v0.5.0 brand and technical pass

Two independent reviewers examined the v0.5.0 work: one on brand voice, one on
technical integrity. Both were told to be demanding and to change nothing. This
file records what they found and what was done about it.

The reviewers are part of the tooling, not named people. Their findings below
are summaries of their reports, not quotations from a customer or a partner.

## Brand review — scored 6/10 voice consistency, 6/10 originality, 7/10 humour restraint, 4/10 factual hygiene, 6/10 usability clarity

Fixed after the report:

| Finding | Fix |
| --- | --- |
| The site claimed benchmarks and tests that do not exist (`benchmarks` table is empty) | Removed every claim. The hero, `/labs`, `/about`, the footer, the nav note and `BRAND_IDENTITY.description` now say the bench is empty and that all current measurements are someone else's, labelled |
| Two headlines claimed more than the article supported | Rewritten: "One developer made Nvidia and AMD cards share memory. It is a demo, not a feature." and "Solidigm's 240-layer NAND reaches 2.5 Tb per die. The endurance figures are missing." |
| Verdict ranges printed as 80–90 and 90–100 | `bandRange()` now prints 80–89.9 and 90–100; the band test covers 1,001 decimal scores |
| Colour thresholds disagreed with labels (85 was "great" but "Crispy") | `tone()` and `format.ts` now derive from the one verdict table |
| Angle stage recorded a sentence but no "why" (`angle_note` null on all five) | Notes written for all five articles; `recordVoice` uses `COALESCE` so publishing cannot erase them |
| Sources rendered as plain text, not links | `markdown()` autolinks bare URLs; article sources are clickable |
| Byline read "Editorial Desk · Editorial desk" | Role is hidden when it is already part of the author name |
| `/about` printed "Last reviewed <today>" every day | Replaced with a static editorial line |
| Legacy pages still carried the retired slogan | The `site.tagline` setting was updated, so the legacy shell no longer prints it |
| Language library variants never appeared (`pick()` seeded by a constant) | `pick()` rotates by day, so the approved lines appear and still stay stable within a day |

Still open, and accepted as a limitation for this version:

1. `/privacy`, `/terms`, `/accessibility`, `/data-sources`, `/contact`,
   `/media-kit`, `/manufacturers` still render the legacy shell. `/methodology`
   was ported and now uses the public design. The rest is the top item for the
   next pass; until then the voice stops at those pages.
2. What the Spud?! has no stories. One candidate was checked and rejected for
   lack of a primary source.
3. Ten library slots (`loading`, `mascotCaptions`, `socialTemplates`,
   `excellent`, `disappointing`, `untested`, `policy`, `signIn`, `ctaSubmit`,
   `heroTitle`) exist for future components and are not yet rendered.

## Technical review — PASS on routes, scoring, media, demo isolation, gate, tests

| Check | Result |
| --- | --- |
| Typecheck / tests / build / content audit | PASS — 126 tests, 0 audit failures, 6 warnings |
| Canonical routes and redirects | PASS — 20 pages 200, 4 redirects 301, `/preview` 404, `/admin/*` 303 to login |
| Scoring mathematics unchanged | PASS — `src/lib/spudscore.ts` has no diff against `HEAD` |
| Verdict labels agree with stored scores | PASS — 90.2 Golden Spud, 69.7 Half Baked, unrated shows no number |
| Media provenance | PASS — six rows with licence, creator, source and a visual check; the one row that named the owner was corrected to name the assistant who actually looked at it |
| Demo isolation | PASS — zero `is_demo` rows in the working database |
| Publish gate fails closed | PASS — refuses a draft with no angle, no verification or missing sources |
| Scheduled worker repeats | PASS (dry run) — two cycles, logs and heartbeat written; no task registered |
| Responsive at 390 px | PASS — no horizontal overflow on seven pages |
| Studio | PARTIAL — `/admin/health` was viewed with real data; the temporary review account was then deleted |

Bugs the technical review found, now fixed:

- Publishing wiped `angle_note`; the write uses `COALESCE` so it cannot.
- Sources were not clickable; `markdown()` autolinks bare URLs.
- The newest media row attributed the visual check to the owner. It now names
  the assistant, because that is who looked at it.

Remaining risks before a public launch are listed in
`docs/OPERATIONAL_READINESS.md` §5.
