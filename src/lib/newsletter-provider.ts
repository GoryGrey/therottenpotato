import { BRAND_IDENTITY } from './brand';
import { esc, markdown, raw, type RawHtml } from './html';
import { NEWSLETTER, isValidEmail, type NewsletterIssue, type NewsletterSubscriber } from './newsletter';

/**
 * Get the Dirt. — delivery provider boundary and email template.
 *
 * Delivery is still blocked in the running site: no route calls this module's
 * send function, and no credentials exist. This module defines the safe
 * boundary the owner must cross before any message can leave:
 *
 *   - sending is OFF unless the server sets NEWSLETTER_SEND_ENABLED=1;
 *   - a provider must be named explicitly (sandbox or resend);
 *   - the sender address, owner approval and (for a real provider) the API key
 *     and postal address must be present and valid;
 *   - recipients must be subscribed AND confirmed (double opt-in); every row in
 *     the current database has confirmed_at = NULL, so a delivery plan selects
 *     zero people until double opt-in exists;
 *   - the sandbox provider records messages in memory and never touches the
 *     network; the Resend adapter is behind the same config gate and accepts an
 *     injectable fetch for tests.
 *
 * No open/click tracking is added by this template and no subscriber metric is
 * invented anywhere.
 */

export const NEWSLETTER_PROVIDER_VERSION = 'newsletter-provider-1.0.0';

export type NewsletterRuntimeEnv = Record<string, string | undefined>;

export type NewsletterProviderName = 'sandbox' | 'resend';

export interface ProviderConfig {
  provider: NewsletterProviderName;
  fromEmail: string;
  fromName: string;
  replyTo: string | null;
  postalAddress: string | null;
  approvedBy: string;
  apiKey: string | null;
}

export interface ProviderValidation {
  ok: boolean;
  config: ProviderConfig | null;
  errors: string[];
}

export interface ProviderStatus {
  version: string;
  /** Provider named in the environment, or 'none'. Never a secret. */
  provider: string;
  enabled: boolean;
  configured: boolean;
  /** True only when every guard passes. The studio still has no send route. */
  canSend: boolean;
  fromEmail: string | null;
  reasons: string[];
  outbox: number;
}

export interface NewsletterMessage {
  to: string;
  subject: string;
  preheader: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
}

export type SendResult =
  | {
      ok: true;
      sent: boolean;
      simulated: boolean;
      provider: NewsletterProviderName;
      messageId: string;
      errors: [];
    }
  | {
      ok: false;
      sent: false;
      simulated: false;
      provider: string;
      messageId: null;
      errors: string[];
    };

function readFlag(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function providerNameFromEnv(env: NewsletterRuntimeEnv): string {
  return readFlag(env.NEWSLETTER_PROVIDER).toLowerCase() || 'none';
}

/**
 * Public signup collection is open only when a provider has been selected.
 * With no provider (the default on a fresh preview), the form is disabled and
 * no email address is collected.
 */
export function newsletterCollectionEnabled(env: NewsletterRuntimeEnv): boolean {
  const provider = providerNameFromEnv(env);
  return provider === 'sandbox' || provider === 'resend';
}

/**
 * Strict validation of the server-side send settings. Any missing or malformed
 * value blocks sending; nothing defaults to a real provider.
 */
export function validateProviderConfig(env: NewsletterRuntimeEnv): ProviderValidation {
  const errors: string[] = [];
  const providerRaw = readFlag(env.NEWSLETTER_PROVIDER).toLowerCase();
  const enabled = readFlag(env.NEWSLETTER_SEND_ENABLED) === '1';

  if (!enabled) {
    errors.push('Sending is disabled. Set NEWSLETTER_SEND_ENABLED=1 on the server after owner approval.');
  }
  let provider: NewsletterProviderName | null = null;
  if (providerRaw === 'sandbox' || providerRaw === 'resend') {
    provider = providerRaw;
  } else if (providerRaw === '') {
    errors.push('No provider selected. Set NEWSLETTER_PROVIDER to sandbox or resend.');
  } else {
    errors.push(`Unknown provider "${providerRaw.slice(0, 40)}". Supported: sandbox, resend.`);
  }

  const approvedBy = readFlag(env.NEWSLETTER_APPROVED_BY);
  if (approvedBy.length < 2) {
    errors.push('Record who approved delivery in NEWSLETTER_APPROVED_BY.');
  }

  const fromEmail = readFlag(env.NEWSLETTER_FROM_EMAIL).toLowerCase();
  if (!fromEmail || !isValidEmail(fromEmail) || /@(?:example\.(?:com|org|net)|example\.invalid|test)$/i.test(fromEmail)) {
    errors.push('NEWSLETTER_FROM_EMAIL must be a real address on the verified sending domain.');
  }

  const fromName = readFlag(env.NEWSLETTER_FROM_NAME) || BRAND_IDENTITY.name;

  const replyToRaw = readFlag(env.NEWSLETTER_REPLY_TO).toLowerCase();
  let replyTo: string | null = null;
  if (replyToRaw) {
    if (!isValidEmail(replyToRaw)) errors.push('NEWSLETTER_REPLY_TO is not a valid email address.');
    else replyTo = replyToRaw;
  }

  const postalAddressRaw = readFlag(env.NEWSLETTER_POSTAL_ADDRESS);
  const postalAddress = postalAddressRaw ? postalAddressRaw.slice(0, 300) : null;

  let apiKey: string | null = null;
  if (provider === 'resend') {
    const key = readFlag(env.RESEND_API_KEY);
    if (!key || key.length < 12) {
      errors.push('RESEND_API_KEY is missing or too short for the Resend provider.');
    } else {
      apiKey = key;
    }
    if (!postalAddress || postalAddress.length < 8) {
      errors.push('NEWSLETTER_POSTAL_ADDRESS is required for a real provider: bulk email needs a valid postal address in the footer.');
    }
  }

  if (errors.length > 0 || !provider) {
    return { ok: false, config: null, errors };
  }
  return {
    ok: true,
    errors: [],
    config: {
      provider,
      fromEmail,
      fromName,
      replyTo,
      postalAddress,
      approvedBy,
      apiKey,
    },
  };
}

/** Summary for the studio. Contains no secrets and never triggers a send. */
export function newsletterProviderStatus(env: NewsletterRuntimeEnv): ProviderStatus {
  const validation = validateProviderConfig(env);
  return {
    version: NEWSLETTER_PROVIDER_VERSION,
    provider: providerNameFromEnv(env),
    enabled: readFlag(env.NEWSLETTER_SEND_ENABLED) === '1',
    configured: validation.ok,
    canSend: validation.ok,
    fromEmail: validation.ok && validation.config ? validation.config.fromEmail : null,
    reasons: validation.ok ? [] : validation.errors,
    outbox: sandboxOutbox.length,
  };
}

// ---------------------------------------------------------------------------
// Sandbox provider (memory only, never the network)
// ---------------------------------------------------------------------------

export interface SandboxRecord {
  recordedAt: string;
  to: string;
  subject: string;
  unsubscribeUrl: string;
  htmlBytes: number;
  textBytes: number;
}

const sandboxOutbox: SandboxRecord[] = [];

export function getSandboxOutbox(): readonly SandboxRecord[] {
  return sandboxOutbox;
}

export function clearSandboxOutbox(): void {
  sandboxOutbox.length = 0;
}

// ---------------------------------------------------------------------------
// Resend adapter (only reachable when the config gate passes)
// ---------------------------------------------------------------------------

async function sendViaResend(
  config: ProviderConfig,
  message: NewsletterMessage,
  fetchImpl: typeof fetch,
): Promise<SendResult> {
  if (!config.apiKey) {
    return { ok: false, sent: false, simulated: false, provider: 'resend', messageId: null, errors: ['Missing API key.'] };
  }
  const payload = {
    from: `${config.fromName} <${config.fromEmail}>`,
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
    ...(config.replyTo ? { reply_to: config.replyTo } : {}),
    headers: {
      'List-Unsubscribe': `<${message.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      const detail =
        body && typeof body === 'object' && 'message' in body ? String((body as { message: unknown }).message).slice(0, 200) : '';
      return {
        ok: false,
        sent: false,
        simulated: false,
        provider: 'resend',
        messageId: null,
        errors: [`Resend rejected the message with HTTP ${response.status}${detail ? `: ${detail}` : ''}.`],
      };
    }
    const id = body && typeof body === 'object' && 'id' in body ? String((body as { id: unknown }).id) : '';
    return {
      ok: true,
      sent: true,
      simulated: false,
      provider: 'resend',
      messageId: id || `resend-${Date.now()}`,
      errors: [],
    };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      sent: false,
      simulated: false,
      provider: 'resend',
      messageId: null,
      errors: [`Resend request failed before a response: ${messageText.slice(0, 160)}`],
    };
  }
}

/**
 * Send one already-rendered message. The only function in the codebase that can
 * contact a provider, and only when every server-side guard is satisfied.
 */
export async function sendNewsletterMessage(
  env: NewsletterRuntimeEnv,
  message: NewsletterMessage,
  deps: { fetch?: typeof fetch } = {},
): Promise<SendResult> {
  const validation = validateProviderConfig(env);
  if (!validation.ok || !validation.config) {
    return {
      ok: false,
      sent: false,
      simulated: false,
      provider: providerNameFromEnv(env),
      messageId: null,
      errors: validation.errors,
    };
  }
  const config = validation.config;
  if (
    !isValidEmail(message.to) ||
    !message.subject.trim() ||
    !message.html.trim() ||
    !message.text.trim() ||
    !message.unsubscribeUrl.trim()
  ) {
    return {
      ok: false,
      sent: false,
      simulated: false,
      provider: config.provider,
      messageId: null,
      errors: ['The message is incomplete: recipient, subject, HTML, text and unsubscribe URL are all required.'],
    };
  }

  if (config.provider === 'sandbox') {
    sandboxOutbox.push({
      recordedAt: new Date().toISOString(),
      to: message.to,
      subject: message.subject,
      unsubscribeUrl: message.unsubscribeUrl,
      htmlBytes: message.html.length,
      textBytes: message.text.length,
    });
    if (sandboxOutbox.length > 50) sandboxOutbox.splice(0, sandboxOutbox.length - 50);
    return {
      ok: true,
      sent: false,
      simulated: true,
      provider: 'sandbox',
      messageId: `sandbox-${sandboxOutbox.length}`,
      errors: [],
    };
  }

  const fetchImpl = deps.fetch ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) {
    return {
      ok: false,
      sent: false,
      simulated: false,
      provider: 'resend',
      messageId: null,
      errors: ['No fetch implementation is available in this runtime.'],
    };
  }
  return sendViaResend(config, message, fetchImpl);
}

// ---------------------------------------------------------------------------
// Email template
// ---------------------------------------------------------------------------

export interface EmailTemplateOptions {
  /** Absolute unsubscribe URL for one subscriber. Omit for a preview. */
  unsubscribeUrl?: string;
  /** Site origin used to build a placeholder unsubscribe URL when provided. */
  origin?: string;
  /** Adds an explicit preview notice; never used for a real send. */
  preview?: boolean;
  /** Postal address to print in the footer. */
  postalAddress?: string | null;
}

export interface RenderedEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
}

const PREVIEW_UNSUBSCRIBE = '{{unsubscribe_url}}';

const FONT = "Arial, 'Helvetica Neue', Helvetica, sans-serif";
const DISPLAY = "'Arial Black', 'Archivo', Impact, Arial, sans-serif";

const HTML_STYLES: [RegExp, string][] = [
  [/<h2>/g, `<h2 style="margin:28px 0 12px;font-family:${DISPLAY};font-style:italic;font-weight:900;font-size:26px;line-height:1.1;letter-spacing:-0.4px;color:#0b0b0b;">`],
  [/<h3>/g, `<h3 style="margin:24px 0 8px;font-family:${DISPLAY};font-style:italic;font-weight:900;font-size:20px;line-height:1.2;color:#0b0b0b;">`],
  [/<h4>/g, `<h4 style="margin:20px 0 8px;font-family:${FONT};font-weight:700;font-size:16px;line-height:1.3;color:#0b0b0b;">`],
  [/<p>/g, `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.6;color:#1a1a1a;">`],
  [/<ul>/g, `<ul style="margin:0 0 16px;padding-left:22px;font-family:${FONT};font-size:16px;line-height:1.6;color:#1a1a1a;">`],
  [/<li>/g, `<li style="margin:0 0 8px;">`],
  [/<blockquote>/g, `<blockquote style="margin:0 0 16px;padding:10px 16px;border-left:4px solid #6cc8f5;background:#f3f7fb;font-family:${FONT};font-size:15px;line-height:1.55;color:#1a1a1a;">`],
  [/<code>/g, `<code style="font-family:Consolas,'Courier New',monospace;font-size:14px;background:#eef2f6;padding:1px 4px;">`],
  [/<hr \/>/g, `<hr style="border:0;border-top:2px solid #0b0b0b;margin:28px 0;" />`],
  [/<strong>/g, `<strong style="font-weight:700;color:#0b0b0b;">`],
  [/<a href="/g, `<a style="color:#005a8d;text-decoration:underline;" href="`],
];

function styleEmailHtml(rendered: string): string {
  let out = rendered;
  for (const [pattern, replacement] of HTML_STYLES) out = out.replace(pattern, replacement);
  return out;
}

/** Readable plain-text rendering of the issue Markdown. Never emits HTML tags. */
export function markdownToText(md: string): string {
  const text = md
    .replace(/\r\n?/g, '\n')
    .replace(/^#{1,4}\s+(.*)$/gm, (_all, heading: string) => `${heading}\n${'-'.repeat(Math.min(40, heading.length))}`)
    .replace(/^---+$/gm, '----------------------------------------')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
    .replace(/^>\s?/gm, '> ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

function firstParagraph(md: string): string {
  const match = md.match(/^\s*([^\n#>*\-][^\n]*)/m);
  return match ? match[1]!.trim() : '';
}

/**
 * Render the branded HTML and plain-text email for an issue. All dynamic text
 * is escaped: Markdown goes through the conservative renderer in html.ts and
 * every other field passes through esc().
 */
export function renderNewsletterEmail(
  issue: Pick<NewsletterIssue, 'title' | 'subject' | 'preheader' | 'body_md'> & { slug?: string },
  options: EmailTemplateOptions = {},
): RenderedEmail {
  const subject = (issue.subject || issue.title || NEWSLETTER.name).replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  const preheader = (issue.preheader || firstParagraph(issue.body_md) || NEWSLETTER.tagline)
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 180);
  const origin = (options.origin ?? '').replace(/\/+$/, '');
  let unsubscribeUrl: string;
  if (options.unsubscribeUrl) {
    unsubscribeUrl = options.unsubscribeUrl;
  } else if (origin) {
    unsubscribeUrl = `${origin}/newsletter/unsubscribe?token=${PREVIEW_UNSUBSCRIBE}`;
  } else {
    unsubscribeUrl = PREVIEW_UNSUBSCRIBE;
  }
  const linkBase = origin || (options.preview ? '{{origin}}' : '');
  const postalAddress = (options.postalAddress ?? '').trim();
  const previewNote = options.preview
    ? `<tr><td style="padding:0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px dashed #b26a00;background:#fff6e5;margin:16px 0;"><tr><td style="padding:10px 14px;font-family:${FONT};font-size:13px;line-height:1.5;color:#5a3600;"><strong>Preview only — not sent.</strong> Delivery is blocked: no provider is active. This is how the email will look once delivery is approved.</td></tr></table></td></tr>`
    : '';

  const contentHtml = styleEmailHtml(markdown(issue.body_md).value);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light" />
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#efeae0;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#efeae0;">
<tr><td align="center" style="padding:24px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;width:100%;background:#fffdf8;border:1px solid #0b0b0b;">
<tr><td style="background:#0b0b0b;padding:22px 24px 20px;">
<p style="margin:0 0 6px;font-family:${FONT};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#6cc8f5;font-weight:700;">${esc(NEWSLETTER.name)}</p>
<p style="margin:0;font-family:${DISPLAY};font-style:italic;font-weight:900;font-size:26px;line-height:1.05;letter-spacing:-0.5px;color:#ffffff;text-transform:uppercase;">The Rotten Potato</p>
<p style="margin:8px 0 0;font-family:${FONT};font-size:13px;line-height:1.45;color:#c9e9fa;">${esc(BRAND_IDENTITY.slogan)}</p>
</td></tr>
${previewNote}
<tr><td style="padding:24px 24px 8px;">
${contentHtml}
</td></tr>
<tr><td style="padding:0 24px 24px;">
<hr style="border:0;border-top:1px solid #cfc9bd;margin:8px 0 18px;" />
<p style="margin:0 0 10px;font-family:${FONT};font-size:13px;line-height:1.55;color:#3d3a33;">You are receiving this because you signed up for Get the Dirt. at The Rotten Potato and agreed to receive the newsletter. No paid placement, no tracking pixels, no invented exclusives.</p>
<p style="margin:0 0 10px;font-family:${FONT};font-size:13px;line-height:1.55;color:#3d3a33;">
<a style="color:#005a8d;text-decoration:underline;" href="${esc(unsubscribeUrl)}">Unsubscribe</a> — the link stops every message to this address and updates the record immediately.
</p>
${postalAddress ? `<p style="margin:0 0 10px;font-family:${FONT};font-size:12px;line-height:1.5;color:#5a564c;">${esc(postalAddress)}</p>` : ''}
<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:1.5;color:#5a564c;">${esc(NEWSLETTER.name)} · The Rotten Potato${linkBase ? ` · <a style="color:#005a8d;text-decoration:underline;" href="${esc(linkBase)}/methodology">How we score</a> · <a style="color:#005a8d;text-decoration:underline;" href="${esc(linkBase)}/privacy">Privacy</a>` : ''}</p>
${options.preview ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:12px;line-height:1.5;color:#5a3600;">Preview generated by the studio. Unsubscribe links are replaced per subscriber when delivery exists.</p>` : ''}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = `${NEWSLETTER.name}
${BRAND_IDENTITY.slogan}

${markdownToText(issue.body_md)}

----------------------------------------
You are receiving this because you signed up for Get the Dirt. at The Rotten Potato and agreed to receive the newsletter. No paid placement, no tracking pixels, no invented exclusives.
Unsubscribe: ${unsubscribeUrl}
${postalAddress ? `${postalAddress}\n` : ''}${options.preview ? '\nPreview only — not sent. Delivery is blocked: no provider is active.\n' : ''}`;

  return { subject, preheader, html, text, unsubscribeUrl };
}

/** Preview helper for the studio. The HTML is placed in a sandboxed iframe. */
export function renderNewsletterEmailPreview(
  issue: Pick<NewsletterIssue, 'title' | 'subject' | 'preheader' | 'body_md'> & { slug?: string },
): { html: RawHtml; text: RawHtml; subject: string } {
  const rendered = renderNewsletterEmail(issue, { preview: true });
  return {
    subject: rendered.subject,
    // RawHtml is safe here: every field was escaped by renderNewsletterEmail,
    // and the studio wraps it in <iframe sandbox srcdoc="…"> with no scripts.
    html: raw(rendered.html),
    text: raw(rendered.text),
  };
}

// ---------------------------------------------------------------------------
// Recipient eligibility and delivery planning
// ---------------------------------------------------------------------------

const TOKEN_RE = /^[a-f0-9]{16,64}$/;

export interface RecipientSummary {
  total: number;
  subscribed: number;
  unsubscribed: number;
  confirmed: number;
  unconfirmed: number;
}

/** A subscriber may receive mail only with active status and a confirmed opt-in. */
export function isDeliverableSubscriber(row: Pick<NewsletterSubscriber, 'status' | 'confirmed_at' | 'token'>): boolean {
  return row.status === 'subscribed' && Boolean(row.confirmed_at) && TOKEN_RE.test(row.token);
}

export function summariseRecipients(subscribers: readonly NewsletterSubscriber[]): RecipientSummary {
  let subscribed = 0;
  let unsubscribed = 0;
  let confirmed = 0;
  let unconfirmed = 0;
  for (const row of subscribers) {
    if (row.status === 'subscribed') {
      subscribed += 1;
      if (isDeliverableSubscriber(row)) confirmed += 1;
      else unconfirmed += 1;
    } else {
      unsubscribed += 1;
    }
  }
  return { total: subscribers.length, subscribed, unsubscribed, confirmed, unconfirmed };
}

export interface SubscriberMessageOptions {
  origin?: string;
  postalAddress?: string | null;
}

/** Build the per-subscriber message including their personal unsubscribe link. */
export function buildMessageForSubscriber(
  issue: Pick<NewsletterIssue, 'title' | 'subject' | 'preheader' | 'body_md'> & { slug?: string },
  subscriber: Pick<NewsletterSubscriber, 'email' | 'status' | 'confirmed_at' | 'token'>,
  options: SubscriberMessageOptions = {},
): NewsletterMessage | null {
  if (!isDeliverableSubscriber(subscriber)) return null;
  if (!isValidEmail(subscriber.email)) return null;
  const unsubscribeUrl = `${(options.origin ?? '').replace(/\/+$/, '')}/newsletter/unsubscribe?token=${subscriber.token}`;
  const rendered = renderNewsletterEmail(issue, {
    unsubscribeUrl,
    origin: options.origin,
    postalAddress: options.postalAddress,
    preview: false,
  });
  return {
    to: subscriber.email,
    subject: rendered.subject,
    preheader: rendered.preheader,
    html: rendered.html,
    text: rendered.text,
    unsubscribeUrl,
  };
}

export interface DeliveryPlan {
  ok: boolean;
  version: string;
  errors: string[];
  provider: string;
  /** Rows that satisfy status=subscribed AND confirmed opt-in. */
  recipients: NewsletterSubscriber[];
  summary: RecipientSummary;
  fromEmail: string | null;
  postalAddress: string | null;
}

/**
 * Dry delivery plan. Checks the issue state, the provider gate and the list,
 * and returns the eligible recipients. Never sends and never writes.
 *
 * Double opt-in gate: a subscriber needs confirmed_at. The current subscribe
 * flow records consent but cannot send a confirmation email, so confirmed_at is
 * NULL for every row and this plan will select nobody until that exists.
 */
export function planIssueSend(
  env: NewsletterRuntimeEnv,
  issue: Pick<NewsletterIssue, 'title' | 'subject' | 'body_md' | 'status'>,
  subscribers: readonly NewsletterSubscriber[],
  options: { origin?: string } = {},
): DeliveryPlan {
  const validation = validateProviderConfig(env);
  const errors = [...validation.errors];
  const summary = summariseRecipients(subscribers);
  const recipients = subscribers.filter((row) => isDeliverableSubscriber(row));
  const origin = (options.origin ?? '').trim();

  if (!/^https:\/\/[^\s/]+/i.test(origin) && !/^http:\/\/localhost(?::\d+)?/i.test(origin)) {
    errors.push('A public https origin is required so links and unsubscribe URLs in the email are absolute.');
  }
  if (issue.status !== 'ready') {
    errors.push('Only an issue marked ready can enter a delivery plan. Drafts never send.');
  }
  if (!(issue.subject ?? '').trim() && !(issue.title ?? '').trim()) {
    errors.push('The issue has no subject line.');
  }
  if (!(issue.body_md ?? '').trim()) {
    errors.push('The issue has no body.');
  }
  if (recipients.length === 0) {
    if (summary.subscribed > 0 && summary.confirmed === 0) {
      errors.push(
        'No subscriber has a confirmed opt-in (confirmed_at is null). Double opt-in is not implemented yet, so nobody can be mailed.',
      );
    } else if (summary.subscribed === 0) {
      errors.push('There are no subscribed recipients.');
    } else {
      errors.push('No deliverable recipients.');
    }
  }

  return {
    ok: errors.length === 0,
    version: NEWSLETTER_PROVIDER_VERSION,
    errors,
    provider: validation.ok && validation.config ? validation.config.provider : providerNameFromEnv(env),
    recipients,
    summary,
    fromEmail: validation.ok && validation.config ? validation.config.fromEmail : null,
    postalAddress: validation.ok && validation.config ? validation.config.postalAddress : null,
  };
}
