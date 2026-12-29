'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWinRates, rankedRows, bestOpenings, tierFor, tierList, withThe, sanText, scoreHalfWidth, winRatesCsv } = require('../src/winRates');
const { buildRankedPages } = require('../src/rankedPages');
const { MATCHUPS, matchupFile, matchupsFor } = require('../src/matchups');
const { OPENINGS } = require('../src/openings');
const { FAMILY_STRATEGY } = require('../src/ecoFamilyStrategy');
const { OPENING_VIDEOS } = require('../src/openingVideos');
const { llmsTxtContent } = require('../src/llmsTxt');
const { BANDS, sampleEntries } = require('./helpers/sampleWinRates');

const BAND = '1600-1800';
const TOTALS = Object.fromEntries(BANDS.map((b) => [b, { white: 49000, draws: 4000, black: 47000 }]));
const NAV = { home: '/', openings: 'openings.html', tiers: 'chess-opening-tier-list.html', daily: 'daily.html', guides: 'guides.html' };

function pages(entries = sampleEntries()) {
  const built = buildRankedPages({ entries, totals: TOTALS, nav: NAV, legalLinks: {}, dataDate: '2026-08-18' });
  return { ...built, page: (file) => built.pages.find((p) => p.file === file).html };
}

test('scoreHalfWidth matches the textbook margin for an even coin and shrinks with more games', () => {
  assert.equal(scoreHalfWidth(50, 0, 10000).toFixed(2), '0.98');
  assert.ok(scoreHalfWidth(50, 0, 40000) < scoreHalfWidth(50, 0, 10000));
  assert.equal(scoreHalfWidth(50, 0, 0), null);
});

test('rankedRows sorts by score, can keep one color, and leaves out openings short of games', () => {
  const wr = buildWinRates({ entries: sampleEntries(), totals: TOTALS });
  assert.deepEqual(rankedRows(wr, BAND).map((r) => r.slug), ['scotch-game', 'italian-game', 'caro-kann-defense', 'french-defense']);
  assert.deepEqual(rankedRows(wr, BAND, 'black').map((r) => r.slug), ['caro-kann-defense', 'french-defense']);
});

test('the best opening needs 3,000 games when any opening has them, and a rarer one above it is named', () => {
  const wr = buildWinRates({ entries: sampleEntries({ 'scotch-game': [56, 1500], 'italian-game': [54, 9000], 'ruy-lopez': [53.9, 9000] }), totals: TOTALS });
  const { best, close, rarer } = bestOpenings(wr, BAND, 'white');
  assert.deepEqual([best.slug, close.map((r) => r.slug), rarer.map((r) => r.slug)], ['italian-game', ['ruy-lopez'], ['scotch-game']]);
  const rare = buildWinRates({ entries: sampleEntries({ 'scotch-game': [56, 1500], 'italian-game': [54, 1200] }), totals: TOTALS });
  assert.equal(bestOpenings(rare, BAND, 'white').best.slug, 'scotch-game', 'with nothing popular, the best there is');
});

test('all ratings together weighs each rating by its games', () => {
  const wr = buildWinRates({ entries: sampleEntries(), totals: TOTALS });
  const { bands } = wr.rows.find((r) => r.slug === 'scotch-game');
  const cells = BANDS.map((b) => bands[b]);
  const games = cells.reduce((n, c) => n + c.games, 0);
  assert.equal(bands.all.games, games);
  assert.ok(Math.abs(bands.all.score - cells.reduce((s, c) => s + c.score * c.games, 0) / games) <= 0.05);
  assert.equal(wr.games.all, 100000 * BANDS.length);
});

test('each color is measured against its own average, and small samples are pulled toward it', () => {
  const wr = buildWinRates({ entries: sampleEntries({ 'scotch-game': [55, 1000], 'italian-game': [55, 9000] }), totals: TOTALS });
  assert.deepEqual(wr.average[BAND], { white: 51, black: 49 });
  const edge = (slug) => wr.rows.find((r) => r.slug === slug).bands[BAND].edge;
  assert.equal(edge('scotch-game'), 2);
  assert.ok(Math.abs(edge('italian-game') - 3.6) < 1e-9);
});

test('tierFor puts an edge exactly on a line in the higher tier', () => {
  assert.deepEqual([2, 1.99, 0.75, 0.74, -0.75, -0.76, -2, -2.01].map(tierFor), ['S', 'A', 'A', 'B', 'B', 'C', 'C', 'D']);
});

test('a defense whose main line stops on a White move is never filed under White, and first moves stay out of the tiers', () => {
  const family = (name, side) => ({ slug: name.toLowerCase().replace(/\W+/g, '-'), family: name, side, eco: 'A00', line: [{ uci: 'e2e4', san: 'e4' }], href: 'x.html', bands: sampleEntries()[0].model.bands });
  const wr = buildWinRates({ entries: [], families: [family('Pirc Defense', 'white'), family("King's Pawn Game", 'white'), family('Vienna Game', 'white'), family('Four Knights Game', 'black')], totals: TOTALS });
  assert.deepEqual(wr.rows.map((r) => r.name), ["King's Pawn Game", 'Vienna Game']);
  assert.deepEqual(tierList(wr, BAND, 'white').flatMap((t) => t.rows.map((r) => r.name)), ['Vienna Game']);
});

test('the CSV has one row per opening and rating with enough games, and numbers that add up', () => {
  const lines = winRatesCsv(buildWinRates({ entries: sampleEntries(), totals: TOTALS })).trim().split('\n').map((l) => l.split(','));
  assert.equal(lines.length, 1 + 4 * BANDS.length);
  for (const row of lines) assert.equal(row.length, lines[0].length);
  for (const [, , , , , , win, draw, loss, score] of lines.slice(1)) {
    assert.equal(Number(win) + Number(draw) + Number(loss), 100);
    assert.equal(Number(win) + Number(draw) / 2, Number(score));
  }
});

test('the ranking page leads with the answer, lists every ranked opening, and names the ones it cannot rank', () => {
  const html = pages().page('openings.html');
  assert.match(html, /<h1 class="page-title">Which chess opening has the highest win rate\?<\/h1>/);
  assert.match(html, /id="rank-answer">For White it&rsquo;s <a href="scotch-game\.html">the Scotch Game<\/a>, which wins [\d.]+% of its games/);
  assert.match(html, /href="scotch-game\.html"/);
  // King's Indian has 518 games: it must be said out loud, not silently dropped.
  assert.match(html, /Not ranked over all ratings, with under 1,000 games at most of them: <a href="kings-indian-defense\.html">/);
  const said = JSON.parse(html.match(/id="rank-data">([\s\S]*?)<\/script>/)[1]).text;
  assert.deepEqual(Object.keys(said), ['all', 'u1200', '1200-1400', ...BANDS]);
  assert.match(said[BAND].answer, /^At 1600-1800: For White it&rsquo;s <a href="italian-game\.html">.*The Scotch Game scores higher, from only 2,000 games\./);
  assert.match(said[BAND].note, /Not ranked at 1600-1800 yet, with under 1,000 games: <a href="kings-indian-defense\.html">/);
  const dataset = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b['@type'] === 'Dataset');
  assert.equal(dataset.dateModified, '2026-08-18');
  assert.equal(dataset.license, 'http://creativecommons.org/publicdomain/zero/1.0/');
  assert.equal(dataset.distribution[0].contentUrl, 'https://repertoire-builder.com/data/chess-opening-win-rates.csv');
});

test('the tier list says which opening comes out on top and dates its numbers', () => {
  const html = pages().page('chess-opening-tier-list.html');
  assert.match(html, /At 1600-1800 the Italian Game does best for White and the Caro-Kann Defense for Black, out of the ones people play a lot\./);
  assert.match(html, /on August 18, 2026\./);
});

test('the tier list ships every opening as a link, a tier for each rating, and data the panel can use', () => {
  const built = pages();
  const html = built.page('chess-opening-tier-list.html');
  const data = JSON.parse(html.match(/id="tl-data">([\s\S]*?)<\/script>/)[1]);
  const slugs = data.openings.map((o) => o.slug).sort();
  assert.deepEqual(slugs, ['caro-kann-defense', 'french-defense', 'italian-game', 'scotch-game']);
  for (const o of data.openings) {
    assert.match(html, new RegExp(`<li data-slug="${o.slug}"><a class="tl-tile" href="${o.href}">`));
    assert.ok(o.about.length > 100, `${o.slug} has something to say about it`);
    assert.deepEqual(Object.keys(o.at), BANDS);
    for (const band of BANDS) assert.equal(o.at[band][0], tierFor(built.winRates.rows.find((r) => r.slug === o.slug).bands[band].edge));
  }
  assert.doesNotMatch(html, /<iframe|youtube-nocookie/, 'nothing from YouTube is on the page until someone presses play');
});

test('every video names its creator and belongs to an opening that exists', () => {
  const videos = Object.entries(OPENING_VIDEOS);
  assert.ok(videos.length > 0);
  assert.equal(new Set(videos.map(([, v]) => v.id)).size, videos.length, 'no video is used twice');
  for (const [slug, v] of videos) {
    assert.ok(OPENINGS.some((o) => o.slug === slug) || FAMILY_STRATEGY[slug], slug);
    assert.match(v.id, /^[\w-]{11}$/, slug);
    assert.match(v.channelUrl, /^https:\/\/www\.youtube\.com\/@?[^\s"]+$/, slug);
    assert.ok(v.title.trim() && v.channel.trim(), slug);
    assert.ok(Number.isInteger(v.minutes) && v.minutes > 0 && v.minutes < 60, slug);
  }
});

test('with no openings at all, every ranked page still builds and claims nothing', () => {
  const { page } = pages([]);
  assert.match(page('openings.html'), /Not enough games in this build to rank any opening/);
  assert.doesNotMatch(page('openings.html') + page('chess-opening-tier-list.html'), /undefined|NaN|"@type":"Dataset"/);
});

test('head-to-heads compare two different openings for the same color, once each', () => {
  const side = (slug) => OPENINGS.find((o) => o.slug === slug).side;
  const seen = new Set();
  for (const m of MATCHUPS) {
    assert.notEqual(m.a, m.b);
    assert.equal(side(m.a), side(m.b), m.slug);
    const key = [m.a, m.b].sort().join('|');
    assert.ok(!seen.has(key), `${m.slug} repeats a pair`);
    seen.add(key);
    assert.ok(matchupsFor(m.a).some((x) => x.file === matchupFile(m)) && matchupsFor(m.b).some((x) => x.file === matchupFile(m)));
  }
});

test('a head-to-head page only names a better opening when the gap is bigger than chance', () => {
  const file = 'caro-kann-vs-french-defense.html';
  const clear = pages().page(file);
  assert.match(clear, /<h1[^>]*>Caro-Kann or French\?<\/h1>/);
  assert.doesNotMatch(clear, /and so is every other rating/);
  const level = pages(sampleEntries({ 'caro-kann-defense': [49.5, 1500], 'french-defense': [49.9, 1500] })).page(file);
  assert.match(level, /and so is every other rating/);
});

test('llms.txt points at the data file, the method and each page once', () => {
  const text = llmsTxtContent([{ file: 'openings.html', title: 'Win rates | Repertoire Builder', description: 'Ranked.' }, { file: 'italian-game.html', title: 'Italian', description: 'One opening.' }]);
  assert.match(text, /^# Repertoire Builder\n/);
  assert.match(text, /chess-opening-win-rates\.csv/);
  assert.equal(text.split('/openings.html').length, 2);
  assert.equal(text.split('/italian-game.html').length, 2);
});

test('withThe leaves the article off a person\'s name and keeps it for a piece', () => {
  assert.equal(withThe("Petrov's Defense"), "Petrov's Defense");
  assert.equal(withThe("Queen's Gambit"), "the Queen's Gambit");
  assert.equal(withThe("Bishop's Opening"), "the Bishop's Opening");
  assert.equal(withThe('Caro-Kann Defense'), 'the Caro-Kann Defense');
});

test('sanText numbers the moves the way a score sheet does', () => {
  assert.equal(sanText([{ san: 'e4' }, { san: 'e5' }, { san: 'Nf3' }]), '1. e4 e5 2. Nf3');
});

test('an opening with a full page takes its family’s row, and the King’s Gambit doesn’t take the Accepted one’s', () => {
  const entries = sampleEntries({ 'english-opening': [52, 5000], 'vienna-game': [53, 3000], 'kings-gambit': [54, 3300] });
  const family = (name, side) => ({ slug: name.toLowerCase().replace(/'/g, '').replace(/\W+/g, '-'), family: name, side, eco: 'A00', line: [{ uci: 'e2e4', san: 'e4' }], href: 'family.html', bands: entries[0].model.bands });
  const wr = buildWinRates({ entries, families: [family('English Opening', 'white'), family('Vienna Game', 'white'), family("King's Gambit Accepted", 'black')], totals: TOTALS });
  assert.deepEqual(wr.rows.map((r) => [r.slug, r.href]), [['english-opening', 'english-opening.html'], ['vienna-game', 'vienna-game.html'], ['kings-gambit', 'kings-gambit.html'], ['kings-gambit-accepted', 'family.html']]);
});
