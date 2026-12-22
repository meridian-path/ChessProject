'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');

/**
 * What a "most common mistakes" guide shows when no move passes
 * processOpenings.js's strict mistake test, which is most of the time: each
 * opening's lowest-scoring popular reply, said to be exactly that. These
 * pages used to say only that no mistakes were found.
 *
 * @param {object} ctx the guide render context.
 * @param {string} band
 * @returns {string}
 */
function weakestRepliesHtml({ entries, escapeHtml, displayName, formatPct, wrapTable }, band) {
  const rows = entries
    .map(({ openingConfig, model }) => ({ openingConfig, model, weak: (model.weakestReplyByBand || {})[band] }))
    .filter((e) => e.weak)
    .sort((a, b) => a.weak.score - b.weak.score)
    .map(({ openingConfig, model, weak }) => `<tr><td><a href="${escapeHtml(openingConfig.slug)}.html">${displayName(model.name)}</a></td><td>${sideName(model.opponentColor)}</td><td><strong>${escapeHtml(weak.san)}</strong></td><td>${formatPct(weak.playedPct)}%</td><td>${formatPct(weak.score)}%</td><td>${weak.games.toLocaleString()}</td></tr>`)
    .join('');
  if (!rows) return `<p class="empty-note">There are not enough games ${escapeHtml(atBand(band))} to compare replies yet.</p>`;
  const label = `Lowest-scoring popular reply to each opening ${atBand(band)}`;
  return `<h2>The popular replies that score lowest</h2>
      <p>No single move ${escapeHtml(atBand(band))} is a proven mistake once luck is ruled out. These are the closest: the reply that does worst against each opening, among those played at least 5% of the time.</p>
      ${wrapTable(`<table><caption class="sr-only">${escapeHtml(label)}</caption><thead><tr><th scope="col">Against</th><th scope="col">Played by</th><th scope="col">Move</th><th scope="col">Played</th><th scope="col">Score</th><th scope="col">Games</th></tr></thead><tbody>${rows}</tbody></table>`, label)}`;
}

module.exports = { weakestRepliesHtml };
