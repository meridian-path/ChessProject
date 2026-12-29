'use strict';

/**
 * Which openings someone really plays and meets, counted from their own games.
 * Pure: the browser does this on the visitor's device (src/browser/
 * myOpenings.js) and nothing about the games leaves it.
 *
 * A row is one opening: { slug, name, side, line }, `line` in moves like
 * "e2e4". A game is { color, result, moves } for the person asking.
 */

const { START_BOARD, applyUciMove } = require('./chessPosition');

const SQUARES = Object.keys(START_BOARD).concat(['3', '4', '5', '6'].flatMap((r) => [...'abcdefgh'].map((f) => f + r)));
// No opening here is named later than this.
const LAST_PLY = 14;

/** The board after each move, as text. The same position by another route gives the same text. */
function boardsOf(moves) {
  let board = START_BOARD;
  const seen = [];
  for (const uci of moves.slice(0, LAST_PLY)) {
    try {
      board = applyUciMove(board, uci);
    } catch (err) {
      break;
    }
    seen.push(SQUARES.map((s) => board[s] || '.').join(''));
  }
  return seen;
}

/** Text of a position to the row it belongs to. */
function indexRows(rows) {
  const index = new Map();
  for (const row of rows) {
    const boards = boardsOf(row.line);
    if (boards.length === row.line.length) index.set(boards[boards.length - 1], row);
  }
  return index;
}

/**
 * Each game is counted once, under the last opening it reached. For White that
 * is often one Black picked: 1. e4 c5 is a Sicilian whoever is asking.
 * @returns {{white:object, black:object}} per color { games, other, rows:
 *   [{ row, games, win, draw, loss }] }, the most common first
 */
function tallyOpenings(games, rows) {
  const index = indexRows(rows);
  const tally = { white: { games: 0, other: 0, rows: new Map() }, black: { games: 0, other: 0, rows: new Map() } };
  for (const game of games) {
    const at = tally[game.color];
    at.games++;
    const row = boardsOf(game.moves).reduce((found, board) => index.get(board) || found, null);
    if (!row) { at.other++; continue; }
    if (!at.rows.has(row)) at.rows.set(row, { row, games: 0, win: 0, draw: 0, loss: 0 });
    const count = at.rows.get(row);
    count.games++;
    count[game.result]++;
  }
  for (const color of ['white', 'black']) tally[color].rows = [...tally[color].rows.values()].sort((a, b) => b.games - a.games);
  return tally;
}

// Fewer of your own games than this at a fork, and everyone's habits say more than your sample.
const OWN_GAMES = 15;

/**
 * If you aimed for `row` every time you had its color: in how many games out
 * of 100 would the other side go along with it? Your own opponents answer that
 * where you've met them often enough, and `shares` (everyone at your rating)
 * where you haven't.
 * @param {number[]} shares percent, one per move of the other side in the line
 * @returns {{had:number, games:number, chance:number|null, own:boolean}}
 */
function chanceOf(games, row, shares) {
  const index = indexRows([row]);
  const mine = games.filter((g) => g.color === row.side);
  const had = mine.filter((g) => boardsOf(g.moves).some((b) => index.has(b))).length;
  let chance = 1;
  let own = true;
  const first = row.side === 'white' ? 1 : 0;
  for (let i = first, n = 0; i < row.line.length; i += 2, n++) {
    const here = mine.filter((g) => row.line.slice(0, i).every((m, j) => g.moves[j] === m) && g.moves.length > i);
    if (here.length >= OWN_GAMES) chance *= here.filter((g) => g.moves[i] === row.line[i]).length / here.length;
    else if (shares && shares[n] != null) { chance *= shares[n] / 100; own = false; } else return { had, games: mine.length, chance: null, own: false };
  }
  return { had, games: mine.length, chance, own };
}

module.exports = { boardsOf, tallyOpenings, chanceOf, OWN_GAMES };
