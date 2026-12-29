'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { weekOf, dayOf, visit } = require('../src/visits');
const { usernameFragment } = require('../src/usernameFragment');
const { fillToday, todayStripHtml } = require('../src/todayStrip');
const { DAY_ONE, DAYS_FORGIVEN } = require('../src/daily');

test('weeks are ISO weeks, also around New Year', () => {
  const week = (y, m, d) => weekOf(dayOf(new Date(y, m - 1, d)));
  assert.deepEqual([week(2026, 12, 29), week(2027, 1, 3), week(2027, 1, 4), week(2025, 12, 29), week(2028, 1, 2)], ['2026w53', '2026w53', '2027w01', '2026w01', '2027w52']);
});

test('a visitor is counted once as new and once as back, and only within a week', () => {
  const on = (d) => new Date(2026, 11, d);
  const first = visit(null, on(10));
  assert.deepEqual(first.events, ['new-2026w50']);
  assert.deepEqual(visit(first.record, on(10)).events, [], 'the same day is not a return');
  const back = visit(first.record, on(17));
  assert.deepEqual(back.events, ['back-2026w50']);
  assert.deepEqual(visit(back.record, on(16)).events, []);
  assert.deepEqual(visit(first.record, on(18)).events, [], 'eight days is too late');
});

test('a username goes behind the "#", keeps the rating there, and replaces a shared report', () => {
  assert.equal(usernameFragment('#band=1200-1400&r=abc', 'some_one', 'chesscom'), '#band=1200-1400&username=some_one&platform=chesscom');
  assert.equal(usernameFragment('', 'a&b', 'nonsense'), '#username=a%26b&platform=lichess');
});

/** Runs the script the page carries, against a page and a browser storage made of plain objects. */
function strip(stored, now) {
  const node = () => ({ kids: [], get firstChild() { return this.kids[0]; }, append(...k) { this.kids.push(...k); }, setAttribute(key, value) { this[key] = value; } });
  const saved = [global.document, global.localStorage];
  global.document = { createElement: node };
  global.localStorage = { getItem: (key) => (key in stored ? JSON.stringify(stored[key]) : null) };
  try {
    const box = node();
    fillToday(box, DAY_ONE, DAYS_FORGIVEN, now);
    return box.hidden ? null : box.kids.map((p) => p.kids[0] + p.kids[1].textContent);
  } finally {
    [global.document, global.localStorage] = saved;
  }
}

test('the bar for returning visitors shows a live streak and what is due, and stays away otherwise', () => {
  const now = new Date(2026, 11, 29, 12); // day 8
  assert.equal(strip({}, now), null);
  assert.equal(strip({ 'rb.daily.v1': { days: { 8: [1] }, streak: 3, last: 8 } }, now), null, 'today is played');
  assert.deepEqual(strip({ 'rb.daily.v1': { days: { 5: [1] }, streak: 3, last: 5 } }, now), ['Your streak is 3. Play today’s five']);
  assert.deepEqual(strip({ 'rb.daily.v1': { days: { 4: [1] }, streak: 3, last: 4 } }, now), ['Play today’s five'], 'the streak is over');
  const card = (dueAt) => ({ sm2: { dueAt } });
  assert.deepEqual(strip({ 'rb.drill.v2': { cards: [card('2026-12-01T00:00:00Z'), card('2027-02-01T00:00:00Z'), card(null)] } }, now), ['1 position is ready. Review']);
  assert.match(todayStripHtml(), /<section class="today" id="today"[^>]* hidden>/);
});
