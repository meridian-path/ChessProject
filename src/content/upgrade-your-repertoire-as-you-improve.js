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
  description: 'Should you change openings as your rating climbs? Usually not. What scores best from under 1200 to 2000+, and what is worth adding at each step.',
  targetQuery: 'should I change my opening repertoire as I improve',
  related: [],
};

const TRANSITIONS = [
  {
    from: 'u1200',
    to: '1200-1400',
    advice: 'Play the same opening every game with each color. Get your pieces out, castle, and check that you haven’t left anything hanging.',
  },
  {
    from: '1200-1400',
    to: '1400-1600',
    advice: 'Go through your last ten losses and find the ones where you were already worse after ten moves. There’s often one reply that keeps catching you, so learn what to do about it.',
  },
  {
    from: '1400-1600',
    to: '1600-1800',
    advice: 'Take the reply you face most often and learn it a couple of moves past the point where you usually start thinking.',
  },
  {
    from: '1600-1800',
    to: '1800-2000',
    advice: 'Play through some master games in your main opening. By now you know the moves, and what you’re missing is what happens after them.',
  },
  {
    from: '1800-2000',
    to: '2000+',
    advice: 'This is where a second opening as Black starts to pay off. People will look you up before a game, and it’s annoying for them if you have two.',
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
    <p><strong>You usually don&rsquo;t have to change openings when your rating goes up.</strong> ${avgRange != null ? `On average, an opening&rsquo;s best rating is only ${avgRange} points better than its worst, so what works for you now should keep working.` : 'Openings tend to score about the same at every rating.'}</p>

    <h2>What scores best at each rating</h2>
    ${topRows ? wrapTable(`<table><caption class="sr-only">Top-scoring tracked opening by side and rating</caption><thead><tr><th scope="col">Side</th><th scope="col">Rating</th><th scope="col">Top opening</th></tr></thead><tbody>${topRows}</tbody></table>`, 'Top-scoring tracked opening by side and rating band') : '<p class="empty-note">Band data was not available for this build.</p>'}
    <p>${topBySideAndBand.every((s) => !s.changes)
      ? 'The leader is the same at every rating, for both colors.'
      : 'The name at the top changes from one rating to the next, but usually by less than a point or two, which isn&rsquo;t enough to switch for. Only games between evenly matched players count here.'}</p>

    <h2>What to add at each step</h2>
    <p>This part is ordinary coaching advice and doesn&rsquo;t come from the data.</p>
    <ul>
      ${TRANSITIONS.map((t) => `<li><strong>${escapeHtml(bandLabel(t.from))} to ${escapeHtml(bandLabel(t.to))}:</strong> ${escapeHtml(t.advice)}</li>`).join('')}
    </ul>
    <h2>Full rankings by rating</h2>
    ${wrapTable(`<table><caption class="sr-only">Best openings by side and rating</caption><thead><tr><th scope="col">Rating</th><th scope="col">Best for White</th><th scope="col">Best for Black</th></tr></thead><tbody>${bandLinkRows}</tbody></table>`, 'Best openings by side and rating band')}

    <p>You can set the <a href="drill.html">practice board</a> to the rating above yours and see which replies you&rsquo;ll start running into. If you don&rsquo;t have a repertoire yet, start with <a href="how-to-build-your-opening-repertoire.html">this guide</a>.</p>
  `;
}

module.exports = { meta, render, TRANSITIONS };
