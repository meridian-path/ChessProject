'use strict';

/**
 * Results for the named lines of an opening, for its variations page. Each
 * line is looked up by the position it ends in, over every rating and speed,
 * so all the move orders that reach the position count together.
 *
 * The dataset leaves out a position at any rating and speed where under 50
 * games reached it, and stops after a fixed number of moves. A line that isn't
 * found is one of those two; it doesn't mean nobody plays it.
 */

const { fenToEpd, posKeyFromEpd } = require('./ingest/positionWalk');
const { shardsOf } = require('./openingTraps');
const { scoreInterval } = require('./stats');

// A line needs this many games before a page calls it the best or the worst.
const RANKED_GAMES = 1000;
// Under this many the margin is over 10 points: shown, but it doesn't help get a page indexed.
const USEFUL_GAMES = 100;
// A page with this many useful lines answers the search that finds it.
const USEFUL_LINES = 5;

const other = (side) => (side === 'white' ? 'black' : 'white');

/**
 * Every position in the dataset, all ratings and speeds added up.
 * `hidden` is the most games a position can have in the groups the dataset
 * left out, and `unseen` is the same for a position that isn't there at all.
 * @returns {{at: Map<string, {white, draws, black, hidden}>, unseen: number}}
 */
function indexPositions(aggregates) {
  const { bands, pools, minGames } = aggregates.manifest;
  const most = minGames - 1;
  const unseen = most * bands.length * pools.length;
  const at = new Map();
  shardsOf(aggregates).forEach((shard) => {
    Object.values(shard.positions || {}).forEach((byPool) => Object.values(byPool).forEach((positions) => {
      Object.entries(positions).forEach(([key, [w, d, b]]) => {
        const sum = at.get(key) || { white: 0, draws: 0, black: 0, hidden: unseen };
        at.set(key, { white: sum.white + w, draws: sum.draws + d, black: sum.black + b, hidden: sum.hidden - most });
      });
    }));
  });
  return { at, unseen };
}

/** "3. Nxe5" or "3... d6": the last move of a line. */
function lastMove(line) {
  const { ply, san } = line.plies[line.plies.length - 1];
  return `${Math.ceil(ply / 2)}${ply % 2 === 0 ? '...' : '.'} ${san}`;
}

/**
 * @param {object} familyEntry ecoFamilies.buildFamilyIndex() entry
 * @param {'white'|'black'} side whose results the numbers are
 * @param {object} index indexPositions() output
 * @returns {{side, main: Array, later: Array, uncounted: Array, counted: number, unseen: number}}
 *   `main` has one row per name, at the position most games reached, and a row
 *   for every counted position the dataset gives no name beyond the opening's
 *   own. `later` has the further positions of a name already in `main`. Both
 *   are most played first. `uncounted` are the lines with no result.
 */
function countLines(familyEntry, side, index) {
  const rows = [];
  const uncounted = [];
  familyEntry.lines.forEach((line) => {
    const found = index.at.get(posKeyFromEpd(fenToEpd(line.finalFen)));
    if (!found) { uncounted.push(line); return; }
    const [won, lost] = [found[side], found[other(side)]];
    const { score, half } = scoreInterval(won, found.draws, lost);
    const games = won + found.draws + lost;
    rows.push({
      line, games, hidden: found.hidden, win: (100 * won) / games, score: 100 * score, half: 100 * half,
      name: line.segments.join(', '),
      isOpening: line === familyEntry.mainLine,
      picker: line.plies[line.plies.length - 1].color,
    });
  });
  rows.sort((a, b) => b.games - a.games || a.line.plies.length - b.line.plies.length);
  const main = [];
  const later = [];
  const taken = new Set();
  rows.forEach((row) => {
    if (row.isOpening) main.push({ ...row, label: familyEntry.family });
    else if (!row.name) main.push({ ...row, label: lastMove(row.line) });
    else if (!taken.has(row.name)) { taken.add(row.name); main.push({ ...row, label: row.name }); } else later.push({ ...row, label: `${row.name}, ${lastMove(row.line)}` });
  });
  return { side, main, later, uncounted, counted: rows.length, unseen: index.unseen };
}

/** True when one line is the start of the other, so their games are partly the same games. */
function sameBranch(a, b) {
  const [x, y] = [a, b].map((row) => `${row.line.plies.map((p) => p.uci).join(' ')} `);
  return x.startsWith(y) || y.startsWith(x);
}

const tooClose = (a, b) => Math.abs(a.score - b.score) <= Math.hypot(a.half, b.half);

/**
 * The named variation most games reached, or null. `sure` is false when the
 * games the dataset leaves out could put another one ahead of it.
 */
function mostPlayed(results) {
  const [first, ...rest] = results.main.filter((row) => row.name);
  if (!first) return null;
  const sure = rest.every((row) => row.games + row.hidden < first.games) && (results.uncounted.length === 0 || results.unseen < first.games);
  return { ...first, sure };
}

/** Counted lines with enough games to rank whose last move is `picker`'s, best score for the opening's side first. */
function ranked(results, picker) {
  return [...results.main, ...results.later]
    .filter((row) => !row.isOpening && row.games >= RANKED_GAMES && row.picker === picker)
    .sort((a, b) => b.score - a.score || b.games - a.games);
}

/**
 * The line that scores best among the ones `picker` chooses, and whether the
 * sample can really tell. It can when the gap to every other such line is
 * outside the margins. A line and its own continuation aren't rivals: when
 * the continuation is on top and the line itself is clear too, the line gets
 * the answer, because that's where the choice is made.
 *
 * @returns {{verdict:'clear'|'close'|'few', best?:object, next?:object, others?:number, compared?:number}}
 *   `next` is the best rival, `others` how many more are too close to call,
 *   and `compared` how many lines had enough games to be ranked.
 */
function bestLine(results, picker) {
  const rows = ranked(results, picker);
  const top = rows[0];
  const rivalsOf = (row) => rows.filter((r) => r !== row && !sameBranch(r, row));
  if (!top || rivalsOf(top).length === 0) return { verdict: 'few', best: top };
  const clear = (row) => rivalsOf(row).length > 0 && rivalsOf(row).every((r) => row.score > r.score && !tooClose(row, r));
  if (!clear(top)) {
    const [next, ...others] = rivalsOf(top);
    return { verdict: 'close', best: top, next, others: others.filter((r) => tooClose(top, r)).length };
  }
  const start = rows.filter((r) => sameBranch(r, top) && clear(r)).sort((a, b) => a.line.plies.length - b.line.plies.length)[0];
  return { verdict: 'clear', best: start, next: rivalsOf(start)[0], compared: rows.length };
}

/** Enough lines with a number that means something, and one of them with plenty of games. */
function hasEnoughResults(results) {
  const all = [...results.main, ...results.later];
  return all.filter((row) => row.games >= USEFUL_GAMES).length >= USEFUL_LINES && all.some((row) => row.games >= RANKED_GAMES);
}

module.exports = { RANKED_GAMES, USEFUL_GAMES, USEFUL_LINES, other, indexPositions, countLines, mostPlayed, ranked, bestLine, hasEnoughResults };
