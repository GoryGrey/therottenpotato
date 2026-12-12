import { describe, expect, test } from 'bun:test';
import {
  buildUrl,
  groupCategories,
  parseListingQuery,
  sumCategoryCounts,
  SORT_OPTIONS,
} from '../views/catalog';
import type { CategoryRow } from '../lib/repo';

const category = (over: Partial<CategoryRow> & { slug: string }): CategoryRow => ({
  id: `id-${over.slug}`,
  name: over.slug,
  parent_slug: null,
  description: null,
  scoring_profile: 'default',
  sort_order: 0,
  ...over,
});

const categories: CategoryRow[] = [
  category({ slug: 'ai', name: 'Artificial intelligence', sort_order: 1 }),
  category({ slug: 'ai-coding-agents', name: 'AI coding agents', parent_slug: 'ai', scoring_profile: 'ai-coding-agents' }),
  category({ slug: 'ai-assistants', name: 'AI assistants', parent_slug: 'ai' }),
  category({ slug: 'hardware', name: 'Computer hardware', sort_order: 2 }),
  category({ slug: 'gpus', name: 'Graphics cards', parent_slug: 'hardware' }),
];

describe('parseListingQuery', () => {
  test('returns neutral defaults for an empty query', () => {
    const parsed = parseListingQuery({});
    expect(parsed).toEqual({
      q: '',
      category: '',
      company: '',
      pricing: '',
      rating: '',
      platform: '',
      sort: 'relevance',
      page: 1,
      hasFilters: false,
    });
  });

  test('accepts whitelisted sort, pricing and rating values', () => {
    const parsed = parseListingQuery({ sort: 'score', pricing: 'subscription', rating: 'rated' });
    expect(parsed.sort).toBe('score');
    expect(parsed.pricing).toBe('subscription');
    expect(parsed.rating).toBe('rated');
    expect(parsed.hasFilters).toBe(true);
  });

  test('rejects unknown sort, pricing and rating values', () => {
    const parsed = parseListingQuery({ sort: '; DROP TABLE products', pricing: 'nonsense', rating: 'excellent' });
    expect(parsed.sort).toBe('relevance');
    expect(parsed.pricing).toBe('');
    expect(parsed.rating).toBe('');
    expect(parsed.hasFilters).toBe(false);
  });

  test('every advertised sort option is accepted', () => {
    for (const option of SORT_OPTIONS) {
      expect(parseListingQuery({ sort: option.value }).sort).toBe(option.value);
    }
  });

  test('rejects unsafe category and company slugs', () => {
    expect(parseListingQuery({ category: '../../etc/passwd' }).category).toBe('');
    expect(parseListingQuery({ category: 'ai agents' }).category).toBe('');
    expect(parseListingQuery({ company: '<script>' }).company).toBe('');
    expect(parseListingQuery({ category: 'AI-Coding' }).category).toBe('ai-coding');
    expect(parseListingQuery({ category: 'gpus' }).category).toBe('gpus');
  });

  test('clamps the page and truncates long queries', () => {
    expect(parseListingQuery({ page: '0' }).page).toBe(1);
    expect(parseListingQuery({ page: '-4' }).page).toBe(1);
    expect(parseListingQuery({ page: 'abc' }).page).toBe(1);
    expect(parseListingQuery({ page: '9999' }).page).toBe(500);
    expect(parseListingQuery({ page: '3' }).page).toBe(3);
    expect(parseListingQuery({ q: 'x'.repeat(200) }).q.length).toBe(80);
  });

  test('a page above one counts as filtering', () => {
    expect(parseListingQuery({ page: '2' }).hasFilters).toBe(true);
  });

  test('platform is normalised but only accepted in a safe shape', () => {
    expect(parseListingQuery({ platform: 'Linux' }).platform).toBe('linux');
    expect(parseListingQuery({ platform: 'self-hosted' }).platform).toBe('self-hosted');
    expect(parseListingQuery({ platform: 'a"; DROP' }).platform).toBe('');
  });
});

describe('buildUrl', () => {
  test('drops empty values', () => {
    expect(buildUrl('/products', { q: '', sort: '', page: undefined })).toBe('/products');
    expect(buildUrl('/products', {})).toBe('/products');
  });

  test('encodes values and keeps order', () => {
    expect(buildUrl('/products', { q: 'rtx 4060', sort: 'score' })).toBe('/products?q=rtx%204060&sort=score');
    expect(buildUrl('/products', { q: 'a&b=c' })).toBe('/products?q=a%26b%3Dc');
  });

  test('keeps numeric zero', () => {
    expect(buildUrl('/products', { page: 0 })).toBe('/products?page=0');
  });
});

describe('categories', () => {
  test('groups children under their parent only', () => {
    const groups = groupCategories(categories);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.category.slug).toBe('ai');
    expect(groups[0]?.children.map((child) => child.slug)).toEqual(['ai-coding-agents', 'ai-assistants']);
    expect(groups[1]?.category.slug).toBe('hardware');
  });

  test('counts include direct children but not unrelated categories', () => {
    const counts = { ai: 1, 'ai-coding-agents': 4, 'ai-assistants': 2, hardware: 3, gpus: 5 };
    const children = categories.filter((cat) => cat.parent_slug === 'ai');
    expect(sumCategoryCounts('ai', children, counts)).toBe(7);
    expect(sumCategoryCounts('hardware', categories.filter((cat) => cat.parent_slug === 'hardware'), counts)).toBe(8);
    expect(sumCategoryCounts('ai', children, {})).toBe(0);
  });
});
