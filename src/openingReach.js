'use strict';

/**
 * How often an opening is there for the taking. You can want the Italian Game
 * every time you have White, but Black has to answer 1...e5 and 2...Nc6. This
 * reads how many do, at each rating, from the same Lichess games as every
 * other number here. Bullet, blitz and slower games together.
 */

const { Chess } = require('chess.js');
const { fenToEpd, posKeyFromEpd } = require('./ingest/positionWalk');
const { RATING_BAND_KEYS, atBand } = require('./ratingBands');
const { shardsOf, positionAt } = require('./openingTraps');

const MIN_GAMES = 200;

/**
 * @param {Array<{uci:string, san:string}>} line
 * @param {'white'|'black'} side whose opening it is
 * @returns {Object<string, number[]|null>} for each rating, the percentage of
 *   players on the other side who make each of their moves in the line. Null
 *   where a position on the way has under 200 games.
 */
function replyShares(aggregates, line, side) {
  const shards = shardsOf(aggregates);
  const chess = new Chess();
  const steps = [];
  line.forEach(({ uci }, i) => {
    const mover = i % 2 === 0 ? 'white' : 'black';
    if (mover !== side) steps.push({ posKey: posKeyFromEpd(fenToEpd(chess.fen())), uci });
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  });
  return Object.fromEntries(RATING_BAND_KEYS.map((band) => {
    const shares = steps.map(({ posKey, uci }) => {
      const at = positionAt(shards, band, posKey);
      const move = at.moves[uci];
      return at.games >= MIN_GAMES && move ? Math.round((1000 * (move.white + move.draws + move.black)) / at.games) / 10 : null;
    });
    return [band, shares.includes(null) ? null : shares];
  }));
}

/** Games out of 100 in which the other side goes along with it. */
function reachPct(shares) {
  return shares ? 100 * shares.reduce((p, s) => p * (s / 100), 1) : null;
}

/** '1...e5' or '2. c4': move `i` of a line, numbered. */
function numberedMove(sans, i) {
  return `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '. ' : '...'}${sans[i]}`;
}

/**
 * Two or three sentences for an opening's own page.
 * @param {object} opts `shares` is replyShares() output; `loose` is for a setup you
 *   can play against nearly anything, like the London
 */
function reachText({ line, side, shares, band, loose = false }) {
  const sans = line.map((m) => m.san);
  const theirs = line.map((_, i) => i).filter((i) => (i % 2 === 0 ? 'white' : 'black') !== side);
  const color = side === 'white' ? 'White' : 'Black';
  const them = side === 'white' ? 'Black' : 'White';
  if (theirs.length === 0) return `Every time you have ${color}. It’s your first move, so nobody can stop you.`;
  const at = shares[band];
  if (!at) return '';
  const pct = (n) => (n < 1 ? 'fewer than 1' : `${Math.round(n)}`);
  const how = theirs.map((i, n) => (n === 0 ? `${Math.round(at[n])}% of ${them} players go ${numberedMove(sans, i)}` : `${Math.round(at[n])}% of ${n === 1 ? 'those' : 'the rest'} go on with ${numberedMove(sans, i)}`));
  const all = RATING_BAND_KEYS.filter((b) => shares[b]).map((b) => ({ band: b, pct: reachPct(shares[b]) }));
  const [low, high] = [all.reduce((a, b) => (b.pct < a.pct ? b : a)), all.reduce((a, b) => (b.pct > a.pct ? b : a))];
  const [from, to] = all.indexOf(low) < all.indexOf(high) ? [low, high] : [high, low];
  const range = high.pct - low.pct >= 3
    ? ` It goes from ${pct(from.pct)} ${atBand(from.band)} to ${pct(to.pct)} ${atBand(to.band)}.`
    : ' It’s about the same at every other rating.';
  const steps = how.length > 2 ? `${how.slice(0, -1).join(', ')} and ${how[how.length - 1]}` : how.join(' and ');
  return `Aim for it every time you have ${color} and you’ll get it in about ${pct(reachPct(at))} of 100 games ${atBand(band)}. There, ${steps}.${range}${loose ? ' You can reach the same setup against other moves too, and those games aren’t in this number.' : ''}`;
}

module.exports = { replyShares, reachPct, reachText };
