'use strict';

/**
 * The pieces the "best openings" guides share: the board with its moves and a
 * Practice it button, and the ranked list. The rows and the look are the ones
 * openings.html uses, so an opening has one score wherever it's listed.
 */

const { bandLabel } = require('../ratingBands');
const { escapeHtml, displayName, formatPct, sideName } = require('../render');
const { openingMarkSvg } = require('../openingMark');
const { renderLineDiagram } = require('../lineDiagram');
const { OPENINGS_CSS } = require('../renderOpenings');
const { FIRST_MOVES, rankedRows, sanText, withThe } = require('../winRates');

const PICKS_CSS = `${OPENINGS_CSS}
.prose--wide { max-width: none; }
.pick-board { margin: 0; }
.pick-board figcaption { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); align-items: center; margin-top: var(--space-3); color: inherit; font-size: var(--text-base); }
.pick-board .diagram-lines path { stroke-width: 9; }
.rank-table .rank-margin { display: block; font: var(--type-compact); color: var(--color-muted); }
.rank-table .rank-practice { width: 1%; text-align: right; }
.rank-practice .action-link { min-height: 44px; padding: var(--space-1) var(--space-3); font-size: var(--text-sm); border: 1.5px solid currentColor; }
@media (max-width: 640px) { .rank-table--practice .rank-wins { display: none; } .rank-table--practice td, .rank-table--practice th { padding-inline: var(--space-2); } }
`;

function linkTo(row, text = withThe(row.name)) {
  return `<a href="${escapeHtml(row.href)}">${displayName(text)}</a>`;
}

/** Practice for one opening, set to the page's rating. Null when it has no deck. */
function practiceHref(drillPages, row, band) {
  const page = drillPages[row.slug];
  if (!page) return null;
  return page.includes('#') ? `${page}&band=${encodeURIComponent(band)}` : page;
}

/** The opening's board, with its moves under it and a button that plays them. */
function pickBoard(row) {
  const moves = sanText(row.line);
  const id = `board-${row.slug}`;
  return `<figure class="pick-board">
          ${renderLineDiagram(row.line, { id, flip: row.side === 'black', label: `${row.name}: position after ${moves}` })}
          <figcaption><span>${escapeHtml(moves)}</span><button type="button" class="action-link" data-play="${escapeHtml(id)}" hidden>Play the moves</button></figcaption>
        </figure>`;
}

function pickActions(row, band, drillPages) {
  const practice = practiceHref(drillPages, row, band);
  return `<div class="action-row">${practice ? `<a class="action-link action-link--primary" href="${escapeHtml(practice)}">Practice it</a>` : ''}<a class="action-link${practice ? '' : ' action-link--primary'}" href="${escapeHtml(row.href)}">More about ${displayName(withThe(row.name))}</a></div>`;
}

/** Openings for one color at one rating, best score first, the way openings.html ranks them. */
function playableRows(winRates, band, side) {
  return rankedRows(winRates, band, side).filter((r) => !FIRST_MOVES[r.name]);
}

function rowHtml(row, band, place, drillPages) {
  const c = row.bands[band];
  const practice = practiceHref(drillPages, row, band);
  return `<tr${row.side === 'black' ? ' class="is-black"' : ''}><td class="num rank-pos">${place}</td><td><a class="rank-name" href="${escapeHtml(row.href)}">${openingMarkSvg(row.line, { flip: row.side === 'black' })}<span><b>${displayName(row.name)}</b><span class="rank-moves">${escapeHtml(sanText(row.line))}</span></span></a></td><td class="num rank-games">${c.games.toLocaleString('en-US')}</td><td class="num rank-wins">${formatPct(c.win)}%</td><td class="num rank-score">${formatPct(c.score)}%<span class="rank-margin">&plusmn;${formatPct(c.half)}</span></td><td class="rank-practice">${practice ? `<a class="action-link" href="${escapeHtml(practice)}" aria-label="Practice ${escapeHtml(withThe(row.name))}">Practice</a>` : ''}</td></tr>`;
}

/** The ranked list, all of it or the first `limit`. */
function rankTable({ winRates, band, side, drillPages, limit = Infinity }) {
  const rows = playableRows(winRates, band, side).slice(0, limit);
  if (rows.length === 0) return '';
  const label = `Openings for ${sideName(side)} by score, ${bandLabel(band)}`;
  return `<section class="table-scroll" aria-label="${escapeHtml(label)}" tabindex="0"><table class="rank-table rank-table--practice"><caption class="sr-only">${escapeHtml(label)}</caption><thead><tr><th scope="col" class="num rank-pos">#</th><th scope="col">Opening</th><th scope="col" class="num rank-games">Games</th><th scope="col" class="num rank-wins">Wins</th><th scope="col" class="num">Score</th><th scope="col" class="rank-practice"><span class="sr-only">Practice</span></th></tr></thead><tbody>${rows.map((r, i) => rowHtml(r, band, i + 1, drillPages)).join('')}</tbody></table></section>`;
}

/** "a, b and c" */
function listOf(items) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join('');
}

function capitalized(text) {
  return text.replace(/^(<a [^>]*>)?the /, (_, tag = '') => `${tag}The `);
}

module.exports = { PICKS_CSS, linkTo, practiceHref, pickBoard, pickActions, playableRows, rankTable, listOf, capitalized };
