import { describe, expect, test } from 'bun:test';
import {
  METHODOLOGY_VERSION,
  calculateSpudScore,
  summariseHype,
  scoreReviewerChannel,
  scoreCommunityChannel,
  scoreLabsChannel,
  ratingConfidence,
  profileFor,
  type ReviewInput,
} from './spudscore';

const NOW = new Date('2026-12-01T00:00:00Z');

function review(over: Partial<ReviewInput> & { sourceId: string }): ReviewInput {
  return {
    scorePct: 80,
    publishedAt: '2026-06-01T00:00:00Z',
    reliability: 80,
    versionMatch: true,
    status: 'accepted',
    ...over,
  };
}

describe('reviewer channel', () => {
  test('no reviews means unrated, never a score', () => {
    const result = scoreReviewerChannel([], NOW);
    expect(result.status).toBe('unrated');
    expect(result.score).toBeNull();
  });

  test('one or two reviews stay provisional', () => {
    const result = scoreReviewerChannel(
      [review({ sourceId: 'a' }), review({ sourceId: 'b', scorePct: 60 })],
      NOW,
    );
    expect(result.status).toBe('provisional');
    expect(result.score).not.toBeNull();
    expect(result.notes.join(' ')).toContain('provisional');
  });

  test('three independent reliable sources rate a product', () => {
    const result = scoreReviewerChannel(
      [review({ sourceId: 'a' }), review({ sourceId: 'b' }), review({ sourceId: 'c' })],
      NOW,
    );
    expect(result.status).toBe('rated');
    expect(result.distinctSources).toBe(3);
    expect(result.score).toBeCloseTo(80, 5);
  });

  test('conflicts of interest are excluded', () => {
    const result = scoreReviewerChannel(
      [review({ sourceId: 'a' }), review({ sourceId: 'b' }), review({ sourceId: 'c', conflictOfInterest: true })],
      NOW,
    );
    expect(result.status).toBe('provisional');
    expect(result.excluded[0]?.reason).toContain('conflict of interest');
  });

  test('version mismatch is excluded', () => {
    const result = scoreReviewerChannel(
      [review({ sourceId: 'a' }), review({ sourceId: 'b' }), review({ sourceId: 'c', versionMatch: false })],
      NOW,
    );
    expect(result.included.map((i) => i.sourceId)).not.toContain('c');
  });

  test('one review per source: the newest counts', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a', scorePct: 30, publishedAt: '2023-01-01T00:00:00Z' }),
        review({ sourceId: 'a', scorePct: 90, publishedAt: '2026-01-01T00:00:00Z' }),
        review({ sourceId: 'b' }),
        review({ sourceId: 'c' }),
      ],
      NOW,
    );
    expect(result.included).toHaveLength(3);
    const a = result.included.find((i) => i.sourceId === 'a');
    expect(a?.scorePct).toBe(90);
  });

  test('two reviews from one publisher cannot rate a product alone', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a', scorePct: 90, publishedAt: '2026-01-01T00:00:00Z' }),
        review({ sourceId: 'a', scorePct: 70, publishedAt: '2026-09-01T00:00:00Z' }),
        review({ sourceId: 'b', scorePct: 80 }),
      ],
      NOW,
    );
    expect(result.sampleSize).toBe(2);
    expect(result.distinctSources).toBe(2);
    expect(result.status).toBe('provisional');
    expect(result.included.find((i) => i.sourceId === 'a')?.scorePct).toBe(70);
  });

  test('average reliability is measured over the counted deduplicated set', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a', reliability: 90, publishedAt: '2024-01-01T00:00:00Z' }),
        review({ sourceId: 'a', reliability: 10, publishedAt: '2026-09-01T00:00:00Z' }),
        review({ sourceId: 'b', reliability: 80 }),
      ],
      NOW,
    );
    expect(result.sampleSize).toBe(2);
    // The newer review from source 'a' (reliability 10) replaced the older one,
    // so the mean is (10 + 80) / 2, not (90 + 10 + 80) / 3 or (90 + 80) / 2.
    expect(result.averageReliability).toBeCloseTo(45, 1);
  });

  test('reviews older than the 48 month window are dropped', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a' }),
        review({ sourceId: 'b' }),
        review({ sourceId: 'c' }),
        review({ sourceId: 'd', publishedAt: '2020-01-01T00:00:00Z' }),
      ],
      NOW,
    );
    expect(result.included).toHaveLength(3);
    expect(result.excluded.some((e) => e.reason.includes('48 month'))).toBe(true);
  });

  test('a 2023 review still counts in December 2026', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a', publishedAt: '2023-06-28T00:00:00Z' }),
        review({ sourceId: 'b', publishedAt: '2023-06-28T00:00:00Z' }),
        review({ sourceId: 'c', publishedAt: '2023-07-03T00:00:00Z' }),
      ],
      NOW,
    );
    expect(result.status).toBe('rated');
    expect(result.sampleSize).toBe(3);
  });

  test('low reliability prevents a rated status', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a', reliability: 20 }),
        review({ sourceId: 'b', reliability: 20 }),
        review({ sourceId: 'c', reliability: 20 }),
      ],
      NOW,
    );
    expect(result.status).toBe('provisional');
  });

  test('older reviews carry less weight', () => {
    const result = scoreReviewerChannel(
      [
        review({ sourceId: 'a', scorePct: 90, publishedAt: '2026-10-01T00:00:00Z' }),
        review({ sourceId: 'b', scorePct: 50, publishedAt: '2024-01-01T00:00:00Z' }),
        review({ sourceId: 'c', scorePct: 90, publishedAt: '2026-09-01T00:00:00Z' }),
      ],
      NOW,
    );
    expect(result.score as number).toBeGreaterThan(75);
  });
});

describe('community channel', () => {
  test('no ratings means unrated', () => {
    expect(scoreCommunityChannel([]).status).toBe('unrated');
  });

  test('small samples shrink toward the prior', () => {
    const profile = profileFor('gpus');
    const one = scoreCommunityChannel([{ rating: 10 }], profile);
    expect(one.status).toBe('provisional');
    expect(one.score as number).toBeLessThan(100);
    expect(one.score as number).toBeGreaterThan(profile.prior);
  });

  test('five approved ratings rate the channel', () => {
    const result = scoreCommunityChannel([1, 2, 3, 4, 5].map((rating) => ({ rating })));
    expect(result.status).toBe('rated');
    expect(result.sampleSize).toBe(5);
  });

  test('unapproved ratings are ignored', () => {
    const result = scoreCommunityChannel([
      { rating: 9, approved: false },
      { rating: 9, approved: false },
    ]);
    expect(result.status).toBe('unrated');
  });
});

describe('labs channel', () => {
  test('third-party and preliminary results never create a score', () => {
    const result = scoreLabsChannel([
      { key: 'performance', label: 'Performance', weight: 1, score: 90, verification: 'third_party_reported' },
      { key: 'value', label: 'Value', weight: 1, score: 90, verification: 'preliminary' },
    ]);
    expect(result.status).toBe('unrated');
    expect(result.score).toBeNull();
  });

  test('verified results are weighted by dimension', () => {
    const result = scoreLabsChannel([
      { key: 'performance', label: 'Performance', weight: 3, score: 80, verification: 'internal_verified' },
      { key: 'efficiency', label: 'Efficiency', weight: 1, score: 40, verification: 'reproduced' },
    ]);
    expect(result.score).toBe(70);
    expect(result.status).toBe('rated');
  });
});

describe('overall SpudScore', () => {
  test('no evidence at all produces unrated with no number', () => {
    const result = calculateSpudScore({ categoryProfile: 'gpus', reviews: [], community: [], labs: [], now: NOW });
    expect(result.overall).toBeNull();
    expect(result.overallStatus).toBe('unrated');
    expect(result.confidence.tier).toBe('low');
  });

  test('one weak reviewer channel never produces a rated overall', () => {
    const result = calculateSpudScore({
      categoryProfile: 'gpus',
      reviews: [review({ sourceId: 'a' })],
      community: [],
      labs: [],
      now: NOW,
    });
    expect(result.overallStatus).toBe('provisional');
    expect(result.methodologyVersion).toBe(METHODOLOGY_VERSION);
  });

  test('a strong reviewer channel can carry a rated overall on its own', () => {
    const result = calculateSpudScore({
      categoryProfile: 'gpus',
      reviews: [
        review({ sourceId: 'a', reliability: 80 }),
        review({ sourceId: 'b', reliability: 74 }),
        review({ sourceId: 'c', reliability: 70 }),
      ],
      community: [],
      labs: [],
      now: NOW,
    });
    expect(result.overallStatus).toBe('rated');
    expect(result.notes.join(' ')).toContain('reviewer-led');
  });

  test('three low-reliability sources cannot carry the overall', () => {
    const result = calculateSpudScore({
      categoryProfile: 'gpus',
      reviews: [
        review({ sourceId: 'a', reliability: 60 }),
        review({ sourceId: 'b', reliability: 60 }),
        review({ sourceId: 'c', reliability: 60 }),
      ],
      community: [],
      labs: [],
      now: NOW,
    });
    expect(result.overallStatus).toBe('provisional');
  });

  test('rated reviewers plus labs produce a rated overall', () => {
    const result = calculateSpudScore({
      categoryProfile: 'gpus',
      reviews: [review({ sourceId: 'a' }), review({ sourceId: 'b' }), review({ sourceId: 'c' })],
      community: [],
      labs: [{ key: 'performance', label: 'Performance', weight: 1, score: 90, verification: 'internal_verified' }],
      now: NOW,
    });
    expect(result.overallStatus).toBe('rated');
    expect(result.overall).not.toBeNull();
    expect(result.confidence.tier).not.toBe('low');
  });

  test('channel scores are reported separately and never silently merged', () => {
    const result = calculateSpudScore({
      categoryProfile: 'ai-coding-agents',
      reviews: [review({ sourceId: 'a' }), review({ sourceId: 'b' }), review({ sourceId: 'c', scorePct: 60 })],
      community: [{ rating: 8 }, { rating: 6 }, { rating: 9 }, { rating: 7 }, { rating: 8 }],
      labs: [],
      now: NOW,
    });
    expect(result.reviewer.score).not.toBe(result.community.score);
    expect(result.reviewer.status).toBe('rated');
    expect(result.community.status).toBe('rated');
    expect(result.labs.status).toBe('unrated');
  });

  test('overall blends channel scores by weight and rounds to one decimal', () => {
    const result = calculateSpudScore({
      categoryProfile: 'gpus',
      reviews: [
        review({ sourceId: 'a', reliability: 80, scorePct: 80 }),
        review({ sourceId: 'b', reliability: 80, scorePct: 80 }),
        review({ sourceId: 'c', reliability: 80, scorePct: 80 }),
      ],
      community: [],
      labs: [
        { key: 'performance', label: 'Raster performance', weight: 28, score: 80, verification: 'internal_verified' },
        { key: 'efficiency', label: 'Power efficiency', weight: 16, score: 40, verification: 'reproduced' },
      ],
      now: NOW,
    });
    // Reviewer channel 80.0 (rated); labs (80*28 + 40*16) / 44 = 65.4545 -> 65.5.
    // GPU channel weights 0.40 / 0.20 / 0.40; no community evidence.
    // Overall = (80*0.40 + 65.5*0.40) / 0.80 = 72.75 -> 72.8.
    expect(result.reviewer.score).toBe(80);
    expect(result.labs.score).toBe(65.5);
    expect(result.overall).toBe(72.8);
    expect(result.overallStatus).toBe('rated');
  });

  test('confidence follows the published point table and tiers', () => {
    const high = ratingConfidence({
      reviewerCount: 5,
      distinctSources: 5,
      averageReliability: 80,
      communityCount: 0,
      labsVerified: 0,
    });
    // 45 (review cap) + 25 (diversity cap) + 10 (reliability) = 80 -> high.
    expect(high.score).toBe(80);
    expect(high.tier).toBe('high');

    const low = ratingConfidence({
      reviewerCount: 1,
      distinctSources: 1,
      averageReliability: 50,
      communityCount: 0,
      labsVerified: 0,
    });
    expect(low.score).toBe(17);
    expect(low.tier).toBe('low');

    const moderate = ratingConfidence({
      reviewerCount: 3,
      distinctSources: 3,
      averageReliability: 60,
      communityCount: 1,
      labsVerified: 0,
    });
    // 27 + 24 + 5 + 2 = 58 -> moderate.
    expect(moderate.score).toBe(58);
    expect(moderate.tier).toBe('moderate');
    expect(moderate.reasons.join(' ')).toContain('Community sample is small');
  });

  test('an unknown category falls back to the default profile', () => {
    const result = calculateSpudScore({
      categoryProfile: 'not-a-category',
      reviews: [],
      community: [],
      labs: [],
      now: NOW,
    });
    expect(result.categoryProfile).toBe('default');
  });

  test('calculation is deterministic for the same inputs', () => {
    const input = {
      categoryProfile: 'mini-pcs',
      reviews: [review({ sourceId: 'a' }), review({ sourceId: 'b' }), review({ sourceId: 'c' })],
      community: [{ rating: 8 }],
      labs: [],
      now: NOW,
    };
    expect(calculateSpudScore(input).overall).toBe(calculateSpudScore(input).overall);
  });
});

describe('hype summary', () => {
  test('no claims means no verdict', () => {
    const summary = summariseHype([]);
    expect(summary.verdict).toContain('No marketing claims');
    expect(summary.gap).toBeNull();
  });

  test('unchecked claims keep confidence low', () => {
    const summary = summariseHype([
      { status: 'insufficient_evidence', measurable: false },
      { status: 'insufficient_evidence', measurable: true },
    ]);
    expect(summary.gap).toBeNull();
    expect(summary.confidence).toBe('low');
    expect(summary.evidenceCoverage).toBe(0);
  });

  test('contradicted claims are surfaced, not turned into an accusation', () => {
    const summary = summariseHype([
      { status: 'contradicted', measurable: true },
      { status: 'supported', measurable: true },
      { status: 'partially_supported', measurable: true },
    ]);
    expect(summary.verdict).toContain('contradicted');
    expect(summary.counts.contradicted).toBe(1);
  });
});
