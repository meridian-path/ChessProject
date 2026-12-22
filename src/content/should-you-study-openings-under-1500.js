'use strict';

const { bandLabel } = require('../ratingBands');

const SLUG = 'should-you-study-openings-under-1500';

const meta = {
  slug: SLUG,
  title: 'Should you study openings under 1500?',
  description: 'A little, yes: one opening for each color, then tactics. See how much the same opening changes in score from under 1200 to 2000+ on Lichess.',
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
    <p><strong>A little, yes.</strong> Learn one opening for each color well enough to reach a normal middlegame, then spend the rest of your time on tactics and endgames, which decide most games below 1500.</p>

    <h2>Does the opening matter less at lower ratings?</h2>
    <p>${avgRange != null ? `Not by much. The same opening scores only <strong>${formatPct(avgRange)} points</strong> differently, on average, between its best and worst rating. An opening that works at 1500 will usually still work at 2000.` : 'The same opening tends to score about the same at every rating we follow.'} Here is each one:</p>
    ${rows ? wrapTable(`<table><caption class="sr-only">Score range across rating bands, by opening</caption><thead><tr><th scope="col">Opening</th><th scope="col">Scores worst</th><th scope="col">Scores best</th><th scope="col">Range</th></tr></thead><tbody>${rows}</tbody></table>`, 'Score range across rating bands, by opening') : '<p class="empty-note">Not enough band data was available in this build to compute a range.</p>'}

    <p>These numbers show how openings score, not how fast you improve by studying them.</p>

    <h2>What to do next</h2>
    <p>Choose from the <a href="best-chess-openings-for-beginners.html">best chess openings for beginners &rarr;</a> and <a href="drill.html">practice the first few moves from the board &rarr;</a> That is enough opening work until your tactics stop costing you games.</p>
  `;
}

module.exports = { meta, render };
