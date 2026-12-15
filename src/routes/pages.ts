import { Hono, type Context } from 'hono';
import type { AppEnv } from '../lib/env';
import { html, type RawHtml } from '../lib/html';
import { layout } from '../views/layout';

/** Static, editorial and policy pages. */

export const routes = new Hono<AppEnv>();

const REVIEWED = '12 December 2026';

interface PageDef {
  title: string;
  description: string;
  eyebrow?: string;
  meta?: string;
  draft?: boolean;
  body: (c: Context<AppEnv>) => RawHtml;
}

function render(c: Context<AppEnv>, def: PageDef, path: string): Response {
  return c.html(
    layout(
      c,
      { title: def.title, description: def.description, path },
      html`<div class="container policy-page">
        <header class="policy-header">
          <p class="eyebrow">${def.eyebrow ?? 'The Rotten Potato'}</p>
          <h1 class="policy-title">${def.title}</h1>
          <p class="policy-meta">${def.meta ?? `Last reviewed ${REVIEWED}`}</p>
        </header>
        ${def.draft
          ? html`<div class="policy-draft" role="note">
              <strong>Draft for owner and legal review.</strong> This page is a working draft. It is not legal advice and it is not final. It must be reviewed by a qualified lawyer in the operating jurisdiction before the platform takes payments or collects personal data at scale.
            </div>`
          : null}
        <div class="policy-body">${def.body(c)}</div>
      </div>`,
    ).toString(),
  );
}

/* ------------------------------------------------------------------ */
/* About                                                               */
/* ------------------------------------------------------------------ */

const about: PageDef = {
  title: 'About',
  eyebrow: 'Who we are',
  description:
    'The Rotten Potato is an independent technology publication: evidence-backed ratings, reproducible testing and investigations into what products actually deliver.',
  body: () => html`
    <p>
      The Rotten Potato is an independent technology publication. We rate hardware, software, AI models and AI
      subscriptions on evidence, then show the evidence so a reader can disagree with the conclusion.
    </p>

    <h2>What we do</h2>
    <ul>
      <li><strong>SpudScore.</strong> A rating built from three separate channels: independent reviewer aggregation, community ratings and Potato Labs testing. Scores appear only when the evidence meets the published threshold.</li>
      <li><strong>Potato Labs.</strong> Our own experiments, published with the configuration, method, raw results and reproduction steps.</li>
      <li><strong>Editorial desks.</strong> The Daily Rot (news), Deep Fried (investigations), Fresh Spuds (emerging technology) and The Couch Potatoes (community).</li>
      <li><strong>The Rot Index.</strong> Documented corporate accountability records, with sources and company responses.</li>
    </ul>

    <h2>What we will not do</h2>
    <ul>
      <li>Sell a score, a ranking or a favourable review.</li>
      <li>Publish a rating when the evidence is too thin. “Unrated” is a valid, useful answer.</li>
      <li>Claim we tested something we did not test.</li>
      <li>Invent an author, a reviewer, a source, a partnership or a statistic.</li>
      <li>Publish an allegation as an established fact.</li>
    </ul>

    <h2>How we are funded</h2>
    <p>
      The planned revenue is disclosed affiliate links, clearly labelled advertising, sponsored placements that are
      visibly separated from editorial content, and optional paid research. None of those arrangements can change a
      rating. Advertising and sponsorship infrastructure is not yet active, and no commercial partner is claimed.
    </p>

    <h2>Where we are</h2>
    <p>
      The platform is in its launch preparation phase. The brand name and the proposed domain are pending final legal
      clearance, which is why some branding is configurable. Product records are built from public manufacturer
      documentation and verified specifications. Ratings are deliberately sparse until independent evidence is
      collected, and that is the intended behaviour rather than a gap.
    </p>

    <h2>Corrections</h2>
    <p>
      We are wrong sometimes. Every correction is published on the <a href="/corrections">corrections page</a> and stays
      there. If you find an error, see <a href="/contact">contact</a>.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Contact                                                             */
/* ------------------------------------------------------------------ */

const contact: PageDef = {
  title: 'Contact',
  eyebrow: 'Get in touch',
  description: 'How to reach The Rotten Potato about corrections, review units, press, privacy or security.',
  body: (c) => {
    const email = c.env.CONTACT_EMAIL?.trim();
    return html`
      <p>
        The publication uses separate contact routes so that a correction does not get lost in a press inbox. Each
        route below says what to include.
      </p>

      ${email
        ? html`<p class="form-ok" style="margin-top:1rem">
            Published contact address: <a href="mailto:${email}">${email}</a>
          </p>`
        : html`<p class="form-error" style="margin-top:1rem">
            No public contact address is configured yet. The owner must set the <span class="mono">CONTACT_EMAIL</span>
            environment variable before launch. Please do not send correspondence to an address you find elsewhere.
          </p>`}

      <ul class="contact-routes">
        <li>
          <strong>Corrections and factual errors</strong>
          Send the page address, the exact sentence, and a link to a source that shows the correct fact. Include whether
          you are the manufacturer, a reviewer or a reader.
        </li>
        <li>
          <strong>Manufacturer and review units</strong>
          See <a href="/manufacturers">For manufacturers</a> first. Include the product, the version, the market, the
          proposed date and whether the unit is a loan, a gift or a purchase.
        </li>
        <li>
          <strong>Press and interview requests</strong>
          State the outlet, the deadline, the subject and the format. We do not guarantee a response to bulk pitches.
        </li>
        <li>
          <strong>Sponsorship and advertising</strong>
          See <a href="/advertise">Advertise</a>. Editorial decisions are not part of commercial conversations.
        </li>
        <li>
          <strong>Privacy and account deletion</strong>
          State the email address on the account and what you want done. Account deletion removes the profile, sessions
          and community contributions associated with the account, subject to the retention rules in the
          <a href="/privacy">privacy page</a>.
        </li>
        <li>
          <strong>Security reports</strong>
          Describe the issue, the steps to reproduce it and the potential impact. Do not test against other people's
          accounts, do not access data that is not yours, and give us reasonable time to fix the issue before publishing.
          We do not currently run a paid bounty programme.
        </li>
        <li>
          <strong>Tips and documents</strong>
          We prefer documents that can be independently verified. We will say if we cannot verify something you send.
          Do not send material you are not entitled to share.
        </li>
      </ul>

      <h2>What not to send</h2>
      <p>
        Do not send passwords, payment details or government identifiers. Do not ask us to remove a rating because it is
        unflattering; ask for a correction if a fact is wrong, and provide evidence.
      </p>

      <h2>Forms</h2>
      <p>
        Web forms for these routes are not active in this release. They will be enabled together with the contact
        mailbox configuration so that submissions are not silently lost.
      </p>
    `;
  },
};

/* ------------------------------------------------------------------ */
/* Manufacturers                                                       */
/* ------------------------------------------------------------------ */

const manufacturers: PageDef = {
  title: 'For manufacturers',
  eyebrow: 'Working with us',
  description:
    'How The Rotten Potato handles review units, early access, specifications, corrections and commercial conversations without compromising ratings.',
  body: () => html`
    <p>
      We want accurate product data and we want to test real hardware. Both are possible without letting a company
      influence a rating. These are the rules.
    </p>

    <h2>Review units</h2>
    <ul>
      <li>A unit may be purchased, loaned, gifted or supplied before launch. Every product page records which of those applies, when we know it.</li>
      <li>A supplied unit does not guarantee coverage, a score, a publication date or a favourable conclusion.</li>
      <li>Loaned units are returned when the review is complete, unless the agreement says otherwise.</li>
      <li>If a product is supplied with conditions attached, we say so publicly. We will not accept a condition that limits what we can report.</li>
      <li>We do not accept payment for a review, for a score or for placement in a ranking.</li>
    </ul>

    <h2>Product submissions</h2>
    <p>
      Send the official product page, the specification sheet, the documentation, current pricing, regional availability,
      licensing or subscription terms, and any published usage limits. Point us at the primary documentation rather than
      a press release. We verify what we can and mark what we could not verify.
    </p>

    <h2>Claims and evidence</h2>
    <p>
      Marketing claims are recorded verbatim with a link to the source, then checked against independent evidence. A claim
      is marked supported, partly supported, unsupported, contradicted or awaiting evidence. A contradicted claim is a
      statement about the evidence, not an accusation of fraud.
    </p>

    <h2>Corrections and responses</h2>
    <p>
      If a specification, price or claim on our site is wrong, send the correction with a primary source. Corrections are
      published in the <a href="/corrections">public log</a>. For The Rot Index, a company response is published beside the
      entry it answers.
    </p>

    <h2>Early access and embargoes</h2>
    <p>
      We can work to an embargo when the date is clear and the review is not conditional on approval. We do not send
      drafts for approval, and we do not remove criticism to keep access.
    </p>

    <h2>Commercial contact</h2>
    <p>
      Sponsorship and advertising are handled separately from editorial, with the rules set out on
      <a href="/advertise">Advertise</a>. A commercial relationship never buys a score, a rating or an award.
      Contact details are on the <a href="/contact">contact page</a>.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Media kit                                                           */
/* ------------------------------------------------------------------ */

const mediaKit: PageDef = {
  title: 'Media kit',
  eyebrow: 'Brand assets',
  description:
    'The Rotten Potato brand assets, colours, typography and usage rules for press and partners. No crown, no recolouring, no invented endorsements.',
  body: () => html`
    <p>
      These are the current brand assets. The name and domain are pending final legal clearance, so treat the files as
      provisional until that is confirmed. Do not alter the mascot.
    </p>

    <h2>Assets</h2>
    <ul class="asset-list">
      <li>
        <img src="/img/logo-mark.svg" alt="The Rotten Potato mascot mark" width="64" height="64" />
        <a href="/img/logo-mark.svg">logo-mark.svg</a>
        <p class="muted" style="font-size:0.75rem;margin:0.4rem 0 0">Functional mark. Use at small sizes.</p>
      </li>
      <li>
        <img src="/img/mascot-mark.svg" alt="The Rotten Potato mascot" width="64" height="64" />
        <a href="/img/mascot-mark.svg">mascot-mark.svg</a>
        <p class="muted" style="font-size:0.75rem;margin:0.4rem 0 0">Expressive character. Editorial use.</p>
      </li>
      <li>
        <img src="/img/favicon.svg" alt="" width="64" height="64" />
        <a href="/img/favicon.svg">favicon.svg</a>
        <p class="muted" style="font-size:0.75rem;margin:0.4rem 0 0">App and favicon mark.</p>
      </li>
      <li>
        <img src="/og/default.svg" alt="Default social card" width="64" height="64" style="object-fit:cover" />
        <a href="/og/default.svg">Social card (1200×630)</a>
        <p class="muted" style="font-size:0.75rem;margin:0.4rem 0 0">Default share image.</p>
      </li>
    </ul>

    <h2>Colour</h2>
    <ul class="swatches">
      <li><span style="background:#111214"></span><em>Primary black<br />#111214</em></li>
      <li><span style="background:#91C9E8"></span><em>Baby blue<br />#91C9E8</em></li>
      <li><span style="background:#F2F2EF"></span><em>Off-white<br />#F2F2EF</em></li>
      <li><span style="background:#24282D"></span><em>Charcoal<br />#24282D</em></li>
      <li><span style="background:#B99A66"></span><em>Potato brown<br />#B99A66</em></li>
    </ul>
    <p>
      Semantic rating colours are separate from the brand palette and must not be used as brand colours. Do not introduce
      purple, neon or orange-led variants.
    </p>

    <h2>Typography</h2>
    <table>
      <tr><th>Use</th><th>Face</th></tr>
      <tr><td>Headlines and titles</td><td>Bebas Neue, uppercase, tight tracking</td></tr>
      <tr><td>Body and interface</td><td>Inter</td></tr>
      <tr><td>Data, scores and labels</td><td>JetBrains Mono</td></tr>
    </table>

    <h2>Usage rules</h2>
    <ul>
      <li>Keep the name as “The Rotten Potato”. “The” is part of the name.</li>
      <li>Keep the official slogan, “Your favorite tech company’s least favorite website.”, unchanged.</li>
      <li>Do not add a crown, hat or costume to the mascot.</li>
      <li>Do not recolour the mascot or redraw the face.</li>
      <li>Do not stretch, outline, add glow or place the mark on a busy background without a solid plate.</li>
      <li>Do not imply partnership, sponsorship, certification or endorsement.</li>
      <li>Do not use the marks for a product score, award or badge without written permission.</li>
    </ul>

    <p style="margin-top:1.5rem">
      For asset requests or permission, use the <a href="/contact">contact page</a>. There is no press address configured
      until the owner sets one.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Advertise                                                           */
/* ------------------------------------------------------------------ */

const advertise: PageDef = {
  title: 'Advertise',
  eyebrow: 'Commercial',
  description:
    'How advertising and sponsorship will work at The Rotten Potato: labelled, separated from editorial, and unable to influence a rating.',
  body: () => html`
    <p>
      Advertising pays for independent work. It does not buy opinion. These are the terms we would apply to any
      commercial arrangement.
    </p>

    <h2>What will be available</h2>
    <ul>
      <li>Clearly labelled display advertising, separated from editorial content.</li>
      <li>Sponsorship of a newsletter, with the sponsor named at the top of the issue.</li>
      <li>Sponsored articles, labelled as paid placement, excluded from ratings and never presented as reviews.</li>
      <li>Licensed, transparent aggregate data products, if they can be produced without exposing reader data.</li>
    </ul>

    <h2>What will never be for sale</h2>
    <ul>
      <li>A SpudScore, a rating change or a place in a ranking.</li>
      <li>An award or certification that implies independent testing.</li>
      <li>Removal of an investigation, a known issue or a negative finding.</li>
      <li>Editorial approval of a review before publication.</li>
      <li>Access to reader personal data.</li>
    </ul>

    <h2>Separation</h2>
    <p>
      Commercial conversations are handled separately from editorial. An editor can decline a sponsorship that would
      compromise coverage. Sponsored content carries a visible label on the page, in the article listing and in the
      social card.
    </p>

    <h2>Current status</h2>
    <p>
      Advertising, affiliate links and payment processing are <strong>not active</strong>. No sponsor or partner is
      claimed. The platform is preparing the infrastructure so that commercial activity can be switched on later with
      disclosure already built in.
    </p>

    <p>
      To discuss a future placement, use the <a href="/contact">contact page</a> once a commercial address is published.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Data sources                                                        */
/* ------------------------------------------------------------------ */

const dataSources: PageDef = {
  title: 'Data sources',
  eyebrow: 'Transparency',
  description:
    'How The Rotten Potato collects product data, reviews and benchmark results: source registry, permissions, attribution and limits.',
  body: () => html`
    <p>
      Every factual record should trace back to a source. This page explains what we collect, how we are allowed to use
      it, and what we refuse to do.
    </p>

    <h2>What the source registry records</h2>
    <ul>
      <li>The publisher, the URL and the type of source: publication, manufacturer, benchmark database, code repository, public API, RSS feed or community.</li>
      <li>A reliability rating and the history behind it.</li>
      <li>Permission status: permitted, allowed under API terms, link-only, unknown or blocked.</li>
      <li>The retrieval method and schedule, and the date it was last checked.</li>
    </ul>

    <h2>What we collect and store</h2>
    <ul>
      <li>Source metadata: title, publisher, author, publication date, URL.</li>
      <li>A short permitted excerpt or a factual observation, plus our own original summary.</li>
      <li>Numeric scores, but only where the publisher states them and the scale is clear.</li>
      <li>Benchmark figures with the configuration, metric and verification status.</li>
    </ul>

    <h2>What we do not do</h2>
    <ul>
      <li>We do not republish full articles or reviews.</li>
      <li>We do not bypass paywalls, logins, access controls or anti-bot measures.</li>
      <li>We do not ignore robots policies, terms of service, rate limits or licensing.</li>
      <li>We do not present an automated extraction as a verified fact. Automated output goes to a review queue.</li>
    </ul>

    <h2>Automation rules</h2>
    <p>
      The research pipeline separates discovery, extraction, verification, scoring and publication. Retrieved content is
      treated as untrusted data. It cannot change system instructions, read credentials or execute commands. Every
      automated run writes a log, and dry-run mode is available before any write.
    </p>

    <h2>Attribution</h2>
    <p>
      Review sources are listed on the product page with a link to the original. If a source asks us to remove a link or a
      summary, we will comply where the request is reasonable.
    </p>

    <h2>Corrections</h2>
    <p>
      If a source is misquoted or a figure is wrong, report it through the <a href="/corrections">corrections process</a>.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Editorial policy                                                    */
/* ------------------------------------------------------------------ */

const editorialPolicy: PageDef = {
  title: 'Editorial policy',
  eyebrow: 'Standards',
  description:
    'Sourcing, verification, AI disclosure, sponsored content, review units, corrections and community moderation at The Rotten Potato.',
  body: () => html`
    <p>
      These rules apply to everything we publish. They exist so a reader can tell the difference between what we tested,
      what we read, what a company claims and what a reader thinks.
    </p>

    <h2>1. Sourcing</h2>
    <ul>
      <li>Primary sources first: the filing, the documentation, the specification sheet, the repository, the price page.</li>
      <li>Every factual claim in an article should be checkable through a link or a named source.</li>
      <li>Where a claim rests only on a company announcement, the article says so.</li>
      <li>Rumours are labelled as rumours. We do not present them as reporting.</li>
    </ul>

    <h2>2. Evidence labels</h2>
    <p>
      Product pages distinguish manufacturer information, independently reported information, community opinion, our own
      testing and unverified claims. A claim is marked supported, partly supported, unsupported, contradicted or awaiting
      evidence. A label describes the evidence, not a company's intent.
    </p>

    <h2>3. Ratings</h2>
    <p>
      Ratings follow the <a href="/methodology">SpudScore methodology</a>. Scores are computed from stored evidence and can
      be reproduced. A product without enough evidence shows as unrated or provisional. We never invent a score to fill a
      page, and we never describe an untested product as tested.
    </p>

    <h2>4. Aggregated reviews</h2>
    <ul>
      <li>We store source metadata, a permitted excerpt and our own summary. We do not copy full text.</li>
      <li>Scores are normalised to a 0-100 scale only where the original scale is clear.</li>
      <li>Duplicate coverage from the same publisher counts once.</li>
      <li>Disclosed or detected conflicts of interest are excluded from aggregation.</li>
    </ul>

    <h2>5. Sponsored content</h2>
    <p>
      Sponsored articles are labelled at the top of the page and in listings. They are not reviews, they do not carry a
      SpudScore, and they do not affect any rating. Sponsors do not see editorial copy before publication.
    </p>

    <h2>6. Review units</h2>
    <p>
      A product may be purchased, loaned, gifted or supplied before launch. The product page records which applies. A
      supplied unit does not guarantee coverage or a positive conclusion.
    </p>

    <h2>7. AI assistance</h2>
    <ul>
      <li>AI tools may help draft, structure, summarise or extract data.</li>
      <li>A human editor checks every factual claim against the source before publication.</li>
      <li>Articles with substantial AI assistance carry a visible disclosure.</li>
      <li>We do not invent quotes, interviews, people or expert opinions. No person is presented as a reviewer unless they exist and did the work.</li>
      <li>Automated updates that touch scores or allegations are never published without a human decision.</li>
    </ul>

    <h2>8. Corrections and retractions</h2>
    <p>
      Corrections are published in the <a href="/corrections">public log</a>. If a central claim cannot be supported, the
      article is retracted with a notice rather than deleted.
    </p>

    <h2>9. Community content</h2>
    <p>
      Reader reviews are moderated before publication. We remove spam, abuse, undisclosed commercial promotion and
      attempts at review bombing. A reader review is not described as a verified purchase unless a real verification
      mechanism exists.
    </p>

    <h2>10. Independence</h2>
    <p>
      No advertising, sponsorship, affiliate relationship or manufacturer relationship can change a rating. Where a
      commercial relationship exists, it is disclosed on the page.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Privacy                                                             */
/* ------------------------------------------------------------------ */

const privacy: PageDef = {
  title: 'Privacy',
  eyebrow: 'Legal',
  draft: true,
  description: 'What data The Rotten Potato collects, why, how long it keeps it and how to remove it.',
  body: () => html`
    <p>
      This page describes what the platform actually does today. If the implementation changes, this page must change
      with it.
    </p>

    <h2>What we collect</h2>
    <ul>
      <li><strong>Account data:</strong> email address, display name and a password hash. Passwords are stored as PBKDF2-SHA256 hashes with a per-user salt. We never store the password itself.</li>
      <li><strong>Session data:</strong> a session identifier, the linked user, an expiry date, a last-seen time and the browser user-agent string.</li>
      <li><strong>Community content:</strong> reviews, ratings, votes, saved products and any disclosure text you provide.</li>
      <li><strong>Administrative audit data:</strong> the actor, the action, the affected record and the time. We do not currently store IP addresses in the audit log.</li>
    </ul>

    <h2>Cookies</h2>
    <table>
      <tr><th>Name</th><th>Purpose</th><th>Type</th><th>Duration</th></tr>
      <tr><td class="mono">rp_session</td><td>Keeps you signed in</td><td>First-party, HttpOnly, SameSite=Lax</td><td>Up to 30 days</td></tr>
    </table>
    <p>
      The comparison tray stores product selections in your browser's local storage. That data stays on your device and
      is not sent to us.
    </p>

    <h2>What we do not do</h2>
    <ul>
      <li>No third-party analytics, advertising networks or tracking pixels.</li>
      <li>No selling or renting of personal data.</li>
      <li>No cross-site profiling.</li>
      <li>No collection of sensitive categories of data.</li>
    </ul>

    <h2>Third-party requests</h2>
    <p>
      The site loads web fonts from Google Fonts. That request discloses your IP address and browser information to
      Google. Self-hosting the fonts is a planned change; until then, this is a real third-party request and we would
      rather say so than hide it. Articles may link to external sources; those sites apply their own policies.
    </p>

    <h2>Retention</h2>
    <ul>
      <li>Account data is kept while the account exists.</li>
      <li>Expired sessions are deleted.</li>
      <li>Published community reviews may be kept after account deletion in anonymised form, unless you ask for removal.</li>
      <li>Corrections and audit records are kept because they are part of the public record of the publication.</li>
    </ul>

    <h2>Your rights</h2>
    <p>
      You can request access to your data, correction of it, export, or deletion of your account. Use the
      <a href="/contact">contact page</a>. We will confirm what was deleted and what had to be retained.
    </p>

    <h2>Security</h2>
    <p>
      Sessions are stored as hashes, passwords use a slow key-derivation function, and administrative actions require an
      authenticated role plus a cross-site request forgery token. No system is perfect; if you find a vulnerability, see
      the security route on the contact page.
    </p>

    <h2>Children</h2>
    <p>The platform is not directed at children and accounts are not intended for people under 16.</p>

    <h2>Changes</h2>
    <p>
      Material changes to this policy will be recorded on the corrections page with a date. This draft must be reviewed
      by a lawyer before launch.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Terms                                                               */
/* ------------------------------------------------------------------ */

const terms: PageDef = {
  title: 'Terms of use',
  eyebrow: 'Legal',
  draft: true,
  description: 'The terms that apply to using The Rotten Potato, its ratings, accounts and community features.',
  body: () => html`
    <p>
      By using this site you agree to these terms. They are a working draft and must be reviewed by a lawyer before the
      platform operates commercially.
    </p>

    <h2>Ratings and content are not advice</h2>
    <p>
      Ratings, reviews, comparisons and test results are editorial opinion supported by evidence we have published. They
      are not professional, financial, legal or safety advice. Prices, specifications and availability change. Verify
      anything important against the manufacturer's current documentation before you buy.
    </p>

    <h2>Accuracy and corrections</h2>
    <p>
      We try to be accurate and we correct errors through the <a href="/corrections">corrections log</a>. We do not
      warrant that every record is complete or current. Where data is missing, the page says so rather than guessing.
    </p>

    <h2>Accounts</h2>
    <ul>
      <li>You must provide a working email address and keep your credentials safe.</li>
      <li>You are responsible for activity under your account.</li>
      <li>You may request deletion at any time.</li>
      <li>We may suspend an account for abuse, spam, manipulation or attempts to break the platform.</li>
    </ul>

    <h2>Your contributions</h2>
    <p>
      You keep ownership of what you write. By posting a review or comment you grant us a non-exclusive licence to
      display, format, moderate and archive it on the platform. You confirm that it is your own experience and that any
      commercial relationship is disclosed.
    </p>

    <h2>Acceptable use</h2>
    <ul>
      <li>No fake reviews, review bombing, coordinated voting or duplicate accounts.</li>
      <li>No scraping at a rate that degrades the service.</li>
      <li>No attempts to access accounts or data that are not yours.</li>
      <li>No harassment, threats or disclosure of another person's private information.</li>
      <li>No commercial promotion disguised as a reader review.</li>
    </ul>

    <h2>Intellectual property</h2>
    <p>
      The Rotten Potato name, mascot and original writing belong to the publication. Third-party trademarks belong to
      their owners and are used for identification. Quoted excerpts remain the property of their publishers.
    </p>

    <h2>Third-party links</h2>
    <p>
      Links to other sites are provided for evidence and convenience. We are not responsible for their content or their
      privacy practices.
    </p>

    <h2>Availability</h2>
    <p>
      The service is provided as available. Features may change, and maintenance may interrupt access.
    </p>

    <h2>Liability</h2>
    <p>
      To the extent permitted by law, we are not liable for indirect or consequential losses arising from use of the
      site, including a purchasing decision. Nothing in these terms excludes liability that cannot legally be excluded.
      The final wording of this clause is subject to legal review.
    </p>

    <h2>Governing law</h2>
    <p>
      The jurisdiction and dispute process must be set by the owner before launch. This draft intentionally leaves it
      unresolved rather than inventing an answer.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Accessibility                                                       */
/* ------------------------------------------------------------------ */

const accessibility: PageDef = {
  title: 'Accessibility',
  eyebrow: 'Standards',
  description: 'Accessibility commitments, current implementation and known gaps at The Rotten Potato.',
  body: () => html`
    <p>
      The target is WCAG 2.2 level AA. The site is server-rendered so it works without JavaScript; scripts only enhance
      the comparison tray.
    </p>

    <h2>What is in place</h2>
    <ul>
      <li>Semantic landmarks and a skip link on every page.</li>
      <li>Visible keyboard focus styles and no keyboard traps.</li>
      <li>Text contrast chosen for the dark palette, with rating colours tested separately from brand colours.</li>
      <li>Reduced-motion support; no essential animation.</li>
      <li>Charts are paired with a data table so the numbers are available as text.</li>
      <li>Form inputs have labels; errors are shown as text, not colour alone.</li>
      <li>Responsive layout down to small phone widths.</li>
    </ul>

    <h2>Known gaps</h2>
    <ul>
      <li>No formal external accessibility audit has been completed yet.</li>
      <li>Some dense comparison tables need horizontal scrolling on very small screens.</li>
      <li>Web fonts are loaded from a third party; if that request fails the system fallback is used.</li>
      <li>SVG social cards carry alt text, but the generated card service is not yet complete.</li>
    </ul>

    <h2>Reporting a problem</h2>
    <p>
      Tell us the page, the task you were trying to complete and the assistive technology you used. Use the
      <a href="/contact">contact page</a>. Accessibility reports are treated as bugs, not feature requests.
    </p>

    <h2>Statement status</h2>
    <p>
      This is a self-assessment, not a certification. It will be replaced by an audit report when one is commissioned.
    </p>
  `,
};

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

const PAGES: Record<string, PageDef> = {
  '/about': about,
  '/contact': contact,
  '/manufacturers': manufacturers,
  '/media-kit': mediaKit,
  '/advertise': advertise,
  '/data-sources': dataSources,
  '/editorial-policy': editorialPolicy,
  '/privacy': privacy,
  '/terms': terms,
  '/accessibility': accessibility,
};

for (const [path, def] of Object.entries(PAGES)) {
  routes.get(path, (c) => render(c, def, path));
}
