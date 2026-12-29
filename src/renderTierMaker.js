'use strict';

/**
 * "Make your own tier list". One opening at a time comes up with its board
 * and five letters to choose from; the list builds underneath. Everything
 * happens in tierMaker.client.js, in the visitor's browser: a finished list
 * leaves it only as a picture or a link they send themselves.
 */

const { atBand, bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb, HEADER_BAND_DEFAULT } = require('./render');
const { renderLineDiagram } = require('./lineDiagram');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { breadcrumbJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { BANDS, tierFor, sanText } = require('./winRates');
const { SWITCH_CSS } = require('./ratingSwitch');
const { TIER_LIST_FILE, TIER_MAKER_FILE, tieredRows, thumbSvg, emptyBoardHtml } = require('./renderTierList');
const { TIER_NAMES, OPENING_CODES } = require('./tierMaker');
const { socialImageUrl } = require('./socialImages');

const MAKER_CSS = `
${SWITCH_CSS}
.switch { --sheet: var(--color-bg); --on-sheet: var(--color-text); }
html:not(.js) .tm-app { display: none; }
.js .tm-nojs { display: none; }
.tm-shared { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-5); align-items: center; margin: var(--space-5) 0 0; padding: var(--space-3) var(--space-4); background: var(--color-ink-9); color: var(--color-ink-0); }
.tm-shared[hidden] { display: none; }
.tm-shared p { margin: 0; flex: 1 1 16rem; }
.tm-shared .action-link { color: inherit; border-color: currentColor; }
.tm { display: grid; gap: var(--space-5) var(--space-6); margin: var(--space-6) 0 0; align-items: start; }
.tm > * { min-width: 0; }
.tm-deal { display: grid; grid-template-columns: minmax(0, 38%) minmax(0, 1fr); gap: var(--space-3) var(--space-4); padding: var(--space-3); background: var(--sheet-canary); color: var(--on-canary); --sheet: var(--sheet-canary); --on-sheet: var(--on-canary); scroll-margin-top: var(--space-3); }
.tm-deal[data-side="black"] { background: var(--sheet-pink); color: var(--on-pink); --sheet: var(--sheet-pink); --on-sheet: var(--on-pink); }
.tm-deal h2 { margin: 0; font: var(--type-section-lead); font-size: clamp(1.625rem, 1.3rem + 1.4vw, 2.5rem); line-height: 1; }
.tm-deal p { margin: var(--space-2) 0 0; font-size: var(--text-sm); }
.tm-letters { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; }
.tm-letters button { min-height: 64px; padding: 0; border: 0; background: var(--color-ink-9); color: var(--color-ink-0); font: var(--weight-bold) condensed 2.5rem/1 var(--font-display); cursor: pointer; }
.tm-letters button[aria-pressed="true"] { background: var(--sheet); color: var(--on-sheet); box-shadow: inset 0 0 0 3px var(--on-sheet); }
@media (hover: hover) { .tm-letters button:not([aria-pressed="true"]):hover { background: var(--color-ink-7); } }
.tm-small { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0 var(--space-5); min-height: 44px; }
.tm-small button { min-height: 44px; padding: 0; border: 0; background: none; color: inherit; font: var(--weight-medium) var(--text-sm)/1 var(--font-sans); text-decoration: underline; text-underline-offset: 0.3em; cursor: pointer; }
.tm-small button:disabled { opacity: 0.45; cursor: default; }
.tm-deal.is-done .tm-letters { display: none; }
.tm-list { border: 2px solid var(--color-text); }
.tm-row { display: grid; grid-template-columns: clamp(2.75rem, 11vw, 5rem) minmax(0, 1fr); min-height: 92px; border-top: 2px solid var(--color-text); }
.tm-row:first-child { border-top: 0; }
.tm-row h3 { display: grid; place-items: center; margin: 0; background: var(--color-ink-9); color: var(--color-ink-0); font: var(--weight-bold) condensed clamp(2.25rem, 7vw, 3.5rem)/1 var(--font-display); }
.tm-row + .tm-row h3 { border-top: 1px solid var(--color-ink-7); }
.tm-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; align-content: start; margin: 0; padding: 6px; list-style: none; }
.tm-tiles li { min-width: 0; margin: 0; }
.tm-tiles.is-over { box-shadow: inset 0 0 0 4px var(--color-accent-5); }
.tm-tile { display: flex; flex-direction: column; justify-content: flex-start; width: 100%; height: 100%; padding: 6px; border: 0; background: var(--sheet-canary); color: var(--on-canary); font: var(--weight-bold) condensed 1rem/1.05 var(--font-display); text-align: left; overflow-wrap: break-word; cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; }
[data-side="black"] > .tm-tile { background: var(--sheet-pink); color: var(--on-pink); }
.tm-tile .diagram { flex: none; margin-bottom: 5px; }
@media (max-width: 480px) { .tm-tile { padding: 5px; font-size: 0.875rem; } }
.tm-tile .diagram-lines path { stroke-width: 12; }
.tm-tile:hover { text-decoration: underline; }
.tm-tile[aria-pressed="true"] { outline: 3px solid var(--color-accent-5); outline-offset: 0; }
.tm-ghost { position: fixed; z-index: 5; pointer-events: none; list-style: none; margin: 0; box-shadow: 0 0 0 3px var(--color-ink-9); }
.is-dragged { opacity: 0.35; }
.tm-verdict { margin: var(--space-5) 0 0; font: var(--weight-bold) condensed clamp(1.5rem, 1.2rem + 1.2vw, 2.125rem)/1.1 var(--font-display); }
.tm-gaps { margin: var(--space-2) 0 0; padding: 0; list-style: none; }
.tm-gaps:empty { display: none; }
.tm-compare { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); align-items: center; margin: var(--space-4) 0 0; }
.tm-tray { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-5); align-items: center; justify-content: space-between; margin: var(--space-7) 0 var(--space-3); }
.tm-tray h2 { margin: 0; }
#tm-rest { padding: 0; }
#tm-rest:empty::after { content: "Nothing left to rank."; grid-column: 1 / -1; }
.is-viewing :is(.tm-deal, .tm-tray, #tm-rest, .tm .tm-small) { display: none; }
.is-viewing .tm-tile { cursor: default; text-decoration: none; }
.is-viewing .tm { grid-template-columns: minmax(0, 1fr); }
@media (min-width: 1000px) { .tm-compare .switch--ratings { grid-template-columns: repeat(6, auto); } }
@media (min-width: 900px) {
  .tm-app:not(.is-viewing) .tm { grid-template-columns: 300px minmax(0, 1fr); }
  .tm-deal { position: sticky; top: var(--space-4); grid-template-columns: minmax(0, 1fr); padding: var(--space-4); }
  .tm-tiles { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  .tm-row { min-height: 112px; }
}
`;

function makerData(rows) {
  return {
    start: HEADER_BAND_DEFAULT,
    file: TIER_MAKER_FILE,
    bands: BANDS.map((band) => ({ band, at: atBand(band) })),
    openings: rows.map((r) => ({
      slug: r.slug,
      name: displayName(r.name).replace(/&rsquo;|&#39;/g, '’'),
      side: r.side,
      line: r.line.map((p) => p.uci),
      san: sanText(r.line),
      tiers: Object.fromEntries(BANDS.filter((band) => r.bands[band].score != null).map((band) => [band, tierFor(r.bands[band].edge)])),
    })),
  };
}

function renderTierMakerPage({ winRates, nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Tier list', href: TIER_LIST_FILE }, { label: 'Make your own', href: TIER_MAKER_FILE }];
  // The openings people play most come up first.
  const games = (r) => BANDS.reduce((n, band) => n + (r.bands[band].games || 0), 0);
  const rows = tieredRows(winRates).filter((r) => OPENING_CODES[r.slug]).sort((a, b) => games(b) - games(a));
  const first = rows[0];
  const tile = (r) => `<li data-slug="${escapeHtml(r.slug)}" data-side="${r.side}"><button type="button" class="tm-tile" aria-pressed="false">${thumbSvg(r)}${displayName(r.name)}</button></li>`;
  const app = first
    ? `<div class="tm-app">
      <div class="tm-shared" id="tm-shared" hidden><p>Someone sent you their tier list. Have a look, then make yours.</p><button type="button" class="action-link" id="tm-own">Make my own</button></div>
      <section class="tm" id="maker" aria-label="Your tier list">
        <div class="tm-deal" id="tm-deal" data-side="${first.side}">
          ${renderLineDiagram(first.line, { id: 'tm-diagram', flip: first.side === 'black', label: first.name })}
          <div><h2 id="tm-name">${displayName(first.name)}</h2><p id="tm-moves"></p></div>
          <div class="tm-letters" role="group" aria-label="Which tier?">${TIER_NAMES.map((t) => `<button type="button" data-put="${t}" aria-pressed="false">${t}</button>`).join('')}</div>
          <div class="tm-small"><button type="button" id="tm-skip">Skip it</button><button type="button" id="tm-off" hidden>Take it off</button><button type="button" id="tm-left" hidden>Move left</button><button type="button" id="tm-right" hidden>Move right</button><button type="button" id="tm-undo" hidden>Undo</button></div>
        </div>
        <div>
          <div class="tm-list" id="tm-list">${TIER_NAMES.map((t) => `<div class="tm-row"><h3><span class="sr-only">Tier </span>${t}</h3><ul class="tm-tiles" data-tier="${t}" aria-label="Tier ${t}"></ul></div>`).join('')}</div>
          <p class="tm-verdict" id="tm-verdict" aria-live="polite"></p>
          <ul class="tm-gaps" id="tm-gaps"></ul>
          <div class="tm-compare"><span id="tm-band-label">Your rating</span><div class="switch switch--ratings" role="group" aria-labelledby="tm-band-label">${BANDS.map((band) => `<button type="button" data-band="${escapeHtml(band)}" aria-pressed="${band === HEADER_BAND_DEFAULT}">${escapeHtml(bandLabel(band).replace('-', ' to '))}</button>`).join('')}</div></div>
          <div class="action-row"><button type="button" class="action-link action-link--primary" id="tm-save">Save the picture</button><button type="button" class="action-link" id="tm-share" hidden>Share it</button><button type="button" class="action-link" id="tm-copy">Copy the link</button></div>
          <div class="tm-small"><button type="button" id="tm-fill">Fill it from the win rates</button><button type="button" id="tm-clear">Start over</button></div>
        </div>
      </section>
      <div class="tm-tray"><h2>Not ranked yet</h2>
        <div class="switch" role="group" aria-label="Which openings">${[['both', 'Both colors'], ['white', sideName('white')], ['black', sideName('black')]].map(([key, label], i) => `<button type="button" data-show="${key}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>
      </div>
      <ul class="tm-tiles" id="tm-rest" aria-label="Not ranked yet">${rows.map(tile).join('')}</ul>
    </div>
    <p class="tm-nojs">This page needs JavaScript to work. The <a href="${TIER_LIST_FILE}">tier list by win rate</a> doesn&rsquo;t.</p>
    <script type="application/json" id="tm-data">${JSON.stringify(makerData(rows)).replace(/</g, '\\u003c')}</script>`
    : '<p>Not enough games in this build to list any opening yet.</p>';
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    ads: false,
    title: 'Chess Opening Tier List Maker: Rank Them Yourself',
    description: 'Rank chess openings from S to D, save your tier list as a picture or a link, and see how often Lichess win rates at your rating agree with you.',
    canonical: absoluteUrl(TIER_MAKER_FILE),
    jsonLd: breadcrumbJsonLd(crumbs),
    extraCss: MAKER_CSS,
    ogImage: socialImageUrl('chess-opening-tier-list-maker'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'tiers')}
  <main id="main-content">
    ${renderBreadcrumb(crumbs)}
    <h1 class="page-title">Make your own chess opening tier list</h1>
    <p class="subtitle">Give each opening a letter. When you&rsquo;re happy with it, save the picture or send the link, and see where the win rates disagree with you.</p>
    ${app}
    <h2>How it works</h2>
    <p>Pick a letter and the next opening comes up. Choose any opening on the list to move it, or drag it with a mouse. You can skip the ones you don&rsquo;t know, and only the ones you rank show up in the picture.</p>
    <p>Your list is saved in this browser. The link holds the whole list, so nothing gets uploaded. My own version is the <a href="${TIER_LIST_FILE}">tier list by win rate</a>.</p>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${emptyBoardHtml()}
  <script src="tier-maker.js" defer></script>
</div>
</body>
</html>
`;
}

module.exports = { MAKER_CSS, renderTierMakerPage };
