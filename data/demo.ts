/**
 * DEMONSTRATION FIXTURES — NOT REAL DATA.
 *
 * Everything here is invented so that rating, comparison and editorial layouts
 * can be developed and reviewed. Rows are flagged is_demo = 1 and are removed
 * by `bun run db:seed` (without --demo). The demo products are fictional
 * inventions with "(demo)" in the name; the demo sources and reviewers are
 * fictional, never real publications or people.
 *
 * No demonstration row is ever presented as evidence about a real product.
 */

export interface DemoCompany {
  slug: string;
  name: string;
  website: string;
  description: string;
}

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    slug: 'demo-fixture-silicon',
    name: 'Fixture Silicon Collective (demo)',
    website: 'https://example.invalid/fixture-silicon',
    description: 'Fictional hardware maker used only to demonstrate product records. Not a real company.',
  },
  {
    slug: 'demo-fixture-software',
    name: 'Fixture Software Guild (demo)',
    website: 'https://example.invalid/fixture-software',
    description: 'Fictional software studio used only to demonstrate subscription records. Not a real company.',
  },
];

export interface DemoSource {
  slug: string;
  name: string;
  url: string;
  kind: string;
  reliability: number;
  notes: string;
}

export const DEMO_SOURCES: DemoSource[] = [
  {
    slug: 'demo-fixture-hardware-digest',
    name: 'Demo Hardware Digest (fixture)',
    url: 'https://example.invalid/demo-hardware-digest',
    kind: 'publication',
    reliability: 80,
    notes: 'Fictional source. Exists only to demonstrate reviewer aggregation. It is not a real publication.',
  },
  {
    slug: 'demo-fixture-benchmark-quarterly',
    name: 'Demo Benchmark Quarterly (fixture)',
    url: 'https://example.invalid/demo-benchmark-quarterly',
    kind: 'benchmark_db',
    reliability: 74,
    notes: 'Fictional source. Exists only to demonstrate reviewer aggregation. It is not a real publication.',
  },
  {
    slug: 'demo-fixture-reader-collective',
    name: 'Demo Reader Collective (fixture)',
    url: 'https://example.invalid/demo-reader-collective',
    kind: 'community',
    reliability: 62,
    notes: 'Fictional source. Exists only to demonstrate reviewer aggregation. It is not a real publication.',
  },
];

export interface DemoUser {
  slug: string;
  displayName: string;
  email: string;
  ratingStyle: number[];
}

export const DEMO_USERS: DemoUser[] = [
  { slug: 'alex', displayName: 'Demo Reader Alex (fixture)', email: 'alex@example.invalid', ratingStyle: [8, 7, 9] },
  { slug: 'blair', displayName: 'Demo Reader Blair (fixture)', email: 'blair@example.invalid', ratingStyle: [7, 8, 8] },
  { slug: 'casey', displayName: 'Demo Reader Casey (fixture)', email: 'casey@example.invalid', ratingStyle: [9, 6, 7] },
];

export interface DemoProduct {
  slug: string;
  name: string;
  company: string;
  category: string;
  summary: string;
  description: string;
  pricing_model: 'one_time' | 'subscription' | 'free' | 'freemium';
  price_cents: number | null;
  price_period?: 'month' | 'one_time';
  license: string;
  specs: { group: string; key: string; label: string; value: string; unit?: string }[];
}

export const DEMO_PRODUCTS: DemoProduct[] = [
  {
    slug: 'demo-fixture-gpu-alpha',
    name: 'Fixture GPU Alpha (demo)',
    company: 'demo-fixture-silicon',
    category: 'gpus',
    summary:
      'A fictional graphics card with 24GB of memory, used only to demonstrate product pages, scores and comparisons. It does not exist.',
    description:
      'This record exists so the team can review how a rated product page looks with three evidence channels present. Every number on it is a fixture.',
    pricing_model: 'one_time',
    price_cents: 119900,
    price_period: 'one_time',
    license: 'Fictional',
    specs: [
      { group: 'Memory', key: 'vram', label: 'Memory', value: '24', unit: 'GB GDDR7' },
      { group: 'Memory', key: 'bus', label: 'Memory bus', value: '384-bit' },
      { group: 'Power', key: 'tbp', label: 'Board power', value: '320', unit: 'W' },
      { group: 'Connectivity', key: 'interface', label: 'Interface', value: 'PCIe 5.0 x16' },
    ],
  },
  {
    slug: 'demo-fixture-gpu-beta',
    name: 'Fixture GPU Beta (demo)',
    company: 'demo-fixture-silicon',
    category: 'gpus',
    summary:
      'A fictional 16GB graphics card used to demonstrate a provisional score and a comparison against another fixture.',
    description:
      'A fixture record. It has fewer independent reviews than the alpha fixture, so its score demonstrates the provisional state.',
    pricing_model: 'one_time',
    price_cents: 89900,
    price_period: 'one_time',
    license: 'Fictional',
    specs: [
      { group: 'Memory', key: 'vram', label: 'Memory', value: '16', unit: 'GB GDDR7' },
      { group: 'Power', key: 'tbp', label: 'Board power', value: '280', unit: 'W' },
    ],
  },
  {
    slug: 'demo-fixture-coding-agent',
    name: 'Fixture Coding Agent (demo)',
    company: 'demo-fixture-software',
    category: 'ai-coding-agents',
    summary:
      'A fictional coding agent subscription used to demonstrate evidence channels for AI tools. It is not a real product.',
    description:
      'Fixture record for layout work. Its claims, reviews and scores are invented and labelled as such.',
    pricing_model: 'subscription',
    price_cents: 1900,
    price_period: 'month',
    license: 'Fictional',
    specs: [
      { group: 'Core', key: 'interface', label: 'Interface', value: 'Terminal and IDE extension' },
      { group: 'Pricing', key: 'plan', label: 'Plan', value: '$19 per month (fictional)' },
    ],
  },
  {
    slug: 'demo-fixture-coding-agent-2',
    name: 'Fixture Coding Agent, Free Edition (demo)',
    company: 'demo-fixture-software',
    category: 'ai-coding-agents',
    summary:
      'A fictional open-source coding agent used to demonstrate an unrated product record in a category with rated peers.',
    description: 'Fixture record. It has community ratings but no independent reviews, so it stays unrated.',
    pricing_model: 'free',
    price_cents: null,
    license: 'Fictional',
    specs: [{ group: 'Core', key: 'interface', label: 'Interface', value: 'Command line' }],
  },
  {
    slug: 'demo-fixture-mini-pc',
    name: 'Fixture Mini PC (demo)',
    company: 'demo-fixture-silicon',
    category: 'mini-pcs',
    summary:
      'A fictional mini PC used to demonstrate how Potato Labs results appear on a product page.',
    description: 'Fixture record. Lab results attached to it are invented for layout review.',
    pricing_model: 'one_time',
    price_cents: 74900,
    price_period: 'one_time',
    license: 'Fictional',
    specs: [
      { group: 'Core', key: 'cpu', label: 'Processor', value: 'Fictional 8-core CPU' },
      { group: 'Memory', key: 'ram', label: 'Memory', value: '32', unit: 'GB' },
    ],
  },
  {
    slug: 'demo-fixture-local-model',
    name: 'Fixture Local Model (demo)',
    company: 'demo-fixture-software',
    category: 'local-ai-models',
    summary:
      'A fictional open-weight model used to demonstrate scoring for local models. It does not exist and cannot be downloaded.',
    description: 'Fixture record for layout work.',
    pricing_model: 'free',
    price_cents: null,
    license: 'Fictional',
    specs: [{ group: 'Model', key: 'params', label: 'Parameters', value: '31 billion (fictional)' }],
  },
];

export interface DemoReview {
  product: string;
  source: string;
  title: string;
  scorePct: number;
  publishedAt: string;
  verdict: string;
}

const FIXTURE_NOTE = 'Demonstration fixture. This is not a real review of a real product.';

export const DEMO_REVIEWS: DemoReview[] = [
  { product: 'demo-fixture-gpu-alpha', source: 'demo-fixture-hardware-digest', title: 'Fixture GPU Alpha: a fictional flagship', scorePct: 88, publishedAt: '2026-09-14', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-gpu-alpha', source: 'demo-fixture-benchmark-quarterly', title: 'Fixture GPU Alpha benchmark notes (fabricated)', scorePct: 84, publishedAt: '2026-10-02', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-gpu-alpha', source: 'demo-fixture-reader-collective', title: 'Fixture GPU Alpha reader round-up (fictional)', scorePct: 79, publishedAt: '2026-10-21', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-gpu-alpha', source: 'demo-fixture-hardware-digest', title: 'Fixture GPU Alpha, six months on (fabricated)', scorePct: 86, publishedAt: '2026-11-18', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-gpu-beta', source: 'demo-fixture-hardware-digest', title: 'Fixture GPU Beta first look (fictional)', scorePct: 72, publishedAt: '2026-10-08', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-gpu-beta', source: 'demo-fixture-benchmark-quarterly', title: 'Fixture GPU Beta benchmark notes (fabricated)', scorePct: 68, publishedAt: '2026-10-19', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-coding-agent', source: 'demo-fixture-hardware-digest', title: 'Fixture Coding Agent tested (fictional)', scorePct: 81, publishedAt: '2026-09-30', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-coding-agent', source: 'demo-fixture-hardware-digest', title: 'Fixture Coding Agent workflow notes (fabricated)', scorePct: 75, publishedAt: '2026-10-12', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-coding-agent', source: 'demo-fixture-benchmark-quarterly', title: 'Fixture Coding Agent task suite (fictional)', scorePct: 83, publishedAt: '2026-11-04', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-mini-pc', source: 'demo-fixture-hardware-digest', title: 'Fixture Mini PC review (fictional)', scorePct: 77, publishedAt: '2026-08-22', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-mini-pc', source: 'demo-fixture-benchmark-quarterly', title: 'Fixture Mini PC sustained load notes (fabricated)', scorePct: 71, publishedAt: '2026-09-09', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-mini-pc', source: 'demo-fixture-reader-collective', title: 'Fixture Mini PC owners report (fictional)', scorePct: 74, publishedAt: '2026-10-30', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-local-model', source: 'demo-fixture-benchmark-quarterly', title: 'Fixture Local Model evaluation (fabricated)', scorePct: 66, publishedAt: '2026-11-11', verdict: 'Invented verdict for layout testing.' },
  { product: 'demo-fixture-coding-agent-2', source: 'demo-fixture-reader-collective', title: 'Fixture Coding Agent Free Edition notes (fictional)', scorePct: 63, publishedAt: '2026-11-24', verdict: 'Invented verdict for layout testing.' },
];

export const DEMO_REVIEW_EXCERPT = FIXTURE_NOTE + ' Scores are invented to exercise the aggregation formula.';
export const DEMO_REVIEW_SUMMARY = 'Fixture summary written for development. It carries no information about any real product.';

export interface DemoCommunityRating {
  product: string;
  user: string;
  rating: number;
  title: string;
  body: string;
  ownership: 'bought' | 'borrowed' | 'gifted' | 'unspecified';
}

export const DEMO_COMMUNITY_RATINGS: DemoCommunityRating[] = [
  { product: 'demo-fixture-gpu-alpha', user: 'alex', rating: 9, title: 'Fictional owner review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-gpu-alpha', user: 'blair', rating: 8, title: 'Fictional owner review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-gpu-alpha', user: 'casey', rating: 7, title: 'Fictional owner review', body: FIXTURE_NOTE, ownership: 'borrowed' },
  { product: 'demo-fixture-coding-agent', user: 'alex', rating: 8, title: 'Fictional subscriber review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-coding-agent', user: 'blair', rating: 7, title: 'Fictional subscriber review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-coding-agent', user: 'casey', rating: 6, title: 'Fictional subscriber review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-mini-pc', user: 'alex', rating: 8, title: 'Fictional owner review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-mini-pc', user: 'blair', rating: 9, title: 'Fictional owner review', body: FIXTURE_NOTE, ownership: 'gifted' },
  { product: 'demo-fixture-mini-pc', user: 'casey', rating: 7, title: 'Fictional owner review', body: FIXTURE_NOTE, ownership: 'bought' },
  { product: 'demo-fixture-coding-agent-2', user: 'alex', rating: 6, title: 'Fictional user review', body: FIXTURE_NOTE, ownership: 'unspecified' },
  { product: 'demo-fixture-coding-agent-2', user: 'blair', rating: 5, title: 'Fictional user review', body: FIXTURE_NOTE, ownership: 'unspecified' },
];

export interface DemoExperiment {
  slug: string;
  title: string;
  question: string;
  product: string;
  results: Record<string, unknown>;
  dimensions: { key: string; label: string; value: number; weight: number }[];
}

export const DEMO_EXPERIMENTS: DemoExperiment[] = [
  {
    slug: 'demo-fixture-gpu-alpha-power',
    title: 'Fixture GPU Alpha: fictional power and thermal sweep (demo)',
    question: 'Fictional question used to demonstrate the experiment layout.',
    product: 'demo-fixture-gpu-alpha',
    results: {
      note: 'All values are invented fixtures. They are not measurements of any product.',
      runs: [
        { load: 'idle', power_w: 24, temp_c: 38 },
        { load: 'sustained', power_w: 318, temp_c: 74 },
      ],
    },
    dimensions: [
      { key: 'performance', label: 'Raster performance', value: 86, weight: 28 },
      { key: 'efficiency', label: 'Power efficiency', value: 62, weight: 16 },
      { key: 'usability', label: 'Software and drivers', value: 78, weight: 14 },
      { key: 'value', label: 'Value for money', value: 54, weight: 24 },
      { key: 'compatibility', label: 'Connectivity and compatibility', value: 80, weight: 8 },
      { key: 'reliability', label: 'Reliability', value: 76, weight: 10 },
    ],
  },
  {
    slug: 'demo-fixture-mini-pc-sustained',
    title: 'Fixture Mini PC: fictional sustained-load run (demo)',
    question: 'Fictional question used to demonstrate the experiment layout.',
    product: 'demo-fixture-mini-pc',
    results: {
      note: 'Invented fixtures, not measurements.',
      runs: [{ load: 'sustained 30 min', package_power_w: 54, fan_db: 41 }],
    },
    dimensions: [
      { key: 'performance', label: 'Performance', value: 74, weight: 26 },
      { key: 'efficiency', label: 'Efficiency and noise', value: 68, weight: 12 },
      { key: 'usability', label: 'Usability', value: 80, weight: 14 },
      { key: 'value', label: 'Value for money', value: 72, weight: 24 },
      { key: 'reliability', label: 'Reliability', value: 70, weight: 16 },
      { key: 'support', label: 'Support and warranty', value: 60, weight: 8 },
    ],
  },
];

export interface DemoArticle {
  slug: string;
  title: string;
  dek: string;
  division: 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs';
  format: string;
  body_md: string;
  featured: boolean;
  products: string[];
  publishedAt: string;
}

const DEMO_ARTICLE_NOTE =
  '> **Demonstration fixture.** This article exists only to show the editorial layout. It describes fictional products and contains no reporting about real events.\n\n';

export const DEMO_ARTICLES: DemoArticle[] = [
  {
    slug: 'demo-fixture-daily-rot-story',
    title: 'Fixture: a fictional hardware announcement (demo)',
    dek: 'A demonstration news item so the Daily Rot layout can be reviewed with realistic text lengths.',
    division: 'daily_rot',
    format: 'news',
    featured: true,
    publishedAt: '2026-11-26T09:00:00Z',
    products: ['demo-fixture-gpu-alpha'],
    body_md:
      DEMO_ARTICLE_NOTE +
      'This is placeholder editorial copy. A real news item would state what was announced, when, by whom, and link the primary source.\n\n' +
      '## What would go here\n\n' +
      '- The announcement itself, with a link to the original document.\n' +
      '- What is verifiable today, and what is only a promise.\n' +
      '- Which existing product records this changes.\n\n' +
      'No claim in a real article would be published without a source the reader can follow.',
  },
  {
    slug: 'demo-fixture-deep-fried-investigation',
    title: 'Fixture: how a fictional claim was checked (demo)',
    dek: 'A demonstration investigation showing how a marketing claim is mapped to evidence, including the parts that stayed unresolved.',
    division: 'deep_fried',
    format: 'investigation',
    featured: false,
    publishedAt: '2026-11-19T08:30:00Z',
    products: ['demo-fixture-coding-agent'],
    body_md:
      DEMO_ARTICLE_NOTE +
      'A real investigation would start from a specific claim and its original wording, then show the measurement or document that supports or contradicts it.\n\n' +
      '> We do not accuse a company of fraud. We show the claim, the evidence and the gap.\n\n' +
      '## Method\n\n' +
      'Each claim gets a status: supported, partly supported, unsupported, contradicted, or insufficient evidence. The status changes only when the evidence does.',
  },
  {
    slug: 'demo-fixture-fresh-spuds-story',
    title: 'Fixture: a fictional project worth watching (demo)',
    dek: 'A demonstration Fresh Spuds entry for an early-stage project.',
    division: 'fresh_spuds',
    format: 'news',
    featured: false,
    publishedAt: '2026-11-12T10:15:00Z',
    products: ['demo-fixture-local-model'],
    body_md:
      DEMO_ARTICLE_NOTE +
      'Fresh Spuds covers early-stage work. The rule is that early coverage says what is unknown, not just what is exciting.\n\n' +
      'This fixture exists so the layout can be tested with a shorter body and a single related product.',
  },
  {
    slug: 'demo-fixture-labs-report',
    title: 'Fixture: a fictional lab report (demo)',
    dek: 'A demonstration lab write-up with method, configuration and limitations.',
    division: 'labs',
    format: 'labs',
    featured: false,
    publishedAt: '2026-11-05T07:45:00Z',
    products: ['demo-fixture-mini-pc'],
    body_md:
      DEMO_ARTICLE_NOTE +
      'A real lab report links to its experiment record, which carries the hardware, software, dataset, raw results and reproduction steps.\n\n' +
      '## Limitations\n\n' +
      'Every experiment has them. Stating them is not a weakness of the report; hiding them would be.',
  },
];
