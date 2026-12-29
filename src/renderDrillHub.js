'use strict';

/**
 * The practice pages: /drill.html, where you pick an opening and play it
 * (src/browser/drill.client.js runs it), and /drill-reference.html, the same
 * lines written out. Every opening is in the HTML, so the list works before
 * the script loads and the script only fills in progress.
 */

const { bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, renderDocumentHead, renderHeader, renderFooter, renderPageHead, HEADER_BAND_DEFAULT } = require('./render');
const { renderBreadcrumb } = require('./renderContent');
const { thumbSvg, emptyBoardHtml } = require('./renderTierList');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { MOVE_BOARD_CSS } = require('./moveBoardCss');
const { SWITCH_CSS } = require('./ratingSwitch');
const { absoluteUrl, pageTitle, playedText } = require('./site');
const { breadcrumbJsonLd, jsonLdScript } = require('./structuredData');
const { nearestBand } = require('./drillDeck');
const { moveText } = require('./drillLogic');
const { Chess } = require('chess.js');

const PRACTICE_CSS = `${SWITCH_CSS}
${MOVE_BOARD_CSS}
[hidden] { display: none !important; }
.practice-find { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-5); align-items: end; margin: var(--space-5) 0; --sheet: var(--color-bg); --on-sheet: var(--color-text); }
.practice-find label { display: grid; gap: var(--space-1); flex: 0 1 20rem; font-size: var(--text-sm); }
:is(.practice-find, .practice-type) input { min-height: 44px; padding: 0 var(--space-3); border: 1.5px solid currentColor; border-radius: 0; background: var(--color-bg); color: var(--color-text); font: inherit; font-size: 1rem; }
.practice-find input { width: 100%; }
html:not(.js) .practice-find { display: none; }
.practice-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(44%, 150px), 1fr)); gap: var(--space-5) var(--space-4); margin: var(--space-4) 0 var(--space-6); padding: 0; list-style: none; }
.practice-list li { min-width: 0; margin: 0; }
.practice-pick { display: block; color: inherit; text-decoration: none; overflow-wrap: break-word; }
.practice-pick .diagram { transition: transform 160ms cubic-bezier(0.2, 0.7, 0.2, 1); }
.practice-pick .diagram-lines path { stroke-width: 11; }
.practice-pick:hover .diagram { transform: translateY(-4px); }
.practice-pick:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.practice-pick b { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.375rem/1.05 var(--font-display); }
.practice-pick span { font-size: var(--text-sm); }
@media (prefers-reduced-motion: reduce) { .practice-pick .diagram { transition: none; } }
.practice-due { margin: var(--space-4) 0 0; display: grid; gap: var(--space-3); }
.practice-due p { margin: 0; }
.practice-top { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); align-items: baseline; justify-content: space-between; margin: 0 0 var(--space-3); }
.practice-top p { margin: 0; }
.practice-name { margin: 0; font: var(--type-body); font-weight: var(--weight-bold); letter-spacing: normal; }
.practice-bar { height: 6px; border: 1.5px solid currentColor; margin: 0 0 var(--space-4); }
.practice-bar i { display: block; height: 100%; background: currentColor; transition: width 200ms; }
.practice-play { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); align-items: start; }
.practice-table { width: 100%; max-width: 560px; }
.practice-board { aspect-ratio: 1; }
.practice-tools { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.5px; margin-top: var(--space-3); border: 1.5px solid currentColor; background: currentColor; }
.practice-tools button { min-height: 48px; margin: 0; padding: 0 var(--space-1); border: 0; border-radius: 0; background: var(--sheet); color: var(--on-sheet); font: var(--weight-medium) var(--text-sm)/1.1 var(--font-sans); cursor: pointer; }
.practice-tools button:hover:not(:disabled) { text-decoration: underline; text-underline-offset: 0.3em; }
.practice-tools button:disabled { color: color-mix(in srgb, var(--on-sheet) 55%, var(--sheet)); cursor: default; }
.practice-side { display: contents; }
.practice-side > * { margin: 0; }
.practice-ask { order: -1; }
.practice-ask h2 { margin: 0 0 var(--space-1); font: var(--type-section-lead); font-size: clamp(1.75rem, 1.3rem + 2vw, 3rem); line-height: 1; }
.practice-ask h2:focus { outline: none; }
.practice-ask p { margin: 0; min-height: 3.2em; }
@media (min-width: 900px) { .practice-ask p { min-height: 0; } }
.practice-said { min-height: 7rem; }
.practice-said p { margin: 0 0 var(--space-3); }
.practice-said b:first-child { display: block; font: var(--weight-bold) condensed 2rem/1 var(--font-display); margin-bottom: var(--space-1); }
.practice-type { display: flex; gap: var(--space-2); align-items: end; }
.practice-type label { font-size: var(--text-sm); display: grid; gap: var(--space-1); }
.practice-type input { width: 9rem; }
.practice-moves table { width: 100%; min-width: 0; border-collapse: collapse; }
.practice-moves caption { text-align: left; font-weight: var(--weight-bold); padding-bottom: var(--space-2); }
.practice-moves :is(th, td) { padding: var(--space-1) var(--space-3) var(--space-1) 0; text-align: left; border-bottom: 1px solid currentColor; font-variant-numeric: tabular-nums; background: none; color: inherit; }
.practice-moves tr.is-answer > * { font-weight: var(--weight-bold); }
@media (min-width: 800px) {
  .practice-play { grid-template-columns: minmax(0, min(560px, calc(100vh - 220px))) minmax(0, 1fr); gap: var(--space-8); }
  .practice-side { display: grid; gap: var(--space-5); }
}
.practice-score { font: var(--weight-bold) condensed clamp(5rem, 3rem + 12vw, 11rem)/0.85 var(--font-display); margin: var(--space-4) 0; }
.practice-missed { list-style: none; margin: var(--space-5) 0 0; padding: 0; border-top: 2px solid currentColor; }
main .practice-missed li { max-width: none; display: flex; flex-wrap: wrap; gap: 0 var(--space-4); justify-content: space-between; padding: var(--space-3) 0; border-bottom: 1px solid currentColor; }
.practice-link { border: 0; padding: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; min-height: 0; }
`;

const SIDES = [
  { side: 'white', other: 'Black', heading: 'Play as White' },
  { side: 'black', other: 'White', heading: 'Play as Black' },
];

function countAt(deck, band) {
  const cards = deck.bands[nearestBand(deck.bands, band)];
  return cards ? cards.length : 0;
}

function tile(deck) {
  const line = deck.line.map((uci) => ({ uci }));
  return `<li data-slug="${escapeHtml(deck.slug)}"><a class="practice-pick" href="#opening=${escapeHtml(deck.slug)}">${thumbSvg({ side: deck.side, line })}<b>${displayName(deck.name)}</b> <span>${countAt(deck, HEADER_BAND_DEFAULT)} positions</span></a></li>`;
}

function sideHtml({ side, other, heading }, decks) {
  const list = (against) => `<ul class="practice-list">${decks.filter((d) => d.side === side && d.against === against).map(tile).join('')}</ul>`;
  return `<section data-side="${side}">
        <h2>${heading}</h2>
        ${list(false)}
        <h3>When ${other} picks the opening</h3>
        ${list(true)}
      </section>`;
}

function renderDrillHubPage({ nav, legalLinks, decks = [] }) {
  const canonical = absoluteUrl('drill.html');
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Practice' }];
  const jsonLd = [breadcrumbJsonLd(crumbs), jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Chess Opening Practice',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Any (web browser)',
    url: canonical,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  })].join('\n  ');
  const data = Object.fromEntries(decks.map((d) => [d.slug, Object.fromEntries(Object.entries(d.bands).map(([band, cards]) => [band, cards.length]))]));

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    ads: false,
    title: pageTitle('Chess Opening Practice, by Rating'),
    description: 'Play a chess opening against the moves people use at your rating. Take back a wrong move, get a hint or start over. Free, with no account.',
    canonical,
    ogType: 'website',
    jsonLd,
    extraCss: PRACTICE_CSS,
  })}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'drill', { sheet: 'canary' })}
  ${spriteDefsHtml()}
  <main id="main-content">
    <section class="sheet sheet--canary" id="practice">
      <div id="practice-intro">
        ${renderPageHead({
    breadcrumb: renderBreadcrumb(crumbs),
    title: 'Practice an opening',
    subtitle: 'Pick one and I&rsquo;ll play the other side, with the moves people use at your rating. If you get one wrong, take it back and try again.',
  })}
        <div class="practice-due" id="practice-due" hidden></div>
      </div>
      <div id="practice-session" hidden></div>
    </section>

    <div id="practice-hub">
      <noscript><p>You need JavaScript to play these. You can still <a href="drill-reference.html">read every line</a>.</p></noscript>
      <div class="practice-find">
        <label>Find an opening<input type="search" id="practice-search" autocomplete="off"></label>
        <div class="switch" role="group" aria-label="Color" id="practice-color">
          <button type="button" data-color="all" aria-pressed="true">Both colors</button><button type="button" data-color="white" aria-pressed="false">White</button><button type="button" data-color="black" aria-pressed="false">Black</button>
        </div>
      </div>
      <p id="practice-none" role="status" hidden></p>
      ${emptyBoardHtml()}
      ${SIDES.map((s) => sideHtml(s, decks)).join('\n      ')}

      <section id="practice-own">
        <h2>Practice your own openings</h2>
        <div id="practice-mine"><p>Build a set of moves in the <a href="repertoire-builder.html">repertoire builder</a> and it shows up here to practice.</p></div>
        <div id="practice-report"><p><a href="opening-report.html">Check your own games</a> and I&rsquo;ll put the openings you see most here.</p></div>
      </section>

      <h2>Where the moves come from</h2>
      <p>The numbers come from blitz games on Lichess${playedText() ? `, played ${playedText()}` : ''}. The other side plays the most common replies. Your answer is the move that scored best out of the ones people play often, and if another common move does just as well, that counts too.</p>
      <p>You see a position again the next day if you missed it. If you knew it, the wait gets longer each time. All of this is only saved in this browser, so <a href="keep.html">keep a copy</a> if you&rsquo;d hate to lose it. <span id="practice-clear"></span></p>
      <div class="action-row"><a class="action-link" href="drill-reference.html">Read every line</a><a class="action-link" href="opening-principles-by-win-rate.html">Do the opening rules hold up?</a><a class="action-link" href="daily.html">Play the daily five</a></div>
    </div>
    <script type="application/json" id="practice-data">${JSON.stringify(data)}</script>
    <script src="drill-hub.js" defer></script>
  </main>
  ${renderFooter(`Counted from the <a href="https://database.lichess.org/" rel="noopener noreferrer">Lichess game database</a>. ${pieceAttributionHtml()}`, legalLinks)}
</div>
</body>
</html>
`;
}

/** "3. Bc4 h6", from the start of the game. */
function playText(play) {
  const chess = new Chess();
  return moveText(play.map((uci) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san));
}

function referenceSection(deck) {
  const band = nearestBand(deck.bands, HEADER_BAND_DEFAULT);
  const rows = deck.bands[band].filter((c) => c.kind === 'reply').map((c) => {
    const best = c.moves.find((m) => m.uci === c.answerUci);
    return `<tr><td>${escapeHtml(playText(c.play))}</td><td><b>${escapeHtml(c.answerSan)}</b></td><td>${(best.score * 100).toFixed(1)}%</td><td>${best.games.toLocaleString('en-US')}</td></tr>`;
  }).join('');
  return `<h2 id="${escapeHtml(deck.slug)}">${displayName(deck.name)}</h2>
    <p>You play ${deck.side === 'white' ? 'White' : 'Black'}. Games from ${escapeHtml(bandLabel(band))}. <a href="drill.html#opening=${escapeHtml(deck.slug)}">Practice it</a></p>
    <section class="table-scroll" tabindex="0" aria-label="${escapeHtml(deck.name)}"><table><thead><tr><th scope="col">Moves so far</th><th scope="col">Play</th><th scope="col">Score</th><th scope="col">Games</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function renderDrillReferencePage({ nav, legalLinks, decks = [] }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Practice', href: 'drill.html' }, { label: 'Every line' }];
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: pageTitle('Every Practice Line, Written Out'),
    description: 'Every line from the opening practice, written out: the moves so far, what to play next, how it scores and how many games it comes from.',
    canonical: absoluteUrl('drill-reference.html'),
    ogType: 'website',
    jsonLd: breadcrumbJsonLd(crumbs),
  })}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'drill')}
  <main id="main-content">
    ${renderPageHead({
    breadcrumb: renderBreadcrumb(crumbs),
    title: 'Every practice line',
    subtitle: `These are the answers, so <a href="drill.html">practice first</a> if you don&rsquo;t want them given away. They come from games at ${HEADER_BAND_DEFAULT}, or the nearest rating with enough games. The practice page has the other ratings too.`,
  })}
    ${decks.length > 0 ? decks.map(referenceSection).join('\n    ') : '<p>There aren&rsquo;t any lines to show yet.</p>'}
  </main>
  ${renderFooter('Counted from the <a href="https://database.lichess.org/" rel="noopener noreferrer">Lichess game database</a>.', legalLinks)}
</div>
</body>
</html>
`;
}

module.exports = { renderDrillHubPage, renderDrillReferencePage };
