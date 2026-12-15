import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, type RawHtml } from '../../lib/html';
import { refShell } from './layout';
import { checkMutation, clientIp, str } from '../../lib/forms';
import { rateLimit } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { newsletterCollectionEnabled } from '../../lib/newsletter-provider';
import {
  NEWSLETTER,
  formatWeekRange,
  getPublicIssueBySlug,
  getSubscriberByToken,
  listPublicIssues,
  maskEmail,
  renderIssueHtml,
  subscribe,
  unsubscribeByToken,
} from '../../lib/newsletter';

/**
 * Get the Dirt. — public pages in the canonical design.
 *
 * The signup records an explicit consent. There is no email provider connected,
 * so the page says so instead of promising an inbox delivery that cannot happen.
 * The unsubscribe page works from the token link stored with the subscriber.
 */

export const newsletter = new Hono<AppEnv>();

const kicker = (text: string) => html`<p class="rp-kicker">${text}</p>`;

function formFields(c: Context<AppEnv>, opts: { display?: string; errors?: string[]; email?: string } = {}): RawHtml {
  return html`
    ${opts.errors && opts.errors.length > 0
      ? html`<div class="rp-form__error" role="alert">${opts.errors.map((error) => html`<p>${error}</p>`)}</div>`
      : null}
    <form class="rp-form" action="/newsletter/subscribe" method="post" novalidate>
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
      <input type="hidden" name="source" value="/newsletter" />
      <div class="rp-skip" aria-hidden="true">
        <label for="nl-website">Leave this field empty</label>
        <input id="nl-website" type="text" name="website" tabindex="-1" autocomplete="off" />
      </div>
      <label class="rp-label" for="nl-email">Email address</label>
      <input
        class="rp-input"
        id="nl-email"
        type="email"
        name="email"
        value="${opts.email ?? ''}"
        required
        maxlength="254"
        autocomplete="email"
        inputmode="email"
        placeholder="you@example.com"
      />
      <label class="rp-check">
        <input type="checkbox" name="consent" value="1" required />
        <span>${NEWSLETTER.consentText}</span>
      </label>
      <button class="rp-btn rp-btn--primary" type="submit">${opts.display ?? 'Sign me up'}</button>
    </form>`;
}

function signupPage(
  c: Context<AppEnv>,
  opts: { notice?: string; errors?: string[]; email?: string; status?: 200 | 400 | 429 | 503 } = {},
): Response {
  const collectionEnabled = newsletterCollectionEnabled(c.env as unknown as Record<string, string | undefined>);
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('The newsletter')}
      <h1 class="rp-masthead__title">${NEWSLETTER.name}</h1>
      <p class="rp-masthead__lede">${NEWSLETTER.tagline}</p>
      <p class="rp-chiprow">
        <span class="rp-tag rp-tag--blue">Weekly, when there is something real</span>
        <span class="rp-tag rp-tag--muted">No paid placement</span>
        <span class="rp-tag rp-tag--amber">${collectionEnabled ? 'Delivery not active yet' : 'Signup paused'}</span>
      </p>
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    ${opts.notice
      ? html`<p class="rp-form__ok" role="status">${opts.notice}</p>`
      : null}
    <div class="rp-notice" role="note">
      <b>${NEWSLETTER.deliveryNote}</b>
    </div>
    <h2>What you are signing up for</h2>
    <p>${NEWSLETTER.description}</p>
    <ul>
      <li>Published stories and investigations, with a link to every one.</li>
      <li>New independent review evidence and scores that actually moved.</li>
      <li>Nothing invented to fill a section. Some weeks are thin, and the issue will say so.</li>
    </ul>
    <h2>${collectionEnabled ? 'Sign up' : 'Signup is paused'}</h2>
    ${collectionEnabled
      ? html`${formFields(c, { errors: opts.errors, email: opts.email })}
    <p class="rp-fineprint">
      We store your email address, the consent wording above, the time you agreed and the page you came from.
      Nothing else. No tracking pixels, no opens, no clicks. Read the <a href="/privacy">privacy page</a>.
      You can unsubscribe from any email, or with the link that is stored with your record.
    </p>`
      : html`<div class="rp-notice" role="note"><b>No email provider is configured, so public signup is turned off and no address is collected.</b></div>
    <p>When a delivery provider is configured and approved, the form will open here. Any addresses collected before the pause stay on the list with their consent records, and none can be sent mail until delivery is switched on.</p>`}
    <h2>Past issues</h2>
    <p><a href="/newsletter/issues">The archive</a> lists only issues that have actually gone out. Right now that is none, and the page says so.</p>
    <p class="rp-fineprint">A draft is never shown here as an issue. When delivery is approved, the first real issue will appear in the archive.</p>
  </section>`;
  return c.html(
    refShell(
      c,
      { title: NEWSLETTER.name, description: NEWSLETTER.tagline, canonical: '/newsletter', bodyClass: 'rp-page' },
      body,
    ).toString(),
    opts.status ?? 200,
  );
}

newsletter.get('/newsletter', (c) => {
  const subscribed = c.req.query('subscribed') === '1';
  const unsubscribed = c.req.query('unsubscribed') === '1';
  const notice = subscribed
    ? 'Your address and consent are recorded. No message will be sent until delivery is switched on and approved. Keep this page in mind: there is no confirmation email, because there is no email provider yet.'
    : unsubscribed
      ? 'You are off the list. The record shows the date and the reason (unsubscribe link).'
      : undefined;
  return signupPage(c, { notice });
});

newsletter.post('/newsletter/subscribe', async (c) => {
  const guard = await checkMutation(c, { allowAnonymous: true });
  if (!guard.ok) return guard.response;
  if (!newsletterCollectionEnabled(c.env as unknown as Record<string, string | undefined>)) {
    return signupPage(c, {
      notice: 'Signup is paused: no email provider is configured, so nothing was stored.',
      status: 503,
    });
  }
  const form = guard.form;
  // Honeypot: a filled hidden field gets a quiet success and no record.
  if (str(form, 'website').trim() !== '') {
    return c.redirect('/newsletter?subscribed=1', 303);
  }
  if (!rateLimit(`newsletter:${clientIp(c)}`, 12, 60_000)) {
    return signupPage(c, {
      errors: ['Too many attempts from this connection. Wait a minute and try again.'],
      status: 429,
    });
  }
  const email = str(form, 'email');
  const consent = str(form, 'consent') === '1';
  const result = await subscribe(c.env.DB, {
    email,
    consent,
    consentText: NEWSLETTER.consentText,
    source: str(form, 'source') || '/newsletter',
  });
  if (!result.ok) {
    return signupPage(c, { errors: [result.error], email, status: 400 });
  }
  return c.redirect('/newsletter?subscribed=1', 303);
});

newsletter.get('/newsletter/unsubscribe', async (c) => {
  const token = (c.req.query('token') ?? '').trim();
  const subscriber = token ? await getSubscriberByToken(c.env.DB, token) : null;
  const body = !subscriber
    ? html`
      <section class="rp-masthead">
        <div class="rp-wrap">
          ${kicker('Unsubscribe')}
          <h1 class="rp-masthead__title">That link does not work.</h1>
          <p class="rp-masthead__lede">The token is missing or it does not match a record on the list. Nothing was changed.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/newsletter">Back to the newsletter</a></p>
        </div>
      </section>`
    : subscriber.status === 'unsubscribed'
      ? html`
      <section class="rp-masthead">
        <div class="rp-wrap">
          ${kicker('Unsubscribe')}
          <h1 class="rp-masthead__title">Already off the list.</h1>
          <p class="rp-masthead__lede">${maskEmail(subscriber.email)} was unsubscribed on ${formatDate(subscriber.unsubscribed_at ?? subscriber.updated_at)}. Nothing further is needed.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/newsletter">Back to the newsletter</a></p>
        </div>
      </section>`
      : html`
      <section class="rp-masthead">
        <div class="rp-wrap">
          ${kicker('Unsubscribe')}
          <h1 class="rp-masthead__title">Take a break from the dirt?</h1>
          <p class="rp-masthead__lede">Confirm that you want to remove ${maskEmail(subscriber.email)} from the Get the Dirt. list.</p>
        </div>
      </section>
      <section class="rp-wrap rp-section rp-prose">
        <form class="rp-form" action="/newsletter/unsubscribe" method="post">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <input type="hidden" name="token" value="${subscriber.token}" />
          <button class="rp-btn rp-btn--primary" type="submit">Unsubscribe me</button>
          <a class="rp-btn rp-btn--ghost" href="/newsletter">Keep me on the list</a>
        </form>
        <p class="rp-fineprint">Unsubscribing changes the record immediately. The row is kept so we can show that your request was honoured, and so a re-consent is explicit if you ever return.</p>
      </section>`;
  return c.html(
    refShell(
      c,
      { title: 'Unsubscribe', description: 'Remove an address from the Get the Dirt. newsletter list.', bodyClass: 'rp-page', noindex: true },
      body,
    ).toString(),
  );
});

newsletter.post('/newsletter/unsubscribe', async (c) => {
  const guard = await checkMutation(c, { allowAnonymous: true });
  if (!guard.ok) return guard.response;
  const result = await unsubscribeByToken(c.env.DB, str(guard.form, 'token'));
  if (!result.ok) {
    return c.html(
      refShell(
        c,
        { title: 'Unsubscribe', bodyClass: 'rp-page', noindex: true },
        html`<section class="rp-masthead"><div class="rp-wrap">
          ${kicker('Unsubscribe')}
          <h1 class="rp-masthead__title">That link does not work.</h1>
          <p class="rp-masthead__lede">${result.error} Nothing was changed.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/newsletter">Back to the newsletter</a></p>
        </div></section>`,
      ).toString(),
      400,
    );
  }
  return c.redirect('/newsletter?unsubscribed=1', 303);
});

newsletter.get('/newsletter/issues', async (c) => {
  const issues = await listPublicIssues(c.env.DB);
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Get the Dirt.')}
      <h1 class="rp-masthead__title">The archive.</h1>
      <p class="rp-masthead__lede">Every issue that has actually gone out. Drafts and pre-launch previews stay in the studio.</p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${issues.length > 0
      ? html`<div class="rp-divlist">
          ${issues.map(
            (issue) => html`<article class="rp-strow">
              <p class="rp-kicker">${issue.week_start && issue.week_end ? formatWeekRange(issue.week_start, issue.week_end) : formatDate(issue.updated_at)}</p>
              <h3><a href="/newsletter/issues/${issue.slug}">${issue.title}</a></h3>
              <p class="rp-strow__dek">${issue.preheader ?? NEWSLETTER.tagline}</p>
            </article>`,
          )}
        </div>`
      : html`<div class="rp-emptyband">
          <p class="rp-kicker">The archive</p>
          <h3>Nothing has gone out yet.</h3>
          <p>There is no email provider connected, so no issue can be sent. Signup and draft preparation work; delivery does not exist yet. We will not list a draft here as though it had been issued.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/newsletter">Get the Dirt.</a></p>
        </div>`}
  </section>`;
  return c.html(
    refShell(
      c,
      { title: 'Get the Dirt. archive', description: 'Issues of the Get the Dirt. newsletter that have been sent.', canonical: '/newsletter/issues', bodyClass: 'rp-page' },
      body,
    ).toString(),
  );
});

newsletter.get('/newsletter/issues/:slug', async (c) => {
  const issue = await getPublicIssueBySlug(c.env.DB, c.req.param('slug'));
  if (!issue) return c.notFound();
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Get the Dirt.')}
      <h1 class="rp-masthead__title">${issue.title}</h1>
      ${issue.week_start && issue.week_end ? html`<p class="rp-masthead__lede">${formatWeekRange(issue.week_start, issue.week_end)}</p>` : null}
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    ${renderIssueHtml(issue)}
    <p class="rp-fineprint">Published issue. <a href="/newsletter">Subscribe to Get the Dirt.</a></p>
  </section>`;
  return c.html(
    refShell(
      c,
      { title: issue.title, description: issue.preheader ?? NEWSLETTER.tagline, canonical: `/newsletter/issues/${issue.slug}`, bodyClass: 'rp-page' },
      body,
    ).toString(),
  );
});
