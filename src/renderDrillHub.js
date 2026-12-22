'use strict';

/**
 * /drill.html (the hub + session, one page) and /drill-reference.html (the
 * full-line reference the SPOILER RULE requires living on its own page --
 * WS-1 spec section 3.3). W0 shipped these as placeholders (this file's
 * previous revision); this is the real Drill Engine v2 implementation.
 *
 * WHY ONE PAGE FOR HUB + SESSION rather than two: the session is entirely
 * personal, localStorage-driven state (due cards, in-progress grading) --
 * there is nothing to route to or deep-link, and splitting it into a
 * second page would mean re-fetching/re-rendering the same nav/head/footer
 * for no benefit. The hub section and the session section are both
 * server-rendered (real, readable, no-JS content in both -- see each
 * section's own comment below); src/browser/drill.client.js toggles which
 * one is visible and populates the session with the real current card.
 *
 * `renderDrillHubPage`/`renderDrillReferencePage` are called from
 * src/buildStatic.js with ONLY `{nav, legalLinks}` (that call site is a
 * FROZEN, shared-file signature per WS-1 spec section 6.2's mitigation --
 * this task does not touch buildStatic.js). The reference page's content
 * is therefore computed INSIDE renderDrillReferencePage itself, via
 * src/buildDrill.js's buildDrillReferenceData() (a build-time read of the
 * committed data/rep/ shards), not passed in as a parameter.
 */

const { bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, sideName, formatPct, renderDocumentHead, renderHeader, renderFooter, renderPageHead } = require('./render');
const { renderBreadcrumb } = require('./renderContent');
const { DRILL_CSS, CANDIDATE_TABLE_PLACEHOLDER } = require('./renderDrill');
const { START_BOARD } = require('./chessPosition');
const { renderBoardDiagram, spriteDefsHtml } = require('./boardSvg');
const { absoluteUrl, pageTitle } = require('./site');
const { breadcrumbJsonLd, jsonLdScript } = require('./structuredData');
const { OPENINGS } = require('./openings');
const { buildDrillReferenceData, readManifest } = require('./buildDrill');

const IS_PLACEHOLDER = false;

/**
 * @param {{nav: object, legalLinks: object}} opts
 * @returns {string} a full, standalone HTML document.
 */
function renderDrillHubPage({ nav, legalLinks, deckSlugs = [] }) {
  const title = pageTitle('Chess Opening Practice, by Rating');
  const description = 'Practice a chess opening one position at a time. Play the move, see how it scores at your rating, and review the ones you miss. Free, no signup.';
  const canonical = absoluteUrl('drill.html');
  const breadcrumbItems = [
    { label: 'Home', href: nav.home },
    { label: 'Practice' },
  ];
  const softwareAppJsonLd = jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Chess Opening Practice',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Any (web browser)',
    url: canonical,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  });
  const jsonLd = [breadcrumbJsonLd(breadcrumbItems), softwareAppJsonLd].join('\n  ');

  // Only openings with a built deck, so no choice in the list can come up
  // empty. A build without the monthly dataset has none, and lists them all.
  const openingOptions = OPENINGS
    .filter((o) => deckSlugs.length === 0 || deckSlugs.includes(o.slug))
    .map((o) => `<option value="${escapeHtml(o.slug)}">${displayName(o.name)} (${sideName(o.side)})</option>`)
    .join('');

  // The session board starts painted at the ordinary starting position --
  // never a specific card's position, so there is nothing card-specific
  // (and therefore nothing spoiler-relevant) in this server-rendered
  // markup. Real Cburnett SVG piece artwork (src/boardSvg.js), same
  // component already used for every other board on this site -- this
  // stays a genuinely readable
  // no-JS diagram (matching this page's own "server-rendered, real,
  // readable, no-JS content" header comment above), never an empty mount
  // div: src/browser/drill.client.js clears this container's markup itself,
  // only once a session actually starts and mounts the real interactive
  // cm-chessboard component in its place (see that file's
  // ensureBoardMounted()).
  const startingBoardHtml = renderBoardDiagram(START_BOARD, { flip: false, label: 'Starting position' });

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, ogType: 'website', jsonLd, extraCss: DRILL_CSS })}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'drill', { sheet: 'canary' })}
  ${spriteDefsHtml()}
  <main id="main-content">
    <section class="sheet sheet--canary">
    ${renderPageHead({
      breadcrumb: renderBreadcrumb(breadcrumbItems),
      title: 'Practice an opening',
      subtitle: 'Pick an opening and play it from the board. You get the opening&rsquo;s own moves first, then the replies you will actually face at your rating. Positions you miss come back sooner.',
    })}
    </section>

    <noscript>
      <p class="empty-note">This drill needs JavaScript: your deck is saved only in your own browser, so there is nothing to fetch or personalize without it. Every opening&rsquo;s full lines are still readable, no script required, at <a href="drill-reference.html">the drill reference page</a>.</p>
    </noscript>

    <section id="drill-hub" aria-labelledby="drill-hub-heading">
      <h2 id="drill-hub-heading" class="sr-only">Your deck</h2>

      <p class="drill-summary" id="drill-summary" role="status" hidden></p>

      <div class="drill-verdict" id="drill-verdict" hidden>
        <p class="drill-verdict-count"><span class="n" id="drill-due-count">0</span> to review</p>
        <p class="drill-verdict-note" id="drill-fresh-note" hidden></p>
        <p class="drill-verdict-note" id="drill-next-review" hidden></p>
        <button type="button" class="drill-primary-action" id="drill-start-session" disabled>Start review</button>
        <div class="drill-session-length" role="group" aria-label="Review length" id="drill-session-length">
          <button type="button" data-length="10" aria-pressed="true">10 positions</button>
          <button type="button" data-length="25" aria-pressed="false">25 positions</button>
          <button type="button" data-length="all-due" aria-pressed="false">All due</button>
        </div>
      </div>

      <div class="drill-seed-card drill-seed-card--main">
        <h3>Pick an opening</h3>
        <form class="drill-seed-form" id="drill-seed-form">
          <label>Opening
            <select id="drill-seed-opening">${openingOptions}</select>
          </label>
          <button type="submit" class="drill-primary-action">Start practicing</button>
        </form>
        <p class="drill-seed-note">Up to 8 short positions, set to the rating band at the top of the page. Your progress stays in this browser.</p>
        <p class="drill-seed-note" id="drill-seed-status" role="status" aria-live="polite"></p>
      </div>

      <div id="drill-deck-panel" hidden>
        <h3>Your openings</h3>
        <ul class="drill-deck-list" id="drill-decks-list">
          <li class="empty-note">Nothing here yet. Pick an opening above to start.</li>
        </ul>

        <h3 id="drill-stuck-heading">Positions you keep missing</h3>
        <ul class="drill-stuck-list" id="drill-stuck-list" aria-labelledby="drill-stuck-heading">
          <li class="empty-note">None yet.</li>
        </ul>
      </div>

      <div class="drill-seed-card" id="drill-seed-from-report">
        <h3>Practice your own weak spots</h3>
        <p id="drill-seed-report-empty">Enter your Lichess name in the <a href="opening-report.html">opening report</a>. It finds the opening moves that cost you the most points, and you can practice them here.</p>
      </div>
    </section>

    <section id="drill-session" class="drill-layout" hidden aria-labelledby="drill-session-heading">
      <div class="drill-column-play">
        <h2 id="drill-session-heading">Play the move</h2>
        <p class="drill-progress" id="drill-progress"></p>
        <p id="drill-announce" role="status" aria-live="polite">Loading your session&hellip;</p>
        <form class="drill-move-input" id="drill-move-form">
          <label class="sr-only" for="drill-move-text">Type your move (SAN or UCI)</label>
          <input type="text" id="drill-move-text" name="move" placeholder="e.g. Bc4 or f1c4" autocomplete="off">
          <button type="submit" id="drill-submit">Play</button>
        </form>
        <figure class="board-figure">
          <div id="drill-board">${startingBoardHtml}</div>
          <figcaption>Tap or drag a piece, or type the move above.</figcaption>
        </figure>
        <button type="button" class="drill-show-answer" id="drill-show-answer">Show me the answer</button>
        <p class="drill-feedback" id="drill-feedback" role="status" aria-live="polite"></p>
        <button type="button" class="drill-primary-action" id="drill-next" hidden>Next position</button>
        <p><button type="button" id="drill-end-session">End session</button></p>
      </div>
      <div class="drill-column-candidates">
        <h2 id="drill-candidates-heading">What players choose here</h2>
        <p class="table-hint">Scroll to see more &rarr;</p>
        <section id="drill-candidate-table" class="table-scroll" tabindex="0" aria-label="Candidate moves at this position">${CANDIDATE_TABLE_PLACEHOLDER}</section>
      </div>
    </section>

    <section>
      <h2>Keep exploring</h2>
      <p><a href="drill-reference.html">Read the full opening lines for every rating &rarr;</a></p>
    </section>

    <script src="drill-hub.js" defer></script>
  </main>
  ${renderFooter('Band data from the <a href="https://lichess.org/api#tag/Opening-Explorer" rel="noopener noreferrer">Lichess Opening Explorer</a>. Your progress is saved only in your own browser.', legalLinks)}
</div>
</body>
</html>
`;
}

/**
 * The reference page's own real content, built once at build time from the
 * committed shards (src/buildDrill.js's buildDrillReferenceData()) -- no
 * request-time computation, no client script needed at all: every line and
 * every number is server-rendered plain text, matching this site's no-JS
 * invariant (src/renderDrill.js's own header comment on why this page
 * exists in the first place).
 */
function renderReferenceBandSection(bandEntry) {
  if (bandEntry.openings.length === 0) return '';
  const openingBlocks = bandEntry.openings
    .map((opening) => {
      const lineItems = opening.lines
        .map((line) => {
          const text = line.plies.map((p) => `${escapeHtml(p.san)} (${formatPct(p.score * 100)}%, n=${p.games.toLocaleString()})`).join(', ');
          return `<li class="drill-reference-line">${text}</li>`;
        })
        .join('');
      return `<h4>${displayName(opening.name)} (${escapeHtml(opening.eco)})</h4><ol>${lineItems}</ol>`;
    })
    .join('');
  return `<h3>${escapeHtml(bandLabel(bandEntry.band))}</h3>${openingBlocks}`;
}

/**
 * @param {{nav: object, legalLinks: object}} opts
 * @returns {string} a full, standalone HTML document.
 */
function renderDrillReferencePage({ nav, legalLinks }) {
  const title = pageTitle('Drill reference');
  const description = 'Full opening lines by rating band, with real Lichess win rates on every move. These are the answers for the opening drill, listed here so a drill attempt is never spoiled.';
  const canonical = absoluteUrl('drill-reference.html');
  const breadcrumbItems = [
    { label: 'Home', href: nav.home },
    { label: 'Practice', href: 'drill.html' },
    { label: 'Reference' },
  ];
  const jsonLd = breadcrumbJsonLd(breadcrumbItems);

  const referenceData = buildDrillReferenceData();
  const bandSections = referenceData.map(renderReferenceBandSection).filter(Boolean).join('');
  const manifest = readManifest();
  const provenance = manifest
    ? `<p>Source: Lichess Opening Explorer, ${escapeHtml(manifest.pool)} games, retrieved ${escapeHtml(manifest.retrieved)}.</p>`
    : '';
  const body = bandSections || '<p class="empty-note">No band data has been crawled yet for these openings. Check back soon.</p>';

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, ogType: 'website', jsonLd })}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'drill')}
  <main id="main-content">
    ${renderPageHead({
      breadcrumb: renderBreadcrumb(breadcrumbItems),
      title: 'Drill reference: full opening lines by rating band',
      subtitle: 'Every line here is exactly what the opening drill grades you against, listed in full so you can look one up without spoiling a drill attempt in progress. Each move shows the score for the side to move and the sample size behind it.',
    })}
    ${provenance}
    ${body}
    <section>
      <h2>Keep exploring</h2>
      <p><a href="drill.html">Back to the opening drill &rarr;</a></p>
    </section>
  </main>
  ${renderFooter('Band data from the <a href="https://lichess.org/api#tag/Opening-Explorer" rel="noopener noreferrer">Lichess Opening Explorer</a>. Your level and progress in the drill are saved only in your own browser (local storage). See the privacy policy.', legalLinks)}
</div>
</body>
</html>
`;
}

module.exports = { renderDrillHubPage, renderDrillReferencePage, IS_PLACEHOLDER };
