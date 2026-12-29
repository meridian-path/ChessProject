'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { BANDS } = require('./gameFilter');

/**
 * A visit is one game passing through one position, and the move it played
 * there. Every game leaves up to 17, and all of them go to disk, so memory no
 * longer grows with the number of games: until December 2026 every distinct
 * position was held as an object until the end, and nine in ten never reached
 * the 50-game cut.
 *
 * The visits are spread over PARTS files by position key. All visits to one
 * position are in one file, so each file can be counted on its own
 * (src/ingest/countVisits.js), and the result is exact.
 *
 * One visit is six 32-bit words:
 *   0-2  the position key
 *   3    the game's number, in reading order
 *   4    band and pool (5 bits), result (2), even match (1), ply (8), opening family (16)
 *   5    the move played next, or NO_MOVE (16), twice the average rating (16)
 */

const WORDS = 6;
const VISIT_BYTES = WORDS * 4;
const PARTS = 64;
const NO_MOVE = 0xffff;
const MAX_PLIES = 255;
const POOLS = ['bullet', 'blitz', 'rapid_classical'];
const CELLS = BANDS.flatMap(({ key }) => POOLS.map((pool) => ({ band: key, pool })));
const CELL_INDEX = new Map(CELLS.map(({ band, pool }, i) => [`${band}|${pool}`, i]));
const RESULTS = ['w', 'd', 'l'];

/** The two words that are the same for every visit of one game (ply and move left empty). */
function gameWords({ band, pool, resultLetter, balanced, familyId, avgElo }) {
  const cell = CELL_INDEX.get(`${band}|${pool}`);
  const result = RESULTS.indexOf(resultLetter);
  const doubledElo = avgElo * 2;
  if (cell === undefined || result < 0) throw new Error(`visits: cannot store band "${band}", pool "${pool}", result "${resultLetter}"`);
  if (!Number.isInteger(doubledElo) || doubledElo < 0 || doubledElo > 0xffff) throw new Error(`visits: average rating ${avgElo} does not fit`);
  if (familyId > 0xffff) throw new Error('visits: more than 65,536 opening families');
  return [((cell << 27) | (result << 25) | ((balanced ? 1 : 0) << 24) | familyId) >>> 0, doubledElo];
}

/** The opposite of the packing above, for one visit. */
const cellOf = (word4) => word4 >>> 27;
function unpackVisit(words, at) {
  const w = words[at + 4];
  return {
    ...CELLS[w >>> 27],
    resultLetter: RESULTS[(w >>> 25) & 3],
    balanced: ((w >>> 24) & 1) === 1,
    ply: (w >>> 16) & 0xff,
    familyId: w & 0xffff,
    moveCode: words[at + 5] >>> 16,
    avgElo: (words[at + 5] & 0xffff) / 2,
  };
}

/**
 * Walks a batch of games and returns its visits grouped by part, in reading
 * order inside each part. `starts[p]..starts[p + 1]` are part p's words.
 *
 * @param {import('./fastWalk').Walker} walker
 * @param {{firstGame: number, moves: string[], facts: Uint32Array}} batch
 *   `moves`: one space-separated line per game; `facts`: gameWords() of each game.
 * @returns {{words: Uint32Array, starts: Uint32Array, paths: Array<[string, string]>}}
 */
function visitsOfBatch(walker, { firstGame, moves, facts }) {
  const all = new Uint32Array(moves.length * (walker.maxPlies + 1) * WORDS);
  const starts = new Uint32Array(PARTS + 1);
  let used = 0;
  moves.forEach((line, g) => {
    const count = walker.walk(line === '' ? [] : line.split(' '));
    for (let i = 0; i < count; i += 1) {
      all[used] = walker.keys[3 * i];
      all[used + 1] = walker.keys[3 * i + 1];
      all[used + 2] = walker.keys[3 * i + 2];
      all[used + 3] = firstGame + g;
      all[used + 4] = facts[2 * g] | (i << 16);
      all[used + 5] = ((i + 1 < count ? walker.moves[i + 1] : NO_MOVE) << 16) | facts[2 * g + 1];
      starts[partOf(all[used]) + 1] += WORDS;
      used += WORDS;
    }
  });
  for (let p = 0; p < PARTS; p += 1) starts[p + 1] += starts[p];
  const next = starts.slice();
  const words = new Uint32Array(used);
  for (let from = 0; from < used; from += WORDS) {
    const p = partOf(all[from]);
    for (let i = 0; i < WORDS; i += 1) words[next[p] + i] = all[from + i];
    next[p] += WORDS;
  }
  return { words, starts, paths: walker.newPaths.splice(0) };
}

const partOf = (firstKeyWord) => firstKeyWord >>> 26; // PARTS = 64

/** The visits on disk: one file per part, written through a small buffer each. */
class VisitFiles {
  constructor(dir, { bufferWords = WORDS * 32768 } = {}) {
    this.files = Array.from({ length: PARTS }, (_, p) => path.join(dir, `visits-${p}.bin`));
    this.fds = this.files.map((file) => fs.openSync(file, 'w'));
    this.buffers = this.files.map(() => new Uint32Array(bufferWords));
    this.filled = new Uint32Array(PARTS);
    this.bytes = 0;
  }

  add({ words, starts }) {
    for (let p = 0; p < PARTS; p += 1) {
      const part = words.subarray(starts[p], starts[p + 1]);
      if (this.filled[p] + part.length > this.buffers[p].length) this._flush(p);
      if (part.length > this.buffers[p].length) this._write(p, part);
      else {
        this.buffers[p].set(part, this.filled[p]);
        this.filled[p] += part.length;
      }
    }
  }

  _write(p, words) {
    const bytes = Buffer.from(words.buffer, words.byteOffset, words.byteLength);
    for (let done = 0; done < bytes.length;) done += fs.writeSync(this.fds[p], bytes, done);
    this.bytes += bytes.length;
  }

  _flush(p) {
    this._write(p, this.buffers[p].subarray(0, this.filled[p]));
    this.filled[p] = 0;
  }

  /** @returns {string[]} the finished files. */
  close() {
    for (let p = 0; p < PARTS; p += 1) this._flush(p);
    this.fds.splice(0).forEach((fd) => fs.closeSync(fd));
    this.buffers = [];
    return this.files;
  }
}

/** Calls `each(words, at)` for every visit in a file, in order, reading a few MB at a time. */
function forEachVisit(file, each) {
  const chunk = new Uint32Array(WORDS * 131072);
  const bytes = Buffer.from(chunk.buffer);
  const fd = fs.openSync(file, 'r');
  try {
    for (;;) {
      let got = 0;
      while (got < bytes.length) {
        const n = fs.readSync(fd, bytes, got, bytes.length - got, null);
        if (n === 0) break;
        got += n;
      }
      if (got % VISIT_BYTES !== 0) throw new Error(`visits: ${file} ends in the middle of a visit`);
      for (let at = 0; at < got / 4; at += WORDS) each(chunk, at);
      if (got < bytes.length) return;
    }
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = {
  PARTS, WORDS, VISIT_BYTES, NO_MOVE, MAX_PLIES, CELLS, gameWords, cellOf, unpackVisit, visitsOfBatch, VisitFiles, forEachVisit,
};
