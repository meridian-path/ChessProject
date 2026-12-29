'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const { TRAPS, FREE_PIECES, countTraps } = require('../src/openingTraps');
const { fenToEpd, posKeyFromEpd } = require('../src/ingest/positionWalk');
const { renderTrapsPage, renderTrapQuizPage } = require('../src/renderTraps');

const NAV = { home: '/', openings: 'openings.html' };

/** The position after a line of moves, or an error naming the trap and the move that is not legal. */
function after(line, name) {
  const chess = new Chess();
  for (const san of line.split(' ')) assert.doesNotThrow(() => chess.move(san), `${name}: ${san}`);
  return chess;
}

test('every trap is a legal line that ends on the move of whoever can fall for it', () => {
  assert.equal(new Set(TRAPS.map((t) => t.slug)).size, TRAPS.length);
  for (const t of TRAPS) {
    assert.equal(after(t.line, t.name).turn(), t.by === 'white' ? 'b' : 'w', t.name);
    const punished = after(`${t.line} ${t.punish}`, t.name);
    if (/#$/.test(t.punish)) assert.ok(punished.isCheckmate(), t.name);
    after(`${t.line} ${t.after}`, t.name);
    assert.ok(t.after.startsWith(t.instead), t.name);
  }
  for (const f of FREE_PIECES) after(f.line, f.name || f.line);
});

/** Aggregates holding one position, the Fried Liver's, with these games for each reply. */
function aggregatesWith(moves) {
  const trap = TRAPS.find((t) => t.slug === 'fried-liver');
  const key = posKeyFromEpd(fenToEpd(after(trap.line, trap.name).fen()));
  const games = Object.values(moves).reduce((n, g) => n + g, 0);
  const record = [games, 0, 0, 0, 0, 0, Object.fromEntries(Object.entries(moves).map(([uci, g]) => [uci, [g, 0, 0, 0, 0, 0, 0, 0]]))];
  return { manifest: { shards: [{ file: 'root.json' }, { file: 'f/italian-game.json' }] }, root: { positions: {} }, family: () => ({ positions: { u1200: { blitz: { [key]: record } } } }) };
}

test('a trap is counted as the share who played the losing move, and a thin sample gets no number', () => {
  const [trap] = countTraps(aggregatesWith({ f6d5: 60, c6a5: 140 }));
  assert.equal(trap.slug, 'fried-liver');
  assert.deepEqual([trap.all.games, trap.all.count, trap.all.pct], [200, 60, 30]);
  assert.equal(trap.score.score, 1, 'White won all sixty');
  assert.equal(trap.bands['2000+'].enough, false);
  assert.deepEqual(countTraps(aggregatesWith({ f6d5: 10, c6a5: 60 })), []);
});

test('the trap pages have a section for every trap and never say undefined', () => {
  const traps = countTraps(aggregatesWith({ f6d5: 60, c6a5: 140 }));
  const page = renderTrapsPage({ traps, free: [], nav: NAV, legalLinks: {}, dataDate: '2026-12-22' });
  for (const t of traps) assert.match(page, new RegExp(`id="${t.slug}"`));
  const quiz = renderTrapQuizPage({ traps, nav: NAV, legalLinks: {}, dataDate: '2026-12-22' });
  assert.doesNotMatch(page + quiz, /undefined|NaN/);
});
