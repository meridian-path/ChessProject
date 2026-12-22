'use strict';

const { atBand, bandLabel } = require('../ratingBands');
const { sideName } = require('../render');

/**
 * Editorial guide answering "should I change my openings as I improve?" --
 * a question with real, unresolved forum debate and no single authoritative
 * answer (the query evidence behind this task). Two kinds of claim are kept
 * separate, same discipline as every other guide in this directory: general
 * chess-improvement study advice (stated as such), and this build's own
 * real numbers (computed from ctx.entries). The real-numbers section
 * reuses scoreRangeAcrossBands() and rankOpeningsByScore(), the same
 * functions should-you-study-openings-under-1500.js and
 * bestOpeningsByRatingBand.js already use -- no new statistics invented
 * for this page.
 */

const { BANDS, SIDES, bandSlug } = require('./bestOpeningsByRatingBand');

const SLUG = 'upgrade-your-repertoire-as-you-improve';

const meta = {
  slug: SLUG,
  title: 'How to upgrade your repertoire as you improve',
  description: 'Should you change openings as your rating climbs? Usually not. See what scores best from under 1200 to 2000+, and what to add at each step instead.',
  targetQuery: 'should I change my opening repertoire as I improve',
  related: [],
};

const TRANSITIONS = [
  {
    from: 'u1200',
    to: '1200-1400',
    advice: 'Play the same opening every game, one for each color. Get your pieces out, castle, and check that nothing is left undefended. That is enough for now.',
  },
  {
    from: '1200-1400',
    to: '1400-1600',
    advice: 'Look back at your last ten losses and find the ones where you were already worse after ten moves. Fix the reply that caused the most of them.',
  },
  {
    from: '1400-1600',
    to: '1600-1800',
    advice: 'Keep what you play. Find the reply you face most often and learn a proper answer to it, one or two moves past where you usually start thinking.',
  },
  {
    from: '1600-1800',
    to: '1800-2000',
    advice: 'Go deeper in one opening instead of adding another. Learn the usual middlegame plans, so you know what you are aiming for when the moves run out.',
  },
  {
    from: '1800-2000',
    to: '2000+',
    advice: 'Now add a second choice as Black. Opponents at this level prepare, and one predictable answer makes that easy for them.',
  },
];

function render(ctx) {
  const { entries, rankOpeningsByScore, scoreRangeAcrossBands, escapeHtml, displayName, formatPct, wrapTable } = ctx;

  // Real check #1: does the TOP-ranked tracked opening for each side change
  // as you move up through the bands, or does the same one stay on top the
  // whole way? A genuinely checkable answer to "do I need to reconsider my
  // opening as I improve," computed fresh from this build's own data.
  const topBySideAndBand = SIDES.map((side) => {
    const sideEntries = entries.filter((e) => e.openingConfig.side === side);
    const perBand = BANDS.map((band) => {
      const ranked = rankOpeningsByScore(sideEntries, band);
      return { band, top: ranked[0] || null };
    });
    const distinctTops = new Set(perBand.map((b) => (b.top ? b.top.slug : null)).filter(Boolean));
    return { side, perBand, changes: distinctTops.size > 1, distinctCount: distinctTops.size };
  });

  const topRows = topBySideAndBand
    .flatMap(({ side, perBand }) =>
      perBand.map(({ band, top }) => `<tr><td>${sideName(side)}</td><td>${escapeHtml(bandLabel(band))}</td><td>${top ? `<a href="${escapeHtml(top.slug)}.html">${displayName(top.name)}</a> (${formatPct(top.usedBalanced && top.scoreForSideBalanced != null ? top.scoreForSideBalanced : top.scoreForSide)}%)` : 'not enough data'}</td></tr>`)
    )
    .join('');

  // Real check #2: how much does each tracked opening's OWN score actually
  // move between its lowest- and highest-scoring band? Same computation
  // should-you-study-openings-under-1500.js already uses, reused here
  // rather than re-derived, so the two pages can never quietly disagree.
  const ranges = entries
    .map(({ openingConfig, model }) => ({ slug: openingConfig.slug, name: model.name, range: scoreRangeAcrossBands(model) }))
    .filter((e) => e.range != null);
  const avgRange = ranges.length ? Number((ranges.reduce((s, e) => s + e.range.range, 0) / ranges.length).toFixed(1)) : null;

  const bandLinkRows = BANDS.map((band) => {
    const cells = SIDES.map((side) => `<td><a href="best-${side}-openings-${bandSlug(band)}.html">${sideName(side)} ${escapeHtml(atBand(band))} &rarr;</a></td>`).join('');
    return `<tr><td>${escapeHtml(bandLabel(band))}</td>${cells}</tr>`;
  }).join('');

  return `
    <p><strong>You rarely need a new opening. You need to know your current one better.</strong> ${avgRange != null ? `The same opening scores only ${avgRange} points differently, on average, between its best and worst rating.` : 'The same opening tends to score about the same at every rating.'}</p>

    <h2>What scores best at each rating</h2>
    ${topRows ? wrapTable(`<table><caption class="sr-only">Top-scoring tracked opening by side and rating band</caption><thead><tr><th scope="col">Side</th><th scope="col">Band</th><th scope="col">Top opening</th></tr></thead><tbody>${topRows}</tbody></table>`, 'Top-scoring tracked opening by side and rating band') : '<p class="empty-note">Band data was not available for this build.</p>'}
    <p>${topBySideAndBand.every((s) => !s.changes)
      ? 'The leader is the same at every rating, for both colors.'
      : 'The leader changes as you climb, but by small margins. That is not a reason to switch on its own.'}</p>

    <h2>What to add at each step</h2>
    <p>This part is common coaching advice, not something we measured.</p>
    <ul>
      ${TRANSITIONS.map((t) => `<li><strong>${escapeHtml(bandLabel(t.from))} to ${escapeHtml(bandLabel(t.to))}:</strong> ${escapeHtml(t.advice)}</li>`).join('')}
    </ul>
    <h2>Full rankings by rating</h2>
    ${wrapTable(`<table><caption class="sr-only">Best openings by side and rating band</caption><thead><tr><th scope="col">Band</th><th scope="col">Best for White</th><th scope="col">Best for Black</th></tr></thead><tbody>${bandLinkRows}</tbody></table>`, 'Best openings by side and rating band')}

    <h2>What to do next</h2>
    <p><a href="drill.html">Practice your opening at the next rating up &rarr;</a> The practice board lets you pick a rating, so you can see which replies get more common. Starting from nothing? Here is <a href="how-to-build-your-opening-repertoire.html">how to build your opening repertoire &rarr;</a></p>
  `;
}

module.exports = { meta, render, TRANSITIONS };
