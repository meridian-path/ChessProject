'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { fetchMoves } = require('../src/explorerSource');
const { posKeyFor, shardKeyFor } = require('../src/bandShards');
const { lookup, clearCache } = require('../src/browser/bandData.client');
const { requireAggregates, assertBudgets, buildBandShards, MIN_MOVE_GAMES, MAX_SHARD_BYTES } = require('../scripts/buildBandShards');
const { runAll } = require('../scripts/verifyBandShards');

const BAND = '1600-1800';
const ITALIAN = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'];
// The same position by two move orders.
const QGD = ['d2d4', 'd7d5', 'c2c4', 'e7e6'];
const QGD_OTHER_ORDER = ['d2d4', 'e7e6', 'c2c4', 'd7d5'];

/** One position as the import writes it: every game won by white, so a count is easy to follow. */
function record(moves, extra = 0) {
  const games = Object.values(moves).reduce((sum, n) => sum + n, extra);
  return [games, 0, 0, games, 0, 0, Object.fromEntries(Object.entries(moves).map(([uci, n]) => [uci, [n, 0, 0, n, 0, 0, n * 1700, n]]))];
}

/** A small month of games: the first three half-moves in root.json, the rest filed by opening family. */
function writeAggregates(dir, { leaveOut } = {}) {
  const at = (play) => posKeyFor(play).posKey;
  const file = (positions) => JSON.stringify({ positions: { [BAND]: { blitz: positions } } });
  const files = {
    'root.json': file({
      [at([])]: record({ e2e4: 600, d2d4: 400 }),
      [at(['e2e4'])]: record({ e7e5: 600 }),
      [at(['e2e4', 'e7e5'])]: record({ g1f3: 600 }),
      [at(['e2e4', 'e7e5', 'g1f3'])]: record({ b8c6: 600 }),
      [at(['d2d4'])]: record({ d7d5: 300, e7e6: 100 }),
      [at(['d2d4', 'd7d5'])]: record({ c2c4: 300 }),
      [at(['d2d4', 'e7e6'])]: record({ c2c4: 100 }),
      [at(['d2d4', 'd7d5', 'c2c4'])]: record({ e7e6: 300 }),
      [at(['d2d4', 'e7e6', 'c2c4'])]: record({ d7d5: 100 }),
    }),
    'f/italian-game.json': file({
      [at(ITALIAN.slice(0, 4))]: record({ f1c4: 500, a2a3: MIN_MOVE_GAMES - 1, h2h3: MIN_MOVE_GAMES }),
      [at(ITALIAN)]: record({ f8c5: 500 }),
    }),
    'f/queens-gambit-declined.json': file({ [at(QGD)]: record({ b1c3: 400 }) }),
  };
  files['manifest.json'] = JSON.stringify({
    pipelineVersion: 1, retrievedAt: '2026-12-22T16:49:12.387Z', minGames: 50, maxPlies: 16,
    shards: Object.keys(files).map((name) => ({ file: name })),
  });
  fs.mkdirSync(path.join(dir, 'f'), { recursive: true });
  Object.entries(files).filter(([name]) => name !== leaveOut).forEach(([name, text]) => fs.writeFileSync(path.join(dir, name), text, 'utf8'));
}

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-band-shards-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function build(t) {
  const dir = tmp(t);
  const outDir = path.join(dir, 'rep');
  writeAggregates(dir);
  fs.mkdirSync(path.join(outDir, BAND), { recursive: true });
  fs.writeFileSync(path.join(outDir, BAND, 'a2a3-a7a5.json'), 'last month');
  const manifest = buildBandShards({ aggregatesDir: dir, outDir });
  clearCache();
  /** Reads the written files the way a browser does. */
  const read = (play) => lookup({
    play, band: BAND, pool: 'blitz',
    fetchImpl: async (url) => {
      const file = path.join(outDir, decodeURIComponent(url.replace('/data/rep/', '')));
      return fs.existsSync(file) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) } : { ok: false, status: 404 };
    },
  });
  return { dir, outDir, manifest, read };
}

test('requireAggregates: stops with a clear message when there is no data, and never reads the live explorer instead', (t) => {
  const dir = tmp(t);
  assert.throws(() => requireAggregates(dir), /Refusing to use the live Opening Explorer/);
  writeAggregates(dir);
  assert.doesNotThrow(() => requireAggregates(dir));
});

test('positions past the third half-move are there, with the same counts the opening pages show', async (t) => {
  const { dir, read } = build(t);
  const mine = await read(ITALIAN.slice(0, 4));
  assert.equal(mine.coverage, 'in', 'this is where the builder used to stop');
  const page = await fetchMoves({ play: ITALIAN.slice(0, 4), band: BAND, familySlug: 'italian-game', dir });
  assert.equal(mine.games, page.white + page.draws + page.black);
  assert.equal(mine.moves[0].games, page.moves[0].white);
  assert.equal((await read(ITALIAN)).moves[0].san, 'Bc5');
  assert.equal((await read([...ITALIAN, 'f8c5'])).coverage, 'out-of-book');
});

test('a position two move orders reach is stored once and found from both', async (t) => {
  const { outDir, manifest, read } = build(t);
  const { posKey } = posKeyFor(QGD);
  const holding = manifest.bands[0].shards.map((s) => s.file).filter((file) => posKey in JSON.parse(fs.readFileSync(path.join(outDir, file), 'utf8')).positions);
  assert.deepEqual(holding, [`${BAND}/${shardKeyFor(QGD)}.json`], 'filed under the order most games take');
  for (const play of [QGD, QGD_OTHER_ORDER]) {
    const found = await read(play);
    assert.equal(found.games, 400, play.join(' '));
    assert.equal(found.moves[0].san, 'Nc3');
  }
});

test('a move too few people play is left out, but its games still count toward the position', async (t) => {
  const { read } = build(t);
  const { games, moves } = await read(ITALIAN.slice(0, 4));
  assert.deepEqual(moves.map((m) => m.san), ['Bc4', 'h3']);
  assert.equal(games, 500 + MIN_MOVE_GAMES - 1 + MIN_MOVE_GAMES);
});

test('the files pass their own check, carry the day the games were counted, and replace last month’s', (t) => {
  const { outDir, manifest } = build(t);
  for (const { name, problems } of runAll(outDir).results) assert.deepEqual(problems, [], name);
  assert.equal(manifest.retrieved, '2026-12-22');
  assert.equal(fs.existsSync(path.join(outDir, BAND, 'a2a3-a7a5.json')), false);
});

test('a missing family file stops the build, so an opening can’t quietly disappear', (t) => {
  const dir = tmp(t);
  writeAggregates(dir, { leaveOut: 'f/italian-game.json' });
  assert.throws(() => buildBandShards({ aggregatesDir: dir, outDir: path.join(dir, 'rep') }), /italian-game\.json is in the manifest but not on disk/);
});

test('assertBudgets: a file too big for a phone is refused', () => {
  const band = (bytes) => [{ band: BAND, bytes, shards: [{ file: 'x.json', bytes }] }];
  assert.doesNotThrow(() => assertBudgets(band(MAX_SHARD_BYTES)));
  assert.throws(() => assertBudgets(band(MAX_SHARD_BYTES + 1)), /x\.json is/);
});
