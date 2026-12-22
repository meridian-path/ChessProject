'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildDrillDecks, buildDeckForBand, DECK_BANDS, REQUIRED_BANDS, DECK_SIZE, MIN_MOVE_GAMES, MIN_DECK_CARDS } = require('../src/buildDrillDecks');
const { posKeyFor } = require('../src/bandShards');
const { seedFromOpeningDeck } = require('../src/drillDeck');

const OPENING = {
  slug: 'italian-game', name: 'Italian Game', side: 'white', ecoHint: 'C50',
  line: [{ uci: 'e2e4', san: 'e4' }, { uci: 'e7e5', san: 'e5' }, { uci: 'g1f3', san: 'Nf3' }, { uci: 'b8c6', san: 'Nc6' }, { uci: 'f1c4', san: 'Bc4' }],
};
const LINE = OPENING.line.map((p) => p.uci);

// One record per position: [white, draws, black, balanced x3, {uci: [white, draws, black, balanced x3, ratingSum, ratingN]}]
function record(moves) {
  const all = {};
  const total = [0, 0, 0];
  for (const [uci, w, d, b] of moves) {
    all[uci] = [w, d, b, w, d, b, 1700, 1];
    total[0] += w; total[1] += d; total[2] += b;
  }
  return [...total, ...total, all];
}

function fixtureAggregates({ family = 'some-other-family', bands = DECK_BANDS } = {}) {
  const positions = {
    [posKeyFor(LINE).posKey]: record([['f8c5', 500, 50, 450], ['g8f6', 300, 30, 270], ['a7a6', 20, 0, 5]]),
    [posKeyFor([...LINE, 'f8c5']).posKey]: record([
      ['c2c3', 300, 20, 180], //  the best supported score
      ['b2b4', 60, 0, 20], //     scores higher, but on too few games
      ['d2d3', 200, 50, 250],
    ]),
    [posKeyFor([...LINE, 'g8f6']).posKey]: record([['d2d3', 260, 20, 200], ['f3g5', 60, 0, 50]]),
  };
  const data = { positions: Object.fromEntries(bands.map((b) => [b, { blitz: positions }])), pathIndex: {} };
  return {
    manifest: { shards: [{ file: 'root.json' }, { file: `f/${family}.json` }] },
    root: { positions: {}, pathIndex: {} },
    family: (slug) => (slug === family ? data : null),
  };
}

test('buildDeckForBand: the opening\'s own moves first, then the best-supported answer to each common reply', () => {
  const cards = buildDeckForBand({ aggregates: fixtureAggregates(), opening: OPENING, band: '1600-1800' });
  assert.deepEqual(cards.map((c) => [c.kind, c.answerSan]), [['line', 'e4'], ['line', 'Nf3'], ['line', 'Bc4'], ['reply', 'c3'], ['reply', 'd3']]);
  assert.ok(cards.length <= DECK_SIZE);
  const vsBc5 = cards[3];
  assert.deepEqual(vsBc5.play, [...LINE, 'f8c5']);
  assert.ok(vsBc5.moves.find((m) => m.uci === 'c2c3').games >= MIN_MOVE_GAMES);
});

test('buildDrillDecks: an opening too thin at any rating from 1400 up is left out, so no visitor meets an empty deck', () => {
  assert.equal(buildDrillDecks({ aggregates: fixtureAggregates(), openings: [OPENING] }).length, 1);
  const thin = fixtureAggregates({ bands: DECK_BANDS.filter((b) => b !== REQUIRED_BANDS[0]) });
  assert.ok(buildDeckForBand({ aggregates: thin, opening: OPENING, band: REQUIRED_BANDS[0] }).length < MIN_DECK_CARDS);
  assert.deepEqual(buildDrillDecks({ aggregates: thin, openings: [OPENING] }), []);
});

test('buildDrillDecks: too few games below 1400 leaves that rating out and practice uses the next one up', () => {
  const [deck] = buildDrillDecks({ aggregates: fixtureAggregates({ bands: REQUIRED_BANDS }), openings: [OPENING] });
  assert.deepEqual(Object.keys(deck.bands), REQUIRED_BANDS);
  const cards = seedFromOpeningDeck(deck, 'u1200');
  assert.ok(cards.length >= MIN_DECK_CARDS);
  assert.ok(cards.every((c) => c.band === '1400-1600'), 'the cards say which rating they come from');
  assert.ok(seedFromOpeningDeck(deck, '2000+').every((c) => c.band === '2000+'));
});
