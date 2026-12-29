'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Chess } = require('chess.js');

const { KeyNumbers } = require('../src/ingest/countVisits');
const { gameWords, unpackVisit, visitsOfBatch, VisitFiles, forEachVisit, WORDS, PARTS } = require('../src/ingest/visits');
const { Walker } = require('../src/ingest/fastWalk');
const { classifyGame, resultLetter } = require('../src/ingest/gameFilter');
const { iterateGames } = require('../src/ingest/pgnStream');
const { buildEcoCodeToFamilySlug, familySlugForGame } = require('../src/ingest/familyLookup');
const { writeShards } = require('../src/ingest/writeShards');
const { buildEcoDataset } = require('../src/ecoData');
const { buildFamilyIndex } = require('../src/ecoFamilies');
const { run } = require('../scripts/ingestDump');
const { countPlainly } = require('./helpers/plainCount');

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'ingest', 'sample.pgn');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ingest-count-'));

/** Games that keep meeting each other: few choices per move, so positions repeat, transpose and come back within a game. */
function closeGames(count) {
  let seed = 7;
  const random = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 2 ** 32; };
  const pick = (list) => list[Math.floor(random() * list.length)];
  return Array.from({ length: count }, (_, g) => {
    const chess = new Chess();
    const plies = 1 + Math.floor(random() * 20);
    const first = ['e4', 'd4', 'Nf3', 'Nf6', 'Nc6', 'Ng1', 'Ng8', 'e5', 'd5', 'c4'];
    for (let i = 0; i < plies; i += 1) {
      const legal = chess.moves();
      const usual = legal.filter((san) => first.includes(san));
      chess.move(pick(usual.length > 0 && random() < 0.9 ? usual : legal));
    }
    const elo = 1130 + Math.floor(random() * 180);
    const [event, clock] = pick([['Bullet', '60+0'], ['Blitz', '180+2'], ['Rapid', '600+0'], ['Correspondence', '-']]);
    const [eco, opening] = pick([['C50', 'Italian Game'], ['B01', 'Scandinavian Defense'], ['?', '?'], ['Z99', 'Made Up Opening: Line']]);
    return `[Event "Rated ${event} game"]\n[Result "${pick(['1-0', '0-1', '1/2-1/2', '*'])}"]\n[UTCDate "2026.11.${String(1 + (g % 28)).padStart(2, '0')}"]\n[WhiteElo "${elo}"]\n[BlackElo "${elo + Math.floor(random() * 120)}"]\n[ECO "${eco}"]\n[Opening "${opening}"]\n[TimeControl "${clock}"]\n\n${chess.history().join(' ')} 1-0\n`;
  }).join('\n');
}

let loadedFamilies = null; // takes seconds, and never changes
function families() {
  loadedFamilies ||= {
    ecoCodeToFamilySlug: buildEcoCodeToFamilySlug(),
    familyDisplayNames: new Map(buildFamilyIndex(buildEcoDataset().lines).map((f) => [f.slug, f.family])),
  };
  return loadedFamilies;
}

/** The files the old way of counting writes for the same games. */
async function plainFiles(source, { minGames, maxPlies }) {
  const { ecoCodeToFamilySlug, familyDisplayNames } = families();
  const games = [];
  for await (const { headers, movetextPrefix } of iterateGames(fs.createReadStream(source), { maxPlies })) {
    const { include, band, pool, balanced, avgElo } = classifyGame(headers);
    if (!include) continue;
    const familySlug = familySlugForGame({ ecoCodeToFamilySlug, ecoHeader: headers.ECO, openingHeader: headers.Opening });
    games.push({ band, pool, balanced, avgElo, resultLetter: resultLetter(headers.Result), familySlug, moves: movetextPrefix });
  }
  const finalized = countPlainly(games, { minGames, maxPlies });
  const outDir = tmpDir();
  writeShards({ outDir, finalized, familyDisplayNames });
  return readShards(outDir);
}

function readShards(dir) {
  const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json') && f !== 'manifest.json').sort();
  return Object.fromEntries(files.map((f) => [f.replace(/\\/g, '/'), fs.readFileSync(path.join(dir, f), 'utf8')]));
}

test('the import writes byte for byte what counting everything in memory gives', { timeout: 120000 }, async () => {
  const close = path.join(tmpDir(), 'close.pgn');
  fs.writeFileSync(close, closeGames(2000));
  let positions = 0;
  for (const [source, minGames, maxPlies] of [[FIXTURE_PATH, 1, 16], [close, 1, 16], [close, 20, 16], [close, 5, 2]]) {
    const out = tmpDir();
    await run(['--source', source, '--out', out, '--workers', '2', '--min-games', String(minGames), '--max-plies', String(maxPlies)]);
    const [ours, plain] = [readShards(out), await plainFiles(source, { minGames, maxPlies })];
    assert.deepEqual(Object.keys(ours), Object.keys(plain));
    for (const [file, text] of Object.entries(plain)) assert.ok(ours[file] === text, `${file} differs at --min-games ${minGames} --max-plies ${maxPlies}`);
    if (minGames === 20) positions = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')).shards.reduce((n, s) => n + s.positions, 0);
  }
  assert.ok(positions > 20, `only ${positions} positions had 20 games, so the cut was hardly tested`);
});

test('a visit comes back from its file as it was', () => {
  const facts = { band: '2000+', pool: 'rapid_classical', resultLetter: 'l', balanced: true, familyId: 40000, avgElo: 2203.5 };
  const lower = { band: 'u1200', pool: 'bullet', resultLetter: 'w', balanced: false, familyId: 0, avgElo: 800 };
  const batch = { firstGame: 12, moves: ['e4 e5', ''], facts: Uint32Array.from([...gameWords(facts), ...gameWords(lower)]) };
  const files = new VisitFiles(tmpDir(), { bufferWords: WORDS }); // room for one visit, so buffers spill on the way
  files.add(visitsOfBatch(new Walker(), batch));
  const seen = [];
  for (const file of files.close()) forEachVisit(file, (v, at) => seen.push({ game: v[at + 3], ...unpackVisit(v, at) }));
  seen.sort((a, b) => a.game - b.game || a.ply - b.ply);
  assert.equal(seen.length, 4);
  assert.deepEqual(seen.map((v) => [v.game, v.ply]), [[12, 0], [12, 1], [12, 2], [13, 0]]);
  for (const [visit, given] of [[seen[1], facts], [seen[3], lower]]) assert.deepEqual({ ...visit, ...given }, visit);
});

test('gameWords refuses what does not fit instead of storing something else', () => {
  const good = { band: 'u1200', pool: 'blitz', resultLetter: 'w', balanced: false, familyId: 1, avgElo: 1000 };
  assert.equal(gameWords(good).length, 2);
  for (const bad of [{ band: 'x' }, { pool: 'x' }, { resultLetter: null }, { familyId: 70000 }, { avgElo: 1000.25 }, { avgElo: 40000 }, { avgElo: NaN }]) {
    assert.throws(() => gameWords({ ...good, ...bad }), /visits/, JSON.stringify(bad));
  }
});

test('a file of visits that was cut short is an error, not a smaller count', () => {
  const file = path.join(tmpDir(), 'cut.bin');
  fs.writeFileSync(file, Buffer.alloc(WORDS * 4 * 3 - 1));
  assert.throws(() => forEachVisit(file, () => {}), /middle of a visit/);
});

test('KeyNumbers numbers keys in order, tells near-equal ones apart and grows', () => {
  const numbers = new KeyNumbers();
  const keys = Array.from({ length: 100000 }, (_, i) => [i % 3, i % 1000, 7, i]);
  keys.forEach((key, i) => assert.equal(numbers.add(...key), i));
  keys.forEach((key, i) => assert.equal(numbers.get(...key), i));
  assert.equal(numbers.add(...keys[5]), 5);
  assert.equal(numbers.size, keys.length);
  assert.equal(numbers.get(1, 1, 8, 1), -1);
});

test('visits are spread over every part', () => {
  assert.equal(PARTS, 64);
  const lines = closeGames(200).split('\n').filter((line) => /^[a-hNBRQKO]/.test(line)).map((line) => line.replace(/ 1-0$/, ''));
  const facts = lines.flatMap(() => gameWords({ band: 'u1200', pool: 'blitz', resultLetter: 'w', balanced: false, familyId: 0, avgElo: 1000 }));
  const { words, starts } = visitsOfBatch(new Walker(), { firstGame: 0, moves: lines, facts: Uint32Array.from(facts) });
  assert.equal(starts[PARTS], words.length);
  for (let p = 0; p < PARTS; p += 1) {
    assert.ok(starts[p + 1] > starts[p], `part ${p} is empty`);
    for (let at = starts[p]; at < starts[p + 1]; at += WORDS) assert.equal(words[at] >>> 26, p);
  }
});
