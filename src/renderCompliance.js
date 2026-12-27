'use strict';

/**
 * Compliance pages: privacy policy, about, contact, and an ads.txt stub.
 * Google AdSense review
 * requires a privacy policy, an about page, and a contact page (ads.txt is
 * recommended, not required). A SEPARATE module from render.js for the same
 * reason renderContent.js is (see that file's own header comment): these
 * pages are never bundled into the browser-side player-lookup script, so
 * this file may safely require() render.js/site.js.
 *
 * Static-only, like renderContent.js: every page here is fully pre-rendered
 * HTML built by src/buildStatic.js. The local dev server (src/server.js) has
 * no routes for these pages and none are added here -- they only matter for
 * the GitHub Pages static build, which is what AdSense review (or a human
 * visitor) would actually see.
 *
 * The privacy policy describes GoatCounter analytics and Google AdSense,
 * the two data collectors actually live on this site. AdSense was approved
 * 2026-08-12 (publisher ID ca-pub-9767914878112531) -- the ad script lives in
 * renderDocumentHead (src/render.js) so it loads on every page, and the
 * matching ads.txt line lives in adsTxtContent below.
 */

const { escapeHtml, renderDocumentHead, renderHeader, renderFooter, KOFI_URL, PAYPAL_URL, CONTACT_EMAIL, X_HANDLE } = require('./render');
const { SITE_NAME, absoluteUrl, longDate } = require('./site');

// The day the policy itself last changed. Bump it with any change to its text.
const PRIVACY_EFFECTIVE = '2026-12-27';

/**
 * @param {{nav: object, legalLinks: {privacy:string, about:string, contact:string}}} opts
 * @returns {string} a full standalone HTML document
 */
function renderPrivacyPage({ nav, legalLinks }) {
  const title = `Privacy Policy | ${SITE_NAME}`;
  const description = `What ${SITE_NAME} collects, why, and what it does not: analytics, third-party links, and advertising (Google AdSense).`;
  const canonical = absoluteUrl('privacy.html');

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical })}
<body>
<div class="page">
  ${renderHeader(nav, null, { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      <h1 class="page-title">Privacy policy</h1>
      <p class="subtitle">Effective ${longDate(PRIVACY_EFFECTIVE)}</p>
    </section>
    <div class="prose">

    <h2>What this site is</h2>
    <p>${escapeHtml(SITE_NAME)} is a set of static pages showing chess opening and rating
      statistics computed from Lichess&rsquo;s public API and Opening Explorer. There are no user
      accounts, no logins, and no forms that collect personal information anywhere on this
      site (the player-lookup page sends only the Lichess username you type directly to
      Lichess&rsquo;s own public API, from your browser. This site&rsquo;s own servers never see or
      store it).</p>

    <h2>Analytics</h2>
    <p>This site uses <a href="https://www.goatcounter.com/" target="_blank" rel="noopener noreferrer">GoatCounter</a>,
      a privacy-focused analytics tool, to count page views. GoatCounter&rsquo;s default
      configuration does not use tracking cookies and does not collect personally
      identifying information; it records aggregate counts of visits, pages viewed, and
      referring sites. See
      <a href="https://www.goatcounter.com/privacy" target="_blank" rel="noopener noreferrer">GoatCounter&rsquo;s own privacy policy</a>
      for exactly what it collects and retains.</p>

    <h2>Advertising</h2>
    <p>This site runs <a href="https://www.google.com/adsense/" target="_blank" rel="noopener noreferrer">Google AdSense</a>.
      Google and its advertising partners may use cookies or similar identifiers to show ads
      based on your visits to this and other sites. You can see and control what Google knows
      for ad personalization at
      <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">Google&rsquo;s Ad Settings</a>,
      and read more about how this works at
      <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses information from sites that use its services</a>
      and <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer">how Google uses data in advertising</a>.
      This site&rsquo;s own code does not read, set, or have access to any AdSense cookie or
      identifier. That data goes directly between your browser and Google.</p>

    <h2>Third-party links</h2>
    <p>Pages on this site link out to <a href="https://lichess.org" target="_blank" rel="noopener noreferrer">lichess.org</a>
      for game analysis and data, to X, and to two voluntary support links
      (<a href="${escapeHtml(PAYPAL_URL)}" target="_blank" rel="noopener noreferrer">PayPal</a> and
      <a href="${KOFI_URL}" target="_blank" rel="noopener noreferrer">Ko-fi</a>).
      Each is run by its own company under its own privacy policy. Payments happen on their
      sites, and this site never sees your payment details. See the disclosure note in this
      site&rsquo;s footer for more on the support links.</p>
    <p>The <a href="chess-opening-tier-list.html">tier list</a> and the opening pages have video lessons from YouTube. Nothing loads from
      YouTube until you press play on one. After that, YouTube can see your visit and may set cookies under
      <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google&rsquo;s privacy policy</a>.</p>

    <h2>Cookies</h2>
    <p>This site&rsquo;s own code does not set any cookies. GoatCounter&rsquo;s default configuration
      (described above) is cookieless. Google AdSense (described above under Advertising)
      does use cookies or similar identifiers, set directly by Google, not by this site.
      See the Advertising section above for how to control that.</p>
    <p>Some pages remember things for you in your own browser, using local storage: the
      positions you have practiced and when they are due for review, the rating and color you
      last chose, the last position you explored, your last opening report, your own tier list, and your answers and
      streak in the daily five. That data never
      leaves your device, is not a cookie, is not sent to us or anyone else, and clearing your
      browser data removes it.</p>

    <h2>Children&rsquo;s privacy</h2>
    <p>This site is not directed at children and does not knowingly collect information from
      anyone under 13.</p>

    <h2>Changes to this policy</h2>
    <p>This policy may be updated as the site changes (for example, if advertising or new
      analytics are added). The effective date above reflects the most recent update.</p>

    <h2>Contact</h2>
    <p>Questions about this policy? See the <a href="${escapeHtml(legalLinks.contact)}">Contact page</a>.</p>
    </div>
  </main>
  ${renderFooter('This is the privacy policy for the whole site.', legalLinks)}
</div>
</body>
</html>
`;
}

/**
 * @param {{nav: object, legalLinks: {privacy:string, about:string, contact:string}}} opts
 * @returns {string} a full standalone HTML document
 */
function renderAboutPage({ nav, legalLinks }) {
  const title = `About | ${SITE_NAME}`;
  const description = `${SITE_NAME} helps you choose chess openings that work at your rating, using Lichess games. What it does, who makes it and where the numbers come from.`;
  const canonical = absoluteUrl('about.html');

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical })}
<body>
<div class="page">
  ${renderHeader(nav, null, { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      <h1 class="page-title">About ${escapeHtml(SITE_NAME)}</h1>
      <p class="subtitle">A site for picking chess openings by how they do at your rating, and for practicing them.</p>
    </section>
    <div class="prose">

    <h2>Why it exists</h2>
    <p>Most opening advice is based on master games, and people at 1500 don&rsquo;t play like masters. They
      answer differently and they go wrong in different places, so an opening that suits a grandmaster can be
      a poor choice for you. This site counts games by ordinary players, split by rating.</p>

    <h2>Where the numbers come from</h2>
    <p>Lichess publishes every rated game played there. I take a large sample, sort it by rating and
      count the wins, draws and losses after each move. The scores don&rsquo;t come from an engine. If
      there aren&rsquo;t many games behind a number, the page tells you, and the
      <a href="methodology.html">methodology page</a> explains how it&rsquo;s all counted.</p>

    <h2>What&rsquo;s here</h2>
    <ul>
      <li><a href="drill.html">Practice an opening</a> against the moves people at your rating use.</li>
      <li><a href="openings.html">Compare openings</a> by how they score at each rating.</li>
      <li><a href="repertoire-builder.html">Build a repertoire</a> move by move and export it as a file.</li>
      <li><a href="opening-report.html">Check your own games</a> to see which openings cost you points.</li>
    </ul>

    <h2>Who makes it</h2>
    <p>I run this as a small independent site, and it isn&rsquo;t part of Lichess. The tools are free and you don&rsquo;t need an account. Ads and
      donations pay for it. If it helped you, you can
      <a href="${escapeHtml(PAYPAL_URL)}" target="_blank" rel="noopener noreferrer">donate with PayPal</a> or on
      <a href="${KOFI_URL}" target="_blank" rel="noopener noreferrer">Ko-fi</a>.</p>

    <h2>Questions</h2>
    <p>See the <a href="${escapeHtml(legalLinks.contact)}">Contact page</a>.</p>
    </div>
  </main>
  ${renderFooter('Every number on this site comes from <a href="https://lichess.org" rel="noopener noreferrer">Lichess</a> games.', legalLinks)}
</div>
</body>
</html>
`;
}

/**
 * @param {{nav: object, legalLinks: {privacy:string, about:string, contact:string}}} opts
 * @returns {string} a full standalone HTML document
 */
function renderContactPage({ nav, legalLinks }) {
  const title = `Contact | ${SITE_NAME}`;
  const description = `How to reach ${SITE_NAME} with questions, corrections, or privacy requests.`;
  const canonical = absoluteUrl('contact.html');

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical })}
<body>
<div class="page">
  ${renderHeader(nav, null, { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      <h1 class="page-title">Contact</h1>
    </section>
    <div class="prose">

    <p>If something on the site is wrong or broken, or you have a question or a privacy request, email me.</p>

    <p class="callout">
      <a href="mailto:${escapeHtml(CONTACT_EMAIL)}">${escapeHtml(CONTACT_EMAIL)}</a>
    </p>

    <p>I&rsquo;m also on X, as
      <a href="https://x.com/${X_HANDLE}" target="_blank" rel="noopener noreferrer">@${X_HANDLE}</a>.</p>

    <p>See also the <a href="${escapeHtml(legalLinks.privacy)}">Privacy policy</a> and
      <a href="${escapeHtml(legalLinks.about)}">About page</a>.</p>
    </div>
  </main>
  ${renderFooter('This is the contact page for the whole site.', legalLinks)}
</div>
</body>
</html>
`;
}

/**
 * The static-hosting 404 page. GitHub Pages serves /404.html automatically
 * for a custom domain (this site's dist/CNAME), so this needs to exist as a
 * real file in dist/, not a server route. Uses the exact same header/nav/
 * footer shell as every other page (via renderHeader/renderFooter) so a
 * visitor who lands here after a bad/old link never loses the site's
 * navigation. Marked noindex and deliberately excluded from sitemap.xml
 * (src/sitemap.js) -- it is not content, it should never be a search result.
 *
 * @param {{nav: object, legalLinks: {privacy?:string, about?:string, contact?:string},
 *   homeLink: string, openingsLink: string, repertoireLink: string}} opts
 *   `homeLink`/`openingsLink`/`repertoireLink` are passed in by the caller
 *   (src/buildStatic.js), which already knows the real static filenames --
 *   this module never hardcodes or re-derives them, so they can't drift.
 * @returns {string} a full standalone HTML document
 */
function render404Page({ nav, legalLinks, homeLink, openingsLink, repertoireLink }) {
  const title = `Page not found | ${SITE_NAME}`;
  const description = `The page you followed a link to doesn't exist on ${SITE_NAME}. These links should help.`;

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, noindex: true })}
<body>
<div class="page">
  ${renderHeader(nav, null, { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      <h1 class="page-title">That page doesn&rsquo;t exist</h1>
      <p class="subtitle">The link may be old or the page may have moved, but one of these should get you going again.</p>
    </section>
    <div class="prose">
    <ul>
      <li><a href="${escapeHtml(homeLink)}">Home</a></li>
      <li><a href="${escapeHtml(openingsLink)}">Openings index</a></li>
      <li><a href="${escapeHtml(repertoireLink)}">Repertoire explorer</a></li>
    </ul>
    </div>
  </main>
  ${renderFooter('If a link on this site brought you here, please let me know through the Contact page.', legalLinks)}
</div>
</body>
</html>
`;
}

/**
 * ads.txt (IAB/Google spec: https://iabtechlab.com/ads-txt/), declaring
 * Google AdSense as an authorized seller of this site's ad inventory, per
 * the approved account (publisher ID ca-pub-9767914878112531).
 */
function adsTxtContent() {
  return `# ads.txt for ${SITE_NAME}
# Declares authorized sellers of this site's ad inventory.
# See https://iabtechlab.com/ads-txt/ for the spec.
google.com, pub-9767914878112531, DIRECT, f08c47fec0942fa0
`;
}

/**
 * Cloudflare Pages' header-configuration mechanism (a plain dist/_headers
 * file Cloudflare's edge reads at deploy time -- see
 * https://developers.cloudflare.com/pages/configuration/headers/). GitHub
 * Pages cannot set custom response headers at all (no `.htaccess`, no
 * `_headers` -- see docs/SECURITY_REFERENCE.md's Headers section), which is
 * why the site has relied on `<meta http-equiv="Content-Security-Policy">`
 * and `<meta name="referrer">` alone up to now; those meta tags stay in
 * every page as defense-in-depth (some clients only honor the meta form,
 * and it's free), but this file adds the header-only controls a meta tag
 * cannot express: HSTS, X-Content-Type-Options, Permissions-Policy, and a
 * CSP `frame-ancestors` directive (all four are silent no-ops in a meta
 * tag per CSP Level 3 / MDN -- security-standards.md's "No-op meta tags").
 *
 * Directive choices, kept consistent with the existing meta CSP
 * (object-src 'none'; base-uri 'none' -- both appear verbatim in Google's
 * own AdSense-supported CSP, so neither can break ad serving; no script-src
 * is set here for the same reason the meta tag has none -- a static page
 * can't produce the per-response nonce AdSense's real CSP guidance
 * requires, so a fake script-src would be security theatre, not a
 * control). Permissions-Policy disables only browser feature APIs this
 * site never uses (camera, microphone, geolocation, payment, usb, motion
 * sensors, and the deprecated interest-cohort/FLoC signal) -- it does not
 * touch scripts, network requests, or ad serving.
 */
function cloudflareHeadersContent() {
  return `/*
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()
  Content-Security-Policy: object-src 'none'; base-uri 'none'; frame-ancestors 'none'
`;
}

module.exports = {
  renderPrivacyPage,
  renderAboutPage,
  renderContactPage,
  render404Page,
  adsTxtContent,
  cloudflareHeadersContent,
};
