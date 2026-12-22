'use strict';

/**
 * The first screen of every opening page: the name, the moves, the score at
 * each rating in large type, and the board those moves lead to with their
 * paths drawn on it. Canary for a White opening, pink for a Black one.
 */

const { escapeHtml, formatPct, sideName } = require('./render');
const { renderLineDiagram } = require('./lineDiagram');
const { sanText } = require('./winRates');

const OPENING_HERO_CSS = `
.opening-hero { display: grid; gap: var(--space-6) var(--space-8); align-items: start; }
.opening-hero > * { min-width: 0; }
.title-note { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.5rem/1.1 var(--font-display); letter-spacing: 0; }
.hero-moves { margin: var(--space-4) 0 0; font-size: var(--text-lg); }
.score-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: var(--space-5) 0 0; border-top: 2px solid currentColor; border-bottom: 2px solid currentColor; }
.score-row > div { padding: var(--space-2) var(--space-2) var(--space-3); border-left: 1px solid currentColor; }
.score-row > div:first-child { border-left: 0; padding-left: 0; }
.score-row dt { font-size: var(--text-sm); white-space: nowrap; }
.score-row dd { margin: var(--space-1) 0 0; font: var(--weight-bold) condensed clamp(1.75rem, 1.1rem + 2.6vw, 3.25rem)/1 var(--font-display); font-variant-numeric: tabular-nums; }
.score-row dd.is-short { font-size: 1.125rem; line-height: 1.2; }
.opening-hero .footnote { margin: var(--space-2) 0 0; }
.hero-figure { margin: 0; }
.hero-figure figcaption { color: inherit; font-size: var(--text-base); display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); align-items: center; margin-top: var(--space-3); }
.embed-code { width: 100%; min-height: 7.5rem; margin: var(--space-3) 0; padding: var(--space-3); border: 1.5px solid var(--color-border-strong); background: var(--color-bg); color: inherit; font: var(--text-sm)/1.5 var(--font-mono); resize: vertical; }
@media (min-width: 900px) {
  .opening-hero { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); }
}
@media (max-width: 420px) {
  .score-row { display: flex; flex-wrap: wrap; }
  .score-row > div { flex: 1 1 0; min-width: max-content; }
  .score-row dt { font-size: 0.75rem; }
  .score-row > div { padding-inline: 6px; }
}
`;

function scoreRowHtml(bands, side) {
  const cells = bands.map((b) => (b.enoughData && b.scoreForSide != null
    ? `<div><dt>${escapeHtml(b.band)}</dt><dd>${formatPct(b.scoreForSide)}%</dd></div>`
    : `<div><dt>${escapeHtml(b.band)}</dt><dd class="is-short">Too few games</dd></div>`)).join('');
  return bands.length > 0
    ? `<dl class="score-row">${cells}</dl>
        <p class="footnote">Score for ${sideName(side)} by rating. A win counts as 1, a draw as half.</p>`
    : '';
}

/**
 * @param {object} opts
 * @param {string} opts.titleHtml already-escaped name
 * @param {string} opts.titleNote the second line of the heading
 * @param {string} [opts.breadcrumb]
 * @param {Array<{uci,san}>} opts.line
 * @param {string} opts.side
 * @param {string} opts.plainName for the board's text alternative
 * @param {Array} [opts.bands]
 * @param {string} [opts.introHtml] one or two paragraphs
 * @param {string} [opts.actionsHtml]
 * @param {string} [opts.captionHtml]
 */
function renderOpeningHero({ titleHtml, titleNote, breadcrumb = '', line, side, plainName, bands = [], introHtml = '', actionsHtml = '', captionHtml = '' }) {
  const moves = sanText(line);
  const parts = [
    breadcrumb,
    `<h1 class="page-title">${titleHtml} <span class="title-note">${titleNote}</span></h1>`,
    `<p class="hero-moves">${escapeHtml(moves)}, played by ${sideName(side)}</p>`,
    scoreRowHtml(bands, side),
    introHtml,
    actionsHtml ? `<div class="action-row">${actionsHtml}</div>` : '',
  ].filter(Boolean).join('\n        ');
  return `<section class="sheet sheet--${side === 'white' ? 'canary' : 'pink'}">
    <div class="opening-hero">
      <div>
        ${parts}
      </div>
      <figure class="hero-figure">
        ${renderLineDiagram(line, { id: 'line-diagram', flip: side === 'black', label: `${plainName}: position after ${moves}` })}
        <figcaption><button type="button" class="action-link" data-play="line-diagram" hidden>Play the moves</button>${captionHtml}</figcaption>
      </figure>
    </div>
    </section>`;
}

module.exports = { OPENING_HERO_CSS, renderOpeningHero };
