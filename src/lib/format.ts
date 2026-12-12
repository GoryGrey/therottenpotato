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
  if (score === null || score === undefined) return 'Unrated';
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 55) return 'Mixed';
  if (score >= 40) return 'Weak';
  return 'Poor';
}

export type ScoreTone = 'strong' | 'good' | 'mixed' | 'weak' | 'unrated';

export function scoreTone(score: number | null | undefined): ScoreTone {
  if (score === null || score === undefined) return 'unrated';
  if (score >= 80) return 'strong';
  if (score >= 65) return 'good';
  if (score >= 50) return 'mixed';
  return 'weak';
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export const DIVISIONS = {
  daily_rot: { name: 'The Daily Rot', tagline: 'Technology news, minus the press release.', href: '/daily-rot' },
  deep_fried: { name: 'Deep Fried', tagline: 'Investigations into the claims.', href: '/deep-fried' },
  fresh_spuds: { name: 'Fresh Spuds', tagline: 'New technology worth watching.', href: '/fresh-spuds' },
  labs: { name: 'Potato Labs', tagline: 'Reproducible testing and research.', href: '/labs' },
} as const;

export type DivisionKey = keyof typeof DIVISIONS;
