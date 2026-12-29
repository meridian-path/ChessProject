'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildDrillDecks, practiceOpenings, positionNames, buildDeckForBand, positionReader, DECK_BANDS, DECK_SIZE, MIN_DECK_CARDS, MIN_DECK_BANDS } = require('../src/buildDrillDecks');
const { COMMON_GAMES } = require('../src/commonMoves');
const { posKeyFor } = require('../src/bandShards');
const { seedFromOpeningDeck } = require('../src/drillDeck');
const { buildEcoDataset } = require('../src/ecoData');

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

test('positionReader: any counted position, scored for the side to move', () => {
  const look = positionReader(fixtureAggregates());
  const { total, moves } = look('1600-1800', LINE);
  assert.equal(total, 1625);
  assert.deepEqual(moves.map((m) => m.san), ['Bc5', 'Nf6', 'a6']);
  assert.ok(Math.abs(moves[0].score - 0.475) < 1e-9, 'Black won 450 and drew 50 of 1000');
  assert.deepEqual(look('1600-1800', ['a2a3']).moves, []);
});

test('buildDeckForBand: the opening\'s own moves first, then the best-supported answer to each common reply', () => {
  const cards = buildDeckForBand({ aggregates: fixtureAggregates(), opening: OPENING, band: '1600-1800' });
  assert.deepEqual(cards.map((c) => [c.kind, c.answerSan]), [['line', 'e4'], ['line', 'Nf3'], ['line', 'Bc4'], ['reply', 'c3'], ['reply', 'd3']]);
  assert.ok(cards.length <= DECK_SIZE);
  const vsBc5 = cards[3];
  assert.deepEqual(vsBc5.play, [...LINE, 'f8c5']);
  assert.ok(vsBc5.moves.find((m) => m.uci === 'c2c3').games >= COMMON_GAMES);
});

// The positions that follow, so there are replies enough to practice from either side.
function bothSides(options) {
  const aggregates = fixtureAggregates(options);
  const data = aggregates.family('some-other-family');
  for (const byBand of Object.values(data.positions)) {
    const { blitz } = byBand;
    for (const [reply, answer] of [['c2c3', 'g8f6'], ['d2d3', 'd7d6'], ['b2b4', 'c5b4']]) {
      blitz[posKeyFor([...LINE, 'f8c5', reply]).posKey] = record([[answer, 200, 20, 260], ['a7a6', 60, 0, 40]]);
    }
    blitz[posKeyFor([...LINE, 'f8c5', 'c2c3', 'g8f6']).posKey] = record([['d2d4', 250, 20, 200], ['e1g1', 60, 0, 50]]);
  }
  return aggregates;
}

test('buildDrillDecks: every opening can be played from either side when there are games enough', () => {
  const decks = buildDrillDecks({ aggregates: bothSides(), openings: [OPENING] });
  assert.deepEqual(decks.map((d) => [d.slug, d.name, d.side, d.opening]), [
    ['italian-game', 'Italian Game', 'white', 'italian-game'],
    ['vs-italian-game', 'Against the Italian Game', 'black', 'italian-game'],
  ]);
  for (const deck of decks) {
    for (const cards of Object.values(deck.bands)) {
      assert.ok(cards.length >= MIN_DECK_CARDS && cards.length <= DECK_SIZE);
      assert.ok(cards.every((c) => (c.play.length % 2 === 0) === (deck.side === 'white')), 'only that side’s moves are asked');
    }
  }
});

test('buildDrillDecks: an opening with too few games at most ratings is left out', () => {
  const thin = bothSides({ bands: DECK_BANDS.slice(0, MIN_DECK_BANDS - 1) });
  assert.deepEqual(buildDrillDecks({ aggregates: thin, openings: [OPENING] }), []);
});

test('buildDrillDecks: a rating with too few games is left out and practice uses the next one up', () => {
  const [deck] = buildDrillDecks({ aggregates: bothSides({ bands: DECK_BANDS.slice(-MIN_DECK_BANDS) }), openings: [OPENING] });
  assert.deepEqual(Object.keys(deck.bands), DECK_BANDS.slice(-MIN_DECK_BANDS));
  const cards = seedFromOpeningDeck(deck, 'u1200');
  assert.ok(cards.length >= MIN_DECK_CARDS);
  assert.ok(cards.every((c) => c.band === DECK_BANDS[DECK_BANDS.length - MIN_DECK_BANDS]), 'the cards say which rating they come from');
});

test('the openings to practice are the ones with a page, then the bigger families, each once and none named after a first move', () => {
  const { lines } = buildEcoDataset();
  const openings = practiceOpenings(lines);
  assert.equal(new Set(openings.map((o) => o.slug)).size, openings.length);
  assert.equal(openings[0].name, 'Italian Game');
  assert.ok(openings.some((o) => o.name === 'Vienna Game'));
  assert.ok(!openings.some((o) => o.name === "King's Pawn Game"));
  assert.ok(openings.every((o) => o.href && o.line.length > 0));
});

test('a position gets its variation’s name, and the answer the name it makes', () => {
  const { lines } = buildEcoDataset();
  const [deck] = buildDrillDecks({ aggregates: bothSides(), openings: [OPENING], names: positionNames(lines) });
  const cards = deck.bands['1600-1800'];
  assert.equal(cards.find((c) => c.play.join() === [...LINE, 'f8c5'].join()).at, 'Giuoco Piano');
  assert.ok(!cards.some((c) => c.at === "King's Pawn Game"), 'a name from before the opening is not used');
  assert.ok(cards.filter((c) => c.kind === 'line').every((c) => !c.at && !c.to), 'the way in needs no name');
});
