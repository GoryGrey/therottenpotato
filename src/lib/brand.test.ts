import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BRAND_IDENTITY,
  DEFAULT_VERDICT_BANDS,
  bandRange,
  lintCopy,
  passesVoice,
  validateVerdictBands,
  verdictFor,
} from './brand';

describe('official identity', () => {
  test('uses the approved slogan and statement', () => {
    expect(BRAND_IDENTITY.slogan).toBe("Your favorite tech company's least favorite website.");
    expect(BRAND_IDENTITY.statement).toContain('kissing anyone');
  });

  test('does not use the retired slogan anywhere in public templates', () => {
    const files = readdirSync('src/preview/ref').filter((name) => name.endsWith('.ts'));
    for (const file of files) {
      const text = readFileSync(join('src/preview/ref', file), 'utf8');
      expect(text.toLowerCase()).not.toContain('beneath the hype');
    }
  });
});

describe('verdict bands', () => {
  test('are continuous, ordered and cover the scale', () => {
    expect(validateVerdictBands(DEFAULT_VERDICT_BANDS)).toEqual([]);
    const mins = DEFAULT_VERDICT_BANDS.map((band) => band.min);
    expect(mins).toEqual([...mins].sort((a, b) => a - b));
    expect(mins[0]).toBe(0);
  });

  test('decimal scores fall in exactly one band', () => {
    const cases: [number, string][] = [
      [100, 'Golden Spud'],
      [90, 'Golden Spud'],
      [89.9, 'Crispy'],
      [80, 'Crispy'],
      [79.9, 'Decent Tater'],
      [70, 'Decent Tater'],
      [69.9, 'Half Baked'],
      [60, 'Half Baked'],
      [59.9, 'Getting Rotten'],
      [40, 'Getting Rotten'],
      [39.9, 'Buried'],
      [0, 'Buried'],
    ];
    for (const [score, label] of cases) {
      expect(verdictFor(score, 'rated').label).toBe(label);
    }
  });

  test('every score from 0 to 100 matches one band only', () => {
    for (let tenths = 0; tenths <= 1000; tenths += 1) {
      const score = tenths / 10;
      const matches = DEFAULT_VERDICT_BANDS.filter((band, index) => {
        const next = DEFAULT_VERDICT_BANDS[index + 1]?.min ?? 101;
        return score >= band.min && score < next;
      });
      expect(matches.length).toBe(1);
      expect(verdictFor(score, 'rated').key).toBe(matches[0]!.key);
    }
  });

  test('keeps provisional scores marked and never scores an unrated product', () => {
    expect(verdictFor(84.2, 'provisional').provisional).toBe(true);
    expect(verdictFor(84.2, 'provisional').label).toBe('Crispy');
    const unrated = verdictFor(null, 'unrated');
    expect(unrated.key).toBe('unrated');
    expect(unrated.label).toBe('Still in the Dirt');
    expect(unrated.provisional).toBe(false);
  });

  test('shows a readable range for each band', () => {
    expect(bandRange(DEFAULT_VERDICT_BANDS, DEFAULT_VERDICT_BANDS[4]!)).toBe('80–89.9');
    expect(bandRange(DEFAULT_VERDICT_BANDS, DEFAULT_VERDICT_BANDS[5]!)).toBe('90–100');
  });

  test('rejects a broken configuration', () => {
    const broken = [
      { key: 'a', min: 10, label: 'A', line: 'a', tone: 'golden' as const },
      { key: 'a', min: 10, label: 'B', line: 'b', tone: 'golden' as const },
    ];
    const problems = validateVerdictBands(broken);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join(' ')).toContain('not 0');
  });
});

describe('voice linter', () => {
  test('rejects the marketing phrases', () => {
    const sample = 'In today\u2019s rapidly evolving technological landscape, this cutting-edge, game-changing platform seamlessly integrates.';
    const issues = lintCopy(sample).filter((issue) => issue.severity === 'error');
    expect(issues.length).toBeGreaterThanOrEqual(4);
    expect(passesVoice(sample)).toBe(false);
  });

  test('accepts plain, specific writing with one swear word', () => {
    const sample =
      'Sony wants $700 for a console with no disc drive. The spec sheet is fine. The price is not, and the warranty is shorter than the one on the cheaper model. That is a bad deal, and saying so should not need a paragraph of hedging.';
    expect(passesVoice(sample)).toBe(true);
  });

  test('flags the retired vocabulary and em dash pile-ups', () => {
    const issues = lintCopy('The hype is real \u2014 the launch \u2014 the event \u2014 the queue.');
    expect(issues.some((issue) => issue.match.toLowerCase() === 'hype')).toBe(true);
    expect(issues.filter((issue) => issue.match === '\u2014').length).toBe(3);
  });

  test('public templates contain no banned phrase', () => {
    for (const file of readdirSync('src/preview/ref').filter((name) => name.endsWith('.ts'))) {
      const text = readFileSync(join('src/preview/ref', file), 'utf8');
      const errors = lintCopy(text).filter((issue) => issue.severity === 'error');
      expect({ file, errors }).toEqual({ file, errors: [] });
    }
    const format = readFileSync('src/lib/format.ts', 'utf8');
    expect(lintCopy(format).filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  test('public templates do not lean on the retired word', () => {
    let mentions = 0;
    for (const file of readdirSync('src/preview/ref').filter((name) => name.endsWith('.ts'))) {
      const text = readFileSync(join('src/preview/ref', file), 'utf8');
      mentions += (text.match(/\bhype\b/gi) ?? []).length;
    }
    expect(mentions).toBe(0);
  });
});
