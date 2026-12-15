/**
 * SpudScore integrity audit — read-only.
 *
 *   bun run scripts/audit-spudscore.ts
 *   bun run scripts/audit-spudscore.ts --json
 *   bun run scripts/audit-spudscore.ts --db .data/rottenpotato.db --out .data/spudscore-audit-070/audit.json
 *
 * Opens the SQLite file with `readonly: true` and never writes to it. For every
 * non-demo product it recalculates the SpudScore from stored evidence with the
 * published pure engine (`src/lib/spudscore.ts`), compares the result with the
 * stored product row and newest snapshot, and checks the evidence rows:
 *
 *   - review provenance (URL, source registry, publisher, date, excerpt)
 *   - score normalisation (raw / scale = score_pct)
 *   - duplicate reviews (normalised URL, source per product)
 *   - conflicts of interest, version mismatches and review age exclusions
 *   - rated / provisional / unrated thresholds and minimum evidence
 *   - newest score_verifications row for every scored product
 *   - snapshot history consistency and channel separation
 *   - Potato Labs results cannot enter a SpudScore unless verified/reproduced
 *
 * Exit code 0 when no hard failure is found, 1 otherwise. Warnings are recorded
 * but do not fail the audit.
 */

import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  METHODOLOGY_VERSION,
  calculateSpudScore,
  profileFor,
  type CommunityInput,
  type LabDimensionResult,
  type ReviewInput,
  type SpudScoreResult,
} from '../src/lib/spudscore';

const AUDIT_VERSION = 'spudscore-audit-1.0.0';

interface Args {
  db: string;
  json: boolean;
  out: string | null;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const value = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  return {
    db: value('--db') ?? process.env.DB_PATH ?? '.data/rottenpotato.db',
    json: argv.includes('--json'),
    out: value('--out') ?? null,
  };
}

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  category_slug: string;
  spudscore: number | null;
  score_status: string;
  score_confidence: string | null;
  score_updated_at: string | null;
  rating_status: string;
  is_demo: number;
}

interface ReviewRow {
  id: string;
  product_id: string;
  source_id: string | null;
  publisher: string | null;
  author: string | null;
  title: string | null;
  url: string | null;
  published_at: string | null;
  score_raw: number | null;
  score_scale: number | null;
  score_pct: number | null;
  excerpt: string | null;
  summary: string | null;
  verdict: string | null;
  version_note: string | null;
  coi_flag: number;
  status: string;
  is_demo: number;
  source_name: string | null;
  source_url: string | null;
  source_slug: string | null;
  reliability: number | null;
}

interface SourceRow {
  id: string;
  slug: string;
  name: string;
  url: string | null;
  reliability: number | null;
}

interface SnapshotRow {
  id: string;
  product_id: string;
  methodology_version: string;
  overall: number | null;
  reviewer: number | null;
  community: number | null;
  labs: number | null;
  overall_status: string;
  reviewer_status: string;
  community_status: string;
  labs_status: string;
  confidence: string | null;
  sample_size: number | null;
  details: string | null;
  computed_at: string;
}

interface VerificationRow {
  id: string;
  product_id: string;
  spudscore_before: number | null;
  spudscore_after: number | null;
  counted_count: number | null;
  accepted_count: number | null;
  coi_excluded: number | null;
  newest_review_date: string | null;
  verdict: string;
  computed_at: string;
}

interface CommunityRow {
  product_id: string;
  rating: number;
  status: string;
  created_at: string;
}

interface BenchmarkRow {
  product_id: string;
  test_key: string;
  test_label: string;
  value: number;
  verification: string;
}

interface CategoryRow {
  slug: string;
  scoring_profile: string | null;
}

interface AuditIssue {
  rule: string;
  detail: string;
  slug?: string;
  reviewId?: string;
}

interface ProductAudit {
  slug: string;
  name: string;
  category: string;
  stored: {
    score: number | null;
    status: string;
    confidence: string | null;
    updatedAt: string | null;
    ratingStatus: string;
  };
  recomputed: {
    score: number | null;
    status: string;
    confidence: string;
    reviewerStatus: string;
    reviewerScore: number | null;
    sampleSize: number;
    distinctSources: number;
    averageReliability: number;
    communityStatus: string;
    labsStatus: string;
    overallDriftIfRunNow: number | null;
    statusIfRunNow: string | null;
  };
  reviews: {
    accepted: number;
    withScore: number;
    counted: number;
    coiExcluded: number;
    versionExcluded: number;
    staleExcluded: number;
    newestDate: string | null;
  };
  snapshot: {
    present: boolean;
    latestMethodology: string | null;
    latestComputedAt: string | null;
    latestOverall: number | null;
    latestStatus: string | null;
    historyCount: number;
    matchesProduct: boolean | null;
  };
  verification: {
    newestVerdict: string | null;
    newestComputedAt: string | null;
    newestBefore: number | null;
    newestAfter: number | null;
  };
}

interface AuditReport {
  auditVersion: string;
  generatedAt: string;
  database: string;
  methodologyVersion: string;
  totals: {
    products: number;
    rated: number;
    provisional: number;
    unrated: number;
    acceptedReviews: number;
    reviewsWithScore: number;
    reviewsWithExcerpt: number;
    reviewsWithVerdict: number;
    scoredProducts: number;
    snapshots: number;
    snapshotVersions: Record<string, number>;
    verificationVerdicts: Record<string, number>;
    communityReviews: number;
    benchmarks: number;
    dimensionBenchmarks: number;
  };
  checks: {
    reproducibility: { checked: number; matched: number; mismatched: string[] };
    statuses: { checked: number; matched: number; mismatched: string[] };
    confidence: { checked: number; matched: number; mismatched: string[] };
    normalisation: { checked: number; consistent: number; inconsistent: string[] };
    provenance: { checked: number; complete: number; incomplete: string[] };
    duplicates: { duplicateUrls: number; duplicateSourcePerProduct: number };
    exclusions: { coiAccepted: number; coiExcludedFromScore: number; versionMismatchAccepted: number; staleAccepted: number };
    verifications: { scoredProducts: number; newestOk: number; newestNotOk: string[] };
    snapshots: { productsWithSnapshot: number; productsWithoutSnapshot: string[]; mismatched: string[] };
    labs: { dimensionBenchmarks: number; nonCountedBenchmarks: number; countedBenchmarks: number; productsWithCountedDims: number };
    sources: { duplicateNames: number; duplicateHosts: number };
  };
  products: ProductAudit[];
  reviewIssues: AuditIssue[];
  failures: AuditIssue[];
  warnings: AuditIssue[];
  verdict: 'pass' | 'fail';
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

export function normaliseReviewUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const path = url.pathname.replace(/\/+$/, '');
    return `${host}${path}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

function hostOf(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function monthsBetween(fromIso: string | null, to: Date): number | null {
  if (!fromIso) return null;
  const t = new Date(fromIso).getTime();
  if (Number.isNaN(t)) return null;
  return (to.getTime() - t) / (1000 * 60 * 60 * 24 * 30.44);
}

function round(value: number, places = 2): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function runAudit(databasePath: string): AuditReport {
  if (!existsSync(databasePath)) {
    throw new Error(`Database not found: ${databasePath}`);
  }
  const db = new Database(databasePath, { readonly: true });
  const all = <T>(sql: string, params: (string | number | null)[] = []): T[] =>
    db.query(sql).all(...params) as unknown as T[];
  const one = <T>(sql: string, params: (string | number | null)[] = []): T | null =>
    (db.query(sql).get(...params) as unknown as T | undefined) ?? null;

  const auditNow = new Date();
  const failures: AuditIssue[] = [];
  const warnings: AuditIssue[] = [];
  const reviewIssues: AuditIssue[] = [];
  const fail = (rule: string, detail: string, extra: Partial<AuditIssue> = {}) => failures.push({ rule, detail, ...extra });
  const warn = (rule: string, detail: string, extra: Partial<AuditIssue> = {}) => warnings.push({ rule, detail, ...extra });
  const reviewIssue = (rule: string, detail: string, extra: Partial<AuditIssue> = {}) => {
    reviewIssues.push({ rule, detail, ...extra });
    failures.push({ rule, detail, ...extra });
  };

  const products = all<ProductRow>(
    `SELECT id, slug, name, category_slug, spudscore, score_status, score_confidence, score_updated_at, rating_status, is_demo
       FROM products WHERE is_demo = 0 ORDER BY slug`,
  );
  const reviews = all<ReviewRow>(
    `SELECT r.id, r.product_id, r.source_id, r.publisher, r.author, r.title, r.url, r.published_at,
            r.score_raw, r.score_scale, r.score_pct, r.excerpt, r.summary, r.verdict, r.version_note, r.coi_flag, r.status, r.is_demo,
            s.name AS source_name, s.url AS source_url, s.slug AS source_slug, s.reliability AS reliability
       FROM reviews r LEFT JOIN sources s ON s.id = r.source_id
      WHERE r.is_demo = 0 ORDER BY r.product_id, r.publisher, r.published_at`,
  );
  const sources = all<SourceRow>('SELECT id, slug, name, url, reliability FROM sources');
  const categories = all<CategoryRow>('SELECT slug, scoring_profile FROM categories');
  const community = all<CommunityRow>(
    'SELECT product_id, rating, status, created_at FROM community_reviews WHERE is_demo = 0',
  );
  const benchmarks = all<BenchmarkRow>(
    'SELECT product_id, test_key, test_label, value, verification FROM benchmarks WHERE is_demo = 0',
  );
  const snapshots = all<SnapshotRow>(
    `SELECT s.id, s.product_id, s.methodology_version, s.overall, s.reviewer, s.community, s.labs,
            s.overall_status, s.reviewer_status, s.community_status, s.labs_status, s.confidence,
            s.sample_size, s.details, s.computed_at
       FROM score_snapshots s JOIN products p ON p.id = s.product_id
      WHERE s.is_demo = 0 AND p.is_demo = 0
      ORDER BY s.product_id, s.computed_at ASC`,
  );
  const verifications = all<VerificationRow>(
    `SELECT v.id, v.product_id, v.spudscore_before, v.spudscore_after, v.counted_count, v.accepted_count,
            v.coi_excluded, v.newest_review_date, v.verdict, v.computed_at
       FROM score_verifications v JOIN products p ON p.id = v.product_id
      WHERE p.is_demo = 0 ORDER BY v.product_id, v.computed_at ASC`,
  );
  db.close();

  const categoryProfile = new Map(categories.map((c) => [c.slug, c.scoring_profile ?? c.slug]));
  const reviewsByProduct = new Map<string, ReviewRow[]>();
  for (const review of reviews) {
    const list = reviewsByProduct.get(review.product_id) ?? [];
    list.push(review);
    reviewsByProduct.set(review.product_id, list);
  }
  const communityByProduct = new Map<string, CommunityRow[]>();
  for (const row of community) {
    const list = communityByProduct.get(row.product_id) ?? [];
    list.push(row);
    communityByProduct.set(row.product_id, list);
  }
  const dimBenchmarks = benchmarks.filter((b) => b.test_key.startsWith('dim:'));
  const dimsByProduct = new Map<string, BenchmarkRow[]>();
  for (const row of dimBenchmarks) {
    const list = dimsByProduct.get(row.product_id) ?? [];
    list.push(row);
    dimsByProduct.set(row.product_id, list);
  }
  const snapshotsByProduct = new Map<string, SnapshotRow[]>();
  for (const row of snapshots) {
    const list = snapshotsByProduct.get(row.product_id) ?? [];
    list.push(row);
    snapshotsByProduct.set(row.product_id, list);
  }
  const verificationsByProduct = new Map<string, VerificationRow[]>();
  for (const row of verifications) {
    const list = verificationsByProduct.get(row.product_id) ?? [];
    list.push(row);
    verificationsByProduct.set(row.product_id, list);
  }

  const productAudits: ProductAudit[] = [];
  const reproducibilityMismatched: string[] = [];
  const statusMismatched: string[] = [];
  const confidenceMismatched: string[] = [];
  const snapshotMismatched: string[] = [];
  const productsWithoutSnapshot: string[] = [];
  const newestVerificationNotOk: string[] = [];
  let reproducibilityChecked = 0;
  let reproducibilityMatched = 0;
  let statusChecked = 0;
  let statusMatched = 0;
  let confidenceChecked = 0;
  let confidenceMatched = 0;

  let coiAccepted = 0;
  let coiExcludedFromScore = 0;
  let versionMismatchAccepted = 0;
  let staleAccepted = 0;

  const productBySlug = new Map(products.map((p) => [p.slug, p]));

  // -------------------------------------------------------------------------
  // Review provenance, normalisation and duplicate checks
  // -------------------------------------------------------------------------
  const normalisationInconsistent: string[] = [];
  const provenanceIncomplete: string[] = [];
  let normalisationChecked = 0;
  let normalisationConsistent = 0;
  let provenanceChecked = 0;
  let provenanceComplete = 0;

  const acceptedReviews = reviews.filter((r) => r.status === 'accepted');
  const urlGroups = new Map<string, ReviewRow[]>();
  for (const review of reviews) {
    const product = products.find((p) => p.id === review.product_id);
    const slug = product?.slug ?? review.product_id;
    const label = `${slug} / ${str(review.publisher)}`;
    const issuesBefore = reviewIssues.length;

    // URL and provenance.
    provenanceChecked += 1;
    const url = str(review.url).trim();
    if (url === '') {
      reviewIssue('review.missing_url', `${label}: accepted review has no source URL.`, { slug, reviewId: review.id });
    } else {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') {
          warn('review.not_https', `${label}: review URL is not https (${parsed.protocol}).`, { slug, reviewId: review.id });
        }
        const reviewHost = hostOf(url);
        const sourceHost = hostOf(review.source_url);
        if (reviewHost && sourceHost && reviewHost !== sourceHost && !reviewHost.endsWith(`.${sourceHost}`) && !sourceHost.endsWith(`.${reviewHost}`)) {
          warn(
            'review.host_mismatch',
            `${label}: review URL host ${reviewHost} does not match the source registry host ${sourceHost}.`,
            { slug, reviewId: review.id },
          );
        }
        const normalised = normaliseReviewUrl(url);
        const key = `${review.product_id}::${normalised}`;
        const group = urlGroups.get(key) ?? [];
        group.push(review);
        urlGroups.set(key, group);
      } catch {
        reviewIssue('review.invalid_url', `${label}: review URL is not a valid URL (${url}).`, { slug, reviewId: review.id });
      }
    }
    if (!review.source_id || !review.source_name) {
      reviewIssue('review.missing_source', `${label}: review has no matching row in the source registry.`, { slug, reviewId: review.id });
    } else if (str(review.publisher).trim().toLowerCase() !== str(review.source_name).trim().toLowerCase()) {
      warn(
        'review.publisher_mismatch',
        `${label}: review publisher "${str(review.publisher)}" differs from source registry name "${str(review.source_name)}".`,
        { slug, reviewId: review.id },
      );
    }
    // A review needs some stored context for a reader: a short excerpt, a
    // verdict summary, a named author or the article title. Hand-curated
    // evidence stores verdict/author; harvested evidence stores excerpt.
    const contextFields = [review.excerpt, review.summary, review.verdict, review.author, review.title];
    if (!contextFields.some((field) => str(field).trim() !== '')) {
      warn('review.missing_context', `${label}: review has no excerpt, verdict, author or title stored.`, { slug, reviewId: review.id });
    }
    if (str(review.title).trim() === '') {
      warn('review.missing_title', `${label}: review has no title recorded.`, { slug, reviewId: review.id });
    }

    // Date checks.
    const published = str(review.published_at).trim();
    if (published === '') {
      reviewIssue('review.missing_date', `${label}: review has no publication date.`, { slug, reviewId: review.id });
    } else {
      const parsed = new Date(published);
      if (Number.isNaN(parsed.getTime())) {
        reviewIssue('review.invalid_date', `${label}: review date is invalid (${published}).`, { slug, reviewId: review.id });
      } else {
        if (parsed.getTime() > auditNow.getTime() + 24 * 60 * 60 * 1000) {
          reviewIssue('review.future_date', `${label}: review date ${published} is in the future.`, { slug, reviewId: review.id });
        }
        if (parsed.getUTCFullYear() < 2000) {
          reviewIssue('review.implausible_date', `${label}: review date ${published} is before 2000.`, { slug, reviewId: review.id });
        }
        const age = monthsBetween(published, auditNow);
        if (age !== null && age > 48) staleAccepted += 1;
      }
    }

    // Score normalisation.
    if (review.score_pct !== null || review.score_raw !== null || review.score_scale !== null) {
      normalisationChecked += 1;
      const raw = num(review.score_raw);
      const scale = num(review.score_scale);
      const pct = num(review.score_pct);
      let consistent = true;
      if (pct === null || raw === null || scale === null || scale <= 0) {
        consistent = false;
        reviewIssue(
          'review.score_incomplete',
          `${label}: raw score, scale and normalised score must all be present (raw=${String(review.score_raw)}, scale=${String(review.score_scale)}, pct=${String(review.score_pct)}).`,
          { slug, reviewId: review.id },
        );
      } else {
        if (raw < 0 || raw > scale + 1e-9) {
          consistent = false;
          reviewIssue('review.score_out_of_scale', `${label}: raw score ${raw} exceeds scale ${scale}.`, { slug, reviewId: review.id });
        }
        if (pct < 0 || pct > 100) {
          consistent = false;
          reviewIssue('review.score_pct_range', `${label}: normalised score ${pct} is outside 0-100.`, { slug, reviewId: review.id });
        }
        const expected = (raw / scale) * 100;
        if (Math.abs(expected - pct) > 0.51) {
          consistent = false;
          reviewIssue(
            'review.score_normalisation',
            `${label}: ${raw}/${scale} normalises to ${round(expected, 2)}, but score_pct is ${pct}.`,
            { slug, reviewId: review.id },
          );
        }
      }
      if (consistent) normalisationConsistent += 1;
      else normalisationInconsistent.push(label);
    }

    if (Number(review.coi_flag) === 1) coiAccepted += 1;
    if (/different version|previous version/i.test(str(review.version_note))) versionMismatchAccepted += 1;

    if (reviewIssues.length === issuesBefore) provenanceComplete += 1;
    else provenanceIncomplete.push(label);
  }

  for (const [key, group] of urlGroups) {
    if (group.length > 1) {
      const [, slug] = key.split('::');
      fail('review.duplicate_url', `${slug}: ${group.length} accepted reviews share the same normalised URL (${group[0]?.url ?? ''}).`, {
        reviewId: group[0]?.id,
      });
    }
  }

  // Same source counted twice for one product would be collapsed by the engine;
  // flag it as a warning because it usually means a data-entry duplicate.
  for (const product of products) {
    const list = (reviewsByProduct.get(product.id) ?? []).filter((r) => r.status === 'accepted');
    const bySource = new Map<string, number>();
    for (const review of list) {
      const key = review.source_id ?? `missing:${review.id}`;
      bySource.set(key, (bySource.get(key) ?? 0) + 1);
    }
    for (const [sourceId, count] of bySource) {
      if (count > 1) {
        warn('review.multiple_per_source', `${product.slug}: ${count} accepted reviews share source_id ${sourceId}; the engine keeps only the newest.`, {
          slug: product.slug,
        });
      }
    }
  }

  // Source registry checks. Duplicate publisher names or hosts only threaten
  // review independence when both rows are counted reviewer sources, so the
  // duplicate check is restricted to sources that carry an accepted review.
  const reviewerSourceIds = new Set(
    reviews.filter((r) => r.status === 'accepted' && r.source_id).map((r) => String(r.source_id)),
  );
  const sourceNameCounts = new Map<string, number>();
  const sourceHostCounts = new Map<string, number>();
  let sourcesWithBadReliability = 0;
  for (const source of sources) {
    if (!reviewerSourceIds.has(source.id)) continue;
    const name = source.name.trim().toLowerCase();
    sourceNameCounts.set(name, (sourceNameCounts.get(name) ?? 0) + 1);
    const host = hostOf(source.url);
    if (host) sourceHostCounts.set(host, (sourceHostCounts.get(host) ?? 0) + 1);
    const rel = num(source.reliability);
    if (rel === null || rel < 0 || rel > 100) {
      sourcesWithBadReliability += 1;
      fail('source.bad_reliability', `Source ${source.slug} has reliability ${String(source.reliability)} outside 0-100.`);
    }
  }
  const duplicateNames = [...sourceNameCounts.values()].filter((c) => c > 1).length;
  const duplicateHosts = [...sourceHostCounts.values()].filter((c) => c > 1).length;
  if (duplicateNames > 0) fail('source.duplicate_names', `${duplicateNames} reviewer publisher name(s) appear on more than one source row.`);
  if (duplicateHosts > 0) fail('source.duplicate_hosts', `${duplicateHosts} reviewer host(s) appear on more than one source row.`);
  if (sourcesWithBadReliability > 0) {
    fail('source.bad_reliability_count', `${sourcesWithBadReliability} source row(s) have an invalid reliability value.`);
  }

  // -------------------------------------------------------------------------
  // Per-product recalculation and consistency checks
  // -------------------------------------------------------------------------
  const scoredProducts = products.filter((p) => p.spudscore !== null || p.score_status !== 'unrated');

  for (const product of products) {
    const productReviews = reviewsByProduct.get(product.id) ?? [];
    const productCommunity = communityByProduct.get(product.id) ?? [];
    const productDims = dimsByProduct.get(product.id) ?? [];

    const reviewInputs: ReviewInput[] = productReviews.map((row) => {
      const versionNote = str(row.version_note).toLowerCase();
      const mismatch = versionNote.includes('different version') || versionNote.includes('previous version');
      return {
        sourceId: row.source_id ?? 'unknown',
        publisher: row.publisher ?? undefined,
        scorePct: row.score_pct,
        publishedAt: row.published_at,
        reliability: num(row.reliability) ?? 0,
        conflictOfInterest: Number(row.coi_flag) === 1,
        versionMatch: !mismatch,
        status: row.status === 'accepted' ? 'accepted' : row.status === 'pending' ? 'pending' : 'rejected',
      };
    });
    const communityInputs: CommunityInput[] = productCommunity.map((row) => ({
      rating: row.rating,
      createdAt: row.created_at,
      approved: row.status === 'approved',
    }));

    const profileSlug = categoryProfile.get(product.category_slug) ?? 'default';
    const profile = profileFor(profileSlug);
    const dimensionWeights = new Map(profile.dimensions.map((d) => [d.key, d]));
    const labInputs: LabDimensionResult[] = productDims.map((row) => {
      const key = row.test_key.replace('dim:', '');
      const known = dimensionWeights.get(key);
      return {
        key,
        label: known?.label ?? row.test_label,
        weight: known?.weight ?? 1,
        score: row.value,
        verification: row.verification as LabDimensionResult['verification'],
      };
    });

    const scoreTime = product.score_updated_at ? new Date(product.score_updated_at) : auditNow;
    const recomputed: SpudScoreResult = calculateSpudScore({
      categoryProfile: product.category_slug,
      reviews: reviewInputs,
      community: communityInputs,
      labs: labInputs,
      now: Number.isNaN(scoreTime.getTime()) ? auditNow : scoreTime,
    });
    const recomputedNow: SpudScoreResult = calculateSpudScore({
      categoryProfile: product.category_slug,
      reviews: reviewInputs,
      community: communityInputs,
      labs: labInputs,
      now: auditNow,
    });

    // Reproducibility of stored value.
    reproducibilityChecked += 1;
    const storedScore = num(product.spudscore);
    const scoreMatches =
      (storedScore === null && recomputed.overall === null) ||
      (storedScore !== null && recomputed.overall !== null && Math.abs(storedScore - recomputed.overall) <= 0.05);
    if (scoreMatches) reproducibilityMatched += 1;
    else {
      reproducibilityMismatched.push(product.slug);
      fail(
        'score.value_mismatch',
        `${product.slug}: stored SpudScore ${String(storedScore)} does not match a fresh recalculation (${String(recomputed.overall)}).`,
        { slug: product.slug },
      );
    }

    statusChecked += 1;
    const statusMatches = product.score_status === recomputed.overallStatus;
    if (statusMatches) statusMatched += 1;
    else {
      statusMismatched.push(product.slug);
      fail(
        'score.status_mismatch',
        `${product.slug}: stored status "${product.score_status}" does not match recomputed "${recomputed.overallStatus}".`,
        { slug: product.slug },
      );
    }

    confidenceChecked += 1;
    const confidenceMatches = (product.score_confidence ?? '') === recomputed.confidence.tier;
    if (confidenceMatches) confidenceMatched += 1;
    else {
      confidenceMismatched.push(product.slug);
      fail(
        'score.confidence_mismatch',
        `${product.slug}: stored confidence "${String(product.score_confidence)}" does not match recomputed "${recomputed.confidence.tier}".`,
        { slug: product.slug },
      );
    }

    if (product.rating_status !== product.score_status) {
      warn(
        'score.rating_status_mismatch',
        `${product.slug}: rating_status "${product.rating_status}" differs from score_status "${product.score_status}".`,
        { slug: product.slug },
      );
    }

    // Evidence counts.
    const accepted = productReviews.filter((r) => r.status === 'accepted');
    const withScore = accepted.filter((r) => r.score_pct !== null);
    const counted = recomputed.reviewer.sampleSize;
    const coiForProduct = accepted.filter((r) => Number(r.coi_flag) === 1).length;
    const versionExcluded = recomputed.reviewer.excluded.filter((e) => e.reason.includes('different product version')).length;
    const coiExcluded = recomputed.reviewer.excluded.filter((e) => e.reason.includes('conflict of interest')).length;
    const staleExcluded = recomputed.reviewer.excluded.filter((e) => e.reason.includes('month window')).length;
    if (coiForProduct > 0) coiExcludedFromScore += coiExcluded;

    // Excluded checks: coi and version mismatch reviews must not be counted.
    for (const row of accepted) {
      const countedThis = recomputed.reviewer.included.some((i) => i.sourceId === (row.source_id ?? 'unknown'));
      if (Number(row.coi_flag) === 1 && countedThis) {
        // A different review from the same source could be the counted one;
        // only flag if this is the only accepted review for that source.
        const sameSource = accepted.filter((r) => r.source_id === row.source_id);
        if (sameSource.length === 1) {
          fail('review.coi_counted', `${product.slug}: review ${row.id} has coi_flag=1 but its source is counted.`, {
            slug: product.slug,
            reviewId: row.id,
          });
        }
      }
      if (/different version|previous version/i.test(str(row.version_note))) {
        if (countedThis && accepted.filter((r) => r.source_id === row.source_id).length === 1) {
          fail('review.version_mismatch_counted', `${product.slug}: review ${row.id} covers a different version but its source is counted.`, {
            slug: product.slug,
            reviewId: row.id,
          });
        }
      }
    }
    if (counted > 0 && counted !== recomputed.reviewer.included.length) {
      fail('score.sample_size_inconsistent', `${product.slug}: reviewer sampleSize ${counted} differs from included rows ${recomputed.reviewer.included.length}.`, {
        slug: product.slug,
      });
    }
    // Minimum evidence and status consistency.
    if (recomputed.overall !== null && recomputed.reviewer.status === 'unrated' && recomputed.community.status === 'unrated' && recomputed.labs.status === 'unrated') {
      fail('score.score_without_channel', `${product.slug}: an overall score exists although no channel is rated or provisional.`, {
        slug: product.slug,
      });
    }
    if (recomputed.reviewer.status === 'rated') {
      if (recomputed.reviewer.sampleSize < 3 || recomputed.reviewer.distinctSources < 3 || recomputed.reviewer.averageReliability < 55) {
        fail('score.rated_threshold', `${product.slug}: reviewer channel marked rated below the published thresholds.`, { slug: product.slug });
      }
    }
    if (recomputed.overallStatus === 'rated') {
      const reviewerLed =
        recomputed.reviewer.status === 'rated' &&
        recomputed.reviewer.distinctSources >= 3 &&
        recomputed.reviewer.averageReliability >= 65;
      const twoChannels = recomputed.reviewer.status === 'rated' && [recomputed.community, recomputed.labs].some((c) => c.score !== null);
      if (!reviewerLed && !twoChannels) {
        fail('score.rated_without_basis', `${product.slug}: overall marked rated without a rated reviewer channel and second channel or reviewer-led basis.`, {
          slug: product.slug,
        });
      }
    }
    if (storedScore !== null && counted === 0 && recomputed.community.score === null && recomputed.labs.score === null) {
      fail('score.number_without_evidence', `${product.slug}: a number is shown with zero counted reviews and no other channel.`, {
        slug: product.slug,
      });
    }

    // Snapshot consistency.
    const history = snapshotsByProduct.get(product.id) ?? [];
    const latest = history.length > 0 ? history[history.length - 1] : undefined;
    let snapshotMatches: boolean | null = null;
    if (!latest) {
      productsWithoutSnapshot.push(product.slug);
    } else {
      const latestOverall = num(latest.overall);
      snapshotMatches =
        (latestOverall === null && recomputed.overall === null) ||
        (latestOverall !== null && recomputed.overall !== null && Math.abs(latestOverall - recomputed.overall) <= 0.05);
      const productOverAllMatches =
        (storedScore === null && latestOverall === null) ||
        (storedScore !== null && latestOverall !== null && Math.abs(storedScore - latestOverall) <= 0.05);
      const statusMatch = latest.overall_status === product.score_status && latest.overall_status === recomputed.overallStatus;
      const confidenceMatch = (latest.confidence ?? '') === (product.score_confidence ?? '');
      const sampleMatch = Number(latest.sample_size ?? 0) === counted;
      let detailsOk = false;
      if (latest.details) {
        try {
          const parsed = JSON.parse(latest.details) as {
            reviewer?: { included?: unknown[]; excluded?: unknown[] };
            confidence?: { tier?: string };
          };
          detailsOk =
            Array.isArray(parsed.reviewer?.included) &&
            Array.isArray(parsed.reviewer?.excluded) &&
            parsed.reviewer.included.length === counted &&
            typeof parsed.confidence?.tier === 'string';
        } catch {
          detailsOk = false;
        }
      }
      if (!snapshotMatches || !productOverAllMatches || !statusMatch || !confidenceMatch || !sampleMatch || !detailsOk) {
        snapshotMismatched.push(product.slug);
        fail(
          'snapshot.latest_mismatch',
          `${product.slug}: the newest snapshot does not match the product row or the recalculation (score=${String(latestOverall)}/${String(recomputed.overall)}, status=${latest.overall_status}/${product.score_status}, confidence=${String(latest.confidence)}/${String(product.score_confidence)}, sample=${String(latest.sample_size)}/${counted}, details=${detailsOk}).`,
          { slug: product.slug },
        );
      }
      if (scoredProducts.some((p) => p.id === product.id) && latest.methodology_version !== METHODOLOGY_VERSION) {
        warn(
          'snapshot.version',
          `${product.slug}: newest snapshot methodology ${latest.methodology_version} differs from current ${METHODOLOGY_VERSION}.`,
          { slug: product.slug },
        );
      }
    }

    // Newest score verification (scored products).
    const verificationHistory = verificationsByProduct.get(product.id) ?? [];
    const newestVerification = verificationHistory.length > 0 ? verificationHistory[verificationHistory.length - 1] : undefined;
    const isScored = storedScore !== null || product.score_status !== 'unrated';
    if (isScored) {
      if (!newestVerification) {
        newestVerificationNotOk.push(product.slug);
        fail('verification.missing', `${product.slug}: no score verification row exists.`, { slug: product.slug });
      } else {
        const after = num(newestVerification.spudscore_after);
        const afterMatches = recomputed.overall === null ? after === null : after !== null && Math.abs(after - recomputed.overall) <= 0.05;
        if (newestVerification.verdict !== 'ok' || !afterMatches) {
          newestVerificationNotOk.push(product.slug);
          fail(
            'verification.not_ok',
            `${product.slug}: newest verification verdict is "${newestVerification.verdict}" (before=${String(newestVerification.spudscore_before)}, after=${String(newestVerification.spudscore_after)}).`,
            { slug: product.slug },
          );
        }
      }
    }

    // Review counts for the report.
    const dates = accepted
      .map((r) => str(r.published_at))
      .filter((d) => d !== '')
      .sort();
    productAudits.push({
      slug: product.slug,
      name: product.name,
      category: product.category_slug,
      stored: {
        score: storedScore,
        status: product.score_status,
        confidence: product.score_confidence,
        updatedAt: product.score_updated_at,
        ratingStatus: product.rating_status,
      },
      recomputed: {
        score: recomputed.overall,
        status: recomputed.overallStatus,
        confidence: recomputed.confidence.tier,
        reviewerStatus: recomputed.reviewer.status,
        reviewerScore: recomputed.reviewer.score,
        sampleSize: recomputed.reviewer.sampleSize,
        distinctSources: recomputed.reviewer.distinctSources,
        averageReliability: recomputed.reviewer.averageReliability,
        communityStatus: recomputed.community.status,
        labsStatus: recomputed.labs.status,
        overallDriftIfRunNow:
          recomputedNow.overall === null && recomputed.overall === null
            ? 0
            : recomputedNow.overall !== null && recomputed.overall !== null
              ? round(recomputedNow.overall - recomputed.overall, 2)
              : null,
        statusIfRunNow: recomputedNow.overallStatus,
      },
      reviews: {
        accepted: accepted.length,
        withScore: withScore.length,
        counted,
        coiExcluded: coiExcluded,
        versionExcluded,
        staleExcluded,
        newestDate: dates.length > 0 ? (dates[dates.length - 1] as string) : null,
      },
      snapshot: {
        present: Boolean(latest),
        latestMethodology: latest?.methodology_version ?? null,
        latestComputedAt: latest?.computed_at ?? null,
        latestOverall: latest ? num(latest.overall) : null,
        latestStatus: latest?.overall_status ?? null,
        historyCount: history.length,
        matchesProduct: snapshotMatches,
      },
      verification: {
        newestVerdict: newestVerification?.verdict ?? null,
        newestComputedAt: newestVerification?.computed_at ?? null,
        newestBefore: newestVerification ? num(newestVerification.spudscore_before) : null,
        newestAfter: newestVerification ? num(newestVerification.spudscore_after) : null,
      },
    });
  }

  // Snapshots for products that have no snapshot yet (e.g. newly added unrated
  // catalogue entries) are informational, not an integrity failure.
  if (productsWithoutSnapshot.length > 0) {
    const unratedWithout = productsWithoutSnapshot.filter((slug) => {
      const product = productBySlug.get(slug);
      return product && product.spudscore === null && product.score_status === 'unrated';
    });
    if (unratedWithout.length > 0) {
      warn(
        'snapshot.not_yet_computed',
        `${unratedWithout.length} unrated product(s) have no score snapshot yet: ${unratedWithout.join(', ')}.`,
      );
    }
    const unexpected = productsWithoutSnapshot.filter((slug) => !unratedWithout.includes(slug));
    for (const slug of unexpected) {
      fail('snapshot.missing', `${slug}: product has a score or non-unrated status but no score snapshot.`, { slug });
    }
  }

  // Labs separation.
  const nonCounted = ['third_party_reported', 'preliminary', 'failed'];
  const nonCountedBenchmarks = benchmarks.filter((b) => nonCounted.includes(b.verification)).length;
  const countedBenchmarks = benchmarks.filter((b) => b.verification === 'internal_verified' || b.verification === 'reproduced').length;
  if (dimBenchmarks.length > 0) {
    const countedDims = dimBenchmarks.filter((b) => b.verification === 'internal_verified' || b.verification === 'reproduced');
    if (countedDims.length > 0) {
      warn('labs.counted_dimensions', `${countedDims.length} lab dimension benchmark(s) are verified and may enter a SpudScore.`);
    }
  }
  const productsWithCountedDims = new Set(
    dimBenchmarks
      .filter((b) => b.verification === 'internal_verified' || b.verification === 'reproduced')
      .map((b) => b.product_id),
  ).size;
  for (const audit of productAudits) {
    if (audit.recomputed.labsStatus === 'rated' && !productsWithCountedDims) {
      fail('labs.rated_without_dimensions', `${audit.slug}: labs channel is rated without verified dimension results.`, { slug: audit.slug });
    }
  }

  // The new CyberGeek Nano L1 record must be unrated with no invented score.
  const cybergeek = productBySlug.get('cybergeek-nano-l1');
  if (cybergeek) {
    if (cybergeek.spudscore !== null || cybergeek.score_status !== 'unrated') {
      fail(
        'product.new_unrated_has_score',
        `cybergeek-nano-l1 must remain unrated until independent reviews exist (status=${cybergeek.score_status}, score=${String(cybergeek.spudscore)}).`,
        { slug: 'cybergeek-nano-l1' },
      );
    }
    const cgAudit = productAudits.find((a) => a.slug === 'cybergeek-nano-l1');
    if (cgAudit && cgAudit.reviews.counted > 0) {
      fail('product.new_unrated_counted_reviews', 'cybergeek-nano-l1 is unrated but has counted reviews.', { slug: 'cybergeek-nano-l1' });
    }
  }

  const snapshotVersionCounts: Record<string, number> = {};
  for (const row of snapshots) {
    snapshotVersionCounts[row.methodology_version] = (snapshotVersionCounts[row.methodology_version] ?? 0) + 1;
  }
  const verificationVerdictCounts: Record<string, number> = {};
  for (const row of verifications) {
    verificationVerdictCounts[row.verdict] = (verificationVerdictCounts[row.verdict] ?? 0) + 1;
  }

  const totals = {
    products: products.length,
    rated: products.filter((p) => p.score_status === 'rated').length,
    provisional: products.filter((p) => p.score_status === 'provisional').length,
    unrated: products.filter((p) => p.score_status === 'unrated').length,
    acceptedReviews: acceptedReviews.length,
    reviewsWithScore: acceptedReviews.filter((r) => r.score_pct !== null).length,
    reviewsWithExcerpt: acceptedReviews.filter((r) => str(r.excerpt).trim() !== '').length,
    reviewsWithVerdict: acceptedReviews.filter((r) => str(r.verdict).trim() !== '').length,
    scoredProducts: scoredProducts.length,
    snapshots: snapshots.length,
    snapshotVersions: snapshotVersionCounts,
    verificationVerdicts: verificationVerdictCounts,
    communityReviews: community.length,
    benchmarks: benchmarks.length,
    dimensionBenchmarks: dimBenchmarks.length,
  };

  const report: AuditReport = {
    auditVersion: AUDIT_VERSION,
    generatedAt: auditNow.toISOString(),
    database: databasePath,
    methodologyVersion: METHODOLOGY_VERSION,
    totals,
    checks: {
      reproducibility: {
        checked: reproducibilityChecked,
        matched: reproducibilityMatched,
        mismatched: reproducibilityMismatched,
      },
      statuses: { checked: statusChecked, matched: statusMatched, mismatched: statusMismatched },
      confidence: { checked: confidenceChecked, matched: confidenceMatched, mismatched: confidenceMismatched },
      normalisation: {
        checked: normalisationChecked,
        consistent: normalisationConsistent,
        inconsistent: normalisationInconsistent,
      },
      provenance: {
        checked: provenanceChecked,
        complete: provenanceComplete,
        incomplete: provenanceIncomplete,
      },
      duplicates: {
        duplicateUrls: [...urlGroups.values()].filter((g) => g.length > 1).length,
        duplicateSourcePerProduct: warnings.filter((w) => w.rule === 'review.multiple_per_source').length,
      },
      exclusions: {
        coiAccepted,
        coiExcludedFromScore,
        versionMismatchAccepted,
        staleAccepted,
      },
      verifications: {
        scoredProducts: scoredProducts.length,
        newestOk: scoredProducts.length - newestVerificationNotOk.length,
        newestNotOk: newestVerificationNotOk,
      },
      snapshots: {
        productsWithSnapshot: products.length - productsWithoutSnapshot.length,
        productsWithoutSnapshot,
        mismatched: snapshotMismatched,
      },
      labs: {
        dimensionBenchmarks: dimBenchmarks.length,
        nonCountedBenchmarks,
        countedBenchmarks,
        productsWithCountedDims,
      },
      sources: { duplicateNames, duplicateHosts },
    },
    products: productAudits,
    reviewIssues,
    failures,
    warnings,
    verdict: failures.length === 0 ? 'pass' : 'fail',
  };
  return report;
}

function printReport(report: AuditReport): void {
  const scored = report.products.filter((p) => p.stored.score !== null || p.stored.status !== 'unrated');
  console.log(`\nSpudScore integrity audit (${report.auditVersion}) · ${report.generatedAt}`);
  console.log(`Database: ${report.database} (opened read-only) · methodology ${report.methodologyVersion}`);
  console.log(
    `Products: ${report.totals.products} (${report.totals.rated} rated, ${report.totals.provisional} provisional, ${report.totals.unrated} unrated) · accepted reviews ${report.totals.acceptedReviews} (${report.totals.reviewsWithScore} with a score) · scored products ${report.totals.scoredProducts}`,
  );
  console.log(`Snapshots: ${report.totals.snapshots} ${JSON.stringify(report.totals.snapshotVersions)} · verification rows ${JSON.stringify(report.totals.verificationVerdicts)}`);
  console.log(`Benchmarks on file: ${report.totals.benchmarks} (dimension results: ${report.totals.dimensionBenchmarks}) · community ratings: ${report.totals.communityReviews}`);
  console.log(
    `Reproducibility: ${report.checks.reproducibility.matched}/${report.checks.reproducibility.checked} match · statuses ${report.checks.statuses.matched}/${report.checks.statuses.checked} · confidence ${report.checks.confidence.matched}/${report.checks.confidence.checked}`,
  );
  console.log(
    `Reviews: normalisation ${report.checks.normalisation.consistent}/${report.checks.normalisation.checked} consistent · provenance complete ${report.checks.provenance.complete}/${report.checks.provenance.checked} · duplicate URLs ${report.checks.duplicates.duplicateUrls} · COI excluded ${report.checks.exclusions.coiExcludedFromScore}/${report.checks.exclusions.coiAccepted} · version-mismatch ${report.checks.exclusions.versionMismatchAccepted} · outside window ${report.checks.exclusions.staleAccepted}`,
  );
  console.log(`Newest verification ok: ${report.checks.verifications.newestOk}/${report.checks.verifications.scoredProducts}`);
  console.log(`Snapshots present: ${report.checks.snapshots.productsWithSnapshot}/${report.totals.products} (without: ${report.checks.snapshots.productsWithoutSnapshot.join(', ') || 'none'})`);

  console.log(`\n${'PRODUCT'.padEnd(32)} ${'SCORE'.padEnd(7)} ${'STATUS'.padEnd(12)} ${'CONF'.padEnd(9)} ${'COUNTED'.padEnd(8)} ${'SOURCES'.padEnd(8)} ${'REL'.padEnd(6)} VERIFICATION`);
  for (const p of scored) {
    console.log(
      [
        p.slug.padEnd(32),
        (p.stored.score === null ? '—' : p.stored.score.toFixed(1)).padEnd(7),
        p.stored.status.padEnd(12),
        (p.stored.confidence ?? '—').padEnd(9),
        String(p.reviews.counted).padEnd(8),
        String(p.recomputed.distinctSources).padEnd(8),
        p.recomputed.averageReliability.toFixed(1).padEnd(6),
        p.verification.newestVerdict ?? 'none',
      ].join(' '),
    );
  }

  const withReviews = report.products.filter((p) => p.stored.status === 'unrated' && p.reviews.accepted > 0);
  console.log('\nUnrated products with reviews on file:');
  for (const p of withReviews) {
    console.log(
      `  ${p.slug}: ${p.reviews.accepted} accepted, ${p.reviews.counted} counted, ${p.reviews.staleExcluded} outside window, ${p.reviews.versionExcluded} version mismatch, ${p.reviews.coiExcluded} COI — status ${p.recomputed.status}`,
    );
  }

  console.log(`\nFailures: ${report.failures.length}`);
  for (const failure of report.failures) console.log(`  [FAIL] ${failure.rule}: ${failure.detail}`);
  console.log(`Warnings: ${report.warnings.length}`);
  for (const warning of report.warnings) console.log(`  [WARN] ${warning.rule}: ${warning.detail}`);
  console.log(`Verdict: ${report.verdict.toUpperCase()}`);
}

const args = parseArgs();
try {
  const report = runAudit(args.db);
  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`);
    if (!args.json) console.log(`\nJSON report written to ${args.out}`);
  }
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report);
  }
  process.exit(report.failures.length === 0 ? 0 : 1);
} catch (error) {
  console.error(`SpudScore audit could not run: ${(error as Error).message}`);
  process.exit(2);
}
