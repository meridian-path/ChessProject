'use strict';

/**
 * Which move scores best among the ones people play often: one rule for the
 * practice decks and the repertoire builder, so they never point at different
 * moves. Pure, browser safe.
 */

const COMMON_GAMES = 100;
const COMMON_SHARE = 0.1;
// Two common moves this close can't be told apart, so either is right.
const AS_GOOD = 0.02;

function isCommon(move) {
  return move.games >= COMMON_GAMES && move.playedPct >= COMMON_SHARE;
}

/**
 * The common move whose score is highest at the low end of its margin, which
 * keeps a lucky hundred games from beating a move with thousands.
 * @param {Array<{games:number, playedPct:number, score:number, scoreLo:number}>} moves
 *   scores for the side to move
 */
function bestCommon(moves) {
  return moves.filter(isCommon).reduce((best, m) => (!best || m.scoreLo > best.scoreLo ? m : best), null);
}

/** Whether another common move does as well as the best one, as far as the games can tell. */
function asGood(move, best) {
  return isCommon(move) && move.score >= best.score - AS_GOOD;
}

/**
 * The best common move, and the others that can't be told apart from it: within
 * AS_GOOD, or within chance (the same test of two margins as levelWithFirst in
 * winRates.js).
 * @returns {{best: object|null, level: object[], common: number}} `common` is how
 *   many moves were compared
 */
function compareCommon(moves) {
  const common = moves.filter(isCommon);
  const best = bestCommon(moves);
  const margin = (m) => m.score - m.scoreLo;
  const level = common.filter((m) => m !== best
    && (asGood(m, best) || best.score - m.score <= Math.hypot(margin(best), margin(m))));
  return { best, level, common: common.length };
}

module.exports = { COMMON_GAMES, AS_GOOD, isCommon, bestCommon, asGood, compareCommon };
