'use strict';

/**
 * Factory for the "best White/Black openings at [band]" guides -- the
 * rating-banded companion to best-chess-openings-for-beginners.js, which
 * covers the lowest ratings only. One factory rather than a file per page:
 * every page differs only by `side`/`band`, and every number is still pulled
 * from ctx.entries the same as every other guide -- no hand-typed statistics.
 *
 * Query intent: "best openings for [rating] as White/Black" -- one page per
 * (side, band) pair, every rating band crossed with the 2 sides.
 */

const { RATING_BAND_KEYS, atBand, bandSlug, gamesCountText } = require('../ratingBands');

const BANDS = RATING_BAND_KEYS;
const SIDES = ['white', 'black'];

function sideLabel(side) {
  return side === 'white' ? 'White' : 'Black';
}

function otherSide(side) {
  return side === 'white' ? 'black' : 'white';
}

/**
 * Ranks only the openings whose configured `side` matches -- rankOpeningsByScore
 * itself ranks whatever entries it's given on each entry's OWN side score, so
 * filtering first is what turns "rank everything" into "rank White's own
 * openings" or "rank Black's own openings" without changing that function.
 */
function rankSide(entries, side, band, rankOpeningsByScore) {
  const sideEntries = entries.filter((e) => e.openingConfig.side === side);
  return { sideEntries, ranked: rankOpeningsByScore(sideEntries, band) };
}

function createPage(side, band) {
  const label = sideLabel(side);
  const other = otherSide(side);
  const otherLabel = sideLabel(other);
  const slug = `best-${side}-openings-${bandSlug(band)}`;

  const meta = {
    slug,
    title: `Best openings for ${label} ${atBand(band)}, by win rate`,
    description: `The ${side}-side openings this site tracks, ranked by measured score ${atBand(band)}, with the sample size for every number shown.`,
    targetQuery: `best openings ${atBand(band)} as ${side}`,
    related: [],
  };

  // Site-audit fix ("index reads templated"): the static meta.description
  // above is identical in shape across all of these pages, differing only
  // by side/band -- exactly the "identical card grids" tell at the copy
  // level, both on this page's own <meta> tag and the guides index card.
  // Recomputes the SAME ranking render() uses (cheap -- ctx.entries is
  // already-fetched, in-memory data, no new Explorer call) to name the
  // actual #1 opening and its real score, one concrete fact templating
  // alone can't fake. Falls back to the generic sentence if a band
  // genuinely has no ranked entries yet, or if the specific opening's name
  // pushes the sentence over the 160-char meta-description cap.
  function describeResult(ctx) {
    const { entries, rankOpeningsByScore, formatPct } = ctx;
    const { ranked } = rankSide(entries, side, band, rankOpeningsByScore);
    const top = ranked[0];
    if (!top) return meta.description;
    const score = formatPct(top.scoreForSideBalanced != null ? top.scoreForSideBalanced : top.scoreForSide);
    // Plain text, not displayName() -- meta.description is escaped exactly
    // once downstream (renderDocumentHead / renderGuidesHub's card markup),
    // same contract every other guide's static description string follows.
    const rich = `The ${top.name} scores best for ${label} ${atBand(band)}: ${score}%. Scores for every main ${label} opening at this rating, with the number of games behind each.`;
    return rich.length <= 160 ? rich : meta.description;
  }

  function render(ctx) {
    const { entries, rankOpeningsByScore, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable } = ctx;

    const { sideEntries, ranked } = rankSide(entries, side, band, rankOpeningsByScore);
    const usedBalanced = ranked.length > 0 && ranked[0].usedBalanced;

    // Same honesty fix as best-chess-openings-for-beginners.js: every
    // side-matching opening gets a row, ranked entries first in rank order,
    // then anything rankOpeningsByScore dropped for an under-sampled band,
    // with an empty rank cell and 'n/a' score rather than disappearing.
    const rankedSlugs = new Set(ranked.map((r) => r.slug));
    const unranked = sideEntries
      .filter((e) => !rankedSlugs.has(e.openingConfig.slug))
      .map((e) => {
        const b = (e.model.bands || []).find((x) => x.band === band);
        return { slug: e.openingConfig.slug, name: e.model.name, games: b ? b.games : 0 };
      });

    const rows = [
      ...ranked.map((r) => {
        const scoreCell = usedBalanced && r.scoreForSideBalanced != null
          ? `${formatPct(r.scoreForSideBalanced)}% <span class="rep-pct">(${formatPct(r.scoreForSide)}% all games)</span>`
          : `${formatPct(r.scoreForSide)}%`;
        return `<tr><td>${r.rank}</td><td><a href="${escapeHtml(r.slug)}.html">${displayName(r.name)}</a></td><td>${formatGamesAbbrev(r.games)}</td><td>${scoreCell}</td></tr>`;
      }),
      ...unranked.map((u) => `<tr><td></td><td><a href="${escapeHtml(u.slug)}.html">${displayName(u.name)}</a></td><td>${gamesCountText(u.games)}</td><td>n/a</td></tr>`),
    ].join('');

    // The comparison point for "how this compares to the other side" below --
    // the SAME ranking function, run against the other side's own entries at
    // the same band, so this isn't a separate hand-typed claim.
    const { ranked: otherRanked } = rankSide(entries, other, band, rankOpeningsByScore);
    const topOther = otherRanked[0] || null;
    const topThis = ranked[0] || null;

    // The answer first. Openings sharing rank 1 are a tie the data cannot
    // break, so they are all named rather than crowning the first row.
    const tied = ranked.filter((r) => r.rank === 1);
    const linkTo = (r) => `<a href="${escapeHtml(r.slug)}.html">${displayName(r.name)}</a>`;
    const names = tied.map((r) => linkTo(r));
    const nameList = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    let leadHtml = `There are not enough games ${escapeHtml(atBand(band))} to rank ${escapeHtml(label)}&rsquo;s openings yet.`;
    if (tied.length === 1) leadHtml = `<strong>The ${nameList} scores best for ${escapeHtml(label)} ${escapeHtml(atBand(band))}.</strong> The table has all ${sideEntries.length} of the main openings for ${escapeHtml(label)}.`;
    if (tied.length > 1) leadHtml = `<strong>${escapeHtml(atBand(band, true))}, the ${nameList} all score about the same for ${escapeHtml(label)}</strong>, so take whichever one you like playing.`;

    const bandIndex = BANDS.indexOf(band);
    const prevBand = bandIndex > 0 ? BANDS[bandIndex - 1] : null;
    const nextBand = bandIndex < BANDS.length - 1 ? BANDS[bandIndex + 1] : null;
    const bandNavLinks = [
      prevBand ? `<a href="best-${side}-openings-${bandSlug(prevBand)}.html">&larr; ${escapeHtml(label)} ${escapeHtml(atBand(prevBand))}</a>` : null,
      nextBand ? `<a href="best-${side}-openings-${bandSlug(nextBand)}.html">${escapeHtml(label)} ${escapeHtml(atBand(nextBand))} &rarr;</a>` : null,
    ].filter(Boolean).join(' &middot; ');

    return `
      <p>${leadHtml}</p>

      <h2>Ranked by score ${escapeHtml(atBand(band))}</h2>
      <p class="confound-note">${usedBalanced
        ? 'A win counts as 1 and a draw as half, so 50% is breaking even. The ranking uses games where the two players were within 50 rating points, because a stronger player will win with nearly anything. The number in parentheses is the score from all games. When two openings share a rank, the difference between them is too small to mean much.'
        : 'A win counts as 1 and a draw as half, so 50% is breaking even. The ranking uses all games, so some of the difference comes from who tends to pick each opening. When two openings share a rank, the difference between them is too small to mean much.'}</p>
      ${rows ? wrapTable(`<table><caption class="sr-only">${escapeHtml(label)} openings ranked by score ${escapeHtml(atBand(band))}</caption><thead><tr><th scope="col">#</th><th scope="col">Opening</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${rows}</tbody></table>`, `${label} openings ranked by score ${atBand(band)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

      <p>${topThis && topOther
        ? `${side === 'white' ? 'White moves first and scores a bit higher on average, so don&rsquo;t compare these with Black&rsquo;s numbers.' : 'White moves first and scores a bit higher on average, so anything near 50% is good for Black.'} The best here is the <a href="${escapeHtml(topThis.slug)}.html">${displayName(topThis.name)}</a> with ${formatPct(topThis.scoreForSideBalanced != null ? topThis.scoreForSideBalanced : topThis.scoreForSide)}%, and for ${escapeHtml(otherLabel)} it&rsquo;s the <a href="${escapeHtml(topOther.slug)}.html">${displayName(topOther.name)}</a> with ${formatPct(topOther.scoreForSideBalanced != null ? topOther.scoreForSideBalanced : topOther.scoreForSide)}%.`
        : `There are not enough games yet to compare with ${escapeHtml(otherLabel)}&rsquo;s own top pick ${escapeHtml(atBand(band))}.`}</p>

      <p>Each opening&rsquo;s page shows what ${escapeHtml(otherLabel)} usually plays against it, and you can try any of them on the <a href="drill.html">practice board</a>.</p>
      <p>${bandNavLinks ? `${escapeHtml(label)} at other ratings: ${bandNavLinks}. ` : ''}You probably <a href="upgrade-your-repertoire-as-you-improve.html">don&rsquo;t need to switch openings</a> when you move up.</p>
    `;
  }

  return { meta, render, describeResult };
}

function createBestOpeningsByRatingBandPages() {
  const pages = [];
  for (const side of SIDES) {
    for (const band of BANDS) {
      pages.push(createPage(side, band));
    }
  }
  return pages;
}

module.exports = { createBestOpeningsByRatingBandPages, BANDS, SIDES, bandSlug };
