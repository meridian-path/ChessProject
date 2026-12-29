'use strict';

const crypto = require('node:crypto');
const { QuickBoard, uciOf } = require('./quickBoard');
const { ROOT_MAX_PLY } = require('./aggregate');

/**
 * walkPositions() for millions of games. Same answers, less work: nearly every
 * game starts with moves some earlier game already played, so the first plies
 * are looked up instead of replayed, and the board (quickBoard.js) only takes
 * over where a game leaves the known tree.
 *
 * Positions come out as numbers, not text: a position key is 24 hex digits,
 * which is three 32-bit words, and a move is one small number (uciOf()).
 */

const CACHED_PLIES = 8;
const MAX_CACHED = 300000;

const keyHex = (a, b, c) => [a, b, c].map((n) => n.toString(16).padStart(8, '0')).join('');

function treeNode(epd, code) {
  // node:crypto is eight times faster than src/sha1.js, which exists for the browser. Same digest.
  const hex = crypto.hash('sha1', epd, 'hex');
  return {
    a: Number.parseInt(hex.slice(0, 8), 16),
    b: Number.parseInt(hex.slice(8, 16), 16),
    c: Number.parseInt(hex.slice(16, 24), 16),
    code,
    next: null,
  };
}

class Walker {
  constructor({ maxPlies = 16 } = {}) {
    this.maxPlies = maxPlies;
    /** Position i of the last game walked: its key in keys[3i..3i+2], and the move that led to it in moves[i]. */
    this.keys = new Uint32Array(3 * (maxPlies + 1));
    this.moves = new Uint16Array(maxPlies + 1);
    this.board = new QuickBoard();
    this.root = treeNode(this.board.epd(), 0);
    this.cached = 0;
    /** [path, posKey] of every opening path up to ROOT_MAX_PLY this walker met for the first time, for root.json's pathIndex. */
    this.newPaths = [];
  }

  _put(i, node) {
    this.keys[3 * i] = node.a;
    this.keys[3 * i + 1] = node.b;
    this.keys[3 * i + 2] = node.c;
    this.moves[i] = node.code;
  }

  /** @param {string[]} sanMoves @returns {number} how many positions the game passed, the start included. */
  walk(sanMoves) {
    const limit = Math.min(sanMoves.length, this.maxPlies);
    let node = this.root;
    this._put(0, node);
    let i = 0;
    for (; i < limit; i += 1) {
      const known = node.next && node.next.get(sanMoves[i]);
      if (!known) break;
      node = known;
      this._put(i + 1, node);
    }
    if (i === limit) return i + 1;

    this.board.reset();
    for (let j = 1; j <= i; j += 1) this.board.apply(this.moves[j]);
    for (; i < limit; i += 1) {
      const code = this.board.play(sanMoves[i]);
      if (code < 0) break; // an unreadable move ends the usable prefix, as in walkPositions()
      const child = treeNode(this.board.epd(), code);
      this._put(i + 1, child);
      // The first plies always stay in the tree: that is what makes a new path show up only once.
      if (node && (i < ROOT_MAX_PLY || (i < CACHED_PLIES && this.cached < MAX_CACHED))) {
        if (!node.next) node.next = new Map();
        node.next.set(sanMoves[i], child);
        node = child;
        this.cached += 1;
        if (i < ROOT_MAX_PLY) this.newPaths.push([Array.from(this.moves.subarray(1, i + 2), uciOf).join(','), keyHex(child.a, child.b, child.c)]);
      } else {
        node = null;
      }
    }
    return i + 1;
  }

  /** The last game walked, in walkPositions()'s shape. */
  nodes(count) {
    return Array.from({ length: count }, (_, i) => ({
      posKey: keyHex(this.keys[3 * i], this.keys[3 * i + 1], this.keys[3 * i + 2]),
      ply: i,
      move: i === 0 ? null : { uci: uciOf(this.moves[i]) },
    }));
  }
}

module.exports = { Walker, keyHex };
