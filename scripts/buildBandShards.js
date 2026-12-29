'use strict';

/**
 * Builds data/rep/: what people play in each position, one small set of files
 * per rating, read in the browser by src/browser/bandData.client.js (the
 * repertoire builder, the report on your games, and practice).
 *
 * Run by hand once a month, when a new month of games replaces
 * data/aggregates/, and commit what it writes. data/rep/ is in git, unlike
 * data/aggregates/, so a deploy never depends on this having run there;
 * src/buildStatic.js copies it to dist/data/rep/ as it is.
 *
 * Everything comes from data/aggregates/, never from the live Lichess
 * explorer. The explorer counts all games ever played, so mixing the two put
 * counts on this page thousands of times larger than on the opening pages for
 * the same move (2026-08-16).
 *
 * HOW THE FILES ARE CUT. A visitor's moves say which file to open: the first
 * two moves name it ("e2e4-e7e5"), and "root" has everything up to there. The
 * aggregates are filed by opening family instead, which can't be told from the
 * moves, so all of them are indexed by position first and the tree is walked
 * from the start position.
 *
 * Many positions can be reached by several move orders (1.d4 e6 2.c4 d5 and
 * 1.d4 d5 2.c4 e6). Each is stored once, under the order most games take. A
 * file that can also reach it lists it in `elsewhere`, so the browser knows
 * where to look. Storing it in every file instead came to nearly three times
 * the size.
 *
 * Usage: node scripts/buildBandShards.js [--aggregates-dir <path>]
 */

const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');
const { RATING_BAND_KEYS } = require('../src/ratingBands');
const { aggregatesAvailable, AGGREGATES_DIR } = require('../src/explorerSource');
const { loadAggregates } = require('../src/aggregateSource');
const { applyExplorerUci } = require('../src/buildPackCore');
const { fenToEpd, posKeyFromEpd } = require('../src/ingest/positionWalk');
const { ROOT_SHARD, shardKeyFor, shortPosKey, positionRecordFrom, buildShard, SOURCE_DUMP } = require('../src/bandShards');

// One speed, and every file says which: blending speeds hid how different
// their draw rates are.
const POOL = 'blitz';
// A move played less often than this says nothing about how good it is, and
// listing them all would make the files 70% bigger.
const MIN_MOVE_GAMES = 10;
const MAX_MOVES = 12;

const MAX_SHARD_BYTES = 120 * 1024;
const MAX_BAND_DIR_BYTES = 6 * 1024 * 1024;

const OUT_DIR = path.join(__dirname, '..', 'data', 'rep');

function requireAggregates(dir) {
  if (aggregatesAvailable(dir)) return;
  throw new Error(
    `buildBandShards: no aggregate data at ${dir} (need both manifest.json and root.json). ` +
    'Refusing to use the live Opening Explorer instead: it counts all games ever played, not the month the rest of the site uses. ' +
    'data/rep/README.md says how to get the data, or pass --aggregates-dir.'
  );
}

/** @returns {Map<string, Array>} every position at one rating, by position. */
function positionsAt(aggregates, band) {
  const files = [aggregates.root];
  for (const { file } of aggregates.manifest.shards || []) {
    const family = /^f\/(.+)\.json$/.exec(file);
    if (!family) continue;
    const data = aggregates.family(family[1]);
    if (!data) throw new Error(`buildBandShards: ${file} is in the manifest but not on disk, so its opening would be left out`);
    files.push(data);
  }
  return new Map(files.flatMap((f) => Object.entries(((f.positions[band] || {})[POOL]) || {})));
}

const gamesIn = ([w, d, l]) => w + d + l;

// Every rating walks mostly the same positions.
const madeMoves = new Map();
function afterMove(fen, uci) {
  const key = `${fen} ${uci}`;
  if (!madeMoves.has(key)) {
    const chess = new Chess(fen);
    applyExplorerUci(chess, uci);
    const next = chess.fen();
    madeMoves.set(key, { fen: next, posKey: posKeyFromEpd(fenToEpd(next)) });
  }
  return madeMoves.get(key);
}

/**
 * Walks every position the data can reach from the start, the most played
 * paths first, so each is filed under the move order most games take.
 * @returns {Map<string, {play: string[], next: Array<{uci: string, posKey: string}>}>}
 */
function walkPositionsAt(positions) {
  const start = new Chess().fen();
  const found = new Map();
  const frontier = [{ fen: start, posKey: posKeyFromEpd(fenToEpd(start)), play: [], reach: 1 }];
  while (frontier.length > 0) {
    let best = 0;
    for (let i = 1; i < frontier.length; i += 1) {
      if (frontier[i].reach > frontier[best].reach) best = i;
    }
    const [{ fen, posKey, play, reach }] = frontier.splice(best, 1);
    const record = positions.get(posKey);
    if (!record || found.has(posKey)) continue;
    const next = [];
    for (const [uci, move] of Object.entries(record[6] || {})) {
      const to = afterMove(fen, uci);
      if (!positions.has(to.posKey)) continue;
      next.push({ uci, posKey: to.posKey });
      if (!found.has(to.posKey)) frontier.push({ ...to, play: [...play, uci], reach: (reach * gamesIn(move)) / gamesIn(record) });
    }
    found.set(posKey, { play, next });
  }
  return found;
}

function recordFor([white, draws, black, , , , moves]) {
  const listed = Object.entries(moves || {})
    .map(([uci, m]) => ({ uci, white: m[0], draws: m[1], black: m[2], averageRating: m[7] > 0 ? Math.round(m[6] / m[7]) : 0 }))
    .sort((a, b) => (b.white + b.draws + b.black) - (a.white + a.draws + a.black))
    .filter((m) => m.white + m.draws + m.black >= MIN_MOVE_GAMES)
    .slice(0, MAX_MOVES);
  return positionRecordFrom({ white, draws, black, moves: listed });
}

/** @returns {Map<string, {positions: object, elsewhere: object}>} one rating's files, by name. */
function shardsAt(positions) {
  const found = walkPositionsAt(positions);
  const shards = new Map();
  const shard = (key) => {
    if (!shards.has(key)) shards.set(key, { positions: {}, elsewhere: {} });
    return shards.get(key);
  };
  for (const [posKey, { play }] of found) shard(shardKeyFor(play)).positions[posKey] = recordFor(positions.get(posKey));

  const nextOf = (posKey) => (found.has(posKey) ? found.get(posKey).next : []);
  const start = found.keys().next().value;
  for (const first of nextOf(start)) {
    for (const second of nextOf(first.posKey)) {
      const key = `${first.uci}-${second.uci}`;
      const seen = new Set([second.posKey]);
      for (const at of seen) nextOf(at).forEach((n) => seen.add(n.posKey)); // a Set visits what's added on the way
      seen.delete(second.posKey);
      for (const posKey of seen) {
        const home = shardKeyFor(found.get(posKey).play);
        if (home === key) continue;
        const { elsewhere } = shard(key);
        (elsewhere[home] = elsewhere[home] || []).push(shortPosKey(posKey));
      }
    }
  }
  return shards;
}

function assertBudgets(bands) {
  const problems = [];
  for (const { band, bytes, shards } of bands) {
    shards.filter((s) => s.bytes > MAX_SHARD_BYTES).forEach((s) => problems.push(`${s.file} is ${s.bytes} bytes, over the ${MAX_SHARD_BYTES} a file may have`));
    if (bytes > MAX_BAND_DIR_BYTES) problems.push(`${band}/ is ${bytes} bytes, over the ${MAX_BAND_DIR_BYTES} a rating may have`);
  }
  if (problems.length > 0) throw new Error(`Size budget exceeded, nothing written:\n  ${problems.join('\n  ')}`);
}

/** Writes every rating's files and the manifest to `outDir`, replacing what was there. */
function buildBandShards({ aggregatesDir = AGGREGATES_DIR, outDir = OUT_DIR } = {}) {
  requireAggregates(aggregatesDir);
  const aggregates = loadAggregates({ dir: aggregatesDir });
  const { retrievedAt, minGames, maxPlies } = aggregates.manifest;
  const retrieved = String(retrievedAt).slice(0, 10);
  const files = [];
  const bands = RATING_BAND_KEYS.map((band) => {
    const shards = [...shardsAt(positionsAt(aggregates, band))].map(([shardKey, { positions, elsewhere }]) => {
      const json = JSON.stringify(buildShard({ band, pool: POOL, retrieved, source: SOURCE_DUMP, minGames, maxPly: maxPlies, positions, elsewhere }));
      const file = `${band}/${shardKey}.json`;
      files.push([file, json]);
      return { file, shardKey, positions: Object.keys(positions).length, bytes: Buffer.byteLength(json, 'utf8') };
    });
    const total = (field) => shards.reduce((sum, s) => sum + s[field], 0);
    return { band, positions: total('positions'), bytes: total('bytes'), shards };
  }).filter((b) => b.shards.length > 0);
  assertBudgets(bands);

  const manifest = {
    v: 1,
    generatedAt: new Date().toISOString(),
    retrieved,
    pool: POOL,
    source: SOURCE_DUMP,
    thresholds: { minGames, minMoveGames: MIN_MOVE_GAMES, maxPly: maxPlies },
    bands,
  };
  // An opening that fell under the floor this month must not leave last month's file behind.
  RATING_BAND_KEYS.forEach((band) => fs.rmSync(path.join(outDir, band), { recursive: true, force: true }));
  for (const [file, json] of files) {
    fs.mkdirSync(path.dirname(path.join(outDir, file)), { recursive: true });
    fs.writeFileSync(path.join(outDir, file), json, 'utf8');
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return manifest;
}

function main() {
  const at = process.argv.indexOf('--aggregates-dir');
  const manifest = buildBandShards(at > 0 ? { aggregatesDir: path.resolve(process.argv[at + 1]) } : {});
  for (const { band, positions, bytes, shards } of manifest.bands) {
    const largest = shards.reduce((a, b) => (b.bytes > a.bytes ? b : a));
    const root = shards.find((s) => s.shardKey === ROOT_SHARD);
    console.log(`${band}: ${positions} positions in ${shards.length} files, ${(bytes / 1024).toFixed(0)} KB. First load ${(root.bytes / 1024).toFixed(1)} KB, largest ${largest.shardKey} ${(largest.bytes / 1024).toFixed(1)} KB.`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

module.exports = { MIN_MOVE_GAMES, MAX_SHARD_BYTES, MAX_BAND_DIR_BYTES, POOL, requireAggregates, assertBudgets, buildBandShards };
