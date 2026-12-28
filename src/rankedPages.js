'use strict';

/**
 * Every page that ranks or pits openings against each other, built from one
 * table (winRates.js): the full ranking, the tier list, the daily five, the
 * head-to-heads and the small charts other sites can embed. Pure: returns
 * file contents and writes nothing.
 */

const { buildWinRates, winRatesCsv, FIRST_MOVES, BANDS } = require('./winRates');
const { buildDailyPool } = require('./daily');
const { MATCHUPS, matchupFile } = require('./matchups');
const { OPENINGS_FILE, CSV_FILE, renderOpeningsPage } = require('./renderOpenings');
const { TIER_LIST_FILE, TIER_MAKER_FILE, renderTierListPage } = require('./renderTierList');
const { renderTierMakerPage } = require('./renderTierMaker');
const { DAILY_FILE, DAILY_DATA_FILE, renderDailyPage } = require('./renderDaily');
const { renderMatchupPage } = require('./renderMatchup');
const { embedFile, renderEmbedPage } = require('./renderEmbed');
const { scoreHalfWidth } = require('./winRates');

const MIN_REPLY_GAMES = 500;

/** The positions the daily five asks "which move scores higher?" about. */
function dailyPositions(entries) {
  return entries.map(({ openingConfig, model }) => ({
    name: model.name,
    href: `${openingConfig.slug}.html`,
    line: openingConfig.line.map((p) => p.uci),
    san: openingConfig.line.map((p) => p.san),
    side: model.opponentColor,
    band: model.defaultBand,
    replies: (model.topReplies || [])
      .filter((r) => r.games >= MIN_REPLY_GAMES)
      .map((r) => ({
        uci: r.uci,
        san: r.san,
        games: r.games,
        score: Number((r.winPct + r.drawPct / 2).toFixed(1)),
        half: scoreHalfWidth(r.winPct, r.drawPct, r.games),
      })),
  })).filter((p) => p.replies.length >= 2);
}

function buildRankedPages({ entries, families = [], totals = {}, nav, legalLinks, ecoIndexLink = null, dataDate, drillPages = {} }) {
  const winRates = buildWinRates({ entries, families, totals });
  const bySlug = new Map(winRates.rows.map((r) => [r.slug, r]));
  const shared = { nav, legalLinks, dataDate };
  const pool = buildDailyPool({ openings: winRates.rows.filter((r) => !FIRST_MOVES[r.name]), bands: BANDS, positions: dailyPositions(entries) });
  const pages = [
    { file: OPENINGS_FILE, slug: 'openings-hub', html: renderOpeningsPage({ ...shared, winRates, ecoIndexLink }) },
    { file: TIER_LIST_FILE, slug: 'chess-opening-tier-list', html: renderTierListPage({ ...shared, winRates, drillPages }) },
    { file: TIER_MAKER_FILE, slug: 'chess-opening-tier-list-maker', html: renderTierMakerPage({ ...shared, winRates }) },
    { file: DAILY_FILE, slug: 'daily', html: renderDailyPage(shared) },
    ...MATCHUPS.filter((m) => bySlug.has(m.a) && bySlug.has(m.b)).map((m) => ({
      file: matchupFile(m), slug: m.slug, html: renderMatchupPage({ ...shared, matchup: m, a: bySlug.get(m.a), b: bySlug.get(m.b) }),
    })),
  ];
  const files = [
    { file: CSV_FILE, text: winRatesCsv(winRates) },
    { file: DAILY_DATA_FILE, text: JSON.stringify(pool) },
    ...winRates.rows.filter((r) => r.full).map((r) => ({ file: embedFile(r.slug), text: renderEmbedPage(r) })),
  ];
  return { winRates, pages, files };
}

module.exports = { buildRankedPages, dailyPositions };
