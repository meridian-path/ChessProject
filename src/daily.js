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

// You can miss this many days in a row and keep your streak.
const DAYS_FORGIVEN = 2;
const DAYS_REMEMBERED = 800;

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

/** The date of a day, for "the five from December 26". */
function dateOfDay(day) {
  return new Date(DAY_ONE + (day - 1) * 86400000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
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

/** What gets pasted into a chat: the score, never the answers. The link opens the same five, with the score to beat. */
function shareText(day, results) {
  const right = results.filter(Boolean).length;
  return `Find the best move, the daily five No. ${day}: ${right}/${results.length}\n${results.map((r) => (r ? '■' : '□')).join('')}\nhttps://repertoire-builder.com/daily.html#day=${day}&vs=${right}`;
}

/**
 * What a shared link asks for: a day, and the score of whoever sent it.
 * Anything out of range is ignored, and so is a day that hasn't come yet
 * (a friend in a later time zone).
 */
function readChallenge(hash, today) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const number = (key) => (/^\d{1,5}$/.test(params.get(key) || '') ? Number(params.get(key)) : null);
  const day = number('day');
  const vs = number('vs');
  if (day === null || day < 1 || day > today) return { day: today, vs: null };
  return { day, vs: vs !== null && vs <= QUESTIONS_PER_DAY ? vs : null };
}

function lastPlayed(saved) {
  if (Number.isInteger(saved.last)) return saved.last;
  return Math.max(0, ...Object.keys(saved.days || {}).map(Number));
}

/** The streak as it stands on `today`: zero once too many days have been missed. */
function streakOn(saved, today) {
  const old = saved && typeof saved === 'object' ? saved : {};
  return old.streak > 0 && today - lastPlayed(old) <= DAYS_FORGIVEN + 1 ? old.streak : 0;
}

/**
 * The record after finishing `day`. The streak counts days played, and only
 * the day itself can add to it, so older days are played for fun.
 */
function nextRecord(saved, day, results, today = day) {
  const old = saved && typeof saved === 'object' ? saved : {};
  const days = { ...(old.days || {}) };
  if (!days[day]) days[day] = results.map((r) => (r ? 1 : 0));
  const kept = Object.keys(days).map(Number).sort((a, b) => b - a).slice(0, DAYS_REMEMBERED);
  const last = lastPlayed(old);
  const counts = day === today && today > last;
  const streak = counts ? streakOn(old, today) + 1 : (old.streak || 0);
  return { days: Object.fromEntries(kept.map((d) => [d, days[d]])), streak, best: Math.max(old.best || 0, streak), last: counts ? today : last };
}

module.exports = { DAY_ONE, QUESTIONS_PER_DAY, DAYS_PER_FILE, DAYS_FORGIVEN, SLOTS, IDEAS, dayNumber, dateOfDay, placeOfDay, isRight, shareText, readChallenge, streakOn, nextRecord };
