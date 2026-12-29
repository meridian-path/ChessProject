'use strict';

/**
 * The order and the numbers of the gambit tier list at one rating, shared by
 * the build and the browser. No requires: the bundle loads this file.
 *
 * `cells` is slug -> [tier or null, score or null, margin, games] for one rating.
 */

const TIER_ORDER = ['S', 'A', 'B', 'C', 'D'];

/** Who has a tier, best first, and who has too few games for one, most played first. */
function orderAt(cells, slugs) {
  const ranked = slugs.filter((s) => cells[s][0])
    .sort((a, b) => TIER_ORDER.indexOf(cells[a][0]) - TIER_ORDER.indexOf(cells[b][0]) || cells[b][1] - cells[a][1] || cells[b][3] - cells[a][3]);
  const thin = slugs.filter((s) => !cells[s][0]).sort((a, b) => cells[b][3] - cells[a][3]);
  return { ranked, thin };
}

function gamesText(games) {
  return games > 0 ? `${games.toLocaleString('en-US')} games` : 'almost no games';
}

/** [the big number, the small print under it] */
function numbersText([, score, half, games]) {
  return score == null ? ['', gamesText(games)] : [`${score.toFixed(1)}%`, `±${half.toFixed(1)}, ${gamesText(games)}`];
}

module.exports = { TIER_ORDER, orderAt, numbersText };
