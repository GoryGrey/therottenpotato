import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, type RawHtml } from '../lib/html';
import { layout, type PageMeta } from './layout';
import { formatDate, formatRelative } from '../lib/format';
import { scoreBadge } from './components';
import type { ProductRow } from '../lib/repo';

export interface AuthPageOptions {
  title: string;
  path: string;
  /** 'login' | 'register' */
  mode: 'login' | 'register';
  errors?: string[];
  values?: Record<string, string>;
  next?: string;
  notice?: string;
}

function fieldError(errors: string[] | undefined, needle: string): RawHtml | null {
  const match = errors?.find((error) => error.toLowerCase().includes(needle));
  return match ? html`<p class="field__error">${match}</p>` : null;
}

export function authPage(c: Context<AppEnv>, options: AuthPageOptions): RawHtml {
  const isLogin = options.mode === 'login';
  const values = options.values ?? {};
  const meta: PageMeta = {
    title: options.title,
    path: options.path,
    description: isLogin
      ? 'Sign in to The Rotten Potato to rate products, save records and follow corrections.'
      : 'Create a free account to rate products and contribute evidence-backed reviews.',
    noindex: true,
  };

  const otherErrors = (options.errors ?? []).filter(
    (error) =>
      !/email/i.test(error) &&
      !/password/i.test(error) &&
      !/display name/i.test(error) &&
      !/terms/i.test(error),
  );

  const body = html`
  <div class="container auth">
    <div class="auth__intro">
      <p class="eyebrow">${isLogin ? 'Sign in' : 'Create an account'}</p>
      <h1 class="auth__title">${isLogin ? 'Back to the spud.' : 'Join the Couch Potatoes.'}</h1>
      <p class="auth__lede">
        ${isLogin
          ? 'Sign in to rate products, save records and submit reviews for moderation.'
          : 'Accounts are free. We store an email address, a display name and a hashed password. Nothing else is required.'}
      </p>
      <ul class="auth__rules">
        <li>Every community review is moderated before it appears.</li>
        <li>We do not mark a review as a verified purchase unless a real check exists.</li>
        <li>Manufacturers cannot buy a rating, an account exception or moderation favour.</li>
        <li>You can delete your account and its reviews at any time.</li>
      </ul>
      <p class="auth__switch">
        ${isLogin
          ? html`No account yet? <a href="/register">Create one</a>.`
          : html`Already registered? <a href="/login">Sign in</a>.`}
      </p>
    </div>

    <form class="auth__form" method="post" action="${isLogin ? '/login' : '/register'}" novalidate>
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
      ${isLogin && options.next ? html`<input type="hidden" name="next" value="${options.next}" />` : null}

      ${options.notice ? html`<p class="form-ok">${options.notice}</p>` : null}
      ${otherErrors.length > 0 ? html`<div class="form-error" role="alert">${otherErrors.map((e) => html`<p>${e}</p>`)}</div>` : null}

      <div class="field">
        <label for="auth-email">Email address</label>
        <input class="input" id="auth-email" name="email" type="email" autocomplete="email" required value="${values.email ?? ''}" />
        ${fieldError(options.errors, 'email')}
      </div>

      ${isLogin
        ? null
        : html`<div class="field">
            <label for="auth-name">Display name</label>
            <input class="input" id="auth-name" name="display_name" type="text" autocomplete="nickname" required minlength="2" maxlength="40" value="${values.display_name ?? ''}" />
            <p class="field__hint">This is the name shown next to your reviews. Do not use a company name.</p>
            ${fieldError(options.errors, 'display name')}
          </div>`}

      <div class="field">
        <label for="auth-password">Password</label>
        <input class="input" id="auth-password" name="password" type="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required minlength="${isLogin ? 1 : 12}" />
        <p class="field__hint">${isLogin ? '' : 'At least 12 characters. A passphrase of several words is good.'}</p>
        ${fieldError(options.errors, 'password')}
      </div>

      ${isLogin
        ? null
        : html`<div class="field">
            <label for="auth-confirm">Confirm password</label>
            <input class="input" id="auth-confirm" name="password_confirm" type="password" autocomplete="new-password" required minlength="12" />
          </div>
          <label class="check">
            <input type="checkbox" name="accept_terms" value="1" />
            <span>I understand that reviews are opinions, that moderation decisions are published in the rules, and that my display name will be shown publicly.</span>
          </label>`}

      <button class="btn" type="submit">${isLogin ? 'Sign in' : 'Create account'}</button>
      <p class="auth__fineprint">
        By continuing you accept the <a href="/terms">terms</a> and <a href="/privacy">privacy notice</a>.
        ${isLogin ? html`<a href="/contact">Contact us</a> if you cannot get in.` : null}
      </p>
    </form>
  </div>`;

  return layout(c, meta, body);
}

export interface AccountReview {
  id: string;
  product_slug: string;
  product_name: string;
  rating: number;
  title: string;
  status: string;
  created_at: string;
  helpful_yes: number;
  moderation_note: string | null;
}

export function accountPage(
  c: Context<AppEnv>,
  data: {
    reviews: AccountReview[];
    saved: ProductRow[];
    errors?: string[];
    notice?: string;
    sessionCount: number;
    memberSince: string;
  },
): RawHtml {
  const user = c.get('user');
  if (!user) return authPage(c, { title: 'Sign in', path: '/login', mode: 'login' });

  const body = html`
  <div class="container page">
    <header class="page__header">
      <p class="eyebrow">Your account</p>
      <h1 class="page__title">${user.displayName}</h1>
      <p class="page__lede">
        ${user.email} · ${user.role === 'member' ? 'Reader account' : `${user.role} access`} ·
        member since ${formatDate(data.memberSince)}
      </p>
    </header>

    ${data.notice ? html`<p class="form-ok">${data.notice}</p>` : null}
    ${(data.errors ?? []).length > 0
      ? html`<div class="form-error" role="alert">${(data.errors ?? []).map((e) => html`<p>${e}</p>`)}</div>`
      : null}

    <div class="account-grid">
      <section class="account-panel">
        <h2 class="account-panel__title">Your reviews</h2>
        ${data.reviews.length === 0
          ? html`<p class="muted">You have not submitted a review yet. Open a product record to add one.</p>`
          : html`<div class="table-wrap"><table class="data-table">
              <thead><tr><th>Product</th><th>Rating</th><th>Status</th><th>Submitted</th></tr></thead>
              <tbody>
                ${data.reviews.map(
                  (review) => html`<tr>
                    <td><a href="/product/${review.product_slug}">${review.title}</a><br /><span class="muted">${review.product_name}</span></td>
                    <td class="mono">${review.rating}/10</td>
                    <td>
                      <span class="tag tag--status tag--s-${review.status === 'approved' ? 'rated' : review.status === 'rejected' ? 'discontinued' : 'provisional'}">${review.status}</span>
                      ${review.moderation_note ? html`<br /><span class="muted">${review.moderation_note}</span>` : null}
                    </td>
                    <td class="mono">${formatDate(review.created_at)}</td>
                  </tr>`,
                )}
              </tbody>
            </table></div>`}
        <p class="account-panel__note">Reviews stay pending until a moderator checks them. We never label a review “verified purchase” unless a real verification mechanism exists.</p>
      </section>

      <section class="account-panel">
        <h2 class="account-panel__title">Saved products</h2>
        ${data.saved.length === 0
          ? html`<p class="muted">Nothing saved yet. Use “Save” on a product record.</p>`
          : html`<ul class="saved-list">
              ${data.saved.map(
                (product) => html`<li class="saved-list__item">
                  ${scoreBadge(product.spudscore, product.score_status, { size: 'sm' })}
                  <a href="/product/${product.slug}">${product.name}</a>
                  <span class="mono muted">${product.company_name ?? ''}</span>
                </li>`,
              )}
            </ul>`}
        <p class="account-panel__note">Watchlists are stored against your account only. They are not shared.</p>
      </section>

      <section class="account-panel account-panel--wide">
        <h2 class="account-panel__title">Session and data</h2>
        <p class="muted">
          ${data.sessionCount} active session${data.sessionCount === 1 ? '' : 's'} for this account.
          Passwords are stored as salted PBKDF2 hashes. We do not store IP addresses on your profile.
        </p>
        <form method="post" action="/logout" class="inline-form">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <button class="btn btn--ghost" type="submit">Sign out</button>
        </form>
      </section>

      <section class="account-panel account-panel--wide account-panel--danger">
        <h2 class="account-panel__title">Delete your account</h2>
        <p class="muted">
          This removes your account, your sessions, your saved products and your community reviews.
          Published editorial content is not affected because readers cannot publish articles.
          This cannot be undone.
        </p>
        <form method="post" action="/account/delete" class="danger-form">
          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
          <div class="field">
            <label for="delete-password">Confirm your password</label>
            <input class="input" id="delete-password" name="password" type="password" autocomplete="current-password" required />
          </div>
          <div class="field">
            <label for="delete-confirm">Type DELETE to confirm</label>
            <input class="input" id="delete-confirm" name="confirm" type="text" required pattern="DELETE" />
          </div>
          <button class="btn btn--danger" type="submit">Delete account permanently</button>
        </form>
      </section>
    </div>
  </div>`;

  return layout(c, { title: 'Your account', path: '/account', noindex: true }, body);
}

export function reviewStatusNote(status: string): string {
  switch (status) {
    case 'approved':
      return 'Published';
    case 'rejected':
      return 'Not published';
    default:
      return 'Awaiting moderation';
  }
}

export function relativeTime(value: string): string {
  return formatRelative(value);
}
