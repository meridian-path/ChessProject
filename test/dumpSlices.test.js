'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { iterateSlices, localFile, remoteFile } = require('../src/ingest/dumpSlices');
const { run } = require('../scripts/ingestDump');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ingest-slices-'));
const GAMES = 3000;
const PER_DAY = GAMES / 30;

const game = (i) => `[Event "Rated Blitz game"]\n[Site "https://lichess.org/${i}"]\n[Result "${i % 3 ? '1-0' : '0-1'}"]\n[UTCDate "2026.11.${String(1 + Math.floor(i / PER_DAY)).padStart(2, '0')}"]\n[WhiteElo "1500"]\n[BlackElo "1510"]\n[ECO "C50"]\n[Opening "Italian Game"]\n[TimeControl "180+0"]\n\n1. e4 e5 2. Nf3 ${i % 2 ? 'Nc6' : 'd6'} ${'x'.repeat(i % 7)} 1-0\n\n`;

/** A month written as pzstd writes it: blocks cut at fixed lengths, in the middle of games. */
function month(blockBytes = 4000) {
  const text = Buffer.from(Array.from({ length: GAMES }, (_, i) => game(i)).join(''));
  const parts = [];
  for (let at = 0; at < text.length; at += blockBytes) {
    const packed = zlib.zstdCompressSync(text.subarray(at, at + blockBytes));
    const header = Buffer.from('502a4d180400000000000000', 'hex');
    header.writeUInt32LE(packed.length, 8);
    parts.push(header, packed);
  }
  return Buffer.concat(parts);
}

function monthFile() {
  const file = path.join(tmpDir(), 'month.pgn.zst');
  fs.writeFileSync(file, month());
  return file;
}

async function numbersOf(games) {
  const numbers = [];
  for await (const { headers } of games) numbers.push(Number(headers.Site.split('/').pop()));
  return numbers;
}

/** Runs `body` against a small web server that holds the month and notes every request. */
async function withServer(answer, body) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, range: req.headers.range, agent: req.headers['user-agent'] });
    answer(req, res, requests);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await body(remoteFile(`http://127.0.0.1:${server.address().port}/month.pgn.zst`, { userAgent: 'test-agent' }), requests);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function serve(data, req, res, { upTo = Infinity } = {}) {
  if (req.method === 'HEAD') { res.writeHead(200, { 'Content-Length': data.length }).end(); return; }
  const start = Number(/^bytes=(\d+)-$/.exec(req.headers.range)[1]);
  res.writeHead(206, { 'Content-Length': data.length - start });
  if (start + upTo < data.length) res.write(data.subarray(start, start + upTo), () => res.destroy());
  else res.end(data.subarray(start));
}

test('slices take whole games from all over the month, the number asked for and none twice', async () => {
  const numbers = await numbersOf(iterateSlices(localFile(monthFile()), { slices: 10, games: 200 }));
  assert.equal(numbers.length, 200);
  assert.equal(new Set(numbers).size, 200);
  for (let s = 0; s < 10; s += 1) {
    const slice = numbers.slice(s * 20, (s + 1) * 20);
    assert.deepEqual(slice, slice.map((_, i) => slice[0] + i), `slice ${s} is not one stretch of games`);
    assert.ok(Math.abs(slice[0] - (s * GAMES) / 10) < 60, `slice ${s} starts at game ${slice[0]}`);
  }
  assert.equal(numbers[0], 0, 'the first slice keeps the very first game');
});

test('slices that meet lose at most the game on the border, and repeat none', async () => {
  const numbers = await numbersOf(iterateSlices(localFile(monthFile()), { slices: 7, games: GAMES * 2 }));
  assert.deepEqual(numbers, [...new Set(numbers)].sort((a, b) => a - b));
  assert.ok(numbers.length >= GAMES - 2 * 6 && numbers.length <= GAMES, `${numbers.length} of ${GAMES}`);
  assert.equal(numbers[numbers.length - 1], GAMES - 1, 'the last slice runs to the end of the file');
});

test('over the web each slice is one request for a part of the file, one after the other', async () => {
  const data = month();
  await withServer((req, res) => serve(data, req, res), async (file, requests) => {
    const numbers = await numbersOf(iterateSlices(file, { slices: 5, games: 100 }));
    assert.deepEqual(numbers, await numbersOf(iterateSlices(localFile(monthFile()), { slices: 5, games: 100 })));
    assert.deepEqual(requests.map((r) => r.method), ['HEAD', 'GET', 'GET', 'GET', 'GET', 'GET']);
    assert.deepEqual(requests.slice(1).map((r) => r.range), [0, 1, 2, 3, 4].map((i) => `bytes=${Math.floor((data.length * i) / 5)}-`));
    assert.ok(requests.every((r) => r.agent === 'test-agent'));
  });
});

test('a connection that breaks is taken up again where it broke, with no game lost or doubled', async () => {
  const data = month();
  await withServer((req, res) => serve(data, req, res, { upTo: 25000 }), async (file, requests) => {
    const numbers = await numbersOf(iterateSlices(file, { slices: 1, games: GAMES, retryDelayMs: 1 }));
    assert.deepEqual(numbers, Array.from({ length: GAMES }, (_, i) => i));
    assert.ok(requests.length > 3, 'the connection never broke');
  });
});

test('the import gives up at once on a refusal, on a server that sends the whole file, and after three broken tries', async () => {
  const data = month();
  const attempt = (file) => numbersOf(iterateSlices(file, { slices: 2, games: 10, retryDelayMs: 1 }));
  await withServer((req, res) => (req.method === 'HEAD' ? serve(data, req, res) : res.writeHead(429).end()), async (file, requests) => {
    await assert.rejects(attempt(file), /answered 429/);
    assert.equal(requests.length, 2);
  });
  await withServer((req, res) => (req.method === 'HEAD' ? serve(data, req, res) : res.writeHead(200).end(data)), async (file, requests) => {
    await assert.rejects(attempt(file), /ignored the request for a part/);
    assert.equal(requests.length, 2);
  });
  await withServer((req, res) => (req.method === 'HEAD' ? serve(data, req, res) : res.destroy()), async (file, requests) => {
    await assert.rejects(attempt(file));
    assert.equal(requests.length, 4);
  });
});

test('a dump that is not in separate blocks is refused with advice', async () => {
  const file = path.join(tmpDir(), 'one-block.zst');
  fs.writeFileSync(file, Buffer.concat([zlib.zstdCompressSync(Buffer.from(game(1))), Buffer.alloc(65 * 1024 * 1024, 1)]));
  await assert.rejects(numbersOf(iterateSlices(localFile(file), { slices: 2, games: 2 })), /without --slices/);
});

test('run(): a count in slices says so in its manifest', { timeout: 60000 }, async () => {
  const out = tmpDir();
  const { gamesScanned } = await run(['--source', monthFile(), '--slices', '15', '--games', '300', '--min-games', '1', '--workers', '1', '--out', out]);
  const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  assert.equal(gamesScanned, 300);
  assert.equal(manifest.slices, 15);
  assert.equal(manifest.observedDays, 15);
  assert.deepEqual(manifest.observedGameDateRange, ['2026-11-01', '2026-11-29']);
});
