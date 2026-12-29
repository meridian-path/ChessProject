'use strict';

/**
 * The gambits people ask about, and how each one scores at each rating. The
 * moves and the sentence about each are written here; every number is counted
 * at build time from all speeds together (countGambits below), because most
 * gambits are too rare to rank from blitz alone.
 *
 * A gambit is its position: `line` ends on the move that offers something.
 * `take` is the usual way to accept, where there is one obvious way. `deal`
 * says what the gambit gives and what it gets.
 */

const { BANDS, PRIOR_GAMES, tierFor } = require('./winRates');
const { playLine, posKeyOf, shardsOf, positionAt } = require('./positionCounts');
const { Z_95, strictZ, scoreOf } = require('./luck');

const ALL = 'all';
const VIEWS = [ALL, ...BANDS];
// The tier list's own rule: no letter under this many games.
const RANKED_GAMES = 1000;
// Under this many, not even a score: it could be off by 10 points.
const SCORED_GAMES = 100;

const GAMBITS = [
  { slug: 'queens-gambit', name: "Queen's Gambit", side: 'white', href: 'queens-gambit.html', line: 'd4 d5 c4', take: 'dxc4', deal: 'White offers the c-pawn to pull Black’s d-pawn away from the center. It’s barely a gambit, because White usually gets the pawn back.' },
  { slug: 'kings-gambit', name: "King's Gambit", side: 'white', href: 'kings-gambit-accepted-variations.html', line: 'e4 e5 f4', take: 'exf4', deal: 'White gives the f-pawn for a big center and play down the f-file, and loosens their own king to do it.' },
  { slug: 'vienna-gambit', name: 'Vienna Gambit', side: 'white', href: 'vienna-game-variations.html', line: 'e4 e5 Nc3 Nf6 f4', take: 'exf4', deal: 'It’s the King’s Gambit with a knight out first. If Black takes the pawn, White’s e-pawn runs at the knight on f6.' },
  { slug: 'danish-gambit', name: 'Danish Gambit', side: 'white', href: 'center-game-variations.html', line: 'e4 e5 d4 exd4 c3', take: 'dxc3', deal: 'White gives one pawn, and often a second, to get both bishops pointed at Black’s king.' },
  { slug: 'scotch-gambit', name: 'Scotch Gambit', side: 'white', href: 'scotch-game-variations.html', line: 'e4 e5 Nf3 Nc6 d4 exd4 Bc4', deal: 'White leaves Black’s extra pawn on d4 for now and uses the time to aim a bishop at f7.' },
  { slug: 'goring-gambit', name: 'Göring Gambit', side: 'white', href: 'scotch-game-variations.html', line: 'e4 e5 Nf3 Nc6 d4 exd4 c3', take: 'dxc3', deal: 'White gives a pawn to get pieces out faster and open lines in the center.' },
  { slug: 'evans-gambit', name: 'Evans Gambit', side: 'white', href: 'italian-game-variations.html', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', take: 'Bxb4', deal: 'The b-pawn buys time. Black’s bishop has to move again while White builds a center with c3 and d4.' },
  { slug: 'smith-morra-gambit', name: 'Smith-Morra Gambit', side: 'white', href: 'sicilian-defense-variations.html', line: 'e4 c5 d4 cxd4 c3', take: 'dxc3', deal: 'White gives a pawn against the Sicilian for quick development and open c- and d-files.' },
  { slug: 'wing-gambit', name: 'Wing Gambit', side: 'white', href: 'sicilian-defense-variations.html', line: 'e4 c5 b4', take: 'cxb4', deal: 'White gives the b-pawn to drag the Sicilian c-pawn off to the side, then takes over the center with d4.' },
  { slug: 'blackmar-diemer-gambit', name: 'Blackmar-Diemer Gambit', side: 'white', href: 'blackmar-diemer-gambit-variations.html', line: 'd4 d5 e4', take: 'dxe4', deal: 'White gives the e-pawn and usually plays f3 a couple of moves later to open lines for the attack.' },
  { slug: 'tennison-gambit', name: 'Tennison Gambit', side: 'white', href: 'chess-opening-traps.html#tennison-gambit', line: 'e4 d5 Nf3', take: 'dxe4', deal: 'White lets the e-pawn go and sends the knight to g5 after it, with a famous trap if Black isn’t careful.' },
  { slug: 'italian-gambit', name: 'Italian Gambit', side: 'white', href: 'italian-game-variations.html', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 d4', deal: 'White offers the d-pawn to blow the center open before Black has castled.' },
  { slug: 'milner-barry-gambit', name: 'Milner-Barry Gambit', side: 'white', href: 'french-defense-variations.html', line: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3', deal: 'White lets the d4 pawn go and gets pieces out while Black’s queen is busy winning it.' },
  { slug: 'halloween-gambit', name: 'Halloween Gambit', side: 'white', href: 'four-knights-game-variations.html', line: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5', take: 'Nxe5', deal: 'White gives a whole knight for one pawn and a center that chases Black’s knights around.' },
  { slug: 'staunton-gambit', name: 'Staunton Gambit', side: 'white', href: 'dutch-defense-variations.html', line: 'd4 f5 e4', take: 'fxe4', deal: 'White gives the e-pawn against the Dutch to open lines toward a king that’s already a little bare.' },
  { slug: 'cochrane-gambit', name: 'Cochrane Gambit', side: 'white', href: 'petrovs-defense-variations.html', line: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nxf7', take: 'Kxf7', deal: 'White gives a knight for two pawns and a king that can’t castle anymore.' },
  { slug: 'jerome-gambit', name: 'Jerome Gambit', side: 'white', href: 'italian-game-variations.html', line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 Bxf7+', take: 'Kxf7', deal: 'White gives a bishop, and usually a knight right after it, to drag the king out.' },

  { slug: 'englund-gambit', name: 'Englund Gambit', side: 'black', href: 'englund-gambit-variations.html', line: 'd4 e5', take: 'dxe5', deal: 'Black gives a center pawn on move one for quick piece play and a few traps.' },
  { slug: 'elephant-gambit', name: 'Elephant Gambit', side: 'black', href: 'kings-pawn-game-variations.html', line: 'e4 e5 Nf3 d5', take: 'exd5', deal: 'Black leaves the e5 pawn hanging and hits e4, giving a pawn to open the center early.' },
  { slug: 'blackburne-kloosterboer-gambit', name: 'Blackburne-Kloosterboer Gambit', side: 'black', href: 'scandinavian-defense-variations.html', line: 'e4 d5 exd5 c6', take: 'dxc6', deal: 'It’s the Scandinavian with a pawn thrown in. When White takes on c6, the knight takes back and lands on a good square.' },
  { slug: 'stafford-gambit', name: 'Stafford Gambit', side: 'black', href: 'petrovs-defense-variations.html', line: 'e4 e5 Nf3 Nf6 Nxe5 Nc6', take: 'Nxc6', deal: 'Black gives a center pawn for open lines and a pile of traps. If White gets through them, White is just a pawn up.' },
  { slug: 'blackburne-shilling-gambit', name: 'Blackburne Shilling Gambit', side: 'black', href: 'chess-opening-traps.html#blackburne-shilling', line: 'e4 e5 Nf3 Nc6 Bc4 Nd4', take: 'Nxe5', deal: 'Black leaves the e5 pawn as bait. If White’s knight takes it, Black’s queen comes to g5 and hits two things at once.' },
  { slug: 'latvian-gambit', name: 'Latvian Gambit', side: 'black', href: 'latvian-gambit-variations.html', line: 'e4 e5 Nf3 f5', take: 'exf5', deal: 'Black answers the attack on e5 by attacking e4, and opens up their own king in the process.' },
  { slug: 'albin-countergambit', name: 'Albin Countergambit', side: 'black', href: 'queens-gambit-declined-variations.html', line: 'd4 d5 c4 e5', take: 'dxe5', deal: 'Black gives the e-pawn and pushes the d-pawn to d4, where it gets in White’s way.' },
  { slug: 'falkbeer-countergambit', name: 'Falkbeer Countergambit', side: 'black', href: 'kings-gambit-declined-variations.html', line: 'e4 e5 f4 d5', take: 'exd5', deal: 'Black turns the King’s Gambit down and offers a pawn of their own, often to push the e-pawn to e4 next.' },
  { slug: 'rousseau-gambit', name: 'Rousseau Gambit', side: 'black', href: 'italian-game-variations.html', line: 'e4 e5 Nf3 Nc6 Bc4 f5', take: 'exf5', deal: 'Black hits e4 with the f-pawn. The price is an open diagonal to g8, with White’s bishop already on it.' },
  { slug: 'froms-gambit', name: "From's Gambit", side: 'black', href: 'bird-opening-variations.html', line: 'f4 e5', take: 'fxe5', deal: 'Black gives a pawn to get at the king White loosened by opening with the f-pawn.' },
  { slug: 'budapest-gambit', name: 'Budapest Gambit', side: 'black', href: 'indian-defense-variations.html', line: 'd4 Nf6 c4 e5', take: 'dxe5', deal: 'Black gives the e-pawn, jumps to g4 with the knight and usually wins it back.' },
  { slug: 'benko-gambit', name: 'Benko Gambit', side: 'black', href: 'benko-gambit-variations.html', line: 'd4 Nf6 c4 c5 d5 b5', take: 'cxb5', deal: 'Black gives the b-pawn for open a- and b-files, and the pressure often lasts into the endgame.' },
  { slug: 'icelandic-gambit', name: 'Icelandic Gambit', side: 'black', href: 'scandinavian-defense-variations.html', line: 'e4 d5 exd5 Nf6 c4 e6', take: 'dxe6', deal: 'Black lets White keep an extra pawn and gets both bishops out quickly.' },
  { slug: 'portuguese-gambit', name: 'Portuguese Gambit', side: 'black', href: 'scandinavian-defense-variations.html', line: 'e4 d5 exd5 Nf6 d4 Bg4', deal: 'Black leaves the d5 pawn alone and brings the bishop out against White’s queen.' },
  { slug: 'schliemann-gambit', name: 'Schliemann Gambit', side: 'black', href: 'ruy-lopez-variations.html', line: 'e4 e5 Nf3 Nc6 Bb5 f5', take: 'exf5', deal: 'Black meets the Ruy Lopez by hitting e4 with the f-pawn, and loosens their own king to do it.' },
  { slug: 'marshall-attack', name: 'Marshall Attack', side: 'black', href: 'ruy-lopez-variations.html', line: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5', take: 'exd5', deal: 'Black gives a center pawn for a long attack on White’s castled king.' },
  { slug: 'blumenfeld-countergambit', name: 'Blumenfeld Countergambit', side: 'black', href: 'indian-defense-variations.html', line: 'd4 Nf6 c4 e6 Nf3 c5 d5 b5', take: 'dxe6', deal: 'Black gives a pawn on the side of the board for a wide pawn center.' },
];

const NONE = { white: 0, draws: 0, black: 0 };

function add(a, b) {
  return { white: a.white + b.white, draws: a.draws + b.draws, black: a.black + b.black };
}

function total(c) {
  return c.white + c.draws + c.black;
}

function round1(n) {
  return Number(n.toFixed(1));
}

/** A win, draw and loss count in the shape winRates.js uses, with no score under `least` games. */
function cellOf(counts, side, least) {
  const games = total(counts);
  if (games < least) return { games, score: null };
  const [won, lost] = side === 'white' ? [counts.white, counts.black] : [counts.black, counts.white];
  const { score, half } = scoreOf(counts, side);
  return { games, win: round1((100 * won) / games), draw: round1((100 * counts.draws) / games), loss: round1((100 * lost) / games), score: round1(score), half: round1(half) };
}

/**
 * Whether a gambit does better or worse as ratings rise: a straight line
 * through its distance from the average at each rating, the surest ratings
 * counting for most. `z` is how many standard errors the slope is from flat.
 */
function trendOf(byBand, averages, side) {
  const points = BANDS.map((band, x) => ({ x, band, games: total(byBand[band]), ...scoreOf(byBand[band], side) }))
    .filter((p) => p.games >= SCORED_GAMES)
    .map((p) => ({ ...p, y: p.score - averages[p.band][side], w: 1 / p.variance }));
  if (points.length < 4) return null;
  const sum = (f) => points.reduce((s, p) => s + f(p), 0);
  const [w, wx, wy, wxx, wxy] = [sum((p) => p.w), sum((p) => p.w * p.x), sum((p) => p.w * p.y), sum((p) => p.w * p.x * p.x), sum((p) => p.w * p.x * p.y)];
  const spread = w * wxx - wx * wx;
  const slope = (w * wxy - wx * wy) / spread;
  return { slope, z: slope / Math.sqrt(w / spread), from: points[0].band, to: points[points.length - 1].band };
}

/**
 * @param {object} aggregates loadAggregates() output
 * @returns {{rows, average, games}|null} `rows` in winRates.js's shape, so its
 *   ranking helpers work on them, plus for each gambit: `thin`, the cells it
 *   is too rare to be ranked from; `versions`, what happens when it's taken
 *   and when it isn't; and `trend` across the ratings.
 */
function countGambits(aggregates, gambits = GAMBITS) {
  const shards = shardsOf(aggregates);
  const at = (fen) => Object.fromEntries(BANDS.map((band) => [band, positionAt(shards, band, posKeyOf(fen))]));
  const start = at(playLine('').game.fen());
  if (BANDS.some((band) => start[band].games === 0)) return null;
  const averages = Object.fromEntries(BANDS.map((band) => [band, { white: scoreOf(start[band], 'white').score, black: scoreOf(start[band], 'black').score }]));

  const rows = gambits.map((g) => {
    const { game, moves } = playLine(g.line);
    const byBand = at(game.fen());
    const all = BANDS.reduce((sum, band) => add(sum, byBand[band]), NONE);
    const counts = { ...byBand, [ALL]: all };
    // What the average opening scores against the same mix of ratings.
    const expected = total(all) > 0 ? BANDS.reduce((sum, band) => sum + byBand[band].games * averages[band][g.side], 0) / total(all) : null;
    const bands = {};
    const thin = {};
    VIEWS.forEach((view) => {
      const cell = cellOf(counts[view], g.side, RANKED_GAMES);
      if (cell.score == null) thin[view] = cellOf(counts[view], g.side, SCORED_GAMES);
      const bar = view === ALL ? expected : averages[view][g.side];
      cell.edge = cell.score == null ? null : (cell.score - round1(bar)) * (cell.games / (cell.games + PRIOR_GAMES));
      bands[view] = cell;
    });
    let versions = null;
    if (g.take) {
      const { uci } = playLine(g.take, game.fen()).moves[0];
      const taken = BANDS.reduce((sum, band) => add(sum, byBand[band].moves[uci] || NONE), NONE);
      const left = { white: all.white - taken.white, draws: all.draws - taken.draws, black: all.black - taken.black };
      versions = { taken: cellOf(taken, g.side, SCORED_GAMES), left: cellOf(left, g.side, SCORED_GAMES) };
    }
    return { ...g, line: moves, bands, thin, versions, trend: bands[ALL].score == null ? null : trendOf(byBand, averages, g.side) };
  });

  const tested = rows.filter((r) => r.trend).length;
  const bar = strictZ(tested);
  rows.forEach((r) => { if (r.trend) r.trend.real = Math.abs(r.trend.z) > bar; });

  const average = Object.fromEntries(BANDS.map((band) => [band, { white: round1(averages[band].white), black: round1(averages[band].black) }]));
  const everyGame = BANDS.reduce((sum, band) => add(sum, start[band]), NONE);
  average[ALL] = { white: round1(scoreOf(everyGame, 'white').score), black: round1(scoreOf(everyGame, 'black').score) };
  const games = Object.fromEntries([[ALL, total(everyGame)], ...BANDS.map((band) => [band, start[band].games])]);
  return { rows, average, games, tested, timesUsual: bar / Z_95 };
}

/** The tier letter at one rating, or null where there are too few games for one. */
function tierAt(row, view) {
  return row.bands[view].edge == null ? null : tierFor(row.bands[view].edge);
}

module.exports = { GAMBITS, VIEWS, ALL, RANKED_GAMES, SCORED_GAMES, countGambits, tierAt };
