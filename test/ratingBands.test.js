'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { RATING_BAND_KEYS, DEFAULT_BAND, bandLabel, atBand, atBands, bandSlug, gamesCountText } = require('../src/ratingBands');
const { RATING_BANDS } = require('../src/processRepertoire');
const { BANDS } = require('../src/browser/bandState.client');
const { bandForPlayerRating } = require('../src/leakAnalysis');

test('every list of ratings is the same list', () => {
  assert.deepEqual(RATING_BAND_KEYS, Object.keys(RATING_BANDS));
  assert.deepEqual(RATING_BAND_KEYS, BANDS);
  assert.ok(RATING_BAND_KEYS.includes(DEFAULT_BAND));
});

test('a rating reads as English in a sentence, on a button and in an address', () => {
  assert.equal(atBand('u1200'), 'under 1200');
  assert.equal(atBand('u1200', true), 'Under 1200');
  assert.equal(atBand('1400-1600'), 'at 1400-1600');
  assert.equal(atBand('2000+', true), 'At 2000+');
  assert.equal(bandLabel('u1200'), 'Under 1200');
  assert.equal(bandLabel('1200-1400'), '1200-1400');
  assert.deepEqual(RATING_BAND_KEYS.map(bandSlug), ['under-1200', '1200-1400', '1400-1600', '1600-1800', '1800-2000', '2000-plus']);
});

test('several ratings read as one phrase', () => {
  assert.equal(atBands(['u1200']), 'under 1200');
  assert.equal(atBands(['1400-1600', '2000+']), 'at 1400-1600 and 2000+');
  assert.equal(atBands(['u1200', '1200-1400']), 'under 1200 and at 1200-1400');
  assert.equal(atBands(['u1200', '1200-1400', '1400-1600']), 'under 1200, and at 1200-1400 and 1400-1600');
});

test('a zero count says "under 50", because the import drops anything smaller', () => {
  assert.equal(gamesCountText(0), 'under 50');
  assert.equal(gamesCountText(1234), '1,234');
});

test('every player rating falls in exactly the band that contains it', () => {
  assert.equal(bandForPlayerRating(600), 'u1200');
  assert.equal(bandForPlayerRating(1199), 'u1200');
  assert.equal(bandForPlayerRating(1200), '1200-1400');
  assert.equal(bandForPlayerRating(1799), '1600-1800');
  assert.equal(bandForPlayerRating(3243), '2000+');
});
