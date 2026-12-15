import { describe, expect, test } from 'bun:test';
import {
  DIVISION_GUIDANCE,
  WORKFLOW_STAGES,
  VOICE_VERSION,
  assessArticle,
  extractBlockQuotes,
  refineHouseText,
  suggestAngle,
} from './editorial-voice';

const SOURCE = 'https://www.phoronix.com/news/Linux-BRCMAX-RFC-Driver';

const goodBody = `The BRCMAX driver posted to the kernel mailing list this weekend supports the 802.11ax cores in Broadcom's BCM47622 chipsets.

It was written by reverse engineering the vendor module, according to the patch series. The author says the host runs the MAC, and there is no firmware CPU.

## What remains uncertain

HE rates as a station, MU-MIMO and OFDMA are listed as not done. Nobody outside the author has reviewed it.

## Sources

- Phoronix, 14 December 2026: ${SOURCE}
`;

function rules(body: string, extra: Partial<Parameters<typeof assessArticle>[0]> = {}) {
  return assessArticle({
    title: 'BRCMAX driver arrives',
    dek: null,
    body,
    division: 'fresh_spuds',
    angle: 'A closed driver becomes an open one.',
    sources: [SOURCE],
    forPublication: true,
    ...extra,
  });
}

describe('workflow', () => {
  test('has the twelve named stages in order', () => {
    expect(WORKFLOW_STAGES.map((stage) => stage.key)).toEqual([
      'discovery',
      'classification',
      'evidence',
      'fact_check',
      'story_selection',
      'angle',
      'composition',
      'voice_refinement',
      'final_fact_check',
      'approval',
      'publication',
      'correction_monitoring',
    ]);
    expect(VOICE_VERSION).toBe('voice-1.0.0');
  });

  test('every division has guidance with a required and a forbidden element', () => {
    for (const division of ['daily_rot', 'deep_fried', 'fresh_spuds', 'labs'] as const) {
      expect(DIVISION_GUIDANCE[division].required.length).toBeGreaterThan(0);
      expect(DIVISION_GUIDANCE[division].forbidden.length).toBeGreaterThan(0);
      expect(DIVISION_GUIDANCE[division].draftNote.length).toBeGreaterThan(20);
    }
  });
});

describe('voice checks', () => {
  test('accepts a sourced article with an angle', () => {
    const result = rules(goodBody);
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.ok).toBe(true);
  });

  test('rejects marketing filler', () => {
    const result = rules(goodBody.replace('It was written', 'This revolutionary driver was written'));
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.rule === 'banned-phrase')).toBe(true);
  });

  test('rejects a quotation that is not in the cited source', () => {
    const body = goodBody.replace(
      '## What remains uncertain',
      '> "This is the greatest wireless driver ever written and it will change everything."\n\n## What remains uncertain',
    );
    const result = rules(body, { evidence: 'The author posted a patch series. HE rates are not done.' });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.rule === 'quote-not-in-evidence')).toBe(true);
  });

  test('rejects an unattributed quotation', () => {
    const body = goodBody.replace('## What remains uncertain', '> "Nobody has reviewed this code at all, and the author knows it."\n\n## What remains uncertain');
    const result = rules(body);
    expect(result.issues.some((issue) => issue.rule === 'quote-unattributed')).toBe(true);
  });

  test('rejects a hands-on testing claim', () => {
    const result = rules(goodBody.replace('Nobody outside the author', 'We tested it on three routers. Nobody outside the author'));
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.rule === 'testing-claim')).toBe(true);
  });

  test('allows an explicit disclaimer that we did not test it', () => {
    const result = rules(goodBody.replace('Nobody outside the author', 'We have not tested it. Nobody outside the author'));
    expect(result.issues.filter((issue) => issue.rule === 'testing-claim')).toEqual([]);
  });

  test('rejects a figure that is not in the evidence', () => {
    const result = rules(goodBody.replace('supports the 802.11ax cores', 'supports the 802.11ax cores at 27.4 dBm'), {
      evidence: 'The author posted a patch series describing two slices of the BCM47622.',
    });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.rule === 'number-not-in-evidence')).toBe(true);
  });

  test('accepts a figure that is in the evidence', () => {
    const result = rules(goodBody.replace('supports the 802.11ax cores', 'supports the 802.11ax cores at 27.4 dBm'), {
      evidence: 'The radio is rated at 27.4 dBm.',
    });
    expect(result.issues.some((issue) => issue.rule === 'number-not-in-evidence')).toBe(false);
  });

  test('requires an angle before publication', () => {
    const result = rules(goodBody, { angle: '' });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.rule === 'angle-missing')).toBe(true);
  });

  test('warns when a SpudScore is quoted without its provisional status', () => {
    const result = rules(goodBody.replace('## What remains uncertain', 'Our SpudScore for this product is 82.1.\n\n## What remains uncertain'));
    expect(result.issues.some((issue) => issue.rule === 'provisional-unmarked')).toBe(true);
  });

  test('rejects a body that drops a declared source', () => {
    const result = rules(goodBody.replace(SOURCE, ''), { sources: [SOURCE] });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.rule === 'source-missing')).toBe(true);
  });

  test('requires a Sources section for publication', () => {
    const result = rules(goodBody.replace('## Sources', '## Links'));
    expect(result.issues.some((issue) => issue.rule === 'no-sources-section')).toBe(true);
  });

  test('drafts do not need an angle, publication does', () => {
    const draft = assessArticle({ title: 'x', body: goodBody, division: 'daily_rot', sources: [SOURCE] });
    expect(draft.issues.some((issue) => issue.rule === 'angle-missing')).toBe(false);
  });
});

describe('refinement and angles', () => {
  test('refines house text without touching citations', () => {
    const body = `> Newsroom draft. Every claim below comes from the linked source or our own product record. Check both before approval.\n\nA line from the source.\n\n_Prepared by the automated research desk. Human editing is required before publication._\n\n## Sources\n\n- ${SOURCE}\n`;
    const result = refineHouseText(body, 'deep_fried');
    expect(result.changes.length).toBe(2);
    expect(result.body).toContain(SOURCE);
    expect(result.body).toContain(DIVISION_GUIDANCE.deep_fried.draftNote);
    expect(result.body).toContain('A line from the source.');
  });

  test('leaves an already-refined body unchanged', () => {
    const result = refineHouseText(goodBody, 'daily_rot');
    expect(result.changes).toEqual([]);
    expect(result.body).toBe(goodBody);
  });

  test('suggests a workaround angle for a locking story', () => {
    expect(suggestAngle({ title: 'Project splits an RTX 3090 without Nvidia vGPU', division: 'deep_fried' }).angle).toMatch(/workaround/i);
  });

  test('suggests a price angle for a deal story', () => {
    expect(suggestAngle({ title: 'Save $160 on 32GB DDR5 at its lowest price', division: 'daily_rot' }).angle).toMatch(/price move/i);
  });

  test('block quotes are found in both forms', () => {
    const quotes = extractBlockQuotes('> This is a long quoted sentence taken from the source document.\n\n“Another long quotation that runs past the minimum length we require.”');
    expect(quotes.length).toBe(2);
  });
});
