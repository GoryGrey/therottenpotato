import { describe, expect, test } from 'bun:test';
import { productBody, productJsonLd } from './product';
import { compareBody, type CompareColumn } from './compare';
import type { ProductBundle, ProductRow } from '../lib/repo';

const now = '2026-12-01T00:00:00.000Z';

function product(over: Partial<ProductRow> = {}): ProductRow {
  return {
    id: 'p1',
    slug: 'test-gpu',
    name: 'Test GPU 16GB',
    company_id: 'c1',
    company_name: 'Test Maker',
    company_slug: 'test-maker',
    category_slug: 'gpus',
    category_name: 'Graphics cards',
    family: 'Test GPU',
    version: '16GB',
    status: 'released',
    release_date: '2025-02-01',
    website: 'https://example.com',
    docs_url: null,
    summary: 'A card used for tests.',
    description: '## Overview\nA test card.',
    pricing_model: 'one_time',
    price_cents: 49900,
    price_currency: 'USD',
    price_kind: 'msrp_launch',
    price_period: null,
    price_verified_at: null,
    price_note: 'Launch MSRP, not re-verified.',
    license: 'Proprietary',
    platforms: JSON.stringify(['Windows', 'Linux']),
    system_requirements: 'PCIe 4.0 slot, 550W PSU',
    marketing_claims: JSON.stringify(['Up to 2x faster than the previous generation']),
    limitations: JSON.stringify(['Needs a 12VHPWR adapter']),
    known_issues: JSON.stringify(['Driver regression in 2025.3']),
    evaluation_scope: 'not_tested',
    rating_status: 'unrated',
    spudscore: null,
    score_status: 'unrated',
    score_confidence: 'low',
    score_updated_at: null,
    last_verified_at: null,
    featured: 0,
    is_demo: 0,
    created_at: now,
    updated_at: now,
    ...over,
  };
}

function bundle(over: Partial<ProductBundle> = {}): ProductBundle {
  const base = product();
  return {
    product: base,
    specs: [
      {
        id: 's1',
        product_id: base.id,
        spec_key: 'vram',
        label: 'Memory',
        value: '16',
        unit: 'GB',
        group_name: 'Memory',
        sort_order: 1,
      },
    ],
    reviews: [],
    benchmarks: [],
    claims: [],
    pricing: [],
    community: [],
    snapshot: null,
    articles: [],
    alternatives: [],
    corrections: [],
    ...over,
  };
}

describe('product page', () => {
  test('an unrated product shows no invented score', () => {
    const html = productBody(bundle()).toString();
    expect(html).toContain('score--unrated');
    expect(html).toContain('Unrated');
    expect(html).toContain('Not tested by Potato Labs');
  });

  test('a provisional score is labelled as provisional', () => {
    const provisional = bundle({
      product: product({ spudscore: 71.2, score_status: 'provisional' }),
      snapshot: {
        id: 'snap',
        product_id: 'p1',
        methodology_version: 'spudscore-1.0.0',
        overall: 71.2,
        reviewer: 72,
        community: null,
        labs: null,
        overall_status: 'provisional',
        reviewer_status: 'provisional',
        community_status: 'unrated',
        labs_status: 'unrated',
        confidence: 'low',
        sample_size: 2,
        details: null,
        computed_at: now,
      },
    });
    const html = productBody(provisional).toString();
    expect(html).toContain('provisional');
    expect(html).toContain('not a verdict');
  });

  test('user-supplied text is escaped', () => {
    const html = productBody(
      bundle({ product: product({ name: '<script>alert(1)</script>', summary: '"><img src=x onerror=alert(1)>' }) }),
    ).toString();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).toContain('&lt;script&gt;');
  });

  test('structured data never publishes an aggregateRating', () => {
    const json = productJsonLd(bundle({ product: product({ spudscore: 88, score_status: 'rated' }) }), 'https://example.test');
    const serialised = JSON.stringify(json);
    expect(serialised).not.toContain('aggregateRating');
    expect(serialised).toContain('https://example.test/product/test-gpu');
  });

  test('offers are omitted when the price is unknown', () => {
    const json = productJsonLd(bundle({ product: product({ price_cents: null }) }), 'https://example.test') as Record<string, unknown>;
    expect(json.offers).toBeUndefined();
  });

  test('claims render with their status and without accusations', () => {
    const html = productBody(
      bundle({
        claims: [
          {
            id: 'c1',
            product_id: 'p1',
            claim: '2x faster than the previous generation',
            claim_source_url: 'https://example.com/press',
            status: 'insufficient_evidence',
            measured: null,
            evidence: null,
            evidence_source_url: null,
            checked_at: null,
            reviewer_note: null,
          },
        ],
      }),
    ).toString();
    expect(html).toContain('Marketing claims vs evidence');
    expect(html).toContain('tag--c-insufficient_evidence');
    expect(html).toContain('not an allegation of fraud');
  });

  test('missing data is stated, not estimated', () => {
    const html = productBody(bundle({ product: product({ price_cents: null, limitations: null, known_issues: null }) })).toString();
    expect(html).toContain('Price not verified');
    expect(html).toContain('None recorded');
  });
});

function column(over: Partial<ProductRow> = {}): CompareColumn {
  const p = product(over);
  return {
    product: p,
    bundle: {
      ...bundle(),
      product: p,
      specs:
        p.slug === 'test-gpu'
          ? [
              {
                id: 'a',
                product_id: p.id,
                spec_key: 'vram',
                label: 'Memory',
                value: '16',
                unit: 'GB',
                group_name: 'Memory',
                sort_order: 1,
              },
            ]
          : [
              {
                id: 'b',
                product_id: p.id,
                spec_key: 'vram',
                label: 'Memory',
                value: '8',
                unit: 'GB',
                group_name: 'Memory',
                sort_order: 1,
              },
            ],
    },
  };
}

describe('comparison page', () => {
  const categories = [
    {
      id: 'cat1',
      slug: 'gpus',
      name: 'Graphics cards',
      parent_slug: null,
      description: null,
      scoring_profile: 'gpus',
      sort_order: 1,
    },
  ];

  test('missing values read as missing, not as failure', () => {
    const html = compareBody(
      {
        columns: [column(), column({ id: 'p2', slug: 'other-gpu', name: 'Other GPU' })],
        compatibility: 'same',
        categories,
        allProducts: [],
      },
      ['test-gpu', 'other-gpu'],
    ).toString();
    expect(html).toContain('No data');
    expect(html).toContain('does not mean the product performed badly');
    expect(html).toContain('Test GPU 16GB');
  });

  test('a mixed-category comparison is blocked with an explanation', () => {
    const html = compareBody(
      {
        columns: [column(), column({ id: 'p3', slug: 'agent', name: 'Agent', category_slug: 'ai-coding-agents' })],
        compatibility: 'mixed',
        categories,
        allProducts: [],
      },
      ['test-gpu', 'agent'],
    ).toString();
    expect(html).toContain('not directly comparable');
    expect(html).toContain('Basic facts only');
    expect(html).not.toContain('Verified results');
  });

  test('one product shows the picker instead of a fake comparison', () => {
    const html = compareBody(
      { columns: [], compatibility: 'same', categories, allProducts: [product()] },
      ['test-gpu'],
    ).toString();
    expect(html).toContain('Choose products to compare');
    expect(html).toContain('checked');
  });
});
