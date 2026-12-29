'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const { fenToEpd, posKeyFromEpd } = require('../src/ingest/positionWalk');
const { replyShares, reachPct, reachText, reachTableHtml } = require('../src/openingReach');
const { RATING_BAND_KEYS } = require('../src/ratingBands');

function lineOf(text) {
  const chess = new Chess();
  return text.split(' ').map((san) => { const m = chess.move(san); return { san: m.san, uci: m.lan }; });
}

/** Two forks for the Italian: 500 of 1,000 answer 1...e5 (300 of 1,000 at 2000+), then 600 of 1,000 play 2...Nc6. */
function aggregates() {
  const keyAfter = (text) => { const c = new Chess(); text.split(' ').forEach((m) => c.move(m)); return posKeyFromEpd(fenToEpd(c.fen())); };
  const positions = {};
  for (const band of RATING_BAND_KEYS) {
    const e5 = band === '2000+' ? 300 : 500;
    positions[band] = { blitz: {
      [keyAfter('e4')]: [500, 0, 500, 0, 0, 0, { e7e5: [e5, 0, 0, 0, 0, 0, 0, 0] }],
      [keyAfter('e4 e5 Nf3')]: [band === 'u1200' ? 50 : 500, 0, band === 'u1200' ? 50 : 500, 0, 0, 0, { b8c6: [300, 100, 200, 0, 0, 0, 0, 0] }],
    } };
  }
  return { root: { positions }, manifest: { shards: [] }, family: () => null };
}

test('how often the other side goes along with an opening, move by move', () => {
  const shares = replyShares(aggregates(), lineOf('e4 e5 Nf3 Nc6 Bc4'), 'white');
  assert.deepEqual(shares['1600-1800'], [50, 60]);
  assert.equal(reachPct(shares['1600-1800']), 30);
  assert.equal(shares.u1200, null, '100 games at a fork are too few');
});

test('the sentence says how often, why, and how it changes with rating', () => {
  const line = lineOf('e4 e5 Nf3 Nc6 Bc4');
  const text = reachText({ line, side: 'white', shares: replyShares(aggregates(), line, 'white'), band: '1600-1800' });
  assert.equal(text, 'Aim for it every time you have White and you’ll get it in about 30 of 100 games at 1600-1800. There, 50% of Black players go 1...e5 and 60% of those go on with 2...Nc6. It goes from 30 at 1200-1400 to 18 at 2000+.');
  const english = lineOf('c4');
  assert.match(reachText({ line: english, side: 'white', shares: {}, band: '1600-1800' }), /nobody can stop you/);
});

test('the table puts openings that come up in the same games on one row', () => {
  const html = reachTableHtml(aggregates());
  const row = html.split('</tr>').find((r) => r.includes('italian-game.html'));
  assert.match(row, /ruy-lopez\.html/);
  assert.equal(html.split('italian-game.html').length, 2);
});
