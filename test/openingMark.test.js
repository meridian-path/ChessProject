'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { openingMarkSvg, movePath } = require('../src/openingMark');
const { renderLineDiagram } = require('../src/lineDiagram');
const { OPENINGS } = require('../src/openings');

test('every opening has a mark of its own', () => {
  const marks = OPENINGS.map((o) => openingMarkSvg(o.line, { flip: o.side === 'black' }));
  assert.equal(new Set(marks).size, OPENINGS.length);
  for (const svg of marks) assert.doesNotMatch(svg, /NaN|undefined/);
});

test('turning the board turns the mark', () => {
  assert.notEqual(movePath('e2e4'), movePath('e2e4', { flip: true }));
});

test('a line diagram shows the position after the moves, with every piece where it ended up', () => {
  const svg = renderLineDiagram(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'], { label: 'Italian Game' });
  const squares = new Set([...svg.matchAll(/data-sq="([a-h][1-8])"/g)].map((m) => m[1]));
  assert.equal(squares.size, 32);
  for (const sq of ['e4', 'e5', 'f3', 'c6', 'c4']) assert.ok(squares.has(sq), `nothing on ${sq}`);
  for (const sq of ['e2', 'e7', 'g1', 'b8', 'f1']) assert.ok(!squares.has(sq), `${sq} should be empty`);
  assert.match(svg, /Italian Game/);
});

test('a capture takes the piece off the board', () => {
  const svg = renderLineDiagram(['e2e4', 'd7d5', 'e4d5'], { label: 'x' });
  assert.equal((svg.match(/data-sq="/g) || []).length, 31);
});
