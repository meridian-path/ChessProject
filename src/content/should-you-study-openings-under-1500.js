'use strict';

const { bandLabel } = require('../ratingBands');

const SLUG = 'should-you-study-openings-under-1500';

const meta = {
  slug: SLUG,
  title: 'Should you study openings under 1500?',
  description: 'A little, yes: three openings, then tactics. See how much the same opening changes in score from under 1200 to 2000+ on Lichess.',
  targetQuery: 'should you study openings under 1500',
  related: [],
};

function render(ctx) {
  const { entries, scoreRangeAcrossBands, escapeHtml, displayName, formatPct, wrapTable } = ctx;

  const withRange = entries
    .map(({ openingConfig, model }) => ({ slug: openingConfig.slug, name: model.name, side: model.side, range: scoreRangeAcrossBands(model) }))
    .filter((e) => e.range != null);

  const sorted = [...withRange].sort((a, b) => b.range.range - a.range.range);
  const avgRange = sorted.length
    ? sorted.reduce((s, e) => s + e.range.range, 0) / sorted.length
    : null;

  const rows = sorted
    .map(
      (e) => `<tr><td><a href="${escapeHtml(e.slug)}.html">${displayName(e.name)}</a></td><td>${bandLabel(e.range.minBand)} (${formatPct(e.range.minScore)}%)</td><td>${bandLabel(e.range.maxBand)} (${formatPct(e.range.maxScore)}%)</td><td>${e.range.range} pts</td></tr>`
    )
    .join('');

  return `
    <p><strong>A little, yes.</strong> Learn one opening for White and an answer to 1.e4 and to 1.d4, enough to get your pieces out and your king safe. After that, tactics and endgames will do more for your rating, because below 1500 most games are decided by somebody hanging a piece.</p>

    <h2>Will you have to relearn it later?</h2>
    <p>${avgRange != null ? `Probably not. On average an opening&rsquo;s best rating is only <strong>${formatPct(avgRange)} points</strong> better than its worst. If you learn one now, you won&rsquo;t have to replace it at 2000.` : 'The same opening tends to score about the same at every rating.'} The table has every opening with enough games to compare.</p>
    ${rows ? wrapTable(`<table><caption class="sr-only">Score range across ratings, by opening</caption><thead><tr><th scope="col">Opening</th><th scope="col">Scores worst</th><th scope="col">Scores best</th><th scope="col">Range</th></tr></thead><tbody>${rows}</tbody></table>`, 'Score range across rating bands, by opening') : '<p class="empty-note">Not enough band data was available in this build to compute a range.</p>'}

    <p>None of this tells you how fast you&rsquo;d improve by studying openings. I don&rsquo;t have data on that.</p>
    <p>If you still need to choose, there&rsquo;s a ranking of the <a href="best-chess-openings-for-beginners.html">best openings for beginners</a>, and you can <a href="drill.html">go over the first few moves on the practice board</a> in about ten minutes.</p>
  `;
}

module.exports = { meta, render };
