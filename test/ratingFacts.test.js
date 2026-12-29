'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const facts = require('../src/ratingFacts');
const { buildWinRates } = require('../src/winRates');
const { bestAnswer } = require('../src/buildDrillDecks');
const { BANDS, sampleEntries, lookAt } = require('./helpers/sampleWinRates');

const TOTALS = Object.fromEntries(BANDS.map((b) => [b, { white: 50000, draws: 4000, black: 46000 }]));

function rates(scores) {
  return buildWinRates({ entries: sampleEntries(scores), totals: TOTALS });
}

test('repliesAt: common replies only, scored for the other side, with the usual move and the best one', () => {
  const look = lookAt({
    e2e4: [['c7c5', 'c5', 6000, 52], ['e7e5', 'e5', 3800, 47], ['a7a6', 'a6', 200, 30]],
    'e2e4 c7c5': [['g1f3', 'Nf3', 3000, 48], ['d2d4', 'd4', 2000, 56], ['h2h4', 'h4', 50, 90]],
  });
  const replies = facts.repliesAt({ look, band: '1600-1800', play: ['e2e4'] });
  assert.deepEqual(replies.map((r) => [r.label, r.share, r.score]), [['1...c5', 60, 48], ['1...e5', 38, 53]], '2% is too rare to list');
  assert.equal(replies[0].popular.label, '2. Nf3');
  assert.equal(replies[0].answer.label, '2. d4', 'h4 scores more, from too few games');
  assert.equal(replies[1].answer, null, 'nothing known after 1...e5');
  assert.deepEqual(facts.repliesAt({ look, band: '1600-1800', play: ['e2e4'], except: 'c7c5' }).map((r) => r.label), ['1...e5']);
});

test('reachOf: multiplies only the other side\'s moves', () => {
  const winRates = rates();
  const italian = winRates.rows.find((r) => r.slug === 'italian-game');
  const look = lookAt({
    e2e4: [['e7e5', 'e5', 500, 50], ['c7c5', 'c5', 500, 50]],
    'e2e4 e7e5 g1f3': [['b8c6', 'Nc6', 800, 50], ['d7d6', 'd6', 200, 50]],
  });
  const reach = facts.reachOf({ look, band: '1600-1800', row: italian });
  assert.equal(reach.share, 40);
  assert.deepEqual(reach.steps.map((s) => [s.label, s.share]), [['1...e5', 50], ['2...Nc6', 80]]);
});

test('replyShifts: names a reply that changed, and leaves out a change that could be luck', () => {
  const winRates = rates();
  const caro = winRates.rows.find((r) => r.slug === 'caro-kann-defense');
  const at = (d4, nf3, nc3) => ({ 'e2e4 c7c6': [['d2d4', 'd4', d4, 50], ['g1f3', 'Nf3', nf3, 50], ['b1c3', 'Nc3', nc3, 50]] });
  const look = lookAt({}, { '1400-1600': at(3000, 5000, 2000), '1600-1800': at(5000, 3050, 1950) });
  const shifts = facts.replyShifts({ look, row: caro, band: '1600-1800', than: '1400-1600' });
  assert.deepEqual(shifts.map((s) => [s.label, s.was, s.share]), [['2. d4', 30, 50], ['2. Nf3', 50, 30.5]]);
});

test('crowdFavorite and levelWithBest: the most played opening keeps its place, and a near miss counts as level', () => {
  const winRates = rates({ 'scotch-game': [56, 4000], 'italian-game': [51, 20000], 'ruy-lopez': [55.5, 4000] });
  const crowd = facts.crowdFavorite(winRates, '1600-1800', 'white');
  assert.deepEqual([crowd.row.slug, crowd.place, crowd.of], ['italian-game', 3, 3]);
  assert.deepEqual(facts.levelWithBest(winRates, '1600-1800', 'white').map((r) => r.slug), ['ruy-lopez']);
  assert.ok(facts.farApart(winRates.rows.find((r) => r.slug === 'scotch-game').bands['1600-1800'], crowd.row.bands['1600-1800']));
});

test('unlikeElsewhere: only a gap wider than both margins is worth a line', () => {
  const winRates = rates({ 'scotch-game': [53, 5000], 'italian-game': [53, 5000] });
  assert.deepEqual(facts.unlikeElsewhere(winRates, '1600-1800', 'white'), []);
  const scotch = winRates.rows.find((r) => r.slug === 'scotch-game');
  scotch.bands['1600-1800'] = { ...scotch.bands['1600-1800'], score: 47 };
  const [found] = facts.unlikeElsewhere(winRates, '1600-1800', 'white');
  assert.deepEqual([found.row.slug, found.gap, found.other.score], ['scotch-game', -6, 53]);
  assert.deepEqual(facts.unlikeElsewhere(winRates, '1400-1600', 'white'), [], 'one odd rating out of three doesn\'t make the others odd');
});

test('bestAnswer: the pages and the practice decks teach by one rule', () => {
  const m = (uci, games, playedPct, scoreLo) => ({ uci, games, playedPct, scoreLo });
  assert.equal(bestAnswer([m('a', 500, 0.5, 0.5), m('b', 300, 0.3, 0.52), m('c', 90, 0.15, 0.7), m('d', 200, 0.05, 0.8)]).uci, 'b');
  assert.equal(bestAnswer([]), null);
});
