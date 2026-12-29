'use strict';

/**
 * "Which opening has the lowest win rate?", as a section for the ranking page.
 * Lowest means lowest score, the same measure that page ranks by. Everything
 * said here is checked against the numbers first, so a data refresh can drop a
 * sentence but can't make one wrong.
 */

const { bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName } = require('./render');
const { BANDS, FIRST_MOVES, rankedRows, bestOpenings, withThe } = require('./winRates');

const ALL = 'all';
const SIDES = ['white', 'black'];

/** The lowest score for one color, and everyone whose score can't be told apart from it. */
function worstOpenings(winRates, view, side) {
  const [worst, ...rest] = rankedRows(winRates, view, side).filter((r) => !FIRST_MOVES[r.name]).reverse();
  if (!worst) return { worst: null, close: [] };
  const low = worst.bands[view];
  return { worst, close: rest.filter((r) => r.bands[view].score - low.score <= Math.hypot(r.bands[view].half, low.half)) };
}

function link(row, text) {
  return `<a href="${escapeHtml(row.href)}">${displayName(text)}</a>`;
}

function named(rows) {
  const names = rows.map((r) => link(r, withThe(r.name)));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
}

function answerFor(winRates, side) {
  const { worst, close } = worstOpenings(winRates, ALL, side);
  if (!worst) return '';
  const { win, score } = worst.bands[ALL];
  const shown = close.slice(0, 2);
  const level = close.length > 0 ? ` ${named(shown).replace(/>the /, '>The ')} ${shown.length > 1 ? 'are' : 'is'} close enough that the order could be luck.` : '';
  return `For ${sideName(side)} it&rsquo;s ${link(worst, withThe(worst.name))}. It wins ${formatPct(win)}% of its games and scores ${formatPct(score)}% with draws counted as half.${level}`;
}

function startsWith(line, start) {
  return line.length > start.length && start.every((ply, i) => ply.uci === line[i].uci);
}

/** A defense that only comes up against White's best opening starts out behind. */
function unfairHtml(winRates) {
  const { worst } = worstOpenings(winRates, ALL, 'black');
  const { best } = bestOpenings(winRates, ALL, 'white');
  if (!worst || !best || !startsWith(worst.line, best.line)) return '';
  const [low, high] = [worst.bands[ALL], best.bands[ALL]];
  const usual = 100 - high.score;
  const gap = usual - low.score;
  const verdict = gap > Math.hypot(low.half, high.half)
    ? `${displayName(withThe(worst.name)).replace(/^the/, 'The')} is still ${formatPct(gap)} points below that.`
    : 'That&rsquo;s about what this one scores too.';
  return ` That&rsquo;s a little unfair. You only get to play it when White has picked ${link(best, withThe(best.name))}, the best-scoring opening White has, and Black averages ${formatPct(usual)}% against that with every defense counted. ${verdict}`;
}

function whiteStillAheadHtml(winRates) {
  const { worst } = worstOpenings(winRates, ALL, 'white');
  const { best } = bestOpenings(winRates, ALL, 'black');
  if (!worst || !best) return '';
  const [low, high] = [worst.bands[ALL], best.bands[ALL]];
  const gap = low.score - high.score;
  const margin = Math.hypot(low.half, high.half);
  if (gap < -margin) return '';
  return `<p>White moves first, and it shows. White&rsquo;s worst opening here ${gap > margin ? 'scores more than' : 'does about as well as'} Black&rsquo;s best, which is ${link(best, withThe(best.name))} with ${formatPct(high.score)}%.</p>`;
}

function tableHtml(winRates) {
  const cell = (band, side) => {
    const { worst } = worstOpenings(winRates, band, side);
    return worst ? `<td>${link(worst, worst.name)}, ${formatPct(worst.bands[band].score)}%</td>` : '<td>Not enough games</td>';
  };
  const rows = BANDS.map((band) => `<tr><th scope="row">${escapeHtml(bandLabel(band))}</th>${cell(band, 'white')}${cell(band, 'black')}</tr>`).join('');
  return `<section class="table-scroll" tabindex="0" aria-label="The lowest scoring opening at each rating"><table class="rank-by-rating"><thead><tr><th scope="col">Rating</th><th scope="col">Lowest score for White</th><th scope="col">Lowest score for Black</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

/** How far to trust the table: a single rating rarely has the games to settle last place. */
function cautionText(winRates) {
  const cells = BANDS.flatMap((band) => SIDES.map((side) => worstOpenings(winRates, band, side))).filter((c) => c.worst);
  const open = cells.filter((c) => c.close.length > 0).length;
  if (open === 0) return '';
  return ` ${open === cells.length ? 'Every one in the table' : `${open} of the ${cells.length} in the table`} ${open === 1 || open === cells.length ? 'is' : 'are'} too close to call with at least one other opening.`;
}

/** @returns {string} the whole section, heading included, or '' when nothing can be ranked. */
function worstOpeningsHtml(winRates) {
  const [white, black] = SIDES.map((side) => answerFor(winRates, side));
  if (!white && !black) return '';
  const parts = [
    white && `<p>${white}</p>`,
    black && `<p>${black}${unfairHtml(winRates)}</p>`,
    whiteStillAheadHtml(winRates),
    tableHtml(winRates),
  ].filter(Boolean);
  return `<h2 id="lowest-win-rate">Which opening has the lowest win rate?</h2>
    ${parts.join('\n    ')}
    <p>These are the worst of the openings with at least 1,000 games.${cautionText(winRates)} Something like 1. g4 may well do worse, but too few people play it for me to say.</p>`;
}

module.exports = { worstOpenings, worstOpeningsHtml };
