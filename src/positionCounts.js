'use strict';

/**
 * Looks up what happened from any position in the counted games, at one rating
 * and at whichever speeds you ask for. Pages that need a position the opening
 * pages don't cover (traps, gambits, one speed at a time) read it from here.
 */

const { Chess } = require('chess.js');
const { fenToEpd, posKeyFromEpd } = require('./ingest/positionWalk');

const POOLS = ['bullet', 'blitz', 'rapid_classical'];

function uciOf(move) {
  return move.from + move.to + (move.promotion || '');
}

/** Plays a line of written moves. Throws on an illegal one, so a typo stops the build. */
function playLine(line, from) {
  const game = from ? new Chess(from) : new Chess();
  const moves = line.split(' ').filter(Boolean).map((san) => {
    const move = game.move(san);
    return { san: move.san, uci: uciOf(move) };
  });
  return { game, moves };
}

function posKeyOf(fen) {
  return posKeyFromEpd(fenToEpd(fen));
}

/** The file with first moves and the one for each family, all loaded. */
function shardsOf(aggregates) {
  const families = (aggregates.manifest.shards || []).map((s) => /^f\/(.+)\.json$/.exec(s.file)).filter(Boolean);
  return [aggregates.root, ...families.map((m) => aggregates.family(m[1])).filter(Boolean)];
}

/**
 * One position's results at one rating, the asked-for speeds added up, and the
 * same for each move played from it. A position is stored in one shard only,
 * and only where a rating and speed has at least 50 games of it.
 */
function positionAt(shards, band, posKey, pools = POOLS) {
  const sum = { games: 0, white: 0, draws: 0, black: 0, moves: {} };
  pools.forEach((pool) => {
    const shard = shards.find((s) => s.positions && s.positions[band] && s.positions[band][pool] && s.positions[band][pool][posKey]);
    if (!shard) return;
    const [w, d, l, , , , moves] = shard.positions[band][pool][posKey];
    sum.games += w + d + l;
    sum.white += w; sum.draws += d; sum.black += l;
    Object.entries(moves || {}).forEach(([uci, m]) => {
      const at = sum.moves[uci] || (sum.moves[uci] = { white: 0, draws: 0, black: 0 });
      at.white += m[0]; at.draws += m[1]; at.black += m[2];
    });
  });
  return sum;
}

module.exports = { POOLS, uciOf, playLine, posKeyOf, shardsOf, positionAt };
