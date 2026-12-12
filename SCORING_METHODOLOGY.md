# SpudScore methodology

**Version:** `spudscore-1.1.0` · **Published:** 15 January 2026, revised 12 December 2026 · **Code:** `src/lib/spudscore.ts` · **Snapshot writer:** `src/lib/score-runner.ts`

This is the published method. The implementation is a pure function, the test suite covers the edge cases listed here, and every stored score carries the version that produced it.

The short version: three evidence channels are calculated separately. An overall score is rated only when the reviewer channel is rated and either a second channel carries evidence or the reviewer channel is strong on its own (3+ distinct sources, mean reliability ≥65). That second case is labelled **reviewer-led**. A product with thin evidence is labelled **unrated** rather than given a confident-looking number.

---

## 1. Why the channels are separate

Reviewer aggregation, reader ratings and our own testing measure different things. Blending them into one number without showing the parts would hide exactly the information a buyer needs: whether a high score comes from ten professional reviews or from three enthusiastic owners.

Every product page therefore shows:

| Channel | What it measures | Who supplies it |
| --- | --- | --- |
| Independent reviewers | Published editorial judgement from third parties | A source registry with reliability weights |
| Community | Reader experience | Registered users, moderated |
| Potato Labs | Our own reproducible measurements | Experiments with method and configuration |

The overall score is the weighted mean of the channels that carry evidence. A channel with no evidence is dropped and the remaining weights are renormalised. It is never filled with a category average, a guess or a zero.

## 2. Independent reviewer channel

### 2.1 Accepted inputs

A review row contributes only if all of these are true:

- `status = 'accepted'`. Pending and rejected rows are excluded.
- No disclosed or detected conflict of interest (`coi_flag = 0`).
- It reviews the same product version. `score_runner` treats a `version_note` containing "different version" or "previous version" as a mismatch.
- It has a comparable numeric score, normalised to 0–100 where the original scale is clear.
- It was published within the last **48 months** (`REVIEWER_RULES.maxAgeMonths`; 36 months before v1.1.0).

One review per source counts: the most recent. Duplicate coverage from the same publisher never adds weight.

### 2.2 Weighting

For each counted review:

```
reliability = clamp(source.reliability, 0, 100) / 100
recency     = max(0.15, 0.5 ^ (ageMonths / 24))
weight      = reliability ^ 1.5 × recency
```

- The exponent 1.5 means a source with reliability 90 carries about 60% more weight than one at 70, rather than dominating.
- Recency halves weight every **24 months**. The 0.15 floor stops a very old but excellent review from vanishing entirely; it still has to be inside the 48-month window.
- Future dates are treated as zero age. Invalid dates fall back to the 48-month age, which applies the floor.

Channel score:

```
score = Σ(scorePct × weight) / Σ(weight)
```

Rounded to one decimal place and clamped to 0–100.

### 2.3 Status thresholds

| Status | Condition |
| --- | --- |
| `unrated` | no counted reviews |
| `provisional` | 1–2 counted reviews, or any sample that fails the rated test |
| `rated` | ≥3 counted reviews, from ≥3 distinct sources, average source reliability ≥55 |

Average reliability is computed over the deduplicated counted set.

The product page lists every accepted review with its publisher, date, normalised score and outbound link, and states how many reviews were excluded by the methodology. The per-review exclusion reasons are stored in the score snapshot (`details`) for audit; they are not yet rendered individually on the page.

## 3. Community channel

Reader ratings are 1–10 and only `approved` rows count. Rejected, pending and unapproved rows are ignored entirely.

Because a handful of motivated owners is not evidence, the channel shrinks toward a category prior:

```
n        = number of approved ratings
sum      = Σ(rating × 10)                 // 0–100 scale
prior    = category profile prior          // 54–60, listed in section 6
score    = (12 × prior + sum) / (12 + n)
```

- Prior weight is 12, roughly "twelve average readers already voted".
- Status is `rated` at n ≥ 5, otherwise `provisional` (n ≥ 1) or `unrated`.
- We never label a review "verified purchase" because no purchase verification mechanism exists in the platform.

Worked example, default prior 55, five ratings of 1, 2, 3, 4 and 5:

```
sum   = 150
score = (12 × 55 + 150) / 17 = 810 / 17 = 47.6
```

A single enthusiastic 10 for a GPU (prior 57) gives `(684 + 100) / 13 = 60.3`, not 100. That is the point.

## 4. Potato Labs channel

Only our own results count.

| Verification value | Counted? |
| --- | --- |
| `internal_verified` | Yes |
| `reproduced` (independently reproduced) | Yes |
| `third_party_reported` | No — displayed, excluded |
| `preliminary` | No — displayed, excluded |
| `failed` | No — displayed, excluded |

Dimension results are stored as benchmark rows with a `test_key` of `dim:<dimension>` (for example `dim:performance`) and a value on a 0–100 scale. Each dimension is weighted by the category profile:

```
score = Σ(dimension score × dimension weight) / Σ(dimension weight)
```

The channel is `rated` when at least one counted dimension exists, otherwise `unrated`. There is no partial credit for third-party numbers: a borrowed benchmark is information, not our testing.

## 5. The overall score

```
weights       = category channel weights (reviewer, community, labs)
channels      = channels with a non-null score
overall       = Σ(score × weight) / Σ(weight)   over channels
```

Status:

| Condition | Status |
| --- | --- |
| No channel has evidence | `unrated`, no number |
| Evidence exists but the reviewer channel is not rated and cannot carry the overall | `provisional` |
| Two or more channels, reviewer channel rated | `rated` |
| Reviewer channel rated with ≥3 distinct sources and mean reliability ≥65, and no second channel | `rated`, labelled **reviewer-led** |

The `rated` gate stays conservative. A product with excellent lab results and no independent reviews is a **provisional** record, because we do not want our own testing to become the only voice. The one case where a single channel can carry the overall is a robust reviewer sample: three or more distinct publishers at a mean reliability of at least 65. That score is marked **reviewer-led** on the product page and in the snapshot notes, so a reader can see that no community ratings or lab results are part of it.

v1.0.0 required a second channel in every case. It was changed because the platform's first real evidence is reviewer evidence, and a product with four independent, reliable reviews was being shown as provisional purely because no one had run a lab test. The change is recorded in section 9.

Worked example (GPU profile: reviewer 0.40, community 0.20, labs 0.40):

- Reviewer channel: three sources at 80, reliability 80, six months old → 80.0, rated.
- Labs: `performance` (weight 3) 80, `efficiency` (weight 1) 40 → 70.0, rated.
- Community: none.
- Overall: `(80 × 0.40 + 70 × 0.40) / 0.80 = 75.0`, **rated**.
- Confidence: 3 reviews ×9 = 27, 3 sources ×8 = 24, reliability ≥70 = +10, 2 verified dimensions ×10 = 20 → 81 → **high**.

Real worked example (RTX 4070 Super, computed 12 December 2026, reviews from January 2024, age ≈35 months):

| Review | Score | Reliability | Recency factor | Weight |
| --- | --- | --- | --- | --- |
| PCMag | 4.5/5 → 90 | 78 | 0.364 | 0.251 |
| The Verge | 8/10 → 80 | 70 | 0.364 | 0.213 |
| PCGamesN | 8/10 → 80 | 64 | 0.364 | 0.186 |
| TechSpot | 85/100 → 85 | 82 | 0.364 | 0.270 |

```
reviewer score = 77.51 / 0.921 = 84.2   (rated, 4 distinct sources, mean reliability 73.5)
overall        = 84.2                    (reviewer-led: no community or lab channel)
confidence     = 36 + 25 + 10 = 71       (high)
```

This is a real stored score, reproducible from the four review rows. `bun run scripts/import-evidence.ts` recomputes it.

The test suite covers these cases, plus exclusion of conflicts of interest, version mismatches, stale reviews, duplicate sources, low-reliability samples, unapproved community rows, third-party-only labs, single-channel provisional scoring, reviewer-led scoring, determinism and unknown categories.

## 6. Category profiles

Weights are percentages of the dimension score. Channel weights are pre-renormalisation proportions for the overall blend.

### AI coding agents (`ai-coding-agents`)

Channels 45 / 25 / 30 · Community prior 58

| Dimension | Weight |
| --- | --- |
| Task performance | 30 |
| Value for money | 20 |
| Reliability | 15 |
| Usability | 12 |
| Transparency and data use | 13 |
| Support and maintenance | 10 |

### AI assistants (`ai-assistants`)

Channels 45 / 30 / 25 · Prior 58

| Dimension | Weight |
| --- | --- |
| Answer quality | 30 |
| Value for money | 22 |
| Reliability | 12 |
| Usability | 14 |
| Privacy and transparency | 12 |
| Support | 10 |

### AI subscriptions (`ai-subscriptions`)

Channels 45 / 35 / 20 · Prior 55

| Dimension | Weight |
| --- | --- |
| Capability | 28 |
| Value for money | 26 |
| Reliability and limits | 18 |
| Terms, privacy and data use | 18 |
| Support | 10 |

### Local AI models (`local-ai-models`)

Channels 35 / 25 / 40 · Prior 56

| Dimension | Weight |
| --- | --- |
| Model quality | 32 |
| Efficiency per VRAM/GB | 20 |
| Throughput | 18 |
| Hardware compatibility | 15 |
| Licensing freedom | 15 |

### Graphics cards (`gpus`)

Channels 40 / 20 / 40 · Prior 57

| Dimension | Weight |
| --- | --- |
| Raster performance | 28 |
| Value for money | 24 |
| Power efficiency | 16 |
| Software and drivers | 14 |
| Reliability | 10 |
| Connectivity and compatibility | 8 |

### Mini PCs (`mini-pcs`)

Channels 40 / 25 / 35 · Prior 54

| Dimension | Weight |
| --- | --- |
| Performance | 26 |
| Value for money | 24 |
| Reliability | 16 |
| Usability | 14 |
| Efficiency and noise | 12 |
| Support and warranty | 8 |

### Single-board computers (`single-board-computers`)

Channels 35 / 30 / 35 · Prior 55

| Dimension | Weight |
| --- | --- |
| Value for money | 26 |
| Performance | 22 |
| Software and ecosystem | 20 |
| Getting started | 14 |
| Support and longevity | 18 |

### Homelab software (`homelab-software`)

Channels 35 / 30 / 35 · Prior 60

| Dimension | Weight |
| --- | --- |
| Reliability | 26 |
| Usability | 24 |
| Resource efficiency | 18 |
| Openness and licensing | 18 |
| Community and maintenance | 14 |

### Hosting and cloud (`hosting`)

Channels 40 / 35 / 25 · Prior 55

| Dimension | Weight |
| --- | --- |
| Performance | 22 |
| Price predictability | 26 |
| Reliability | 20 |
| Terms and lock-in | 18 |
| Support | 14 |

### Fallback (`default`)

Unknown categories use: performance 30, value 25, reliability 15, usability 15, transparency 15; channels 45 / 30 / 25; prior 55. A new category must add a profile before it can be rated meaningfully.

## 7. Confidence

Confidence is separate from the score. It answers "how much evidence stands behind this number", not "is the product good".

| Factor | Points | Cap |
| --- | --- | --- |
| Counted independent reviews | 9 each | 45 |
| Distinct sources | 8 each | 25 |
| Average reliability ≥70 / ≥55 | 10 / 5 | 10 |
| Approved community ratings | 2 each | 12 |
| Verified lab dimensions | 10 each | 20 |

Total is capped at 100. Tiers: **high** ≥70, **moderate** 40–69, **low** <40.

A low-confidence rated product is possible and is labelled as such. The confidence tier is stored in `products.score_confidence` and in the snapshot.

## 8. Hype claims (separate from SpudScore)

Marketing claims are checked and labelled:

`supported`, `partially_supported`, `unsupported`, `contradicted`, `insufficient_evidence`.

The engine can compute a coverage figure and a −100…+100 gap indicator:

```
okay  = supported + 0.5 × partially_supported
bad   = contradicted + 0.5 × unsupported
gap   = clamp(((bad − 0.25 × okay) / evidenced) × 100, −100, 100)
```

The gap is only meaningful when coverage is high, so confidence is capped by the number of evidenced claims (high at 6+, moderate at 3+). As of this version no product has verified measurable claims, so every claim shows `insufficient_evidence` and no gap is published as a verdict. The gap is never used to accuse a company of fraud; it is a description of how well the marketing matches the evidence, and only for measurable claims.

## 9. Reproducibility and versioning

- Scores are written only by `recalculateProductScore()`. It reads reviews, community ratings and `dim:*` benchmarks, computes the result, inserts a `score_snapshots` row with the full channel detail and updates the denormalised columns on `products`.
- Old snapshots are kept. Recalculation adds a new row; it never rewrites history.
- A methodology change requires a new `METHODOLOGY_VERSION` constant and a change-log entry on `/methodology`. Scores are not silently recalculated under a new method.

### Change log

| Version | Date | Change | Reason |
| --- | --- | --- | --- |
| `1.0.0` | 2026-01-15 | Initial published method: three channels, 36-month window, second channel required for a rated overall | Baseline |
| `1.1.0` | 2026-12-12 | Recency window 36 → 48 months | Unrevised hardware keeps its evidence; the 24-month half-life already reduces an old review's weight, so a hard 36-month cut deleted valid reviews of products that had not changed. Reviews of superseded versions remain excluded by the version rule |
| `1.1.0` | 2026-12-12 | A reviewer channel with ≥3 distinct sources and mean reliability ≥65 can produce a rated overall, labelled reviewer-led | The first real evidence is reviewer evidence. Calling four independent reviews "provisional" because no lab test existed understated the evidence. The label keeps the distinction visible instead of hiding it in a blend |

Snapshots written under 1.0.0 remain in the database and are not rewritten. `products` carries the newest snapshot only through its denormalised columns; the snapshot table keeps the history.
- Anyone can recompute a score from the product page inputs: the review list shows the accepted sources and dates, the community count is shown, and the lab results carry their verification status.

## 10. Corrections and appeals

- If a source is misattributed, or a reliability weight produces a clearly wrong result, report it through `/contact` with the product and the evidence.
- Corrections that change a stored score are recorded in the `corrections` table and published on `/corrections`.
- A manufacturer may dispute a factual detail; they cannot dispute a score because it is unflattering. If the underlying fact is wrong, the evidence changes and the score is recalculated.
- If a source asks to be removed, we remove the excerpt and the outbound link, mark the review rejected and recalculate. We do not keep a score built on withdrawn evidence.

## 11. Known limitations

These are real and are published rather than hidden:

1. **Source reliability is an editorial judgement.** The 0–100 weights are published in the source registry so they can be argued with, but they are still a judgement.
2. **Score normalisation loses nuance.** A 4/5 from a short hands-on and a 4/5 from a 40-page lab report become the same 80. Reliability weighting partially compensates; it does not solve it.
3. **Recency assumes newer is more relevant.** The 48-month window and the 24-month half-life still penalise an older thorough review, even when the product has not changed. Version history is tracked separately, but a reviewer who does not state the version can keep an outdated opinion in the sample.
4. **Community ratings are gameable in principle.** Approval, rate limits and disclosure fields reduce the risk; there is no purchase verification, so brigading remains possible and is handled by moderation, not by the formula.
5. **Category priors are unvalidated.** The priors (54–60) are editorial starting points. They keep small samples humble but they also pull new products toward the middle.
6. **Lab dimensions are weighted by category, not by experimental design.** A single well-run experiment and a dozen sloppy ones have the same channel weight if they declare the same dimension.
7. **No uncertainty interval is published.** Confidence is a heuristic score, not a credible interval. Do not read a 0.1 difference between two products as meaningful.
8. **Cross-category comparison is invalid.** A 72 for a GPU and a 72 for an AI subscription mean different things.
9. **Version awareness is string-matching.** `version_note` text is searched for mismatch phrases. A review that covers a different version without saying so can slip through.
10. **The hype gap is unproven.** No verified claims exist yet, so the numeric gap has never been validated against real data and is not presented as a finding.

Version 1.2 is planned after the first fifty rated products. Expected changes: published confidence intervals, a per-source reliability review against observed accuracy, and a category prior re-fit once community ratings exist. The reviewer-led rule will be re-examined when a second channel is available for most products, because at that point it is no longer needed to represent strong reviewer evidence.
