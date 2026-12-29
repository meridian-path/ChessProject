'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { indexPositions, countLines, mostPlayed, ranked, bestLine, hasEnoughResults } = require('../src/lineResults');
const { family, indexOf, keyOf } = require('./helpers/namedLines');

const count = (rows, side, opts) => countLines(family(rows), side, indexOf(rows, opts));

test('indexPositions: adds a position up over ratings, speeds and shards, and knows how many games it may be missing', () => {
  const key = keyOf('e4 c5');
  const aggregates = {
    manifest: { bands: ['u1200', '2000+'], pools: ['bullet', 'blitz'], minGames: 50, shards: [{ file: 'root.json' }, { file: 'f/sicilian-defense.json' }] },
    root: { positions: { u1200: { blitz: { [key]: [30, 5, 25, 0, 0, 0, {}] } } } },
    family: () => ({ positions: { '2000+': { blitz: { [key]: [40, 10, 50, 0, 0, 0, {}] }, bullet: { [key]: [100, 0, 100, 0, 0, 0, {}] } } } }),
  };
  const { at, unseen } = indexPositions(aggregates);
  assert.deepEqual(at.get(key), { white: 170, draws: 15, black: 175, hidden: 49 }, 'one of the four groups is missing, so up to 49 games are');
  assert.equal(unseen, 4 * 49);
});

test('countLines: win rate and score are for the side whose opening it is', () => {
  const rows = [['Sicilian Defense', 'e4 c5', 450, 100, 450], ['Sicilian Defense: Kan Variation', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6', 300, 100, 600]];
  const black = count(rows, 'black').main[1];
  assert.deepEqual([black.games, black.win, black.score, black.picker], [1000, 60, 65, 'black']);
  assert.ok(Math.abs(black.half - 2.8) < 0.1);
  const white = count(rows, 'white').main[1];
  assert.deepEqual([white.win, white.score], [30, 35]);
});

test('countLines: two move orders to one position get the same result, and one name gets one row', () => {
  const rows = [
    ['Test Opening', 'd4 d5', 5000, 0, 5000],
    ['Test Opening: Exchange', 'd4 d5 c4 e6 Nc3 Nf6', 600, 0, 400],
    ['Test Opening: Exchange', 'd4 Nf6 c4 e6 Nc3 d5'],
    ['Test Opening: Exchange', 'd4 d5 c4 e6 Nc3 Nf6 Bg5', 300, 0, 200],
  ];
  const results = count(rows, 'white');
  assert.deepEqual(results.main.map((r) => r.label), ['Test Opening', 'Exchange']);
  assert.deepEqual(results.later.map((r) => [r.label, r.games]), [['Exchange, 3... d5', 1000], ['Exchange, 4. Bg5', 500]]);
  assert.equal(results.counted, 4);
  assert.equal(results.uncounted.length, 0);
});

test('countLines: a counted position with no name of its own goes by its last move', () => {
  const rows = [["Petrov's Defense", 'e4 e5 Nf3 Nf6', 900, 0, 900], ["Petrov's Defense", 'e4 e5 Nf3 Nf6 Nxe5 d6', 500, 0, 500], ["Petrov's Defense: Rare", 'e4 e5 Nf3 Nf6 a3']];
  const results = count(rows, 'black');
  assert.deepEqual(results.main.map((r) => r.label), ["Petrov's Defense", '3... d6']);
  assert.equal(mostPlayed(results), null, 'the opening itself and nameless positions are no variation');
  assert.deepEqual(results.uncounted.map((l) => l.name), ["Petrov's Defense: Rare"]);
});

test('mostPlayed: not sure when the games left out of the count could change the answer', () => {
  const rows = [['Test Opening', 'd4 d5', 5000, 0, 5000], ['Test Opening: A', 'd4 d5 c4', 1000, 0, 1000], ['Test Opening: B', 'd4 d5 Nf3', 900, 0, 900]];
  assert.equal(mostPlayed(count(rows, 'white')).name, 'A');
  assert.equal(mostPlayed(count(rows, 'white')).sure, true);
  assert.equal(mostPlayed(count(rows, 'white', { hidden: 300 })).sure, false, 'B could have 300 more');
  const unseen = [...rows, ['Test Opening: C', 'd4 d5 a3']];
  assert.equal(mostPlayed(count(unseen, 'white', { unseen: 882 })).sure, true);
  assert.equal(mostPlayed(count(unseen, 'white', { unseen: 2100 })).sure, false, 'C could have more than A');
});

const CHOICES = [
  ['Test Defense', 'e4 e5 Nf3 Nf6', 9000, 0, 9000],
  ['Test Defense: Good', 'e4 e5 Nf3 Nf6 Nxe5 Nc6', 900, 0, 1100],
  ['Test Defense: Good, Accepted', 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6', 550, 0, 750],
  ['Test Defense: Bad', 'e4 e5 Nf3 Nf6 Nxe5 Nxe4', 1200, 0, 800],
  ['Test Defense: Theirs', 'e4 e5 Nf3 Nf6 d4', 500, 0, 1500],
];

test('bestLine: clear only when every rival is outside the margins, and the choice itself beats its own continuation', () => {
  const answer = bestLine(count(CHOICES, 'black'), 'black');
  assert.equal(answer.verdict, 'clear');
  assert.equal(answer.best.name, 'Good', 'Good, Accepted scores higher but starts with the same choice');
  assert.equal(answer.next.name, 'Bad');

  const close = CHOICES.map((row) => (row[0].endsWith('Bad') ? [row[0], row[1], 905, 0, 1095] : row));
  const second = bestLine(count(close, 'black'), 'black');
  assert.equal(second.verdict, 'close');
  assert.equal(second.next.name, 'Bad');
});

test('bestLine: a position without a name still counts as a rival', () => {
  const rows = [...CHOICES, ['Test Defense', 'e4 e5 Nf3 Nf6 Nxe5 d6', 900, 0, 1100]];
  assert.equal(bestLine(count(rows, 'black'), 'black').verdict, 'close');
});

test('bestLine and ranked: under 1,000 games nothing is ranked, and the other side’s moves are kept apart', () => {
  const rows = [...CHOICES, ['Test Defense: Lucky', 'e4 e5 Nf3 Nf6 Nxe5 Qe7', 100, 0, 899]];
  const results = count(rows, 'black');
  assert.deepEqual(ranked(results, 'black').map((r) => r.name), ['Good, Accepted', 'Good', 'Bad']);
  assert.deepEqual(ranked(results, 'white').map((r) => r.name), ['Theirs']);
  assert.equal(bestLine(results, 'white').verdict, 'few', 'one line has nothing to be better than');
});

test('hasEnoughResults: five lines with 100 games, one of them with 1,000', () => {
  const rows = [
    ['Test Opening', 'd4 d5', 600, 0, 600],
    ...['a3', 'b3', 'c3'].map((m) => [`Test Opening: ${m}`, `d4 d5 ${m}`, 50, 0, 50]),
  ];
  const fifth = (games) => ['Test Opening: h3', 'd4 d5 h3', games, 0, 0];
  assert.equal(hasEnoughResults(count([...rows, fifth(100)], 'white')), true);
  assert.equal(hasEnoughResults(count([...rows, fifth(99)], 'white')), false);
  assert.equal(hasEnoughResults(count([['Test Opening', 'd4 d5', 400, 0, 599], ...rows.slice(1), fifth(100)], 'white')), false);
});
