'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { dayNumber, shuffled, clearlyDifferent, buildDailyPool, dailyQuestions, shareText, nextRecord } = require('../src/daily');

const BANDS = ['1400-1600', '1600-1800'];
const opening = (i, side) => ({
  name: `${side} ${i}`, href: `${side}-${i}.html`, side, line: [{ uci: 'e2e4', san: 'e4' }],
  bands: Object.fromEntries(BANDS.map((b) => [b, { score: 44 + i * 2, half: 1, games: 5000 }])),
});
const position = (i) => ({
  name: `Position ${i}`, href: `p${i}.html`, line: ['e2e4'], san: ['e4'], side: 'black', band: BANDS[0],
  replies: [{ uci: 'e7e5', san: 'e5', score: 45, half: 1, games: 900 }, { uci: 'c7c5', san: 'c5', score: 50, half: 1, games: 900 }],
});
const POOL = buildDailyPool({
  openings: [...Array(5).keys()].flatMap((i) => [opening(i, 'white'), opening(i, 'black')]), bands: BANDS, positions: [...Array(6).keys()].map(position),
});

test('day 1 is December 22, 2026 wherever the visitor is, whatever the hour', () => {
  assert.equal(dayNumber(new Date(2026, 11, 22, 0, 1)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 22, 23, 59)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 23, 0, 0)), 2);
  assert.equal(dayNumber(new Date(2027, 6, 1, 12)), 192); // across the clock change
});

test('shuffled keeps every item, and the same seed gives the same order', () => {
  const list = [...Array(50).keys()];
  assert.deepEqual(shuffled(list, 7), shuffled(list, 7));
  assert.notDeepEqual(shuffled(list, 7), list);
  assert.deepEqual([...shuffled(list, 7)].sort((a, b) => a - b), list);
});

test('a pair is only asked when the gap is bigger than both margins together, and never across colors', () => {
  assert.equal(clearlyDifferent({ score: 50, half: 1 }, { score: 51.4, half: 1 }), false);
  assert.equal(clearlyDifferent({ score: 50, half: 1 }, { score: 51.5, half: 1 }), true);
  for (const [, i, j] of POOL.openingPairs) assert.equal(POOL.openings[i].side, POOL.openings[j].side);
  const level = buildDailyPool({ openings: [{ ...opening(0, 'white') }, { ...opening(0, 'white') }], bands: BANDS, positions: [] });
  assert.equal(level.openingPairs.length, 0);
});

test('every day has five questions, the same for everyone, each with one right answer and no opening twice', () => {
  for (let day = 1; day <= 400; day += 1) {
    const questions = dailyQuestions(POOL, day);
    assert.equal(questions.length, 5);
    assert.deepEqual(questions, dailyQuestions(POOL, day));
    for (const q of questions) assert.notEqual(q.options[0].score, q.options[1].score);
    const asked = questions.filter((q) => q.kind === 'opening').flatMap((q) => q.options.map((o) => o.name));
    assert.equal(new Set(asked).size, asked.length, `day ${day} repeats an opening`);
  }
  assert.notDeepEqual(dailyQuestions(POOL, 1), dailyQuestions(POOL, 2));
});

test('the right answer is not always on the same side', () => {
  const left = [...Array(100).keys()].flatMap((d) => dailyQuestions(POOL, d + 1)).filter((q) => q.options[0].score > q.options[1].score).length;
  assert.ok(left > 150 && left < 350, `right answer on the left ${left} times out of 500`);
});

test('a day before the first one, from a wrong clock, still gets questions; an empty pool gets none', () => {
  assert.equal(dailyQuestions(POOL, -30).length, 5);
  assert.deepEqual(dailyQuestions(buildDailyPool({ openings: [], bands: BANDS, positions: [] }), 1), []);
});

test('the streak grows on consecutive days, resets after a missed one, and replaying a day changes nothing', () => {
  let record = nextRecord(null, 5, [true, false, true, true, true]);
  assert.equal(record.streak, 1);
  record = nextRecord(record, 6, [true]);
  assert.deepEqual([record.streak, record.best], [2, 2]);
  assert.deepEqual(nextRecord(record, 6, [false]), record);
  record = nextRecord(record, 8, [true]);
  assert.deepEqual([record.streak, record.best], [1, 2]);
});

test('shared text gives the score away but not the answers', () => {
  assert.equal(shareText(3, [true, false, true, true, true]), 'Chess openings, the daily five No. 3: 4/5\n■□■■■\nhttps://repertoire-builder.com/daily.html');
});
