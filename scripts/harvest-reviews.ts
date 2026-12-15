/**
 * Review harvest CLI.
 *
 *   bun run scripts/harvest-reviews.ts                     dry run: fetch and report, write nothing
 *   bun run scripts/harvest-reviews.ts --live              store candidates
 *   bun run scripts/harvest-reviews.ts --live --accept     store, then accept the ones that pass every check
 *   bun run scripts/harvest-reviews.ts --feeds             also scan publisher feeds for new reviews
 *   bun run scripts/harvest-reviews.ts --sitemaps          scan publisher sitemaps for reviews of products with no scored review
 *   bun run scripts/harvest-reviews.ts --product raspberry-pi-5-8gb
 *
 * A candidate is written only with the evidence read from the page: the
 * publisher, the publication date, the raw score and its scale, and a short
 * excerpt. Nothing is guessed from a search result or a headline.
 */

import { mkdir } from 'node:fs/promises';
import { all, ensureSchema } from '../src/lib/db';
import {
  BOT_AGENT,
  CURATED_CANDIDATES,
  termsExcluded,
  REVIEW_FEEDS,
  discoverFromSitemaps,
  acceptCandidate,
  analyseReviewPage,
  candidateBlockers,
  ensureReviewHarvestSchema,
  fetchPage,
  harvestProducts,
  matchesReview,
  parseFeed,
  publisherSource,
  robotsAllows,
  robotsFor,
  upsertCandidate,
  type CandidateRow,
  type FeedItem,
  type HarvestProduct,
  type ReviewEvidence,
} from '../src/lib/review-harvest';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureReviewHarvestSchema(db);

const live = has('--live');
const accept = has('--accept');
const withFeeds = has('--feeds');
const withSitemaps = has('--sitemaps');
const json = has('--json');
const productFilter = value('--product');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Attempt {
  product: string;
  publisher: string;
  url: string;
  via: string;
  httpStatus: number;
  note: string;
  ratingSource: string;
  scoreRaw: number | null;
  scoreScale: number | null;
  scorePct: number | null;
  publishedAt: string | null;
  title: string;
  decision: 'store' | 'skip';
  reason: string;
}

const products = await harvestProducts(db);
const bySlug = new Map(products.map((product) => [product.slug, product]));
const attempts: Attempt[] = [];
const seen = new Set<string>();

async function record(
  product: HarvestProduct,
  publisher: string,
  url: string,
  via: string,
  evidence: ReviewEvidence | null,
  note: string,
  fallbackTitle: string,
  feedUrl: string | null = null,
): Promise<void> {
  const key = `${product.id}|${url}`;
  if (seen.has(key)) return;
  seen.add(key);

  const scale = evidence?.bestRating ?? null;
  const raw = evidence?.ratingValue ?? null;
  const scorePct = raw !== null && scale !== null ? Math.round((raw / scale) * 1000) / 10 : null;
  const publishedAt = evidence?.publishedAt ?? null;
  const title = (evidence?.reviewTitle ?? evidence?.pageTitle ?? fallbackTitle).slice(0, 240);

  let decision: Attempt['decision'] = 'store';
  let reason = note;
  const excluded = termsExcluded(url);
  if (excluded) {
    decision = 'skip';
    reason = `Publisher terms exclude automated collection: ${excluded.reason}`;
  } else if (!evidence) {
    decision = 'skip';
    reason = note === 'ok' ? 'Page fetched but published no machine-readable rating or date.' : note;
  } else if (evidence.httpStatus !== 200) {
    decision = 'skip';
    reason = `HTTP ${evidence.httpStatus}`;
  } else if (!evidence.ratingValue) {
    decision = 'skip';
    reason = 'No published numeric rating found, so none is recorded.';
  } else if (!publishedAt) {
    decision = 'skip';
    reason = 'Page published no machine-readable date.';
  }

  const source = await publisherSource(db, publisher);

  attempts.push({
    product: product.slug,
    publisher,
    url,
    via,
    httpStatus: evidence?.httpStatus ?? 0,
    note,
    ratingSource: evidence?.ratingSource ?? 'none',
    scoreRaw: raw,
    scoreScale: scale,
    scorePct,
    publishedAt,
    title,
    decision,
    reason,
  });

  if (decision === 'skip' || !live || !evidence) return;

  const stored = await upsertCandidate(db, {
    product_id: product.id,
    publisher,
    source_id: source?.id ?? null,
    url,
    title,
    published_at: publishedAt,
    score_raw: raw,
    score_scale: scale,
    score_pct: scorePct,
    excerpt: evidence.excerpt ? evidence.excerpt.slice(0, 240) : null,
    version_note:
      evidence.itemReviewed && !evidence.itemReviewed.toLowerCase().includes(product.name.toLowerCase().slice(0, 12))
        ? `Publisher names the reviewed item as “${evidence.itemReviewed}”. Check the version before counting it.`
        : null,
    discovered_via: via,
    source_feed_url: feedUrl,
    http_status: evidence.httpStatus,
    evidence_json: JSON.stringify(evidence).slice(0, 8_000),
    rejectReason: evidence.ratingValue ? null : 'No published numeric rating found on the page.',
  });
  if (stored.row && !stored.created) {
    const last = attempts[attempts.length - 1];
    if (last) last.reason = `${last.reason} (candidate updated)`;
  }
}

// ---------------------------------------------------------------------------
// 1. Curated, hand-verified starting points
// ---------------------------------------------------------------------------

for (const seed of CURATED_CANDIDATES) {
  const product = bySlug.get(seed.productSlug);
  if (!product) {
    if (!json) console.log(`skip: unknown product slug ${seed.productSlug} for ${seed.url}`);
    continue;
  }
  if (productFilter && product.slug !== productFilter) continue;
  const blocked = termsExcluded(seed.url);
  if (blocked) {
    await record(product, seed.publisher, seed.url, seed.discoveredVia, null, `Terms exclude automated collection: ${blocked.reason}`, seed.title);
    if (!json) console.log(`skip (publisher terms): ${seed.url}`);
    continue;
  }
  const outcome = await fetchPage(seed.url);
  const evidence = outcome.body ? analyseReviewPage(outcome.body, outcome.url, outcome.status) : null;
  await record(product, seed.publisher, seed.url, seed.discoveredVia, evidence, outcome.note, seed.title);
  if (!json) console.log(`${outcome.status || '—'} ${seed.url} → ${evidence?.ratingSource ?? 'no rating'} ${evidence?.ratingValue ?? ''}/${evidence?.bestRating ?? ''}`);
  await sleep(600);
}

// ---------------------------------------------------------------------------
// 2. Publisher feeds: find new reviews of products already tracked
// ---------------------------------------------------------------------------

if (withFeeds) {
  for (const feed of REVIEW_FEEDS) {
    const origin = new URL(feed.url).origin;
    const robots = await robotsFor(origin);
    if (robots && robots.allow && !robotsAllows(robots.rules, new URL(feed.url).pathname)) {
      if (!json) console.log(`feed skipped (robots.txt): ${feed.url}`);
      continue;
    }
    let xml = '';
    try {
      const response = await fetch(feed.url, {
        headers: { 'user-agent': BOT_AGENT, accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml' },
        redirect: 'follow',
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        if (!json) console.log(`feed ${feed.url} → HTTP ${response.status}`);
        continue;
      }
      xml = await response.text();
    } catch (error) {
      if (!json) console.log(`feed ${feed.url} → ${(error as Error).message}`);
      continue;
    }
    const items: FeedItem[] = parseFeed(xml);
    let found = 0;
    for (const item of items) {
      for (const product of products) {
        if (productFilter && product.slug !== productFilter) continue;
        if (!matchesReview(item, product)) continue;
        found += 1;
        if (termsExcluded(item.link)) {
          await record(product, feed.publisher, item.link, 'feed', null, 'Publisher terms exclude automated collection.', item.title, feed.url);
          break;
        }
        const outcome = await fetchPage(item.link);
        const evidence = outcome.body ? analyseReviewPage(outcome.body, outcome.url, outcome.status) : null;
        await record(product, feed.publisher, item.link, 'feed', evidence, outcome.note, item.title, feed.url);
        await sleep(500);
        break;
      }
    }
    if (!json) console.log(`feed ${feed.name}: ${items.length} items, ${found} matched a tracked product`);
    await sleep(500);
  }
}

// ---------------------------------------------------------------------------
// 2b. Publisher sitemaps: find reviews the feed has already forgotten
// ---------------------------------------------------------------------------

if (withSitemaps) {
  const scored = new Set(
    (
      await all<{ product_id: string }>(
        db,
        "SELECT DISTINCT product_id FROM reviews WHERE status = 'accepted' AND score_pct IS NOT NULL",
      )
    ).map((row) => row.product_id),
  );
  const targets = products.filter((product) => {
    if (productFilter && product.slug !== productFilter) return false;
    return !scored.has(product.id);
  });
  if (!json) console.log(`\nSitemap discovery for ${targets.length} product(s) with no scored review: ${targets.map((p) => p.slug).join(', ')}\n`);
  const hits = await discoverFromSitemaps(targets, {
    onRequest: (url, ok, error) => {
      if (!json) console.log(`${ok ? 'ok  ' : 'skip'} ${url}${error ? ` (${error})` : ''}`);
    },
  });
  if (!json) console.log(`\nSitemaps produced ${hits.length} review URL(s).`);
  for (const hit of hits) {
    const product = bySlug.get(hit.productSlug);
    if (!product) continue;
    const outcome = await fetchPage(hit.url);
    const evidence = outcome.body ? analyseReviewPage(outcome.body, outcome.url, outcome.status) : null;
    await record(
      product,
      hit.publisher,
      hit.url,
      `sitemap:${hit.sitemap.split('/').pop()}`,
      evidence,
      outcome.note,
      hit.url,
      hit.sitemap,
    );
    await sleep(500);
  }
}

// ---------------------------------------------------------------------------
// 3. Acceptance
// ---------------------------------------------------------------------------

interface AcceptOutcome {
  url: string;
  product: string;
  accepted: boolean;
  reason: string;
}

const accepted: AcceptOutcome[] = [];
if (accept) {
  if (!live) {
    console.error('--accept needs --live: acceptance writes to the reviews table.');
  } else {
    const candidates = await all<CandidateRow>(
      db,
      `SELECT * FROM review_candidates WHERE status = 'candidate' ORDER BY created_at DESC`,
    );
    for (const candidate of candidates) {
      if (productFilter) {
        const product = products.find((entry) => entry.id === candidate.product_id);
        if (product?.slug !== productFilter) continue;
      }
      const result = await acceptCandidate(db, candidate.id);
      accepted.push({ url: candidate.url, product: candidate.product_id, accepted: result.accepted, reason: result.reason });
    }
  }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const counts = {
  attempted: attempts.length,
  fetchedOk: attempts.filter((attempt) => attempt.httpStatus === 200).length,
  withRating: attempts.filter((attempt) => attempt.scorePct !== null).length,
  stored: attempts.filter((attempt) => attempt.decision === 'store').length,
  skipped: attempts.filter((attempt) => attempt.decision === 'skip').length,
  accepted: accepted.filter((entry) => entry.accepted).length,
  rejected: accepted.filter((entry) => !entry.accepted).length,
};

if (json) {
  console.log(JSON.stringify({ database: databasePath, live, accept, counts, attempts, accepted }, null, 2));
} else {
  console.log(`\nReview harvest in ${databasePath} (${live ? 'live' : 'dry run, nothing written'})\n`);
  console.log(`${'PRODUCT'.padEnd(30)} ${'PUBLISHER'.padEnd(16)} ${'HTTP'.padEnd(5)} ${'SCORE'.padEnd(12)} ${'DATE'.padEnd(11)} DECISION`);
  for (const attempt of attempts) {
    const score = attempt.scorePct === null ? '—' : `${attempt.scoreRaw}/${attempt.scoreScale} → ${attempt.scorePct}`;
    console.log(
      [
        attempt.product.padEnd(30),
        attempt.publisher.slice(0, 16).padEnd(16),
        String(attempt.httpStatus || '—').padEnd(5),
        score.padEnd(12),
        (attempt.publishedAt ?? '—').slice(0, 10).padEnd(11),
        attempt.decision === 'store' ? 'candidate' : `skip (${attempt.reason})`,
      ].join(' '),
    );
  }
  if (accept) {
    console.log(`\nAcceptance: ${counts.accepted} accepted, ${counts.rejected} kept as candidates`);
    for (const entry of accepted.filter((item) => !item.accepted).slice(0, 12)) {
      console.log(`  kept: ${entry.reason} — ${entry.url}`);
    }
  }
  console.log(
    `\n${counts.attempted} pages attempted · ${counts.fetchedOk} HTTP 200 · ${counts.withRating} with a published rating · ` +
      `${counts.stored} stored as candidates · ${counts.skipped} skipped`,
  );

  const open = await all<CandidateRow>(db, "SELECT * FROM review_candidates WHERE status = 'candidate' ORDER BY created_at DESC");
  const blocked = open.map((row) => ({ row, blockers: candidateBlockers(row) }));
  const ready = blocked.filter((entry) => entry.blockers.length === 0);
  console.log(`Candidates waiting for acceptance: ${open.length} (${ready.length} ready, ${open.length - ready.length} need evidence)`);
  for (const entry of blocked.filter((item) => item.blockers.length > 0).slice(0, 8)) {
    console.log(`  needs evidence: ${entry.row.url} — ${entry.blockers[0]}`);
  }
}
