/** Formatting helpers shared by all presentation code. */

export function formatPrice(
  cents: number | null | undefined,
  currency: string | null | undefined,
  period?: string | null,
): string {
  if (cents === null || cents === undefined) return 'Price not verified';
  const cur = (currency || 'USD').toUpperCase();
  const amount = cents / 100;
  const symbols: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' };
  const symbol = symbols[cur];
  const value =
    Number.isInteger(amount) && amount >= 10
      ? amount.toLocaleString('en-US')
      : amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const core = symbol ? `${symbol}${value}` : `${value} ${cur}`;
  if (!period) return core;
  const suffix: Record<string, string> = { month: '/mo', year: '/yr', one_time: '' };
  return `${core}${suffix[period] ?? ''}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return 'Unknown';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatRelative(value: string | null | undefined, now = Date.now()): string {
  if (!value) return 'unknown';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'unknown';
  const diff = now - d.getTime();
  const day = 86_400_000;
  if (diff < 0) return formatDate(value);
  if (diff < day) return 'today';
  const days = Math.floor(diff / day);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function scoreLabel(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'Still in the Dirt';
  return verdictFor(score, 'rated').label;
}

export type ScoreTone = 'strong' | 'good' | 'mixed' | 'weak' | 'unrated';

/** Legacy tone names, mapped onto the one verdict table in brand.ts. */
export function scoreTone(score: number | null | undefined): ScoreTone {
  if (score === null || score === undefined) return 'unrated';
  if (score >= 80) return 'strong';
  if (score >= 60) return 'good';
  if (score >= 40) return 'mixed';
  return 'weak';
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

/**
 * Editorial divisions. The name is a navigation label and the tagline is the
 * masthead line, so both are short enough to read at a glance.
 */
import { verdictFor } from './brand';

export const DIVISIONS = {
  daily_rot: {
    name: 'The Daily Rot',
    tagline: 'Another day. Another questionable announcement.',
    href: '/daily-rot',
  },
  deep_fried: {
    name: 'Deep Fried',
    tagline: "Let's see what they're not telling you.",
    href: '/deep-fried',
  },
  fresh_spuds: {
    name: 'Fresh Spuds',
    tagline: "Cool shit you probably haven't heard of.",
    href: '/fresh-spuds',
  },
  labs: {
    name: 'Potato Labs',
    tagline: "Because marketing departments don't run our benchmarks.",
    href: '/labs',
  },
} as const;

export type DivisionKey = keyof typeof DIVISIONS;
