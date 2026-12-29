'use strict';

const { Chess } = require('chess.js');

/**
 * A chess board that does only what counting openings needs: play one written
 * move, say which move it was, and describe the position. chess.js lists every
 * legal move to do that, which made it four fifths of the import's time.
 *
 * It answers exactly as chess.js does, en passant and castling details
 * included (test/quickBoard.test.js plays both side by side). A move it is not
 * sure about goes to chess.js, so an odd spelling costs time, never a count.
 *
 * Squares are 0x88 numbers with a8 = 0, as in chess.js. White pieces are 1 to
 * 6 (pawn, knight, bishop, rook, queen, king), black ones the negative.
 */

const PIECES = ['', 'P', 'N', 'B', 'R', 'Q', 'K'];
const [PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING] = [1, 2, 3, 4, 5, 6];
const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_STEPS = [-17, -15, 15, 17];
const ROOK_STEPS = [-16, -1, 1, 16];
const ALL_STEPS = [...BISHOP_STEPS, ...ROOK_STEPS];
const NO_SQUARE = -1;
const [E1, A1, H1, E8, A8, H8] = [116, 112, 119, 4, 0, 7];
const CASTLE_CHARS = 'KQkq';
// Moving from or to one of these squares ends the castling rights in the mask.
const CASTLING_LOST = new Uint8Array(128);
[[E1, 3], [H1, 1], [A1, 2], [E8, 12], [H8, 4], [A8, 8]].forEach(([square, bits]) => { CASTLING_LOST[square] = bits; });
const PLAIN_SAN = /^([NBRQK])?([a-h])?([1-8])?x?([a-h])([1-8])(?:=?([NBRQ]))?[+#]?[?!]*$/;
const CASTLE_SAN = /^O-O(-O)?[+#]?[?!]*$/;

const START = new Int8Array(128);
[ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK].forEach((piece, file) => {
  START[file] = -piece;
  START[16 + file] = -PAWN;
  START[96 + file] = PAWN;
  START[112 + file] = piece;
});

const squareName = (square) => 'abcdefgh'[square & 7] + (8 - (square >> 4));
const squareAt = (name) => (8 - Number(name[1])) * 16 + name.charCodeAt(0) - 97;

/** A move as one 15-bit number: from, to and what a pawn became. */
const moveCode = (from, to, promotion) => (((from >> 4) * 8 + (from & 7)) << 9) | (((to >> 4) * 8 + (to & 7)) << 3) | promotion;

/** The same move as chess.js writes it in `lan`: "e2e4", "a7b8q". */
function uciOf(code) {
  const square = (n) => 'abcdefgh'[n & 7] + (8 - (n >> 3));
  return square(code >> 9) + square((code >> 3) & 63) + PIECES[code & 7].toLowerCase();
}

function codeOfUci(uci) {
  return moveCode(squareAt(uci), squareAt(uci.slice(2)), uci.length > 4 ? PIECES.indexOf(uci[4].toUpperCase()) : 0);
}

class QuickBoard {
  constructor() {
    this.board = new Int8Array(128);
    this.reset();
  }

  reset() {
    this.board.set(START);
    this.white = true;
    this.castling = 15; // K 1, Q 2, k 4, q 8
    this.ep = NO_SQUARE;
    this.kings = [E8, E1]; // black's, white's
  }

  _attacked(square, byWhite) {
    const b = this.board;
    const sign = byWhite ? 1 : -1;
    const pawnRow = square + (byWhite ? 16 : -16);
    if (!((pawnRow - 1) & 0x88) && b[pawnRow - 1] === sign * PAWN) return true;
    if (!((pawnRow + 1) & 0x88) && b[pawnRow + 1] === sign * PAWN) return true;
    for (const step of KNIGHT_STEPS) if (!((square + step) & 0x88) && b[square + step] === sign * KNIGHT) return true;
    for (let i = 0; i < 8; i += 1) {
      const step = ALL_STEPS[i];
      const slider = i < 4 ? BISHOP : ROOK;
      let at = square + step;
      if (!(at & 0x88) && b[at] === sign * KING) return true;
      while (!(at & 0x88)) {
        const piece = b[at] * sign;
        if (piece === slider || piece === QUEEN) return true;
        if (b[at] !== 0) break;
        at += step;
      }
    }
    return false;
  }

  /** Would this move leave the mover's own king attacked? */
  _exposesKing(from, to, enPassant) {
    const b = this.board;
    const taken = b[to];
    const behind = to + (this.white ? 16 : -16);
    const passed = b[behind];
    b[to] = b[from];
    b[from] = 0;
    if (enPassant) b[behind] = 0;
    const king = Math.abs(b[to]) === KING ? to : this.kings[this.white ? 1 : 0];
    const exposed = this._attacked(king, !this.white);
    b[from] = b[to];
    b[to] = taken;
    if (enPassant) b[behind] = passed;
    return exposed;
  }

  /** Can the piece on `from` go to `to`, own king's safety aside? */
  _reaches(from, to, kind) {
    const b = this.board;
    const step = to - from;
    if (kind === KNIGHT) return KNIGHT_STEPS.includes(step);
    if (kind === KING) return ALL_STEPS.includes(step);
    const rows = (to >> 4) - (from >> 4);
    const files = (to & 7) - (from & 7);
    const straight = rows === 0 || files === 0;
    if (!straight && Math.abs(rows) !== Math.abs(files)) return false;
    if (straight ? kind === BISHOP : kind === ROOK) return false;
    const by = Math.sign(rows) * 16 + Math.sign(files);
    for (let at = from + by; at !== to; at += by) if (b[at] !== 0) return false;
    return true;
  }

  _pawnReaches(from, to) {
    const b = this.board;
    const forward = this.white ? -16 : 16;
    const step = to - from;
    if (step === forward) return b[to] === 0;
    if (step === 2 * forward) return (from >> 4) === (this.white ? 6 : 1) && b[to] === 0 && b[from + forward] === 0;
    if (step !== forward - 1 && step !== forward + 1) return false;
    return b[to] !== 0 || to === this.ep;
  }

  /** The move's code when exactly one legal move fits the text, else -1. */
  _read(san) {
    const b = this.board;
    const sign = this.white ? 1 : -1;
    const castle = CASTLE_SAN.exec(san);
    if (castle) {
      const king = this.white ? E1 : E8;
      const long = castle[1] !== undefined;
      if (!(this.castling & ((long ? 2 : 1) << (this.white ? 0 : 2)))) return -1;
      const side = long ? -1 : 1;
      if (b[king + side] !== 0 || b[king + 2 * side] !== 0 || (long && b[king - 3] !== 0)) return -1;
      for (let i = 0; i < 3; i += 1) if (this._attacked(king + i * side, !this.white)) return -1;
      return moveCode(king, king + 2 * side, 0);
    }
    const m = PLAIN_SAN.exec(san);
    if (!m) return -1;
    const kind = m[1] ? PIECES.indexOf(m[1]) : PAWN;
    const to = (8 - m[5]) * 16 + m[4].charCodeAt(0) - 97;
    const enPassant = kind === PAWN && to === this.ep;
    if (b[to] * sign > 0 || (b[to] === 0 && !enPassant && san.includes('x'))) return -1;
    const promotion = m[6] ? PIECES.indexOf(m[6]) : 0;
    if ((promotion !== 0) !== (kind === PAWN && (to >> 4) === (this.white ? 0 : 7))) return -1;
    const file = m[2] ? m[2].charCodeAt(0) - 97 : -1;
    const row = m[3] ? 8 - m[3] : -1;
    let found = -1;
    for (let from = 0; from < 128; from += 1) {
      if (from & 0x88) { from += 7; continue; }
      if (b[from] !== sign * kind || (file >= 0 && (from & 7) !== file) || (row >= 0 && (from >> 4) !== row)) continue;
      if (kind === PAWN ? !this._pawnReaches(from, to) : !this._reaches(from, to, kind)) continue;
      if (this._exposesKing(from, to, enPassant)) continue;
      if (found >= 0) return -1;
      found = from;
    }
    return found < 0 ? -1 : moveCode(found, to, promotion);
  }

  /** Plays a move given by its code, which must be legal here. */
  apply(code) {
    const b = this.board;
    const from = ((code >> 12) << 4) | ((code >> 9) & 7);
    const to = (((code >> 6) & 7) << 4) | ((code >> 3) & 7);
    const sign = this.white ? 1 : -1;
    const kind = b[from] * sign;
    b[to] = code & 7 ? sign * (code & 7) : b[from];
    b[from] = 0;
    let ep = NO_SQUARE;
    if (kind === PAWN) {
      if (to === this.ep) b[to + sign * 16] = 0;
      if (Math.abs(to - from) === 32) ep = (from + to) / 2;
    } else if (kind === KING) {
      this.kings[this.white ? 1 : 0] = to;
      if (Math.abs(to - from) === 2) {
        b[(from + to) / 2] = sign * ROOK;
        b[to > from ? to + 1 : to - 2] = 0;
      }
    }
    this.castling &= ~(CASTLING_LOST[from] | CASTLING_LOST[to]);
    this.ep = ep;
    this.white = !this.white;
  }

  /** Plays a move as written. @returns {number} its code, or -1 if it cannot be played. */
  play(san) {
    let code = this._read(san);
    if (code < 0) code = this._askChessJs(san);
    if (code >= 0) this.apply(code);
    return code;
  }

  _askChessJs(san) {
    try {
      const move = new Chess(`${this.epd()} 0 1`).move(san, { strict: false });
      return move && move.from !== move.to ? codeOfUci(move.lan) : -1;
    } catch (err) {
      return -1;
    }
  }

  /** The en passant square, named only when a pawn may really take there, as chess.js does. */
  _epName() {
    if (this.ep === NO_SQUARE) return '-';
    const row = this.ep + (this.white ? 16 : -16);
    for (const from of [row + 1, row - 1]) {
      if ((from & 0x88) || this.board[from] !== (this.white ? PAWN : -PAWN)) continue;
      if (!this._exposesKing(from, this.ep, true)) return squareName(this.ep);
    }
    return '-';
  }

  /** What positionWalk.js's fenToEpd() makes of chess.js's FEN for the same position. */
  epd() {
    const b = this.board;
    let text = '';
    for (let row = 0; row < 128; row += 16) {
      let empty = 0;
      if (row > 0) text += '/';
      for (let square = row; square < row + 8; square += 1) {
        const piece = b[square];
        if (piece === 0) { empty += 1; continue; }
        if (empty > 0) { text += empty; empty = 0; }
        text += PIECE_CHARS[piece + 6];
      }
      if (empty > 0) text += empty;
    }
    return `${text} ${this.white ? 'w' : 'b'} ${CASTLING_TEXT[this.castling]} ${this._epName()}`;
  }
}

const PIECE_CHARS = 'kqrbnp PNBRQK';
const CASTLING_TEXT = Array.from({ length: 16 }, (_, bits) => [...CASTLE_CHARS].filter((c, i) => bits & (1 << i)).join('') || '-');

module.exports = { QuickBoard, uciOf, codeOfUci };
