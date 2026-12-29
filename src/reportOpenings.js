'use strict';

/**
 * The openings the report page (src/browser/myOpenings.js) looks for in
 * someone's games: each one's moves, where to read about it and practice it,
 * how it scores and how often the other side goes along with it.
 */

const { FIRST_MOVES, BANDS } = require('./winRates');
const { replyShares } = require('./openingReach');

function reportOpenings({ winRates, aggregates = null, drillPages = {} }) {
  return winRates.rows.filter((r) => !FIRST_MOVES[r.name]).map((r) => ({
    slug: r.slug,
    name: r.name,
    side: r.side,
    line: r.line.map((m) => m.uci),
    href: r.href,
    deck: drillPages[r.slug] || null,
    against: drillPages[`vs-${r.slug}`] || null,
    score: Object.fromEntries(BANDS.map((b) => [b, r.bands[b].score])),
    shares: aggregates ? replyShares(aggregates, r.line, r.side) : {},
  }));
}

module.exports = { reportOpenings };
