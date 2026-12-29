'use strict';

const { atBand, gamesCountText } = require('../ratingBands');
const { sideName } = require('../render');
const { OPENINGS } = require('../openings');

const SLUG = 'best-chess-openings-for-beginners';

const meta = {
  slug: SLUG,
  title: 'Best chess openings for beginners, by win rate',
  description: `Which chess openings win most for newer players? ${OPENINGS.length} openings ranked by results under 1200 on Lichess, for White and for Black.`,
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
      ? `<strong>Start with the ${topWhite} as White and the ${topBlack} as Black.</strong> Those two score highest ${escapeHtml(atBand(LOWER_BAND))} on Lichess${usedBalanced ? ' when the players are evenly matched' : ''}.`
      : `This is how the main openings score ${escapeHtml(atBand(LOWER_BAND))} on Lichess.`} The top few are close together, though, so if another one looks like more fun you won&rsquo;t lose much by playing it.</p>

    <h2>Ranked by score ${escapeHtml(atBand(LOWER_BAND))}</h2>
    <p class="confound-note">${usedBalanced
      ? 'A win counts as 1 and a draw as half, so 50% is breaking even. The ranking uses games where the two players were within 50 rating points, because a stronger player will win with nearly anything. The number in parentheses is the score from all games. When two openings share a rank, the difference between them is too small to mean much.'
      : 'A win counts as 1 and a draw as half, so 50% is breaking even. The ranking uses all games, so some of the difference comes from who tends to pick each opening. When two openings share a rank, the difference between them is too small to mean much.'}</p>
    ${rows ? wrapTable(`<table><caption class="sr-only">Openings ranked by score ${escapeHtml(atBand(LOWER_BAND))}</caption><thead><tr><th scope="col">#</th><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${rows}</tbody></table>`, `Openings ranked by score ${atBand(LOWER_BAND)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

    <h2>Learning your first two</h2>
    <p>Choose one for each color and <a href="drill.html">play through the first moves on the practice board</a> a few times before you try them in a game. You&rsquo;ll still get surprised most of the time. When that happens, look up what you should have played and stick with the same opening, since switching after every loss means starting over.</p>
    <p>There are separate rankings for <a href="best-white-openings-under-1200.html">White under 1200</a> and <a href="best-black-openings-under-1200.html">Black under 1200</a>, and for <a href="best-white-openings-1200-1400.html">White</a> and <a href="best-black-openings-1200-1400.html">Black</a> at 1200-1400.</p>
  `;
}

module.exports = { meta, render };
