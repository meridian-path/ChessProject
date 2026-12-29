'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isCommon, bestCommon, asGood, compareCommon } = require('../src/commonMoves');

const move = (san, score, half, { games = 1000, playedPct = 0.3 } = {}) => ({ san, score, scoreLo: score - half, games, playedPct });

test('only moves at least 100 games and 1 in 10 people chose are compared', () => {
  assert.equal(isCommon(move('a', 0.5, 0.01, { games: 100, playedPct: 0.1 })), true);
  assert.equal(isCommon(move('a', 0.5, 0.01, { games: 99 })), false);
  assert.equal(isCommon(move('a', 0.5, 0.01, { playedPct: 0.09 })), false);
  const { best, common } = compareCommon([move('rare', 0.7, 0.01, { playedPct: 0.05 }), move('usual', 0.5, 0.01), move('other', 0.4, 0.01)]);
  assert.equal(best.san, 'usual');
  assert.equal(common, 2);
});

test('the best one has the highest low end, so a hundred lucky games don’t win', () => {
  assert.equal(bestCommon([move('lucky', 0.58, 0.1), move('sure', 0.53, 0.01)]).san, 'sure');
  assert.equal(bestCommon([]), null);
});

test('a move is level with the best when it’s within two points or within chance', () => {
  const best = move('best', 0.55, 0.005);
  const near = move('near', 0.535, 0.005); // surely behind, by a point and a half
  const unsure = move('unsure', 0.5, 0.06); // five points behind, on few games
  const worse = move('worse', 0.5, 0.005);
  assert.deepEqual(compareCommon([worse, unsure, best, near]).level.map((m) => m.san), ['unsure', 'near']);
  assert.deepEqual(compareCommon([worse, best]).level, []);
  assert.equal(asGood(near, best), true);
  assert.equal(asGood(unsure, best), false, 'practice still counts this one as wrong');
});

test('nothing to compare gives no best move', () => {
  assert.deepEqual(compareCommon([]), { best: null, level: [], common: 0 });
});
