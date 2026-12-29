'use strict';

/**
 * Site-wide constants: one place to change origin/base-path/branding so a
 * future custom-domain move or rename is a one-line edit plus a
 * rebuild, not a grep-and-replace across every page template. Pure data, no
 * I/O -- safe to require from anywhere, including renderContent.js.
 */

const SITE_ORIGIN = 'https://repertoire-builder.com';
const BASE_PATH = '/';
const SITE_NAME = 'Repertoire Builder';
const SITE_TAGLINE = 'Chess openings by rating: what people play at your level and how it scores.';
// No individually-attributed human byline has been supplied for this build --
// do not invent a person.
// Article/Organization structured data (phase 3) should use SITE_AUTHOR as an
// Organization, not a fabricated person, unless the human supplies a real name.
const SITE_AUTHOR = SITE_NAME;
const BUILD_DATE = new Date().toISOString().slice(0, 10);
// The last day the wording or layout of the pages really changed. Bump it by
// hand with such a change. Search engines stop trusting a "last changed" date
// that moves on every build, so sitemap.xml and the guides use this one and the
// day the games were counted, whichever is later.
const CONTENT_REVISED = '2026-12-29';

/** @param {string|null} dataDate ISO day the games were counted */
function lastChanged(dataDate) {
  return dataDate && dataDate > CONTENT_REVISED ? dataDate : CONTENT_REVISED;
}

/** '2026-08-29' as 'August 29, 2026'. Anything else comes back untouched. */
function longDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso || '')) return String(iso || '');
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

// The days the counted games were played on. The build sets it once, from the
// counted data's manifest; a page rendered without that says when it was counted.
let playedOn = '';

/** @param {[string, string]|null|undefined} range first and last day, 'YYYY-MM-DD' */
function setPlayedDates(range) {
  playedOn = !range ? '' : range[0] === range[1] ? `on ${longDate(range[0])}` : `between ${longDate(range[0])} and ${longDate(range[1])}`;
}

/** 'on November 1, 2026', or '' when this build has no counted games. */
function playedText() {
  return playedOn;
}

/** "From games played on November 1, 2026", or when they were counted if that's all there is. */
function gamesFromText(dataDate) {
  return playedOn ? `From games played ${playedOn}` : `Counted on ${longDate(dataDate)}`;
}

/**
 * Where the numbers on a page come from. A build with counted games says so
 * and gives the days they were played; one without asks Lichess live.
 */
function dataSourceHtml(dataDate) {
  if (dataDate && playedOn) return `Results counted from games played ${playedOn}, in the <a href="https://database.lichess.org" rel="noopener noreferrer">Lichess open database</a>.`;
  return dataDate
    ? `Results counted from the <a href="https://database.lichess.org" rel="noopener noreferrer">Lichess open database</a> on ${longDate(dataDate)}.`
    : `Results from the <a href="https://lichess.org/api#tag/Opening-Explorer" rel="noopener noreferrer">Lichess Opening Explorer</a>, retrieved ${longDate(BUILD_DATE)}.`;
}

/**
 * @param {string} file a flat filename as written to dist/, e.g. 'italian-game.html'.
 *   Pass '' (or omit) for the site root. A leading '/' is stripped first (some
 *   callers, e.g. nav.home, use '/' as the root's own href) so it never
 *   doubles up with BASE_PATH's own trailing slash -- see the regression test
 *   in test/site.test.js for the double-slash bug this guards against.
 * @returns {string} an absolute URL under SITE_ORIGIN + BASE_PATH.
 */
function absoluteUrl(file = '') {
  const cleanFile = file.startsWith('/') ? file.slice(1) : file;
  return `${SITE_ORIGIN}${BASE_PATH}${cleanFile}`;
}

/**
 * @param {string} base a page-specific title, without any site-name suffix.
 * @returns {string} `${base} | ${SITE_NAME}` -- always. The suffix used to
 *   be silently dropped when the combined title exceeded the SEO cap (spec
 *   2.2), which is why some titles shipped with no site name at all. The cap
 *   is enforced instead at buildContent.js's assertPageMetadata, which now
 *   fails the build loudly on an over-length title so the base title gets
 *   shortened at the source instead of the suffix quietly disappearing.
 */
function pageTitle(base) {
  return `${base} | ${SITE_NAME}`;
}

module.exports = {
  SITE_ORIGIN,
  BASE_PATH,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_AUTHOR,
  BUILD_DATE,
  CONTENT_REVISED,
  lastChanged,
  longDate,
  setPlayedDates, playedText, gamesFromText, dataSourceHtml,
  absoluteUrl,
  pageTitle,
};
