'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TIER_NAMES, OPENING_CODES, emptyList, encodeList, decodeList, countList, tierOf, place, compareLists } = require('../src/tierMaker');
const { OPENING_VIDEOS } = require('../src/openingVideos');
const { videoHtml, lessonHtml } = require('../src/videoLesson');

test('a list survives the trip through a link, in order', () => {
  const list = { ...emptyList(), S: ['ruy-lopez', 'dutch-defense'], C: ['bird-opening'] };
  assert.equal(encodeList(list), 'cD...k.');
  assert.deepEqual(decodeList(encodeList(list)), list);
});

test('every letter in a link means one opening, and shared links keep working', () => {
  const codes = Object.values(OPENING_CODES);
  assert.equal(new Set(codes).size, codes.length);
  codes.forEach((c) => assert.match(c, /^[a-zA-Z0-9]$/));
  // Changing any of these breaks links people have already sent.
  assert.equal(codes.join(''), 'abcdefghijklmnopqrstuvwxyzABCDEFG');
  Object.keys(OPENING_VIDEOS).forEach((slug) => assert.ok(OPENING_CODES[slug], `${slug} needs a letter`));
});

test('a broken or tampered link never does more than drop what it cannot read', () => {
  for (const bad of ['', null, 'abc', 'a.b.c.d', '....', '?.!.<>..', 'a.b.c.d.e.f']) assert.equal(decodeList(bad), null, String(bad));
  assert.deepEqual(decodeList('aa.a.?b..'), { ...emptyList(), S: ['queens-gambit'], B: ['scotch-game'] }, 'a repeat counts once');
  assert.deepEqual(decodeList('ab....', ['scotch-game']), { ...emptyList(), S: ['scotch-game'] }, 'an opening the page does not have is dropped');
});

test('placing an opening moves it, keeps it in one tier and leaves the old list alone', () => {
  const list = { ...emptyList(), S: ['a', 'b', 'c'], B: ['d'] };
  assert.deepEqual(place(list, 'a', 'B', 0).B, ['a', 'd']);
  assert.deepEqual(place(list, 'a', 'S', 1).S, ['b', 'a', 'c']);
  assert.equal(tierOf(place(list, 'd', null), 'd'), null);
  assert.equal(countList(place(list, 'd', null)), 3);
  assert.deepEqual(list.S, ['a', 'b', 'c']);
});

test('the comparison counts agreement and names the widest gaps first', () => {
  const list = { ...emptyList(), S: ['a', 'b'], A: ['c'], D: ['d', 'e'] };
  const result = compareLists(list, { a: 'S', b: 'B', c: 'B', d: 'S' });
  assert.equal(result.same, 1);
  assert.equal(result.compared, 4, 'an opening without a tier at this rating is not counted');
  assert.deepEqual(result.gaps.map((g) => [g.slug, g.mine, g.actual]), [['d', 'D', 'S'], ['b', 'S', 'B']]);
  assert.equal(TIER_NAMES.length, 5);
});

test('a lesson is a plain link with its creator named, and its text is escaped', () => {
  const html = videoHtml({ id: 'abcdefghijk', title: 'A <b> & "c"', channel: 'Someone', channelUrl: 'https://www.youtube.com/@someone', minutes: 12 });
  assert.match(html, /href="https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk" data-video="abcdefghijk"/);
  assert.match(html, /Video by <a href="https:\/\/www\.youtube\.com\/@someone"[^>]*>Someone<\/a>, 12 min\./);
  assert.match(html, /A &lt;b&gt; &amp; &quot;c&quot;/);
  assert.doesNotMatch(html, /<iframe|youtube-nocookie/);
  assert.equal(lessonHtml(undefined), '');
});
