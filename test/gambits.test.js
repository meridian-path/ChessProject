'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { BANDS, tierFor } = require('../src/winRates');
const { playLine } = require('../src/positionCounts');
const { GAMBITS, countGambits, tierAt } = require('../src/gambits');
const { orderAt } = require('../src/gambitRank');
const { renderGambitsPage, gambitPageData, versionsText, trendText } = require('../src/renderGambits');
const { sampleAggregates } = require('./helpers/sampleAggregates');

const NAV = { home: '/', openings: 'openings.html', tiers: 'chess-opening-tier-list.html' };
const lineOf = (slug) => GAMBITS.find((g) => g.slug === slug).line;

/** Counts with these gambits in them; `at(band, pool)` is [score, games]. */
function counted(cells) {
  return countGambits(sampleAggregates(Object.entries(cells).map(([slug, { at, moves }]) => {
    const { side } = GAMBITS.find((g) => g.slug === slug);
    return { side, line: lineOf(slug), at, moves };
  })));
}
const row = (gambits, slug) => gambits.rows.find((r) => r.slug === slug);

test('every gambit is a legal line that ends on its own side’s move, and taking it is a capture', () => {
  assert.equal(new Set(GAMBITS.map((g) => g.slug)).size, GAMBITS.length);
  for (const g of GAMBITS) {
    const { game } = playLine(g.line);
    assert.equal(game.turn(), g.side === 'white' ? 'b' : 'w', g.name);
    if (g.take) assert.ok(game.move(g.take).captured, `${g.name}: ${g.take}`);
    assert.doesNotMatch(g.deal, /'|\u2014|rather than/, g.name);
  }
});

test('a gambit is ranked against its color’s average by the tier list’s own rule', () => {
  // Black averages 48 in the sample, so 50 is good for Black and poor for White (52).
  const gambits = counted({ 'kings-gambit': { at: () => [50, 1000] }, 'englund-gambit': { at: () => [51, 1000] } });
  const [kings, englund] = [row(gambits, 'kings-gambit'), row(gambits, 'englund-gambit')];
  assert.equal(kings.bands['1600-1800'].games, 3000, 'all three speeds together');
  assert.ok(Math.abs(kings.bands['1600-1800'].edge - (50 - 52) * (3000 / 4000)) < 1e-9);
  assert.equal(tierAt(kings, '1600-1800'), tierFor(-1.5));
  assert.deepEqual([tierAt(kings, '1600-1800'), tierAt(englund, '1600-1800')], ['C', 'S']);
});

test('under 1,000 games there is a score with its margin and no letter, under 100 there is neither', () => {
  const gambits = counted({ 'evans-gambit': { at: (band, pool) => (band === '1600-1800' && pool === 'blitz' ? [55, 999] : null) }, 'benko-gambit': { at: (band, pool) => (band === '2000+' && pool === 'blitz' ? [55, 99] : null) } });
  const [evans, benko] = [row(gambits, 'evans-gambit'), row(gambits, 'benko-gambit')];
  assert.equal(tierAt(evans, 'all'), null);
  assert.equal(evans.thin.all.score, 55);
  assert.ok(evans.thin.all.half > 3);
  assert.deepEqual([benko.thin.all.score, benko.thin.all.games], [null, 99]);
  const html = renderGambitsPage({ gambits, nav: NAV, legalLinks: {}, dataDate: '2026-12-22' });
  const thin = html.slice(html.indexOf('id="g-thin-white"'), html.indexOf('id="g-black"'));
  assert.match(thin, /data-gambit="evans-gambit"/);
});

test('taken and turned down are counted apart and add up', () => {
  const gambits = counted({ 'kings-gambit': { at: () => [54, 1000], moves: { exf4: 0.4 } } });
  const { versions } = row(gambits, 'kings-gambit');
  assert.deepEqual([versions.taken.games, versions.left.games], [0.4 * 18000, 0.6 * 18000]);
  assert.match(versionsText(row(gambits, 'kings-gambit')), /^Over all ratings, White scores 54\.0% if Black takes \(±1\.2, 7,200 games\) and 54\.0% if not/);
});

test('a gambit is said to get worse only when luck can’t explain it', () => {
  const slope = (step, games) => ({ at: (band) => [56 - step * BANDS.indexOf(band), games] });
  const steep = row(counted({ 'kings-gambit': slope(2, 2000) }), 'kings-gambit');
  assert.ok(Math.abs(steep.trend.slope + 2) < 0.05);
  assert.match(trendText(steep), /^It gets worse as ratings rise: 56\.0% under 1200, 46\.0% at 2000\+\.$/);
  // With company the bar goes up: 2.5 standard errors is not enough for one of three.
  const weak = counted({ 'kings-gambit': slope(0.42, 1500), 'queens-gambit': slope(0, 1500), 'danish-gambit': slope(0, 1500) });
  const { trend } = row(weak, 'kings-gambit');
  assert.ok(Math.abs(trend.z) > 1.96 && !trend.real, String(trend.z));
  assert.equal(trendText(row(weak, 'kings-gambit')), '');
});

test('the order is by tier, then score, with the ranked and the rare apart', () => {
  const cells = { a: ['A', 53, 1, 5000], b: ['S', 54, 2, 1500], c: [null, 60, 8, 150], d: ['S', 55, 1, 9000], e: [null, null, null, 70], f: ['A', 53, 1, 6000] };
  assert.deepEqual(orderAt(cells, Object.keys(cells)), { ranked: ['d', 'b', 'f', 'a'], thin: ['c', 'e'] });
});

test('the page shows every gambit once and has no holes in it, whatever has been counted', () => {
  for (const cells of [{}, { 'kings-gambit': { at: () => [54, 3000], moves: { exf4: 0.5 } }, 'stafford-gambit': { at: () => [47, 800] } }]) {
    const gambits = counted(cells);
    const html = renderGambitsPage({ gambits, nav: NAV, legalLinks: {}, dataDate: '2026-12-22' });
    assert.doesNotMatch(html, /undefined|NaN|\u2014/);
    for (const g of GAMBITS) assert.equal(html.split(`data-gambit="${g.slug}"`).length, 2, g.name);
    assert.equal(Object.keys(gambitPageData(gambits)).length, BANDS.length + 1);
    assert.ok(/<title>(.*?)<\/title>/.exec(html)[1].length < 70);
    assert.ok(/name="description" content="(.*?)"/.exec(html)[1].length < 160);
  }
});

test('no counted games, no page', () => {
  assert.equal(countGambits({ manifest: {}, root: { positions: {} }, family: () => null }), null);
});
