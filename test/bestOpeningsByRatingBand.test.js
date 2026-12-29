'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createBestOpeningsByRatingBandPages, BANDS: RATINGS, SIDES } = require('../src/content/bestOpeningsByRatingBand');
const { createOpeningMistakesByBandPages } = require('../src/content/mostCommonOpeningMistakesByBand');
const { formatPct } = require('../src/render');
const { buildWinRates, bestOpenings, rankedRows } = require('../src/winRates');
const { BANDS, sampleEntries, lookAt } = require('./helpers/sampleWinRates');

const TOTALS = Object.fromEntries(BANDS.map((b) => [b, { white: 50000, draws: 4000, black: 46000 }]));
const SCORES = {
  'italian-game': [51, 14000], 'scotch-game': [57, 2000], 'ruy-lopez': [55, 5000], 'queens-gambit': [54.5, 6000],
  'caro-kann-defense': [49.5, 5000], 'french-defense': [46, 6000],
};
const DRILLS = { 'ruy-lopez': 'drill.html#opening=ruy-lopez', 'caro-kann-defense': 'drill.html#opening=caro-kann-defense' };

function contextWith(scores = SCORES, look = null) {
  const entries = sampleEntries(scores);
  return { entries, winRates: buildWinRates({ entries, totals: TOTALS }), drillPages: DRILLS, look };
}

function pageFor(slug) {
  return createBestOpeningsByRatingBandPages().find((p) => p.meta.slug === slug);
}

function textOf(html) {
  return html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&rsquo;/g, '’').replace(/\s+/g, ' ');
}

test('every rating page leads with openings.html\'s best opening, its board and its numbers', () => {
  const ctx = contextWith();
  for (const side of SIDES) {
    for (const band of BANDS) {
      const { best } = bestOpenings(ctx.winRates, band, side);
      const page = pageFor(`best-${side}-openings-${band === '2000+' ? '2000-plus' : band}`);
      const head = page.renderHead(ctx);
      assert.equal(head.match(/<strong><a href="([^"]+)"/)[1], best.href);
      assert.match(head, new RegExp(`id="board-${best.slug}"`));
      assert.ok(textOf(head).includes(`wins ${formatPct(best.bands[band].win)}% of its games and scores ${formatPct(best.bands[band].score)}%`));
      assert.ok(page.describeResult(ctx).includes(`${formatPct(best.bands[band].score)}%`));
      const listed = [...page.render(ctx).matchAll(/class="rank-name" href="([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual(listed, rankedRows(ctx.winRates, band, side).map((r) => r.href), 'the list is openings.html\'s, in its order');
    }
  }
});

test('a higher score from few games is mentioned and doesn\'t become the answer', () => {
  const head = textOf(pageFor('best-white-openings-1600-1800').renderHead(contextWith()));
  assert.match(head, /the best opening for White is the Ruy Lopez/);
  assert.match(head, /The Scotch Game scores higher, from only 2,000 games/);
  const two = textOf(pageFor('best-white-openings-1600-1800').renderHead(contextWith({ ...SCORES, 'queens-gambit': [56, 1500] })));
  assert.match(two, /The Scotch Game and the Queen’s Gambit score higher, from only 2,000 and 1,500 games/);
});

test('Practice buttons go only to openings with a deck, set to the page\'s rating', () => {
  const ctx = contextWith();
  const page = pageFor('best-white-openings-2000-plus');
  assert.match(page.renderHead(ctx), /href="drill\.html#opening=ruy-lopez&amp;band=2000%2B">Practice it</);
  assert.equal((page.render(ctx).match(/>Practice<\/a>/g) || []).length, 1, 'one of the four White openings has a deck here');
  assert.doesNotMatch(page.renderHead({ ...ctx, drillPages: {} }), /Practice it/);
});

test('titles carry the number people type, stay short, and match the heading', () => {
  const pages = createBestOpeningsByRatingBandPages();
  assert.equal(pages.length, RATINGS.length * SIDES.length);
  assert.equal(new Set(pages.map((p) => p.meta.seoTitle)).size, pages.length);
  for (const { meta } of pages) {
    assert.match(meta.seoTitle, /^Best Chess Openings for (White|Black) at \d{4} Elo \(.+\)$/);
    assert.ok(meta.seoTitle.length <= 70, meta.seoTitle);
    assert.equal(meta.seoTitle.toLowerCase(), meta.title.toLowerCase());
  }
  assert.equal(pageFor('best-white-openings-under-1200').meta.seoTitle, 'Best Chess Openings for White at 1000 Elo (Under 1200)');
});

test('a popular opening that does badly gets a section, and one that\'s level is left alone', () => {
  const page = pageFor('best-white-openings-1600-1800');
  assert.match(textOf(page.render(contextWith())), /The Italian Game is more popular and does worse .*14,000 games and comes in at number 4 of 4 with 51\.0%\. That’s 4\.0 points behind the Ruy Lopez/);
  const level = textOf(page.render(contextWith({ ...SCORES, 'italian-game': [54.8, 14000] })));
  assert.match(level, /Already playing the Italian Game\?/);
  assert.doesNotMatch(level, /does worse/);
});

test('the reply sections come from the games, and are left out without them', () => {
  const look = lookAt({
    '': [['e2e4', 'e4', 6000, 50], ['d2d4', 'd4', 3000, 51]],
    d2d4: [['d7d5', 'd5', 20000, 46], ['g8f6', 'Nf6', 15000, 49], ['e7e5', 'e5', 900, 60]],
    'e2e4 c7c6': [['d2d4', 'd4', 5000, 53], ['g1f3', 'Nf3', 2000, 45]],
    'e2e4 c7c6 d2d4': [['d7d5', 'd5', 4000, 48], ['g7g6', 'g6', 1000, 40]],
    'e2e4 c7c6 g1f3': [['d7d5', 'd5', 1900, 55]],
  });
  const page = pageFor('best-black-openings-1600-1800');
  const text = textOf(page.render(contextWith(SCORES, look)));
  assert.match(text, /What White plays against the Caro-Kann Defense Nearly everybody plays 2\. d4/);
  assert.match(text, /Your next move is the same against all of them: 2\.\.\.d5\./);
  assert.match(text, /2\. d4 is the one to study\. Black scores 47\.0% against it and 55\.0% against 2\. Nf3/);
  assert.match(text, /The usual answer is 1\.\.\.d5, which scores 46\.0%\. 1\.\.\.Nf6 gets 49\.0%/, '1...e5 scores more, from under 1,000 games');
  const without = textOf(page.render(contextWith()));
  assert.doesNotMatch(without, /What White plays|You need something against/);
  assert.match(without, /All 2 openings for Black/);
});

test('a rating with nothing to rank says so and keeps its heading', () => {
  const page = pageFor('best-white-openings-under-1200');
  const ctx = contextWith();
  assert.equal(page.describeResult(ctx), page.meta.description);
  assert.equal((page.renderHead(ctx).match(/<h1/g) || []).length, 1);
  assert.match(page.render(ctx), /not enough games under 1200/);
  assert.match(page.render({ entries: [] }), /not enough games/);
});

test('each page says once that these are Lichess ratings', () => {
  const ctx = contextWith();
  for (const band of BANDS) {
    const page = pageFor(`best-white-openings-${band === '2000+' ? '2000-plus' : band}`);
    assert.equal(textOf(page.renderHead(ctx) + page.render(ctx)).match(/Chess\.com/g).length, 1);
  }
});

test('mostCommonOpeningMistakesByBand describeResult: names the real worst-scoring mistake, not the fixed template', () => {
  const pages = createOpeningMistakesByBandPages();
  const page = pages.find((p) => p.meta.slug === 'most-common-opening-mistakes-1400-1600');
  const worstMistake = { san: 'Nc6', name: 'Italian Game', playedPct: 40.2, score: 33.5 };
  const description = page.describeResult({
    entries: [],
    aggregateMistakesAcrossOpenings: () => [worstMistake],
    formatPct,
  });
  assert.equal(
    description,
    `At 1400-1600, Nc6 in the Italian Game is played ${formatPct(40.2)}% of the time but scores only ${formatPct(33.5)}% for the side playing it.`
  );
  assert.notEqual(description, page.meta.description);
});

test('mostCommonOpeningMistakesByBand describeResult: falls back to the generic template when no mistake qualifies at this band', () => {
  const pages = createOpeningMistakesByBandPages();
  const page = pages.find((p) => p.meta.slug === 'most-common-opening-mistakes-1400-1600');
  const description = page.describeResult({ entries: [], aggregateMistakesAcrossOpenings: () => [], formatPct });
  assert.equal(description, page.meta.description);
});
