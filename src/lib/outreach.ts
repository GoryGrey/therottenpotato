/**
 * Private manufacturer outreach workflow (v0.7.0).
 *
 * A small, human-operated address book for manufacturer and media-kit outreach.
 * Nothing in this module sends email, opens a mail client or contacts a
 * company. It stores what the owner or an editor typed, validates it, records
 * status changes and renders plain-text templates for manual use.
 *
 * Rules baked into the templates:
 *  - describe The Rotten Potato as an emerging independent publication;
 *  - state SpudScore and Potato Labs methods honestly, including the limits;
 *  - state that a review unit is disclosed and never guarantees coverage,
 *    a score or a favourable conclusion;
 *  - never claim readership numbers, partnerships or endorsements.
 *
 * The table is private: no public route reads `outreach_prospects`.
 */

import type { D1Database } from './d1';
import { all, exec, nowIso, one } from './db';
import { ensureOutreachSchema } from './schema';
import { isSafeExternalUrl } from './security';

export const OUTREACH_SEGMENTS = ['budget_hardware', 'mini_pc', 'accessories', 'emerging_tech', 'other'] as const;
export type OutreachSegment = (typeof OUTREACH_SEGMENTS)[number];

export const SEGMENT_LABELS: Record<OutreachSegment, string> = {
  budget_hardware: 'Budget hardware',
  mini_pc: 'Mini PC companies',
  accessories: 'Computer accessories',
  emerging_tech: 'Emerging technology brands',
  other: 'Other',
};

export const OUTREACH_STATUSES = [
  'researching',
  'queued',
  'contacted',
  'replied',
  'declined',
  'unit_requested',
  'unit_received',
  'closed',
] as const;
export type OutreachStatus = (typeof OUTREACH_STATUSES)[number];

export const STATUS_LABELS: Record<OutreachStatus, string> = {
  researching: 'Researching',
  queued: 'Queued to contact',
  contacted: 'Contacted',
  replied: 'Replied',
  declined: 'Declined',
  unit_requested: 'Review unit requested',
  unit_received: 'Review unit received',
  closed: 'Closed',
};

export const DISCLOSURE_STATUSES = [
  'not_discussed',
  'disclosed_no_consideration',
  'disclosed_review_unit',
  'declined_unit',
  'not_applicable',
] as const;
export type DisclosureStatus = (typeof DISCLOSURE_STATUSES)[number];

export const DISCLOSURE_LABELS: Record<DisclosureStatus, string> = {
  not_discussed: 'Not discussed',
  disclosed_no_consideration: 'Disclosed: no consideration',
  disclosed_review_unit: 'Disclosed: review unit',
  declined_unit: 'Review unit declined',
  not_applicable: 'Not applicable',
};

/**
 * Allowed status moves. A move to the same status is always allowed (a no-op).
 * "Declined" and "closed" can be reopened to "researching" deliberately; there
 * is no automatic path back into an active conversation.
 */
export const ALLOWED_TRANSITIONS: Record<OutreachStatus, readonly OutreachStatus[]> = {
  researching: ['queued', 'declined', 'closed'],
  queued: ['contacted', 'declined', 'closed'],
  contacted: ['replied', 'declined', 'closed'],
  replied: ['unit_requested', 'declined', 'closed'],
  unit_requested: ['unit_received', 'declined', 'closed'],
  unit_received: ['closed'],
  declined: ['researching', 'closed'],
  closed: ['researching'],
};

export function canTransition(from: OutreachStatus, to: OutreachStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** Statuses shown as options from the current status (including itself). */
export function nextStatusOptions(status: OutreachStatus): OutreachStatus[] {
  return [status, ...ALLOWED_TRANSITIONS[status]];
}

export interface OutreachProspect {
  id: string;
  company_name: string;
  website: string | null;
  segment: OutreachSegment;
  contact_name: string | null;
  contact_email: string | null;
  status: OutreachStatus;
  last_contacted_at: string | null;
  follow_up_at: string | null;
  disclosure_status: DisclosureStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OutreachCounts {
  total: number;
  byStatus: Record<OutreachStatus, number>;
  bySegment: Record<OutreachSegment, number>;
  followUpsDue: number;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface ProspectInput {
  company_name?: unknown;
  website?: unknown;
  segment?: unknown;
  contact_name?: unknown;
  contact_email?: unknown;
  status?: unknown;
  last_contacted_at?: unknown;
  follow_up_at?: unknown;
  disclosure_status?: unknown;
  notes?: unknown;
}

export interface ProspectValues {
  company_name: string;
  website: string | null;
  segment: OutreachSegment;
  contact_name: string | null;
  contact_email: string | null;
  status: OutreachStatus;
  last_contacted_at: string | null;
  follow_up_at: string | null;
  disclosure_status: DisclosureStatus;
  notes: string | null;
}

function asText(value: unknown, label: string, errors: string[]): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    errors.push(`${label} must be text.`);
    return '';
  }
  return value.trim();
}

function singleLine(text: string, label: string, errors: string[]): string {
  if (CONTROL_CHARS.test(text)) {
    errors.push(`${label} must be a single line with no control characters.`);
    return text.replace(CONTROL_CHARS, ' ').trim();
  }
  return text;
}

function parseOptionalDate(value: string, label: string, errors: string[]): string | null {
  if (!value) return null;
  if (CONTROL_CHARS.test(value)) {
    errors.push(`${label} is not a valid date.`);
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    errors.push(`${label} is not a valid date.`);
    return null;
  }
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) {
    errors.push(`${label} must be between 2000 and 2100.`);
    return null;
  }
  return date.toISOString();
}

export function validateProspectInput(
  raw: ProspectInput,
  options: { mode?: 'create' | 'update'; currentStatus?: OutreachStatus } = {},
): { ok: boolean; errors: string[]; value: ProspectValues | null } {
  const mode = options.mode ?? 'create';
  const errors: string[] = [];

  const companyRaw = singleLine(asText(raw.company_name, 'Company name', errors), 'Company name', errors).replace(/\s+/g, ' ');
  if (companyRaw.length < 2) errors.push('Company name is required (at least 2 characters).');
  if (companyRaw.length > 120) errors.push('Company name must be 120 characters or fewer.');

  const websiteRaw = singleLine(asText(raw.website, 'Website', errors), 'Website', errors).slice(0, 500);
  let website: string | null = null;
  if (websiteRaw) {
    if (!/^https?:\/\//i.test(websiteRaw)) {
      errors.push('Website must start with http:// or https://.');
    } else if (!isSafeExternalUrl(websiteRaw)) {
      errors.push('Website must be a public web address.');
    } else {
      try {
        const parsed = new URL(websiteRaw);
        if (parsed.username || parsed.password) {
          errors.push('Website must not contain a username or password.');
        } else {
          website = parsed.toString().replace(/\/$/, '');
        }
      } catch {
        errors.push('Website is not a valid URL.');
      }
    }
  }

  const segmentRaw = singleLine(asText(raw.segment, 'Segment', errors), 'Segment', errors) || 'other';
  const segment = segmentRaw as OutreachSegment;
  if (!OUTREACH_SEGMENTS.includes(segment)) errors.push(`Segment must be one of: ${OUTREACH_SEGMENTS.join(', ')}.`);

  const contactNameRaw = singleLine(asText(raw.contact_name, 'Contact name', errors), 'Contact name', errors).slice(0, 120);
  const contactEmailRaw = singleLine(asText(raw.contact_email, 'Contact email', errors), 'Contact email', errors)
    .toLowerCase()
    .slice(0, 254);
  if (contactEmailRaw && !EMAIL_RE.test(contactEmailRaw)) errors.push('Contact email is not a valid email address.');

  const statusRaw = singleLine(asText(raw.status, 'Status', errors), 'Status', errors) || 'researching';
  const status = statusRaw as OutreachStatus;
  if (!OUTREACH_STATUSES.includes(status)) errors.push(`Status must be one of: ${OUTREACH_STATUSES.join(', ')}.`);
  if (mode === 'create' && raw.status !== undefined && raw.status !== '' && status !== 'researching' && !errors.length) {
    // Allowed, but the normal path is to add a prospect and move it forward.
  }
  if (mode === 'update' && options.currentStatus && status !== options.currentStatus && !canTransition(options.currentStatus, status)) {
    errors.push(`Cannot move a prospect from "${options.currentStatus}" to "${status}".`);
  }

  const disclosureRaw =
    singleLine(asText(raw.disclosure_status, 'Disclosure status', errors), 'Disclosure status', errors) || 'not_discussed';
  const disclosure = disclosureRaw as DisclosureStatus;
  if (!DISCLOSURE_STATUSES.includes(disclosure)) {
    errors.push(`Disclosure status must be one of: ${DISCLOSURE_STATUSES.join(', ')}.`);
  }

  const lastContacted = parseOptionalDate(asText(raw.last_contacted_at, 'Last contacted', errors), 'Last contacted', errors);
  const followUp = parseOptionalDate(asText(raw.follow_up_at, 'Follow-up date', errors), 'Follow-up date', errors);

  const notesRaw = raw.notes !== undefined && raw.notes !== null && typeof raw.notes !== 'string'
    ? (errors.push('Notes must be text.'), '')
    : asText(raw.notes, 'Notes', errors)
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .replace(/\r\n?/g, '\n');
  if (notesRaw.length > 4000) errors.push('Notes must be 4000 characters or fewer.');

  if (errors.length > 0) return { ok: false, errors, value: null };

  return {
    ok: true,
    errors: [],
    value: {
      company_name: companyRaw,
      website,
      segment,
      contact_name: contactNameRaw || null,
      contact_email: contactEmailRaw || null,
      status,
      last_contacted_at: lastContacted,
      follow_up_at: followUp,
      disclosure_status: disclosure,
      notes: notesRaw || null,
    },
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function emptyStatusCounts(): Record<OutreachStatus, number> {
  return Object.fromEntries(OUTREACH_STATUSES.map((status) => [status, 0])) as Record<OutreachStatus, number>;
}

function emptySegmentCounts(): Record<OutreachSegment, number> {
  return Object.fromEntries(OUTREACH_SEGMENTS.map((segment) => [segment, 0])) as Record<OutreachSegment, number>;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function getProspect(db: D1Database, id: string): Promise<OutreachProspect | null> {
  await ensureOutreachSchema(db);
  return one<OutreachProspect>(db, 'SELECT * FROM outreach_prospects WHERE id = ?', [id]);
}

export async function listProspects(
  db: D1Database,
  options: { status?: OutreachStatus | 'all'; segment?: OutreachSegment | 'all'; query?: string; limit?: number } = {},
): Promise<OutreachProspect[]> {
  await ensureOutreachSchema(db);
  const where: string[] = [];
  const params: unknown[] = [];
  if (options.status && options.status !== 'all') {
    where.push('status = ?');
    params.push(options.status);
  }
  if (options.segment && options.segment !== 'all') {
    where.push('segment = ?');
    params.push(options.segment);
  }
  const query = (options.query ?? '').trim().slice(0, 100);
  if (query) {
    const like = `%${escapeLike(query)}%`;
    where.push("(company_name LIKE ? ESCAPE '\\' OR contact_name LIKE ? ESCAPE '\\' OR contact_email LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')");
    params.push(like, like, like, like);
  }
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 200), 1), 500);
  const sql = `SELECT * FROM outreach_prospects ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
               ORDER BY updated_at DESC, company_name COLLATE NOCASE ASC LIMIT ?`;
  params.push(limit);
  return all<OutreachProspect>(db, sql, params);
}

export async function outreachCounts(db: D1Database): Promise<OutreachCounts> {
  await ensureOutreachSchema(db);
  const byStatus = emptyStatusCounts();
  const bySegment = emptySegmentCounts();
  const statusRows = await all<{ status: string; n: number }>(db, 'SELECT status, COUNT(*) AS n FROM outreach_prospects GROUP BY status');
  for (const row of statusRows) {
    if (OUTREACH_STATUSES.includes(row.status as OutreachStatus)) byStatus[row.status as OutreachStatus] = Number(row.n);
  }
  const segmentRows = await all<{ segment: string; n: number }>(db, 'SELECT segment, COUNT(*) AS n FROM outreach_prospects GROUP BY segment');
  for (const row of segmentRows) {
    if (OUTREACH_SEGMENTS.includes(row.segment as OutreachSegment)) bySegment[row.segment as OutreachSegment] = Number(row.n);
  }
  const total = Object.values(byStatus).reduce((sum, value) => sum + value, 0);
  const dueRow = await one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM outreach_prospects WHERE follow_up_at IS NOT NULL AND follow_up_at <= ? AND status NOT IN ('closed', 'declined')",
    [nowIso()],
  );
  return { total, byStatus, bySegment, followUpsDue: Number(dueRow?.n ?? 0) };
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export interface ProspectResult {
  ok: boolean;
  errors: string[];
  prospect: OutreachProspect | null;
}

export async function createProspect(db: D1Database, raw: ProspectInput): Promise<ProspectResult> {
  await ensureOutreachSchema(db);
  const check = validateProspectInput(raw, { mode: 'create' });
  if (!check.ok || !check.value) return { ok: false, errors: check.errors, prospect: null };
  const value = check.value;
  const id = crypto.randomUUID();
  const now = nowIso();
  await exec(
    db,
    `INSERT INTO outreach_prospects
      (id, company_name, website, segment, contact_name, contact_email, status, last_contacted_at,
       follow_up_at, disclosure_status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      value.company_name,
      value.website,
      value.segment,
      value.contact_name,
      value.contact_email,
      value.status,
      value.last_contacted_at,
      value.follow_up_at,
      value.disclosure_status,
      value.notes,
      now,
      now,
    ],
  );
  return { ok: true, errors: [], prospect: await getProspect(db, id) };
}

export async function updateProspect(db: D1Database, id: string, raw: ProspectInput): Promise<ProspectResult> {
  await ensureOutreachSchema(db);
  const existing = await getProspect(db, id);
  if (!existing) return { ok: false, errors: ['No prospect with that record.'], prospect: null };
  const merged: ProspectInput = {
    company_name: raw.company_name !== undefined ? raw.company_name : existing.company_name,
    website: raw.website !== undefined ? raw.website : existing.website,
    segment: raw.segment !== undefined && raw.segment !== '' ? raw.segment : existing.segment,
    contact_name: raw.contact_name !== undefined ? raw.contact_name : existing.contact_name,
    contact_email: raw.contact_email !== undefined ? raw.contact_email : existing.contact_email,
    status: raw.status !== undefined && raw.status !== '' ? raw.status : existing.status,
    last_contacted_at: raw.last_contacted_at !== undefined ? raw.last_contacted_at : existing.last_contacted_at,
    follow_up_at: raw.follow_up_at !== undefined ? raw.follow_up_at : existing.follow_up_at,
    disclosure_status:
      raw.disclosure_status !== undefined && raw.disclosure_status !== ''
        ? raw.disclosure_status
        : existing.disclosure_status,
    notes: raw.notes !== undefined ? raw.notes : existing.notes,
  };
  const check = validateProspectInput(merged, { mode: 'update', currentStatus: existing.status });
  if (!check.ok || !check.value) return { ok: false, errors: check.errors, prospect: null };
  const value = check.value;
  await exec(
    db,
    `UPDATE outreach_prospects SET
       company_name = ?, website = ?, segment = ?, contact_name = ?, contact_email = ?, status = ?,
       last_contacted_at = ?, follow_up_at = ?, disclosure_status = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
    [
      value.company_name,
      value.website,
      value.segment,
      value.contact_name,
      value.contact_email,
      value.status,
      value.last_contacted_at,
      value.follow_up_at,
      value.disclosure_status,
      value.notes,
      nowIso(),
      id,
    ],
  );
  return { ok: true, errors: [], prospect: await getProspect(db, id) };
}

export interface StatusChangeOptions {
  disclosure_status?: string | null;
  follow_up_at?: string | null;
  last_contacted_at?: string | null;
}

export async function setProspectStatus(
  db: D1Database,
  id: string,
  statusInput: string,
  options: StatusChangeOptions = {},
): Promise<ProspectResult> {
  await ensureOutreachSchema(db);
  const existing = await getProspect(db, id);
  if (!existing) return { ok: false, errors: ['No prospect with that record.'], prospect: null };
  if (!OUTREACH_STATUSES.includes(statusInput as OutreachStatus)) {
    return { ok: false, errors: ['Unknown prospect status.'], prospect: null };
  }
  const status = statusInput as OutreachStatus;
  if (!canTransition(existing.status, status)) {
    return {
      ok: false,
      errors: [`Cannot move a prospect from "${existing.status}" to "${status}".`],
      prospect: null,
    };
  }

  const errors: string[] = [];
  let disclosure = existing.disclosure_status;
  if (options.disclosure_status !== undefined && options.disclosure_status !== null && options.disclosure_status !== '') {
    if (!DISCLOSURE_STATUSES.includes(options.disclosure_status as DisclosureStatus)) {
      errors.push('Unknown disclosure status.');
    } else {
      disclosure = options.disclosure_status as DisclosureStatus;
    }
  }
  let followUp = existing.follow_up_at;
  if (options.follow_up_at !== undefined) {
    followUp = parseOptionalDate(typeof options.follow_up_at === 'string' ? options.follow_up_at.trim() : '', 'Follow-up date', errors);
  }
  let lastContacted = existing.last_contacted_at;
  if (options.last_contacted_at !== undefined && options.last_contacted_at !== null && options.last_contacted_at !== '') {
    lastContacted = parseOptionalDate(options.last_contacted_at, 'Last contacted', errors);
  } else if (status === 'contacted' && !lastContacted) {
    lastContacted = nowIso();
  }
  if (errors.length > 0) return { ok: false, errors, prospect: null };

  await exec(
    db,
    `UPDATE outreach_prospects SET status = ?, disclosure_status = ?, follow_up_at = ?, last_contacted_at = ?, updated_at = ? WHERE id = ?`,
    [status, disclosure, followUp, lastContacted, nowIso(), id],
  );
  return { ok: true, errors: [], prospect: await getProspect(db, id) };
}

export async function deleteProspect(db: D1Database, id: string): Promise<boolean> {
  await ensureOutreachSchema(db);
  const existing = await getProspect(db, id);
  if (!existing) return false;
  await exec(db, 'DELETE FROM outreach_prospects WHERE id = ?', [id]);
  return true;
}

// ---------------------------------------------------------------------------
// Templates (rendering, placeholder validation and claim linting)
// ---------------------------------------------------------------------------

export const OUTREACH_PLACEHOLDERS = ['company', 'contact_name', 'sender_name', 'product_interest'] as const;
export type OutreachPlaceholder = (typeof OUTREACH_PLACEHOLDERS)[number];

export interface OutreachTemplateLike {
  id: string;
  segment: OutreachSegment;
  name: string;
  subject: string;
  body: string;
}

export interface TemplateValidation {
  ok: boolean;
  errors: string[];
}

const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractPlaceholders(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(PLACEHOLDER_RE)) found.add(match[1] as string);
  return [...found];
}

const CLAIM_PATTERNS: { rule: string; re: RegExp }[] = [
  {
    rule: 'audience-figure',
    re: /\b\d[\d,.]*\s*(?:k|m|million|thousand)?\+?\s*(?:monthly\s+|unique\s+)?(?:readers|visitors|subscribers|users|impressions|views|pageviews)\b/gi,
  },
  {
    rule: 'audience-figure',
    re: /\b(?:thousands|millions|tens of thousands|hundreds of thousands)\s+of\s+(?:readers|visitors|subscribers|users)\b/gi,
  },
  {
    rule: 'superlative',
    re: /\b(?:award[- ]winning|world[- ]class|industry[- ]leading|top[- ]ranked|most trusted|leading independent|trusted by)\b/gi,
  },
  {
    rule: 'coverage-guarantee',
    re: /\b(?:guarantee(?:d|s)?\s+(?:coverage|a\s+review|review|a\s+score|score|positive|favou?rable)|positive\s+coverage\s+guaranteed)\b/gi,
  },
  {
    rule: 'claimed-partnership',
    re: /\b(?:official\s+partner|partnered\s+with|in\s+partnership\s+with|endorsed\s+by)\b/gi,
  },
  {
    rule: 'paid-score-offer',
    re: /\b(?:pay\s+for\s+(?:a\s+)?(?:review|score|coverage)|paid\s+review)\b/gi,
  },
];

/** Find phrases a manufacturer outreach template must never contain. */
export function lintOutreachClaims(text: string): { rule: string; match: string }[] {
  const found: { rule: string; match: string }[] = [];
  for (const { rule, re } of CLAIM_PATTERNS) {
    re.lastIndex = 0;
    for (const match of text.matchAll(re)) found.push({ rule, match: match[0] });
  }
  return found;
}

export function validateOutreachTemplate(template: OutreachTemplateLike): TemplateValidation {
  const errors: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(template.id)) errors.push('Template id must be lowercase words joined by hyphens.');
  if (!OUTREACH_SEGMENTS.includes(template.segment)) errors.push('Template segment is not recognised.');
  if (template.name.trim().length < 3 || template.name.length > 80) errors.push('Template name must be 3 to 80 characters.');
  if (template.subject.trim().length < 8 || template.subject.length > 140) errors.push('Template subject must be 8 to 140 characters.');
  if (template.body.trim().length < 400) errors.push('Template body must be at least 400 characters.');
  if (template.body.length > 5000) errors.push('Template body must be 5000 characters or fewer.');

  const subjectPlaceholders = extractPlaceholders(template.subject);
  const bodyPlaceholders = extractPlaceholders(template.body);
  const unknown = [...new Set([...subjectPlaceholders, ...bodyPlaceholders])].filter(
    (key) => !(OUTREACH_PLACEHOLDERS as readonly string[]).includes(key),
  );
  if (unknown.length > 0) errors.push(`Unknown placeholder(s): ${unknown.join(', ')}.`);
  const missing = OUTREACH_PLACEHOLDERS.filter((key) => !bodyPlaceholders.includes(key));
  if (missing.length > 0) errors.push(`Template body does not use: ${missing.join(', ')}.`);

  const claims = lintOutreachClaims(`${template.subject}\n${template.body}`);
  for (const claim of [...new Set(claims.map((entry) => `${entry.rule}: "${entry.match}"`))]) {
    errors.push(`Unverifiable claim (${claim}). Remove it.`);
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(template.body)) errors.push('Template contains control characters.');
  return { ok: errors.length === 0, errors };
}

export interface RenderedTemplate {
  subject: string;
  body: string;
  missing: string[];
  unknown: string[];
}

function cleanValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Fill a template with values. Missing values are shown as [missing: key] and
 * listed in `missing`, so a preview never looks ready when it is not. Unknown
 * placeholders are left untouched and listed in `unknown`.
 */
export function renderOutreachTemplate(
  template: Pick<OutreachTemplateLike, 'subject' | 'body'>,
  values: Partial<Record<OutreachPlaceholder, string | null | undefined>>,
): RenderedTemplate {
  const missing = new Set<string>();
  const unknown = new Set<string>();
  const fill = (text: string): string =>
    text.replace(PLACEHOLDER_RE, (raw, key: string) => {
      if (!(OUTREACH_PLACEHOLDERS as readonly string[]).includes(key)) {
        unknown.add(key);
        return raw;
      }
      const value = cleanValue(values[key as OutreachPlaceholder]);
      if (!value) {
        missing.add(key);
        return `[missing: ${key}]`;
      }
      return value;
    });
  const subject = fill(template.subject);
  const body = fill(template.body);
  return { subject, body, missing: [...missing], unknown: [...unknown] };
}
