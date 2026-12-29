'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const { tallyOpenings, chanceOf } = require('../src/gameOpenings');
const { parseSaved, toPractice, mineHtml, chanceHtml } = require('../src/browser/myOpenings');

function uci(text) {
  const chess = new Chess();
  return text.split(' ').map((san) => chess.move(san).lan);
}

const row = (slug, name, side, text, more = {}) => ({ slug, name, side, line: uci(text), href: `${slug}.html`, deck: `drill.html#opening=${slug}`, against: `drill.html#opening=vs-${slug}`, score: {}, shares: {}, ...more });
const ROWS = [
  row('queens-gambit', 'Queen’s Gambit', 'white', 'd4 d5 c4'),
  row('queens-gambit-declined', 'Queen’s Gambit Declined', 'black', 'd4 d5 c4 e6'),
  row('sicilian-defense', 'Sicilian Defense', 'black', 'e4 c5'),
  row('italian-game', 'Italian Game', 'white', 'e4 e5 Nf3 Nc6 Bc4'),
];
const game = (color, result, text) => ({ color, result, moves: uci(text) });

test('a game counts once, under the last opening it reached, whichever order the moves came in', () => {
  const tally = tallyOpenings([
    game('white', 'win', 'd4 d5 c4 e6 Nc3'),
    game('white', 'loss', 'c4 e6 d4 d5 Nc3'), // the same Queen's Gambit Declined by another route
    game('white', 'draw', 'd4 d5 c4 c6'),
    game('white', 'win', 'e4 c5 Nf3'),
    game('black', 'win', 'e4 c5 Nf3'),
    game('black', 'loss', 'g4 e5'),
  ], ROWS);
  assert.deepEqual(tally.white.rows.map((r) => [r.row.slug, r.games, r.win, r.draw, r.loss]), [
    ['queens-gambit-declined', 2, 1, 0, 1], ['queens-gambit', 1, 0, 1, 0], ['sicilian-defense', 1, 1, 0, 0],
  ]);
  assert.equal(tally.black.games, 2);
  assert.equal(tally.black.other, 1);
});

test('what to practice is what comes up most, from the side you had', () => {
  const games = [...Array(5).fill(game('white', 'loss', 'e4 c5 Nf3')), ...Array(4).fill(game('black', 'win', 'e4 c5 Nf3')), ...Array(2).fill(game('white', 'win', 'd4 d5 c4 c6'))];
  assert.deepEqual(toPractice(tallyOpenings(games, ROWS)).map((r) => r.href), ['drill.html#opening=vs-sicilian-defense', 'drill.html#opening=sicilian-defense'], 'two games are too few to call it something you see a lot');
});

test('the chance of an opening uses your own opponents where there are enough of them', () => {
  const italian = ROWS[3];
  const games = [
    ...Array(12).fill(game('white', 'win', 'e4 e5 Nf3 Nc6 Bb5')),
    ...Array(4).fill(game('white', 'win', 'e4 e5 Nf3 d6')),
    ...Array(16).fill(game('white', 'win', 'e4 c5')),
    ...Array(9).fill(game('black', 'win', 'e4 e5 Nf3 Nc6 Bc4')),
  ];
  const own = chanceOf(games, italian, [40, 60]);
  assert.equal(own.chance, 0.5 * 0.75, '16 of 32 answer 1...e5, and 12 of those 16 play 2...Nc6');
  assert.equal(own.own, true);
  assert.equal(own.had, 0, 'the games as Black don’t count for a White opening');
  const few = chanceOf(games.slice(0, 5), italian, [40, 60]);
  assert.equal(few.chance, 0.4 * 0.6);
  assert.equal(few.own, false);
  assert.equal(chanceOf([], italian, null).chance, null);
});

test('saved games that don’t look like games are dropped, and names never become markup', () => {
  assert.equal(parseSaved('{'), null);
  assert.equal(parseSaved(JSON.stringify({ username: '<b>', date: '2026-12-29', games: [['white', 'win', 'e2e4']] })), null);
  const saved = parseSaved(JSON.stringify({ username: 'tester', date: '2026-12-29', games: [['white', 'win', 'e2e4 c7c5'], ['white', 'win', '<img>'], ['green', 'win', 'e2e4']] }));
  assert.equal(saved.games.length, 1);
  const html = mineHtml(saved, tallyOpenings(saved.games, ROWS));
  assert.match(html, /The opening that comes up most is the Sicilian Defense: once with White, out of your last 1 game\./);
});

test('the answer about a new opening says where its number is from', () => {
  const italian = { ...ROWS[3], shares: { '1600-1800': [36, 64] }, score: { '1600-1800': 52.31 } };
  assert.match(chanceHtml(italian, '1600-1800', []), /about <strong>23 of 100 games<\/strong> at 1600-1800\. White scores 52\.3% with it/);
  const mine = Array(20).fill(game('white', 'win', 'e4 e5 Nf3 Nc6 Bc4'));
  assert.match(chanceHtml(italian, '1600-1800', mine), /100 of 100 games<\/strong>\. That’s from your own opponents\. You’ve had it 20 times in your last 20 games with White\./);
});
