'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const deckOf = require('../src/drillDeck');
const { buildLeakReport } = require('../src/leakModel');
const { posKeyFor } = require('../src/bandShards');
const { newCardState } = require('../src/scheduler');

const NOW = new Date('2026-12-28T12:00:00.000Z');
const days = (n) => new Date(NOW.getTime() + n * 86400000);

function card(id, extra = {}) {
  return {
    id, play: [], answerUci: 'e2e4', answerSan: 'e4', side: 'white', band: '1600-1800', pool: 'blitz',
    openingSlug: 'italian-game', openingName: 'Italian Game', source: 'opening-deck', decks: ['italian-game'], sm2: newCardState(), ...extra,
  };
}
const due = (id, n, extra = {}) => card(id, { sm2: { rep: 1, ef: 2.5, intervalDays: 1, dueAt: days(n).toISOString(), lapses: 0, stuck: false }, ...extra });
const deck = (...cards) => ({ v: 2, cards });
const ids = (cards) => cards.map((c) => c.id);

const built = (slug, answerUci, answerSan) => ({
  v: 1, slug, name: slug, side: 'white',
  bands: { '1600-1800': [
    { kind: 'line', play: [], answerUci: 'e2e4', answerSan: 'e4', moves: [] },
    { kind: 'line', play: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], answerUci, answerSan, moves: [] },
  ] },
});

test('a saved deck reads back, one broken card is dropped, and a broken save is a new deck', () => {
  const saved = deck(card('a'), due('b', 3));
  assert.deepEqual(deckOf.parseDeck(JSON.stringify(saved)), saved);
  assert.deepEqual(ids(deckOf.parseDeck(JSON.stringify(deck(card('a'), card('b', { answerUci: 7 }), card('c', { side: 'red' }), null))).cards), ['a']);
  for (const raw of [null, '', 'not json', '[]', '{"cards":3}']) assert.deepEqual(deckOf.parseDeck(raw), deckOf.newDeck());
});

test('a deck saved before the practice page was rebuilt keeps its cards and their review dates', () => {
  const old = due('a', -1);
  delete old.decks;
  const read = deckOf.parseDeck(JSON.stringify({ v: 2, migratedV1: true, cards: [old] }));
  assert.deepEqual(ids(deckOf.dueCards(read, NOW)), ['a']);
  assert.deepEqual(ids(deckOf.cardsIn(read, 'italian-game')), ['a']);
});

test('due cards come longest wait first, and one never asked is not due', () => {
  assert.deepEqual(ids(deckOf.dueCards(deck(card('new'), due('late', -1), due('later', 2), due('latest', -5)), NOW)), ['latest', 'late']);
});

test('the next review is the soonest card still to come', () => {
  assert.equal(deckOf.nextReviewAt(deck(card('a'), due('b', -1)), NOW), null);
  assert.deepEqual(deckOf.nextReviewAt(deck(due('a', 6), due('b', 1), due('c', -1)), NOW), days(1));
});

test('an answer moves only that card, and missing it twice puts it with the ones you keep missing', () => {
  let d = deck(card('a'), card('b'));
  d = deckOf.applyGrade(d, 'a', 4, NOW);
  assert.ok(deckOf.isKnown(d.cards[0]));
  assert.ok(!deckOf.isReady(d.cards[0], NOW));
  assert.deepEqual(d.cards[1], card('b'));
  d = deckOf.applyGrade(deckOf.applyGrade(d, 'b', 2, NOW), 'b', 0, days(2));
  assert.deepEqual(ids(deckOf.missedCards(d)), ['b']);
  assert.ok(!deckOf.isKnown(d.cards[1]));
  assert.throws(() => deckOf.applyGrade(d, 'nope', 4, NOW), /no card/);
});

test('two openings share a first move as one card, and a position they answer differently as two', () => {
  const italian = deckOf.syncDeck(deckOf.newDeck(), 'italian-game', deckOf.seedFromOpeningDeck(built('italian-game', 'f1c4', 'Bc4'), '1600-1800'));
  const graded = deckOf.applyGrade(italian.deck, italian.cards[0].id, 4, NOW);
  const ruy = deckOf.syncDeck(graded, 'ruy-lopez', deckOf.seedFromOpeningDeck(built('ruy-lopez', 'f1b5', 'Bb5'), '1600-1800'));
  assert.equal(ruy.deck.cards.length, 3);
  assert.deepEqual(ruy.cards.map((c) => c.answerSan), ['e4', 'Bb5']);
  assert.ok(deckOf.isKnown(ruy.cards[0]), 'knowing 1. e4 from one opening counts in the other');
  assert.equal(deckOf.cardsIn(deckOf.parseDeck(JSON.stringify(ruy.deck)), 'italian-game').length, 2);
});

test('opening a deck again keeps progress, drops what is gone, and starts a changed answer over', () => {
  const start = deckOf.syncDeck(deckOf.newDeck(), 'mine-1', [card('a'), card('b'), card('c')]).deck;
  const known = ['a', 'b', 'c'].reduce((d, id) => deckOf.applyGrade(d, id, 4, NOW), start);
  const { deck: next, cards } = deckOf.syncDeck(known, 'mine-1', [card('a'), card('b', { answerUci: 'd2d4', answerSan: 'd4' }), card('d')]);
  assert.deepEqual(ids(next.cards), ['a', 'b', 'd']);
  assert.deepEqual(ids(cards), ['a', 'b', 'd']);
  assert.deepEqual(next.cards.map(deckOf.isKnown), [true, false, false]);
});

test('practicing at another rating leaves what is known at the first one alone', () => {
  const low = deckOf.syncDeck(deckOf.newDeck(), 'italian-game', [card('low')]).deck;
  const { deck: both } = deckOf.syncDeck(low, 'italian-game', [card('high', { band: '2000+' })]);
  assert.deepEqual(ids(both.cards), ['low', 'high']);
});

test('the deck stops growing at its limit', () => {
  const many = Array.from({ length: deckOf.MAX_DECK_CARDS + 5 }, (_, i) => card(`c${i}`));
  assert.equal(deckOf.syncDeck(deckOf.newDeck(), 'x', many).deck.cards.length, deckOf.MAX_DECK_CARDS);
});

test('lines are played to the end before the next one starts', () => {
  const at = (id, play, answerUci) => card(id, { play: play.split(' ').filter(Boolean), answerUci });
  const cards = [
    at('main2', 'e2e4 e7e5 g1f3 b8c6', 'f1c4'), at('side', 'e2e4 c7c5', 'g1f3'), at('first', '', 'e2e4'),
    at('main1', 'e2e4 e7e5', 'g1f3'), at('stray', 'd2d4 d7d5', 'c2c4'),
  ];
  const order = ids(deckOf.playOrder(cards));
  assert.equal(order[0], 'first');
  assert.equal(order.indexOf('main2'), order.indexOf('main1') + 1);
  assert.equal(new Set(order).size, 5);
  assert.ok(deckOf.follows(cards[2], cards[3]));
  assert.ok(!deckOf.follows(cards[2], cards[4]));
});

test('a rating without a deck uses the next one up, then the next one down', () => {
  assert.equal(deckOf.nearestBand({ '1400-1600': 1, '2000+': 1 }, 'u1200'), '1400-1600');
  assert.equal(deckOf.nearestBand({ '1400-1600': 1, '1600-1800': 1 }, '2000+'), '1600-1800');
  assert.equal(deckOf.nearestBand({}, '2000+'), null);
  assert.deepEqual(deckOf.seedFromOpeningDeck({ slug: 'x', bands: {} }, '2000+'), []);
});

test('a report gives one card per leak, answered with the move that scores best', () => {
  const { posKey } = posKeyFor(['e2e4']);
  const stat = (uci, san, bandGames, score) => ({ uci, san, bandGames, score, scoreLo: score - 0.02, scoreHi: score + 0.02 });
  const report = buildLeakReport({
    band: '1600-1800', pool: 'blitz', username: 'tester', gamesFetched: 300, gamesUsable: 280, gamesInCoverage: 200,
    leaks: [{
      id: 'leak-1', rank: 0, color: 'white', play: ['e2e4'], posKey, ply: 1,
      yourMove: { ...stat('e7e5', 'e5', 100, 0.4), yourCount: 30 }, bandMove: stat('c7c5', 'c5', 5000, 0.55), costPer100: 2.4,
      opening: { name: 'Italian Game', eco: 'C50', slug: null }, links: { opening: null, drill: 'drill.html', builder: 'repertoire-builder.html' },
    }],
  });
  const cards = deckOf.seedFromLeakReport(report);
  assert.equal(cards.length, 1);
  assert.deepEqual([cards[0].answerUci, cards[0].answerSan, cards[0].source, cards[0].id], ['c7c5', 'c5', 'leak', `1600-1800|white|${posKey}`]);
  const saved = deckOf.syncDeck(deckOf.newDeck(), deckOf.REPORT_DECK, cards).deck;
  assert.equal(deckOf.parseDeck(JSON.stringify(saved)).cards.length, 1, 'the card survives a save');
});

test('a repertoire asks only for its own side’s moves, the shortest lines first', () => {
  const root = { uci: null, children: [{ uci: 'e2e4', children: [
    { uci: 'e7e5', children: [{ uci: 'g1f3', children: [{ uci: 'b8c6', children: [{ uci: 'f1c4', children: [] }] }] }] },
    { uci: 'c7c5', children: [{ uci: 'c2c3', children: [] }] },
  ] }] };
  const rep = { v: 1, side: 'white', band: '1600-1800', pool: 'blitz', name: 'Mine', root };
  const cards = deckOf.seedFromRepertoire(rep);
  assert.deepEqual(cards.map((c) => c.answerSan), ['e4', 'Nf3', 'c3', 'Bc4']);
  assert.deepEqual(cards.map((c) => c.play.length), [0, 2, 2, 4]);
  assert.equal(deckOf.seedFromRepertoire(rep, { count: 2 }).length, 2);
  assert.deepEqual(deckOf.seedFromRepertoire({ ...rep, side: 'black' }).map((c) => c.answerSan), ['e5', 'Nc6']);
  assert.deepEqual(deckOf.seedFromRepertoire({ ...rep, root: { uci: null, children: [] } }), []);
});
