'use strict';

/**
 * The files visitors get today (data/rep/, in git), not the code that makes
 * them. They once stopped after three half-moves and every other test passed.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { lookup } = require('../src/browser/bandData.client');
const { RATING_BAND_KEYS } = require('../src/ratingBands');
const { runAll } = require('../scripts/verifyBandShards');

const DIR = path.join(__dirname, '..', 'data', 'rep');
// Far more than 50 games each at every rating, so a new month won't lose them.
const LINES = {
  'Italian Game, 3...Bc5': 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5',
  'Caro-Kann Advance, 3...Bf5': 'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5',
  'Queen’s Gambit Declined': 'd2d4 d7d5 c2c4 e7e6 b1c3',
  'Queen’s Gambit Declined by 1...e6': 'd2d4 e7e6 c2c4 d7d5 b1c3',
  'Sicilian, 3...cxd4': 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4',
};

const fetchImpl = async (url) => {
  const file = path.join(DIR, decodeURIComponent(url.replace('/data/rep/', '')));
  return fs.existsSync(file) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) } : { ok: false, status: 404 };
};

test('every rating has scores past the third half-move in the main openings', async () => {
  for (const band of RATING_BAND_KEYS) {
    for (const [name, line] of Object.entries(LINES)) {
      const { coverage, games, moves } = await lookup({ play: line.split(' '), band, pool: 'blitz', fetchImpl });
      assert.equal(coverage, 'in', `${name} at ${band}`);
      assert.ok(games >= 50 && moves.length > 0, `${name} at ${band}: ${games} games, ${moves.length} moves`);
    }
  }
});

test('the files are sound, and the first one a phone loads is small', () => {
  for (const { name, problems } of runAll(DIR).results) assert.deepEqual(problems, [], name);
  for (const band of RATING_BAND_KEYS) {
    const { size } = fs.statSync(path.join(DIR, band, 'root.json'));
    assert.ok(size < 30 * 1024, `${band}/root.json is ${size} bytes`);
  }
});
