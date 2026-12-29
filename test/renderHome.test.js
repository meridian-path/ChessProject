'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { indexPage } = require('../src/buildStatic');
const { HOME_CSS } = require('../src/renderHome');
const { OPENINGS } = require('../src/openings');
const { bestOpenings, buildWinRates } = require('../src/winRates');
const { sampleEntries } = require('./helpers/sampleWinRates');

test('the homepage leads with what it does, and its title with the words people search', () => {
  const html = indexPage(sampleEntries(), 'drill.html');
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.match(html, /<h1 class="page-title hero-title">Build a chess repertoire from what wins at your rating<\/h1>/);
  assert.match(html, /<title>Chess Repertoire Builder: Openings by Rating and Win Rate<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]{1,160}">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/repertoire-builder\.com\/">/);
});

test('the first list is White at the default rating, best score first, with the top one on the board', () => {
  const html = indexPage(sampleEntries());
  const names = [...html.matchAll(/<span class="hero-name">([^<]*)<\/span><span class="hero-score">([^<]*)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(names, [['Scotch Game', '55.0%'], ['Italian Game', '51.0%']]);
  assert.match(html, /id="hero-open" href="scotch-game\.html"/);
});

test('an opening short of games is still shown, without a made-up score', () => {
  const html = indexPage(sampleEntries());
  const cell = html.match(/<a class="is-black" href="kings-indian-defense\.html">[\s\S]*?<\/a>/)[0];
  assert.match(cell, /For Black/);
  assert.doesNotMatch(cell, /%/);
});

test('the homepage shows a daily position with whose move it is, and links to the page that plays it', () => {
  const html = indexPage(sampleEntries());
  const section = html.match(/<section class="home-daily[\s\S]*?<\/section>/)[0];
  assert.match(section, /data-days="\d+"/);
  assert.match(section, /What should (White|Black) play\?/);
  assert.match(section, /<svg class="diagram"/);
  assert.match(section, /href="daily\.html">Play today/);
});

test('every tool is reachable from the homepage', () => {
  const html = indexPage(sampleEntries(), 'drill.html');
  for (const href of ['openings.html', 'daily.html', 'drill.html', 'repertoire-builder.html', 'chess-opening-tier-list.html', 'compare-openings.html']) {
    assert.ok(html.includes(`href="${href}"`), `no link to ${href}`);
  }
  assert.match(html, /<form class="lookup-form" action="opening-report\.html" method="get">/);
  assert.match(html, /href="repertoire\.html#band=2000%2B&amp;color=white"/, 'the + in 2000+ has to survive the fragment');
});

test('the homepage survives a build with no openings, or none scored', () => {
  const none = sampleEntries({ 'kings-indian-defense': [null, 12] });
  for (const entries of [[], none]) {
    const html = indexPage(entries);
    assert.match(html, /<h1 class="page-title hero-title">/);
    assert.doesNotMatch(html, /undefined|NaN/);
  }
});

test('the best opening at each rating is the one every other page names', () => {
  const entries = sampleEntries();
  const winRates = buildWinRates({ entries });
  const { best } = bestOpenings(winRates, '1600-1800', 'white');
  assert.equal(best.name, 'Italian Game', 'the Scotch scores higher in the sample, from too few games to be called best');
  for (const html of [indexPage(entries), indexPage(entries, null, winRates)]) {
    const cell = html.match(/<h3>1600-1800<\/h3>[\s\S]*?<\/div>/)[0];
    assert.match(cell, /<b>Best for White<\/b><a href="italian-game\.html">Italian Game<\/a>, 51\.0%/);
  }
});

test('the drawings are counted, each opening has one, and the last row is full at every width', () => {
  const all = sampleEntries(Object.fromEntries(OPENINGS.map((o) => [o.slug, [50, 4000]])));
  const html = indexPage(all);
  assert.ok(html.includes(`<h2>The ${OPENINGS.length} main openings</h2>`));
  const poster = html.match(/<div class="poster">([\s\S]*?)<\/div>/)[1];
  assert.equal((poster.match(/<a[ >]/g) || []).length, OPENINGS.length);
  const columns = [...HOME_CSS.matchAll(/\.poster \{[^}]*grid-template-columns: repeat\((\d+),/g)].map((m) => Number(m[1]));
  assert.deepEqual(columns, [3, 5]);
  for (const n of columns) assert.equal(OPENINGS.length % n, 0, `${OPENINGS.length} openings leave a gap in rows of ${n}`);
});
