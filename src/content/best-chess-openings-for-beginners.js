'use strict';

const { atBand, gamesCountText } = require('../ratingBands');
const { sideName } = require('../render');

const SLUG = 'best-chess-openings-for-beginners';

const meta = {
  slug: SLUG,
  title: 'Best chess openings for beginners, by win rate',
  description: 'Which chess openings win most for newer players? 12 openings ranked by real results under 1200 on Lichess, for White and for Black.',
  targetQuery: 'best chess openings for beginners',
  related: [],
};

const LOWER_BAND = 'u1200';

function render(ctx) {
  const { entries, rankOpeningsByScore, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable } = ctx;
  const ranked = rankOpeningsByScore(entries, LOWER_BAND);
  const usedBalanced = ranked.length > 0 && ranked[0].usedBalanced;

  const topFor = (side) => {
    const r = ranked.find((x) => x.side === side);
    return r ? `<a href="${escapeHtml(r.slug)}.html">${displayName(r.name)}</a>` : null;
  };
  const topWhite = topFor('white');
  const topBlack = topFor('black');

  // rankOpeningsByScore() deliberately drops any opening whose LOWER_BAND
  // sample doesn't clear the minimum-games threshold (see that function's
  // own doc comment in src/processOpenings.js) -- correct for the ranking
  // itself, but `ranked` is not the full opening list, and the intro
  // paragraph below counts unfiltered `entries.length`. Building `rows`
  // from `ranked` alone used to silently drop an under-sampled opening from
  // this table while the heading kept claiming the true total -- the same
  // production bug (King's Indian Defense, real low-rated games under the
  // threshold) already fixed for openings.html. Fix:
  // every entry gets a row -- ranked entries first, in rank order, then any
  // entry rankOpeningsByScore left out, in declaration order -- with an
  // honestly empty rank cell and an 'n/a' score rather than disappearing.
  const rankedSlugs = new Set(ranked.map((r) => r.slug));
  const unranked = entries
    .filter((e) => !rankedSlugs.has(e.openingConfig.slug))
    .map((e) => {
      const band = (e.model.bands || []).find((b) => b.band === LOWER_BAND);
      return {
        slug: e.openingConfig.slug,
        name: e.model.name,
        side: e.model.side,
        games: band ? band.games : 0,
      };
    });

  const rows = [
    ...ranked.map((r) => {
      const scoreCell = usedBalanced && r.scoreForSideBalanced != null
        ? `${formatPct(r.scoreForSideBalanced)}% <span class="rep-pct">(${formatPct(r.scoreForSide)}% all games)</span>`
        : `${formatPct(r.scoreForSide)}%`;
      return `<tr><td>${r.rank}</td><td><a href="${escapeHtml(r.slug)}.html">${displayName(r.name)}</a></td><td>${sideName(r.side)}</td><td>${formatGamesAbbrev(r.games)}</td><td>${scoreCell}</td></tr>`;
    }),
    ...unranked.map((u) => `<tr><td></td><td><a href="${escapeHtml(u.slug)}.html">${displayName(u.name)}</a></td><td>${sideName(u.side)}</td><td>${gamesCountText(u.games)}</td><td>n/a</td></tr>`),
  ].join('');

  return `
    <p>${topWhite && topBlack
      ? `<strong>Start with the ${topWhite} as White and the ${topBlack} as Black.</strong> They score highest for their side ${escapeHtml(atBand(LOWER_BAND))}, in real Lichess games.`
      : `Here is how the openings we follow score ${escapeHtml(atBand(LOWER_BAND))}, in real Lichess games.`} The gaps between the top few are small, so if another one looks more fun, play that.</p>

    <h2>Ranked by score ${escapeHtml(atBand(LOWER_BAND))}</h2>
    <p class="confound-note">${usedBalanced
      ? 'Ranked on games between players within 50 rating points of each other, so a strong player&rsquo;s favorite does not look better than it is. The score from all games is in brackets. Openings that share a rank are too close to separate.'
      : 'Ranked on all games, so part of any gap is who tends to choose each opening. Openings that share a rank are too close to separate.'}</p>
    ${rows ? wrapTable(`<table><caption class="sr-only">Openings ranked by score ${escapeHtml(atBand(LOWER_BAND))}</caption><thead><tr><th scope="col">#</th><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${rows}</tbody></table>`, `Openings ranked by score ${atBand(LOWER_BAND)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

    <h2>How to read the score</h2>
    <p>A win counts as 1 and a draw as half, so 50% means breaking even. A high score can also mean an opening is comfortable to play. For a first opening, that is exactly what you want.</p>

    <h2>What to do next</h2>
    <p>Pick one for White and one for Black, then <a href="drill.html">practice them from the board &rarr;</a> Two openings you know beat six you half remember.</p>
    <p>Want more detail for one color? See the <a href="best-white-openings-under-1200.html">best White openings under 1200 &rarr;</a> and the <a href="best-black-openings-under-1200.html">best Black openings under 1200 &rarr;</a> Already past that? Here they are at 1200-1400: <a href="best-white-openings-1200-1400.html">White</a> and <a href="best-black-openings-1200-1400.html">Black</a>.</p>
  `;
}

module.exports = { meta, render };
