'use strict';

/**
 * One table of how every opening scores at every rating, and everything that
 * is read off it: the ranked list, the tier list, the daily questions and the
 * CSV anyone can download. Pure functions over numbers the build already has.
 */

const { RATING_BANDS } = require('./processRepertoire');
const { bandLabel } = require('./ratingBands');
const { withThe } = require('./withThe');

const BANDS = Object.keys(RATING_BANDS);

// The dataset's name for "any game that starts this way". They are first
// moves, not something you can choose to play as an opening, so they appear
// in the table but not in the tier list or the daily questions.
const FIRST_MOVES = {
  "King's Pawn Game": 'any game after 1. e4',
  "Queen's Pawn Game": 'any game after 1. d4',
  'Indian Defense': 'any game after 1. d4 Nf6',
};

// A sample this size counts half its own result and half the average for its
// color. It is about where the noise in a sample equals the real spread
// between openings, so 1,000 lucky games cannot put an opening at the top.
const PRIOR_GAMES = 1000;

const TIERS = [
  { tier: 'S', min: 2, note: 'at least 2 points above average' },
  { tier: 'A', min: 0.75, note: '0.75 to 2 points above' },
  { tier: 'B', min: -0.75, note: 'within 0.75 points of average' },
  { tier: 'C', min: -2, note: '0.75 to 2 points below' },
  { tier: 'D', min: -Infinity, note: 'more than 2 points below' },
];

function round1(n) {
  return Number(n.toFixed(1));
}

/** 95% half-width of a score, in points, from a win/draw/loss split. */
function scoreHalfWidth(winPct, drawPct, games) {
  const w = winPct / 100;
  const d = drawPct / 100;
  const mean = w + d / 2;
  const variance = w + d / 4 - mean * mean;
  return games > 0 ? 196 * Math.sqrt(Math.max(variance, 0) / games) : null;
}

function bandCell(b, side) {
  if (!b || !b.enoughData || b.scoreForSide == null) return { games: b ? b.games : 0, score: null };
  const win = side === 'white' ? b.whitePct : b.blackPct;
  const loss = side === 'white' ? b.blackPct : b.whitePct;
  return { games: b.games, win, draw: b.drawPct, loss, score: b.scoreForSide, half: round1(scoreHalfWidth(win, b.drawPct, b.games)) };
}

// An opening needs a score at this many of the six ratings to be ranked over
// all of them. Fewer, and it would be judged on a different crowd.
const RATINGS_FOR_ALL = 4;

/** Every rating together: each one counts for as many games as it has. */
function allRatings(bands) {
  const cells = BANDS.map((b) => bands[b]).filter((c) => c.score != null);
  const games = cells.reduce((n, c) => n + c.games, 0);
  if (cells.length < RATINGS_FOR_ALL) return { games, score: null };
  const mean = (key) => cells.reduce((sum, c) => sum + c[key] * c.games, 0) / games;
  const [win, draw] = [round1(mean('win')), round1(mean('draw'))];
  return { games, win, draw, loss: round1(100 - win - draw), score: round1(mean('score')), half: round1(scoreHalfWidth(win, draw, games)) };
}

// "The best opening" on any page is the highest score among the ones people
// play this much at that rating. A rare one can sit above it in the tables,
// and pages say so, but 1,300 lucky games don't get the headline.
const POPULAR_GAMES = 3000;

/**
 * Every page that names a best opening gets it here, so no two of them can
 * disagree. `popularGames` is for a table counted from more or fewer games
 * than the site's blitz ones.
 */
function bestOpenings(winRates, view, side, popularGames = POPULAR_GAMES) {
  const rows = rankedRows(winRates, view, side).filter((r) => !FIRST_MOVES[r.name]);
  const popular = rows.filter((r) => r.bands[view].games >= popularGames);
  const best = popular.length > 0 ? popular : rows;
  return { best: best[0] || null, close: levelWithFirst(best, view), rarer: rows.slice(0, rows.indexOf(best[0])) };
}

/** The openings right behind the first whose gap to it is no more than chance. */
function levelWithFirst(rows, band) {
  if (rows.length === 0) return [];
  const [first, ...rest] = rows.map((r) => r.bands[band]);
  const close = rest.findIndex((c) => first.score - c.score > Math.hypot(first.half, c.half));
  return rows.slice(1, close === -1 ? undefined : close + 1);
}

/**
 * @param {object} opts
 * @param {Array<{openingConfig:object, model:object}>} opts.entries the
 *   openings with a full page of their own; they win over a family of the
 *   same name.
 * @param {Array<{slug, family, side, eco, line, bands, href}>} [opts.families]
 * @param {Object<string,{white:number,draws:number,black:number}>} [opts.totals]
 *   every game at each rating, for the average each color starts from.
 */
function buildWinRates({ entries, families = [], totals = {} }) {
  const rows = entries.map(({ openingConfig, model }) => ({
    slug: openingConfig.slug,
    name: model.name,
    side: openingConfig.side,
    eco: model.eco,
    line: openingConfig.line,
    href: `${openingConfig.slug}.html`,
    full: true,
    bands: Object.fromEntries(BANDS.map((band) => [band, bandCell(model.bands.find((b) => b.band === band), openingConfig.side)])),
  }));
  const taken = new Set(rows.map((r) => r.name));
  for (const f of families) {
    if (taken.has(f.family)) continue;
    // A defense is Black's to choose. Where the family's main line happens to
    // stop on a White move, its numbers would be filed under the wrong color.
    // The Four Knights Game is the same mistake the other way round.
    if (/Defense|Countergambit/.test(f.family) && f.side === 'white') continue;
    if (/ (Game|Opening|Attack|System)$/.test(f.family) && f.side === 'black') continue;
    rows.push({
      slug: f.slug,
      name: f.family,
      side: f.side,
      eco: f.eco,
      line: f.line,
      href: f.href,
      full: false,
      bands: Object.fromEntries(BANDS.map((band) => [band, bandCell(f.bands.find((b) => b.band === band), f.side)])),
    });
  }
  const games = Object.fromEntries(BANDS.map((band) => [band, totals[band] ? totals[band].white + totals[band].draws + totals[band].black : 0]));
  const average = Object.fromEntries(BANDS.map((band) => {
    const t = totals[band];
    const white = games[band] > 0 ? round1(((t.white + t.draws / 2) / games[band]) * 100) : 50;
    return [band, { white, black: round1(100 - white) }];
  }));
  for (const row of rows) {
    for (const band of BANDS) {
      const cell = row.bands[band];
      cell.edge = cell.score == null ? null : (cell.score - average[band][row.side]) * (cell.games / (cell.games + PRIOR_GAMES));
    }
  }
  for (const row of rows) row.bands.all = allRatings(row.bands);
  games.all = BANDS.reduce((n, band) => n + games[band], 0);
  return { rows, average, games, bands: BANDS };
}

/** Openings with enough games at `band`, highest score first. */
function rankedRows(winRates, band, side = null) {
  return winRates.rows
    .filter((r) => r.bands[band].score != null && (!side || r.side === side))
    .sort((a, b) => b.bands[band].score - a.bands[band].score || b.bands[band].games - a.bands[band].games);
}

function tierFor(edge) {
  return TIERS.find((t) => edge >= t.min).tier;
}

/** [{tier, note, rows}] for one color at one rating, best first inside each tier. */
function tierList(winRates, band, side) {
  const rows = rankedRows(winRates, band, side)
    .filter((r) => !FIRST_MOVES[r.name])
    .sort((a, b) => b.bands[band].edge - a.bands[band].edge);
  return TIERS.map((t) => ({ ...t, rows: rows.filter((r) => tierFor(r.bands[band].edge) === t.tier) }));
}

function sanText(line) {
  return line.map((ply, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${ply.san}` : ply.san)).join(' ');
}

function csvCell(value) {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function winRatesCsv(winRates) {
  const head = ['opening', 'eco', 'moves', 'played_by', 'rating', 'games', 'win_pct', 'draw_pct', 'loss_pct', 'score_pct', 'margin_95'];
  const lines = [head.join(',')];
  for (const r of winRates.rows) {
    for (const band of BANDS) {
      const c = r.bands[band];
      if (c.score == null) continue;
      lines.push([r.name, r.eco, sanText(r.line), r.side, bandLabel(band), c.games, c.win, c.draw, c.loss, c.score, c.half].map(csvCell).join(','));
    }
  }
  return `${lines.join('\n')}\n`;
}

module.exports = { BANDS, FIRST_MOVES, POPULAR_GAMES, PRIOR_GAMES, TIERS, buildWinRates, rankedRows, tierFor, tierList, bestOpenings, withThe, sanText, scoreHalfWidth, winRatesCsv };
