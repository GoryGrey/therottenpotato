import { Hono } from 'hono';
import type { AppEnv } from '../lib/env';
import { html } from '../lib/html';
import { CONCEPTS, previewShell } from './shared';
import { routes as reference } from './ref';

/**
 * Design prototype area. Mounted at /preview, excluded from the sitemap,
 * marked noindex and never linked from production navigation.
 */
export const routes = new Hono<AppEnv>();

routes.get('/', (c) => {
  const body = html`<main class="index">
  <div class="index__head">
    <p class="index__eyebrow">The Rotten Potato · design review</p>
    <h1>The reference direction, built.</h1>
    <p>
      One design direction, taken from the supplied reference: black and baby blue, big italic
      headlines, a cinematic hero, editorial cards and a SpudScore panel. Every page reads the live
      database. Nothing here is the live site.
    </p>
  </div>
  <div class="index__grid">
    ${[
      { href: '/preview/ref', label: 'Homepage' },
      { href: '/preview/ref/reviews', label: 'Reviews index' },
      { href: '/preview/ref/product/nvidia-geforce-rtx-4070-super', label: 'Product page' },
      { href: '/preview/ref/compare', label: 'Comparison' },
      { href: '/preview/ref/category/gpus', label: 'Category' },
      { href: '/preview/ref/article/demo-fixture-deep-fried-investigation', label: 'Article' },
      { href: '/preview/ref/community', label: 'Community' },
    ].map(
      (page) => html`<a class="index__card" href="${page.href}">
        <h2>${page.label}</h2>
        <p>Reference design preview</p>
        <span>Open →</span>
      </a>`,
    )}
  </div>
  <p style="max-width:72rem;margin:2rem auto 0;font-size:.9rem;color:#3c3f45">
    Previous exploratory directions: ${CONCEPTS.map((concept) => concept.name).join(' · ')} (superseded).
  </p>
</main>`;
  return c.html(
    previewShell({
      title: 'Design preview',
      concept: 'a',
      conceptName: 'Reference direction',
      body,
    }).toString(),
  );
});

routes.route('/ref', reference);
