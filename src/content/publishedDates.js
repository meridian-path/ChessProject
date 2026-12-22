'use strict';

/**
 * The day each guide first went online, from the repository's history. The
 * article structured data used to give the build date for every guide, which
 * told search engines the whole library was published again at each deploy.
 * A new guide needs a line here; without one it falls back to the build date.
 */
const PUBLISHED = {
  'aggressive-vs-positional-openings': '2026-08-22',
  'best-chess-openings-for-beginners': '2026-08-11',
  'how-many-chess-openings-should-you-learn': '2026-08-24',
  'how-to-beat-the-london-system': '2026-08-11',
  'how-to-build-your-opening-repertoire': '2026-08-15',
  'most-common-opening-mistakes-1600-1800': '2026-08-11',
  'opening-principles-by-win-rate': '2026-08-15',
  'opening-strategy-by-time-control': '2026-08-22',
  'rapid-chess-opening-prep': '2026-08-23',
  'scandinavian-defense-at-club-level': '2026-08-11',
  'should-you-study-openings-under-1500': '2026-08-11',
  'sicilian-vs-french-vs-caro-kann': '2026-08-11',
  'upgrade-your-repertoire-as-you-improve': '2026-08-22',
};

function publishedDateFor(slug) {
  if (PUBLISHED[slug]) return PUBLISHED[slug];
  if (/^best-(white|black)-openings-/.test(slug)) return '2026-08-22';
  if (/^most-common-opening-mistakes-/.test(slug)) return '2026-08-24';
  return null;
}

module.exports = { publishedDateFor };
