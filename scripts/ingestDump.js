#!/usr/bin/env node
'use strict';

/**
 * CLI entry point for the streaming ingest pipeline that turns part of a
 * Lichess database dump into this site's own position/move aggregate dataset.
 *
 *   node scripts/ingestDump.js --source test/fixtures/ingest/sample.pgn
 *   node scripts/ingestDump.js --month 2026-11 --games 10000000 --slices 100 --min-games 250
 *
 * HOW IT COUNTS: games are read and sorted into band and speed here, and the
 * workers (src/ingest/walkPool.js) replay their moves. What every game does in
 * every position goes to 64 files in a work folder (src/ingest/visits.js).
 * Once all games are read the workers count those files one at a time and
 * keep the positions that make the cut (src/ingest/countVisits.js). So memory
 * does not grow with the number of games, only the work folder does: about
 * 400 bytes per game, checked before anything is downloaded. Nothing is
 * estimated or left out on the way.
 *
 * WHICH GAMES: by default the first --games of the month, which is less than
 * a day of play. --slices N takes them from N places spread over the month
 * instead, for the same download (src/ingest/dumpSlices.js).
 *
 * IMPORTANT -- this script CAN reach the network (a `--source` that is an
 * http(s) URL, or a bare `--month` which builds the real
 * database.lichess.org dump URL) -- that code path is implemented here so
 * the design is complete and ready, not because it has been exercised.
 * Pulling several GB from a third-party donation-funded server and
 * publishing the result is a deliberate, separately-approved step, not
 * something to run casually. Every test and every manual run performed
 * while building this module used `--source <local file path>` only --
 * never a URL, never `--month` alone. If you are about to run this against
 * a URL, stop and get that separate approval first.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const { iterateGames } = require('../src/ingest/pgnStream');
const { iterateSlices, localFile, remoteFile } = require('../src/ingest/dumpSlices');
const { classifyGame, resultLetter } = require('../src/ingest/gameFilter');
const { WalkPool } = require('../src/ingest/walkPool');
const { VisitFiles, VISIT_BYTES, MAX_PLIES, gameWords } = require('../src/ingest/visits');
const { assembleShards } = require('../src/ingest/aggregate');
const { writeShards } = require('../src/ingest/writeShards');
const { buildEcoCodeToFamilySlug, familySlugForGame } = require('../src/ingest/familyLookup');
const { buildEcoDataset } = require('../src/ecoData');
const { buildFamilyIndex } = require('../src/ecoFamilies');

const DEFAULT_OUT_DIR = path.join(__dirname, '..', 'data', 'aggregates');
const DEFAULT_MAX_PLIES = 16;
const DEFAULT_MIN_GAMES = 50;
const USER_AGENT = 'repertoire-builder-ingest/1 (+https://repertoire-builder.com/contact.html)';
const RETRY_DELAY_MS = 60_000;
const MAX_RETRIES = 2;
// How often run() says where it is, in games: a run that dies should leave a
// trail of how far it came and how much memory it used.
const DEFAULT_PROGRESS_EVERY = 250_000;
// Replaying the moves and counting the visits is spread over the
// machine's cores, one of them left for reading and sorting the games.
const DEFAULT_WORKERS = Math.max(0, Math.min(8, os.availableParallelism() - 1));
const GAMES_PER_BATCH = 1000;

function parseArgs(argv) {
  const args = {
    out: DEFAULT_OUT_DIR, maxPlies: DEFAULT_MAX_PLIES, minGames: DEFAULT_MIN_GAMES, games: Infinity,
    progressEvery: DEFAULT_PROGRESS_EVERY, workers: DEFAULT_WORKERS, slices: 1, workDir: os.tmpdir(),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[i += 1];
    switch (arg) {
      case '--source': args.source = next(); break;
      case '--month': args.month = next(); break;
      case '--games': args.games = Number(next()); break;
      case '--out': args.out = path.resolve(next()); break;
      case '--max-plies': args.maxPlies = Number(next()); break;
      case '--min-games': args.minGames = Number(next()); break;
      case '--progress-every': args.progressEvery = Number(next()); break;
      case '--workers': args.workers = Number(next()); break;
      case '--slices': args.slices = Number(next()); break;
      case '--work-dir': args.workDir = path.resolve(next()); break;
      default:
        throw new Error(`ingestDump: unrecognized argument "${arg}"`);
    }
  }
  if (!Number.isInteger(args.slices) || args.slices < 1) throw new Error('ingestDump: --slices must be a whole number, 1 or more');
  if (!(args.games > 0)) throw new Error('ingestDump: --games must be a number above 0');
  if (!(args.minGames > 0)) throw new Error('ingestDump: --min-games must be a number above 0'); // NaN would keep nothing
  if (args.slices > 1 && !Number.isFinite(args.games)) throw new Error('ingestDump: --slices needs --games, to know how much to take from each');
  if (!Number.isInteger(args.maxPlies) || args.maxPlies < 0 || args.maxPlies > MAX_PLIES) throw new Error(`ingestDump: --max-plies must be from 0 to ${MAX_PLIES}`);
  return args;
}

/** The most memory this process has used so far, workers included. */
function peakMemoryMB() {
  return Math.round(process.resourceUsage().maxRSS / 1024);
}

/** Stops a count that would fill the disk before it starts downloading. */
function checkRoomForVisits({ workDir, games, maxPlies }) {
  if (!Number.isFinite(games)) return;
  const needed = games * (maxPlies + 1) * VISIT_BYTES;
  const { bavail, bsize } = fs.statfsSync(workDir);
  const gb = (n) => `${(n / 1e9).toFixed(1)} GB`;
  if (needed > bavail * bsize) throw new Error(`ingestDump: ${games} games need up to ${gb(needed)} in ${workDir}, which has ${gb(bavail * bsize)} free. Take fewer games or another --work-dir.`);
}

function dumpUrlForMonth(month) {
  return `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`;
}

/**
 * Fails loudly (before any download starts) if the tooling a compressed/
 * network source needs isn't on PATH -- a fast, clear failure here instead
 * of assuming a CI runner image always has both `curl` and `zstd`, and
 * finding out only after a long download has already started.
 */
function preflightDecompressionTooling() {
  for (const bin of ['zstd', 'curl']) {
    const result = spawnSync(bin, ['--version']);
    if (result.error || result.status !== 0) {
      throw new Error(`ingestDump: preflight failed -- "${bin}" is not available on PATH. A compressed or remote --source needs both curl and zstd.`);
    }
  }
}

/**
 * Resolves `--source`/`--month` into a readable stream of raw PGN bytes,
 * plus a `destroy()` callback that genuinely stops the transfer (not just
 * reading) -- required so a game-budget cutoff actually stops bytes moving
 * off a third party's server, not just stops this process consuming them.
 *
 * Three cases:
 *  - a local path not ending ".zst": plain fs.createReadStream (this is the
 *    ONLY path any test or fixture-driven run has ever taken).
 *  - a local path ending ".zst": spawn `zstd -dc -c <path>`, stream stdout.
 *  - an http(s) URL, or bare --month (dump URL derived): preflight, then
 *    spawn `curl` piped into `zstd -dc`, one sequential GET, descriptive
 *    User-Agent, max 2 retries 60s apart. NEVER exercised so far -- see
 *    this file's header comment.
 */
function openSource({ source, month }) {
  if (!source && !month) {
    throw new Error('ingestDump: pass --source <path|url> or --month <YYYY-MM>');
  }
  const resolvedSource = source || dumpUrlForMonth(month);

  if (/^https?:\/\//i.test(resolvedSource)) {
    preflightDecompressionTooling();
    return openNetworkSource(resolvedSource);
  }
  if (resolvedSource.endsWith('.zst')) {
    preflightDecompressionTooling();
    const child = spawn('zstd', ['-dc', '-c', resolvedSource]);
    return { stream: child.stdout, destroy: () => stopPipeline(child) };
  }
  const stream = fs.createReadStream(resolvedSource);
  return { stream, destroy: () => stream.destroy() };
}

/**
 * NOT exercised so far -- see this file's header comment. Kept fully
 * implemented, not stubbed, so the future live-ingest workflow has a
 * working transport to call.
 */
function openNetworkSource(url) {
  let attempt = 0;
  const trySpawn = () => spawn('sh', ['-c', `curl -s -A "${USER_AGENT}" --retry ${MAX_RETRIES} --retry-delay ${RETRY_DELAY_MS / 1000} "${url}" | zstd -dc`]);
  const child = trySpawn();
  attempt += 1;
  return { stream: child.stdout, destroy: () => stopPipeline(child), attempt };
}

/**
 * Stops a spawned pipeline for good. kill() alone only ends `sh`: curl and
 * zstd carry on, and Node then waits for the rest of the month's file to
 * download before it can exit. Closing our end of the pipe is what stops them.
 */
function stopPipeline(child) {
  child.stdout.destroy();
  child.kill();
}

/** The games to count, and how to stop the transfer for good. */
function openGames(args) {
  if (args.slices > 1) {
    const from = args.source || dumpUrlForMonth(args.month);
    const file = /^https?:\/\//i.test(from) ? remoteFile(from, { userAgent: USER_AGENT }) : localFile(from);
    // Leaving the loop over the games is what ends a slice's transfer.
    return { games: iterateSlices(file, args), destroy: () => {} };
  }
  const { stream, destroy } = openSource(args);
  return { games: iterateGames(stream, { maxPlies: args.maxPlies }), destroy };
}

function utcDateHeaderToIso(value) {
  // "2026.07.04" -> "2026-07-04". Tolerant of a missing/malformed value
  // (the real dump's header format has not been verified against a live
  // download -- see this file's header comment) -- returns null rather
  // than throwing, since a game we can't date should not crash the whole
  // ingest.
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

async function run(argv) {
  const args = parseArgs(argv);
  checkRoomForVisits(args);
  const visitDir = fs.mkdtempSync(path.join(args.workDir, 'ingest-visits-'));
  const pool = new WalkPool({ size: args.workers, maxPlies: args.maxPlies });
  try {
    return await countInto({ args, pool, visitDir });
  } finally {
    await pool.close();
    fs.rmSync(visitDir, { recursive: true, force: true });
  }
}

async function countInto({ args, pool, visitDir }) {
  const { games: source, destroy } = openGames(args);

  const ecoDataset = buildEcoDataset();
  const ecoCodeToFamilySlug = buildEcoCodeToFamilySlug({ dataDir: undefined, readFileImpl: undefined });
  const familyDisplayNames = new Map(buildFamilyIndex(ecoDataset.lines).map((f) => [f.slug, f.family]));

  const visits = new VisitFiles(visitDir);
  const pathIndex = new Map();
  const cells = new Map(); // band -> its pools, both in the order they first came up
  const familySlugs = [null]; // a family's number is its place here
  const familyIds = new Map([[null, 0]]);
  const inFlight = [];
  let batch = { firstGame: 0, moves: [], facts: [] };

  // Batches are stored in the order they were read, whichever core finishes
  // first, so the output does not depend on how many workers there are.
  async function storeOldestBatch() {
    const walked = await inFlight.shift();
    visits.add(walked);
    for (const [line, posKey] of walked.paths) if (!pathIndex.has(line)) pathIndex.set(line, posKey);
  }
  function sendBatch() {
    if (batch.moves.length === 0) return;
    const walked = pool.walk({ ...batch, facts: Uint32Array.from(batch.facts) });
    walked.catch(() => {}); // reported when the batch is stored
    inFlight.push(walked);
    batch = { firstGame: batch.firstGame + batch.moves.length, moves: [], facts: [] };
  }

  let gamesScanned = 0;
  let gamesUsed = 0;
  const gamesExcluded = Object.create(null);
  let speedClassificationDisagreements = 0;
  const daysSeen = new Set();

  for await (const game of source) {
    if (gamesScanned === 0) {
      // Print the observed header set the FIRST time this ever runs
      // against a new source, so a header-set mismatch against what
      // src/ingest/gameFilter.js assumes is visible immediately rather
      // than silently mis-parsed.
      // eslint-disable-next-line no-console
      console.log(`ingestDump: observed header set (first game): ${Object.keys(game.headers).join(', ')}`);
    }
    gamesScanned += 1;

    const classification = classifyGame(game.headers);
    if (!classification.include) {
      gamesExcluded[classification.reason] = (gamesExcluded[classification.reason] || 0) + 1;
    } else {
      gamesUsed += 1;
      if (classification.speedDisagreement) speedClassificationDisagreements += 1;

      const iso = utcDateHeaderToIso(game.headers.UTCDate);
      if (iso) daysSeen.add(iso);

      const { band, pool: speed } = classification;
      if (!cells.has(band)) cells.set(band, new Set());
      cells.get(band).add(speed);

      const familySlug = familySlugForGame({
        ecoCodeToFamilySlug,
        ecoHeader: game.headers.ECO,
        openingHeader: game.headers.Opening,
      });
      if (!familyIds.has(familySlug)) {
        familyIds.set(familySlug, familySlugs.length);
        familySlugs.push(familySlug);
      }

      batch.moves.push(game.movetextPrefix.join(' '));
      batch.facts.push(...gameWords({
        band,
        pool: speed,
        resultLetter: resultLetter(game.headers.Result),
        balanced: classification.balanced,
        familyId: familyIds.get(familySlug),
        avgElo: classification.avgElo,
      }));
      if (batch.moves.length >= GAMES_PER_BATCH) {
        sendBatch();
        if (inFlight.length > args.workers * 2) await storeOldestBatch();
      }
    }

    if (args.progressEvery > 0 && gamesScanned % args.progressEvery === 0) {
      // eslint-disable-next-line no-console
      console.log(`ingestDump: progress gamesScanned=${gamesScanned} gamesUsed=${gamesUsed} days=${daysSeen.size} peakMemory=${peakMemoryMB()}MB seconds=${Math.round(process.uptime())}`);
    }

    if (gamesScanned >= args.games) {
      destroy();
      break;
    }
  }
  sendBatch();
  while (inFlight.length > 0) await storeOldestBatch();
  const files = visits.close();
  // eslint-disable-next-line no-console
  console.log(`ingestDump: all games read, ${(visits.bytes / 1e9).toFixed(2)} GB of visits to count, seconds=${Math.round(process.uptime())}`);

  const counted = await Promise.all(files.map((file) => pool.count({ file, minGames: args.minGames, familySlugs })));
  const filteredCount = counted.reduce((sum, part) => sum + part.filteredCount, 0);
  const finalized = assembleShards({
    kept: counted.flatMap((part) => part.kept),
    cells: [...cells].flatMap(([band, speeds]) => [...speeds].map((speed) => ({ band, pool: speed }))),
    pathIndex,
  });

  const days = [...daysSeen].sort();
  const manifestFields = {
    pipelineVersion: 1,
    dumpMonths: args.month ? [args.month] : [],
    retrievedAt: new Date().toISOString(),
    observedGameDateRange: [days[0] || null, days[days.length - 1] || null],
    // A sample in slices has days from the first to the last of the month, but
    // the range alone cannot tell it from one that ran on past midnight.
    observedDays: days.length,
    slices: args.slices,
    gamesScanned,
    gamesUsed,
    gamesExcluded,
    speedClassificationDisagreements,
    maxPlies: args.maxPlies,
    minGames: args.minGames,
    bands: ['u1200', '1200-1400', '1400-1600', '1600-1800', '1800-2000', '2000+'],
    pools: ['bullet', 'blitz', 'rapid_classical'],
    balancedEloWindow: 50,
    // The whole process at its largest. Nothing downstream reads it; it is
    // here so a run's memory stays on record next to its number of games when
    // the GitHub Actions log is gone.
    peakMemoryMB: peakMemoryMB(),
  };

  const { manifest, shardFiles } = writeShards({
    outDir: args.out,
    finalized,
    familyDisplayNames,
    manifestFields,
  });

  // eslint-disable-next-line no-console
  console.log(`ingestDump: gamesScanned=${gamesScanned} gamesUsed=${gamesUsed} positions=${finalized.positionCount} filteredBelowMinGames=${filteredCount}`);
  // eslint-disable-next-line no-console
  console.log(`ingestDump: peak memory ${peakMemoryMB()}MB, seconds=${Math.round(process.uptime())}`);
  for (const shard of shardFiles) {
    // eslint-disable-next-line no-console
    console.log(`ingestDump: shard ${shard.file} -- ${shard.bytes} bytes, ${shard.positions} positions`);
  }
  if (days.length > 0) {
    // eslint-disable-next-line no-console
    console.log(`ingestDump: observed game date range ${days[0]} .. ${days[days.length - 1]}, ${days.length} day(s) with games`);
  }

  return { manifest, shardFiles, gamesScanned, gamesUsed };
}

if (require.main === module) {
  run(process.argv.slice(2)).catch((err) => {
    // eslint-disable-next-line no-console
    console.error(`ingestDump: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, dumpUrlForMonth, utcDateHeaderToIso, openSource, stopPipeline, run };
