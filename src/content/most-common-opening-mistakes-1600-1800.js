'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');
const { OPENINGS } = require('../openings');

const { weakestRepliesHtml } = require('./weakestReplies');

// This page predates ./mostCommonOpeningMistakesByBand.js's 3-sibling
// factory (every other rating) and stays its own file rather than
// folding into that factory -- it was the original, is still this site's
// DEFAULT_BAND, and its own targetQuery/description wording differs slightly
// from the generated siblings'. See that factory's own header comment for
// why the siblings only became buildable once findCommonMistakes() was
// generalized to run against every already-fetched band, not just this one.
const SLUG = 'most-common-opening-mistakes-1600-1800';
const { OTHER_BANDS, mistakesPageSlug } = require('./mostCommonOpeningMistakesByBand');

const meta = {
  slug: SLUG,
  title: 'The most common opening mistakes at 1600-1800',
  description: `The popular opening moves that score worst at 1600-1800, counted from Lichess games in ${OPENINGS.length} openings.`,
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
          }%.`
        : '';
      return `<li class="callout">In the <a href="${escapeHtml(m.slug)}.html">${displayName(m.name)}</a>, <strong>${escapeHtml(m.san)}</strong> is played in ${formatPct(m.playedPct)}% of games ${escapeHtml(atBand(m.defaultBand))} but scores only ${formatPct(m.score)}% for ${sideName(m.opponentColor)}.${follow}</li>`;
    })
    .join('');

  return `
    <p>${all.length === 0
        ? 'Some popular opening moves do worse than others at 1600-1800. The list is based on who won, so an engine might disagree with some of it.'
        : 'A move is on this list if plenty of people play it at 1600-1800 and it scores clearly worse than the other moves. The list is based on who won, so an engine might disagree with some of it.'}</p>

    ${all.length === 0
      ? weakestRepliesHtml(ctx, '1600-1800')
      : `<h2>Worst-scoring first</h2><ul class="callout-list">${items}</ul>`}

    <p>A win counts as 1 and a draw as half. A move that scores 45% doesn&rsquo;t lose by force, so keep playing it if you know what you&rsquo;re doing. If you&rsquo;ve been playing one of these out of habit, you can <a href="drill.html">learn a better reply on the practice board</a>.</p>
    <p>Other ratings: ${OTHER_BANDS.map((b) => `<a href="${mistakesPageSlug(b)}.html">Mistakes ${escapeHtml(atBand(b))}</a>`).join(' &middot; ')}.</p>
  `;
}

module.exports = { meta, render };
