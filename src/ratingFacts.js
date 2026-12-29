'use strict';

/**
 * What is true at one rating and not at the next: how often you get to play
 * the best opening there, what comes back at you, what the crowd plays, and
 * which openings do better or worse than they do elsewhere. Numbers only; the
 * words are in src/content/bestOpeningsByRatingBand.js.
 *
 * `look(band, play)` is buildDrillDecks.js's positionReader(). Percentages
 * are out of 100 and always for `side` unless a name says otherwise.
 */

const { bestAnswer } = require('./buildDrillDecks');
const { BANDS, FIRST_MOVES, bestOpenings, rankedRows, scoreHalfWidth } = require('./winRates');

const MIN_REPLY_SHARE = 0.05;
const MIN_REPLY_GAMES = 100;
const MAX_REPLIES = 4;

function pct(share) {
  return Number((share * 100).toFixed(1));
}

/** "1. d4", "2...dxc4": a move with its number, `ply` counted from 0. */
function moveLabel(ply, san) {
  return `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '. ' : '...'}${san}`;
}

function sideAt(ply) {
  return ply % 2 === 0 ? 'white' : 'black';
}

/**
 * Two scores whose margins don't even touch. Stricter than the margin on one
 * gap, because these pages go looking through dozens of gaps for the big ones,
 * and at the usual 95% a few of those would be luck.
 */
function farApart(a, b) {
  return Math.abs(a.score - b.score) > a.half + b.half;
}

/** Two scores that are too close to call. */
function level(a, b) {
  return Math.abs(a.score - b.score) <= Math.hypot(a.half, b.half);
}

/** The opening that is exactly these moves, if the table has one. */
function openingAt(winRates, play) {
  const key = play.join(' ');
  return winRates.rows.find((r) => !FIRST_MOVES[r.name] && r.line.map((p) => p.uci).join(' ') === key) || null;
}

function ownMove(m, ply) {
  return { label: moveLabel(ply, m.san), uci: m.uci, share: pct(m.playedPct), games: m.games, score: pct(m.score), half: pct(m.half) };
}

/**
 * The other side's usual moves at `play`, most common first, each with how
 * `side` scores against it and what works.
 * @returns {Array<{label, uci, share, games, score, half, popular, answer}>}
 *   `popular` is the most common next move and `answer` the best scoring one.
 */
function repliesAt({ look, band, play, except = null }) {
  const ply = play.length;
  return look(band, play).moves
    .filter((m) => m.uci !== except && m.playedPct >= MIN_REPLY_SHARE && m.games >= MIN_REPLY_GAMES)
    .slice(0, MAX_REPLIES)
    .map((m) => {
      const { moves } = look(band, [...play, m.uci]);
      const best = bestAnswer(moves);
      return {
        ...ownMove(m, ply),
        score: pct(1 - m.score),
        popular: moves[0] ? ownMove(moves[0], ply + 1) : null,
        answer: best ? ownMove(best, ply + 1) : null,
      };
    });
}

/**
 * How often the other side goes along with an opening, given that you play
 * your part of it. `steps` are their moves in it.
 */
function reachOf({ look, band, row }) {
  const ucis = row.line.map((p) => p.uci);
  const steps = [];
  row.line.forEach((ply, i) => {
    if (sideAt(i) === row.side) return;
    const { moves } = look(band, ucis.slice(0, i));
    const m = moves.find((x) => x.uci === ply.uci);
    steps.push({ label: moveLabel(i, ply.san), play: ucis.slice(0, i), uci: ply.uci, share: m ? m.playedPct : 0, usual: moves[0] ? ownMove(moves[0], i) : null });
  });
  const share = steps.reduce((n, s) => n * s.share, 1);
  return { share: pct(share), steps: steps.map((s) => ({ ...s, share: pct(s.share) })) };
}

/** The other side's most common reply to `row` at each rating with enough games. */
function usualReplies({ look, row }) {
  const ucis = row.line.map((p) => p.uci);
  return BANDS.map((band) => {
    const [first] = look(band, ucis).moves;
    return first && first.games >= MIN_REPLY_GAMES ? { band, ...ownMove(first, ucis.length) } : null;
  }).filter(Boolean);
}

/** Two shares of different groups of games whose margins don't touch. */
function sharesApart(a, b) {
  const half = ({ share, of }) => 196 * Math.sqrt(((share / 100) * (1 - share / 100)) / of);
  return Math.abs(a.share - b.share) > half(a) + half(b);
}

/**
 * Replies to `row` that are clearly more or less common at `band` than at
 * `than`, the biggest change first.
 * @returns {Array<{label, share, was}>}
 */
function replyShifts({ look, row, band, than }) {
  const ucis = row.line.map((p) => p.uci);
  const [here, there] = [look(band, ucis), look(than, ucis)];
  if (here.total < MIN_REPLY_GAMES || there.total < MIN_REPLY_GAMES) return [];
  const find = (list, uci) => list.moves.find((m) => m.uci === uci);
  return [...new Set([...here.moves, ...there.moves].map((m) => m.uci))].map((uci) => {
    const [a, b] = [find(here, uci), find(there, uci)];
    return { label: moveLabel(ucis.length, (a || b).san), share: a ? pct(a.playedPct) : 0, of: here.total, was: { share: b ? pct(b.playedPct) : 0, of: there.total } };
  }).filter((s) => Math.max(s.share, s.was.share) >= MIN_REPLY_SHARE * 100 && sharesApart(s, s.was))
    .map((s) => ({ label: s.label, share: s.share, was: s.was.share }))
    .sort((a, b) => Math.abs(b.share - b.was) - Math.abs(a.share - a.was));
}

/** The opening most people pick, and where it comes in the ranking. */
function crowdFavorite(winRates, band, side) {
  const rows = rankedRows(winRates, band, side).filter((r) => !FIRST_MOVES[r.name]);
  if (rows.length === 0) return null;
  const row = rows.reduce((a, b) => (b.bands[band].games > a.bands[band].games ? b : a));
  return { row, place: rows.indexOf(row) + 1, of: rows.length };
}

/** Everything too close to the best one to call, whatever its number of games. */
function levelWithBest(winRates, band, side) {
  const { best } = bestOpenings(winRates, band, side);
  if (!best) return [];
  return rankedRows(winRates, band, side).filter((r) => !FIRST_MOVES[r.name] && r !== best && level(r.bands[band], best.bands[band]));
}

/** One opening's results at every rating except `band`, added up. */
function elsewhere(row, band) {
  const cells = BANDS.filter((b) => b !== band).map((b) => row.bands[b]).filter((c) => c.score != null);
  const games = cells.reduce((n, c) => n + c.games, 0);
  if (cells.length < 2) return null;
  const mean = (key) => cells.reduce((n, c) => n + c[key] * c.games, 0) / games;
  return { games, score: Number(mean('score').toFixed(1)), half: scoreHalfWidth(mean('win'), mean('draw'), games) };
}

/** Openings that do clearly better or worse here than at the other ratings, widest gap first. */
function unlikeElsewhere(winRates, band, side) {
  return rankedRows(winRates, band, side)
    .filter((r) => !FIRST_MOVES[r.name])
    .map((row) => ({ row, here: row.bands[band], other: elsewhere(row, band) }))
    .filter(({ here, other }) => other && farApart(here, other))
    .map((d) => ({ ...d, gap: Number((d.here.score - d.other.score).toFixed(1)) }))
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}

/** Which ratings have the same best opening as this one. */
function ratingsLedBy(winRates, row, side) {
  return BANDS.filter((b) => bestOpenings(winRates, b, side).best === row);
}

module.exports = {
  moveLabel, farApart, level, openingAt, repliesAt, reachOf, usualReplies, replyShifts, crowdFavorite, levelWithBest, unlikeElsewhere, ratingsLedBy,
};
