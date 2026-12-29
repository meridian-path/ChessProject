'use strict';

/** Counted games made up for a test: the start position plus whichever lines you give. */

const { BANDS } = require('../../src/winRates');
const { POOLS, playLine, posKeyOf } = require('../../src/positionCounts');

/** Wins, draws and losses for White, with no draws, that add up to this score for `side`. */
function results(side, score, games) {
  const won = Math.round((score / 100) * games);
  return side === 'white' ? [won, 0, games - won] : [games - won, 0, won];
}

/**
 * @param {Array<{line, side, at: (band, pool) => [score, games]|null, moves?}>} lines
 *   `moves` is reply -> share of the games, all with the same results.
 * @param {(band, pool) => [score, games]} [everyone] White's score over all games.
 */
function sampleAggregates(lines, everyone = () => [52, 100000]) {
  const positions = Object.fromEntries(BANDS.map((band) => [band, Object.fromEntries(POOLS.map((pool) => {
    const at = {};
    [{ line: '', side: 'white', at: everyone }, ...lines].forEach((l) => {
      const cell = l.at(band, pool);
      if (!cell) return;
      const { game } = playLine(l.line);
      const [w, d, b] = results(l.side, ...cell);
      const moves = Object.fromEntries(Object.entries(l.moves || {}).map(([san, share]) => {
        const { uci } = playLine(san, game.fen()).moves[0];
        return [uci, [w, d, b].map((n) => Math.round(n * share))];
      }));
      at[posKeyOf(game.fen())] = [w, d, b, 0, 0, 0, moves];
    });
    return [pool, at];
  }))]));
  return { manifest: { shards: [{ file: 'root.json' }] }, root: { positions }, family: () => null };
}

module.exports = { sampleAggregates };
