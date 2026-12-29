'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWinRates } = require('../src/winRates');
const { worstOpenings, worstOpeningsHtml } = require('../src/worstOpenings');
const { playLine } = require('../src/positionCounts');
const { BANDS, sampleEntries } = require('./helpers/sampleWinRates');

const TOTALS = Object.fromEntries(BANDS.map((b) => [b, { white: 50000, draws: 4000, black: 46000 }]));
const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&rsquo;/g, '’').replace(/\s+/g, ' ');

/** Taking the Queen's Gambit pawn, which is a family page and no tracked opening. */
function accepted(score, games) {
  return {
    slug: 'queens-gambit-accepted', family: "Queen's Gambit Accepted", side: 'black', eco: 'D20', href: 'queens-gambit-accepted-variations.html',
    line: playLine('d4 d5 c4 dxc4').moves,
    bands: BANDS.map((band) => ({ band, games, enoughData: true, scoreForSide: score, blackPct: score - 2, drawPct: 4, whitePct: 98 - score })),
  };
}

function rates(scores, families = []) {
  return buildWinRates({ entries: sampleEntries(scores), families, totals: TOTALS });
}

test('the worst opening is the lowest score for its color, with anything level named', () => {
  const wr = rates({ 'italian-game': [51, 9000], 'scotch-game': [55, 9000], 'ruy-lopez': [51.2, 9000], 'french-defense': [46, 9000], 'caro-kann-defense': [49, 9000] });
  const white = worstOpenings(wr, 'all', 'white');
  assert.deepEqual([white.worst.slug, white.close.map((r) => r.slug)], ['italian-game', ['ruy-lopez']]);
  assert.deepEqual(worstOpenings(wr, 'all', 'black').close, []);
  const said = text(worstOpeningsHtml(wr));
  assert.match(said, /For White it’s the Italian Game\. It wins 49\.0% of its games and scores 51\.0%/);
  assert.match(said, /The Ruy Lopez is close enough that the order could be luck\./);
  assert.match(said, /For Black it’s the French Defense\. It wins 44\.0%/);
});

test('it says a defense is unlucky only when it answers the best opening White has', () => {
  const families = [accepted(43, 5000)];
  const scores = { 'queens-gambit': [55, 9000], 'italian-game': [51, 9000], 'caro-kann-defense': [49, 9000] };
  assert.match(text(worstOpeningsHtml(rates(scores, families))), /a little unfair.*Black averages 45\.0% against that with every defense counted\. The Queen’s Gambit Accepted is still 2\.0 points below that\./);
  assert.match(text(worstOpeningsHtml(rates(scores, [accepted(44.8, 5000)]))), /That’s about what this one scores too\./);
  assert.doesNotMatch(worstOpeningsHtml(rates({ ...scores, 'italian-game': [58, 9000] }, families)), /unfair/);
});

test('White’s worst against Black’s best is only called higher when it is clear', () => {
  const said = (white) => text(worstOpeningsHtml(rates({ 'italian-game': [white, 9000], 'caro-kann-defense': [49, 9000] })));
  assert.match(said(53), /White’s worst opening here scores more than Black’s best/);
  assert.match(said(49.2), /White’s worst opening here does about as well as Black’s best/);
  assert.doesNotMatch(said(45), /White’s worst/);
});

test('the table has a row for each rating, and nothing at all comes out without games', () => {
  const html = worstOpeningsHtml(rates());
  assert.doesNotMatch(html, /undefined|NaN|\u2014/);
  assert.equal((html.match(/<th scope="row">/g) || []).length, 6);
  assert.equal(worstOpeningsHtml(buildWinRates({ entries: [] })), '');
});
