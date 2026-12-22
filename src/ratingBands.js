'use strict';

/**
 * The ratings the site covers, and how each one is written. The keys are
 * what the data files and saved links use; everything a reader sees goes
 * through the helpers below, because "under 1200" is not a range and
 * "at u1200" is not English.
 *
 * No requires and no Node APIs: the browser bundles load this file too.
 */

const RATING_BAND_KEYS = ['u1200', '1200-1400', '1400-1600', '1600-1800', '1800-2000', '2000+'];
const DEFAULT_BAND = '1600-1800';

/** For a button, a table cell or a menu: "Under 1200", "1400-1600", "2000+". */
function bandLabel(band) {
  return band === 'u1200' ? 'Under 1200' : String(band);
}

/**
 * For the middle of a sentence: "under 1200", "at 1400-1600".
 * @param {string} band
 * @param {boolean} [startsSentence] capitalizes the first word.
 */
function atBand(band, startsSentence = false) {
  if (band === 'u1200') return startsSentence ? 'Under 1200' : 'under 1200';
  return `${startsSentence ? 'At' : 'at'} ${band}`;
}

/** Several ratings in one sentence: "under 1200 and at 1200-1400", "at 1400-1600, 1600-1800 and 2000+". */
function atBands(bands) {
  const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list.join(''));
  const ranges = bands.filter((b) => b !== 'u1200');
  if (ranges.length === 0) return bands.map((b) => atBand(b)).join('');
  const rest = `at ${and(ranges)}`;
  if (ranges.length === bands.length) return rest;
  return `${atBand('u1200')}${ranges.length > 1 ? ',' : ''} and ${rest}`;
}

/** For a page address: "under-1200", "1400-1600", "2000-plus". */
function bandSlug(band) {
  if (band === 'u1200') return 'under-1200';
  return band === '2000+' ? '2000-plus' : band;
}

/**
 * A number of games for a table. The import drops positions with under 50
 * games at a rating, so a zero means "under 50", not none.
 */
function gamesCountText(games) {
  return games > 0 ? games.toLocaleString('en-US') : 'under 50';
}

module.exports = { RATING_BAND_KEYS, DEFAULT_BAND, bandLabel, atBand, atBands, bandSlug, gamesCountText };
