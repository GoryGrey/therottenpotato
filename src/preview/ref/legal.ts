import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/env';
import { html, type RawHtml } from '../../lib/html';
import { refShell } from './layout';
import { BRAND } from '../../lib/site';

/**
 * Legal, privacy, contact and manufacturer pages in the canonical design.
 *
 * Tone levels follow docs/BRAND_VOICE.md: privacy, terms, accessibility and
 * data sources are neutral. The media kit and manufacturer pages carry the
 * publication's personality without overstating what exists today.
 */

export const legal = new Hono<AppEnv>();

const REVIEWED = '15 December 2026';

function masthead(kicker: string, title: string, lede: string): RawHtml {
  return html`<section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">${kicker}</p>
      <h1 class="rp-masthead__title">${title}</h1>
      <p class="rp-masthead__lede">${lede}</p>
    </div>
  </section>`;
}

/** The honest state of the public contact address. Never invents one. */
function contactAddress(c: Context<AppEnv>): RawHtml {
  const email = c.env.CONTACT_EMAIL?.trim();
  if (email) {
    return html`<p>Published contact address: <a href="mailto:${email}">${email}</a></p>`;
  }
  return html`<div class="rp-emptyband" role="note">
    <p class="rp-kicker">Contact address</p>
    <p>No public contact address is configured yet. The owner must set the <b>CONTACT_EMAIL</b> environment variable before launch. Please do not send correspondence to an address you find elsewhere.</p>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Privacy                                                             */
/* ------------------------------------------------------------------ */

legal.get('/privacy', (c) => {
  const body = html`
  ${masthead('Legal', 'Privacy', 'What data The Rotten Potato collects, why, how long it keeps it and how to remove it.')}
  <section class="rp-wrap rp-section rp-prose">
    <div class="rp-emptyband" role="note">
      <p class="rp-kicker">Draft for owner and legal review</p>
      <p>This page describes what the code actually does today. It is not legal advice and it is not final. A qualified lawyer in the operating jurisdiction must review it before launch. If the implementation changes, this page must change with it.</p>
    </div>

    <h2>What we collect</h2>
    <ul>
      <li><b>Account data:</b> email address, display name and a password hash. Passwords are stored as PBKDF2-SHA256 hashes with a per-user salt (210,000 iterations). We never store the password itself.</li>
      <li><b>Session data:</b> a session identifier (stored only as a SHA-256 hash), the linked user, an expiry date, a last-seen time and the browser user-agent string.</li>
      <li><b>Community content:</b> reviews, ratings, helpful votes, saved products and any disclosure text you provide.</li>
      <li><b>Abuse reports:</b> the report you submit and the record it concerns, used for moderation.</li>
      <li><b>Administrative audit data:</b> the actor, the action, the affected record and the time. We do not store IP addresses in the audit log.</li>
      <li><b>Newsletter signup (when the signup is enabled):</b> the email address you give us, a record of when you consented and a random token used to unsubscribe. We do not send email until a delivery provider is configured, and we do not use the address for anything else.</li>
      <li><b>Server logs:</b> the hosting provider may keep standard request logs for security, debugging and quota. The site is not publicly hosted today.</li>
    </ul>

    <h2>Cookies and local storage</h2>
    <ul>
      <li><b>rp_session</b>: keeps you signed in. First-party, HttpOnly, SameSite=Lax, Secure over HTTPS, up to 30 days.</li>
      <li><b>rp-compare</b> (browser local storage): if you use the comparison tray, your product selections stay in your browser. That data is not sent to us.</li>
    </ul>
    <p>There is no analytics or advertising cookie, so there is no consent banner. If either is added, this section must change first.</p>

    <h2>What we do not do</h2>
    <ul>
      <li>No third-party analytics, advertising networks or tracking pixels.</li>
      <li>No selling or renting of personal data.</li>
      <li>No cross-site profiling.</li>
      <li>No collection of sensitive categories of data, payment details or government identifiers. The site takes no payments.</li>
    </ul>

    <h2>Third-party requests</h2>
    <p>Pages load no third-party resources: fonts (Archivo and Inter) are self-hosted from this domain, and there are no analytics, ad networks or embedded widgets. Articles may link to external sources; those sites apply their own policies when you follow a link. When the site is hosted, the hosting provider will process requests on our behalf, and this page must name that provider before launch.</p>

    <h2>Retention</h2>
    <ul>
      <li>Account data is kept while the account exists.</li>
      <li>Expired sessions are deleted.</li>
      <li>Published community reviews may be kept after account deletion in anonymised form, unless you ask for removal.</li>
      <li>Saved products and votes are deleted with the account.</li>
      <li>Corrections and audit records are kept because they are part of the public record of the publication.</li>
      <li>Newsletter signups are kept until you unsubscribe or ask us to delete them.</li>
    </ul>

    <h2>Your rights</h2>
    <p>You can request access to your data, correction of it, export, or deletion of your account. Use the <a href="/contact">contact page</a>. We will confirm what was deleted and what had to be retained, and why. You may also complain to your local data-protection authority where that right exists.</p>

    <h2>Security</h2>
    <p>Session tokens are stored as hashes, passwords use a slow key-derivation function with a per-user salt, and administrative actions require an authenticated role, a same-origin request and a cross-site request forgery token. No system is perfect. If you find a vulnerability, use the security route on the <a href="/contact">contact page</a>.</p>

    <h2>Children</h2>
    <p>The platform is not directed at children and accounts are not intended for people under 16.</p>

    <h2>Changes</h2>
    <p>Material changes to this policy will be recorded on the <a href="/corrections">corrections page</a> with a date. This draft must be reviewed by a lawyer before launch.</p>

    <p class="rp-fineprint">Last reviewed ${REVIEWED}.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'Privacy', description: 'What data The Rotten Potato collects, why, how long it keeps it and how to remove it.', bodyClass: 'rp-page' }, body).toString(),
  );
});

/* ------------------------------------------------------------------ */
/* Terms                                                               */
/* ------------------------------------------------------------------ */

legal.get('/terms', (c) => {
  const body = html`
  ${masthead('Legal', 'Terms of use', 'The terms that apply to using The Rotten Potato, its ratings, accounts and community features.')}
  <section class="rp-wrap rp-section rp-prose">
    <div class="rp-emptyband" role="note">
      <p class="rp-kicker">Draft for owner and legal review</p>
      <p>These terms are a working draft. They are not legal advice and they are not final. A qualified lawyer must review them before the platform operates commercially. By using this site you agree to these terms as they stand at the time of use.</p>
    </div>

    <h2>Ratings and content are not advice</h2>
    <p>Ratings, reviews, comparisons and test results are editorial opinion supported by evidence we have published. They are not professional, financial, legal or safety advice. Prices, specifications and availability change. Verify anything important against the manufacturer's current documentation before you buy.</p>

    <h2>Accuracy and corrections</h2>
    <p>We try to be accurate and we correct errors through the <a href="/corrections">corrections log</a>. We do not warrant that every record is complete or current. Where data is missing, the page says so rather than guessing.</p>

    <h2>Accounts</h2>
    <ul>
      <li>You must provide a working email address and keep your credentials safe. Accounts are not intended for people under 16.</li>
      <li>You are responsible for activity under your account. One account per person.</li>
      <li>You may request deletion at any time.</li>
      <li>We may suspend an account for abuse, spam, manipulation or attempts to break the platform.</li>
    </ul>

    <h2>Your contributions</h2>
    <p>You keep ownership of what you write. By posting a review or comment you grant us a non-exclusive licence to display, format, moderate and archive it on the platform. You confirm that it is your own experience and that any commercial relationship is disclosed. We do not describe any reader review as a verified purchase, because no purchase verification exists.</p>

    <h2>Acceptable use</h2>
    <ul>
      <li>No fake reviews, review bombing, coordinated voting or duplicate accounts.</li>
      <li>No scraping at a rate that degrades the service.</li>
      <li>No attempts to access accounts or data that are not yours.</li>
      <li>No harassment, threats or disclosure of another person's private information.</li>
      <li>No commercial promotion disguised as a reader review.</li>
    </ul>

    <h2>Intellectual property</h2>
    <p>The Rotten Potato name, mascot and original writing belong to the publication. Third-party trademarks belong to their owners and are used for identification only; their use does not imply endorsement, partnership or sponsorship. Quoted excerpts remain the property of their publishers.</p>

    <h2>Third-party links</h2>
    <p>Links to other sites are provided for evidence and convenience. We are not responsible for their content or their privacy practices.</p>

    <h2>Availability</h2>
    <p>The service is provided as available. Features may change, and maintenance may interrupt access. The site is not publicly deployed today.</p>

    <h2>Liability</h2>
    <p>To the extent permitted by law, we are not liable for indirect or consequential losses arising from use of the site, including a purchasing decision. Nothing in these terms excludes liability that cannot legally be excluded. The final wording of this clause is subject to legal review.</p>

    <h2>Governing law</h2>
    <p>The jurisdiction and dispute process must be set by the owner before launch. This draft leaves that unresolved rather than inventing an answer.</p>

    <h2>Contact</h2>
    <p>Corrections, privacy, security, manufacturer and commercial routes are listed on the <a href="/contact">contact page</a>.</p>

    <p class="rp-fineprint">Last reviewed ${REVIEWED}.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'Terms of use', description: 'The terms that apply to using The Rotten Potato, its ratings, accounts and community features.', bodyClass: 'rp-page' }, body).toString(),
  );
});

/* ------------------------------------------------------------------ */
/* Accessibility                                                       */
/* ------------------------------------------------------------------ */

legal.get('/accessibility', (c) => {
  const body = html`
  ${masthead('Standards', 'Accessibility', 'Accessibility commitments, current implementation and known gaps at The Rotten Potato.')}
  <section class="rp-wrap rp-section rp-prose">
    <p>The target is WCAG 2.2 level AA. The site is server-rendered, so pages and navigation work without JavaScript. Scripts only enhance optional features such as the comparison tray.</p>

    <h2>What is in place</h2>
    <ul>
      <li>Semantic landmarks (header, navigation, main content and footer) and a skip link on every page.</li>
      <li>Links and controls keep the browser's native focus indicator. No custom style removes it.</li>
      <li>A reduced-motion rule for readers who ask their browser to limit animation. No content depends on animation.</li>
      <li>Scores carry a text verdict label as well as colour, so a colour difference is never the only signal.</li>
      <li>Where a value is shown as a bar, the number and its status are also printed as text.</li>
      <li>Form inputs have labels, and errors are shown as text rather than colour alone.</li>
      <li>Responsive layout down to small phone widths. Wide tables sit in a scrollable wrapper.</li>
      <li>Images that carry meaning have alt text. Decorative images have empty alt text.</li>
    </ul>

    <h2>Known gaps</h2>
    <ul>
      <li>No formal external accessibility audit has been completed, and no screen-reader testing has been recorded.</li>
      <li>Some dense comparison tables need horizontal scrolling on very small screens.</li>
      <li>Web fonts are self-hosted from this domain. If they fail to load, the system fallback is used.</li>
      <li>An automated structure and contrast check (axe-core 4.10.2) was run on 15 representative pages at desktop and mobile widths in headless Chrome. It reported no violations; details are in <code>docs/PUBLIC_EXPERIENCE_AND_A11Y.md</code>. Automated checks do not replace testing with a screen reader or by people with disabilities, and no such audit has been completed.</li>
      <li>Social cards are SVG files. Their alt text exists, but some social platforms do not render SVG previews.</li>
    </ul>

    <h2>Reporting a problem</h2>
    <p>Tell us the page, the task you were trying to complete and the assistive technology you used. Use the <a href="/contact">contact page</a>. Accessibility reports are treated as bugs, not feature requests.</p>

    <h2>Statement status</h2>
    <p>This is a self-assessment, not a certification. It will be replaced by an audit report when one is commissioned.</p>

    <p class="rp-fineprint">Last reviewed ${REVIEWED}.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'Accessibility', description: 'Accessibility commitments, current implementation and known gaps at The Rotten Potato.', bodyClass: 'rp-page' }, body).toString(),
  );
});

/* ------------------------------------------------------------------ */
/* Data sources                                                        */
/* ------------------------------------------------------------------ */

legal.get('/data-sources', (c) => {
  const body = html`
  ${masthead('Transparency', 'Data sources', 'How The Rotten Potato collects product data, reviews, media and benchmark results: source registry, permissions, attribution and limits.')}
  <section class="rp-wrap rp-section rp-prose">
    <p>Every factual record should trace back to a source. This page explains what we collect, how we are allowed to use it, and what we refuse to do.</p>

    <h2>What the source registry records</h2>
    <ul>
      <li>The publisher, the URL and the type of source: publication, manufacturer, benchmark database, code repository, public API, RSS or Atom feed, or community.</li>
      <li>A reliability rating and the history behind it.</li>
      <li>Permission status: permitted, allowed under API terms, link-only, unknown or blocked.</li>
      <li>The retrieval method and schedule, the date the source was last checked and any consecutive failures.</li>
    </ul>

    <h2>What we collect and store</h2>
    <ul>
      <li><b>News feeds:</b> title, link, publisher, publication date and a short summary from registered RSS and Atom feeds. Each feed has an operator note explaining why it is enabled or disabled.</li>
      <li><b>GitHub:</b> release metadata from the public GitHub API (tag, date, release notes) for tracked projects, and repository metadata (name, description, licence, dates) for discovery. Stars are not the basis of selection.</li>
      <li><b>Package registries:</b> version and release metadata from public APIs such as the npm registry, stated as release metadata, not a quality judgement.</li>
      <li><b>Independent reviews:</b> publisher, author, title, publication date and URL, a short permitted excerpt or factual observation, and a numeric score only where the publisher states one and the scale is clear. Review metadata is discovered from publisher sitemaps and index pages, one request at a time.</li>
      <li><b>Licensed media:</b> photographs and screenshots from Openverse and Wikimedia Commons with creator, licence name, licence URL, source page and a content hash. Only CC0, public domain, CC BY and CC BY-SA are accepted. NC and ND licences are refused.</li>
      <li><b>Benchmark figures:</b> only with configuration, metric and verification status. Potato Labs results are our own measurements, with the machine, procedure and raw log on file. A third-party benchmark or a manufacturer figure is never labelled as ours.</li>
      <li><b>Our own summary:</b> original text written for the publication.</li>
    </ul>

    <h2>What we do not do</h2>
    <ul>
      <li>We do not republish full articles or reviews. Quotations stay short and link to the original.</li>
      <li>We do not bypass paywalls, logins, access controls or anti-bot measures.</li>
      <li>We do not ignore robots policies, terms of service, rate limits or licensing. Before a review page is requested, robots.txt is fetched and checked; a host that disallows the path is not fetched.</li>
      <li>We do not present automated extraction as a verified fact. Automated output goes to a review queue or a draft that a person must check.</li>
      <li>We do not copy a manufacturer's marketing claim as fact. A claim is recorded verbatim with its source and checked against independent evidence.</li>
    </ul>

    <h2>Automation rules</h2>
    <p>The research pipeline separates discovery, extraction, verification, scoring and publication. Retrieved content is treated as untrusted data. It cannot change system instructions, read credentials or execute commands. Dry-run mode is available before any write, every run writes a log, and nothing is published because a timer expired.</p>

    <h2>Attribution</h2>
    <p>Review sources are listed on the product page with a link to the original. A licensed image carries its creator and licence. If a source asks us to remove a link, a summary or an image, we will comply where the request is reasonable.</p>

    <h2>Corrections</h2>
    <p>If a source is misquoted or a figure is wrong, report it through the <a href="/corrections">corrections process</a>.</p>

    <p class="rp-fineprint">Last reviewed ${REVIEWED}. See also the <a href="/editorial-policy">editorial policy</a> and the <a href="/methodology">SpudScore methodology</a>.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'Data sources', description: 'How The Rotten Potato collects product data, reviews and benchmark results: source registry, permissions, attribution and limits.', bodyClass: 'rp-page' }, body).toString(),
  );
});

/* ------------------------------------------------------------------ */
/* Contact                                                             */
/* ------------------------------------------------------------------ */

legal.get('/contact', (c) => {
  const body = html`
  ${masthead('Get in touch', 'Contact', 'How to reach The Rotten Potato about corrections, review units, press, privacy or security.')}
  <section class="rp-wrap rp-section rp-prose">
    <p>The publication uses separate contact routes so that a correction does not get lost in a press inbox. Each route below says what to include.</p>

    ${contactAddress(c)}

    <h2>Corrections and factual errors</h2>
    <p>Send the page address, the exact sentence, and a link to a source that shows the correct fact. Include whether you are the manufacturer, a reviewer or a reader. Corrections are published in the <a href="/corrections">public log</a>.</p>

    <h2>Manufacturer and review units</h2>
    <p>Read <a href="/manufacturers">for manufacturers</a> first. Include the product, the version, the market, the proposed date and whether the unit is a loan, a gift or a purchase.</p>

    <h2>Press and interview requests</h2>
    <p>State the outlet, the deadline, the subject and the format. We do not guarantee a response to bulk pitches.</p>

    <h2>Sponsorship and advertising</h2>
    <p>See <a href="/advertise">advertise</a>. Editorial decisions are not part of commercial conversations.</p>

    <h2>Privacy and account deletion</h2>
    <p>State the email address on the account and what you want done. Account deletion removes the profile, sessions and community contributions associated with the account, subject to the retention rules in the <a href="/privacy">privacy policy</a>.</p>

    <h2>Security reports</h2>
    <p>Describe the issue, the steps to reproduce it and the potential impact. Do not test against other people's accounts, do not access data that is not yours, and give us reasonable time to fix the issue before publishing. We do not currently run a paid bounty programme.</p>

    <h2>Tips and documents</h2>
    <p>We prefer documents that can be independently verified. We will say if we cannot verify something you send. Do not send material you are not entitled to share.</p>

    <h2>What not to send</h2>
    <p>Do not send passwords, payment details or government identifiers. Do not ask us to remove a rating because it is unflattering. Ask for a correction if a fact is wrong, and provide evidence.</p>

    <h2>Forms</h2>
    <p>Web forms for these routes are not active in this release. They will be enabled together with the contact mailbox configuration so that submissions are not silently lost.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'Contact', description: 'How to reach The Rotten Potato about corrections, review units, press, privacy or security.', bodyClass: 'rp-page' }, body).toString(),
  );
});

/* ------------------------------------------------------------------ */
/* Media kit                                                           */
/* ------------------------------------------------------------------ */

legal.get('/media-kit', (c) => {
  const email = c.env.CONTACT_EMAIL?.trim();
  const body = html`
  ${masthead('Brand assets', 'Media kit', "The name, the marks and the rules. Use them as they are, and don't make the Potato endorse something it hasn't reviewed.")}
  <section class="rp-wrap rp-section rp-prose">
    <p>These are the current brand assets. The name and the proposed domain are not yet legally cleared, so treat the files as the current identity rather than a registered trademark.</p>

    <h2>What the publication is</h2>
    <p>The Rotten Potato is an independent technology publication. Official slogan: <b>Your favorite tech company's least favorite website.</b> Supporting statement: <b>We like technology. We're just not particularly interested in kissing anyone's ass.</b></p>
    <p>We review hardware and software from published evidence, we source our reporting, and we publish the method behind every score. We are pro-technology, not pro-corporate. No advertiser, sponsor or manufacturer buys a verdict.</p>
    <p>We are an emerging independent publication. <b>No audience figures are published yet.</b> The site has not launched publicly and no traffic has been measured. We will not invent numbers, partnerships or endorsements. When verified figures exist, they will be published here with their measurement method.</p>

    <h2>Editorial mission</h2>
    <p>Help readers make better technology decisions with evidence they can check. That means a published <a href="/methodology">SpudScore method</a> with honest unrated and provisional states, sourced reporting that links its primary documents, and a separate <a href="/labs/how-it-works">Potato Labs</a> bench that only publishes measurements we actually ran.</p>

    <h2>How we score and test</h2>
    <ul>
      <li><b>SpudScore™</b> combines independent publisher reviews, reader ratings and verified Potato Labs dimensions in published weights. Thin evidence stays unrated. Read the <a href="/methodology">methodology</a>.</li>
      <li><b>Potato Labs</b> records the machine, operating system, procedure, run count and raw output for every original benchmark. It is never mixed with aggregated review scores. Read <a href="/labs/how-it-works">how a result is published</a>.</li>
      <li><b>Independence</b> is written into the <a href="/editorial-policy">editorial policy</a>. Manufacturers cannot buy a score, a ranking, a correction or coverage.</li>
    </ul>

    <h2>Working with manufacturers</h2>
    <p>Review units, technical documents and corrections are handled under the rules on the <a href="/manufacturers">for manufacturers</a> page. A supplied unit does not guarantee coverage or a favourable verdict, and loaned or gifted units are disclosed.</p>

    <h2>Assets</h2>
    <ul>
      <li><a href="/img/brand/logo/logo-horizontal.svg">logo-horizontal.svg</a>: primary lockup for press and partner use. Vector, 700 × 168.</li>
      <li><a href="/img/brand/logo/logo-stacked.svg">logo-stacked.svg</a>: stacked lockup for square or narrow placements.</li>
      <li><a href="/img/brand/logo/logo-icon-tile.svg">logo-icon-tile.svg</a>: icon tile for avatars and app icons.</li>
      <li><a href="/img/brand/logo/logo-mono.svg">logo-mono.svg</a>: single-colour mark for print or embossed use.</li>
      <li><a href="/img/brand/mascot/mascot-lockup.svg">mascot-lockup.svg</a>: mascot with the wordmark.</li>
      <li><a href="/img/brand/mascot/mascot-arms-crossed.png">Mascot pose PNGs</a>: five approved poses (arms crossed, close-up, hood up, standing, thumbs down), 900 px wide with transparency. The <a href="/img/brand/mascot/mascot-arms-crossed-480.webp">WebP derivatives</a> are for web use.</li>
      <li><a href="/img/brand/mascot/mascot-watermark.svg">mascot-watermark.svg</a>: faint corner watermark for editorial images only. Keep it subtle, and never over a manufacturer's product photo in a way that implies endorsement.</li>
      <li><a href="/og/default.svg">Default social card</a>: 1200 × 630 share image.</li>
      <li><a href="/img/logo-mark.svg">logo-mark.svg</a> and <a href="/img/favicon.svg">favicon.svg</a>: functional marks for small sizes.</li>
    </ul>

    <h2>Colour</h2>
    <ul class="rp-verdictlist">
      <li><span style="display:inline-block;width:1.1rem;height:1.1rem;vertical-align:-0.2rem;border-radius:3px;background:#111214;border:1px solid #2c3137"></span> <b>Ink</b> #111214: page background, header and footer.</li>
      <li><span style="display:inline-block;width:1.1rem;height:1.1rem;vertical-align:-0.2rem;border-radius:3px;background:#1a1d21;border:1px solid #2c3137"></span> <b>Panel</b> #1a1d21: cards and score panels.</li>
      <li><span style="display:inline-block;width:1.1rem;height:1.1rem;vertical-align:-0.2rem;border-radius:3px;background:#f2f2ef"></span> <b>Paper</b> #f2f2ef: headings and body text on dark.</li>
      <li><span style="display:inline-block;width:1.1rem;height:1.1rem;vertical-align:-0.2rem;border-radius:3px;background:#91c9e8"></span> <b>Baby blue</b> #91c9e8: links, buttons, tags and the wordmark's full stop.</li>
      <li><span style="display:inline-block;width:1.1rem;height:1.1rem;vertical-align:-0.2rem;border-radius:3px;background:#5ea6cb"></span> <b>Deep blue</b> #5ea6cb: hero rule and hover states.</li>
      <li><span style="display:inline-block;width:1.1rem;height:1.1rem;vertical-align:-0.2rem;border-radius:3px;background:#b99a66"></span> <b>Potato brown</b> #b99a66: the mascot's skin only, not interface chrome.</li>
    </ul>
    <p>Semantic score colours (green #79c980, amber #e6b45c, red #e08a76) describe score states and are not brand colours. Do not introduce purple, neon or orange-led variants.</p>

    <h2>Typography</h2>
    <ul>
      <li><b>Display and headlines:</b> Archivo (weights 600 to 900, italic for display). The wordmark is Archivo 900 italic with sentence case.</li>
      <li><b>Body and interface:</b> Inter (weights 400 to 700).</li>
      <li><b>Small labels:</b> a monospace stack led by JetBrains Mono, falling back to the system monospace face.</li>
    </ul>
    <p>Archivo and Inter are self-hosted from this domain under the SIL Open Font License (licence notes in <code>/fonts/LICENSES.txt</code>).</p>

    <h2>Usage rules</h2>
    <ul>
      <li>Keep the name as “The Rotten Potato”. “The” is part of the name.</li>
      <li>Keep the official slogan, “Your favorite tech company's least favorite website.”, unchanged. Do not attribute it to another outlet or use it as your own tagline.</li>
      <li>Do not add a crown, hat, costume or accessory to the mascot.</li>
      <li>Do not recolour the mascot, redraw the face, or crop the headphones out.</li>
      <li>Do not stretch, outline, add glow, or place the marks on a busy background without a solid plate.</li>
      <li>Do not use the mascot to illustrate a product we review, or in a way that suggests we tested, reviewed or endorsed your product.</li>
      <li>Do not imply partnership, sponsorship, certification or endorsement. We are independent, and the marks cannot be used to suggest otherwise.</li>
      <li>Do not use the marks for a product score, award or badge without written permission.</li>
    </ul>

    <h2>Press and permissions</h2>
    <p>For asset permission, corrections or a press query, use the <a href="/contact">contact page</a>. ${email ? html`The published address is <a href="mailto:${email}">${email}</a>.` : html`No press address is configured until the owner sets one.`} There is no press office and no publicist. A request to review an asset does not buy coverage.</p>

    <p class="rp-fineprint">See the <a href="/editorial-policy">editorial policy</a> for how editorial decisions are kept separate from commercial conversations.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'Media kit', description: 'The Rotten Potato brand assets, colours, typography and usage rules for press and partners.', bodyClass: 'rp-page' }, body).toString(),
  );
});

/* ------------------------------------------------------------------ */
/* Manufacturers                                                       */
/* ------------------------------------------------------------------ */

legal.get('/manufacturers', (c) => {
  const body = html`
  ${masthead('Working with us', 'For manufacturers', "Send us the product and the primary documents. We'll decide what to say, and we'll show our working.")}
  <section class="rp-wrap rp-section rp-prose">
    <p>We want accurate product data and we want to test real hardware. Both are possible without letting a company influence a verdict. These are the rules, and the ways to request access.</p>

    <h2>What The Rotten Potato is</h2>
    <p>An independent technology publication: evidence-backed product ratings with a published <a href="/methodology">SpudScore methodology</a>, sourced reporting, and our own <a href="/labs/how-it-works">Potato Labs</a> tests that state the machine, method and raw output. Our mission is to help readers make better decisions without letting manufacturers write the verdict. We are new: we are not claiming a large audience, established partnerships or previous review units, because none of those exist yet.</p>

    <h2>How to submit a review unit</h2>
    <ol>
      <li><b>Make contact.</b> Use the <a href="/contact">contact page</a>. Include the product, the exact version, the market, the proposed date and whether the unit would be a loan, a gift or a purchase we make ourselves.</li>
      <li><b>Send the primary documents.</b> Specification sheet, service or repair manual, firmware notes, pricing and terms. We prefer documents to press releases.</li>
      <li><b>We decide whether and how to cover it.</b> A submission is a lead, not a promise. We may decline, or publish a short record without a full review, if the evidence or our testing capacity does not support more.</li>
      <li><b>Test, write, publish.</b> Any unit arrangement is disclosed on the product page and in the article. The verdict is based on stored evidence and never shared for approval before publication.</li>
    </ol>

    <h2>Loaned, gifted or purchased</h2>
    <ul>
      <li><b>Loaned:</b> the unit stays yours and is returned when the work is done, at our cost unless agreed otherwise in writing.</li>
      <li><b>Gifted:</b> the unit is not returned. We disclose the gift on the product record. A gift does not buy coverage, a score or a positive conclusion, and we may decline a gift with conditions attached.</li>
      <li><b>Purchased:</b> we bought it at retail. This is the strongest independence statement we can make, and we say so when it applies.</li>
      <li><b>Supplied before launch or under conditions:</b> disclosed in the same place. If the conditions restrict what we can publish, we decline the unit.</li>
    </ul>

    <h2>What you can offer or request</h2>
    <h3>Hardware review units</h3>
    <p>A unit may be purchased, loaned, gifted or supplied before launch. Every product page records which applies when we know it. A supplied unit does not guarantee coverage, a score, a publication date or a favourable conclusion. Loaned units are returned when the work is done unless the arrangement says otherwise. If a product arrives with conditions attached, we disclose them publicly or decline the unit. We do not accept payment for a review, a score or a place in a ranking.</p>

    <h3>Software review access</h3>
    <p>We may request a licence key, a trial account or access to a paid tier, with the duration and data terms stated in writing. Free or sponsored access is recorded on the review. It does not buy a verdict, and we say when a vendor supplied the account or waived the fee.</p>

    <h3>Press credentials and briefings</h3>
    <p>We can attend briefings and work to an embargo when the date is clear and the review is not conditional on approval. We do not send drafts for approval, and we do not remove criticism to keep access.</p>

    <h3>Technical documentation</h3>
    <p>We prefer primary documents: specification sheets, service manuals, schematics, firmware release notes, retention and repair policies, licensing terms and published usage limits. Point us at the documentation rather than a press release. We verify what we can and mark what we could not verify.</p>

    <h3>Product media assets</h3>
    <p>We accept product images only with a recorded source, a licence and a named creator. A manufacturer image must be cleared for editorial use and is credited on the page. We never use a photo to imply endorsement, and we do not alter a product photo to invent a variant.</p>

    <h3>Developer and engineer interviews</h3>
    <p>We may request an emailed interview or a short call. Quotes must be on the record and attributed to a named person. We do not publish an invented quote or describe a person as a reviewer unless they exist and did the work.</p>

    <h3>Early product information</h3>
    <p>Embargoed briefings are welcome. We will not give you advance sight of a review, a score or a headline. Factual corrections are welcome with a primary source.</p>

    <h2>What money cannot buy</h2>
    <ul>
      <li><b>Advertising does not influence SpudScores.</b> Advertising is stored separately and the score engine never reads it.</li>
      <li><b>Manufacturers cannot purchase editorial verdicts</b>, ranking positions, award badges or the removal of a negative finding.</li>
      <li><b>Commercial relationships are disclosed</b> on the page where they appear.</li>
      <li>Nobody who sells an ad can edit a review, a claim or a score. See <a href="/advertise">advertise</a> and the <a href="/editorial-policy">editorial policy</a>.</li>
    </ul>

    <h2>Disclosure</h2>
    <p>Each product record shows how a unit or access was obtained when that is known. Reviews that disclose a conflict of interest are excluded from scoring. Travel or accommodation paid for by a manufacturer is disclosed in the article where it appears.</p>

    <h2>Corrections and right of reply</h2>
    <p>If a specification, price or claim on our site is wrong, send the correction with a primary source. Corrections are published in the <a href="/corrections">public log</a>. A company may offer a response and we publish it beside the story it answers. A company may not rewrite a conclusion. Where a correction changes the substance, the score is recalculated from the same stored evidence and the old value stays in the verification record.</p>

    <h2>Status today</h2>
    <p>No manufacturer relationship, review unit or press credential exists yet. Potato Labs tests are run on hardware the owner owns; the <a href="/labs">Potato Labs desk</a> shows what has actually been tested and what is still planned. No audience statistics are claimed: the site has not launched publicly and no traffic has been measured.</p>

    <h2>How to get in touch</h2>
    ${contactAddress(c)}
    <p>Use the <a href="/contact">contact page</a> and include the product, the version, the market, the proposed date and whether the unit is a loan, a gift or a purchase. We do not guarantee a response to every pitch.</p>

    <p class="rp-fineprint">${BRAND.name}. Independent. No paid scores.</p>
  </section>`;
  return c.html(
    refShell(c, { title: 'For manufacturers', description: 'How The Rotten Potato handles review units, access, documentation and commercial conversations without compromising ratings.', bodyClass: 'rp-page' }, body).toString(),
  );
});
