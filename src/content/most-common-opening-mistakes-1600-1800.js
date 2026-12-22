'use strict';

const { sideName } = require('../render');

const { weakestRepliesHtml } = require('./weakestReplies');

// This page predates ./mostCommonOpeningMistakesByBand.js's 3-sibling
// factory (1400-1600/1800-2000/2000+) and stays its own file rather than
// folding into that factory -- it was the original, is still this site's
// DEFAULT_BAND, and its own targetQuery/description wording differs slightly
// from the generated siblings'. See that factory's own header comment for
// why the siblings only became buildable once findCommonMistakes() was
// generalized to run against every already-fetched band, not just this one.
const SLUG = 'most-common-opening-mistakes-1600-1800';
const { mistakesPageSlug } = require('./mostCommonOpeningMistakesByBand');

const meta = {
  slug: SLUG,
  title: 'The most common opening mistakes at 1600-1800',
  description: "The popular opening moves that score worst at 1600-1800, from real Lichess games in 12 openings.",
  targetQuery: 'most common opening mistakes club level',
  related: [],
};

function render(ctx) {
  const { entries, aggregateMistakesAcrossOpenings, escapeHtml, displayName, formatPct } = ctx;
  const all = aggregateMistakesAcrossOpenings(entries);

  const items = all
    .slice(0, 10)
    .map((m) => {
      const follow = m.punishingReply
        ? ` The most common answer, <strong>${escapeHtml(m.punishingReply.san)}</strong>, scores ${
            m.punishingReply.winPct != null ? formatPct(m.punishingReply.winPct + m.punishingReply.drawPct / 2) : '?'
          }% for the side punishing it.`
        : '';
      return `<li class="callout">In the <a href="${escapeHtml(m.slug)}.html">${displayName(m.name)}</a>, <strong>${escapeHtml(m.san)}</strong> is played in ${formatPct(m.playedPct)}% of games at ${escapeHtml(m.defaultBand)} but scores only ${formatPct(m.score)}% for ${sideName(m.opponentColor)}.${follow}</li>`;
    })
    .join('');

  return `
    <p>${all.length === 0
        ? 'Some popular opening moves earn less than others. These come from real results at 1600-1800, not from an engine.'
        : 'These are moves people play all the time at 1600-1800 that score badly for them. They come from real results, not an engine: a move is only here if players at this rating keep losing points with it.'}</p>

    ${all.length === 0
      ? weakestRepliesHtml(ctx, '1600-1800')
      : `<h2>Worst-scoring first</h2><ul class="callout-list">${items}</ul>`}

    <h2>How to read the score</h2>
    <p>A win counts as 1 and a draw as half, so 50% means breaking even. A move at 45% is not losing by force. It just earns less than its share at this rating.</p>

    <h2>What to do next</h2>
    <p>If one of these is your move, <a href="drill.html">practice the opening from the board &rarr;</a> Other ratings: <a href="${mistakesPageSlug('1400-1600')}.html">Mistakes at 1400-1600</a> &middot; <a href="${mistakesPageSlug('1800-2000')}.html">Mistakes at 1800-2000</a> &middot; <a href="${mistakesPageSlug('2000+')}.html">Mistakes at 2000+</a>.</p>
  `;
}

module.exports = { meta, render };
