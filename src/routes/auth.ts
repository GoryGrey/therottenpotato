import { Hono } from 'hono';
import type { AppEnv, SessionUser } from '../lib/env';
import {
  MIN_PASSWORD_LENGTH,
  SESSION_COOKIE,
  cookieOptions,
  createSession,
  destroySession,
  hashPassword,
  rateLimit,
  verifyPassword,
} from '../lib/auth';
import { audit, all, exec, one, nowIso } from '../lib/db';
import { Form, checkMutation, clientIp, sessionTokenFromRequest, safeNext, str } from '../lib/forms';
import { accountPage, authPage } from '../views/auth';
import { layout } from '../views/layout';
import { html } from '../lib/html';
import type { ProductRow } from '../lib/repo';

export const routes = new Hono<AppEnv>();

/**
 * A valid-looking hash used when the email is unknown, so a failed sign-in
 * costs roughly the same time whether or not the account exists.
 */
const DUMMY_HASH =
  'pbkdf2$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

function setSessionCookie(c: { header: (name: string, value: string) => void }, token: string, origin: string): void {
  const secure = origin.startsWith('https://');
  c.header('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieOptions(secure)}`);
}

function clearSessionCookie(c: { header: (name: string, value: string) => void }, origin: string): void {
  const secure = origin.startsWith('https://');
  c.header('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`);
}

routes.get('/login', (c) => {
  const user = c.get('user');
  const next = safeNext(c.req.query('next'), '/account');
  if (user) return c.redirect(next, 303);
  return c.html(
    authPage(c, {
      title: 'Sign in',
      path: '/login',
      mode: 'login',
      next: next === '/account' ? undefined : next,
      notice: c.req.query('registered') ? 'Account created. You are signed in.' : undefined,
    }).toString(),
  );
});

routes.post('/login', async (c) => {
  const guard = await checkMutation(c, { allowAnonymous: true });
  if (!guard.ok) return guard.response;

  const ip = clientIp(c);
  const email = str(guard.form, 'email').toLowerCase().slice(0, 254);
  const password = str(guard.form, 'password').slice(0, 400);
  const next = safeNext(str(guard.form, 'next'), '/account');

  if (!rateLimit(`login:${ip}`, 10, 15 * 60_000) || !rateLimit(`login-email:${email}`, 6, 15 * 60_000)) {
    return c.html(
      authPage(c, {
        title: 'Sign in',
        path: '/login',
        mode: 'login',
        errors: ['Too many sign-in attempts. Wait a few minutes and try again.'],
        values: { email },
        next,
      }).toString(),
      429,
    );
  }

  if (!email || !password) {
    return c.html(
      authPage(c, {
        title: 'Sign in',
        path: '/login',
        mode: 'login',
        errors: ['Enter your email address and password.'],
        values: { email },
        next,
      }).toString(),
      400,
    );
  }

  const row = await one<{ id: string; password_hash: string; status: string; role: SessionUser['role']; display_name: string }>(
    c.env.DB,
    'SELECT id, password_hash, status, role, display_name FROM users WHERE email = ?',
    [email],
  );
  const valid = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !valid || row.status !== 'active') {
    return c.html(
      authPage(c, {
        title: 'Sign in',
        path: '/login',
        mode: 'login',
        errors: ['That email address and password do not match an active account.'],
        values: { email },
        next,
      }).toString(),
      401,
    );
  }

  const session = await createSession(c.env.DB, row.id, c.req.header('user-agent') ?? null);
  setSessionCookie(c, session.token, c.get('origin'));
  await audit(c.env.DB, { id: row.id, label: row.display_name }, 'auth.login', 'user', row.id, null);
  return c.redirect(next, 303);
});

routes.get('/register', (c) => {
  if (c.get('user')) return c.redirect('/account', 303);
  return c.html(authPage(c, { title: 'Create an account', path: '/register', mode: 'register' }).toString());
});

routes.post('/register', async (c) => {
  const guard = await checkMutation(c, { allowAnonymous: true });
  if (!guard.ok) return guard.response;

  const ip = clientIp(c);
  if (!rateLimit(`register:${ip}`, 5, 60 * 60_000)) {
    return c.html(
      authPage(c, {
        title: 'Create an account',
        path: '/register',
        mode: 'register',
        errors: ['Too many accounts created from this connection. Try again later.'],
      }).toString(),
      429,
    );
  }

  const form = new Form(guard.form);
  const email = form.email('email');
  const displayName = form.text('display_name', { label: 'Display name', required: true, min: 2, max: 40 });
  const password = str(guard.form, 'password');
  const confirm = str(guard.form, 'password_confirm');
  const accepted = str(guard.form, 'accept_terms') === '1';

  if (password.length < MIN_PASSWORD_LENGTH) form.fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (password.length > 200) form.fail('Password must be 200 characters or fewer.');
  if (password !== confirm) form.fail('The two passwords do not match.');
  if (!accepted) form.fail('You must accept the terms to create an account.');
  if (/[\u0000-\u001f]/.test(displayName)) form.fail('Display name contains invalid characters.');

  const values = { email, display_name: displayName };
  if (!form.ok) {
    return c.html(
      authPage(c, { title: 'Create an account', path: '/register', mode: 'register', errors: form.errors, values }).toString(),
      400,
    );
  }

  const existing = await one<{ id: string }>(c.env.DB, 'SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    return c.html(
      authPage(c, {
        title: 'Create an account',
        path: '/register',
        mode: 'register',
        errors: ['That email cannot be used for a new account. Try signing in instead.'],
        values,
      }).toString(),
      409,
    );
  }

  const id = crypto.randomUUID();
  const now = nowIso();
  const passwordHash = await hashPassword(password);
  try {
    await exec(
      c.env.DB,
      `INSERT INTO users (id, email, password_hash, display_name, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'member', 'active', ?, ?)`,
      [id, email, passwordHash, displayName, now, now],
    );
  } catch {
    return c.html(
      authPage(c, {
        title: 'Create an account',
        path: '/register',
        mode: 'register',
        errors: ['That email cannot be used for a new account. Try signing in instead.'],
        values,
      }).toString(),
      409,
    );
  }

  const session = await createSession(c.env.DB, id, c.req.header('user-agent') ?? null);
  setSessionCookie(c, session.token, c.get('origin'));
  await audit(c.env.DB, { id, label: displayName }, 'auth.register', 'user', id, 'role=member');
  return c.redirect('/account', 303);
});

routes.post('/logout', async (c) => {
  const guard = await checkMutation(c);
  if (!guard.ok) return guard.response;
  await destroySession(c.env.DB, sessionTokenFromRequest(c));
  clearSessionCookie(c, c.get('origin'));
  if (guard.user) {
    await audit(c.env.DB, { id: guard.user.id, label: guard.user.displayName }, 'auth.logout', 'user', guard.user.id, null);
  }
  return c.redirect('/', 303);
});

routes.get('/account', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/login?next=%2Faccount', 303);

  const [reviews, saved, sessionCount, member] = await Promise.all([
    all<{
      id: string;
      product_slug: string;
      product_name: string;
      rating: number;
      title: string;
      status: string;
      created_at: string;
      helpful_yes: number;
      moderation_note: string | null;
    }>(
      c.env.DB,
      `SELECT cr.id, p.slug AS product_slug, p.name AS product_name, cr.rating, cr.title,
              cr.status, cr.created_at, cr.helpful_yes, cr.moderation_note
       FROM community_reviews cr JOIN products p ON p.id = cr.product_id
       WHERE cr.user_id = ? ORDER BY cr.created_at DESC LIMIT 50`,
      [user.id],
    ),
    all<ProductRow>(
      c.env.DB,
      `SELECT p.*, comp.name AS company_name, comp.slug AS company_slug, cat.name AS category_name
       FROM saved_products sp
       JOIN products p ON p.id = sp.product_id
       LEFT JOIN companies comp ON comp.id = p.company_id
       LEFT JOIN categories cat ON cat.slug = p.category_slug
       WHERE sp.user_id = ? ORDER BY sp.created_at DESC LIMIT 50`,
      [user.id],
    ),
    one<{ c: number }>(c.env.DB, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ? AND expires_at > ?', [
      user.id,
      nowIso(),
    ]),
    one<{ created_at: string }>(c.env.DB, 'SELECT created_at FROM users WHERE id = ?', [user.id]),
  ]);

  return c.html(
    accountPage(c, {
      reviews,
      saved,
      sessionCount: Number(sessionCount?.c ?? 0),
      memberSince: member?.created_at ?? nowIso(),
      notice: c.req.query('saved') ? 'Saved products updated.' : c.req.query('review') ? 'Review submitted for moderation.' : undefined,
    }).toString(),
  );
});

routes.post('/account/delete', async (c) => {
  const guard = await checkMutation(c, { loginNext: '/account' });
  if (!guard.ok) return guard.response;

  const user = guard.user;
  const password = str(guard.form, 'password');
  const confirm = str(guard.form, 'confirm');
  const row = await one<{ password_hash: string }>(c.env.DB, 'SELECT password_hash FROM users WHERE id = ?', [user.id]);

  const fail = (message: string) =>
    c.html(
      layout(
        c,
        { title: 'Delete account', path: '/account', noindex: true },
        html`<div class="container page">
          <header class="page__header">
            <p class="eyebrow">Account</p>
            <h1 class="page__title">Delete account</h1>
          </header>
          <div class="form-error" role="alert">${message}</div>
          <p><a class="btn btn--ghost" href="/account">Back to your account</a></p>
        </div>`,
      ).toString(),
      400,
    );

  if (confirm !== 'DELETE') return fail('Type DELETE exactly to confirm.');
  if (!row || !(await verifyPassword(password, row.password_hash))) return fail('That password is not correct.');

  await audit(c.env.DB, { id: user.id, label: user.displayName }, 'account.delete', 'user', user.id, 'self-service deletion');
  await exec(c.env.DB, 'DELETE FROM users WHERE id = ?', [user.id]);
  clearSessionCookie(c, c.get('origin'));
  return c.redirect('/?account=deleted', 303);
});
