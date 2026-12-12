import type { Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html } from '../lib/html';
import { layout } from './layout';

/**
 * Temporary page shell used only while a route module is being built.
 * A route must not ship to production on top of this.
 */
export function placeholder(
  c: Context<AppEnv>,
  title: string,
  path: string,
  note = 'This section is still being built.',
): Response {
  return c.html(
    layout(
      c,
      { title, path, noindex: true },
      html`<div class="container page">
        <p class="eyebrow">Under construction</p>
        <h1 class="page__title">${title}</h1>
        <p class="page__lede">${note}</p>
        <p><a class="btn btn--ghost" href="/">Back to the homepage</a></p>
      </div>`,
    ).toString(),
  );
}
