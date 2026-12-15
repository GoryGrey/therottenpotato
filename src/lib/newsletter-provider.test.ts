import { beforeEach, describe, expect, test } from 'bun:test';
import type { NewsletterIssue, NewsletterSubscriber } from './newsletter';
import {
  NEWSLETTER_PROVIDER_VERSION,
  buildMessageForSubscriber,
  clearSandboxOutbox,
  getSandboxOutbox,
  isDeliverableSubscriber,
  markdownToText,
  newsletterProviderStatus,
  planIssueSend,
  renderNewsletterEmail,
  renderNewsletterEmailPreview,
  sendNewsletterMessage,
  summariseRecipients,
  validateProviderConfig,
  type NewsletterMessage,
  type NewsletterRuntimeEnv,
} from './newsletter-provider';

const BASE_ENV: NewsletterRuntimeEnv = {
  NEWSLETTER_SEND_ENABLED: '1',
  NEWSLETTER_PROVIDER: 'sandbox',
  NEWSLETTER_APPROVED_BY: 'Owner (QA)',
  NEWSLETTER_FROM_EMAIL: 'dirt@therottenpotato.com',
};

const RESEND_ENV: NewsletterRuntimeEnv = {
  ...BASE_ENV,
  NEWSLETTER_PROVIDER: 'resend',
  RESEND_API_KEY: 're_test_key_1234567890abcd',
  NEWSLETTER_POSTAL_ADDRESS: 'PO Box 1, Testville, TS 00000',
};

const ISSUE: Pick<NewsletterIssue, 'title' | 'subject' | 'preheader' | 'body_md'> = {
  title: 'Get the Dirt. — 7 December 2026 to 13 December 2026',
  subject: 'Get the Dirt. — 7 to 13 December',
  preheader: 'Stories, review evidence and scores that moved this week.',
  body_md: [
    '# Get the Dirt.',
    '',
    'A week of actual reporting. Every item links out.',
    '',
    '## Stories',
    '',
    '### [A real story](https://example.org/story)',
    '',
    'What happened, and why it matters.',
    '',
    '- **Raspberry Pi 5** — 90.2, Golden Spud.',
    '',
    '## Sources',
    '',
    '- [example.org](https://example.org/story)',
  ].join('\n'),
};

function subscriber(overrides: Partial<NewsletterSubscriber> = {}): NewsletterSubscriber {
  return {
    id: 'sub-1',
    email: 'reader@example.com',
    status: 'subscribed',
    consent_text: 'consent wording',
    consent_version: 'newsletter-consent-1.0.0',
    consent_at: '2026-12-15T10:00:00.000Z',
    source: '/newsletter',
    token: 'abcdef0123456789abcdef0123456789abcdef0123456789',
    confirmed_at: '2026-12-15T10:05:00.000Z',
    unsubscribed_at: null,
    created_at: '2026-12-15T10:00:00.000Z',
    updated_at: '2026-12-15T10:05:00.000Z',
    ...overrides,
  };
}

function baseMessage(): NewsletterMessage {
  const rendered = renderNewsletterEmail(ISSUE, { unsubscribeUrl: 'https://therottenpotato.com/newsletter/unsubscribe?token=tok123' });
  return {
    to: 'reader@example.com',
    subject: rendered.subject,
    preheader: rendered.preheader,
    html: rendered.html,
    text: rendered.text,
    unsubscribeUrl: rendered.unsubscribeUrl,
  };
}

beforeEach(() => {
  clearSandboxOutbox();
});

describe('provider configuration boundary', () => {
  test('empty environment fails closed and names every missing flag', () => {
    const result = validateProviderConfig({});
    expect(result.ok).toBe(false);
    expect(result.config).toBeNull();
    const text = result.errors.join(' ');
    expect(text).toContain('NEWSLETTER_SEND_ENABLED=1');
    expect(text).toContain('NEWSLETTER_PROVIDER');
    expect(text).toContain('NEWSLETTER_APPROVED_BY');
    expect(text).toContain('NEWSLETTER_FROM_EMAIL');
  });

  test('a complete provider with the send flag off is still refused', () => {
    const result = validateProviderConfig({ ...RESEND_ENV, NEWSLETTER_SEND_ENABLED: '0' });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('Sending is disabled');
  });

  test('sandbox configuration validates with explicit flags', () => {
    const result = validateProviderConfig(BASE_ENV);
    expect(result.ok).toBe(true);
    expect(result.config?.provider).toBe('sandbox');
    expect(result.config?.fromEmail).toBe('dirt@therottenpotato.com');
    expect(result.config?.apiKey).toBeNull();
  });

  test('resend needs an API key, a postal address and a real sender address', () => {
    const missing = validateProviderConfig({ ...BASE_ENV, NEWSLETTER_PROVIDER: 'resend' });
    expect(missing.ok).toBe(false);
    expect(missing.errors.join(' ')).toContain('RESEND_API_KEY');
    expect(missing.errors.join(' ')).toContain('NEWSLETTER_POSTAL_ADDRESS');

    const badSender = validateProviderConfig({ ...RESEND_ENV, NEWSLETTER_FROM_EMAIL: 'dirt@example.com' });
    expect(badSender.ok).toBe(false);
    expect(badSender.errors.join(' ')).toContain('NEWSLETTER_FROM_EMAIL');

    const badReply = validateProviderConfig({ ...RESEND_ENV, NEWSLETTER_REPLY_TO: 'not-an-email' });
    expect(badReply.ok).toBe(false);
    expect(badReply.errors.join(' ')).toContain('NEWSLETTER_REPLY_TO');

    expect(validateProviderConfig(RESEND_ENV).ok).toBe(true);
  });

  test('an unknown provider is rejected', () => {
    const result = validateProviderConfig({ ...BASE_ENV, NEWSLETTER_PROVIDER: 'mailgun' });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('Unknown provider');
  });

  test('status is honest by default, reports the provider without secrets, and counts the sandbox', () => {
    const off = newsletterProviderStatus({});
    expect(off.version).toBe(NEWSLETTER_PROVIDER_VERSION);
    expect(off.provider).toBe('none');
    expect(off.enabled).toBe(false);
    expect(off.configured).toBe(false);
    expect(off.canSend).toBe(false);
    expect(off.reasons.length).toBeGreaterThan(0);

    const on = newsletterProviderStatus(RESEND_ENV);
    expect(on.provider).toBe('resend');
    expect(on.enabled).toBe(true);
    expect(on.configured).toBe(true);
    expect(on.canSend).toBe(true);
    expect(on.fromEmail).toBe('dirt@therottenpotato.com');
    expect(JSON.stringify(on)).not.toContain('re_test_key_1234567890abcd');
  });
});

describe('send boundary', () => {
  test('default environment refuses before any fetch call', async () => {
    let calls = 0;
    const result = await sendNewsletterMessage(
      {},
      baseMessage(),
      {
        fetch: (async () => {
          calls += 1;
          throw new Error('network must not be called');
        }) as unknown as typeof fetch,
      },
    );
    expect(result.ok).toBe(false);
    expect(result.sent).toBe(false);
    expect(calls).toBe(0);
  });

  test('sandbox records the message in memory and never calls fetch', async () => {
    let calls = 0;
    const result = await sendNewsletterMessage(BASE_ENV, baseMessage(), {
      fetch: (async () => {
        calls += 1;
        throw new Error('network must not be called');
      }) as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.provider).toBe('sandbox');
    expect(result.simulated).toBe(true);
    expect(result.sent).toBe(false);
    expect(calls).toBe(0);
    expect(getSandboxOutbox().length).toBe(1);
    expect(getSandboxOutbox()[0]?.to).toBe('reader@example.com');
    expect(newsletterProviderStatus(BASE_ENV).outbox).toBe(1);
  });

  test('resend adapter posts the expected payload with List-Unsubscribe headers', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: 'msg_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const result = await sendNewsletterMessage(RESEND_ENV, baseMessage(), { fetch: fakeFetch });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.sent).toBe(true);
    expect(result.simulated).toBe(false);
    expect(result.provider).toBe('resend');
    expect(result.messageId).toBe('msg_123');
    expect(calls.length).toBe(1);
    expect(calls[0]?.url).toBe('https://api.resend.com/emails');
    expect(calls[0]?.init?.method).toBe('POST');
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer re_test_key_1234567890abcd');
    const body = JSON.parse(String(calls[0]?.init?.body));
    expect(body.to).toEqual(['reader@example.com']);
    expect(body.from).toContain('<dirt@therottenpotato.com>');
    expect(body.subject).toContain('Get the Dirt.');
    expect(body.headers['List-Unsubscribe']).toBe('<https://therottenpotato.com/newsletter/unsubscribe?token=tok123>');
    expect(body.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(body.html).toContain('<!DOCTYPE html>');
    expect(body.text).toContain('Unsubscribe: https://therottenpotato.com/newsletter/unsubscribe?token=tok123');
  });

  test('resend errors and incomplete messages are reported, not hidden', async () => {
    const failing = (async () =>
      new Response(JSON.stringify({ message: 'Invalid API key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;
    const rejected = await sendNewsletterMessage(RESEND_ENV, baseMessage(), { fetch: failing });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.errors.join(' ')).toContain('HTTP 401');
      expect(rejected.errors.join(' ')).toContain('Invalid API key');
    }

    let calls = 0;
    const counting = (async () => {
      calls += 1;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const incomplete = await sendNewsletterMessage(RESEND_ENV, { ...baseMessage(), unsubscribeUrl: '' }, { fetch: counting });
    expect(incomplete.ok).toBe(false);
    expect(calls).toBe(0);
  });
});

describe('email template', () => {
  test('renders branded HTML and plain text with a preview notice and no tracking pixels', () => {
    const rendered = renderNewsletterEmail(ISSUE, { preview: true });
    expect(rendered.subject).toBe(ISSUE.subject ?? '');
    expect(rendered.html).toContain('<!DOCTYPE html>');
    expect(rendered.html).toContain('Get the Dirt.');
    expect(rendered.html).toContain('The Rotten Potato');
    expect(rendered.html).toContain('Your favorite tech company&#39;s least favorite website.');
    expect(rendered.html).toContain('max-width:640px');
    expect(rendered.html).toContain('Preview only — not sent.');
    expect(rendered.html).toContain('{{unsubscribe_url}}');
    expect(rendered.html).toContain('>Unsubscribe</a>');
    expect(rendered.html).not.toContain('<script');
    expect(rendered.html).not.toContain('<img');
    expect(rendered.text).toContain('A week of actual reporting.');
    expect(rendered.text).toContain('A real story (https://example.org/story)');
    expect(rendered.text).toContain('Unsubscribe: {{unsubscribe_url}}');
    expect(rendered.text).toContain('Preview only — not sent.');
  });

  test('uses the per-subscriber unsubscribe URL and postal address when provided', () => {
    const rendered = renderNewsletterEmail(ISSUE, {
      origin: 'https://therottenpotato.com',
      unsubscribeUrl: 'https://therottenpotato.com/newsletter/unsubscribe?token=deadbeefdeadbeef',
      postalAddress: 'PO Box 1, Testville',
      preview: false,
    });
    expect(rendered.html).toContain('href="https://therottenpotato.com/newsletter/unsubscribe?token=deadbeefdeadbeef"');
    expect(rendered.html).not.toContain('Preview only');
    expect(rendered.html).toContain('PO Box 1, Testville');
    expect(rendered.html).toContain('href="https://therottenpotato.com/methodology"');
    expect(rendered.text).toContain('Unsubscribe: https://therottenpotato.com/newsletter/unsubscribe?token=deadbeefdeadbeef');
    expect(rendered.text).toContain('PO Box 1, Testville');
    expect(rendered.text).not.toContain('Preview only');
  });

  test('escapes hostile title, subject, preheader and body content', () => {
    const evil = renderNewsletterEmail(
      {
        title: 'Title <script>alert("t")</script>',
        subject: 'Subject <img src=x onerror=alert(1)>',
        preheader: 'Preheader "><script>alert(2)</script>',
        body_md: 'Body <script>alert(3)</script>\n\n[bad](javascript:alert(4)) and [ok](https://example.org/a?x=1&y=2)',
      },
      { preview: true },
    );
    expect(evil.html).not.toContain('<script>alert');
    expect(evil.html).not.toContain('<img src=x');
    expect(evil.html).not.toContain('href="javascript:');
    expect(evil.html).toContain('<title>Subject &lt;img src=x onerror=alert(1)&gt;</title>');
    expect(evil.html).toContain('Preheader &quot;&gt;&lt;script&gt;alert(2)&lt;/script&gt;');
    expect(evil.html).toContain('Body &lt;script&gt;alert(3)&lt;/script&gt;');
    expect(evil.html).toContain('https://example.org/a?x=1&amp;y=2');
    // The plain-text version is not HTML, and contains none of our template markup.
    expect(evil.text).not.toContain('<p style=');
    expect(evil.text).toContain('ok (https://example.org/a?x=1&y=2)');
  });

  test('plain-text conversion is deterministic and keeps links readable', () => {
    const text = markdownToText('# Heading\n\nSome **bold** text with [a link](https://example.org/x) and `code`.\n\n- one\n- two');
    expect(text).toContain('Heading');
    expect(text).toContain('Some bold text with a link (https://example.org/x) and code.');
    expect(text).toContain('- one');
    expect(text).not.toContain('**');
    expect(text).not.toContain('](');
  });

  test('preview helper carries subject, HTML and text for the studio', () => {
    const preview = renderNewsletterEmailPreview(ISSUE);
    expect(preview.subject).toBe(ISSUE.subject ?? '');
    expect(preview.html.value).toContain('<!DOCTYPE html>');
    expect(preview.text.value).toContain('Unsubscribe: {{unsubscribe_url}}');
  });
});

describe('recipient eligibility and delivery plan', () => {
  test('only subscribed, confirmed subscribers with a valid token are deliverable', () => {
    expect(isDeliverableSubscriber(subscriber())).toBe(true);
    expect(isDeliverableSubscriber(subscriber({ status: 'unsubscribed' }))).toBe(false);
    expect(isDeliverableSubscriber(subscriber({ confirmed_at: null }))).toBe(false);
    expect(isDeliverableSubscriber(subscriber({ token: 'short' }))).toBe(false);
    expect(isDeliverableSubscriber(subscriber({ token: '<script>' }))).toBe(false);
  });

  test('buildMessageForSubscriber personalises the link and refuses ineligible rows', () => {
    const message = buildMessageForSubscriber(ISSUE, subscriber(), {
      origin: 'https://therottenpotato.com',
      postalAddress: 'PO Box 1, Testville',
    });
    expect(message).not.toBeNull();
    if (!message) return;
    expect(message.to).toBe('reader@example.com');
    const expected = `https://therottenpotato.com/newsletter/unsubscribe?token=${subscriber().token}`;
    expect(message.unsubscribeUrl).toBe(expected);
    expect(message.html).toContain(`href="${expected}"`);
    expect(message.text).toContain(`Unsubscribe: ${expected}`);
    expect(message.html).not.toContain('{{unsubscribe_url}}');

    expect(buildMessageForSubscriber(ISSUE, subscriber({ status: 'unsubscribed' }), { origin: 'https://therottenpotato.com' })).toBeNull();
    expect(buildMessageForSubscriber(ISSUE, subscriber({ confirmed_at: null }), { origin: 'https://therottenpotato.com' })).toBeNull();
    expect(buildMessageForSubscriber(ISSUE, subscriber({ email: 'broken' }), { origin: 'https://therottenpotato.com' })).toBeNull();
  });

  test('summariseRecipients separates confirmed, unconfirmed and unsubscribed', () => {
    const summary = summariseRecipients([
      subscriber(),
      subscriber({ id: '2', email: 'two@example.com', confirmed_at: null }),
      subscriber({ id: '3', email: 'three@example.com', status: 'unsubscribed', unsubscribed_at: '2026-12-15T11:00:00.000Z' }),
    ]);
    expect(summary).toEqual({ total: 3, subscribed: 2, unsubscribed: 1, confirmed: 1, unconfirmed: 1 });
  });

  test('a draft issue, disabled provider, missing origin and unconfirmed list all block the plan', () => {
    const ready = { ...ISSUE, status: 'ready' as const };
    const draft = planIssueSend(BASE_ENV, { ...ISSUE, status: 'draft' }, [subscriber()], { origin: 'https://therottenpotato.com' });
    expect(draft.ok).toBe(false);
    expect(draft.errors.join(' ')).toContain('Only an issue marked ready');

    const disabled = planIssueSend({}, ready, [subscriber()], { origin: 'https://therottenpotato.com' });
    expect(disabled.ok).toBe(false);
    expect(disabled.errors.join(' ')).toContain('Sending is disabled');

    const noOrigin = planIssueSend(BASE_ENV, ready, [subscriber()]);
    expect(noOrigin.ok).toBe(false);
    expect(noOrigin.errors.join(' ')).toContain('public https origin');

    const unconfirmed = planIssueSend(BASE_ENV, ready, [subscriber({ confirmed_at: null })], {
      origin: 'https://therottenpotato.com',
    });
    expect(unconfirmed.ok).toBe(false);
    expect(unconfirmed.errors.join(' ')).toContain('double opt-in'.replace('double', 'Double'));
    expect(unconfirmed.recipients.length).toBe(0);
  });

  test('a ready issue with a valid provider, origin and confirmed subscriber produces a plan', () => {
    const ready = { ...ISSUE, status: 'ready' as const };
    const subscribers = [
      subscriber(),
      subscriber({ id: '2', email: 'two@example.com', confirmed_at: null }),
      subscriber({ id: '3', email: 'three@example.com', status: 'unsubscribed', unsubscribed_at: '2026-12-15T11:00:00.000Z' }),
    ];
    const plan = planIssueSend(RESEND_ENV, ready, subscribers, { origin: 'https://therottenpotato.com' });
    expect(plan.ok).toBe(true);
    expect(plan.errors).toEqual([]);
    expect(plan.provider).toBe('resend');
    expect(plan.recipients.map((row) => row.email)).toEqual(['reader@example.com']);
    expect(plan.summary).toEqual({ total: 3, subscribed: 2, unsubscribed: 1, confirmed: 1, unconfirmed: 1 });
    expect(plan.fromEmail).toBe('dirt@therottenpotato.com');
    expect(JSON.stringify(plan)).not.toContain('re_test_key_1234567890abcd');
  });
});
