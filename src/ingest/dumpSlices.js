'use strict';

const fs = require('node:fs');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');
const { iterateGames } = require('./pgnStream');

/**
 * Reads a dump in several short stretches spread over the whole month instead
 * of one long one from its first day, for the same number of downloaded bytes.
 *
 * A dump is ordered by time and written by pzstd, which packs the text in
 * independent blocks of a few MB. In front of each stands a 12-byte header
 * with the block's packed size. So one can ask the server for the file from
 * any byte on, find the next header, and unpack from there.
 *
 * The slices start at evenly spaced bytes. That follows the number of games
 * and not the clock: a busy Sunday gets its fair share. Take a number of
 * slices that does not divide the days of the month: 10, 15 or 30 slices of
 * November would all start near midnight.
 *
 * Tried on files and on a web server of our own only (test/dumpSlices.test.js),
 * not yet on database.lichess.org. If that server or a dump turns out to work
 * differently, the run stops with a message before it has downloaded much.
 */

const BLOCK_HEADER = Buffer.from([0x50, 0x2a, 0x4d, 0x18, 4, 0, 0, 0]); // a "skippable frame" holding one 4-byte size
const HEADER_BYTES = 12;
const ZSTD_MAGIC = 0xfd2fb528;
const MAX_SEARCH_BYTES = 64 * 1024 * 1024;
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 60_000;

const unpack = zlib.zstdDecompress && promisify(zlib.zstdDecompress);

/** A file on this machine, for tests and for a dump somebody already has. */
function localFile(file) {
  return {
    size: async () => fs.statSync(file).size,
    from: async (start) => {
      const stream = fs.createReadStream(file, { start });
      return { bytes: stream, stop: () => stream.destroy() };
    },
  };
}

/** A file on a web server. Asks for one stretch at a time and hangs up as soon as it has enough. */
function remoteFile(url, { userAgent }) {
  const headers = { 'User-Agent': userAgent };
  const refused = (response) => Object.assign(new Error(`dumpSlices: the server answered ${response.status} for ${url}`), { final: response.status < 500 });
  return {
    size: async () => {
      const response = await fetch(url, { method: 'HEAD', headers });
      if (!response.ok) throw refused(response);
      const size = Number(response.headers.get('content-length'));
      if (!(size > 0)) throw new Error(`dumpSlices: the server does not say how big ${url} is`);
      return size;
    },
    from: async (start) => {
      const abort = new AbortController();
      const response = await fetch(url, { headers: { ...headers, Range: `bytes=${start}-` }, signal: abort.signal });
      // 200 would be the whole file from its first byte: hang up rather than download it.
      if (response.status !== 206) {
        abort.abort();
        if (response.ok) throw Object.assign(new Error('dumpSlices: the server ignored the request for a part of the file'), { final: true });
        throw refused(response);
      }
      return { bytes: response.body, stop: () => abort.abort() };
    },
  };
}

/** Yields {start, end, data} for each whole block found from byte `start` on. */
async function* readBlocks(bytes, start) {
  const incoming = bytes[Symbol.asyncIterator]();
  let held = Buffer.alloc(0);
  let ended = false;
  async function hold(wanted) {
    const chunks = [held];
    let size = held.length;
    while (size < wanted && !ended) {
      const { value, done } = await incoming.next();
      if (done) ended = true;
      else { chunks.push(value); size += value.length; }
    }
    if (chunks.length > 1) held = Buffer.concat(chunks);
    return size >= wanted;
  }

  let at = -1;
  for (let look = 16 * 1024; at < 0; look *= 2) {
    const more = await hold(look);
    at = held.indexOf(BLOCK_HEADER);
    while (at >= 0 && held.length >= at + HEADER_BYTES + 4 && held.readUInt32LE(at + HEADER_BYTES) !== ZSTD_MAGIC) at = held.indexOf(BLOCK_HEADER, at + 1);
    if (at < 0 && !more) return; // the end of the file, past its last header
    if (at < 0 && look >= MAX_SEARCH_BYTES) throw Object.assign(new Error('dumpSlices: this dump is not written in separate blocks, so it can only be read from its first day. Run without --slices.'), { final: true });
  }
  held = held.subarray(at);
  let offset = start + at;
  while (await hold(HEADER_BYTES)) {
    if (!held.subarray(0, 8).equals(BLOCK_HEADER)) throw Object.assign(new Error(`dumpSlices: no block header at byte ${offset}`), { final: true });
    const end = HEADER_BYTES + held.readUInt32LE(8);
    if (!await hold(end)) throw new Error(`dumpSlices: the file ended inside the block at byte ${offset}`);
    const data = await unpack(held.subarray(HEADER_BYTES, end));
    yield { start: offset, end: offset + end, data };
    held = held.subarray(end);
    offset += end;
  }
}

/** readBlocks(), going on where it was when the connection breaks. */
async function* blocksFrom(file, start, { retryDelayMs }) {
  let next = start;
  for (let failures = 0; ;) {
    let connection = null;
    try {
      connection = await file.from(next);
      for await (const block of readBlocks(connection.bytes, next)) {
        next = block.end;
        failures = 0;
        yield block;
      }
      return;
    } catch (err) {
      failures += 1;
      if (err.final || failures > MAX_RETRIES) throw err;
      // eslint-disable-next-line no-console
      console.log(`dumpSlices: the connection broke at byte ${next} (${err.message}), trying again in ${retryDelayMs / 1000} s`);
      await sleep(retryDelayMs);
    } finally {
      if (connection) connection.stop();
    }
  }
}

const NEW_GAME = '\n[Event "';

/**
 * The text between two bytes of the file, cut at whole games: it starts at the
 * first game that begins there and leaves out the last one, whose end is in the
 * next slice. Every piece ends where a game ends, so a reader who has enough
 * can stop without asking for another block.
 */
async function* wholeGames(file, start, end, options) {
  let tail = null;
  for await (const block of blocksFrom(file, start, options)) {
    if (block.start >= end) return;
    let text = block.data;
    if (tail) text = Buffer.concat([tail, text]);
    else if (start > 0) {
      const first = text.indexOf(NEW_GAME);
      if (first < 0) continue;
      text = text.subarray(first + 1);
    }
    const last = text.lastIndexOf(NEW_GAME) + 1;
    yield text.subarray(0, last);
    tail = text.subarray(last);
  }
  if (tail) yield tail;
}

/**
 * Yields games like iterateGames(), `games` in all, from `slices` places.
 *
 * @param {{size: Function, from: Function}} file localFile() or remoteFile()
 * @param {{slices: number, games: number, maxPlies?: number, retryDelayMs?: number}} options
 */
async function* iterateSlices(file, { slices, games, maxPlies, retryDelayMs = RETRY_DELAY_MS }) {
  if (!unpack) throw new Error('dumpSlices: this Node cannot unpack zstd by itself; use 22.15 or later');
  const size = await file.size();
  const startOf = (i) => Math.floor((size * i) / slices);
  for (let i = 0; i < slices; i += 1) {
    let left = Math.floor((games * (i + 1)) / slices) - Math.floor((games * i) / slices);
    if (left === 0) continue;
    for await (const game of iterateGames(wholeGames(file, startOf(i), startOf(i + 1), { retryDelayMs }), { maxPlies })) {
      yield game;
      left -= 1;
      if (left === 0) break;
    }
  }
}

module.exports = { iterateSlices, localFile, remoteFile };
