'use strict';

/**
 * Every page that ranks or pits openings against each other, built from one
 * table (winRates.js): the full ranking, the tier list, the daily five, the
 * traps, the gambits, the three speeds, the head-to-heads and the small charts
 * other sites can embed. Pure: returns file contents and writes nothing.
 */

const { buildWinRates, winRatesCsv } = require('./winRates');
const { buildDailyPuzzles } = require('./dailyPuzzles');
const { MATCHUPS, matchupFile } = require('./matchups');
const { OPENINGS_FILE, CSV_FILE, renderOpeningsPage } = require('./renderOpenings');
const { TIER_LIST_FILE, TIER_MAKER_FILE, renderTierListPage } = require('./renderTierList');
const { renderTierMakerPage } = require('./renderTierMaker');
const { DAILY_FILE, renderDailyPage } = require('./renderDaily');
const { TRAPS_FILE, TRAP_QUIZ_FILE, renderTrapsPage, renderTrapQuizPage } = require('./renderTraps');
const { renderMatchupPage } = require('./renderMatchup');
const { embedFile, renderEmbedPage } = require('./renderEmbed');
const { buildSpeedRates } = require('./speedRates');
const { SPEEDS_FILE, SPEEDS_GUIDE, renderSpeedsPage } = require('./renderSpeeds');
const { countGambits } = require('./gambits');
const { GAMBITS_FILE, GAMBITS_GUIDE, renderGambitsPage } = require('./renderGambits');

function buildRankedPages({ entries, families = [], totals = {}, nav, legalLinks, ecoIndexLink = null, dataDate, drillPages = {}, traps = [], freePieces = [], aggregates = null }) {
  const winRates = buildWinRates({ entries, families, totals });
  const bySlug = new Map(winRates.rows.map((r) => [r.slug, r]));
  const shared = { nav, legalLinks, dataDate };
  const daily = buildDailyPuzzles({ hrefs: new Map(winRates.rows.map((r) => [r.name, r.href])) });
  const speeds = aggregates ? buildSpeedRates(winRates, aggregates) : null;
  const gambits = aggregates ? countGambits(aggregates) : null;
  const pages = [
    { file: OPENINGS_FILE, slug: 'openings-hub', html: renderOpeningsPage({ ...shared, winRates, ecoIndexLink }) },
    { file: TIER_LIST_FILE, slug: 'chess-opening-tier-list', html: renderTierListPage({ ...shared, winRates, drillPages }) },
    { file: TIER_MAKER_FILE, slug: 'chess-opening-tier-list-maker', html: renderTierMakerPage({ ...shared, winRates }) },
    { file: DAILY_FILE, slug: 'daily', html: renderDailyPage({ ...shared, totalDays: daily.totalDays }) },
    { file: SPEEDS_FILE, slug: SPEEDS_GUIDE.slug, html: renderSpeedsPage({ ...shared, speeds }) },
    ...(gambits ? [{ file: GAMBITS_FILE, slug: GAMBITS_GUIDE.slug, html: renderGambitsPage({ ...shared, gambits }) }] : []),
    ...(traps.length > 0 ? [
      { file: TRAPS_FILE, slug: 'chess-opening-traps', html: renderTrapsPage({ ...shared, traps, free: freePieces }) },
      { file: TRAP_QUIZ_FILE, slug: 'chess-opening-trap-quiz', html: renderTrapQuizPage({ ...shared, traps }) },
    ] : []),
    ...MATCHUPS.filter((m) => bySlug.has(m.a) && bySlug.has(m.b)).map((m) => ({
      file: matchupFile(m), slug: m.slug, html: renderMatchupPage({ ...shared, matchup: m, a: bySlug.get(m.a), b: bySlug.get(m.b), drillPages }),
    })),
  ];
  const files = [
    { file: CSV_FILE, text: winRatesCsv(winRates) },
    ...daily.files,
    ...winRates.rows.filter((r) => r.full).map((r) => ({ file: embedFile(r.slug), text: renderEmbedPage(r) })),
  ];
  // The two of these that read like guides are listed with them.
  const guides = [SPEEDS_GUIDE, ...(gambits ? [GAMBITS_GUIDE] : [])];
  return { winRates, pages, files, guides };
}

module.exports = { buildRankedPages };
