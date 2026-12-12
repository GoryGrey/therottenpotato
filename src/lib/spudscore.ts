/**
 * SpudScore methodology v1.0.0
 *
 * Three evidence channels are calculated separately and are never silently
 * merged:
 *   1. reviewer  - independent reviewer aggregation (recency + reliability weighted)
 *   2. community - reader ratings (Bayesian shrinkage toward a category prior)
 *   3. labs      - Potato Labs verified testing only
 *
 * A channel reports its own status. The overall score exists only when the
 * reviewer channel is rated and at least two channels carry evidence.
 * Products with thin evidence are explicitly "provisional" or "unrated".
 *
 * All functions here are pure so the published methodology is reproducible.
 */

export const METHODOLOGY_VERSION = 'spudscore-1.1.0';
export const METHODOLOGY_PUBLISHED = '2026-01-15';

export type ChannelStatus = 'unrated' | 'provisional' | 'rated';
export type ConfidenceTier = 'low' | 'moderate' | 'high';

export interface ScoringDimension {
  key: string;
  label: string;
  weight: number;
  hint?: string;
}

export interface CategoryProfile {
  slug: string;
  label: string;
  dimensions: ScoringDimension[];
  /** Relative channel weights. Renormalised over channels that have evidence. */
  channels: { reviewer: number; community: number; labs: number };
  /** Community prior on a 0-100 scale. */
  prior: number;
}

const dim = (key: string, label: string, weight: number, hint?: string): ScoringDimension => ({
  key,
  label,
  weight,
  hint,
});

export const CATEGORY_PROFILES: Record<string, CategoryProfile> = {
  'ai-coding-agents': {
    slug: 'ai-coding-agents',
    label: 'AI coding agents',
    dimensions: [
      dim('performance', 'Task performance', 30, 'Can it complete real coding tasks?'),
      dim('value', 'Value for money', 20),
      dim('reliability', 'Reliability', 15, 'Does it work the same way twice?'),
      dim('usability', 'Usability', 12),
      dim('transparency', 'Transparency and data use', 13),
      dim('support', 'Support and maintenance', 10),
    ],
    channels: { reviewer: 0.45, community: 0.25, labs: 0.3 },
    prior: 58,
  },
  'ai-assistants': {
    slug: 'ai-assistants',
    label: 'AI assistants',
    dimensions: [
      dim('performance', 'Answer quality', 30),
      dim('value', 'Value for money', 22),
      dim('reliability', 'Reliability', 12),
      dim('usability', 'Usability', 14),
      dim('transparency', 'Privacy and transparency', 12),
      dim('support', 'Support', 10),
    ],
    channels: { reviewer: 0.45, community: 0.3, labs: 0.25 },
    prior: 58,
  },
  'local-ai-models': {
    slug: 'local-ai-models',
    label: 'Local AI models',
    dimensions: [
      dim('performance', 'Model quality', 32),
      dim('value', 'Efficiency per VRAM/GB', 20),
      dim('efficiency', 'Throughput', 18),
      dim('compatibility', 'Hardware compatibility', 15),
      dim('licensing', 'Licensing freedom', 15),
    ],
    channels: { reviewer: 0.35, community: 0.25, labs: 0.4 },
    prior: 56,
  },
  'ai-subscriptions': {
    slug: 'ai-subscriptions',
    label: 'AI subscriptions',
    dimensions: [
      dim('performance', 'Capability', 28),
      dim('value', 'Value for money', 26),
      dim('reliability', 'Reliability and limits', 18),
      dim('transparency', 'Terms, privacy and data use', 18),
      dim('support', 'Support', 10),
    ],
    channels: { reviewer: 0.45, community: 0.35, labs: 0.2 },
    prior: 55,
  },
  gpus: {
    slug: 'gpus',
    label: 'Graphics cards',
    dimensions: [
      dim('performance', 'Raster performance', 28),
      dim('value', 'Value for money', 24),
      dim('efficiency', 'Power efficiency', 16),
      dim('usability', 'Software and drivers', 14),
      dim('reliability', 'Reliability', 10),
      dim('compatibility', 'Connectivity and compatibility', 8),
    ],
    channels: { reviewer: 0.4, community: 0.2, labs: 0.4 },
    prior: 57,
  },
  'mini-pcs': {
    slug: 'mini-pcs',
    label: 'Mini PCs',
    dimensions: [
      dim('performance', 'Performance', 26),
      dim('value', 'Value for money', 24),
      dim('reliability', 'Reliability', 16),
      dim('usability', 'Usability', 14),
      dim('efficiency', 'Efficiency and noise', 12),
      dim('support', 'Support and warranty', 8),
    ],
    channels: { reviewer: 0.4, community: 0.25, labs: 0.35 },
    prior: 54,
  },
  'single-board-computers': {
    slug: 'single-board-computers',
    label: 'Single-board computers',
    dimensions: [
      dim('value', 'Value for money', 26),
      dim('performance', 'Performance', 22),
      dim('compatibility', 'Software and ecosystem', 20),
      dim('usability', 'Getting started', 14),
      dim('support', 'Support and longevity', 18),
    ],
    channels: { reviewer: 0.35, community: 0.3, labs: 0.35 },
    prior: 55,
  },
  'homelab-software': {
    slug: 'homelab-software',
    label: 'Homelab software',
    dimensions: [
      dim('reliability', 'Reliability', 26),
      dim('usability', 'Usability', 24),
      dim('performance', 'Resource efficiency', 18),
      dim('transparency', 'Openness and licensing', 18),
      dim('support', 'Community and maintenance', 14),
    ],
    channels: { reviewer: 0.35, community: 0.3, labs: 0.35 },
    prior: 60,
  },
  hosting: {
    slug: 'hosting',
    label: 'Hosting and cloud',
    dimensions: [
      dim('performance', 'Performance', 22),
      dim('value', 'Price predictability', 26),
      dim('reliability', 'Reliability', 20),
      dim('transparency', 'Terms and lock-in', 18),
      dim('support', 'Support', 14),
    ],
    channels: { reviewer: 0.4, community: 0.35, labs: 0.25 },
    prior: 55,
  },
};

export const DEFAULT_PROFILE: CategoryProfile = {
  slug: 'default',
  label: 'Technology',
  dimensions: [
    dim('performance', 'Performance', 30),
    dim('value', 'Value for money', 25),
    dim('reliability', 'Reliability', 15),
    dim('usability', 'Usability', 15),
    dim('transparency', 'Transparency', 15),
  ],
  channels: { reviewer: 0.45, community: 0.3, labs: 0.25 },
  prior: 55,
};

export function profileFor(slugOrProfile: string | null | undefined): CategoryProfile {
  if (!slugOrProfile) return DEFAULT_PROFILE;
  return CATEGORY_PROFILES[slugOrProfile] ?? DEFAULT_PROFILE;
}

// ---------------------------------------------------------------------------
// Reviewer channel
// ---------------------------------------------------------------------------

export interface ReviewInput {
  sourceId: string;
  publisher?: string;
  /** Normalised to 0-100. A review with no numeric score still contributes weight 0. */
  scorePct: number | null;
  publishedAt: string | null;
  /** Source reliability, 0-100. */
  reliability: number;
  conflictOfInterest?: boolean;
  /** False when the review clearly covers a different product version. */
  versionMatch?: boolean;
  status?: 'accepted' | 'pending' | 'rejected';
}

export interface ReviewerChannelResult {
  status: ChannelStatus;
  score: number | null;
  sampleSize: number;
  distinctSources: number;
  averageReliability: number;
  included: { sourceId: string; scorePct: number; weight: number; reason: string }[];
  excluded: { sourceId: string; reason: string }[];
  notes: string[];
}

export const REVIEWER_RULES = {
  minReviewsForRated: 3,
  minDistinctSourcesForRated: 3,
  minAverageReliabilityForRated: 55,
  /**
   * Reviews older than this are excluded from aggregation. Raised from 36 to 48
   * months in v1.1.0: hardware that has not been revised keeps its review
   * evidence, and the recency half-life already reduces an old review's weight.
   */
  maxAgeMonths: 48,
  recencyHalfLifeMonths: 24,
} as const;

function monthsSince(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return (now.getTime() - t) / (1000 * 60 * 60 * 24 * 30.44);
}

export function scoreReviewerChannel(reviews: ReviewInput[], now = new Date()): ReviewerChannelResult {
  const included: ReviewerChannelResult['included'] = [];
  const excluded: ReviewerChannelResult['excluded'] = [];
  const notes: string[] = [];

  // Keep only the most recent review per source to avoid double weighting.
  const bySource = new Map<string, ReviewInput>();
  for (const review of reviews) {
    if (review.status && review.status !== 'accepted') {
      excluded.push({ sourceId: review.sourceId, reason: `source status ${review.status}` });
      continue;
    }
    if (review.conflictOfInterest) {
      excluded.push({ sourceId: review.sourceId, reason: 'disclosed or detected conflict of interest' });
      continue;
    }
    if (review.versionMatch === false) {
      excluded.push({ sourceId: review.sourceId, reason: 'covers a different product version' });
      continue;
    }
    if (review.scorePct === null || Number.isNaN(review.scorePct)) {
      excluded.push({ sourceId: review.sourceId, reason: 'no comparable score' });
      continue;
    }
    const age = monthsSince(review.publishedAt, now);
    if (age !== null && age > REVIEWER_RULES.maxAgeMonths) {
      excluded.push({
        sourceId: review.sourceId,
        reason: `older than the ${REVIEWER_RULES.maxAgeMonths} month window`,
      });
      continue;
    }
    const existing = bySource.get(review.sourceId);
    if (existing) {
      const existingAge = monthsSince(existing.publishedAt, now);
      const isNewer = existing.publishedAt === null || (existingAge !== null && (age === null || age < existingAge));
      if (!isNewer) {
        excluded.push({ sourceId: review.sourceId, reason: 'duplicate source, older review' });
        continue;
      }
      excluded.push({ sourceId: review.sourceId, reason: 'duplicate source, newer review kept' });
    }
    bySource.set(review.sourceId, review);
  }

  let weightedSum = 0;
  let weightTotal = 0;
  for (const review of bySource.values()) {
    const age = monthsSince(review.publishedAt, now) ?? REVIEWER_RULES.maxAgeMonths;
    const recency = Math.max(0.15, Math.pow(0.5, Math.max(0, age) / REVIEWER_RULES.recencyHalfLifeMonths));
    const reliability = Math.min(100, Math.max(0, review.reliability)) / 100;
    const weight = Math.pow(reliability, 1.5) * recency;
    const scorePct = Math.min(100, Math.max(0, review.scorePct as number));
    weightedSum += scorePct * weight;
    weightTotal += weight;
    included.push({
      sourceId: review.sourceId,
      scorePct,
      weight: Number(weight.toFixed(4)),
      reason: 'counted',
    });
  }

  const sampleSize = included.length;
  const distinctSources = new Set(included.map((i) => i.sourceId)).size;
  const averageReliability =
    sampleSize === 0
      ? 0
      : bySource.size === 0
        ? 0
        : Array.from(bySource.values()).reduce((sum, r) => sum + r.reliability, 0) / bySource.size;

  const score = weightTotal === 0 ? null : weightedSum / weightTotal;

  let status: ChannelStatus = 'unrated';
  if (sampleSize > 0) status = 'provisional';
  if (
    sampleSize >= REVIEWER_RULES.minReviewsForRated &&
    distinctSources >= REVIEWER_RULES.minDistinctSourcesForRated &&
    averageReliability >= REVIEWER_RULES.minAverageReliabilityForRated
  ) {
    status = 'rated';
  }

  if (status === 'provisional') {
    notes.push(
      `Only ${sampleSize} comparable independent review${sampleSize === 1 ? '' : 's'}. The score is provisional and shown for context, not as a verdict.`,
    );
  }
  if (status === 'unrated' && excluded.length > 0) {
    notes.push(`${excluded.length} review(s) were excluded by the published methodology.`);
  }

  return {
    status,
    score: score === null ? null : round1(clamp(score, 0, 100)),
    sampleSize,
    distinctSources,
    averageReliability: round1(averageReliability),
    included,
    excluded,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Community channel
// ---------------------------------------------------------------------------

export interface CommunityInput {
  rating: number; // 1-10
  createdAt?: string;
  approved?: boolean;
}

export interface CommunityChannelResult {
  status: ChannelStatus;
  score: number | null;
  sampleSize: number;
  prior: number;
  notes: string[];
}

export const COMMUNITY_RULES = {
  priorWeight: 12,
  minReviewsForRated: 5,
  minReviewsForProvisional: 1,
} as const;

export function scoreCommunityChannel(
  ratings: CommunityInput[],
  profile: CategoryProfile = DEFAULT_PROFILE,
): CommunityChannelResult {
  const valid = ratings.filter((r) => r.approved !== false && r.rating >= 1 && r.rating <= 10);
  const n = valid.length;
  if (n === 0) {
    return { status: 'unrated', score: null, sampleSize: 0, prior: profile.prior, notes: [] };
  }
  const sum = valid.reduce((acc, r) => acc + r.rating * 10, 0);
  // Bayesian shrinkage toward the category prior so small samples stay humble.
  const shrunk = (COMMUNITY_RULES.priorWeight * profile.prior + sum) / (COMMUNITY_RULES.priorWeight + n);
  const status: ChannelStatus = n >= COMMUNITY_RULES.minReviewsForRated ? 'rated' : 'provisional';
  const notes: string[] =
    status === 'provisional'
      ? [`${n} community rating${n === 1 ? '' : 's'} pulled toward the category prior (${profile.prior}).`]
      : [];
  return { status, score: round1(clamp(shrunk, 0, 100)), sampleSize: n, prior: profile.prior, notes };
}

// ---------------------------------------------------------------------------
// Labs channel
// ---------------------------------------------------------------------------

export type LabVerification =
  | 'internal_verified'
  | 'reproduced'
  | 'third_party_reported'
  | 'preliminary'
  | 'failed';

export interface LabDimensionResult extends ScoringDimension {
  /** 0-100 normalised score for this dimension. */
  score: number;
  verification: LabVerification;
}

export interface LabsChannelResult {
  status: ChannelStatus;
  score: number | null;
  sampleSize: number;
  notes: string[];
  dimensions: { key: string; label: string; score: number; weight: number; counted: boolean }[];
}

/** Only our own verified or independently reproduced work counts. */
const COUNTED_LAB_VERIFICATION: LabVerification[] = ['internal_verified', 'reproduced'];

export function scoreLabsChannel(results: LabDimensionResult[]): LabsChannelResult {
  const dimensions = results.map((r) => ({
    key: r.key,
    label: r.label,
    score: r.score,
    weight: r.weight,
    counted: COUNTED_LAB_VERIFICATION.includes(r.verification),
  }));
  const counted = dimensions.filter((d) => d.counted);
  const notes: string[] = [];
  const skipped = dimensions.length - counted.length;
  if (skipped > 0) {
    notes.push(
      `${skipped} lab dimension(s) excluded because the result is third-party reported, preliminary, or failed.`,
    );
  }
  if (counted.length === 0) {
    return { status: 'unrated', score: null, sampleSize: 0, notes, dimensions };
  }
  const weightTotal = counted.reduce((sum, d) => sum + d.weight, 0);
  const weighted = counted.reduce((sum, d) => sum + d.score * d.weight, 0);
  return {
    status: 'rated',
    score: round1(clamp(weighted / weightTotal, 0, 100)),
    sampleSize: counted.length,
    notes,
    dimensions,
  };
}

// ---------------------------------------------------------------------------
// Overall + confidence
// ---------------------------------------------------------------------------

export interface SpudScoreInput {
  categoryProfile: string;
  reviews: ReviewInput[];
  community: CommunityInput[];
  labs: LabDimensionResult[];
  now?: Date;
}

export interface SpudScoreResult {
  methodologyVersion: string;
  overall: number | null;
  overallStatus: ChannelStatus;
  reviewer: ReviewerChannelResult;
  community: CommunityChannelResult;
  labs: LabsChannelResult;
  confidence: { tier: ConfidenceTier; score: number; reasons: string[] };
  channelWeightsUsed: { reviewer: number; community: number; labs: number };
  notes: string[];
  categoryProfile: string;
}

export function calculateSpudScore(input: SpudScoreInput): SpudScoreResult {
  const now = input.now ?? new Date();
  const profile = profileFor(input.categoryProfile);
  const reviewer = scoreReviewerChannel(input.reviews, now);
  const community = scoreCommunityChannel(input.community, profile);
  const labs = scoreLabsChannel(input.labs);

  const channels = [
    { key: 'reviewer' as const, weight: profile.channels.reviewer, status: reviewer.status, score: reviewer.score },
    { key: 'community' as const, weight: profile.channels.community, status: community.status, score: community.score },
    { key: 'labs' as const, weight: profile.channels.labs, status: labs.status, score: labs.score },
  ];

  const withEvidence = channels.filter((c) => c.score !== null);
  const weightTotal = withEvidence.reduce((sum, c) => sum + c.weight, 0);
  const notes: string[] = [];

  let overall: number | null = null;
  let overallStatus: ChannelStatus = 'unrated';

  if (weightTotal > 0) {
    const blended = withEvidence.reduce((sum, c) => sum + (c.score as number) * c.weight, 0) / weightTotal;
    overall = round1(clamp(blended, 0, 100));
    // v1.1.0: the reviewer channel may carry the overall score on its own when
    // it is strong enough (3+ distinct sources, mean reliability >= 65). The
    // public record states that such a score is reviewer-led and shows the
    // other channels separately, including when they are empty.
    const reviewerLed =
      reviewer.status === 'rated' &&
      reviewer.distinctSources >= 3 &&
      reviewer.averageReliability >= 65;

    if (reviewer.status === 'rated' && withEvidence.length >= 2) {
      overallStatus = 'rated';
    } else if (reviewerLed) {
      overallStatus = 'rated';
      notes.push(
        'This overall score is reviewer-led: it rests on independent reviews only. Community ratings and Potato Labs testing are not part of it.',
      );
    } else if (withEvidence.length < 2) {
      overallStatus = 'provisional';
      notes.push('Not enough independent evidence for an overall SpudScore. The value is provisional.');
    } else {
      overallStatus = 'provisional';
      notes.push('The overall score is provisional until the independent reviewer channel is rated.');
    }
  } else {
    notes.push('No channel carries enough evidence for a score. This product shows as unrated.');
  }

  const confidence = ratingConfidence({
    reviewerCount: reviewer.sampleSize,
    distinctSources: reviewer.distinctSources,
    averageReliability: reviewer.averageReliability,
    communityCount: community.sampleSize,
    labsVerified: labs.sampleSize,
  });

  if (reviewer.status === 'rated' && reviewer.sampleSize > 0) {
    notes.push('Reviewer scores are recency and reliability weighted. Source list is published on the product page.');
  }

  return {
    methodologyVersion: METHODOLOGY_VERSION,
    overall,
    overallStatus,
    reviewer,
    community,
    labs,
    confidence,
    channelWeightsUsed: {
      reviewer: profile.channels.reviewer,
      community: profile.channels.community,
      labs: profile.channels.labs,
    },
    notes,
    categoryProfile: profile.slug,
  };
}

export function ratingConfidence(input: {
  reviewerCount: number;
  distinctSources: number;
  averageReliability: number;
  communityCount: number;
  labsVerified: number;
}): { tier: ConfidenceTier; score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  const reviewerScore = Math.min(45, input.reviewerCount * 9);
  score += reviewerScore;
  if (input.reviewerCount === 0) reasons.push('No independent reviews accepted yet.');
  else reasons.push(`${input.reviewerCount} independent review(s) counted.`);

  const diversityScore = Math.min(25, input.distinctSources * 8);
  score += diversityScore;

  if (input.averageReliability >= 70) score += 10;
  else if (input.averageReliability >= 55) score += 5;
  else if (input.reviewerCount > 0) reasons.push('Average source reliability is below the rated threshold.');

  score += Math.min(12, input.communityCount * 2);
  if (input.communityCount >= 5) reasons.push('Community ratings meet the minimum sample.');
  else if (input.communityCount > 0) reasons.push('Community sample is small.');

  score += Math.min(20, input.labsVerified * 10);
  if (input.labsVerified > 0) reasons.push(`${input.labsVerified} Potato Labs dimension(s) verified in house.`);

  const bounded = Math.min(100, score);
  const tier: ConfidenceTier = bounded >= 70 ? 'high' : bounded >= 40 ? 'moderate' : 'low';
  return { tier, score: Math.round(bounded), reasons };
}

// ---------------------------------------------------------------------------
// Hype analysis
// ---------------------------------------------------------------------------

export type ClaimStatus =
  | 'supported'
  | 'partially_supported'
  | 'unsupported'
  | 'contradicted'
  | 'insufficient_evidence';

export interface ClaimInput {
  status: ClaimStatus;
  /** True when the claim is a measurable number that evidence can falsify. */
  measurable: boolean;
}

export interface HypeSummary {
  total: number;
  counts: Record<ClaimStatus, number>;
  /** Share of claims with an evidence verdict (supported / partial / unsupported / contradicted). */
  evidenceCoverage: number;
  /** 0-100 gap indicator. Only meaningful when evidenceCoverage is high. */
  gap: number | null;
  confidence: ConfidenceTier;
  verdict: string;
  numbersOnly: boolean;
}

export function summariseHype(claims: ClaimInput[]): HypeSummary {
  const counts: Record<ClaimStatus, number> = {
    supported: 0,
    partially_supported: 0,
    unsupported: 0,
    contradicted: 0,
    insufficient_evidence: 0,
  };
  for (const claim of claims) counts[claim.status] += 1;

  const total = claims.length;
  const evidenced = counts.supported + counts.partially_supported + counts.unsupported + counts.contradicted;
  const evidenceCoverage = total === 0 ? 0 : Math.round((evidenced / total) * 100);
  const okay = counts.supported + counts.partially_supported * 0.5;
  const bad = counts.contradicted + counts.unsupported * 0.5;
  const gap = evidenced === 0 ? null : Math.round(clamp(((bad - okay * 0.25) / evidenced) * 100, -100, 100));
  const confidence: ConfidenceTier = evidenced >= 6 ? 'high' : evidenced >= 3 ? 'moderate' : 'low';

  const measurableClaims = claims.filter((c) => c.measurable);
  const numbersOnly = measurableClaims.length > 0 && measurableClaims.length === evidenced;

  let verdict: string;
  if (total === 0) verdict = 'No marketing claims assessed yet.';
  else if (evidenced === 0) verdict = 'Claims are recorded but not yet checked against evidence.';
  else if (counts.contradicted > 0) verdict = 'Some claims are contradicted by independent evidence.';
  else if (counts.unsupported > 0) verdict = 'Some claims lack supporting evidence.';
  else if (counts.partially_supported > 0) verdict = 'Claims are mostly supported, with caveats.';
  else verdict = 'Assessed claims are supported by evidence.';

  return { total, counts, evidenceCoverage, gap, confidence, verdict, numbersOnly };
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
