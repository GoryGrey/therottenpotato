import { afterAll, describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { all, ensureSchema, one } from './db';
import { ensureOutreachSchema } from './schema';
import { csrfToken } from './auth';
import type { AppEnv, Bindings, SessionUser } from './env';
import { routes as outreachRoutes } from '../routes/admin-outreach';
import { OUTREACH_TEMPLATES } from '../../data/outreach-templates';
import {
  ALLOWED_TRANSITIONS,
  OUTREACH_PLACEHOLDERS,
  OUTREACH_SEGMENTS,
  OUTREACH_STATUSES,
  canTransition,
  createProspect,
  deleteProspect,
  getProspect,
  lintOutreachClaims,
  listProspects,
  nextStatusOptions,
  outreachCounts,
  renderOutreachTemplate,
  setProspectStatus,
  updateProspect,
  validateOutreachTemplate,
  validateProspectInput,
  type OutreachStatus,
} from './outreach';

const paths: string[] = [];

async function freshDb() {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-outreach-${Date.now()}-${Math.floor(Math.random() * 100_000)}.db`;
  paths.push(path);
  const db = createLocalD1(path);
  await ensureSchema(db);
  await ensureOutreachSchema(db);
  return db;
}

afterAll(() => {
  for (const path of paths) {
    for (const suffix of ['', '-shm', '-wal']) {
      try {
        rmSync(path + suffix, { force: true });
      } catch {
        /* best effort on Windows */
      }
    }
  }
});

const SECRET = 'test-secret-value-that-is-long-enough';

function fakeApp(db: Bindings['DB'], role: SessionUser['role'] | null, token = 'session-token-123') {
  const app = new Hono<AppEnv>();
  const env: Bindings = { DB: db, SESSION_SECRET: SECRET, DEMO_MODE: '1' };
  app.use('*', async (c, next) => {
    c.set('origin', 'http://test.local');
    c.set('demoMode', true);
    c.set('siteName', 'The Rotten Potato');
    c.set('tagline', "Your favorite tech company's least favorite website.");
    c.set('user', role ? { id: 'u1', email: 'editor@example.invalid', displayName: 'Editor', role } : null);
    c.set('csrf', await csrfToken(env, token));
    await next();
  });
  app.route('/', outreachRoutes);
  const request = (path: string, init: RequestInit & { cookie?: boolean } = {}) => {
    const headers = new Headers(init.headers);
    if (init.cookie !== false) headers.set('cookie', `rp_session=${token}`);
    return app.fetch(new Request(`http://test.local${path}`, { ...init, headers }), env);
  };
  return { request, token };
}

describe('prospect validation', () => {
  test('requires a company name and applies safe defaults', () => {
    const missing = validateProspectInput({ company_name: ' ' });
    expect(missing.ok).toBe(false);
    expect(missing.errors.join(' ')).toContain('Company name is required');

    const valid = validateProspectInput({ company_name: '  Acme   Hardware  ' });
    expect(valid.ok).toBe(true);
    expect(valid.value).toMatchObject({
      company_name: 'Acme Hardware',
      website: null,
      segment: 'other',
      status: 'researching',
      disclosure_status: 'not_discussed',
      contact_name: null,
      contact_email: null,
      notes: null,
    });
  });

  test('rejects invalid segments, statuses, emails and disclosure values', () => {
    const result = validateProspectInput({
      company_name: 'Acme',
      segment: 'not-a-segment',
      status: 'not-a-status',
      disclosure_status: 'not-a-disclosure',
      contact_email: 'not-an-email',
    });
    expect(result.ok).toBe(false);
    const joined = result.errors.join(' ');
    expect(joined).toContain('Segment must be one of');
    expect(joined).toContain('Status must be one of');
    expect(joined).toContain('Disclosure status must be one of');
    expect(joined).toContain('Contact email is not a valid email address');
  });

  test('rejects unsafe websites and private hosts', () => {
    for (const website of ['javascript:alert(1)', 'http://localhost/admin', 'http://127.0.0.1/', 'https://10.0.0.5/', 'example.com']) {
      const result = validateProspectInput({ company_name: 'Acme', website });
      expect(result.ok).toBe(false);
    }
    const credentials = validateProspectInput({ company_name: 'Acme', website: 'https://user:pass@example.com/' });
    expect(credentials.ok).toBe(false);
    const good = validateProspectInput({ company_name: 'Acme', website: 'https://example.com/company/' });
    expect(good.ok).toBe(true);
    expect(good.value?.website).toBe('https://example.com/company');
  });

  test('rejects control characters in single-line fields and unsafe notes', () => {
    const injected = validateProspectInput({ company_name: 'Acme\nBcc: victim@example.com' });
    expect(injected.ok).toBe(false);
    expect(injected.errors.join(' ')).toContain('single line');
    const notes = validateProspectInput({ company_name: 'Acme', notes: 'line one\nline two\u0000' });
    expect(notes.ok).toBe(true);
    expect(notes.value?.notes).toBe('line one\nline two');
    const longNotes = validateProspectInput({ company_name: 'Acme', notes: 'x'.repeat(4001) });
    expect(longNotes.ok).toBe(false);
  });

  test('parses optional dates and rejects junk', () => {
    const good = validateProspectInput({ company_name: 'Acme', follow_up_at: '2026-12-20' });
    expect(good.ok).toBe(true);
    expect(good.value?.follow_up_at).toBe('2026-12-20T00:00:00.000Z');
    const bad = validateProspectInput({ company_name: 'Acme', follow_up_at: 'not a date' });
    expect(bad.ok).toBe(false);
    expect(bad.errors.join(' ')).toContain('Follow-up date is not a valid date');
  });
});

describe('status workflow', () => {
  test('every status has a defined transition list and no transition skips the order', () => {
    for (const status of OUTREACH_STATUSES) {
      expect(ALLOWED_TRANSITIONS[status]).toBeDefined();
      for (const next of ALLOWED_TRANSITIONS[status]) expect(OUTREACH_STATUSES).toContain(next);
      expect(canTransition(status, status)).toBe(true);
    }
    expect(canTransition('researching', 'queued')).toBe(true);
    expect(canTransition('researching', 'unit_received')).toBe(false);
    expect(canTransition('queued', 'contacted')).toBe(true);
    expect(canTransition('contacted', 'replied')).toBe(true);
    expect(canTransition('unit_requested', 'unit_received')).toBe(true);
    expect(canTransition('declined', 'researching')).toBe(true);
    expect(canTransition('closed', 'contacted')).toBe(false);
    expect(nextStatusOptions('researching')).toEqual(['researching', 'queued', 'declined', 'closed']);
  });
});

describe('prospect storage', () => {
  test('creates, lists, filters, counts and searches prospects', async () => {
    const db = await freshDb();
    const first = await createProspect(db, {
      company_name: 'Budget Bits',
      website: 'https://budget-bits.example.com',
      segment: 'budget_hardware',
      contact_name: 'Sam',
      contact_email: 'sam@budget-bits.example.com',
      status: 'queued',
      follow_up_at: '2020-01-01',
      notes: 'Shared a media kit.',
    });
    expect(first.ok).toBe(true);
    expect(first.prospect?.id).toBeTruthy();
    const second = await createProspect(db, { company_name: 'Mini Machines', segment: 'mini_pc' });
    expect(second.ok).toBe(true);

    const counts = await outreachCounts(db);
    expect(counts.total).toBe(2);
    expect(counts.byStatus.queued).toBe(1);
    expect(counts.byStatus.researching).toBe(1);
    expect(counts.bySegment.mini_pc).toBe(1);
    expect(counts.followUpsDue).toBe(1);

    const queued = await listProspects(db, { status: 'queued' });
    expect(queued.map((row) => row.company_name)).toEqual(['Budget Bits']);
    const search = await listProspects(db, { query: 'media kit' });
    expect(search.map((row) => row.company_name)).toEqual(['Budget Bits']);
    const wildcard = await listProspects(db, { query: '%' });
    expect(wildcard).toEqual([]);
    const mini = await listProspects(db, { segment: 'mini_pc' });
    expect(mini.map((row) => row.company_name)).toEqual(['Mini Machines']);
  });

  test('refuses an out-of-order status change and records contact date on contact', async () => {
    const db = await freshDb();
    const created = await createProspect(db, { company_name: 'Acme' });
    const id = created.prospect!.id;
    const skipped = await setProspectStatus(db, id, 'unit_received');
    expect(skipped.ok).toBe(false);
    expect(skipped.errors[0]).toContain('Cannot move a prospect');
    expect((await getProspect(db, id))?.status).toBe('researching');

    expect((await setProspectStatus(db, id, 'queued')).ok).toBe(true);
    const contacted = await setProspectStatus(db, id, 'contacted');
    expect(contacted.ok).toBe(true);
    expect(contacted.prospect?.status).toBe('contacted');
    expect(contacted.prospect?.last_contacted_at).toBeTruthy();
    expect((await setProspectStatus(db, id, 'replied')).ok).toBe(true);
    expect((await setProspectStatus(db, id, 'unit_requested')).ok).toBe(true);
    const received = await setProspectStatus(db, id, 'unit_received');
    expect(received.ok).toBe(true);
    expect(received.prospect?.status).toBe('unit_received');
    const unknown = await setProspectStatus(db, id, 'nonsense');
    expect(unknown.ok).toBe(false);
  });

  test('updates fields, rejects skipped status on update, and deletes', async () => {
    const db = await freshDb();
    const created = await createProspect(db, { company_name: 'Acme', segment: 'accessories' });
    const id = created.prospect!.id;
    const skipped = await updateProspect(db, id, { company_name: 'Acme', status: 'unit_received' });
    expect(skipped.ok).toBe(false);
    const updated = await updateProspect(db, id, {
      company_name: 'Acme Peripherals',
      website: 'https://acme.example.org',
      segment: 'accessories',
      contact_name: 'Alex',
      contact_email: 'ALEX@acme.example.org',
      disclosure_status: 'disclosed_no_consideration',
      notes: 'Not interested this quarter.',
    });
    expect(updated.ok).toBe(true);
    expect(updated.prospect).toMatchObject({
      company_name: 'Acme Peripherals',
      contact_email: 'alex@acme.example.org',
      disclosure_status: 'disclosed_no_consideration',
      status: 'researching',
    });
    expect(await deleteProspect(db, id)).toBe(true);
    expect(await deleteProspect(db, id)).toBe(false);
    expect(await getProspect(db, id)).toBeNull();
  });

  test('follow-ups due stops counting closed and declined prospects', async () => {
    const db = await freshDb();
    const created = await createProspect(db, { company_name: 'Old Lead', status: 'queued', follow_up_at: '2020-01-01' });
    expect((await outreachCounts(db)).followUpsDue).toBe(1);
    await setProspectStatus(db, created.prospect!.id, 'closed');
    expect((await outreachCounts(db)).followUpsDue).toBe(0);
  });
});

describe('outreach templates', () => {
  test('cover the four required segments and state the real policy', () => {
    const segments = new Set(OUTREACH_TEMPLATES.map((template) => template.segment));
    for (const segment of ['budget_hardware', 'mini_pc', 'accessories', 'emerging_tech'] as const) {
      expect(segments.has(segment)).toBe(true);
    }
    expect(new Set(OUTREACH_TEMPLATES.map((template) => template.id)).size).toBe(OUTREACH_TEMPLATES.length);

    for (const template of OUTREACH_TEMPLATES) {
      const check = validateOutreachTemplate(template);
      expect(check.errors).toEqual([]);
      expect(check.ok).toBe(true);
      expect(template.body).toMatch(/emerging independent technology publication/i);
      expect(template.body).toContain('SpudScore');
      expect(template.body).toContain('Potato Labs');
      expect(template.body).toMatch(/disclos/i);
      expect(template.body).toMatch(/never a guarantee/i);
      expect(template.body).toMatch(/correct the record/i);
      expect(template.body).not.toMatch(/\d[\d,.]*\s*(?:monthly\s+)?(?:readers|visitors|subscribers)/i);
      for (const placeholder of OUTREACH_PLACEHOLDERS) {
        expect(template.body).toContain(`{{${placeholder}}}`);
      }
    }
  });

  test('renders values, collapses newlines and reports missing or unknown placeholders', () => {
    const template = OUTREACH_TEMPLATES[0]!;
    const rendered = renderOutreachTemplate(template, {
      company: 'Acme',
      contact_name: 'Sam\r\nBcc: x@example.com',
      sender_name: 'Owner',
      product_interest: 'SpudBox 3000',
    });
    expect(rendered.missing).toEqual([]);
    expect(rendered.unknown).toEqual([]);
    expect(rendered.body).not.toContain('{{');
    expect(rendered.body).toContain('Sam Bcc: x@example.com');
    expect(rendered.subject).toContain('Acme');
    expect(rendered.body).toContain('SpudBox 3000');

    const partial = renderOutreachTemplate(template, { company: 'Acme', contact_name: '', sender_name: 'Owner' });
    expect(partial.missing).toContain('product_interest');
    expect(partial.missing).toContain('contact_name');
    expect(partial.body).toContain('[missing: product_interest]');

    const unknown = renderOutreachTemplate({ subject: 'Hello {{company}}', body: 'Hi {{contact_name}}, {{weird_key}}' }, { company: 'Acme', contact_name: 'Sam' });
    expect(unknown.unknown).toEqual(['weird_key']);
    expect(unknown.body).toContain('{{weird_key}}');
  });

  test('lint flags unverifiable readership, partnership and guarantee claims', () => {
    expect(lintOutreachClaims('We reach 50,000 monthly readers.').map((entry) => entry.rule)).toContain('audience-figure');
    expect(lintOutreachClaims('Trusted by the biggest brands.').map((entry) => entry.rule)).toContain('superlative');
    expect(lintOutreachClaims('A review unit means guaranteed coverage.').map((entry) => entry.rule)).toContain('coverage-guarantee');
    expect(lintOutreachClaims('We are an official partner of CES.').map((entry) => entry.rule)).toContain('claimed-partnership');
    expect(lintOutreachClaims('You can pay for a review.').map((entry) => entry.rule)).toContain('paid-score-offer');
    expect(lintOutreachClaims(OUTREACH_TEMPLATES.map((t) => `${t.subject}\n${t.body}`).join('\n'))).toEqual([]);
  });

  test('rejects templates with unknown or missing placeholders', () => {
    const base = OUTREACH_TEMPLATES[0]!;
    const unknown = validateOutreachTemplate({ ...base, id: 'bad-template', body: `${base.body}\nHello {{contact_email}}` });
    expect(unknown.ok).toBe(false);
    expect(unknown.errors.join(' ')).toContain('Unknown placeholder');
    const missing = validateOutreachTemplate({
      ...base,
      id: 'missing-template',
      body: base.body.replaceAll('{{sender_name}}', 'the desk'),
    });
    expect(missing.ok).toBe(false);
    expect(missing.errors.join(' ')).toContain('Template body does not use: sender_name');
    const claim = validateOutreachTemplate({ ...base, id: 'claim-template', body: `${base.body}\nWe have 10,000 monthly readers.` });
    expect(claim.ok).toBe(false);
    expect(claim.errors.join(' ')).toContain('Unverifiable claim');
  });
});

describe('outreach studio routes', () => {
  test('requires a signed-in editor and refuses anonymous and member requests', async () => {
    const db = await freshDb();
    const anonymous = fakeApp(db, null);
    const anonResponse = await anonymous.request('/admin/outreach');
    expect(anonResponse.status).toBe(303);
    expect(anonResponse.headers.get('location')).toContain('/login?next=');

    const member = fakeApp(db, 'member');
    const memberResponse = await member.request('/admin/outreach');
    expect(memberResponse.status).toBe(403);

    const editor = fakeApp(db, 'editor');
    const page = await editor.request('/admin/outreach');
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('A private address book, not an email machine');
    expect(html).toContain('No manufacturer has been contacted through this platform');
    expect(html).toContain('/admin/outreach');
  });

  test('creates a prospect with CSRF and writes an audit row; bad input is a 400', async () => {
    const db = await freshDb();
    const { request, token } = fakeApp(db, 'editor');
    const csrf = await csrfToken({ DB: db, SESSION_SECRET: SECRET, DEMO_MODE: '1' }, token);

    const noCsrf = await request('/admin/outreach', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
      body: new URLSearchParams({ company_name: 'Acme' }).toString(),
    });
    expect(noCsrf.status).toBe(403);

    const foreign = await request('/admin/outreach', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' },
      body: new URLSearchParams({ _csrf: csrf, company_name: 'Acme' }).toString(),
    });
    expect(foreign.status).toBe(403);

    const invalid = await request('/admin/outreach', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
      body: new URLSearchParams({ _csrf: csrf, company_name: ' ', segment: 'mini_pc' }).toString(),
    });
    expect(invalid.status).toBe(400);
    expect((await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM outreach_prospects'))?.c).toBe(0);

    const created = await request('/admin/outreach', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
      body: new URLSearchParams({
        _csrf: csrf,
        company_name: 'Mini Machines',
        segment: 'mini_pc',
        contact_name: 'Sam',
        website: 'https://mini-machines.example.com',
      }).toString(),
    });
    expect(created.status).toBe(303);
    const location = created.headers.get('location') ?? '';
    expect(location).toMatch(/^\/admin\/outreach\/[a-f0-9-]+\?notice=/);
    const row = await one<{ id: string; status: string; segment: string }>(db, 'SELECT id, status, segment FROM outreach_prospects');
    expect(row?.status).toBe('researching');
    expect(row?.segment).toBe('mini_pc');
    const auditRows = await all<{ action: string; entity: string }>(db, "SELECT action, entity FROM audit_log WHERE action = 'outreach.create'");
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.entity).toBe('outreach_prospects');

    // Detail page renders the record and a template preview with honest missing-placeholder warning.
    const detail = await request(`/admin/outreach/${row!.id}?template=mini-pc-review-unit`);
    expect(detail.status).toBe(200);
    const detailHtml = await detail.text();
    expect(detailHtml).toContain('Mini Machines');
    expect(detailHtml).toContain('Subject:');
    expect(detailHtml).toContain('[missing: product_interest]');
    expect(detailHtml).toContain('No template selected'.slice(0, 0) || 'Preview only');
  });

  test('status updates follow the workflow and are audited', async () => {
    const db = await freshDb();
    const created = await createProspect(db, { company_name: 'Acme' });
    const id = created.prospect!.id;
    const { request, token } = fakeApp(db, 'editor');
    const csrf = await csrfToken({ DB: db, SESSION_SECRET: SECRET, DEMO_MODE: '1' }, token);
    const post = (status: string) =>
      request(`/admin/outreach/${id}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
        body: new URLSearchParams({ _csrf: csrf, status }).toString(),
      });

    const bad = await post('unit_received');
    expect(bad.status).toBe(303);
    expect(bad.headers.get('location')).toContain('error=');
    expect((await getProspect(db, id))?.status).toBe('researching');

    const good = await post('queued');
    expect(good.status).toBe(303);
    expect(good.headers.get('location')).toContain('notice=');
    expect((await getProspect(db, id))?.status).toBe('queued');
    const auditRows = await all<{ detail: string }>(db, "SELECT detail FROM audit_log WHERE action = 'outreach.status'");
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.detail).toContain('researching → queued');
  });

  test('only the owner can delete a record', async () => {
    const db = await freshDb();
    const created = await createProspect(db, { company_name: 'Acme' });
    const id = created.prospect!.id;
    const editor = fakeApp(db, 'editor');
    const editorCsrf = await csrfToken({ DB: db, SESSION_SECRET: SECRET, DEMO_MODE: '1' }, editor.token);
    const denied = await editor.request(`/admin/outreach/${id}/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
      body: new URLSearchParams({ _csrf: editorCsrf }).toString(),
    });
    expect(denied.status).toBe(403);
    expect(await getProspect(db, id)).not.toBeNull();

    const owner = fakeApp(db, 'owner');
    const ownerCsrf = await csrfToken({ DB: db, SESSION_SECRET: SECRET, DEMO_MODE: '1' }, owner.token);
    const ownerPage = await owner.request(`/admin/outreach/${id}`);
    expect(await ownerPage.text()).toContain('Delete record');
    const deleted = await owner.request(`/admin/outreach/${id}/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
      body: new URLSearchParams({ _csrf: ownerCsrf }).toString(),
    });
    expect(deleted.status).toBe(303);
    expect(await getProspect(db, id)).toBeNull();
    const auditRows = await all<{ action: string }>(db, "SELECT action FROM audit_log WHERE action = 'outreach.delete'");
    expect(auditRows).toHaveLength(1);
  });

  test('missing records return 404', async () => {
    const db = await freshDb();
    const { request } = fakeApp(db, 'editor');
    const response = await request('/admin/outreach/00000000-0000-0000-0000-000000000000');
    expect(response.status).toBe(404);
  });
});
