'use strict';

const { Chess } = require('chess.js');
const { fenToEpd, posKeyFromEpd } = require('./positionWalk');

/**
 * walkPositions() for millions of games at once. Same answers, less work:
 * nearly every game starts with moves some earlier game already played, so
 * the first plies are looked up instead of replayed, and chess.js only takes
 * over where a game leaves the known tree.
 */

const CACHED_PLIES = 8;
const MAX_CACHED = 300000;

/** @returns {(sanMoves: string[]) => string[]} [startKey, key1, uci1, key2, uci2, ...] */
function createWalker({ maxPlies = 16 } = {}) {
  const start = new Chess().fen();
  const root = { key: posKeyFromEpd(fenToEpd(start)), uci: null, fen: start, next: null };
  const chess = new Chess();
  let cached = 0;

  return function walk(sanMoves) {
    const limit = Math.min(sanMoves.length, maxPlies);
    const out = [root.key];
    let node = root;
    let i = 0;
    for (; i < limit; i += 1) {
      const known = node.next && node.next.get(sanMoves[i]);
      if (!known) break;
      out.push(known.key, known.uci);
      node = known;
    }
    if (i === limit) return out;

    chess.load(node.fen);
    for (; i < limit; i += 1) {
      let move;
      try {
        move = chess.move(sanMoves[i], { strict: false });
      } catch (err) {
        break; // an unreadable move ends the usable prefix, as in walkPositions()
      }
      if (!move) break;
      const fen = chess.fen();
      const key = posKeyFromEpd(fenToEpd(fen));
      out.push(key, move.lan);
      if (node && i < CACHED_PLIES && cached < MAX_CACHED) {
        const child = { key, uci: move.lan, fen, next: null };
        if (!node.next) node.next = new Map();
        node.next.set(sanMoves[i], child);
        node = child;
        cached += 1;
      } else {
        node = null;
      }
    }
    return out;
  };
}

/** The shape AggregateBuilder.addGame() reads, from walk()'s flat list. */
function toNodes(flat) {
  const nodes = [{ posKey: flat[0], ply: 0, move: null }];
  for (let i = 1; i < flat.length; i += 2) nodes.push({ posKey: flat[i], ply: (i + 1) / 2, move: { uci: flat[i + 1] } });
  return nodes;
}

module.exports = { createWalker, toNodes };
