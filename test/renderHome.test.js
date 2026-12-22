'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { indexPage } = require('../src/buildStatic');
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

test('the teaser only asks about two openings with a clear winner, in name order, and says at which rating', () => {
  const teaser = (scores, change = () => {}) => {
    const entries = sampleEntries(scores);
    change(entries);
    const html = indexPage(entries);
    return {
      names: [...html.matchAll(/<div class="versus-half">[\s\S]*?<b>([^<]*)<\/b>/g)].map((m) => m[1]),
      band: (html.match(/Which one scores higher at ([^?]*)\?/) || [])[1],
    };
  };
  // 49.5 and 49.0 are too close at 5,000 games each; 49.0 and 46.0 are not.
  assert.deepEqual(
    teaser({ 'caro-kann-defense': [49.5, 5000], 'slav-defense': [49, 5000], 'french-defense': [46, 5000] }),
    { names: ['French Defense', 'Slav Defense'], band: '1600-1800' }
  );
  const close = { 'caro-kann-defense': [49.5, 5000], 'slav-defense': [49, 5000] };
  assert.deepEqual(teaser(close), { names: [], band: undefined });
  // Nothing to ask at the default rating, but plenty of games settle it at 2000+.
  const settled = (entries) => entries.forEach((e) => { e.model.bands.find((b) => b.band === '2000+').games = 500000; });
  assert.deepEqual(teaser(close, settled), { names: ['Caro-Kann Defense', 'Slav Defense'], band: '2000+' });
});

test('every tool is reachable from the homepage', () => {
  const html = indexPage(sampleEntries(), 'drill.html');
  for (const href of ['openings.html', 'daily.html', 'drill.html', 'repertoire-builder.html', 'chess-opening-tier-list.html', 'compare-openings.html', 'repertoire-packs.html']) {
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
