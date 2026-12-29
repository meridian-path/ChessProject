'use strict';

/**
 * Opening traps, and how often people fall for each one at each rating. The
 * lines and the words are written here; every number is counted from the
 * site's own Lichess data at build time (countTraps below).
 *
 * `line` ends just before the mistake, so the side to move is the one who can
 * fall for it. `falls` says which of their moves count: one move, or any move
 * that allows a checkmate. `punish` starts with the mistake itself and shows
 * how it goes wrong. `instead` is a sound move in the same position.
 */

const { Chess } = require('chess.js');
const { fenToEpd, posKeyFromEpd } = require('./ingest/positionWalk');
const { RATING_BAND_KEYS } = require('./ratingBands');
const { scoreInterval, wilsonInterval } = require('./stats');

const POOLS = ['bullet', 'blitz', 'rapid_classical'];
// Under this many games in the position, no percentage: the margin would be over 10 points.
const MIN_GAMES = 100;

const TRAPS = [
  {
    slug: 'scholars-mate', name: 'Scholar’s Mate', by: 'white', opening: 'A queen and bishop attack on f7',
    line: 'e4 e5 Qh5 Nc6 Bc4', falls: { mate: 'Qxf7#' }, punish: 'Nf6 Qxf7#', instead: 'g6', after: 'g6 Qf3 Nf6',
    why: 'The queen and bishop both aim at f7, and only the king guards it. Attacking the queen with the knight feels natural, and it’s checkmate next move.',
    fix: 'Push the g-pawn. It hits the queen and blocks her path to f7.',
  },
  {
    slug: 'early-queen-fork', name: 'Early queen fork', by: 'white', opening: 'An early queen on h5',
    line: 'e4 e5 Qh5', falls: { move: 'g6' }, punish: 'g6 Qxe5+ Qe7 Qxh8', instead: 'Nc6', after: 'Nc6',
    why: 'Kicking the queen away looks right. She takes the pawn on e5 with check instead, and the rook in the corner goes next.',
    fix: 'Guard the e5 pawn with your knight first. Then g6 is a good move.',
  },
  {
    slug: 'fried-liver', name: 'Fried Liver Attack', by: 'white', opening: 'Italian Game, Two Knights', href: 'italian-game.html',
    line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5', falls: { move: 'Nxd5' }, punish: 'Nxd5 Nxf7 Kxf7 Qf3+', instead: 'Na5', after: 'Na5',
    why: 'Taking the pawn back is what you’d do anywhere else. Here White gives up the knight on f7 and drags your king into the middle of the board.',
    fix: 'Hit the bishop with your knight and leave the pawn alone for now.',
  },
  {
    slug: 'trapped-knight', name: 'Knight with nowhere to go', by: 'white', opening: 'Center Game',
    line: 'e4 e5 d4 Nc6 d5', falls: { move: 'Nd4' }, punish: 'Nd4 c3 Nb5 Bxb5', instead: 'Nce7', after: 'Nce7',
    why: 'The knight is attacked, so it jumps forward to a big central square. Then the c-pawn moves up and every square it can reach is covered.',
    fix: 'Step back. The knight is fine on e7 and White’s center gets hard to hold.',
  },
  {
    slug: 'blackburne-shilling', name: 'Blackburne Shilling Gambit', by: 'black', opening: 'Italian Game', href: 'italian-game.html',
    line: 'e4 e5 Nf3 Nc6 Bc4 Nd4', falls: { move: 'Nxe5' }, punish: 'Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', instead: 'Nxd4', after: 'Nxd4 exd4',
    why: 'Black leaves the e5 pawn for free. Take it and the queen comes to g5, hitting the knight and the g2 pawn at once. Grab on f7 as well and you get mated in the middle of the board.',
    fix: 'Trade the knights. Black has moved the same piece twice and you’re ahead.',
  },
  {
    slug: 'vienna-gambit', name: 'Vienna Gambit accepted', by: 'white', opening: 'Vienna Game', href: 'vienna-game-variations.html',
    line: 'e4 e5 Nc3 Nf6 f4', falls: { move: 'exf4' }, punish: 'exf4 e5 Ng8', instead: 'd5', after: 'd5',
    why: 'It’s a free pawn, but it lets White’s e-pawn run at your knight, and the best square left for it is back where it started.',
    fix: 'Hit back in the center with the d-pawn.',
  },
  {
    slug: 'petrov-copycat', name: 'Petrov copycat', by: 'white', opening: 'Petrov’s Defense', href: 'petrovs-defense-variations.html',
    line: 'e4 e5 Nf3 Nf6 Nxe5', falls: { move: 'Nxe4' }, punish: 'Nxe4 Qe2 Nf6 Nc6+', instead: 'd6', after: 'd6 Nf3 Nxe4',
    why: 'White took your pawn, so you take White’s. Then the queen lines up with your king, and if your knight runs, theirs moves with check and wins your queen.',
    fix: 'Chase the knight away with the d-pawn first, then take on e4.',
  },
  {
    slug: 'englund-gambit', name: 'Englund Gambit trap', by: 'black', opening: 'Englund Gambit', href: 'englund-gambit-variations.html',
    line: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2', falls: { move: 'Bc3' }, punish: 'Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#', instead: 'Nc3', after: 'Nc3',
    why: 'The bishop hits the queen and guards your rook, which looks like a great move. Black’s bishop pins it, and the queen gets to c1 with mate.',
    fix: 'Bring the knight to c3. Black’s queen is stuck behind your lines and you’re much better.',
  },
  {
    slug: 'greedy-pawn', name: 'Queen’s Gambit pawn grab', by: 'white', opening: 'Queen’s Gambit Accepted', href: 'queens-gambit.html',
    line: 'd4 d5 c4 dxc4 e3', falls: { move: 'b5' }, punish: 'b5 a4 c6 axb5 cxb5 Qf3', instead: 'Nf6', after: 'Nf6 Bxc4',
    why: 'You try to keep the extra pawn. White chips at it from the side, and once the pawns come off, the queen lands on f3 and hits the rook in the corner.',
    fix: 'Let the pawn go and get your pieces out.',
  },
  {
    slug: 'tennison-gambit', name: 'Tennison Gambit trap', by: 'white', opening: 'Tennison Gambit', href: 'scandinavian-defense.html',
    line: 'e4 d5 Nf3 dxe4 Ng5 Nf6 d3 exd3 Bxd3', falls: { move: 'h6' }, punish: 'h6 Nxf7 Kxf7 Bg6+ Kxg6 Qxd8', instead: 'Nc6', after: 'Nc6',
    why: 'You ask the knight to leave. It takes on f7, your king takes back, and a bishop check pulls the king away from your queen.',
    fix: 'Develop a piece and leave the h-pawn at home.',
  },
  {
    slug: 'scotch-king-walk', name: 'King goes the wrong way', by: 'white', opening: 'Scotch Game, Ng5', href: 'scotch-game.html',
    line: 'e4 e5 Nf3 Nc6 d4 exd4 Ng5 h6 Nxf7 Kxf7 Bc4+', falls: { move: 'Ke8' }, punish: 'Ke8 Qh5+ Ke7 Qf7+ Kd6', instead: 'd5', after: 'd5 Bxd5+ Ke8',
    why: 'White’s knight sacrifice isn’t sound, so you’re winning here. Step back to e8 and the queen check chases your king up the board.',
    fix: 'Give a pawn back with d5. It opens a line for your bishop and the attack runs out.',
  },
  {
    slug: 'stafford-gambit', name: 'Stafford Gambit queen trap', by: 'black', opening: 'Petrov’s Defense, Stafford Gambit', href: 'petrovs-defense-variations.html',
    line: 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5', falls: { move: 'Bg5' }, punish: 'Bg5 Nxe4 Bxd8 Bxf2+ Ke2 Bg4#', instead: 'Be2', after: 'Be2',
    why: 'You pin the knight to the queen, except it isn’t pinned. Black moves it anyway, lets you take the queen, and mates you with two bishops and a knight.',
    fix: 'Put the bishop on e2 and castle. You’re a pawn up.',
  },
];

/** Pieces left to be taken for free, and how many people don't take them. */
const FREE_PIECES = [
  { slug: 'free-bishop-g5', line: 'd4 e6 Bg5', take: 'Qxg5', side: 'black', what: 'White puts a bishop on g5 with nothing guarding it. The queen can take it.' },
  { slug: 'free-bishop-g4', line: 'e4 d5 exd5 Bg4', take: 'Qxg4', side: 'white', what: 'Black puts a bishop on g4 with nothing guarding it. The queen can take it.' },
];

function uciOf(move) {
  return move.from + move.to + (move.promotion || '');
}

/** Plays a line of written moves. Throws on an illegal one, so a typo stops the build. */
function playLine(line, from) {
  const game = from ? new Chess(from) : new Chess();
  const moves = line.split(' ').map((san) => {
    const move = game.move(san);
    return { san: move.san, uci: uciOf(move) };
  });
  return { game, moves };
}

/** The ucis that count as falling for it. */
function fallingMoves(trap, game) {
  return new Set(game.moves({ verbose: true }).filter((move) => {
    if (trap.falls.move) return move.san === trap.falls.move;
    const next = new Chess(game.fen());
    next.move(move);
    return next.moves().includes(trap.falls.mate);
  }).map(uciOf));
}

/** One position's results at one rating, every speed together. A position is stored in one shard only. */
function positionAt(shards, band, posKey) {
  const sum = { games: 0, moves: {} };
  POOLS.forEach((pool) => {
    const shard = shards.find((s) => s.positions && s.positions[band] && s.positions[band][pool] && s.positions[band][pool][posKey]);
    if (!shard) return;
    const [w, d, l, , , , moves] = shard.positions[band][pool][posKey];
    sum.games += w + d + l;
    Object.entries(moves || {}).forEach(([uci, m]) => {
      const at = sum.moves[uci] || (sum.moves[uci] = { white: 0, draws: 0, black: 0 });
      at.white += m[0]; at.draws += m[1]; at.black += m[2];
    });
  });
  return sum;
}

function shardsOf(aggregates) {
  const families = (aggregates.manifest.shards || []).map((s) => /^f\/(.+)\.json$/.exec(s.file)).filter(Boolean);
  return [aggregates.root, ...families.map((m) => aggregates.family(m[1])).filter(Boolean)];
}

function total(r) { return r.white + r.draws + r.black; }

function share(count, games) {
  if (games < MIN_GAMES) return { games, enough: false };
  return { games, enough: true, count, pct: (100 * count) / games, margin: 100 * wilsonInterval(count, games).half };
}

/**
 * How often the player to move picks one of `ucis`, at each rating and over
 * all of them, and what `setter` scores in the games where they do.
 */
function countChoice(shards, fen, ucis, setter) {
  const posKey = posKeyFromEpd(fenToEpd(fen));
  const all = { white: 0, draws: 0, black: 0 };
  let games = 0;
  const bands = {};
  RATING_BAND_KEYS.forEach((band) => {
    const at = positionAt(shards, band, posKey);
    let count = 0;
    ucis.forEach((uci) => {
      const m = at.moves[uci];
      if (!m) return;
      count += total(m);
      ['white', 'draws', 'black'].forEach((k) => { all[k] += m[k]; });
    });
    games += at.games;
    bands[band] = share(count, at.games);
  });
  const chosen = total(all);
  const score = chosen >= 50 ? scoreInterval(all[setter], all.draws, all[setter === 'white' ? 'black' : 'white']) : null;
  return { bands, all: share(chosen, games), score };
}

/**
 * Every trap with its numbers, the ones people fall for most first.
 * @param {object} aggregates loadAggregates() output
 */
function countTraps(aggregates, traps = TRAPS) {
  const shards = shardsOf(aggregates);
  return traps.map((trap) => {
    const { game, moves } = playLine(trap.line);
    const fen = game.fen();
    const punish = playLine(trap.punish, fen).moves;
    const instead = playLine(trap.after, fen).moves;
    return { ...trap, fen, moves, punish, insteadMoves: instead, ...countChoice(shards, fen, fallingMoves(trap, game), trap.by) };
  }).filter((t) => t.all.enough).sort((a, b) => b.all.pct - a.all.pct);
}

/** The free pieces: `all.pct` is the share who don't take. */
function countMissed(aggregates, list = FREE_PIECES) {
  const shards = shardsOf(aggregates);
  return list.map((item) => {
    const { game, moves } = playLine(item.line);
    const others = new Set(game.moves({ verbose: true }).filter((m) => m.san !== item.take).map(uciOf));
    return { ...item, fen: game.fen(), moves, ...countChoice(shards, game.fen(), others, item.side === 'white' ? 'black' : 'white') };
  }).filter((t) => t.all.enough);
}

module.exports = { TRAPS, FREE_PIECES, MIN_GAMES, playLine, fallingMoves, countTraps, countMissed, shardsOf, positionAt };
