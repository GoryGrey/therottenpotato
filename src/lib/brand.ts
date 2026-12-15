/**
 * The Rotten Potato brand system, version 1.0.0.
 *
 * One source of truth for:
 *   - the official identity (name, slogan, statement, metadata)
 *   - the tone levels (neutral / branded / expressive)
 *   - the central language library, with variants per slot
 *   - the SpudScore verdict bands (presentation only, never the maths)
 *   - the voice linter used by tests, the newsroom and the studio
 *
 * The specifications live in docs/BRAND_VOICE.md, docs/EDITORIAL_STYLE_GUIDE.md
 * and docs/MASCOT_PERSONALITY.md. Change the rules here only after changing
 * them there.
 *
 * The scoring mathematics stay in src/lib/spudscore.ts. Nothing in this file
 * changes a number.
 */

export const BRAND_VERSION = 'brand-1.0.0';

/**
 * Tone levels. Every string in the library declares one.
 *   neutral    - legal, privacy, security, accessibility, account, corrections.
 *   branded    - ordinary site copy: headlines, descriptions, empty states, CTAs.
 *   expressive - editorials, the mascot, campaigns, social posts.
 */
export type Tone = 'neutral' | 'branded' | 'expressive';

export const BRAND_IDENTITY = {
  name: 'The Rotten Potato',
  shortName: 'Rotten Potato',
  /** Official slogan. Do not resurrect "Digging beneath the hype." */
  slogan: "Your favorite tech company's least favorite website.",
  /** Official supporting statement. Used where a second line helps. */
  statement: "We like technology. We're just not particularly interested in kissing anyone's ass.",
  /** Search and social description. 150-160 characters. */
  description:
    "Independent technology reviews, sourced news and the method behind every number. We like technology. We don't owe its makers a thing.",
  /** Header lockup only; the full slogan is too long for the bar. */
  shortSlogan: 'Least favorite website.',
  domain: 'therottenpotato.com',
  founded: '2026',
  mascotName: 'The Potato',
  mascotAlt: 'The Potato: a grumpy potato in baby-blue headphones and a dark hoodie',
} as const;

export interface Variant {
  text: string;
  tone: Tone;
}

const n = (text: string): Variant => ({ text, tone: 'neutral' });
const b = (text: string): Variant => ({ text, tone: 'branded' });
const x = (text: string): Variant => ({ text, tone: 'expressive' });

/**
 * The central language library.
 *
 * Each slot holds variants so the site does not repeat the same joke. `pick()`
 * chooses deterministically, so a page does not change on every request.
 * Add new copy here instead of typing strings into templates.
 */
export const LANG = {
  // ---------------------------------------------------------------- homepage
  heroKicker: [b('Independent reviews · No paid scores · No press releases')],
  heroTitle: [x(BRAND_IDENTITY.slogan)],
  heroLede: [
    b(BRAND_IDENTITY.statement),
    b('Independent reviews, questionable humour and an unhealthy interest in computers.'),
    b('We read the reviews, check the sources and publish the method behind every number.'),
  ],
  heroProof: [b('Scores come from independent reviews. Benchmarks labelled Potato Labs are ours.')],

  // ---------------------------------------------------------------- sections
  reviews: {
    kicker: [b('Reviews')],
    title: [x('Somebody had to say it.'), x('The scoreboard, with receipts.'), x('Numbers, and where they came from.')],
    lede: [
      b('Scores come from independent publisher reviews, weighted by recency and how reliable the publisher has been. Not enough evidence means no score. We would rather show a blank than a guess.'),
    ],
  },
  dailyRot: {
    title: [x('Another day. Another questionable announcement.')],
    lede: [b('What happened, what it actually says, and the part the press release leaves out. Every claim links to a primary source.')],
  },
  deepFried: {
    title: [x("Let's see what they're not telling you.")],
    lede: [b('Longer investigations into performance claims, pricing decisions and the specifications that only look good on a slide.')],
  },
  freshSpuds: {
    title: [x("Cool shit you probably haven't heard of.")],
    lede: [b('Small projects, strange hardware and research from people who are not on a launch schedule. Found before the newsletters get to it, if we are quick.')],
  },
  labs: {
    title: [x("Because marketing departments don't run our benchmarks.")],
    lede: [
      b('The bench is small and we say so. We have no in-house lab results yet: when we do, the method goes next to the number. Every benchmark now on a product page is someone else\u2019s result and labelled as such.'),
    ],
  },
  community: {
    title: [x("You spent the money. You've earned the right to bitch."), x('Owners, not influencers.')],
    lede: [b('Reviews from people who paid. Moderated, disclosed and kept separate from the publisher score.')],
  },
  compare: {
    title: [x('Two products enter. Your wallet decides.'), x('Head to head, no sales pitch.')],
    lede: [b('Same table, same questions. A dash means we have no evidence, not that the product is bad.')],
  },

  // ---------------------------------------------------------------- scores
  unrated: [x("We're not pulling numbers out of our ass."), b('No score until the evidence shows up.')],
  untested: [
    b("We haven't gotten our grubby hands on this one yet."),
    b('Nobody here has used this. Yet.'),
  ],
  excellent: [x('Damn. Someone actually got it right.'), b('This one earned its price.')],
  disappointing: [x('Your wallet deserves better.'), b('Spend it somewhere else.')],

  // ---------------------------------------------------------------- forms and states
  searchHint: [
    b('Type at least two characters. We search product names, summaries, makers and article text. Not review quotations.'),
  ],
  searchEmpty: [x('Well, shit. Nothing grew here.'), x('Nothing under this rock.'), x('That search came back empty.')],
  notFound: {
    title: [x('Well, shit. We lost a potato.'), x('This one rotted away.')],
    lede: [
      b('That page does not exist. The link may be old, or we may have moved something without telling the internet. Search, or start from the reviews.'),
    ],
  },
  submitReview: [x('You bought it. Was it worth a damn?'), b('Tell the next buyer what you actually found.')],
  newsletter: {
    title: [x('Get the dirt.'), b('The good stuff, once a week.')],
    lede: [b('One email. The stories worth your time, the scores that changed and the nonsense we could not ignore. Unsubscribe in one click.')],
    cta: [b('Sign me up'), b('Send me the dirt')],
  },
  policy: [x('Nobody pays us to kiss their ass.'), b('Independent. Advertisers get no say.')],
  advertise: {
    title: [x("You can buy ad space. You can't buy a good review.")],
    lede: [b('Advertising is sold at a fixed rate, labelled, and kept away from scores. A campaign has never changed a number here, because the people who sell ads cannot reach the score engine.')],
  },
  about: {
    title: [x('We love technology. We owe its manufacturers absolutely nothing.')],
    lede: [b('The Rotten Potato collects reviews, sources and benchmarks, then says what they support. That is the whole business, and nobody buys a verdict.')],
  },
  corrections: [n('Corrections are published in full, with the date and what changed. We do not quietly edit.')],
  emptyDrafts: [b('No story has passed an editor yet. Drafts wait for a person, not a timer.')],
  loading: [
    x('Warming up the fryer…'),
    b('Checking the evidence…'),
    b('Reading the actual document…'),
    x('Arguing about it…'),
  ],
  footerPitch: [
    b('We collect reviews, read the sources and publish the method, so you only spend the money once.'),
    b('Independent reviews, sourced news and the method behind every number. Nobody pays for a verdict.'),
  ],
  footerNote: [b('Independent. No paid scores. No press releases dressed up as news.')],
  signIn: [b('Sign in'), b('Your account')],
  ctaReviews: [b('Latest reviews'), b('Every score')],
  ctaDeepFried: [b('Read Deep Fried')],
  ctaSubmit: [b('Tell us what it was like')],
  mascotCaptions: [
    x('The Potato would like a word about that price.'),
    x('Still cheaper than a subscription.'),
    x('It boots. That is not the same as it works.'),
    x('The Potato has opinions about that benchmark.'),
  ],
  socialTemplates: [
    x('New on The Rotten Potato: {title}. {score} and a lot of reading.'),
    x('{title}. We checked, and the answer is {verdict}.'),
  ],
} as const;

/** Slots that are lists of variants. */
function variantsOf(slot: readonly (Variant | string)[] | readonly Variant[] | undefined): Variant[] {
  if (!slot) return [];
  return slot.map((entry) => (typeof entry === 'string' ? b(entry) : entry));
}

function hash(seed: string): number {
  let value = 0;
  for (let index = 0; index < seed.length; index += 1) value = (value * 31 + seed.charCodeAt(index)) >>> 0;
  return value;
}

/**
 * Pick one variant from a slot. Deterministic for a given seed, so a page is
 * stable for a reader and a shared link shows the same wording.
 */
export function pick(slot: readonly (Variant | string)[] | undefined, seed = ''): string {
  const list = variantsOf(slot as readonly Variant[]);
  if (list.length === 0) return '';
  // Rotate by day so a repeat visitor gets a different line, but a shared link
  // still shows the same wording on the day it was sent.
  const day = new Date().toISOString().slice(0, 10);
  return list[hash(`${seed}:${day}`) % list.length]!.text;
}

/** All variant texts in a slot, as plain strings. */
export function variants(slot: readonly (Variant | string)[] | undefined): string[] {
  return variantsOf(slot as readonly Variant[]).map((entry) => entry.text);
}

// ---------------------------------------------------------------------------
// SpudScore verdict bands
// ---------------------------------------------------------------------------

export interface VerdictBand {
  key: string;
  /** Inclusive lower bound on the 0-100 scale. */
  min: number;
  label: string;
  /** One line of brand copy. Never a claim about a product we did not test. */
  line: string;
  tone: 'golden' | 'fresh' | 'decent' | 'half' | 'rotten' | 'buried';
}

/**
 * Verdict bands, low to high. Every band starts where the previous one ends,
 * so decimals cannot fall between two labels or into both.
 *
 * The labels are presentation only. A band never adds or removes evidence, and
 * a provisional score keeps its "Provisional" marker.
 *
 * On naming: "Certified Fresh" and "Certified Rotten" are the proposed labels,
 * but both are marks used by a well-known film-rating site. We use original
 * Rotten Potato labels instead and keep the same thresholds, so nobody confuses
 * our score with a film score.
 */
export const DEFAULT_VERDICT_BANDS: readonly VerdictBand[] = [
  { key: 'buried', min: 0, label: 'Buried', line: 'Save your damn money.', tone: 'buried' },
  { key: 'getting-rotten', min: 40, label: 'Getting Rotten', line: 'Something stinks.', tone: 'rotten' },
  { key: 'half-baked', min: 60, label: 'Half Baked', line: "Could've used more time in the oven.", tone: 'half' },
  { key: 'decent-tater', min: 70, label: 'Decent Tater', line: 'Not bad. Not blowing our minds either.', tone: 'decent' },
  { key: 'crispy', min: 80, label: 'Crispy', line: 'Good shit. Worth your attention.', tone: 'fresh' },
  { key: 'golden-spud', min: 90, label: 'Golden Spud', line: 'Damn near perfect.', tone: 'golden' },
];

export const UNRATED_VERDICT = {
  key: 'unrated',
  label: 'Still in the Dirt',
  line: pick(LANG.unrated),
  tone: 'none' as const,
};

export interface Verdict {
  key: string;
  label: string;
  line: string;
  tone: VerdictBand['tone'] | 'none';
  /** True when the score is provisional and must stay visibly marked. */
  provisional: boolean;
  /** Band range for display, e.g. "80-89.9". */
  range: string;
}

function bandMax(bands: readonly VerdictBand[], index: number): number {
  return index + 1 < bands.length ? bands[index + 1]!.min : 100;
}

/** Show the band's whole-number span, except where a decimal boundary is used. */
export function bandRange(bands: readonly VerdictBand[], band: VerdictBand): string {
  const index = bands.findIndex((row) => row.key === band.key);
  const max = bandMax(bands, index);
  // Bands are half-open [min, next.min), so show the last value they contain:
  // "80–89.9" then "90–100". Otherwise the printed ranges look overlapping.
  const top = max === 100 ? '100' : String(Math.round((max - 0.1) * 10) / 10);
  return `${band.min}–${top}`;
}

/**
 * Verdict for a score. Bands are half-open [min, next.min), so 89.9 is Crispy
 * and 90.0 is Golden Spud. An unrated product gets the honest unrated label.
 */
export function verdictFor(
  score: number | null | undefined,
  status: 'rated' | 'provisional' | 'unrated' | null | undefined = 'rated',
  bands: readonly VerdictBand[] = DEFAULT_VERDICT_BANDS,
): Verdict {
  if (score == null || status === 'unrated') {
    return { ...UNRATED_VERDICT, provisional: false, range: 'unrated' };
  }
  const value = Math.min(100, Math.max(0, score));
  const ordered = [...bands].sort((a, b) => a.min - b.min);
  let chosen = ordered[0]!;
  for (const band of ordered) if (value >= band.min) chosen = band;
  return {
    key: chosen.key,
    label: chosen.label,
    line: chosen.line,
    tone: chosen.tone,
    provisional: status === 'provisional',
    range: bandRange(ordered, chosen),
  };
}

/**
 * Check that a set of bands is continuous, non-overlapping and covers 0-100.
 * Returns a list of problems; empty means valid.
 */
export function validateVerdictBands(bands: readonly VerdictBand[]): string[] {
  const problems: string[] = [];
  if (bands.length === 0) return ['No verdict bands defined.'];
  const ordered = [...bands].sort((a, b) => a.min - b.min);
  if (ordered[0]!.min !== 0) problems.push(`Lowest band starts at ${ordered[0]!.min}, not 0.`);
  for (let index = 1; index < ordered.length; index += 1) {
    if (ordered[index]!.min <= ordered[index - 1]!.min) {
      problems.push(`Band "${ordered[index]!.key}" starts at or below "${ordered[index - 1]!.key}".`);
    }
  }
  const keys = new Set(ordered.map((band) => band.key));
  if (keys.size !== ordered.length) problems.push('Band keys are not unique.');
  for (const band of ordered) {
    if (band.min < 0 || band.min > 100) problems.push(`Band "${band.key}" has a bound outside 0-100.`);
    if (!band.label.trim() || !band.line.trim()) problems.push(`Band "${band.key}" is missing a label or line.`);
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Voice linter
// ---------------------------------------------------------------------------

export interface VoiceIssue {
  rule: string;
  match: string;
  severity: 'error' | 'warning';
  hint: string;
}

/** Phrases that mark machine-written marketing copy. Errors. */
export const BANNED_PHRASES: readonly { pattern: RegExp; hint: string }[] = [
  { pattern: /in today's rapidly evolving[^.]*/gi, hint: 'Say what changed and when.' },
  { pattern: /rapidly evolving/gi, hint: 'Name the change instead.' },
  { pattern: /cutting[- ]edge/gi, hint: 'Describe the actual capability.' },
  { pattern: /game[- ]changing/gi, hint: 'Say what it changes.' },
  { pattern: /revolutionary/gi, hint: 'Overclaim. Use the measurement.' },
  { pattern: /seamless(ly)?/gi, hint: 'Say what it connects to, and what breaks.' },
  { pattern: /unlock the potential/gi, hint: 'Empty. State the benefit.' },
  { pattern: /delve into/gi, hint: 'Use "look at" or "read".' },
  { pattern: /robust ecosystem/gi, hint: 'Name the projects or drop it.' },
  { pattern: /transformative/gi, hint: 'Say what changed for whom.' },
  { pattern: /it(?:'|’)s important to note/gi, hint: 'Delete it and keep the note.' },
  { pattern: /whether you(?:'|’)re a seasoned[^.]*/gi, hint: 'Do not sort readers into personas.' },
  { pattern: /discover the future/gi, hint: 'Marketing. Say what exists now.' },
  { pattern: /in conclusion/gi, hint: 'Stop. The article is over.' },
  { pattern: /(?:beyond|cutting through|navigating) the hype/gi, hint: 'Retired phrasing.' },
  { pattern: /elevate your/gi, hint: 'Marketing verb.' },
  { pattern: /best[- ]in[- ]class/gi, hint: 'Unfalsifiable. Use a measurement.' },
  { pattern: /state[- ]of[- ]the[- ]art/gi, hint: 'Unfalsifiable. Use a measurement.' },
  { pattern: /take it to the next level/gi, hint: 'Marketing. Say what improves.' },
];

/** Habits that are warnings, not errors: they can be right, but usually are not. */
export const VOICE_WARNINGS: readonly { pattern: RegExp; hint: string }[] = [
  { pattern: /\bhype\b/gi, hint: 'The retired vocabulary. Say claims, marketing or promises.' },
  { pattern: /—/g, hint: 'Too many em dashes reads like a machine. Two per article is plenty.' },
  { pattern: /\bpotato(?:es)?\b/gi, hint: 'Potato pun budget: one per page, and only when it earns the space.' },
  { pattern: /\b(?:simply|just|literally|actually) (?:put|the best|amazing)\b/gi, hint: 'Filler.' },
];

/**
 * Lint a piece of copy. Errors are release blockers for public pages and
 * published articles; warnings need a human decision.
 */
export function lintCopy(text: string): VoiceIssue[] {
  const issues: VoiceIssue[] = [];
  for (const rule of BANNED_PHRASES) {
    for (const match of text.matchAll(rule.pattern)) {
      issues.push({ rule: 'banned-phrase', match: match[0], severity: 'error', hint: rule.hint });
    }
  }
  for (const rule of VOICE_WARNINGS) {
    for (const match of text.matchAll(rule.pattern)) {
      issues.push({ rule: 'voice-warning', match: match[0], severity: 'warning', hint: rule.hint });
    }
  }
  // Rhetorical questions are fine once. Four in a row is a content farm.
  const questions = text.match(/\?/g)?.length ?? 0;
  const sentences = text.split(/[.!?]+/).filter((part) => part.trim().length > 0).length;
  if (sentences > 8 && questions / sentences > 0.2) {
    issues.push({
      rule: 'question-density',
      match: `${questions} questions in ${sentences} sentences`,
      severity: 'warning',
      hint: 'Make statements. A question is a tool, not a rhythm.',
    });
  }
  return issues;
}

/** True when a text has no error-level issues. */
export function passesVoice(text: string): boolean {
  return lintCopy(text).every((issue) => issue.severity !== 'error');
}
