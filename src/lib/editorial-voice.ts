import type { D1Database } from './d1';
import { exec } from './db';
import { BANNED_PHRASES, lintCopy } from './brand';

/**
 * Editorial voice pipeline, voice-1.0.0.
 *
 * The workflow has twelve named stages. Every stage carries its inputs forward:
 * a citation that exists at discovery still exists at publication, and a quote
 * that cannot be matched to the evidence never reaches a reader.
 *
 * What this module does NOT do: write prose from scratch. There is no language
 * model in the runtime. Composition is a versioned template filled with text
 * from the source feed and our own records, and an owner edits the draft before
 * publication. The voice stage refines only house scaffolding (headings, notes,
 * house sentences). It cannot rewrite a quotation or a number, because that is
 * how invented facts get into print. This limitation is documented in
 * docs/EDITORIAL_AUTOMATION.md.
 */

export const VOICE_VERSION = 'voice-1.0.0';

export type Division = 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs';

export type WorkflowStage =
  | 'discovery'
  | 'classification'
  | 'evidence'
  | 'fact_check'
  | 'story_selection'
  | 'angle'
  | 'composition'
  | 'voice_refinement'
  | 'final_fact_check'
  | 'approval'
  | 'publication'
  | 'correction_monitoring';

export interface StageDefinition {
  key: WorkflowStage;
  label: string;
  owner: 'automated' | 'human' | 'shared';
  /** What must be true before the stage can be marked complete. */
  gate: string;
}

export const WORKFLOW_STAGES: readonly StageDefinition[] = [
  { key: 'discovery', label: 'Source discovery', owner: 'automated', gate: 'A feed or repository item has a URL, a title and a date.' },
  { key: 'classification', label: 'Source classification', owner: 'automated', gate: 'The item has a division, a source and a product match if one exists.' },
  { key: 'evidence', label: 'Evidence extraction', owner: 'automated', gate: 'The source summary and every related URL are stored with the item.' },
  { key: 'fact_check', label: 'Factual verification', owner: 'human', gate: 'A person has read the primary source and confirmed the claim it supports.' },
  { key: 'story_selection', label: 'Story selection', owner: 'shared', gate: 'The item is worth a reader’s time, or it is dropped with a reason.' },
  { key: 'angle', label: 'Editorial angle', owner: 'human', gate: 'One sentence says why this is interesting, surprising, useful or questionable.' },
  { key: 'composition', label: 'Article composition', owner: 'shared', gate: 'A draft body exists, with citations, built from the evidence.' },
  { key: 'voice_refinement', label: 'Brand voice refinement', owner: 'shared', gate: 'The house text uses the published voice, and no fact or quotation has changed.' },
  { key: 'final_fact_check', label: 'Final factual verification', owner: 'human', gate: 'Every number and quotation matches a cited source, after the voice edit.' },
  { key: 'approval', label: 'Editorial approval', owner: 'human', gate: 'The gate in scripts/publish-article.ts passes and an editor signs off.' },
  { key: 'publication', label: 'Publication', owner: 'human', gate: 'Status is published, the audit row is written, the article is not a demo.' },
  { key: 'correction_monitoring', label: 'Correction monitoring', owner: 'human', gate: 'A correction changes the record and the note, never silently.' },
];

export interface DivisionGuidance {
  purpose: string;
  required: readonly string[];
  forbidden: readonly string[];
  /** House scaffolding for a draft. No facts, no claims. */
  draftNote: string;
  anglePrompt: string;
}

export const DIVISION_GUIDANCE: Record<Division, DivisionGuidance> = {
  daily_rot: {
    purpose: 'Technology news without the press release. Say what happened, what the document says and why the reader should care.',
    required: ['A primary source link and its date', 'A plain statement of what changed', 'One line on who is affected'],
    forbidden: ['Repeating the press release as if it were reporting', 'A conclusion the source does not support', 'Predictions presented as facts'],
    draftNote: 'Draft from the research desk. The facts below are quoted from the source; the argument has to wait for an editor.',
    anglePrompt: 'What does this change for somebody who has to spend money on it?',
  },
  deep_fried: {
    purpose: 'The claim, the measurement and the document trail. Evidence first, jokes second, and no accusation without a receipt.',
    required: ['The exact claim as published, quoted', 'What evidence would settle it', 'The limitation of the analysis'],
    forbidden: ['An accusation without a citation', 'A benchmark we did not run, described as ours', 'Innuendo used in place of a document'],
    draftNote: 'Investigation draft. The claim is quoted, the evidence is listed, and nobody has concluded anything yet.',
    anglePrompt: 'Which part of the claim is testable, and who does it cost money?',
  },
  fresh_spuds: {
    purpose: 'Small projects and odd hardware, found early. Curiosity, not a launch schedule.',
    required: ['A link to the project or document itself', 'What it does, in one plain sentence', 'What is still missing or unproven'],
    forbidden: ['“Game changer” language', 'A vendor’s roadmap treated as shipped', 'A GitHub star count used as evidence of quality'],
    draftNote: 'Project draft. The link is the source; the description comes from the project page, not from a newsletter.',
    anglePrompt: 'Why is this interesting to somebody who does not work at the company?',
  },
  labs: {
    purpose: 'Our own bench, our own numbers. Less talking, more testing, method published next to the result.',
    required: ['The method, the hardware and the run conditions', 'Raw results with units', 'What could invalidate the result'],
    forbidden: ['A number without a method', 'Borrowed benchmarks presented as ours', 'A result that cannot be reproduced from the published steps'],
    draftNote: 'Lab draft. Every number below must have a method and a run log before publication.',
    anglePrompt: 'What question does this test answer that marketing cannot?',
  },
};

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const ALTERS = [
  'ALTER TABLE articles ADD COLUMN voice_status TEXT',
  'ALTER TABLE articles ADD COLUMN voice_version TEXT',
  'ALTER TABLE articles ADD COLUMN angle TEXT',
  'ALTER TABLE articles ADD COLUMN angle_note TEXT',
  'ALTER TABLE articles ADD COLUMN fact_check_status TEXT',
  'ALTER TABLE articles ADD COLUMN workflow_stage TEXT',
];

const ready = new WeakMap<object, Promise<void>>();

/** Idempotent column creation, same pattern as article-media.ts. */
export function ensureEditorialVoiceSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    for (const statement of ALTERS) {
      try {
        await exec(db, statement);
      } catch (error) {
        const message = String((error as Error)?.message ?? error).toLowerCase();
        if (message.includes('duplicate column')) continue;
        throw error;
      }
    }
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Evidence helpers
// ---------------------------------------------------------------------------

export function extractUrls(markdown: string): string[] {
  return [...new Set(markdown.match(/https:\/\/[^\s)\]"'>]+/g) ?? [])];
}

export function extractBlockQuotes(markdown: string): string[] {
  const quotes: string[] = [];
  const houseNotes = new Set(Object.values(DIVISION_GUIDANCE).map((guidance) => normalise(guidance.draftNote)));
  for (const line of markdown.split('\n')) {
    const trimmed = line.replace(/^>\s?/, '').trim();
    if (!line.startsWith('>') || trimmed.length <= 40) continue;
    // The house banner is our own note, not a quotation from anybody.
    if (houseNotes.has(normalise(trimmed))) continue;
    if (/^(?:Draft|Investigation|Project|Lab) draft\b/i.test(trimmed)) continue;
    quotes.push(trimmed);
  }
  for (const match of markdown.matchAll(/[“"]([^”"]{50,400})[”"]/g)) quotes.push(match[1]!.trim());
  return quotes;
}

export function extractNumbers(text: string): string[] {
  return [...new Set((text.match(/\b\d+(?:[.,]\d+)?\b/g) ?? []).map((token) => token.replace(',', '.')))];
}

/**
 * Numbers that read as measurements or claims. Model names, standards and
 * version strings are not claims: "802.11ax", "RTX 3090" and "v0.7.0" are
 * identifiers, and flagging them as unsupported figures teaches an editor to
 * ignore the check.
 */
export function claimNumbers(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const next = text[end] ?? '';
    const previous = start > 0 ? text[start - 1] ?? '' : '';
    if (/[a-zA-Z]/.test(next)) continue; // 802.11ax, 5V, 40GB
    if (/[a-zA-Z]/.test(previous)) continue; // RTX3090, v0
    if (next === '.' && /\d/.test(text[end + 1] ?? '')) continue; // version triple
    // A day number followed by a month name is a date, not a measurement.
    if (/^\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(text.slice(end, end + 12))) continue;
    found.push(match[0].replace(',', '.'));
  }
  return [...new Set(found)];
}

function normalise(text: string): string {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Angle
// ---------------------------------------------------------------------------

export interface AngleSuggestion {
  angle: string;
  note: string;
}

/**
 * Suggest an angle from the evidence that exists. This is a prompt for the
 * editor, not an editorial decision: it names what kind of story the item looks
 * like, and records why. The editor may replace it, and must do so before
 * publication.
 */
export function suggestAngle(input: { title: string; summary?: string | null; division: Division }): AngleSuggestion {
  const text = `${input.title} ${input.summary ?? ''}`.toLowerCase();
  const rules: { test: RegExp; angle: string; note: string }[] = [
    {
      test: /without (a|an|the|nvidia|paying|buying)|no (licen|subscription|fee)|reverse[- ]engineer|unlock/,
      angle: 'The workaround is the story, not the product.',
      note: 'The claim is that a restriction can be bypassed. That needs the document or the code, not a demo video.',
    },
    {
      test: /deal|discount|save \$|price cut|lowest price|now \$\d/,
      angle: 'A price move, not a product story.',
      note: 'Commerce items are only worth publishing when the price change says something about the market. Otherwise they are advertising.',
    },
    {
      test: /bug report|maintainer|policy|ban|suspend|moderat/,
      angle: 'A policy meeting reality: who carries the cost of the rule?',
      note: 'The interesting part is the friction between a stated rule and what people actually do.',
    },
    {
      test: /release|version \d|v\d+\.\d+|update|driver|kernel|mesa|linux \d/,
      angle: 'What the change actually enables, and what it still cannot do.',
      note: 'Release notes are a starting point. The story is the capability, with the limitation stated.',
    },
    {
      test: /benchmark|performance|faster|slower|speed|tflops|fps/,
      angle: 'The number is the claim. Where is the method?',
      note: 'Report the measurement, the conditions and who ran it. A vendor figure is not a finding.',
    },
  ];
  for (const rule of rules) {
    if (rule.test.test(text)) return { angle: rule.angle, note: rule.note };
  }
  return {
    angle: input.division === 'labs' ? 'The test question, stated up front.' : 'What changed, and who has to live with it.',
    note: 'No strong signal in the title. The editor decides whether this deserves a reader’s time.',
  };
}

// ---------------------------------------------------------------------------
// Voice assessment
// ---------------------------------------------------------------------------

export interface VoiceIssue {
  rule: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface VoiceAssessment {
  version: string;
  stage: WorkflowStage;
  ok: boolean;
  issues: VoiceIssue[];
  sources: string[];
  quoteCount: number;
  numberCount: number;
}

export interface AssessInput {
  title: string;
  dek?: string | null;
  body: string;
  division: Division;
  angle?: string | null;
  /** Source URLs the editor says they checked. */
  sources?: readonly string[];
  /** The source text, when available. Quotes and figures must appear in it. */
  evidence?: string | null;
  /** Publication is stricter than drafting. */
  forPublication?: boolean;
}

const FIRST_PERSON_TESTING =
  /\b(?:we|i)\s+(?:have\s+)?(?:tested|benchmarked|measured|ran|installed|reviewed)\b(?!\s*(?:not|nothing))/gi;
const NEGATED_TESTING = /\b(?:we|i)\s+(?:have|had|did)\s+not\s+(?:test|benchmark|measure|run|install|review)\b|\bnot\s+tested\b|\bhave not\s+run\b/gi;

/**
 * Check a draft or a published article. Every error blocks publication; every
 * warning needs a person to look at it and decide.
 */
export function assessArticle(input: AssessInput): VoiceAssessment {
  const issues: VoiceIssue[] = [];
  const body = input.body;
  const sources = [...new Set([...(input.sources ?? []), ...extractUrls(body)])];
  const add = (rule: string, severity: VoiceIssue['severity'], message: string) =>
    issues.push({ rule, severity, message });

  // 1. Marketing language and machine cadence.
  for (const issue of lintCopy(`${input.title}\n${input.dek ?? ''}\n${body}`)) {
    add(issue.rule, issue.severity, `${issue.match}: ${issue.hint}`);
  }

  // 2. Sources survive every stage.
  const cited = extractUrls(body);
  if (cited.length === 0) add('no-sources', 'error', 'The body cites no https source. A factual article must carry its evidence.');
  if (input.sources && input.sources.length > 0) {
    const missing = input.sources.filter((url) => !body.includes(url));
    if (missing.length > 0) add('source-missing', 'error', `The body no longer cites: ${missing.join(', ')}`);
  }
  if (input.forPublication && !/^##\s*Sources\b/m.test(body)) {
    add('no-sources-section', 'error', 'Published articles need a "## Sources" section with the links.');
  }

  // 3. No invented experience.
  for (const match of body.matchAll(FIRST_PERSON_TESTING)) {
    const window = body.slice(Math.max(0, (match.index ?? 0) - 40), (match.index ?? 0) + 80);
    if (NEGATED_TESTING.test(window)) continue;
    add('testing-claim', 'error', `"${match[0]}" claims hands-on work. Say who ran it, or say we did not.`);
  }
  NEGATED_TESTING.lastIndex = 0;

  // 4. Quotations are attributed, and match the evidence when we have it.
  const quotes = extractBlockQuotes(body);
  const evidence = input.evidence ? normalise(input.evidence) : null;
  for (const quote of quotes) {
    const index = body.indexOf(quote);
    // Attribution must sit in the same paragraph as the quotation. A source
    // link three paragraphs down does not tell the reader who said it.
    let context = '';
    if (index >= 0) {
      const start = body.lastIndexOf('\n\n', index) + 2;
      const end = body.indexOf('\n\n', index + quote.length);
      context = body.slice(start, end === -1 ? body.length : end);
    }
    const attributed = /https:\/\/|said|says|wrote|according to|told|statement|report/i.test(context);
    if (!attributed) add('quote-unattributed', 'error', `A quotation has no named source nearby: “${quote.slice(0, 60)}…”`);
    if (evidence) {
      const sample = normalise(quote).slice(0, 70);
      if (sample.length > 20 && !evidence.includes(sample)) {
        add('quote-not-in-evidence', 'error', `A quotation does not appear in the cited source: “${quote.slice(0, 60)}…”`);
      }
    }
  }

  // 5. Figures come from the evidence, not from the writer's head.
  if (evidence) {
    const evidenceNumbers = new Set(extractNumbers(input.evidence ?? ''));
    // URL paths and article ids are not claims.
    const prose = body.replace(/https:\/\/[^\s)\]"'>]+/g, ' ');
    for (const token of claimNumbers(prose)) {
      if (evidenceNumbers.has(token)) continue;
      // Years, small counts and ordinals are structural rather than evidence.
      if (/^(?:19|20)\d\d$/.test(token)) continue;
      if (Number(token) <= 12) continue;
      add('number-not-in-evidence', 'error', `The figure ${token} is not in any cited source.`);
    }
  }

  // 6. An angle is required before publication, never for a raw draft.
  if (input.forPublication && !(input.angle ?? '').trim()) {
    add('angle-missing', 'error', 'No editorial angle. One sentence: why does this matter?');
  }

  // 7. A provisional score must stay labelled as provisional.
  if (/spudscore/i.test(body)) {
    const mentions = body.match(/provisional/gi)?.length ?? 0;
    const scoreMention = /\b\d{1,3}(?:\.\d)?\b/.test(body);
    if (scoreMention && mentions === 0) {
      add('provisional-unmarked', 'warning', 'A SpudScore is mentioned without saying whether it is rated or provisional.');
    }
  }

  const errors = issues.filter((issue) => issue.severity === 'error');
  return {
    version: VOICE_VERSION,
    stage: input.forPublication ? 'approval' : 'voice_refinement',
    ok: errors.length === 0,
    issues,
    sources,
    quoteCount: quotes.length,
    numberCount: extractNumbers(body).length,
  };
}

// ---------------------------------------------------------------------------
// Voice refinement (house text only)
// ---------------------------------------------------------------------------

export interface Refinement {
  body: string;
  changes: { from: string; to: string }[];
}

/**
 * Safe style pass. It rewrites only our own scaffolding lines, which carry no
 * facts: the draft banner and the "prepared by" footer. Quoted source text,
 * numbers and links are never touched, so the refinement cannot invent or
 * delete a claim.
 */
export function refineHouseText(body: string, division: Division): Refinement {
  const changes: Refinement['changes'] = [];
  const replacements: [RegExp, string][] = [
    [
      /^> Newsroom draft\. Every claim below comes from the linked source or our own product record\. Check both before approval\.$/m,
      `> ${DIVISION_GUIDANCE[division].draftNote}`,
    ],
    [
      /_Prepared by the automated research desk\. Human editing is required before publication\._$/m,
      '_The research desk wrote the scaffolding. A person writes the argument, then signs it off._',
    ],
  ];
  let next = body;
  for (const [pattern, replacement] of replacements) {
    const match = next.match(pattern);
    if (!match) continue;
    next = next.replace(pattern, replacement);
    changes.push({ from: match[0], to: replacement });
  }
  return { body: next, changes };
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

export interface VoiceRecord {
  angle: string | null;
  angleNote: string | null;
  status: 'pending' | 'passed' | 'flagged';
  stage: WorkflowStage;
  factCheck: 'unchecked' | 'verified' | 'failed';
}

export async function recordVoice(db: D1Database, articleId: string, assessment: VoiceAssessment, record: VoiceRecord): Promise<void> {
  await ensureEditorialVoiceSchema(db);
  await exec(
    db,
    // COALESCE keeps the recorded "why this story" when a later stage passes no
    // note; publishing must never erase the editorial angle.
    `UPDATE articles SET voice_status = ?, voice_version = ?, angle = ?, angle_note = COALESCE(?, angle_note), fact_check_status = ?, workflow_stage = ? WHERE id = ?`,
    [record.status, assessment.version, record.angle, record.angleNote, record.factCheck, record.stage, articleId],
  );
}

/** Mark a stored draft as checked, without publishing it. */
export async function auditStoredDraft(
  db: D1Database,
  articleId: string,
  input: Omit<AssessInput, 'forPublication'>,
): Promise<VoiceAssessment> {
  const assessment = assessArticle({ ...input, forPublication: false });
  await recordVoice(db, articleId, assessment, {
    angle: input.angle ?? null,
    angleNote: null,
    status: assessment.ok ? 'passed' : 'flagged',
    stage: 'voice_refinement',
    factCheck: 'unchecked',
  });
  return assessment;
}
