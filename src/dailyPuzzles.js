'use strict';

/**
 * Turns the picked positions (data/puzzles/daily.csv) into the small files the
 * daily five loads: the position before the last move, every legal move with
 * its name, and the answer with what follows. Build time only (chess.js).
 */

const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');
const { QUESTIONS_PER_DAY, DAYS_PER_FILE } = require('./daily');

const PUZZLE_FILE = path.join(__dirname, '..', 'data', 'puzzles', 'daily.csv');

function uciOf(move) {
  return `${move.from}${move.to}${move.promotion || ''}`;
}

/** @param {Map<string,string>} hrefs opening name to its page on this site */
function questionFrom([id, fen, moves, rating, idea, opening], hrefs) {
  const chess = new Chess(fen);
  const [first, ...line] = moves.split(' ');
  const play = (uci) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  const number = Number(fen.split(' ')[5]);
  const blackMoved = chess.turn() === 'b';
  const lastSan = play(first);
  const legal = Object.fromEntries(chess.moves({ verbose: true }).map((m) => [uciOf(m), m.san]));
  if (!legal[line[0]]) throw new Error(`daily puzzle ${id}: ${line[0]} is not a legal move`);
  return {
    id,
    board: fen.split(' ')[0],
    side: blackMoved ? 'white' : 'black',
    last: [first, lastSan],
    number: blackMoved ? number + 1 : number,
    moves: legal,
    line,
    sans: line.map(play),
    rating: Number(rating),
    idea,
    opening,
    href: hrefs.get(opening) || null,
  };
}

const parsed = new Map();
const solved = new Map();

function readRows(file) {
  if (!parsed.has(file)) parsed.set(file, fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1).map((row) => row.split(',')));
  return parsed.get(file);
}

/** What the homepage needs: how many days there are, and day one's first position until today's loads. */
function dailySummary(file = PUZZLE_FILE) {
  const rows = readRows(file);
  return { totalDays: Math.floor(rows.length / QUESTIONS_PER_DAY), first: questionFrom(rows[0], new Map()) };
}

/** @returns {{totalDays: number, files: Array<{file: string, text: string}>}} */
function buildDailyPuzzles({ hrefs = new Map(), file = PUZZLE_FILE } = {}) {
  const { totalDays } = dailySummary(file);
  // About 7 seconds of legal moves, so once per process is enough.
  if (!solved.has(file)) solved.set(file, readRows(file).slice(0, totalDays * QUESTIONS_PER_DAY).map((row) => questionFrom(row, new Map())));
  const questions = solved.get(file).map((q) => ({ ...q, href: hrefs.get(q.opening) || null }));
  const days = [];
  for (let day = 0; day < totalDays; day += 1) days.push(questions.slice(day * QUESTIONS_PER_DAY, (day + 1) * QUESTIONS_PER_DAY));
  const files = [];
  for (let at = 0; at < totalDays; at += DAYS_PER_FILE) {
    files.push({ file: `data/daily/${files.length + 1}.json`, text: JSON.stringify(days.slice(at, at + DAYS_PER_FILE)) });
  }
  return { totalDays, files };
}

module.exports = { PUZZLE_FILE, questionFrom, dailySummary, buildDailyPuzzles };
