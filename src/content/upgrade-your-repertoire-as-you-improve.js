'use strict';

const { atBand, bandLabel } = require('../ratingBands');
const { sideName } = require('../render');
const { bestOpenings } = require('../winRates');

/**
 * Editorial guide answering "should I change my openings as I improve?" --
 * a question with real, unresolved forum debate and no single authoritative
 * answer (the query evidence behind this task). Two kinds of claim are kept
 * separate, same discipline as every other guide in this directory: general
 * chess-improvement study advice (stated as such), and this build's own
 * real numbers. The best opening at each rating is openings.html's own
 * (winRates.js's bestOpenings), and the spread across ratings is the
 * scoreRangeAcrossBands() that should-you-study-openings-under-1500.js uses.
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
  const { entries, winRates = null, scoreRangeAcrossBands, escapeHtml, displayName, formatPct, wrapTable } = ctx;

  // Real check #1: does the best opening for each color change on the way up,
  // and how often is the next one too close to it to call?
  const bests = SIDES.flatMap((side) => BANDS.map((band) => ({ side, band, ...(winRates ? bestOpenings(winRates, band, side) : { best: null, close: [] }) })));
  const ranked = bests.filter((b) => b.best);
  const changes = SIDES.some((side) => new Set(ranked.filter((b) => b.side === side).map((b) => b.best)).size > 1);
  const tight = ranked.filter((b) => b.close.length > 0).length;
  const topCell = (side, band) => {
    const { best } = bests.find((b) => b.side === side && b.band === band);
    return best ? `<td><a href="${escapeHtml(best.href)}">${displayName(best.name)}</a> (${formatPct(best.bands[band].score)}%)</td>` : '<td>not enough data</td>';
  };
  const topRows = BANDS.map((band) => `<tr><td>${escapeHtml(bandLabel(band))}</td>${SIDES.map((side) => topCell(side, band)).join('')}</tr>`).join('');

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
    ${wrapTable(`<table><caption class="sr-only">Best scoring opening for each color at each rating</caption><thead><tr><th scope="col">Rating</th><th scope="col">For White</th><th scope="col">For Black</th></tr></thead><tbody>${topRows}</tbody></table>`, 'Best scoring opening for each color at each rating')}
    <p>${changes
      ? 'The name at the top changes on the way up.'
      : 'The name at the top never changes.'}${tight > 0 ? ` In ${tight === ranked.length ? 'every one of these' : `${tight} of these ${ranked.length}`} cases the next one down is too close to call, so a new name isn&rsquo;t a reason to switch.` : ''} The numbers are scores, which count a draw as half a win.</p>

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
