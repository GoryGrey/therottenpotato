import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, type RawHtml } from '../lib/html';
import { layout } from '../views/layout';
import { emptyState, sectionHeader } from '../views/components';
import { formatDate } from '../lib/format';
import { audit, all, exec, one, nowIso } from '../lib/db';
import { getProductBySlug } from '../lib/repo';
import { Form, checkMutation, clientIp, str } from '../lib/forms';
import { sameOriginReturnPath } from '../lib/security';
import { rateLimit } from '../lib/auth';
import { pagination } from '../views/components';

export const routes = new Hono<AppEnv>();

const OWNERSHIP = ['bought', 'gifted', 'borrowed', 'unspecified', 'pre_order'] as const;
const OWNERSHIP_LABEL: Record<string, string> = {
  bought: 'I bought it',
  gifted: 'A company gave it to me',
  borrowed: 'I borrowed it',
  pre_order: 'I pre-ordered it',
  unspecified: 'I would rather not say',
};

interface HubReview {
  id: string;
  rating: number;
  title: string;
  body: string;
  ownership: string;
  usage_period: string | null;
  disclosure: string | null;
  created_at: string;
  helpful_yes: number;
  display_name: string;
  product_slug: string;
  product_name: string;
  category_name: string | null;
  spudscore: number | null;
  score_status: string;
}

routes.get('/couch-potatoes', async (c) => {
  const demo = c.get('demoMode');
  const page = Math.max(1, Number(c.req.query('page') ?? 1) || 1);
  const perPage = 12;

  const where = ["cr.status = 'approved'", demo ? '1 = 1' : 'p.is_demo = 0'];
  const [reviews, total, stats, pendingCount] = await Promise.all([
    all<HubReview>(
      c.env.DB,
      `SELECT cr.id, cr.rating, cr.title, cr.body, cr.ownership, cr.usage_period, cr.disclosure,
              cr.created_at, cr.helpful_yes, u.display_name,
              p.slug AS product_slug, p.name AS product_name, cat.name AS category_name,
              p.spudscore, p.score_status
       FROM community_reviews cr
       JOIN users u ON u.id = cr.user_id
       JOIN products p ON p.id = cr.product_id
       LEFT JOIN categories cat ON cat.slug = p.category_slug
       WHERE ${where.join(' AND ')}
       ORDER BY cr.helpful_yes DESC, cr.created_at DESC
       LIMIT ? OFFSET ?`,
      [perPage, (page - 1) * perPage],
    ),
    one<{ c: number }>(
      c.env.DB,
      `SELECT COUNT(*) AS c FROM community_reviews cr JOIN products p ON p.id = cr.product_id WHERE ${where.join(' AND ')}`,
    ),
    one<{ reviews: number; contributors: number; products: number; approved: number }>(
      c.env.DB,
      `SELECT
         (SELECT COUNT(*) FROM community_reviews WHERE status = 'approved') AS reviews,
         (SELECT COUNT(DISTINCT user_id) FROM community_reviews WHERE status = 'approved') AS contributors,
         (SELECT COUNT(DISTINCT product_id) FROM community_reviews WHERE status = 'approved') AS products,
         (SELECT COUNT(*) FROM community_reviews WHERE status = 'approved') AS approved`,
    ),
    one<{ c: number }>(c.env.DB, "SELECT COUNT(*) AS c FROM community_reviews WHERE status = 'pending'"),
  ]);

  const totalPages = Math.max(1, Math.ceil(Number(total?.c ?? 0) / perPage));

  const body = html`
  <div class="container page">
    <header class="community-hero">
      <div>
        <p class="eyebrow">The Couch Potatoes</p>
        <h1 class="page__title">What owners say, with the fine print attached.</h1>
        <p class="page__lede">
          Reader reviews of products people actually use. Every review is moderated before it appears,
          and every review shows how the reviewer got the product. We do not claim a review is a
          “verified purchase” unless a real verification mechanism exists — at the moment, none does.
        </p>
      </div>
      <dl class="community-stats">
        <div><dt>Published reviews</dt><dd>${Number(stats?.reviews ?? 0)}</dd></div>
        <div><dt>Contributors</dt><dd>${Number(stats?.contributors ?? 0)}</dd></div>
        <div><dt>Products covered</dt><dd>${Number(stats?.products ?? 0)}</dd></div>
        <div><dt>Awaiting moderation</dt><dd>${Number(pendingCount?.c ?? 0)}</dd></div>
      </dl>
    </header>

    <div class="community-grid">
      <div class="community-main">
        ${sectionHeader('Latest reader reviews', {
          note: 'Sorted by helpful votes, then newest.',
        })}
        ${reviews.length === 0
          ? emptyState(
              'No community reviews yet',
              'Pick a product and write the first one. Reviews are moderated before publication, and you must disclose any commercial relationship.',
              { href: '/products', label: 'Find a product' },
            )
          : html`<ul class="review-list">
              ${reviews.map(
                (review) => html`<li class="review-card">
                  <div class="review-card__head">
                    <div>
                      <p class="review-card__product">
                        <a href="/product/${review.product_slug}">${review.product_name}</a>
                        <span class="muted"> · ${review.category_name ?? ''}</span>
                      </p>
                      <h3 class="review-card__title">${review.title}</h3>
                    </div>
                    <div class="review-card__rating" aria-label="Rated ${review.rating} out of 10">
                      <span class="review-card__number">${review.rating}</span><span class="review-card__max">/10</span>
                    </div>
                  </div>
                  <p class="review-card__body">${review.body}</p>
                  <p class="review-card__meta">
                    <strong>${review.display_name}</strong>
                    · ${OWNERSHIP_LABEL[review.ownership] ?? review.ownership}
                    ${review.usage_period ? html` · used for ${review.usage_period}` : null}
                    · ${formatDate(review.created_at)}
                  </p>
                  ${review.disclosure ? html`<p class="review-card__disclosure">Disclosure: ${review.disclosure}</p>` : null}
                  <div class="review-card__foot">
                    <span class="mono muted">${review.helpful_yes} found this helpful</span>
                    ${c.get('user')
                      ? html`<form method="post" action="/review/${review.id}/helpful" class="inline-form">
                          <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                          <button class="btn btn--ghost btn--sm" type="submit">Helpful</button>
                        </form>
                        <details class="report">
                          <summary>Report</summary>
                          <form method="post" action="/review/${review.id}/report" class="report__form">
                            <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
                            <label class="visually-hidden" for="report-${review.id}">Reason</label>
                            <select class="select" id="report-${review.id}" name="reason" required>
                              <option value="spam">Spam or advertising</option>
                              <option value="abuse">Harassment or abuse</option>
                              <option value="fake">Suspected fake review</option>
                              <option value="undisclosed">Undisclosed commercial interest</option>
                              <option value="other">Something else</option>
                            </select>
                            <input class="input" name="detail" maxlength="500" placeholder="Optional detail" />
                            <button class="btn btn--ghost btn--sm" type="submit">Send report</button>
                          </form>
                        </details>`
                      : html`<a class="mono" href="/login?next=%2Fcouch-potatoes">Sign in to vote or report</a>`}
                  </div>
                </li>`,
              )}
            </ul>`}
        ${pagination(page, totalPages, '/couch-potatoes')}
      </div>

      <aside class="community-aside">
        <div class="callout">
          <p class="callout__title">Write a review</p>
          <p class="callout__body">
            Choose the product first. You can rate it, explain what you use it for, and say how you got it.
          </p>
          <a class="callout__link" href="/products">Browse products →</a>
        </div>

        <div class="callout">
          <p class="callout__title">How moderation works</p>
          <ul class="rules-list">
            <li>Reviews publish after a moderator reads them. Typically within two working days.</li>
            <li>One review per person per product. Editing means deleting and resubmitting.</li>
            <li>Disclose free hardware, review units, sponsorships or employment.</li>
            <li>No referral links, no competitor hit pieces, no personal attacks.</li>
            <li>Ratings feed the community channel only. They never overwrite independent review scores.</li>
          </ul>
          <p class="callout__body">
            Suspected manipulation? <a href="/contact">Contact the editors</a>.
          </p>
        </div>

        <div class="callout callout--stark">
          <p class="callout__title">What this is not</p>
          <p class="callout__body">
            Community ratings are opinions. They are shown separately from independent reviewer scores and
            Potato Labs results, and they carry a small-sample correction. A product with four enthusiastic
            owners is not automatically good.
          </p>
        </div>
      </aside>
    </div>
  </div>`;

  return c.html(
    layout(
      c,
      {
        title: 'The Couch Potatoes — community product reviews',
        description:
          'Moderated reader reviews with ownership and conflict-of-interest disclosures. Separate from independent review scores.',
        path: '/couch-potatoes',
      },
      body,
    ).toString(),
  );
});

routes.get('/product/:slug/review', async (c) => {
  const user = c.get('user');
  const slug = c.req.param('slug');
  if (!user) return c.redirect(`/login?next=${encodeURIComponent(`/product/${slug}/review`)}`, 303);
  const product = await getProductBySlug(c.env.DB, slug);
  if (!product) return c.notFound();

  return c.html(layout(c, { title: `Review ${product.name}`, path: `/product/${slug}/review`, noindex: true }, reviewForm(c, product.name, slug)).toString());
});

function reviewForm(
  c: Context<AppEnv>,
  productName: string,
  slug: string,
  values: Record<string, string> = {},
  errors: string[] = [],
): RawHtml {
  const user = c.get('user');
  return html`
  <div class="container page">
    <header class="page__header">
      <p class="eyebrow">Community review</p>
      <h1 class="page__title">${productName}</h1>
      <p class="page__lede">
        Posting as <strong>${user?.displayName ?? ''}</strong>. Your review is held for moderation.
        It will show your display name, your rating and how you got the product.
      </p>
    </header>

    ${errors.length > 0 ? html`<div class="form-error" role="alert">${errors.map((error) => html`<p>${error}</p>`)}</div>` : null}

    <form method="post" action="/product/${slug}/review" class="review-form">
      <input type="hidden" name="_csrf" value="${c.get('csrf')}" />
      <div class="review-form__row">
        <div class="field">
          <label for="review-rating">Rating (1 = unusable, 10 = excellent)</label>
          <select class="select" id="review-rating" name="rating" required>
            ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(
              (value) => html`<option value="${value}" ${values.rating === String(value) ? html`selected` : null}>${value}</option>`,
            )}
          </select>
          <p class="field__hint">Rate your own experience, not the marketing.</p>
        </div>
        <div class="field">
          <label for="review-ownership">How did you get it?</label>
          <select class="select" id="review-ownership" name="ownership" required>
            ${OWNERSHIP.map(
              (value) => html`<option value="${value}" ${values.ownership === value ? html`selected` : null}>${OWNERSHIP_LABEL[value]}</option>`,
            )}
          </select>
        </div>
        <div class="field">
          <label for="review-usage">How long have you used it?</label>
          <input class="input" id="review-usage" name="usage_period" maxlength="40" placeholder="e.g. 6 months" value="${values.usage_period ?? ''}" />
        </div>
      </div>

      <div class="field">
        <label for="review-title">Headline</label>
        <input class="input" id="review-title" name="title" required minlength="6" maxlength="120" value="${values.title ?? ''}" placeholder="Say the useful thing, not the loud thing" />
      </div>

      <div class="field">
        <label for="review-body">Your review</label>
        <textarea class="textarea" id="review-body" name="body" required minlength="60" maxlength="5000" placeholder="What do you use it for? What worked? What failed? What would you tell someone about to buy it?">${values.body ?? ''}</textarea>
        <p class="field__hint">60–5,000 characters. Facts and specifics help. Links are not allowed.</p>
      </div>

      <div class="field">
        <label for="review-disclosure">Commercial disclosure (optional)</label>
        <input class="input" id="review-disclosure" name="disclosure" maxlength="500" value="${values.disclosure ?? ''}" placeholder="e.g. I work for a competitor; I received this as a review unit" />
      </div>

      <label class="check">
        <input type="checkbox" name="confirm_original" value="1" required />
        <span>This is my own experience, I have no undisclosed commercial relationship with the maker, and I understand a moderator may decline to publish it.</span>
      </label>

      <button class="btn" type="submit">Submit for moderation</button>
    </form>
  </div>`;
}

routes.post('/product/:slug/review', async (c) => {
  const user = c.get('user');
  const slug = c.req.param('slug');
  if (!user) return c.redirect(`/login?next=${encodeURIComponent(`/product/${slug}/review`)}`, 303);

  const guard = await checkMutation(c, { loginNext: `/product/${slug}/review` });
  if (!guard.ok) return guard.response;

  if (!rateLimit(`community-review:${user.id}`, 5, 60 * 60_000)) {
    return c.text('You have submitted several reviews recently. Try again later.', 429);
  }

  const product = await getProductBySlug(c.env.DB, slug);
  if (!product) return c.notFound();

  const form = new Form(guard.form);
  const rating = form.int('rating', { label: 'Rating', required: true, min: 1, max: 10 });
  const title = form.text('title', { label: 'Headline', required: true, min: 6, max: 120 });
  const body = form.text('body', { label: 'Review', required: true, min: 60, max: 5000 });
  const ownership = form.pick('ownership', OWNERSHIP, 'unspecified');
  const usage = form.optional('usage_period', { max: 40 });
  const disclosure = form.optional('disclosure', { max: 500 });
  const original = str(guard.form, 'confirm_original') === '1';

  if (!original) form.fail('Confirm the review is your own experience.');
  if (/https?:\/\//i.test(body) || /www\./i.test(body)) form.fail('Links are not allowed in community reviews.');
  if (body.split(/\s+/).length < 15) form.fail('Write at least 15 words so the review is useful.');

  if (!form.ok) {
    return c.html(
      layout(
        c,
        { title: `Review ${product.name}`, path: `/product/${slug}/review`, noindex: true },
        reviewForm(
          c,
          product.name,
          slug,
          { rating: String(rating ?? ''), title, body, ownership, usage_period: usage ?? '', disclosure: disclosure ?? '' },
          form.errors,
        ),
      ).toString(),
      400,
    );
  }

  const duplicate = await one<{ id: string }>(
    c.env.DB,
    `SELECT id FROM community_reviews
     WHERE user_id = ? AND product_id = ? AND status IN ('pending', 'approved')
       AND created_at > datetime('now', '-30 days')
     LIMIT 1`,
    [user.id, product.id],
  );
  if (duplicate) {
    return c.html(
      layout(
        c,
        { title: `Review ${product.name}`, path: `/product/${slug}/review`, noindex: true },
        html`<div class="container page">
          <header class="page__header">
            <p class="eyebrow">Community review</p>
            <h1 class="page__title">You already reviewed this product</h1>
          </header>
          <p class="page__lede">One review per person per product. If you need to correct it, contact the editors and they will handle the revision.</p>
          <p><a class="btn btn--ghost" href="/product/${slug}">Back to the product</a></p>
        </div>`,
      ).toString(),
      409,
    );
  }

  const id = crypto.randomUUID();
  await exec(
    c.env.DB,
    `INSERT INTO community_reviews
      (id, product_id, user_id, rating, title, body, ownership, usage_period, disclosure, status, created_at, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 0)`,
    [id, product.id, user.id, rating ?? 5, title, body, ownership, usage, disclosure, nowIso()],
  );
  await audit(c.env.DB, { id: user.id, label: user.displayName }, 'community.review.submit', 'community_review', id, `product=${slug}`);
  return c.redirect(`/product/${slug}?review=pending`, 303);
});

routes.post('/review/:id/helpful', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  if (!user) return c.redirect('/login?next=%2Fcouch-potatoes', 303);
  const guard = await checkMutation(c, { loginNext: '/couch-potatoes' });
  if (!guard.ok) return guard.response;

  if (!rateLimit(`helpful:${user.id}`, 60, 60 * 60_000)) return c.text('Slow down.', 429);

  const review = await one<{ id: string; user_id: string; status: string; product_slug: string }>(
    c.env.DB,
    `SELECT cr.id, cr.user_id, cr.status, p.slug AS product_slug
     FROM community_reviews cr JOIN products p ON p.id = cr.product_id WHERE cr.id = ?`,
    [id],
  );
  if (!review || review.status !== 'approved') return c.notFound();
  if (review.user_id === user.id) {
    return c.redirect(sameOriginReturnPath(c.req.header('referer'), c.get('origin'), '/couch-potatoes'), 303);
  }

  await exec(
    c.env.DB,
    'INSERT OR IGNORE INTO community_votes (review_id, user_id, value, created_at) VALUES (?, ?, 1, ?)',
    [id, user.id, nowIso()],
  );
  await exec(
    c.env.DB,
    'UPDATE community_reviews SET helpful_yes = (SELECT COUNT(*) FROM community_votes WHERE review_id = ? AND value = 1) WHERE id = ?',
    [id, id],
  );
  return c.redirect(sameOriginReturnPath(c.req.header('referer'), c.get('origin'), '/couch-potatoes'), 303);
});

routes.post('/review/:id/report', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const guard = await checkMutation(c, { loginNext: '/couch-potatoes' });
  if (!guard.ok) return guard.response;

  if (!rateLimit(`report:${clientIp(c)}`, 10, 60 * 60_000)) return c.text('Too many reports from this connection.', 429);

  const reason = formPick(str(guard.form, 'reason'), ['spam', 'abuse', 'fake', 'undisclosed', 'other']);
  if (!reason) return c.text('Choose a reason.', 400);

  const review = await one<{ id: string }>(c.env.DB, 'SELECT id FROM community_reviews WHERE id = ?', [id]);
  if (!review) return c.notFound();

  await exec(
    c.env.DB,
    `INSERT INTO moderation_reports (id, target_type, target_id, reason, detail, reporter_id, status, created_at)
     VALUES (?, 'community_review', ?, ?, ?, ?, 'open', ?)`,
    [crypto.randomUUID(), id, reason, str(guard.form, 'detail').slice(0, 500) || null, user?.id ?? null, nowIso()],
  );
  return c.redirect('/couch-potatoes?reported=1', 303);
});

routes.post('/product/:slug/save', async (c) => {
  const user = c.get('user');
  const slug = c.req.param('slug');
  if (!user) return c.redirect(`/login?next=${encodeURIComponent(`/product/${slug}`)}`, 303);
  const guard = await checkMutation(c, { loginNext: `/product/${slug}` });
  if (!guard.ok) return guard.response;

  const product = await getProductBySlug(c.env.DB, slug);
  if (!product) return c.notFound();

  const existing = await one<{ u: string }>(
    c.env.DB,
    'SELECT user_id AS u FROM saved_products WHERE user_id = ? AND product_id = ?',
    [user.id, product.id],
  );
  if (existing) {
    await exec(c.env.DB, 'DELETE FROM saved_products WHERE user_id = ? AND product_id = ?', [user.id, product.id]);
  } else {
    await exec(
      c.env.DB,
      'INSERT INTO saved_products (user_id, product_id, created_at) VALUES (?, ?, ?)',
      [user.id, product.id, nowIso()],
    );
  }
  return c.redirect(`/product/${slug}`, 303);
});

function formPick<T extends string>(value: string, allowed: readonly T[]): T | null {
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}


