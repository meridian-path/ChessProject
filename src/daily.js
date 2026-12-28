'use strict';

/**
 * The daily five: five positions a day, easy to hard, the same for everyone.
 * You play the best move on the board. The positions and their answers come
 * from the Lichess puzzle database (scripts/pickDailyPuzzles.js picks them,
 * data/puzzles/daily.csv holds them); the build works out every legal move, so
 * the browser needs no chess rules of its own. Pure functions, shared by both.
 */

const DAY_ONE = Date.UTC(2026, 11, 22);
const QUESTIONS_PER_DAY = 5;
// One file of positions covers this many days, so a visit loads one small file.
const DAYS_PER_FILE = 30;

// Lichess puzzle ratings, [from, below), for each of the day's five.
const SLOTS = [[600, 1000], [1000, 1250], [1250, 1500], [1500, 1800], [1800, 2200]];

// The Lichess tag for what makes the move work, and how the page says it.
// The first match wins, so the most telling ones come first.
const IDEAS = {
  mateIn1: 'It’s checkmate.',
  smotheredMate: 'It leads to a smothered mate.',
  mateIn2: 'It’s mate in two.',
  mateIn3: 'It’s mate in three.',
  mateIn4: 'It’s mate in four.',
  doubleCheck: 'The idea is a double check.',
  discoveredAttack: 'The idea is a discovered attack.',
  fork: 'The idea is a fork.',
  skewer: 'The idea is a skewer.',
  trappedPiece: 'The idea is to trap a piece.',
  pin: 'The idea is a pin.',
  capturingDefender: 'The idea is to take the defender.',
  deflection: 'The idea is to pull a defender away.',
  attraction: 'The idea is to drag a piece onto a bad square.',
  intermezzo: 'The idea is an in-between move.',
  hangingPiece: 'Something was left hanging.',
  attackingF2F7: 'The weak spot is the pawn next to the king.',
  sacrifice: 'The idea is a sacrifice.',
  defensiveMove: 'The idea is to defend first.',
  quietMove: 'The idea is a quiet move.',
};

/** 1 on the first day, in the visitor's own calendar. */
function dayNumber(date) {
  return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - DAY_ONE) / 86400000) + 1;
}

/** Which file holds a day and where in it. After the last day the list starts again. */
function placeOfDay(day, totalDays) {
  const index = (((day - 1) % totalDays) + totalDays) % totalDays;
  return { file: `data/daily/${Math.floor(index / DAYS_PER_FILE) + 1}.json`, at: index % DAYS_PER_FILE };
}

/** The best move, or any other move that mates when the answer is mate. */
function isRight(question, uci) {
  const best = question.line[0];
  if (uci === best) return true;
  return question.moves[best].endsWith('#') && Boolean(question.moves[uci]) && question.moves[uci].endsWith('#');
}

/** What gets pasted into a chat: the score, never the answers. */
function shareText(day, results) {
  const right = results.filter(Boolean).length;
  return `Find the best move, the daily five No. ${day}: ${right}/${results.length}\n${results.map((r) => (r ? '■' : '□')).join('')}\nhttps://repertoire-builder.com/daily.html`;
}

/** The streak after finishing `day`, given what was saved before it. */
function nextRecord(saved, day, results) {
  const old = saved && typeof saved === 'object' ? saved : {};
  const days = { ...(old.days || {}) };
  const isNew = !days[day];
  if (isNew) days[day] = results.map((r) => (r ? 1 : 0));
  const kept = Object.keys(days).map(Number).sort((a, b) => b - a).slice(0, 90);
  let streak = 0;
  for (let d = day; days[d]; d -= 1) streak += 1;
  return { days: Object.fromEntries(kept.map((d) => [d, days[d]])), streak, best: Math.max(old.best || 0, streak) };
}

module.exports = { DAY_ONE, QUESTIONS_PER_DAY, DAYS_PER_FILE, SLOTS, IDEAS, dayNumber, placeOfDay, isRight, shareText, nextRecord };
