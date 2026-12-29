'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWinRates } = require('../src/winRates');
const { chanceBeyond, strictZ } = require('../src/luck');
const { VIEWS, buildSpeedRates, popularAt, topAt, speedChanges } = require('../src/speedRates');
const { renderSpeedsPage, speedPageData, SPEEDS_FILE } = require('../src/renderSpeeds');
const { sampleEntries } = require('./helpers/sampleWinRates');
const { sampleAggregates } = require('./helpers/sampleAggregates');

const NAV = { home: '/', openings: 'openings.html' };
const LINES = {
  'italian-game': ['white', 'e4 e5 Nf3 Nc6 Bc4'],
  'scotch-game': ['white', 'e4 e5 Nf3 Nc6 d4'],
  'caro-kann-defense': ['black', 'e4 c6'],
};

/** Three openings, with `at(slug, pool, band)` giving [score, games] and White averaging `everyone(pool)`. */
function speedsWith(at, everyone = () => 52) {
  const winRates = buildWinRates({
    entries: sampleEntries(Object.fromEntries(Object.keys(LINES).map((slug) => [slug, at(slug, 'blitz', '1600-1800')]))),
    totals: Object.fromEntries(VIEWS.slice(1).map((band) => [band, { white: 52000, draws: 0, black: 48000 }])),
  });
  const aggregates = sampleAggregates(
    Object.entries(LINES).map(([slug, [side, line]]) => ({ side, line, at: (band, pool) => at(slug, pool, band) })),
    (band, pool) => [everyone(pool), 100000]
  );
  return buildSpeedRates(winRates, aggregates);
}

const one = (speeds, slug, view = 'all') => speedChanges(speeds, view).changes.find((c) => c.slug === slug);

test('the bar for a real change is the usual one for a single test and rises with the number of them', () => {
  assert.ok(Math.abs(chanceBeyond(1.96) - 0.05) < 0.0002);
  assert.ok(Math.abs(strictZ(1) - 1.96) < 0.001);
  assert.ok(Math.abs(strictZ(20) - 3.023) < 0.005);
});

test('a big change between bullet and rapid is real, a middling one could be luck', () => {
  const gain = { 'italian-game': 6, 'scotch-game': 0, 'caro-kann-defense': 2 };
  const speeds = speedsWith((slug, pool) => [50 + (pool === 'rapid_classical' ? gain[slug] : 0), 2000]);
  const [italian, caro] = [one(speeds, 'italian-game', '1600-1800'), one(speeds, 'caro-kann-defense', '1600-1800')];
  assert.deepEqual([italian.from, italian.to, italian.real], ['bullet', 'rapid', true]);
  assert.ok(Math.abs(italian.change - 6) < 0.01);
  assert.equal(caro.real, false);
  // 3.5 points is outside the ordinary margin of 3.1 here and inside the stricter one.
  const close = speedsWith((slug, pool) => [50 + (pool === 'rapid_classical' && slug === 'italian-game' ? 3.5 : 0), 2000]);
  const c = one(close, 'italian-game', '1600-1800');
  assert.ok(c.change > c.half, 'the ordinary margin would have called it');
  assert.equal(c.real, false);
});

test('what the whole color gains between two speeds is no credit to an opening', () => {
  const speeds = speedsWith((slug, pool) => [pool === 'rapid_classical' ? 55 : 50, 20000], (pool) => (pool === 'rapid_classical' ? 57 : 52));
  assert.ok(Math.abs(one(speeds, 'italian-game').change) < 0.01);
  assert.ok(Math.abs(one(speeds, 'caro-kann-defense').change - 10) < 0.01, 'Black lost five points overall and this gained five');
});

test('a speed with an opening too few people play is left out of its comparison', () => {
  const speeds = speedsWith((slug, pool) => [50, slug === 'italian-game' && pool === 'rapid_classical' ? 400 : 5000]);
  assert.equal(one(speeds, 'italian-game').to, 'blitz');
  const alone = speedsWith((slug, pool) => (slug === 'italian-game' && pool !== 'blitz' ? null : [50, 5000]));
  assert.equal(one(alone, 'italian-game'), undefined);
});

test('how many games count as popular follows the size of the speed, and never drops under 1,000', () => {
  const speeds = speedsWith(() => [50, 5000]);
  assert.equal(popularAt(speeds, speeds[1], 'all'), 3000);
  assert.equal(popularAt(speeds, speeds[0], 'all'), 3000);
  speeds[0].rates.games.all /= 2;
  speeds[2].rates.games.all /= 10;
  assert.equal(popularAt(speeds, speeds[0], 'all'), 1500);
  assert.equal(popularAt(speeds, speeds[2], 'all'), 1000);
});

test('each speed names its own best opening', () => {
  const best = { bullet: 'italian-game', blitz: 'scotch-game', rapid_classical: 'italian-game' };
  const speeds = speedsWith((slug, pool) => [slug === best[pool] ? 58 : 50, 9000]);
  assert.deepEqual(speeds.map((s) => topAt(speeds, s, 'all', 'white').rows[0].slug), ['italian-game', 'scotch-game', 'italian-game']);
  assert.equal(topAt(speeds, speeds[0], 'all', 'white').level, 1);
  const { views } = speedPageData(speeds);
  assert.match(views.all.top.white.bullet.note, /^The Italian Game is clear of the rest\.$/);
  assert.match(views.all.answer, /<b>Blitz:<\/b> <a href="scotch-game\.html">the Scotch Game<\/a> for White/);
});

test('the page has every rating, starts with all of them, and says when nothing changes', () => {
  const speeds = speedsWith(() => [50, 5000]);
  const html = renderSpeedsPage({ speeds, nav: NAV, legalLinks: {}, dataDate: '2026-12-22' });
  assert.doesNotMatch(html, /undefined|NaN|\u2014/);
  assert.match(html, /data-band="all" aria-pressed="true"/);
  assert.equal((html.match(/data-band=/g) || []).length, VIEWS.length);
  assert.match(html, /I compared 3 openings, and none of them changes by more than luck could explain\./);
  assert.ok(/<title>(.*?)<\/title>/.exec(html)[1].length < 70);
  assert.ok(/name="description" content="(.*?)"/.exec(html)[1].length < 160);
  assert.ok(html.includes(`https://repertoire-builder.com/${SPEEDS_FILE}`));
});

test('without counted games the page is still there, with the advice and no numbers', () => {
  assert.equal(buildSpeedRates(buildWinRates({ entries: sampleEntries() }), { manifest: {}, root: { positions: {} }, family: () => null }), null);
  const html = renderSpeedsPage({ speeds: null, nav: NAV, legalLinks: {}, dataDate: '2026-12-22' });
  assert.match(html, /Should you play different openings at each speed\?/);
  assert.doesNotMatch(html, /undefined|NaN|speeds\.js|data-band/);
});
