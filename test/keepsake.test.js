'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { collect, check, describe, merge, pack, unpack } = require('../src/keepsake');
const { createRepertoire } = require('../src/repertoireModel');
const { newCardState } = require('../src/scheduler');
const { OPENING_CODES } = require('../src/tierMaker');

const card = (id, dueAt, extra = {}) => ({ id, band: '1600-1800', pool: 'blitz', side: 'white', source: 'opening-deck', play: ['e2e4', 'e7e5'], answerUci: 'g1f3', answerSan: 'Nf3', decks: ['italian-game'], sm2: { ...newCardState(), rep: 2, dueAt }, ...extra });
const repertoire = (name) => createRepertoire({ name, side: 'white', band: '1600-1800', pool: 'blitz' });
const code = Object.values(OPENING_CODES)[0];

function browser(values) {
  const store = new Map(Object.entries(values).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const read = (key) => store.get(key) ?? null;
  return { read, take: (copy) => Object.entries(merge(read, copy)).forEach(([k, v]) => store.set(k, v)), get: (key) => JSON.parse(store.get(key)) };
}

test('a copy goes into a link and comes back the same', async () => {
  const made = repertoire('Mine');
  const from = browser({
    'rb.daily.v1': { days: { 1: [1, 1, 0, 1, 0], 2: [1, 1, 1, 1, 1] }, streak: 2, best: 2, last: 2 },
    'rb.drill.v2': { v: 2, cards: [card('a', '2027-01-05T00:00:00.000Z'), card('new', null)] },
    'rb.repertoires.v1': [made],
    'rb.tierlist': `${code}....`,
    'rb.traps.v1': { best: 7, last: 5 },
  });
  const copy = collect(from.read);
  assert.deepEqual(describe(copy), ['2 days of the daily five, with a best streak of 2', '1 position you’ve practiced, and when to see it again', '1 repertoire', 'Your tier list, with 1 opening ranked', 'Your best score in the trap quiz: 7']);
  const text = await pack(copy);
  assert.match(text, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(await unpack(`https://repertoire-builder.com/keep.html#restore=${text}`), copy);

  const to = browser({});
  to.take(await unpack(text));
  assert.deepEqual(collect(to.read), copy, 'an empty browser ends up with the same things');
});

test('bringing a copy back never loses what is already there', () => {
  const mine = repertoire('Mine');
  const older = { ...mine, name: 'Older', updated: '2020-01-01T00:00:00.000Z' };
  const here = browser({
    'rb.daily.v1': { days: { 9: [1, 1, 1, 1, 1] }, streak: 1, best: 4, last: 9, open: { day: 10, moves: ['e2e4'] } },
    'rb.drill.v2': { v: 2, cards: [card('a', '2027-03-01T00:00:00.000Z', { decks: ['ruy-lopez'] }), card('b', null)] },
    'rb.repertoires.v1': [mine],
    'rb.tierlist': `.${code}...`,
    'rb.traps.v1': { best: 9, last: 2 },
  });
  here.take(check({ v: 1, daily: { days: { 7: [1], 8: [1] }, streak: 6, best: 6, last: 8 }, cards: [card('a', '2027-01-05T00:00:00.000Z'), card('c', '2027-01-06T00:00:00.000Z')], repertoires: [older, repertoire('Other')], tiers: `${code}....`, traps: 3 }));
  assert.deepEqual(here.get('rb.daily.v1'), { days: { 7: [1], 8: [1], 9: [1, 1, 1, 1, 1] }, streak: 1, best: 6, last: 9, open: { day: 10, moves: ['e2e4'] } });
  const cards = here.get('rb.drill.v2').cards;
  assert.deepEqual(cards.map((c) => [c.id, c.sm2.dueAt]), [['a', '2027-03-01T00:00:00.000Z'], ['b', null], ['c', '2027-01-06T00:00:00.000Z']]);
  assert.deepEqual(cards[0].decks, ['ruy-lopez', 'italian-game']);
  assert.deepEqual(here.get('rb.repertoires.v1').map((r) => r.name), ['Mine', 'Other']);
  assert.equal(here.read('rb.tierlist'), `.${code}...`);
  assert.equal(here.get('rb.traps.v1').best, 9);
});

test('a copy that isn’t one, or has been changed, brings nothing in', async () => {
  for (const text of ['', 'hello there', '#restore=AAAAAAAAAAAAAAAAAAAAAAAAAAAA', `#restore=${await pack({ v: 99 })}`]) assert.equal(await unpack(text), null, text);
  const odd = check({ v: 1, daily: { days: { x: [1], 3: 'no', '<b>': [1] } }, cards: [{ id: '<img>' }, 5], repertoires: [{ id: 'x' }, null], tiers: 'zzz', traps: '<script>' });
  assert.deepEqual(odd, { v: 1, daily: null, cards: [], repertoires: [], tiers: null, traps: null });
  assert.deepEqual(describe(odd), []);
  const huge = await pack({ v: 1, filler: 'a'.repeat(6e6) });
  assert.equal(await unpack(huge), null, 'a small link can’t unpack into something enormous');
});
