import { describe, expect, test } from 'bun:test';
import { GATE_VERSION, PIPELINE_STAGES, evaluateEditorialGate } from './editorial-gate';

const LINK = 'https://example.org/source-report';

const PARAGRAPH_A =
  'A small hardware team published a firmware update on Tuesday that changes how the controller handles sleep states. ' +
  'The release note lists two fixes and one known problem: some machines still wake by themselves after the update. ' +
  'The team says a second patch is planned for January, and that users can roll back to the previous release. ' +
  'The note also asks owners to send a diagnostic file if the problem survives the update, which is a sensible way to collect evidence.';
const PARAGRAPH_B =
  'The change matters because the controller sits between the battery and the rest of the board. A wrong sleep state drains ' +
  'the battery in a day or two, which is why the complaint thread kept growing. The fix is narrow, but it addresses the ' +
  'most visible symptom rather than the cause, and the note does not pretend otherwise. Owners of the previous revision ' +
  'get the same patch, although the team warns that one of the two fixes does not apply to that board.';
const PARAGRAPH_C =
  'There is no independent measurement yet. The team published its own before-and-after numbers, which are a useful starting ' +
  'point but not a test. We asked two owners of the affected machine whether the update changed anything; neither had data ' +
  'beyond a rough battery estimate. That is worth saying plainly. A second measurement with a power meter would settle the ' +
  'question, and until then the sensible advice is to update and watch the battery graph for a week.';
const SOURCES = `\n\n## Sources\n\n- ${LINK}\n`;

function goodBody(): string {
  return `${PARAGRAPH_A}\n\n${PARAGRAPH_B}\n\n${PARAGRAPH_C}${SOURCES}`;
}

const base = {
  slug: 'test-story',
  title: 'A small firmware update fixes one sleep bug and admits the rest',
  dek: 'The controller patch lands with two fixes, one known problem and no independent numbers.',
  body: goodBody(),
  division: 'daily_rot' as const,
  angle: 'The interesting part is what the release note admits it has not fixed.',
  factCheckedBy: 'Editorial Desk',
  reviewedBy: 'Editorial Desk',
  reviewRecord: 'Read the release note and checked every figure against it.',
};

describe('editorial quality gate', () => {
  test('a complete, sourced, human-reviewed article passes', () => {
    const result = evaluateEditorialGate(base);
    expect(result.version).toBe(GATE_VERSION);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.warnings.map((w) => w.rule)).toContain('gate.single-source');
    expect(result.checks.paragraphs).toBeGreaterThanOrEqual(3);
    expect(result.checks.sources).toBe(1);
  });

  test('pipeline keeps research, generation, verification, review and publication separate', () => {
    expect(PIPELINE_STAGES.map((stage) => stage.stage)).toEqual([
      'research',
      'draft_generation',
      'factual_verification',
      'editorial_review',
      'publication',
    ]);
    expect(PIPELINE_STAGES.filter((stage) => stage.canPublish).map((stage) => stage.stage)).toEqual(['publication']);
    expect(PIPELINE_STAGES.filter((stage) => stage.owner === 'automated').every((stage) => !stage.canPublish)).toBe(true);
  });

  test('an automated draft cannot publish without human review', () => {
    const result = evaluateEditorialGate({
      ...base,
      aiAssisted: true,
      origin: 'automated',
      factCheckedBy: null,
      reviewedBy: null,
      reviewRecord: null,
    });
    expect(result.ok).toBe(false);
    const rules = result.errors.map((e) => e.rule);
    expect(rules).toContain('gate.no-fact-checker');
    expect(rules).toContain('gate.no-reviewer');
    expect(rules).toContain('gate.no-review-record');
  });

  test('an AI-assisted draft with both sign-offs and a review note passes', () => {
    const result = evaluateEditorialGate({
      ...base,
      aiAssisted: true,
      origin: 'automated',
      factCheckedBy: 'A. Editor',
      reviewedBy: 'B. Editor',
      reviewRecord: 'Checked each claim against the release note; rewrote the opening.',
    });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  test('rejects a body that starts with a duplicate level-one title', () => {
    const result = evaluateEditorialGate({ ...base, body: `# A headline again\n\n${goodBody()}` });
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.rule)).toContain('gate.body-duplicates-title');
  });

  test('rejects a body that repeats the standfirst as its opening paragraph', () => {
    const result = evaluateEditorialGate({ ...base, body: `${base.dek}\n\n${goodBody()}` });
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.rule)).toContain('gate.body-repeats-dek');
  });

  test('rejects placeholder text, draft banners and clickbait', () => {
    const placeholder = evaluateEditorialGate({ ...base, body: `${goodBody()}\n\nTODO add a quote.\n` });
    expect(placeholder.errors.map((e) => e.rule)).toContain('gate.placeholder-text');
    const scaffold = evaluateEditorialGate({ ...base, body: `> Draft from the research desk.\n\n${goodBody()}` });
    expect(scaffold.errors.map((e) => e.rule)).toContain('gate.draft-scaffold');
    const bait = evaluateEditorialGate({ ...base, title: 'You won’t believe what this firmware update does' });
    expect(bait.errors.map((e) => e.rule)).toContain('gate.clickbait');
  });

  test('rejects a short article, missing standfirst and thin angle', () => {
    const result = evaluateEditorialGate({ ...base, body: `Too short. See ${LINK}`, dek: null, angle: 'Why?' });
    expect(result.ok).toBe(false);
    const rules = result.errors.map((e) => e.rule);
    expect(rules).toContain('gate.too-short');
    expect(rules).toContain('gate.no-dek');
    expect(rules).toContain('gate.angle-thin');
    expect(rules).toContain('gate.too-few-paragraphs');
  });

  test('rejects a missing Sources section and an empty one', () => {
    const noSection = evaluateEditorialGate({
      ...base,
      body: `${PARAGRAPH_A}\n\n${PARAGRAPH_B}\n\n${PARAGRAPH_C}\n\nRead ${LINK} for the release note.`,
    });
    expect(noSection.errors.map((e) => e.rule)).toContain('gate.no-sources-section');
    const emptySection = evaluateEditorialGate({
      ...base,
      body: `${PARAGRAPH_A}\n\n${PARAGRAPH_B}\n\n${PARAGRAPH_C}\n\nSee ${LINK}.\n\n## Sources\n\nNone yet.\n`,
    });
    expect(emptySection.errors.map((e) => e.rule)).toContain('gate.empty-sources-section');
  });

  test('rejects repeated sentences and invented hands-on testing', () => {
    const repeated = `${PARAGRAPH_A} ${PARAGRAPH_A}\n\n${PARAGRAPH_B}\n\n${PARAGRAPH_C}${SOURCES}`;
    const result = evaluateEditorialGate({ ...base, body: repeated });
    expect(result.errors.map((e) => e.rule)).toContain('gate.repeated-sentence');
    const handsOn = evaluateEditorialGate({
      ...base,
      body: `We tested the machine for a week and it worked fine. ${goodBody()}`,
    });
    expect(handsOn.errors.map((e) => e.rule).some((rule) => rule === 'testing-claim' || rule === 'gate.hands-on-claim')).toBe(true);
  });

  test('normalises Windows line endings before checking', () => {
    const crlf = goodBody().replace(/\n/g, '\r\n');
    const result = evaluateEditorialGate({ ...base, body: crlf });
    expect(result.ok).toBe(true);
  });
});
