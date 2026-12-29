'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const { SLOTS, IDEAS, DAYS_PER_FILE, QUESTIONS_PER_DAY, dayNumber, placeOfDay, isRight, shareText, readChallenge, streakOn, nextRecord } = require('../src/daily');
const { questionFrom, dailySummary, buildDailyPuzzles } = require('../src/dailyPuzzles');
const { dailyTeaser } = require('../src/dailyTeaser');
const { tagFor, playable } = require('../scripts/pickDailyPuzzles');

const BUILT = buildDailyPuzzles({ hrefs: new Map([['Italian Game', 'italian-game.html']]) });
const DAYS = BUILT.files.flatMap((f) => JSON.parse(f.text));

test('day 1 is December 22, 2026 wherever the visitor is, whatever the hour', () => {
  assert.equal(dayNumber(new Date(2026, 11, 22, 0, 1)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 22, 23, 59)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 23, 0, 0)), 2);
  assert.equal(dayNumber(new Date(2027, 6, 1, 12)), 192); // across the clock change
});

test('every day has five positions, easy to hard, with no opening or position used twice', () => {
  assert.ok(DAYS.length >= 365, `${DAYS.length} days`);
  assert.equal(DAYS.length, BUILT.totalDays);
  const seen = new Set();
  DAYS.forEach((questions, i) => {
    assert.equal(questions.length, QUESTIONS_PER_DAY);
    questions.forEach((q, slot) => {
      assert.ok(q.rating >= SLOTS[slot][0] && q.rating < SLOTS[slot][1], `day ${i + 1}, position ${slot + 1} is rated ${q.rating}`);
      assert.ok(!seen.has(q.id), `${q.id} is used twice`);
      seen.add(q.id);
      assert.ok(q.idea === '' || IDEAS[q.idea], q.idea);
    });
    assert.equal(new Set(questions.map((q) => q.opening)).size, QUESTIONS_PER_DAY, `day ${i + 1} repeats an opening`);
    assert.ok(new Set(questions.map((q) => q.side)).size === 2, `day ${i + 1} is all one color`);
  });
});

test('the answer is among the legal moves, and a mate in one really is mate', () => {
  for (const q of DAYS.flat()) {
    assert.equal(q.moves[q.line[0]], q.sans[0]);
    assert.ok(Object.keys(q.moves).every((uci) => uci.length === 4), `${q.id} asks for a promotion`);
    if (q.idea === 'mateIn1') assert.match(q.sans[0], /#$/);
  }
});

test('questionFrom gives the position before the last move, whose turn it is, and the moves that follow', () => {
  const fen = new Chess().fen();
  const q = questionFrom(['x1', fen, 'e2e4 e7e5 g1f3', '900', 'fork', 'Italian Game'], new Map([['Italian Game', 'italian-game.html']]));
  assert.deepEqual([q.side, q.number, q.last, q.line, q.sans, q.href], ['black', 1, ['e2e4', 'e4'], ['e7e5', 'g1f3'], ['e5', 'Nf3'], 'italian-game.html']);
  assert.equal(Object.keys(q.moves).length, 20);
  assert.throws(() => questionFrom(['x2', fen, 'e2e4 e2e4', '900', '', 'Italian Game'], new Map()), /x2/);
});

test('only the best move counts, except that any checkmate beats a mating answer', () => {
  const mate = { line: ['d8h4'], moves: { d8h4: 'Qh4#', d8g5: 'Qg5#', a7a6: 'a6' } };
  assert.deepEqual(['d8h4', 'd8g5', 'a7a6', 'zzzz'].map((m) => isRight(mate, m)), [true, true, false, false]);
  const quiet = { line: ['g1f3'], moves: { g1f3: 'Nf3', d1h5: 'Qh5#' } };
  assert.equal(isRight(quiet, 'd1h5'), false);
});

test('each day has its own place, and the list starts again when it runs out, even from a wrong clock', () => {
  assert.deepEqual(placeOfDay(1, 730), { file: 'data/daily/1.json', at: 0 });
  assert.deepEqual(placeOfDay(DAYS_PER_FILE + 1, 730), { file: 'data/daily/2.json', at: 0 });
  assert.deepEqual(placeOfDay(731, 730), placeOfDay(1, 730));
  assert.deepEqual(placeOfDay(0, 730), placeOfDay(730, 730));
  const names = new Set(BUILT.files.map((f) => f.file));
  for (let day = -5; day <= BUILT.totalDays + 5; day += 1) {
    const { file, at } = placeOfDay(day, BUILT.totalDays);
    assert.ok(names.has(file) && JSON.parse(BUILT.files.find((f) => f.file === file).text)[at], `day ${day}`);
  }
});

test('the homepage picture shows the position and never the answer', () => {
  const { first, totalDays } = dailySummary();
  assert.equal(totalDays, BUILT.totalDays);
  const { svg, text } = dailyTeaser(first);
  assert.match(text, /^(White|Black) just played \S+\. What should (White|Black) play\?$/);
  assert.ok(!svg.includes(first.sans[0]) && !text.includes(first.sans[0]));
});

test('openings are matched to their Lichess tag, and positions that can promote are left out', () => {
  assert.equal(tagFor('Grünfeld Defense'), 'Grunfeld_Defense');
  assert.equal(tagFor("Queen's Gambit Declined"), 'Queens_Gambit_Declined');
  assert.equal(playable(new Chess().fen(), ['e2e4', 'e7e5']), true);
  assert.equal(playable(new Chess().fen(), ['e2e5', 'e7e5']), false);
  assert.equal(playable('4k3/P7/8/8/8/8/8/4K3 b - - 0 1', ['e8e7', 'e1e2']), false);
});

test('the streak grows by one a day played, survives two missed days, and replaying a day changes nothing', () => {
  let record = nextRecord(null, 5, [true, false, true, true, true]);
  assert.equal(record.streak, 1);
  record = nextRecord(record, 6, [true]);
  assert.deepEqual([record.streak, record.best], [2, 2]);
  assert.deepEqual(nextRecord(record, 6, [false]), record);
  record = nextRecord(record, 9, [true]);
  assert.deepEqual([record.streak, record.best], [3, 3], 'days 7 and 8 were missed');
  assert.deepEqual([streakOn(record, 12), streakOn(record, 13)], [3, 0]);
  record = nextRecord(record, 13, [true]);
  assert.deepEqual([record.streak, record.best], [1, 3], 'three missed days end it');
});

test('playing an older day keeps its score and leaves the streak alone', () => {
  const record = nextRecord(nextRecord(null, 9, [true]), 4, [true, false], 9);
  assert.deepEqual(record, { days: { 4: [1, 0], 9: [1] }, streak: 1, best: 1, last: 9 });
});

test('a record from before "last" was kept still counts from its newest day', () => {
  assert.equal(nextRecord({ days: { 5: [1], 6: [1] }, streak: 2, best: 2 }, 7, [true]).streak, 3);
});

test('a shared link asks for its own day and score, and anything odd in it is ignored', () => {
  const link = shareText(3, [true, false, true, true, true]).split('#')[1];
  assert.deepEqual(readChallenge(`#${link}`, 8), { day: 3, vs: 4 });
  for (const hash of ['', '#', '#day=9&vs=2', '#day=0', '#day=-1', '#day=1e3', '#vs=3', '#day=<b>']) assert.deepEqual(readChallenge(hash, 8), { day: 8, vs: null }, hash);
  assert.deepEqual(readChallenge('#day=2&vs=6', 8), { day: 2, vs: null });
});

test('shared text gives the score away but not the answers', () => {
  assert.equal(shareText(3, [true, false, true, true, true]), 'Find the best move, the daily five No. 3: 4/5\n■□■■■\nhttps://repertoire-builder.com/daily.html#day=3&vs=4');
});
