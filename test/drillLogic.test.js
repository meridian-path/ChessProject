'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { judge, whyRight, whyWrong, findTyped, moveText, openingOf } = require('../src/drillLogic');

const MOVES = [
  { uci: 'c2c3', san: 'c3', games: 5000, playedPct: 0.5, score: 0.55 },
  { uci: 'd2d3', san: 'd3', games: 3000, playedPct: 0.3, score: 0.54 },
  { uci: 'e1g1', san: 'O-O', games: 1500, playedPct: 0.15, score: 0.49 },
  { uci: 'b2b4', san: 'b4', games: 300, playedPct: 0.03, score: 0.56 },
  { uci: 'a2a3', san: 'a3', games: 1, playedPct: 0.0001, score: 1 },
];
const REPLY = { kind: 'reply', source: 'opening-deck', answerUci: 'c2c3', answerSan: 'c3', band: '1600-1800', openingName: 'Italian Game' };
const LINE = { ...REPLY, kind: 'line' };
const MINE = { ...REPLY, kind: undefined, source: 'repertoire' };

test('another common move that scores as well is fine; a worse or a rare one is wrong', () => {
  assert.equal(judge(REPLY, 'c2c3', MOVES), 'right');
  assert.equal(judge(REPLY, 'd2d3', MOVES), 'fine');
  assert.equal(judge(REPLY, 'e1g1', MOVES), 'wrong');
  assert.equal(judge(REPLY, 'b2b4', MOVES), 'wrong', 'it scores more, but over too few games to say so');
  assert.equal(judge(REPLY, 'h2h4', MOVES), 'wrong');
  assert.equal(judge(REPLY, 'd2d3', []), 'wrong');
});

test('on the way into an opening, or in your own repertoire, only the one move counts', () => {
  assert.equal(judge(LINE, 'd2d3', MOVES), 'wrong');
  assert.equal(judge(MINE, 'd2d3', MOVES), 'wrong');
  assert.equal(judge(MINE, 'c2c3', MOVES), 'right');
});

test('why a move is wrong never names the right one', () => {
  for (const card of [REPLY, LINE, MINE]) {
    for (const [uci, san] of [['e1g1', 'O-O'], ['a2a3', 'a3'], ['h2h4', 'h4']]) {
      const said = whyWrong(card, uci, san, MOVES);
      assert.match(said, new RegExp(san));
      assert.doesNotMatch(said, /\bc3\b/);
    }
  }
  assert.equal(whyWrong(REPLY, 'e1g1', 'O-O', MOVES), '15.0% of people play O-O here, and it scores 49.0%.');
  assert.equal(whyWrong(REPLY, 'a2a3', 'a3', MOVES), 'Only 1 game at 1600-1800 had a3 here.');
  assert.equal(whyWrong(LINE, 'a2a3', 'a3', MOVES), 'a3 doesn’t get you to the Italian Game.');
});

test('why a move is right gives its score and the name it makes', () => {
  assert.equal(whyRight(REPLY, MOVES, 'Giuoco Pianissimo'), 'It scores 55.0% at 1600-1800, over 5,000 games. It’s called the Giuoco Pianissimo.');
  assert.equal(whyRight(LINE, MOVES), 'That gets you to the Italian Game.');
  assert.equal(whyRight(MINE, MOVES), 'That’s the move in your repertoire.');
  assert.equal(whyRight(REPLY, []), '');
});

test('typed moves are read however people write them', () => {
  const legal = { g1f3: 'Nf3', b2c3: 'bxc3', b4c3: 'Bxc3+', e1g1: 'O-O', e1c1: 'O-O-O', e7e8q: 'e8=Q#', e4d5: 'exd5' };
  const cases = { Nf3: 'g1f3', nf3: 'g1f3', ' g1f3 ': 'g1f3', bxc3: 'b2c3', bc3: 'b2c3', Bc3: 'b4c3', 'Bxc3+': 'b4c3', 'O-O': 'e1g1', '0-0': 'e1g1', 'o-o-o': 'e1c1', 'e8=Q': 'e7e8q', e8q: 'e7e8q', exd5: 'e4d5', ed5: 'e4d5', Nh3: null, '': null, 'hello there': null };
  for (const [text, uci] of Object.entries(cases)) assert.equal(findTyped(text, legal), uci, text);
});

test('move text is numbered, and a deck against an opening still knows the opening', () => {
  assert.equal(moveText(['e4', 'e5', 'Nf3']), '1. e4 e5 2. Nf3');
  assert.equal(moveText([]), '');
  assert.equal(openingOf({ openingName: 'Against the Italian Game' }), 'Italian Game');
});
