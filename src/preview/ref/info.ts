import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, truncate } from '../../lib/html';
import { all } from '../../lib/db';
import { refShell, readMinutes } from './layout';
import { icon } from './parts';
import { formatDate } from '../../lib/format';
import { BRAND } from '../../lib/site';
import { LANG, pick, DEFAULT_VERDICT_BANDS, bandRange, UNRATED_VERDICT } from '../../lib/brand';
import { WHAT_THE_SPUD, listSeries, seriesCount } from '../../lib/series';
import { DIVISIONS } from '../../lib/format';

/**
 * Information pages and the What the Spud?! series, in the public design.
 *
 * These pages are where the publication explains itself. The voice is branded,
 * not expressive: a joke is allowed, a missing fact is not.
 */

export const info = new Hono<AppEnv>();

const kicker = (text: string) => html`<p class="rp-kicker">${text}</p>`;

info.get('/about', (c) => {
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('About')}
      <h1 class="rp-masthead__title">${pick(LANG.about.title)}</h1>
      <p class="rp-masthead__lede">${pick(LANG.about.lede)}</p>
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    <h2>What this is</h2>
    <p>A review index, a news desk and a small bench. We collect what independent reviewers found, we read the primary documents, and we publish the method behind every number. We have not run lab tests yet. When we do, they will be labelled as ours; until then, every measurement on the site belongs to somebody else and says so.</p>
    <p>We are not a shop and not an affiliate directory. There are no sponsored verdicts, no paid placements in the rankings, and no "editor's choice" badge for sale.</p>

    <h2>What we mean by a score</h2>
    <p>A SpudScore is weighted from independent publisher reviews, reader ratings and our own verified lab work, in the proportions published in the <a href="/methodology">methodology</a>. A product with thin evidence stays unrated. That is the point.</p>
    <p>We do not claim to have tested everything we list. Aggregated reviews are labelled as aggregated. Potato Labs results are labelled as ours, with the method next to the number.</p>

    <h2>The labels</h2>
    <p>Scores carry a verdict label, because a number on its own tells you nothing about what to do with it.</p>
    <ul class="rp-verdictlist">
      ${[...DEFAULT_VERDICT_BANDS].reverse().map(
        (band) => html`<li><b>${band.label}</b> <span>${bandRange(DEFAULT_VERDICT_BANDS, band)}</span> ${band.line}</li>`,
      )}
      <li><b>${UNRATED_VERDICT.label}</b> <span>no score</span> ${UNRATED_VERDICT.line}</li>
    </ul>
    <p>A label is presentation. It never adds evidence, and it never turns a provisional score into a verdict.</p>

    <h2>Money</h2>
    <p>Advertising is sold at a fixed rate and labelled. It does not reach the score engine, and the people who sell it cannot see draft verdicts. If we ever take an affiliate payment, the link is marked and the ranking does not change. See <a href="/advertise">advertising</a> and the <a href="/editorial-policy">editorial policy</a>.</p>

    <h2>${BRAND.mascotName}</h2>
    <p>The potato in the headphones is not a person and has not used anything. It is the house attitude: curious about the technology, tired of the sales pitch. It does not write reviews and it does not have a biography.</p>

    <h2>The newsletter</h2>
    <p>${pick(LANG.newsletter.title)} ${pick(LANG.newsletter.lede)} The list is not open yet. When the first issue exists, the signup will exist too. We are not collecting addresses for a product that does not ship.</p>

    <p class="rp-fineprint">Written and reviewed by the editorial desk. Questions and corrections: see <a href="/corrections">corrections</a>.</p>
  </section>`;
  return c.html(refShell(c, { title: 'About', description: pick(LANG.about.lede), bodyClass: 'rp-page' }, body).toString());
});

info.get('/advertise', (c) => {
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Advertising')}
      <h1 class="rp-masthead__title">${pick(LANG.advertise.title)}</h1>
      <p class="rp-masthead__lede">${pick(LANG.advertise.lede)}</p>
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    <h2>What you can buy</h2>
    <ul>
      <li>A labelled display slot. Fixed rate, fixed position, no targeting beyond the page you are on.</li>
      <li>A plain text listing in a category page, marked as an advertisement.</li>
    </ul>
    <h2>What you cannot buy</h2>
    <ul>
      <li>A SpudScore, a verdict label, a place in a ranking, or a comparison outcome.</li>
      <li>Removal of a negative finding. Corrections are for facts, not for feelings.</li>
      <li>A story that pretends to be news. Sponsored posts are labelled at the top and excluded from scores.</li>
    </ul>
    <h2>How the wall works</h2>
    <p>The score engine reads the evidence database. Advertising is stored in a separate table that the engine never reads. Nobody who sells an ad can edit a review, a claim or a score.</p>
    <h2>Review units</h2>
    <p>If a maker sends hardware, the review says so, and the unit is returned or given away when the work is done. A free sample never guarantees coverage, and it never raises a score. Evidence that a sample came with conditions is published.</p>
    <p class="rp-fineprint">Rates and availability are not published while the site is running locally. No advertising is live.</p>
  </section>`;
  return c.html(refShell(c, { title: 'Advertise', description: pick(LANG.advertise.lede), bodyClass: 'rp-page' }, body).toString());
});

info.get('/editorial-policy', (c) => {
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Editorial policy')}
      <h1 class="rp-masthead__title">Nobody pays us to kiss their ass.</h1>
      <p class="rp-masthead__lede">The rules we hold ourselves to, and the ones you can hold us to.</p>
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    <h2>Independence</h2>
    <p>Editorial decisions are made by the editorial side. Advertisers, manufacturers and partners get no advance sight of a review, a score or a headline. Commercial relationships are disclosed on the page where they appear.</p>
    <h2>Evidence first</h2>
    <p>Every factual claim in a story keeps a link to its primary source and the date we read it. Where the record is unclear, the article says so. A strong opinion needs stronger evidence, and we publish the limitation next to the conclusion.</p>
    <h2>Samples and access</h2>
    <p>A review unit is a loan, not a favour. We say when a maker supplied hardware or paid for travel. If a maker attaches conditions to access, we either decline or disclose them.</p>
    <h2>Right of reply</h2>
    <p>A company may correct a fact or offer a response, and we publish it. A company may not rewrite a conclusion. Where a correction changes the substance, the correction is logged and the score is recalculated from the same stored evidence.</p>
    <h2>Automation</h2>
    <p>Some research and drafting is automated. Every automated draft starts as a draft, carries its sources, and is checked by a person before publication. Articles that used automated help say so. Nothing is published because a timer expired.</p>
    <h2>Satire and the series</h2>
    <p>What the Spud?! reports real events in a rude voice. Jokes are labelled as jokes. We do not invent a company statement, a quotation or a product to make a story funnier, and we do not present satire as reporting.</p>
    <h2>People</h2>
    <p>We criticise products, prices and decisions. We do not run personal attacks on employees, and we do not publish private information to win an argument.</p>
    <p class="rp-fineprint">Questions, complaints and corrections: <a href="/corrections">corrections</a>. See also the <a href="/methodology">SpudScore methodology</a>.</p>
  </section>`;
  return c.html(refShell(c, { title: 'Editorial policy', description: 'How The Rotten Potato stays independent, and what we do when we get it wrong.', bodyClass: 'rp-page' }, body).toString());
});

info.get('/methodology', (c) => {
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Methodology')}
      <h1 class="rp-masthead__title">How a SpudScore gets made.</h1>
      <p class="rp-masthead__lede">The method is public so you can argue with it. Version ${'spudscore-1.1.0'}, published 15 January 2026.</p>
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    <h2>Three channels, never merged silently</h2>
    <ul>
      <li><b>Independent reviews.</b> Published reviews from other outlets, normalised to a 0–100 scale, weighted by source reliability and recency (24-month half-life). Reviews older than 48 months are outside the window.</li>
      <li><b>Reader ratings.</b> Community scores, pulled toward the category average when the sample is small. They never stand in for an independent review.</li>
      <li><b>Potato Labs.</b> Only results we verified ourselves or that were independently reproduced. Third-party and preliminary results do not count.</li>
    </ul>

    <h2>When a product is rated</h2>
    <p>The reviewer channel needs at least <b>3 comparable reviews from 3 distinct sources</b>, with an average source reliability of at least <b>55</b>. Below that, the score is <b>Provisional</b> and stays marked. With no comparable evidence it is unrated and shows no number at all.</p>
    <p>A product can be rated on independent reviews alone when the channel is strong enough (3+ sources, mean reliability 65+). When that happens the page says so and shows the other channels separately, including when they are empty.</p>

    <h2>What the score does not do</h2>
    <ul>
      <li>It does not include a manufacturer's own numbers.</li>
      <li>It does not include a review that discloses a conflict of interest.</li>
      <li>It does not mix reviews of a different product version.</li>
      <li>It does not change because of advertising, affiliate links or a press trip.</li>
    </ul>

    <h2>The labels</h2>
    <p>Each score carries a verdict label. The label is presentation, not mathematics: it never adds evidence, and a provisional score keeps its Provisional marker.</p>
    <ul class="rp-verdictlist">
      ${[...DEFAULT_VERDICT_BANDS].reverse().map(
        (band) => html`<li><b>${band.label}</b> <span>${bandRange(DEFAULT_VERDICT_BANDS, band)}</span> ${band.line}</li>`,
      )}
      <li><b>${UNRATED_VERDICT.label}</b> <span>no score</span> ${UNRATED_VERDICT.line}</li>
    </ul>

    <h2>Confidence</h2>
    <p>Confidence is separate from the score. It rises with the number of independent reviews, the number of distinct sources, the average source reliability, community sample size and verified lab dimensions. A high score with low confidence is still a weak result.</p>

    <h2>Corrections and versions</h2>
    <p>Every score can be recomputed from the stored evidence. When a source is added, corrected or found stale, the score is recalculated and the verification record keeps the old value. A change to the method gets a new version number and a note here.</p>
    <p class="rp-fineprint">The engine is <code>src/lib/spudscore.ts</code>. If this page and the code disagree, the code is wrong or the release is. Tell us and we will fix one of them publicly.</p>
  </section>`;
  return c.html(refShell(c, { title: 'SpudScore methodology', description: 'How independent reviews, reader ratings and verified lab results become a SpudScore, and when they do not.', bodyClass: 'rp-page' }, body).toString());
});

info.get('/corrections', async (c) => {
  const rows = await all<{ slug: string; title: string; correction_note: string | null; published_at: string | null }>(
    c.env.DB,
    `SELECT slug, title, correction_note, published_at FROM articles
      WHERE status = 'published' AND correction_note IS NOT NULL AND correction_note != ''
      ORDER BY published_at DESC LIMIT 30`,
  );
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Corrections')}
      <h1 class="rp-masthead__title">When we get it wrong.</h1>
      <p class="rp-masthead__lede">${pick(LANG.corrections)}</p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${rows.length
      ? html`<ul class="rp-list">${rows.map(
          (row) => html`<li><a href="/article/${row.slug}">
            <span class="rp-list__main"><b>${row.title}</b><em>${row.correction_note}</em></span>
            <span class="rp-list__score">${formatDate(row.published_at)}</span>
          </a></li>`,
        )}</ul>`
      : html`<p class="rp-empty">No corrections on file. That is a statement about the record, not a promise about the future.</p>`}
  </section>`;
  return c.html(refShell(c, { title: 'Corrections', bodyClass: 'rp-page' }, body).toString());
});

info.get('/what-the-spud', async (c) => {
  const demo = c.get('demoMode');
  const [rows, count] = await Promise.all([
    listSeries(c.env.DB, WHAT_THE_SPUD.slug, demo),
    seriesCount(c.env.DB, WHAT_THE_SPUD.slug, demo),
  ]);
  const lead = rows[0] ?? null;
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      ${kicker('Series')}
      <h1 class="rp-masthead__title">${WHAT_THE_SPUD.name}</h1>
      <p class="rp-masthead__lede">${WHAT_THE_SPUD.description}</p>
      <p class="rp-chiprow">
        <span class="rp-tag rp-tag--blue">${count} ${count === 1 ? 'story' : 'stories'}</span>
        <span class="rp-tag rp-tag--muted">Every claim sourced</span>
      </p>
    </div>
  </section>
  <section class="rp-wrap rp-section">
    ${lead
      ? html`<div class="rp-latest"><div class="rp-latest__cards">
          <article class="rp-lead">
            <a class="rp-lead__media" href="/article/${lead.slug}"><span class="rp-lead__noimg"><span>What the Spud?!</span></span></a>
            <div class="rp-lead__body">
              <p class="rp-kicker">What the Spud?! · ${DIVISIONS[lead.division as keyof typeof DIVISIONS]?.name ?? 'News'}</p>
              <h3><a href="/article/${lead.slug}">${lead.title}</a></h3>
              <p class="rp-lead__dek">${truncate(lead.dek ?? '', 170)}</p>
              <p class="rp-lead__meta">${readMinutes(lead.body_md)} min read · ${formatDate(lead.published_at)}</p>
            </div>
          </article>
        </div></div>
        <div class="rp-divlist">
          ${rows.slice(1).map(
            (row) => html`<article class="rp-strow">
              <p class="rp-kicker">What the Spud?! · ${DIVISIONS[row.division as keyof typeof DIVISIONS]?.name ?? 'News'}</p>
              <h3><a href="/article/${row.slug}">${row.title}</a></h3>
              <p class="rp-strow__dek">${truncate(row.dek ?? '', 95)}</p>
              <p class="rp-strow__meta">${readMinutes(row.body_md)} min read</p>
            </article>`,
          )}
        </div>`
      : html`<div class="rp-emptyband">
          <p class="rp-kicker">Series</p>
          <h3>Nothing deserves the name yet.</h3>
          <p>What the Spud?! only runs when something genuinely strange happens and we can source it. A running feature does not get to invent its own subjects.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/daily-rot">The Daily Rot</a><a class="rp-tag rp-tag--blue" href="/deep-fried">Deep Fried</a></p>
        </div>`}
    <p class="rp-fineprint">Reported stories, sourced to primary documents. Jokes are labelled as jokes. ${icon('potato')}</p>
  </section>`;
  return c.html(refShell(c, { title: WHAT_THE_SPUD.name, description: WHAT_THE_SPUD.description, bodyClass: 'rp-page' }, body).toString());
});
