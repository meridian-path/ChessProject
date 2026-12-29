'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');

const { QuickBoard, uciOf, codeOfUci } = require('../src/ingest/quickBoard');
const { fenToEpd } = require('../src/ingest/positionWalk');

/** Plays the moves on both boards and compares move and position after each. */
function playBoth(moves) {
  const theirs = new Chess();
  const ours = new QuickBoard();
  for (const san of moves) {
    const lan = theirs.move(san).lan;
    assert.equal(uciOf(ours.play(san)), lan, `${san} in ${moves.join(' ')}`);
    assert.equal(ours.epd(), fenToEpd(theirs.fen()), `after ${san} in ${moves.join(' ')}`);
  }
  return ours;
}

test('the quick board agrees with chess.js on random games, and never has to ask it', () => {
  let seed = 20261229;
  const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  let enPassant = 0;
  let promotions = 0;
  for (let g = 0; g < 40; g += 1) {
    const theirs = new Chess();
    const ours = new QuickBoard();
    ours._askChessJs = (san) => assert.fail(`had to ask about ${san} in ${ours.epd()}`);
    for (let ply = 0; ply < 150 && !theirs.isGameOver(); ply += 1) {
      const legal = theirs.moves();
      const san = legal[random(legal.length)];
      const { lan } = theirs.move(san);
      const epd = fenToEpd(theirs.fen());
      assert.equal(uciOf(ours.play(san)), lan, `${san} before ${epd}`);
      assert.equal(ours.epd(), epd);
      if (!epd.endsWith('-')) enPassant += 1;
      if (san.includes('=')) promotions += 1;
    }
  }
  assert.ok(enPassant > 5 && promotions > 5, `the random games met too little: ${enPassant} en passant, ${promotions} promotions`);
});

test('the quick board handles castling on both sides, en passant and promotion', () => {
  playBoth('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 Nc3 Bg4 Be3 Qd7 Qd2 O-O-O'.split(' '));
  playBoth('e4 a6 e5 d5 exd6 cxd6'.split(' '));
  playBoth('a4 b5 axb5 a6 bxa6 Nc6 a7 Nb8 axb8=N Rxa1'.split(' '));
});

test('an en passant square is only named when the capture is legal', () => {
  // White's pawn on e5 may take on d6, unless it is all that stands between the queen on e7 and White's king.
  assert.match(playBoth('e4 e5 f4 exf4 e5 d5'.split(' ')).epd(), / d6$/);
  assert.match(playBoth('e4 e5 f4 exf4 e5 Qe7 a3 d5'.split(' ')).epd(), / -$/);
  assert.match(playBoth('e4 a6 d4 a5'.split(' ')).epd(), / -$/);
});

test('annotations are ignored and unusual spellings go to chess.js', () => {
  const plain = new QuickBoard();
  assert.equal(uciOf(plain.play('e4!?')), 'e2e4');
  assert.equal(uciOf(plain.play('e7e5')), 'e7e5');
  assert.equal(uciOf(plain.play('Ngf3')), 'g1f3');
  assert.equal(uciOf(plain.play('Nb8-c6')), 'b8c6');
});

test('a move that cannot be played is refused and leaves the board alone', () => {
  const board = playBoth(['e4', 'e5']);
  const before = board.epd();
  for (const san of ['Ke3', 'O-O', 'Nxf3', 'exd5', 'Qxh2', 'e8=Q', 'N', '', '--', 'hello']) {
    assert.equal(board.play(san), -1, san);
    assert.equal(board.epd(), before);
  }
  const pinned = playBoth('e4 e5 Nf3 d6 Nc3 Bg4 Bb5'.split(' ')); // check from b5
  assert.equal(pinned.play('a6'), -1, 'does not answer the check');
  assert.equal(uciOf(pinned.play('c6')), 'c7c6');
});

test('codeOfUci and uciOf are opposites', () => {
  for (const uci of ['a1h8', 'h8a1', 'e2e4', 'a7b8q', 'h2g1n']) assert.equal(uciOf(codeOfUci(uci)), uci);
});
