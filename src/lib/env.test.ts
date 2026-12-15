import { describe, expect, test } from 'bun:test';
import { assertRuntimeConfig, isDemo, resolveAppEnvironment, validateRuntimeConfig } from './env';

const GOOD_SECRET = 'S3q9mZ0jXy2fQ8vN1cL7hT4wR6pB5kD0uA9eG3sV2nM';

describe('runtime configuration guard', () => {
  test('APP_ENV normalisation accepts the documented names and rejects nonsense', () => {
    expect(resolveAppEnvironment(undefined)).toBe('development');
    expect(resolveAppEnvironment('')).toBe('development');
    expect(resolveAppEnvironment('dev')).toBe('development');
    expect(resolveAppEnvironment('staging')).toBe('staging');
    expect(resolveAppEnvironment('PROD')).toBe('production');
    expect(resolveAppEnvironment('test')).toBe('test');
    expect(resolveAppEnvironment('preview')).toBe('preview');
    expect(resolveAppEnvironment('qa-team')).toBeNull();
  });

  test('development stays permissive with demo mode and no secret', () => {
    const issues = validateRuntimeConfig({ APP_ENV: 'development', DEMO_MODE: '1' });
    expect(issues).toEqual([]);
    expect(() => assertRuntimeConfig({ APP_ENV: 'development', DEMO_MODE: '1' })).not.toThrow();
  });

  test('production refuses DEMO_MODE=1', () => {
    const issues = validateRuntimeConfig({
      APP_ENV: 'production',
      DEMO_MODE: '1',
      SESSION_SECRET: GOOD_SECRET,
      SITE_ORIGIN: 'https://therottenpotato.com',
    });
    expect(issues.map((issue) => issue.field)).toEqual(['DEMO_MODE']);
    expect(issues[0]?.message).toMatch(/DEMO_MODE/);
  });

  test('production refuses a missing or short SESSION_SECRET', () => {
    const missing = validateRuntimeConfig({ APP_ENV: 'production', SITE_ORIGIN: 'https://therottenpotato.com' });
    expect(missing.some((issue) => issue.field === 'SESSION_SECRET' && /not set/.test(issue.message))).toBe(true);
    const short = validateRuntimeConfig({
      APP_ENV: 'production',
      SESSION_SECRET: 'too-short',
      SITE_ORIGIN: 'https://therottenpotato.com',
    });
    expect(short.some((issue) => issue.field === 'SESSION_SECRET' && /too short/.test(issue.message))).toBe(true);
  });

  test('production refuses known development secrets', () => {
    const dev = validateRuntimeConfig({
      APP_ENV: 'production',
      SESSION_SECRET: 'dev-local-only-secret-change-me',
      SITE_ORIGIN: 'https://therottenpotato.com',
    });
    expect(dev.some((issue) => issue.field === 'SESSION_SECRET')).toBe(true);
    const testSecret = validateRuntimeConfig({
      APP_ENV: 'production',
      SESSION_SECRET: 'test-secret-value-that-is-long-enough',
      SITE_ORIGIN: 'https://therottenpotato.com',
    });
    expect(testSecret.some((issue) => issue.field === 'SESSION_SECRET')).toBe(true);
  });

  test('production refuses a missing, placeholder, non-https or path-bearing SITE_ORIGIN', () => {
    const base = { APP_ENV: 'production' as const, SESSION_SECRET: GOOD_SECRET };
    expect(validateRuntimeConfig(base).some((issue) => issue.field === 'SITE_ORIGIN')).toBe(true);
    for (const origin of [
      'https://<REPLACE_WITH_PRODUCTION_DOMAIN>',
      'http://therottenpotato.com',
      'https://therottenpotato.com/path',
      'https://example.com',
      'not a url',
    ]) {
      const issues = validateRuntimeConfig({ ...base, SITE_ORIGIN: origin });
      expect(issues.some((issue) => issue.field === 'SITE_ORIGIN')).toBe(true);
    }
  });

  test('staging and preview enforce the same rules as production', () => {
    const issues = validateRuntimeConfig({ APP_ENV: 'staging', DEMO_MODE: '1', SITE_ORIGIN: 'https://staging.therottenpotato.com' });
    const fields = issues.map((issue) => issue.field).sort();
    expect(fields).toEqual(['DEMO_MODE', 'SESSION_SECRET']);
    const previewIssues = validateRuntimeConfig({ APP_ENV: 'preview', DEMO_MODE: '1', SITE_ORIGIN: 'https://preview.freebuff.site' });
    expect(previewIssues.map((issue) => issue.field).sort()).toEqual(['DEMO_MODE', 'SESSION_SECRET']);
    expect(validateRuntimeConfig({ APP_ENV: 'preview', DEMO_MODE: '0', SESSION_SECRET: GOOD_SECRET, SITE_ORIGIN: 'https://preview.freebuff.site' })).toEqual([]);
  });

  test('production passes with a long secret, demo off and an https origin', () => {
    const env = {
      APP_ENV: 'production',
      DISALLOWED: 'ignored',
      DEMO_MODE: '0',
      SESSION_SECRET: GOOD_SECRET,
      SITE_ORIGIN: 'https://therottenpotato.com',
    } as const;
    expect(validateRuntimeConfig(env)).toEqual([]);
    expect(() => assertRuntimeConfig(env)).not.toThrow();
  });

  test('unknown APP_ENV is an error, and assertRuntimeConfig throws a readable message', () => {
    const issues = validateRuntimeConfig({ APP_ENV: 'qa-team' });
    expect(issues[0]?.field).toBe('APP_ENV');
    expect(() => assertRuntimeConfig({ APP_ENV: 'production', DEMO_MODE: '1' })).toThrow(/Unsafe production configuration/);
  });

  test('isDemo only treats the literal "1" as demo mode', () => {
    expect(isDemo({ DB: {} as never, DEMO_MODE: '1' })).toBe(true);
    expect(isDemo({ DB: {} as never, DEMO_MODE: '0' })).toBe(false);
    expect(isDemo({ DB: {} as never })).toBe(false);
  });
});
