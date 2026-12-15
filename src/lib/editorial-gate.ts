/**
 * Editorial quality gate, editorial-gate-1.0.0.
 *
 * A single reusable check that every article must pass before publication.
 * It combines the brand voice assessment with structural quality rules, source
 * requirements and human sign-off rules. The pipeline stages are kept separate:
 *
 *   research (automated) -> draft generation (automated, never published)
 *     -> factual verification (human) -> editorial review (human)
 *     -> publication (human, only through this gate)
 *
 * A newsroom or AI-assisted draft cannot pass without a named fact-checker, a
 * named reviewing editor and a recorded review note. The gate is pure and
 * deterministic so the publish CLI, the admin editor, the newsroom and the
 * content audit all run the same rules.
 */

import { assessArticle, type Division, type VoiceAssessment } from './editorial-voice';

export const GATE_VERSION = 'editorial-gate-1.0.0';

export const PIPELINE_STAGES = [
  {
    stage: 'research',
    label: 'Automated research and source capture',
    owner: 'automated',
    output: 'news_items, news_sources, discovery leads',
    canPublish: false,
  },
  {
    stage: 'draft_generation',
    label: 'Draft generation',
    owner: 'automated',
    output: 'articles with status = draft and ai_assisted = 1',
    canPublish: false,
  },
  {
    stage: 'factual_verification',
    label: 'Factual verification against primary sources',
    owner: 'human',
    output: 'fact_check_status = verified, named fact-checker',
    canPublish: false,
  },
  {
    stage: 'editorial_review',
    label: 'Editorial review and rewrite',
    owner: 'human',
    output: 'voice_status = passed, named reviewing editor, review note',
    canPublish: false,
  },
  {
    stage: 'publication',
    label: 'Publication through the editorial gate',
    owner: 'human',
    output: 'articles with status = published plus revision and audit rows',
    canPublish: true,
  },
] as const;

export interface GateInput {
  slug?: string;
  title: string;
  dek?: string | null;
  body: string;
  division: Division;
  angle?: string | null;
  sources?: readonly string[];
  /** Primary source text, when available, for the quotation and figure checks. */
  evidence?: string | null;
  aiAssisted?: boolean;
  /** Name of the person who checked the facts against the sources. */
  factCheckedBy?: string | null;
  /** Name of the editor who reviewed the article before publication. */
  reviewedBy?: string | null;
  /** Short record of what the editorial review covered. */
  reviewRecord?: string | null;
  /** Where the piece came from. Automated origins need explicit human sign-off. */
  origin?: 'human' | 'automated';
}

export interface GateIssue {
  rule: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface GateResult {
  version: string;
  ok: boolean;
  errors: GateIssue[];
  warnings: GateIssue[];
  checks: {
    chars: number;
    words: number;
    paragraphs: number;
    sources: number;
    sourceHosts: number;
    readingSeconds: number;
  };
  voice: VoiceAssessment;
}

export function normaliseBody(body: string): string {
  return body.replace(/\r\n?/g, '\n').trim();
}

function stripPunctuation(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

const PLACEHOLDER_RE = /\b(?:TODO|TBD|TBA)\b|lorem ipsum|\[(?:insert|link|source|citation|name|date)[^\]]*\](?!\()/i;
const SCAFFOLD_RE =
  /Newsroom draft\. Every claim below|Prepared by the automated research desk|^>\s*(?:Draft from the research desk|Investigation draft\.|Project draft\.|Lab draft\.)/im;
const CLICKBAIT_RE =
  /\b(?:you won[’']?t believe|this one weird|shocking|mind[- ]blowing|game[- ]changer|must[- ]see|unbelievable|insane)\b/i;
const FIRST_PERSON = /\b(?:we|i)\s+(?:have\s+)?(?:tested|benchmarked|measured|ran|installed|reviewed)\b(?!\s*(?:not|nothing))/i;

/**
 * Run every check. Errors block publication; warnings are shown to the editor
 * and do not block.
 */
export function evaluateEditorialGate(input: GateInput): GateResult {
  const errors: GateIssue[] = [];
  const warnings: GateIssue[] = [];
  const add = (rule: string, severity: GateIssue['severity'], message: string) =>
    (severity === 'error' ? errors : warnings).push({ rule, severity, message });

  const body = normaliseBody(input.body ?? '');
  const title = (input.title ?? '').trim();
  const dek = (input.dek ?? '').trim();
  const angle = (input.angle ?? '').trim();
  const aiAssisted = Boolean(input.aiAssisted);
  const automated = aiAssisted || input.origin === 'automated';

  // 1. Brand voice, sources, quotations, figures, angle (voice-1.0.0).
  const voice = assessArticle({
    title,
    dek: dek || null,
    body,
    division: input.division,
    angle,
    sources: input.sources,
    evidence: input.evidence ?? null,
    forPublication: true,
  });
  for (const issue of voice.issues) {
    add(issue.rule, issue.severity, issue.message);
  }

  // 2. Structure and minimum substance.
  const words = body.split(/\s+/).filter(Boolean).length;
  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  const chars = body.length;
  const sources = voice.sources;
  const hosts = new Set<string>();
  for (const url of sources) {
    try {
      hosts.add(new URL(url).hostname.toLowerCase());
    } catch {
      // A malformed URL is caught by the voice/link checks; ignore here.
    }
  }

  if (chars < 1200) add('gate.too-short', 'error', `The body is ${chars} characters. A publishable article needs at least 1,200.`);
  if (words < 180) add('gate.too-few-words', 'error', `The body is ${words} words. A publishable article needs at least 180.`);
  if (paragraphs.length < 3) add('gate.too-few-paragraphs', 'error', 'The body has fewer than three paragraphs.');
  if (title.length < 15 || title.length > 120) {
    add('gate.title-length', 'error', `The headline is ${title.length} characters. Keep it between 15 and 120.`);
  }
  if (!dek) add('gate.no-dek', 'error', 'A published article needs a standfirst.');
  else if (dek.length < 20 || dek.length > 340) {
    add('gate.dek-length', 'error', `The standfirst is ${dek.length} characters. Keep it between 20 and 340.`);
  }
  if (angle.length < 12) add('gate.angle-thin', 'error', 'The editorial angle is missing or too short to explain why the story matters.');

  // 3. No duplicated page furniture in the body.
  if (/^\s*#\s+\S/.test(body)) {
    add('gate.body-duplicates-title', 'error', 'The body starts with a level-one heading that repeats the page headline. Remove it.');
  }
  const firstParagraph = paragraphs[0] ?? '';
  if (dek && stripPunctuation(firstParagraph) === stripPunctuation(dek)) {
    add('gate.body-repeats-dek', 'error', 'The opening paragraph repeats the standfirst word for word. The page already prints it.');
  }

  // 4. No unfinished or machine scaffolding text.
  if (PLACEHOLDER_RE.test(body) || PLACEHOLDER_RE.test(title)) {
    add('gate.placeholder-text', 'error', 'The article still contains placeholder text (TODO, TBD or an unfilled bracket).');
  }
  if (SCAFFOLD_RE.test(body)) {
    add('gate.draft-scaffold', 'error', 'The body still carries the automated draft banner or footer. Replace it with edited copy.');
  }

  // 5. Headline discipline.
  if (CLICKBAIT_RE.test(`${title}\n${dek}`)) {
    add('gate.clickbait', 'error', 'The headline or standfirst uses clickbait language.');
  }
  if (/!/.test(title)) add('gate.title-exclamation', 'warning', 'The headline uses an exclamation mark. Use it only when it is earned.');

  // 6. Sources.
  if (sources.length === 0) {
    add('gate.no-sources', 'error', 'No https source is cited.');
  } else if (sources.length === 1) {
    add('gate.single-source', 'warning', 'The article rests on a single source. Confirm that one source is enough for these claims.');
  }
  if (sources.length > 1 && hosts.size === 1) {
    add('gate.single-host', 'warning', 'Every source link points at the same host. Check whether an independent source exists.');
  }
  const sourcesSection = body.match(/^##\s*Sources\b([\s\S]*)$/m);
  if (!sourcesSection) {
    add('gate.no-sources-section', 'error', 'Add a "## Sources" section listing the links.');
  } else if (!/https?:\/\//.test(sourcesSection[1] ?? '')) {
    add('gate.empty-sources-section', 'error', 'The "## Sources" section contains no links.');
  }

  // 7. Repetition: duplicated sentences or paragraphs.
  const sentenceSeen = new Map<string, number>();
  for (const paragraph of paragraphs) {
    // URLs are not prose; repeated link targets are not repeated sentences.
    const prose = paragraph.replace(/https?:\/\/[^\s)\]>"'`]+/g, ' ');
    const sentences = prose.match(/[^.!?\n]+[.!?]+/g) ?? [];
    for (const sentence of sentences) {
      const key = sentence.trim().toLowerCase();
      if (key.length < 70) continue;
      sentenceSeen.set(key, (sentenceSeen.get(key) ?? 0) + 1);
    }
  }
  const repeatedSentences = [...sentenceSeen.values()].filter((count) => count > 1).length;
  if (repeatedSentences > 0) add('gate.repeated-sentence', 'error', `${repeatedSentences} sentence(s) appear more than once. Cut the repetition.`);
  const seenParagraphs = new Set<string>();
  let repeatedParagraphs = 0;
  for (const paragraph of paragraphs) {
    const key = stripPunctuation(paragraph);
    if (key.length < 80) continue;
    if (seenParagraphs.has(key)) repeatedParagraphs += 1;
    seenParagraphs.add(key);
  }
  if (repeatedParagraphs > 0) add('gate.repeated-paragraph', 'error', 'A paragraph appears more than once.');

  // 8. Hands-on claims belong to the voice gate, flagged here too for clarity.
  if (FIRST_PERSON.test(body)) add('gate.hands-on-claim', 'error', 'The body claims first-hand testing that this publication did not do.');

  // 9. Human accountability. Automated drafts never publish without both a
  // named fact-checker and a named reviewing editor plus a review note.
  if (!(input.factCheckedBy ?? '').trim()) {
    add('gate.no-fact-checker', 'error', 'No named fact-checker. A person must confirm every claim against the cited source.');
  }
  if (!(input.reviewedBy ?? '').trim()) {
    add('gate.no-reviewer', 'error', 'No named reviewing editor.');
  }
  if (automated && !(input.reviewRecord ?? '').trim()) {
    add('gate.no-review-record', 'error', 'Automated or AI-assisted drafts need a recorded human editorial review note before publication.');
  }

  const readingSeconds = Math.max(1, Math.round((words / 230) * 60));
  return {
    version: GATE_VERSION,
    ok: errors.length === 0,
    errors,
    warnings,
    checks: {
      chars,
      words,
      paragraphs: paragraphs.length,
      sources: sources.length,
      sourceHosts: hosts.size,
      readingSeconds,
    },
    voice,
  };
}

/** Human-readable reason why an article may not be published automatically. */
export function describeGate(result: GateResult): string {
  const lines = [`Editorial gate ${result.version}: ${result.ok ? 'PASS' : 'FAIL'} (${result.errors.length} error(s), ${result.warnings.length} warning(s))`];
  for (const issue of result.errors) lines.push(`  error [${issue.rule}] ${issue.message}`);
  for (const issue of result.warnings) lines.push(`  warning [${issue.rule}] ${issue.message}`);
  return lines.join('\n');
}
