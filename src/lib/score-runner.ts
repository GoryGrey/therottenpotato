import type { D1Database } from './d1';
import { all, exec, one, parseJson, nowIso } from './db';
import {
  calculateSpudScore,
  type CommunityInput,
  type LabDimensionResult,
  type ReviewInput,
  type SpudScoreResult,
} from './spudscore';

/**
 * Recalculates a product's SpudScore from stored evidence and records a
 * versioned snapshot. This is the only place that writes scores.
 *
 * Potato Labs dimension results are stored as benchmarks with a test_key of
 * the form `dim:<dimension>` and a value on a 0-100 scale. Third-party and
 * preliminary results are stored too, but the scoring engine excludes them.
 */

interface ProductScoreRow {
  id: string;
  category_slug: string;
  is_demo: number;
}

export async function recalculateProductScore(
  db: D1Database,
  productId: string,
): Promise<SpudScoreResult | null> {
  const product = await one<ProductScoreRow>(
    db,
    'SELECT id, category_slug, is_demo FROM products WHERE id = ?',
    [productId],
  );
  if (!product) return null;

  const [reviewRows, communityRows, labRows, existingSnapshot] = await Promise.all([
    all<{
      source_id: string | null;
      score_pct: number | null;
      published_at: string | null;
      status: string;
      coi_flag: number;
      version_note: string | null;
      reliability: number | null;
    }>(
      db,
      `SELECT r.source_id, r.score_pct, r.published_at, r.status, r.coi_flag, r.version_note, s.reliability
       FROM reviews r LEFT JOIN sources s ON s.id = r.source_id
       WHERE r.product_id = ?`,
      [productId],
    ),
    all<{ rating: number; created_at: string; status: string }>(
      db,
      'SELECT rating, created_at, status FROM community_reviews WHERE product_id = ?',
      [productId],
    ),
    all<{ test_key: string; test_label: string; value: number; verification: string }>(
      db,
      "SELECT test_key, test_label, value, verification FROM benchmarks WHERE product_id = ? AND test_key LIKE 'dim:%'",
      [productId],
    ),
    one<{ computed_at: string }>(
      db,
      'SELECT computed_at FROM score_snapshots WHERE product_id = ? ORDER BY computed_at DESC LIMIT 1',
      [productId],
    ),
  ]);

  const reviews: ReviewInput[] = reviewRows.map((row) => {
    const versionNote = (row.version_note ?? '').toLowerCase();
    const mismatch = versionNote.includes('different version') || versionNote.includes('previous version');
    return {
      sourceId: row.source_id ?? 'unknown',
      scorePct: row.score_pct,
      publishedAt: row.published_at,
      reliability: row.reliability ?? 0,
      conflictOfInterest: row.coi_flag === 1,
      versionMatch: !mismatch,
      status: row.status === 'accepted' ? 'accepted' : row.status === 'pending' ? 'pending' : 'rejected',
    };
  });

  const community: CommunityInput[] = communityRows.map((row) => ({
    rating: row.rating,
    createdAt: row.created_at,
    approved: row.status === 'approved',
  }));

  const profileDimensions = new Map<string, { label: string; weight: number }>();

  const labs: LabDimensionResult[] = labRows.map((row) => {
    const key = row.test_key.replace('dim:', '');
    const known = profileDimensions.get(key);
    return {
      key,
      label: known?.label ?? row.test_label,
      weight: known?.weight ?? 1,
      score: row.value,
      verification: row.verification as LabDimensionResult['verification'],
    };
  });

  const result = calculateSpudScore({
    categoryProfile: product.category_slug,
    reviews,
    community,
    labs,
  });

  // Attach category dimension weights so the lab channel is weighted the way
  // the published methodology says.
  const weighted = await weightLabs(db, product.category_slug, labs);
  const final = weighted === labs ? result : calculateSpudScore({
    categoryProfile: product.category_slug,
    reviews,
    community,
    labs: weighted,
  });

  const now = nowIso();
  const details = JSON.stringify({
    reviewer: final.reviewer,
    community: final.community,
    labs: final.labs,
    confidence: final.confidence,
    channelWeightsUsed: final.channelWeightsUsed,
    notes: final.notes,
  });

  await exec(
    db,
    `INSERT INTO score_snapshots
      (id, product_id, methodology_version, overall, reviewer, community, labs,
       overall_status, reviewer_status, community_status, labs_status,
       confidence, sample_size, details, computed_at, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      productId,
      final.methodologyVersion,
      final.overall,
      final.reviewer.score,
      final.community.score,
      final.labs.score,
      final.overallStatus,
      final.reviewer.status,
      final.community.status,
      final.labs.status,
      final.confidence.tier,
      final.reviewer.sampleSize,
      details,
      now,
      product.is_demo,
    ],
  );

  await exec(
    db,
    `UPDATE products
     SET spudscore = ?, score_status = ?, score_confidence = ?, score_updated_at = ?,
         rating_status = ?, updated_at = ?
     WHERE id = ?`,
    [final.overall, final.overallStatus, final.confidence.tier, now, final.overallStatus, now, productId],
  );

  return final;
}

async function weightLabs(db: D1Database, categorySlug: string, labs: LabDimensionResult[]): Promise<LabDimensionResult[]> {
  if (labs.length === 0) return labs;
  const category = await one<{ scoring_profile: string }>(
    db,
    'SELECT scoring_profile FROM categories WHERE slug = ?',
    [categorySlug],
  );
  const { profileFor } = await import('./spudscore');
  const profile = profileFor(category?.scoring_profile ?? categorySlug);
  const weights = new Map(profile.dimensions.map((d) => [d.key, d]));
  return labs.map((lab) => {
    const known = weights.get(lab.key);
    return known ? { ...lab, label: known.label, weight: known.weight } : lab;
  });
}

export async function recalculateAll(db: D1Database, limit = 500): Promise<{ updated: number; failed: string[] }> {
  const rows = await all<{ id: string }>(db, 'SELECT id FROM products ORDER BY updated_at DESC LIMIT ?', [limit]);
  let updated = 0;
  const failed: string[] = [];
  for (const row of rows) {
    try {
      await recalculateProductScore(db, row.id);
      updated += 1;
    } catch (error) {
      failed.push(`${row.id}: ${(error as Error).message}`);
    }
  }
  return { updated, failed };
}

export function parseSnapshotDetails(details: string | null): {
  notes: string[];
  confidence: { tier: string; score: number; reasons: string[] } | null;
} {
  const parsed = parseJson<{ notes?: string[]; confidence?: { tier: string; score: number; reasons: string[] } }>(
    details,
    {},
  );
  return { notes: parsed.notes ?? [], confidence: parsed.confidence ?? null };
}
