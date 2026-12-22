'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createWalker, toNodes } = require('../src/ingest/fastWalk');
const { walkPositions } = require('../src/ingest/positionWalk');
const { WalkPool } = require('../src/ingest/walkPool');
const { iterateGames } = require('../src/ingest/pgnStream');
const { run } = require('../scripts/ingestDump');

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'ingest', 'sample.pgn');

const plain = (nodes) => nodes.map((n) => [n.posKey, n.ply, n.move ? n.move.uci : null]);

async function fixtureGames() {
  const games = [];
  for await (const game of iterateGames(fs.createReadStream(FIXTURE_PATH))) games.push(game.movetextPrefix);
  return games;
}

test('the fast walker gives the same positions and moves as walkPositions, first time and from its cache', async () => {
  const games = await fixtureGames();
  assert.ok(games.length > 10);
  const walk = createWalker();
  for (const pass of [1, 2]) {
    for (const moves of games) assert.deepEqual(plain(toNodes(walk(moves))), plain(walkPositions(moves)), `pass ${pass}: ${moves.join(' ')}`);
  }
});

test('the fast walker handles en passant, castling, promotion, an illegal move and no moves at all', () => {
  const lines = [
    'e4 a6 e5 d5 exd6 cxd6 Nf3 Nc6 Bc4 g6 O-O',
    'e4 a6 e5 d5 exd6 exd6 Nf3 Nc6 Bc4 g6 O-O',
    'a4 b5 axb5 a6 bxa6 Nc6 a7 Nb8 axb8=Q Rxb8',
    'e4 e5 Ke3 Nc6',
    'e4 e5 Nf3 Nc6 Bb5 Qxh2 a3',
    '',
  ].map((s) => s.split(' ').filter(Boolean));
  const walk = createWalker();
  for (const moves of [...lines, ...lines]) assert.deepEqual(plain(toNodes(walk(moves))), plain(walkPositions(moves)), moves.join(' '));
});

test('the fast walker respects maxPlies on both sides of its cache depth', () => {
  const moves = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5'.split(' ');
  for (const maxPlies of [0, 3, 8, 9, 12]) {
    const walk = createWalker({ maxPlies });
    walk(moves);
    assert.deepEqual(plain(toNodes(walk(moves))), plain(walkPositions(moves, { maxPlies })));
  }
});

test('a worker that fails stops the import instead of leaving it waiting', { timeout: 30000 }, async () => {
  const pool = new WalkPool({ size: 1, maxPlies: 16 });
  await assert.rejects(pool.walk([null]));
  await assert.rejects(pool.walk([['e4']]), 'and later batches fail at once');
  await pool.close();
});

test('the import writes the same files whether it uses one core or several', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ingest-workers-'));
  const source = path.join(dir, 'many.pgn');
  // More than one batch, so several workers really take part.
  const games = fs.readFileSync(FIXTURE_PATH, 'utf8').replace(/\r\n/g, '\n').trimEnd();
  const perCopy = games.match(/^\[Event /gm).length;
  fs.writeFileSync(source, `${Array(Math.ceil(3500 / perCopy)).fill(games).join('\n\n')}\n`);
  const outputs = await Promise.all(['0', '3'].map(async (workers) => {
    const out = path.join(dir, `out${workers}`);
    await run(['--source', source, '--out', out, '--workers', workers, '--min-games', '1']);
    const files = fs.readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).sort();
    return files.map((f) => {
      const text = fs.readFileSync(path.join(out, f), 'utf8');
      return [f, f === 'manifest.json' ? { ...JSON.parse(text), retrievedAt: null, peakHeapUsedMB: null } : text];
    });
  }));
  assert.ok(outputs[0].length > 2);
  assert.deepEqual(outputs[0], outputs[1]);
});
