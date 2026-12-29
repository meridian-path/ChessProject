'use strict';

/**
 * Every opening of the ranking, counted in bullet, blitz and rapid separately.
 * The blitz table is the site's own (winRates.js); the other two are built the
 * same way from the same positions, so the three can be set side by side.
 */

const { BANDS, FIRST_MOVES, POPULAR_GAMES, buildWinRates, bestOpenings, rankedRows } = require('./winRates');
const { buildFamilyBandStats } = require('./processEcoFamilies');
const { playLine, posKeyOf, shardsOf, positionAt } = require('./positionCounts');
const { Z_95, strictZ, scoreOf } = require('./luck');

// The data files keep rapid and classical together.
const SPEEDS = [
  { key: 'bullet', pool: 'bullet', label: 'Bullet' },
  { key: 'blitz', pool: 'blitz', label: 'Blitz' },
  { key: 'rapid', pool: 'rapid_classical', label: 'Rapid' },
];
const ALL = 'all';
const VIEWS = [ALL, ...BANDS];
const LISTED = 5;
// No score is shown under this many games at a rating (buildFamilyBandStats).
const LEAST_GAMES = 1000;

/**
 * @returns {Array<{key, label, rates, counts, totals}>|null} one entry per
 *   speed: `rates` in winRates.js's shape, `counts` the plain wins, draws and
 *   losses behind it. Null when the build has no counted games.
 */
function buildSpeedRates(winRates, aggregates) {
  const shards = shardsOf(aggregates);
  const keys = new Map(winRates.rows.map((r) => [r.slug, posKeyOf(playLine(r.line.map((p) => p.san).join(' ')).game.fen())]));
  const start = posKeyOf(playLine('').game.fen());
  const speeds = SPEEDS.map((speed) => {
    const count = (key) => Object.fromEntries(BANDS.map((band) => [band, positionAt(shards, band, key, [speed.pool])]));
    const totals = count(start);
    const counts = new Map([...keys].map(([slug, key]) => [slug, count(key)]));
    const rates = speed.key === 'blitz' ? winRates : buildWinRates({
      entries: [],
      totals,
      families: winRates.rows.map((r) => ({ ...r, family: r.name, bands: buildFamilyBandStats({ side: r.side, bandResponses: counts.get(r.slug) }).bands })),
    });
    return { ...speed, rates, counts, totals };
  });
  return speeds.every((s) => BANDS.some((b) => s.totals[b].games > 0)) ? speeds : null;
}

function rowAt(speed, slug) {
  return speed.rates.rows.find((r) => r.slug === slug);
}

/** The site's 3,000 games for "people play this a lot", scaled to how many games a speed has. */
function popularAt(speeds, speed, view) {
  const blitz = speeds.find((s) => s.key === 'blitz').rates.games[view];
  if (speed.key === 'blitz' || !blitz) return POPULAR_GAMES;
  return Math.max(LEAST_GAMES, (POPULAR_GAMES * speed.rates.games[view]) / blitz);
}

/** The top of one speed's ranking for one color, and what a reader should know about it. */
function topAt(speeds, speed, view, side) {
  const popular = popularAt(speeds, speed, view);
  const { best, close, rarer } = bestOpenings(speed.rates, view, side, popular);
  if (!best) return { rows: [], level: 0, rarer: null };
  const ranked = rankedRows(speed.rates, view, side).filter((r) => !FIRST_MOVES[r.name]);
  const enough = ranked.filter((r) => r.bands[view].games >= popular);
  return { rows: (enough.length > 0 ? enough : ranked).slice(0, LISTED), level: close.length + 1, rarer: rarer[0] || null };
}

/**
 * Which openings score differently at the fastest and the slowest speed they
 * have enough games at. What the color as a whole gains or loses between the
 * two speeds is taken out first. Over all ratings, each rating is compared
 * with itself and the surest ones count for most, so a speed with more strong
 * players in it can't look like a change.
 *
 * `half` is the ordinary 95% margin. `real` means the change also passes the
 * stricter bar for looking at this many openings at once.
 */
function speedChanges(speeds, view) {
  const changes = speeds[0].rates.rows.filter((r) => !FIRST_MOVES[r.name]).map(({ slug, side }) => {
    const known = speeds.filter((s) => rowAt(s, slug).bands[view].score != null);
    if (known.length < 2) return null;
    const [from, to] = [known[0], known[known.length - 1]];
    const bands = (view === ALL ? BANDS : [view]).filter((b) => [from, to].every((s) => rowAt(s, slug).bands[b].score != null));
    let weight = 0;
    let sum = 0;
    bands.forEach((band) => {
      const [a, b] = [from, to].map((s) => {
        const own = scoreOf(s.counts.get(slug)[band], side);
        return { edge: own.score - scoreOf(s.totals[band], side).score, variance: own.variance };
      });
      const w = 1 / (a.variance + b.variance);
      weight += w;
      sum += w * (b.edge - a.edge);
    });
    if (weight === 0) return null;
    return { slug, side, from: from.key, to: to.key, change: sum / weight, half: Z_95 / Math.sqrt(weight), z: sum / Math.sqrt(weight) };
  }).filter(Boolean);
  const bar = strictZ(changes.length);
  return {
    compared: changes.length,
    timesUsual: bar / Z_95,
    changes: changes.map((c) => ({ ...c, real: Math.abs(c.z) > bar })).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)),
  };
}

module.exports = { SPEEDS, VIEWS, ALL, LISTED, LEAST_GAMES, buildSpeedRates, popularAt, topAt, speedChanges, rowAt };
