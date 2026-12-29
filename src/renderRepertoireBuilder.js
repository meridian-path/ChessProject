'use strict';

/**
 * repertoire-builder.html: a board you can play on at once, what people at your
 * rating play in each position, and the repertoire you're making from it. This
 * file writes the page; src/browser/repertoireBuilder.client.js runs it.
 * Without scripts you get the starting position, what the tool does and where
 * its numbers come from.
 */

const fs = require('fs');
const path = require('path');
const { DEFAULT_BAND, RATING_BAND_KEYS, bandLabel } = require('./ratingBands');
const { escapeHtml, renderDocumentHead, renderHeader, renderFooter } = require('./render');
const { absoluteUrl, pageTitle, longDate } = require('./site');
const { breadcrumbJsonLd, jsonLdScript } = require('./structuredData');
const { spriteDefsHtml, renderBoardDiagram, pieceAttributionHtml } = require('./boardSvg');
const { applyUciMoves, START_BOARD } = require('./chessPosition');
const { SWITCH_CSS } = require('./ratingSwitch');
const { OPENINGS } = require('./openings');

const IS_PLACEHOLDER = false;

const CANONICAL_FILE = 'repertoire-builder.html';

/** What data/rep holds, for the sentence on where the numbers come from. Null if it isn't there. */
function readManifestSummary() {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'rep', 'manifest.json'), 'utf8'));
    return {
      positions: manifest.bands.reduce((sum, b) => sum + (b.positions || 0), 0),
      ratings: manifest.bands.length,
      retrieved: manifest.retrieved,
    };
  } catch (err) {
    return null;
  }
}

const BUILDER_CSS = `
${SWITCH_CSS}
.switch { --sheet: var(--color-bg); --on-sheet: var(--color-text); }
html:not(.js) .rb-controls, html:not(.js) .rb-side, html:not(.js) .rb-board-buttons, html:not(.js) .rb-below, #rb-workspace [hidden] { display: none; }
main > .rb-head.sheet { padding-block: var(--space-4) var(--space-5); }
main .rb-head .subtitle { margin-top: var(--space-2); }
main > #rb-workspace { margin-top: 0; }
.rb-controls { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); align-items: end; margin: var(--space-4) 0; }
.rb-controls .switch button { min-height: 41px; }
.rb-control { display: grid; gap: 2px; font: var(--type-label); }
.rb-control select, .rb-control input[type="text"], .rb-load textarea, .rb-load select {
  min-height: 44px; font: inherit; font-size: 1rem; padding: 0 var(--space-3); border: 1.5px solid var(--color-text);
  border-radius: 0; background: var(--color-bg); color: var(--color-text); max-width: 100%;
}
.rb-notice { margin: 0 0 var(--space-4); padding: var(--space-3) 0; border-block: 2px solid var(--color-text); }
.rb-notice p { margin: 0 0 var(--space-2); }
.rb-buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.rb-button {
  min-height: 44px; padding: 0 var(--space-3); border: 1.5px solid var(--color-text); border-radius: 0; background: none; color: inherit;
  font: var(--weight-medium) var(--text-sm)/1.2 var(--font-sans); cursor: pointer;
}
.rb-button:hover { box-shadow: inset 0 0 0 1.5px currentColor; }
.rb-button:disabled { opacity: 0.4; box-shadow: none; cursor: default; }
.rb-link { min-height: 32px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; text-decoration: underline; text-underline-offset: 0.2em; cursor: pointer; }

.rb-board-col { min-width: 0; }
.rb-board-col .board, #rb-board { width: 100%; }
#rb-board { aspect-ratio: 1; }
.rb-board-buttons { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: var(--space-2); }
.rb-board-buttons .rb-button { padding: 0 var(--space-1); margin-left: -1.5px; }
.rb-board-buttons .rb-button:first-child { margin-left: 0; }
.rb-note { margin: var(--space-2) 0 0; font-size: var(--text-sm); }
.rb-note:empty { display: none; }
.rb-note[data-state="error"], .rb-saved[data-state="error"] { color: var(--color-loss-text); font-weight: var(--weight-bold); }

.rb-where { display: flex; flex-wrap: wrap; gap: 0 var(--space-3); align-items: baseline; }
.rb-name { margin: 0; font-weight: var(--weight-bold); }
.rb-line { font-size: var(--text-sm); }
.rb-line button { min-width: 24px; min-height: 28px; padding: 0 2px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.rb-line button:hover { text-decoration: underline; text-underline-offset: 0.2em; }
.rb-line button[aria-current] { font-weight: var(--weight-bold); }
.rb-num { color: var(--color-muted); font-weight: var(--weight-regular); }
.rb-starters { margin: 0 0 var(--space-4); }
.rb-starters p { margin: 0 0 var(--space-2); }
.rb-starters .rb-button { display: inline-flex; align-items: center; text-decoration: none; }
.rb-side h2, .rb-tree-panel h2, .rb-below h2 { margin: 0; font: var(--type-section); }
.rb-side #rb-turn { margin-top: var(--space-2); }
.rb-about { margin: var(--space-1) 0 var(--space-2); }
.rb-about p { margin: 0; }
.rb-about strong { white-space: nowrap; }

.rb-moves { min-width: 0; font-size: 1rem; }
.rb-moves th { font-size: var(--text-xs); vertical-align: bottom; white-space: nowrap; }
.rb-moves :is(th, td) { padding: var(--space-1) var(--space-2); }
.rb-moves :is(th, td):first-child { padding-left: 0; }
.rb-moves tbody tr { cursor: pointer; }
/* A finger leaves the row it tapped looking picked, and by then it's another move's row. */
@media (hover: none) { .rb-moves tbody tr:not(.is-yours):hover td { background: none; } }
@media (hover: hover) { .rb-move:not([aria-current]):hover { background: var(--color-hover); } }
.rb-moves tbody tr.is-yours { box-shadow: inset 4px 0 0 var(--color-text); }
.rb-moves tbody tr.is-yours td:first-child { padding-left: var(--space-3); }
.rb-moves tbody + tbody { border-top: 2px solid var(--color-text); }
.rb-moves .rb-pick { min-width: 44px; min-height: 40px; padding: 0; border: 0; background: none; color: inherit; font: var(--weight-bold) 1.125rem/1 var(--font-sans); text-align: left; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; cursor: pointer; }
.rb-moves small { display: block; color: var(--color-muted); font-size: var(--text-xs); line-height: 1.2; }
.rb-tag { display: inline-block; padding: 3px 6px; background: var(--color-text); color: var(--color-bg); font: var(--weight-bold) var(--text-xs)/1 var(--font-sans); white-space: nowrap; }
.rb-tag--yours { background: none; color: inherit; box-shadow: inset 0 0 0 1.5px currentColor; }
.rb-source { margin: var(--space-2) 0 0; color: var(--color-muted); font-size: var(--text-xs); }
#rb-moves[inert] { opacity: 0.5; }

.rb-tree-head { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); align-items: center; justify-content: space-between; }
.rb-saved { margin: var(--space-1) 0 0; color: var(--color-muted); font-size: var(--text-sm); }
.rb-tree { margin: var(--space-3) 0 0; }
.rb-tree, .rb-tree ul { list-style: none; padding: 0; }
.rb-tree ul { margin: 0; padding-left: var(--space-4); border-left: 1px solid var(--color-border-strong); }
main .rb-tree li { max-width: none; margin: 0; }
.rb-move { min-height: 32px; padding: 2px 5px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.rb-move[aria-current="true"] { background: var(--color-text); color: var(--color-bg); }
.rb-move[aria-current="true"] .rb-num { color: inherit; }
.rb-todo { color: var(--color-muted); font-size: var(--text-sm); font-style: italic; }
.rb-below { display: grid; gap: var(--space-6) var(--space-8); margin-top: var(--space-6); padding-top: var(--space-5); border-top: 2px solid var(--color-text); }
.rb-below p { margin: var(--space-2) 0 var(--space-3); }
.rb-load { display: grid; gap: var(--space-3); margin-top: var(--space-4); }
.rb-load textarea { width: 100%; box-sizing: border-box; padding: var(--space-2) var(--space-3); }
.rb-load fieldset { margin: 0; padding: 0; border: 0; }
.rb-load legend { padding: 0; font: var(--type-label); }
.rb-load fieldset label { display: inline-flex; gap: var(--space-2); align-items: center; min-height: 44px; margin-right: var(--space-5); }
.rb-load p { margin: 0; }
@media (min-width: 768px) {
  .rb-layout { display: grid; grid-template-columns: minmax(0, 480px) minmax(0, 1fr); gap: var(--space-5) var(--space-7); align-items: start; }
  .rb-tree-panel { grid-column: 1 / -1; padding-top: var(--space-4); border-top: 2px solid var(--color-text); }
  .rb-below { grid-template-columns: 1fr 1fr; }
}
/* On a phone the board stays put while the moves scroll under it, and it's
   small enough to leave room for them. */
@media (max-width: 767px) {
  .rb-controls { justify-content: space-between; gap: var(--space-2) var(--space-3); margin: var(--space-3) 0; }
  .rb-controls .switch { width: auto; }
  .rb-controls .switch button { padding: 0 var(--space-3); }
  .rb-control--pick { width: 100%; }
  .rb-control--pick select { width: 100%; }
  .rb-side { padding-top: var(--space-1); }
  .rb-side h2 { font: var(--type-subsection); }
  .rb-about { font-size: var(--text-sm); }
  .rb-tree-panel { margin-top: var(--space-5); padding-top: var(--space-4); border-top: 2px solid var(--color-text); }
  #rb-board { width: min(100%, 44svh); margin-inline: auto; }
}
@media (max-width: 350px) { .rb-moves th { white-space: normal; } .rb-moves :is(th, td) { padding-inline: var(--space-1); } }
@media (max-width: 767px) and (min-height: 560px) {
  .rb-board-col { position: sticky; top: 0; z-index: 2; margin-inline: calc(-1 * var(--gutter)); padding: var(--space-1) var(--gutter); background: var(--color-bg); }
}
`;

/** A link to this page with an opening's moves in it, the same kind other pages use. */
function starterLink({ name, side, line }) {
  return `<a class="rb-button" data-side="${side}" href="#moves=${line.map((p) => p.uci).join(',')}&amp;color=${side}&amp;name=${encodeURIComponent(name)}">${escapeHtml(name)}</a>`;
}

/**
 * @param {{nav: object, legalLinks: object}} opts
 * @returns {string} the full document.
 */
function renderRepertoireBuilderPage({ nav, legalLinks }) {
  const title = pageTitle('Build and export your opening repertoire');
  const description = 'Build a chess opening repertoire move by move. See what players at your rating play in each position and how it scores, then export it as a PGN. Free, with no account.';
  const canonical = absoluteUrl(CANONICAL_FILE);
  const jsonLd = [
    breadcrumbJsonLd([{ label: 'Home', href: nav.home }, { label: 'Repertoire builder' }]),
    jsonLdScript({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Repertoire Builder',
      applicationCategory: 'GameApplication',
      operatingSystem: 'Any (web browser)',
      url: canonical,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    }),
  ].join('\n  ');

  const ratings = RATING_BAND_KEYS
    .map((band) => `<option value="${escapeHtml(band)}"${band === DEFAULT_BAND ? ' selected' : ''}>${escapeHtml(bandLabel(band))}</option>`)
    .join('');
  const data = readManifestSummary();
  const source = data
    ? `They come from blitz games on Lichess, counted on ${longDate(data.retrieved)}: ${data.positions.toLocaleString('en-US')} positions over ${data.ratings} ratings, up to move 8.`
    : 'They come from blitz games on Lichess, split by rating.';

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ ads: false, title, description, canonical, ogType: 'website', jsonLd, extraCss: BUILDER_CSS })}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'builder', { sheet: 'canary' })}
  ${spriteDefsHtml()}
  <main id="main-content">
    <section class="sheet sheet--canary rb-head">
      <h1 class="page-title">Repertoire builder</h1>
      <p class="subtitle">Play a first move and see how people at your rating answer it.</p>
    </section>

    <section id="rb-workspace" aria-label="Your repertoire">
      <noscript><p>You need JavaScript to build a repertoire here.</p></noscript>
      <div class="rb-controls">
        <div class="rb-control"><span id="rb-side-label">You play</span>
          <div class="switch" id="rb-side-switch" role="group" aria-labelledby="rb-side-label"><button type="button" data-side="white" aria-pressed="true">White</button><button type="button" data-side="black" aria-pressed="false">Black</button></div>
        </div>
        <label class="rb-control">Rating<select id="rb-rating">${ratings}</select></label>
        <label class="rb-control rb-control--pick" id="rb-picker" hidden>Repertoire<select id="rb-current"></select></label>
      </div>
      <div class="rb-notice" id="rb-notice" role="status" hidden></div>

      <div class="rb-layout" id="rb-layout">
        <div class="rb-board-col">
          <div id="rb-board">${renderBoardDiagram(applyUciMoves(START_BOARD, []), { label: 'The starting position' })}</div>
          <div class="rb-board-buttons">
            <button type="button" class="rb-button" id="rb-back-btn" disabled>Back</button>
            <button type="button" class="rb-button" id="rb-reset-btn" disabled>Start</button>
            <button type="button" class="rb-button" id="rb-undo-btn" disabled>Undo</button>
            <button type="button" class="rb-button" id="rb-flip-btn">Flip</button>
          </div>
          <p class="rb-note" id="rb-note" role="status"></p>
        </div>

        <div class="rb-side">
          <div class="rb-starters" id="rb-starters">
            <p>Or start from an opening:</p>
            <div class="rb-buttons">${OPENINGS.map(starterLink).join('')}</div>
          </div>
          <div class="rb-where" id="rb-where" hidden>
            <p class="rb-name" id="rb-opening-name"></p>
            <div class="rb-line" id="rb-line" role="group" aria-label="The moves so far"></div>
          </div>
          <h2 id="rb-turn">Your first move</h2>
          <div class="rb-about" id="rb-about"><p>Pick the move you want to play.</p></div>
          <div id="rb-moves"><p>Loading the moves&hellip;</p></div>
        </div>

        <div class="rb-tree-panel" id="rb-tree-panel" hidden>
          <div class="rb-tree-head">
            <div>
              <h2 id="rb-current-name">My repertoire</h2>
              <p class="rb-saved" id="rb-saved" role="status"></p>
            </div>
            <a class="action-link action-link--primary" id="rb-practice-link" href="drill.html">Practice these moves</a>
          </div>
          <ul class="rb-tree" id="rb-tree" aria-label="Moves in this repertoire"></ul>
          <button type="button" class="rb-link" id="rb-remove-btn" hidden></button>
        </div>
      </div>

      <div class="rb-below">
        <section>
          <h2>Keep a copy</h2>
          <p>Your repertoires stay in this browser. Nothing is sent to me, so I can&rsquo;t get them back for you. Safari deletes what a site has stored after about a week without a visit. Save a PGN, and you can load it back in here or open it in Lichess.</p>
          <p><a href="keep.html">Move everything to another device</a></p>
          <div class="rb-buttons">
            <button type="button" class="rb-button" id="rb-export-btn" disabled>Save as PGN</button>
            <button type="button" class="rb-button" id="rb-copy-btn" disabled>Copy the PGN</button>
            <button type="button" class="rb-button" id="rb-load-btn" aria-expanded="false" aria-controls="rb-load">Load a PGN</button>
          </div>
          <div class="rb-load" id="rb-load" hidden>
            <label class="rb-control">Paste it here, variations and all<textarea id="rb-load-text" rows="5" spellcheck="false"></textarea></label>
            <label class="rb-control">Or choose a file<input type="file" id="rb-load-file" accept=".pgn,.json,application/json,text/plain"></label>
            <div class="rb-buttons"><button type="button" class="rb-button" id="rb-load-read">Read it</button></div>
            <p id="rb-load-status" class="rb-note" role="status"></p>
            <div class="rb-load" id="rb-load-confirm" hidden>
              <label class="rb-control">Put it in<select id="rb-load-into"></select></label>
              <label class="rb-control" id="rb-load-name-row">Name<input type="text" id="rb-load-name" maxlength="80" autocomplete="off"></label>
              <fieldset id="rb-load-side-row"><legend>You play</legend><label><input type="radio" name="rb-load-side" value="white" checked> White</label><label><input type="radio" name="rb-load-side" value="black"> Black</label></fieldset>
              <div class="rb-buttons"><button type="button" class="rb-button" id="rb-load-confirm-btn">Load it</button><button type="button" class="rb-button" id="rb-load-cancel">Cancel</button></div>
            </div>
          </div>
        </section>
        <section>
          <h2>This repertoire</h2>
          <p><label class="rb-control">Name<input type="text" id="rb-name-input" maxlength="80" autocomplete="off" value="My repertoire"></label></p>
          <div class="rb-buttons">
            <button type="button" class="rb-button" id="rb-new-btn">Start a new one</button>
            <button type="button" class="rb-button" id="rb-delete-btn" disabled>Delete it</button>
          </div>
        </section>
      </div>
    </section>

    <section>
      <h2>Where the numbers come from</h2>
      <p>${source} Pick the rating closest to yours on Lichess, because the replies change a lot from one level to the next.</p>
    </section>
  </main>
  ${renderFooter(`Counted from games on <a href="https://lichess.org" rel="noopener noreferrer">Lichess</a>. ${pieceAttributionHtml()}`, legalLinks)}
</div>
<script src="repertoire-builder.js" defer></script>
</body>
</html>
`;
}

module.exports = { renderRepertoireBuilderPage, IS_PLACEHOLDER };
