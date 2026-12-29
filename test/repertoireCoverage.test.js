'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { coverage, progress, outOf100 } = require('../src/repertoireCoverage');

/** A tree from lines written as "e4 e5 Nf3"; any words will do for moves. */
function treeOf(...lines) {
  const root = { uci: null, children: [] };
  for (const line of lines) {
    let node = root;
    for (const uci of line.split(' ')) {
      let child = node.children.find((c) => c.uci === uci);
      if (!child) node.children.push(child = { uci, children: [] });
      node = child;
    }
  }
  return root;
}

const PLAYED = {
  '': { e4: 0.6, d4: 0.3 }, // the other tenth is moves too rare to list
  e4: { e5: 0.4, c5: 0.2, e6: 0.15 },
  'e4 e5 Nf3': { Nc6: 0.5, d6: 0.25 },
};
const repliesAt = async (path) => {
  const here = PLAYED[path.join(' ')];
  return { moves: here ? Object.entries(here).map(([uci, share]) => ({ uci, share })) : null };
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);

test('White is ready for as many games as the answered replies come up in', async () => {
  const c = await coverage(treeOf('e4 e5 Nf3 Nc6 Bc4', 'e4 c5 Nf3', 'e4 e6'), 'white', repliesAt);
  near(c.ready[1], 1);
  near(c.ready[2], 0.6); // e5 and c5, but e6 has no answer
  near(c.ready[3], 0.2); // e5, then Nc6
  assert.deepEqual(c.gaps.map((g) => g.path.join(' ')), ['e4 e6', 'e4 e5 Nf3 d6']);
  near(c.gaps[0].reach, 0.15);
  const p = progress(c, 'white');
  assert.deepEqual([p.upTo, outOf100(p.share), outOf100(p.next), p.atLeast], [2, '60', '20', false]);
});

test('Black starts with what White opens with', async () => {
  const c = await coverage(treeOf('e4 e5', 'd4'), 'black', repliesAt);
  near(c.ready[1], 0.6);
  assert.equal(c.gaps[0].path.join(' '), 'd4');
  assert.equal(progress(c, 'black').upTo, 1);
});

test('lines that go on past what was counted make it "at least"', async () => {
  // After 1.e4 c5 2.Nf3 nothing was counted, and this has an answer ready there.
  const c = await coverage(treeOf('e4 e5 Nf3', 'e4 c5 Nf3 d6 d4', 'e4 e6 d4'), 'white', repliesAt);
  near(c.unsure[3], 0.2);
  assert.equal(c.ready[3], undefined);
  assert.equal(progress(c, 'white').atLeast, false, 'move 2 was counted in full');
  assert.equal(progress({ ready: [0, 1, 0.7, 0.6], unsure: [0, 0, 0, 0.2] }, 'white').atLeast, true);
});

test('there’s no progress to talk about before the first answer', async () => {
  assert.equal(progress(await coverage(treeOf('e4'), 'white', repliesAt), 'white'), null);
  assert.equal(progress(await coverage(treeOf('e4'), 'black', repliesAt), 'black'), null);
  assert.equal(progress(await coverage({ uci: null, children: [] }, 'white', repliesAt), 'white'), null);
});

test('it talks about the deepest move that half the games reach', () => {
  assert.equal(progress({ ready: [0, 1, 0.9, 0.55, 0.3], unsure: [] }, 'white').upTo, 3);
  assert.equal(progress({ ready: [0, 1, 0.3, 0.2], unsure: [] }, 'white').upTo, 2);
});

test('shares never round to all or to nothing', () => {
  assert.deepEqual([0, 0.004, 0.005, 0.364, 0.997, 1].map(outOf100), ['0', 'under 1', '1', '36', '99', '100']);
});
