'use strict';

const { AggregateBuilder } = require('./aggregate');
const { keyHex } = require('./fastWalk');
const { uciOf } = require('./quickBoard');
const { NO_MOVE, cellOf, unpackVisit, forEachVisit } = require('./visits');

/**
 * Numbers for keys of four 32-bit words: the first new key is 0, the next 1.
 * A plain Map would need an object or a string per key, five times the memory
 * for the millions of positions that turn out to be too rare to keep.
 */
class KeyNumbers {
  constructor() {
    this.size = 0;
    this.keys = new Uint32Array(4 * 32768);
    this.slots = new Int32Array(65536).fill(-1);
  }

  _slot(a, b, c, d) {
    const mask = this.slots.length - 1;
    // Position keys are hashes already. The top bits of `a` are the same all through a part, `b` is not.
    let slot = (b ^ Math.imul(d, 0x9e3779b1)) & mask;
    for (;;) {
      const n = this.slots[slot];
      if (n < 0) return slot;
      const at = 4 * n;
      if (this.keys[at + 1] === b && this.keys[at] === a && this.keys[at + 2] === c && this.keys[at + 3] === d) return slot;
      slot = (slot + 1) & mask;
    }
  }

  /** The key's number, or -1 when it has none. */
  get(a, b, c, d) {
    return this.slots[this._slot(a, b, c, d)];
  }

  /** The key's number, a new one if need be. */
  add(a, b, c, d) {
    const slot = this._slot(a, b, c, d);
    if (this.slots[slot] >= 0) return this.slots[slot];
    const n = this.size;
    this.keys.set([a, b, c, d], 4 * n);
    this.slots[slot] = n;
    this.size += 1;
    if (this.size * 4 === this.keys.length) this._grow();
    return n;
  }

  _grow() {
    const keys = new Uint32Array(this.keys.length * 2);
    keys.set(this.keys);
    this.keys = keys;
    this.slots = new Int32Array(this.slots.length * 2).fill(-1);
    for (let n = 0; n < this.size; n += 1) this.slots[this._slot(...keys.subarray(4 * n, 4 * n + 4))] = n;
  }
}

/**
 * Counts one file of visits. The first reading only counts games per position,
 * band and pool; the second counts moves, results and family votes, but only
 * for the positions that made the cut somewhere. Votes and depth come from
 * every band and pool, so they are the same as when nothing is left out.
 *
 * @param {{file: string, minGames: number, familySlugs: Array<string|null>}} args
 *   familySlugs[id] is the slug behind a visit's family number.
 * @returns {{kept: Array<object>, filteredCount: number}} see AggregateBuilder.kept()
 */
function countVisits({ file, minGames, familySlugs }) {
  const numbers = new KeyNumbers();
  let games = new Uint32Array(32768);
  forEachVisit(file, (v, at) => {
    const n = numbers.add(v[at], v[at + 1], v[at + 2], cellOf(v[at + 4]));
    if (n === games.length) {
      const more = new Uint32Array(games.length * 2);
      more.set(games);
      games = more;
    }
    games[n] += 1;
  });

  const wanted = new KeyNumbers();
  const posKeys = [];
  let filteredCount = 0;
  for (let n = 0; n < numbers.size; n += 1) {
    if (games[n] < minGames) { filteredCount += 1; continue; }
    const [a, b, c] = numbers.keys.subarray(4 * n, 4 * n + 3);
    if (wanted.add(a, b, c, 0) === posKeys.length) posKeys.push(keyHex(a, b, c));
  }

  const builder = new AggregateBuilder();
  forEachVisit(file, (v, at) => {
    const n = wanted.get(v[at], v[at + 1], v[at + 2], 0);
    if (n < 0) return;
    const { familyId, moveCode, ...visit } = unpackVisit(v, at);
    builder.addVisit({
      ...visit,
      posKey: posKeys[n],
      familySlug: familySlugs[familyId],
      uci: moveCode === NO_MOVE ? null : uciOf(moveCode),
      order: v[at + 3] * 256 + visit.ply,
    });
  });
  return { kept: builder.kept({ minGames }), filteredCount };
}

module.exports = { KeyNumbers, countVisits };
