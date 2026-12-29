'use strict';

/**
 * Orchestrates the content-page build: fetch -> validate -> model -> render
 * -> write, for every opening page in src/openings.js's OPENINGS list plus
 * the openings hub (phase 1 scope; the list started at 10 and has since
 * grown -- see openings.js's own header comment).
 * Exports buildContentPages({fetchImpl}) so the
 * whole pipeline is testable with a fake fetch and fixture data, mirroring
 * buildStatic.js's own fetchImpl-injection convention -- no live network
 * calls happen anywhere except when the real build is actually run.
 */

const fs = require('fs');
const path = require('path');

const { OPENINGS, assertOpeningsWellFormed } = require('./openings');
const { START_BOARD, applyUciMoves } = require('./chessPosition');
const { spriteDefsHtml, renderBoardDiagram } = require('./boardSvg');
const { RATING_BANDS, DEFAULT_SPEEDS } = require('./processRepertoire');
const { fetchExplorerMoves } = require('./fetchOpeningExplorer');
const { fetchMoves, AGGREGATES_DIR, aggregatesAvailable, actualPoolSpeeds, poolDisclosure } = require('./explorerSource');
const { loadAggregates } = require('./aggregateSource');
const { countTraps, countMissed } = require('./openingTraps');
const { replyShares, reachText, reachTableHtml } = require('./openingReach');
const { positionReader } = require('./buildDrillDecks');
const { bestOpenings, withThe } = require('./winRates');
const { slugifyFamilyName, variationPagesForOpening } = require('./ecoFamilies');
const {
  buildOpeningModel,
  findCommonMistakes,
  opponentOf,
  aggregateMistakesAcrossOpenings,
  scoreRangeAcrossBands,
} = require('./processOpenings');
const {
  CONTENT_LEGAL_LINKS,
  renderOpeningPage,
  renderArticlePage,
  renderGuidesHub,
  renderFaqPage,
  renderBoard,
  formatSanLine,
  formatGamesAbbrev,
  lichessAnalysisUrl,
  lichessOpeningUrl,
} = require('./renderContent');
const { escapeHtml, displayName, formatPct, wrapTable } = require('./render');
const { atBand } = require('./ratingBands');
const { buildRankedPages } = require('./rankedPages');
const { reportOpenings } = require('./reportOpenings');
const { BUILD_DATE, longDate, setPlayedDates, gamesFromText } = require('./site');
const { publishedDateFor } = require('./content/publishedDates');

// Editorial guides (phase 2). Each module exports {meta, render(ctx)} -- see
// any file under src/content/ for the shared contract. This is a FIXED list,
// deliberately shorter than the original 8-article plan: two candidate
// topics -- "what 1200-rated players actually play" and "Italian Game
// traps" -- were dropped here because the data this build actually has
// (per-position band/reply stats for 10 fixed lines) doesn't support the
// first without inventing move-popularity data this site doesn't fetch, and
// the second would require asserting named-trap chess analysis ("this loses
// a piece") without every claim being either site-data-backed or sourced to
// an authoritative external reference, which needs a level of chess-domain
// verification this build isn't equipped to do responsibly. The remaining
// guides are all built entirely from ctx.entries (this build's own
// already-fetched opening data) -- no hand-typed statistics. The repertoire
// how-to guide and the opening-principles-by-win-rate guide were both added
// later (2026-08) under the same contract.
const { createBestOpeningsByRatingBandPages } = require('./content/bestOpeningsByRatingBand');
const { createOpeningMistakesByBandPages } = require('./content/mostCommonOpeningMistakesByBand');

const GUIDES = [
  require('./content/how-to-beat-the-london-system'),
  require('./content/best-chess-openings-for-beginners'),
  require('./content/sicilian-vs-french-vs-caro-kann'),
  require('./content/most-common-opening-mistakes-1600-1800'),
  require('./content/should-you-study-openings-under-1500'),
  require('./content/scandinavian-defense-at-club-level'),
  require('./content/how-to-build-your-opening-repertoire'),
  require('./content/opening-principles-by-win-rate'),
  require('./content/aggressive-vs-positional-openings'),
  require('./content/upgrade-your-repertoire-as-you-improve'),
  require('./content/rapid-chess-opening-prep'),
  require('./content/how-many-chess-openings-should-you-learn'),
  // 8 rating-banded "best White/Black openings" pages, one factory module
  // producing all 8 -- see that file's own header comment for why.
  ...createBestOpeningsByRatingBandPages(),
  // 3 rating-banded "most common opening mistakes" pages parallel to the
  // original 1600-1800 page above -- see that factory's own header comment
  // for why this only became buildable now.
  ...createOpeningMistakesByBandPages(),
];

const DEFAULT_BAND = '1600-1800';
const OUT_DIR = path.join(__dirname, '..', 'dist');

function repertoireFileName(band, color) {
  const safeBand = band.replace(/[^\w-]/g, '');
  return `repertoire-${safeBand}-${color}.html`;
}

/**
 * Site-relative link into the collapsed repertoire.html (spec WS-3.2
 * section 2.2) for a given band+color -- band/color travel in the URL
 * FRAGMENT, never a query string (that section's reasoning: fragments are
 * never sent to the server, are ignored for canonicalization, and cannot
 * create an indexable duplicate URL). Used wherever this build used to link
 * to one of the 8 now-collapsed repertoireFileName() files.
 */
function repertoireFragmentUrl(band, color) {
  return `repertoire.html#band=${encodeURIComponent(band)}&color=${encodeURIComponent(color)}`;
}

/**
 * Walks an opening's defining line ply-by-ply, validating at each step that
 * the configured SAN/UCI actually appears among the API's candidate moves
 * for that position (spec section 1.2's "move-order validation" -- the
 * guard against publishing a wrong move order without needing a chess
 * engine). The final call in the chain plays the FULL line and its response
 * is returned as the position data for `ratings`/`speeds`, so this single
 * walk both validates the line AND fetches the default band's data.
 *
 * @throws if a configured ply never appears among the API's candidates,
 *   even after retrying with a larger `moves` window AND (once aggregate
 *   data is in play) a live-Explorer retry of that one position -- see the
 *   "known-gap" fallback below.
 */
async function fetchLineWithValidation({ slug, line, ratings, speeds, fetchImpl, movesPerRequest = 12, band, familySlug, aggregatesDir = AGGREGATES_DIR }) {
  let response = null;
  for (let i = 0; i < line.length; i += 1) {
    const playSoFar = line.slice(0, i).map((p) => p.uci);
    response = await fetchMoves({ play: playSoFar, band, ratings, speeds, moves: movesPerRequest, familySlug, anyFamily: true, fetchImpl, dir: aggregatesDir });
    let found = (response.moves || []).some((m) => m.uci === line[i].uci);
    if (!found) {
      response = await fetchMoves({ play: playSoFar, band, ratings, speeds, moves: 15, familySlug, anyFamily: true, fetchImpl, dir: aggregatesDir });
      found = (response.moves || []).some((m) => m.uci === line[i].uci);
    }
    if (!found) {
      // KNOWN GAP (disclosed in buildRepertoire.js's own header comment,
      // "whoever wires real aggregate data into this function... must
      // resolve this"): the dump's per-family shards are sampled per
      // FAMILY, not per shared ancestor position, so a position several
      // openings pass through in common (e.g. "e4 e5 Nf3 Nc6", the shared
      // start of Italian/Ruy Lopez/Scotch) can be present in one family's
      // shard and absent from a sibling's, even though root.json's own
      // ply<=3 coverage doesn't reach it either (the 2026-08-15 shard-size
      // fix shrank that from ply<=6). That is a genuine ingest-sampling gap,
      // not a wrong configured move order, so before concluding the line in
      // openings.js is wrong, retry this ONE lookup against the live
      // Explorer API -- the same fallback every position had before this
      // migration. Every position the aggregate DOES cover (the large
      // majority) still costs zero live calls; this only spends one live
      // call on the specific positions the current sample doesn't have.
      const liveResponse = await fetchExplorerMoves({ play: playSoFar, ratings, speeds, moves: 15, fetchImpl });
      const foundLive = (liveResponse.moves || []).some((m) => m.uci === line[i].uci);
      if (foundLive) {
        response = liveResponse;
        found = true;
      }
    }
    if (!found) {
      const apiMoves = (response.moves || []).map((m) => `${m.san}/${m.uci}`).join(', ') || '(no candidate moves returned)';
      throw new Error(
        `openings.js: ${slug} ply ${i} expects ${line[i].san}/${line[i].uci}, API says: ${apiMoves}`
      );
    }
  }
  // Final call: the full line played, which is also the position we need
  // stats for. Requests recentGames too (spec 1.3b) -- same call, no extra
  // cost on the live-API fallback path. NOTE: once aggregate data is
  // present, recentGames comes back empty -- the dump aggregate stores
  // position/move COUNTS only, never individual game records, so there is
  // no per-game "recent games in this line" data to serve once this build
  // is sourced from data/aggregates. processOpenings.js's buildOpeningModel
  // already degrades this gracefully (Array.isArray(defaultResp.recentGames)
  // is false -> [] -> renderGamesTable's existing "No games available for
  // this section yet." empty state, never a crash or an empty <table>) --
  // disclosed here rather than silently, since it is a real, visible content
  // change once WS-3 B2's live ingest lands, not a bug in this migration.
  const fullPlay = line.map((p) => p.uci);
  response = await fetchMoves({
    play: fullPlay, band, ratings, speeds, moves: movesPerRequest, recentGames: 4, familySlug, anyFamily: true, fetchImpl, dir: aggregatesDir,
  });
  return response;
}

/**
 * Fetches everything one opening page needs: the default band (with
 * move-order validation), the other 3 bands, the masters database (model
 * games), and -- if a common mistake is found -- the follow-up position
 * showing the featured side's most common punishing reply.
 */
async function fetchOpeningData(openingConfig, { fetchImpl, aggregatesDir = AGGREGATES_DIR }) {
  const defaultRatings = RATING_BANDS[DEFAULT_BAND];
  const bandResponses = {};
  // root.json only goes to ply 3, so longer lines, and the positions after
  // each reply that the mistake check needs, come from a family shard. The
  // name gives the likeliest one, derived the SAME way
  // src/ingest/familyLookup.js derives it at ingest time. Some openings have
  // no shard under their own name (the King's Gambit is filed as Accepted
  // and Declined), so every call below also passes anyFamily.
  const familySlug = slugifyFamilyName(openingConfig.name);

  bandResponses[DEFAULT_BAND] = await fetchLineWithValidation({
    slug: openingConfig.slug,
    line: openingConfig.line,
    ratings: defaultRatings,
    speeds: DEFAULT_SPEEDS,
    band: DEFAULT_BAND,
    familySlug,
    fetchImpl,
    aggregatesDir,
  });

  // aggregateSource.js's explorerShapedResponse() always returns
  // opening: null (the dump aggregate carries no per-position ECO/name
  // metadata) -- this cross-check is a no-op once sourced from aggregates,
  // same graceful degradation as recentGames above. openingConfig.ecoHint
  // is hand-verified already, and this was only ever a build-time warning,
  // never a build failure, so losing it is a disclosed limitation, not a
  // functional regression.
  const apiOpening = bandResponses[DEFAULT_BAND].opening;
  if (apiOpening && apiOpening.eco && apiOpening.eco !== openingConfig.ecoHint) {
    // eslint-disable-next-line no-console
    console.warn(
      `buildContent: ${openingConfig.slug} ecoHint is ${openingConfig.ecoHint} but the API reports ${apiOpening.eco} -- using the API's value on the page.`
    );
  }

  const fullPlay = openingConfig.line.map((p) => p.uci);
  for (const band of Object.keys(RATING_BANDS)) {
    if (band === DEFAULT_BAND) continue;
    bandResponses[band] = await fetchMoves({
      play: fullPlay, band, ratings: RATING_BANDS[band], speeds: DEFAULT_SPEEDS, moves: 12, familySlug, anyFamily: true, fetchImpl, dir: aggregatesDir,
    });
  }

  // The masters database call STAYS on the live Explorer API, unmigrated --
  // spec section 1.8's decision (i): a genuinely different dataset (real GM
  // games) this pipeline has no equivalent for.
  // This is the one narrow, named exception to "zero live API calls",
  // documented on methodology.html (WS-3 B4).
  const mastersResponse = await fetchExplorerMoves({
    play: fullPlay, database: 'masters', moves: 8, topGames: 5, fetchImpl,
  });

  const opponentColor = opponentOf(openingConfig.side);
  const mistakes = findCommonMistakes(bandResponses[DEFAULT_BAND], opponentColor);
  let mistakeFollowUpResponse = null;
  if (mistakes.length > 0) {
    mistakeFollowUpResponse = await fetchMoves({
      play: [...fullPlay, mistakes[0].uci],
      band: DEFAULT_BAND,
      ratings: defaultRatings,
      speeds: DEFAULT_SPEEDS,
      moves: 8,
      familySlug,
      anyFamily: true,
      fetchImpl,
      dir: aggregatesDir,
    });
  }

  return { bandResponses, mastersResponse, mistakeFollowUpResponse };
}

/** 3 sibling openings: the ones openings.js names, else same side first, then any others -- never padded with irrelevant pages (spec 1.8). */
function pickRelated(openingConfig, allEntries) {
  const others = allEntries.filter((e) => e.openingConfig.slug !== openingConfig.slug);
  const named = (openingConfig.related || []).map((slug) => others.find((e) => e.openingConfig.slug === slug)).filter(Boolean);
  const sameSide = others.filter((e) => e.openingConfig.side === openingConfig.side);
  const rest = others.filter((e) => e.openingConfig.side !== openingConfig.side);
  return [...new Set([...named, ...sameSide, ...rest])].slice(0, 3);
}

function extractTitle(html) {
  const match = html.match(/<title>([\s\S]*?)<\/title>/);
  return match ? match[1] : null;
}

function extractDescription(html) {
  const match = html.match(/<meta name="description" content="([\s\S]*?)">/);
  return match ? match[1] : null;
}

// Re-exported (see module.exports below) for src/buildEcoPages.js (Phase
// 7d), which needs the exact same title/description extraction --
// duplicating a regex two call sites disagree on is worse than sharing it.

/**
 * The 70/160-char caps below are an SEO guideline about how many visible
 * characters a search result shows -- they must be measured against the
 * decoded text a reader would actually see, not the escaped HTML
 * render.js's escapeHtml() writes into <title>/meta content (e.g. an
 * apostrophe becomes the 5-character &#39;). Decodes only the fixed, small
 * set of entities escapeHtml() actually produces -- same precedent as
 * src/structuredData.js's stripHtmlToText(), not a general-purpose decoder.
 */
function decodeEscapedTextLength(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").length;
}

/**
 * Fails the build loudly (spec section 1.9) on a duplicate title, a
 * duplicate meta description, a missing title, or an over-length title
 * (>70 chars, spec 2.2) or description (>160 chars, spec 2.2) -- a half-built
 * dist/ that silently ships bad SEO metadata is worse than a failed build.
 */
function assertPageMetadata(written) {
  const seenTitles = new Map();
  const seenDescriptions = new Map();
  for (const page of written) {
    if (!page.title) {
      throw new Error(`buildContent: ${page.file} has no <title>`);
    }
    const titleLength = decodeEscapedTextLength(page.title);
    if (titleLength > 70) {
      throw new Error(`buildContent: ${page.file}'s title is ${titleLength} chars, over the 70 cap: "${page.title}"`);
    }
    if (seenTitles.has(page.title)) {
      throw new Error(`buildContent: duplicate title between ${seenTitles.get(page.title)} and ${page.file}: "${page.title}"`);
    }
    seenTitles.set(page.title, page.file);

    if (page.description) {
      const descriptionLength = decodeEscapedTextLength(page.description);
      if (descriptionLength > 160) {
        throw new Error(`buildContent: ${page.file}'s meta description is ${descriptionLength} chars, over the 160 cap`);
      }
      if (seenDescriptions.has(page.description)) {
        throw new Error(`buildContent: duplicate meta description between ${seenDescriptions.get(page.description)} and ${page.file}`);
      }
      seenDescriptions.set(page.description, page.file);
    }
  }
}

/**
 * @param {object} opts
 * @param {Function} [opts.fetchImpl] injectable fetch, default global fetch
 * @param {string} [opts.outDir] where to write the generated files
 * @param {object} [opts.nav] nav object passed to renderHeader -- only the
 *   pages that exist yet should be keys here (phase 2: repertoire, openings, guides, faq, player)
 * @param {Object<string,string>} [opts.drillPages] maps an opening slug to
 *   its drill page filename (single-opening drill pilot). An opening whose
 *   slug isn't a key here renders with no drill CTA -- unchanged output.
 * @param {{href:string, familyCount:number, lineCount:number}} [opts.ecoIndexLink]
 *   Phase 7d: passed on to the ranking page (src/renderOpenings.js) -- optional, defaults to
 *   nothing so a caller that predates Phase 7d is unaffected.
 * @param {Array} [opts.familyIndex] ecoFamilies.buildFamilyIndex() output. When
 *   given, each opening page links to its own "all variations" page(s).
 * @param {Array} [opts.familyStats] buildEcoPages()'s per-family results, so
 *   the ranking covers every opening with enough games, not only these 12.
 * @param {Object<string,{white,draws,black}>} [opts.bandTotals] every game at
 *   each rating: the average an opening is measured against, and the whole its
 *   popularity is a share of.
 * @param {string} [opts.aggregatesDir] see src/explorerSource.js's `dir` param.
 * @returns {Promise<{written: Array<{file, html, slug, title, description}>, extraFiles: string[]}>}
 */
async function buildContentPages({
  fetchImpl = fetch,
  outDir = OUT_DIR,
  nav = { home: '/', repertoire: 'repertoire.html', openings: 'openings.html', guides: 'guides.html', faq: 'chess-opening-faq.html', player: 'player.html' },
  drillPages = {},
  ecoIndexLink = null,
  familyIndex = [],
  familyStats = [],
  bandTotals = {},
  aggregatesDir = AGGREGATES_DIR,
} = {}) {
  assertOpeningsWellFormed();
  fs.mkdirSync(outDir, { recursive: true });

  // Same branch buildStatic.js's methodologyManifest already uses for
  // renderMethodologyPage, applied here so renderOpeningPage's data-source
  // pool label (subtitle + footer) can never claim a pool this build didn't
  // actually use -- see renderOpeningPage's `manifest` param doc comment.
  // Reads `aggregatesDir` (this function's own param, so a test fixture
  // directory is honored the same way fetchOpeningData already honors it
  // below), not the hardcoded top-level AGGREGATES_DIR.
  const aggregates = aggregatesAvailable(aggregatesDir) ? loadAggregates({ dir: aggregatesDir }) : null;
  const manifest = aggregates && aggregates.manifest;
  setPlayedDates(manifest && manifest.observedGameDateRange);

  const entries = [];
  for (const openingConfig of OPENINGS) {
    const { bandResponses, mastersResponse, mistakeFollowUpResponse } = await fetchOpeningData(openingConfig, { fetchImpl, aggregatesDir });
    const model = buildOpeningModel({
      openingConfig, bandResponses, mastersResponse, mistakeFollowUpResponse, defaultBand: DEFAULT_BAND,
    });
    entries.push({ openingConfig, model });
  }

  // Links into the collapsed repertoire.html (spec WS-3.2 section 2.2),
  // replacing the old direct links to one of the 8 now-stubbed
  // repertoire-<band>-<color>.html files -- a real visitor should never
  // have to bounce through a redirect stub when this build already knows
  // the canonical destination.
  const repertoireLinks = { white: repertoireFragmentUrl(DEFAULT_BAND, 'white'), black: repertoireFragmentUrl(DEFAULT_BAND, 'black') };

  // The London and the King's Indian are setups. The line in our list is only
  // the most common way in.
  const LOOSE = ['london-system', 'kings-indian-defense'];
  const reachOf = ({ slug, line, side }) => (aggregates
    ? reachText({ line, side, shares: replyShares(aggregates, line, side), band: DEFAULT_BAND, loose: LOOSE.includes(slug) })
    : '');

  const written = [];
  for (const entry of entries) {
    const related = pickRelated(entry.openingConfig, entries).map((r) => ({
      label: r.model.name,
      href: `${r.openingConfig.slug}.html`,
    }));
    const drillFile = drillPages[entry.openingConfig.slug] || null;
    const variationPages = variationPagesForOpening(entry.openingConfig.name, familyIndex);
    const html = renderOpeningPage({ model: entry.model, openingConfig: entry.openingConfig, nav, related, repertoireLinks, drillFile, againstFile: drillPages[`vs-${entry.openingConfig.slug}`] || null, manifest, variationPages, bandTotals, reach: reachOf(entry.openingConfig) });
    const file = `${entry.openingConfig.slug}.html`;
    fs.writeFileSync(path.join(outDir, file), html, 'utf8');
    written.push({ file, html, slug: entry.openingConfig.slug, title: extractTitle(html), description: extractDescription(html) });
  }

  // The ranking, the tier list, the daily five and the head-to-heads, all
  // from one table of results (src/rankedPages.js).
  const dataDate = manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : BUILD_DATE;
  const ranked = buildRankedPages({ entries, families: familyStats, totals: bandTotals, nav, legalLinks: CONTENT_LEGAL_LINKS, ecoIndexLink, dataDate, drillPages, traps: aggregates ? countTraps(aggregates) : [], freePieces: aggregates ? countMissed(aggregates) : [], aggregates });
  for (const { file, html, slug } of ranked.pages) {
    fs.writeFileSync(path.join(outDir, file), html, 'utf8');
    written.push({ file, html, slug, title: extractTitle(html), description: extractDescription(html) });
  }
  for (const { file, text } of ranked.files) {
    fs.mkdirSync(path.dirname(path.join(outDir, file)), { recursive: true });
    fs.writeFileSync(path.join(outDir, file), text, 'utf8');
  }

  // Phase 2: guides (editorial articles) + guides hub + FAQ. Built from the
  // SAME `entries` this build already fetched for the opening pages -- no
  // extra Explorer requests, no hand-typed statistics (spec 1.6's "ground
  // this in actual research, not assumption", applied to the numbers
  // themselves, not just topic selection).
  const { written: guideWritten, summaries: guideSummaries } = buildGuidePages(entries, { nav, outDir, aggregatesDir, winRates: ranked.winRates, drillPages, look: aggregates ? positionReader(aggregates) : null, aggregates });
  written.push(...guideWritten);

  const guidesHubEntry = buildGuidesHubPage([...guideSummaries, ...ranked.guides], { nav, outDir, dataDate: manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : null });
  written.push(guidesHubEntry);

  const faqEntry = buildFaqPageFile(entries, { nav, outDir, manifest, winRates: ranked.winRates });
  written.push(faqEntry);

  assertPageMetadata(written);

  return { written, entries, extraFiles: ranked.files.map((f) => f.file), winRates: ranked.winRates, reportRows: reportOpenings({ winRates: ranked.winRates, aggregates, drillPages }) };
}

/**
 * Renders and writes every entry in GUIDES (src/content/*.js), passing each
 * one a ctx object built from this build's own already-computed opening
 * data plus the shared render/format helpers those modules need -- content
 * modules never require() renderContent.js themselves (would risk a
 * circular require; renderContent.js doesn't depend on buildContent.js
 * either way, but the ctx-injection keeps the direction one-way and the
 * modules trivially testable with a hand-built ctx).
 *
 * `winRates` is openings.html's own table: a guide that names a best opening
 * takes it from there (winRates.js's bestOpenings), never from `entries`.
 * `look` reads any position in the counted games and is null without them.
 */
function buildGuidePages(entries, { nav, outDir, aggregatesDir = AGGREGATES_DIR, winRates = null, drillPages = {}, look = null, aggregates = null }) {
  // Same real, build-time pool figure src/buildPack.js/renderPackPages.js
  // already disclose on the Repertoire Packs product -- so a guide that
  // discusses time controls can state which speed pool(s) this exact
  // build's own numbers came from, never a hand-typed guess (see
  // src/explorerSource.js's actualPoolSpeeds()/poolDisclosure() doc).
  const poolSpeeds = actualPoolSpeeds(aggregatesDir);
  const manifest = aggregatesAvailable(aggregatesDir) ? loadAggregates({ dir: aggregatesDir }).manifest : null;
  const dataDate = manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : null;
  const ctx = {
    entries,
    winRates,
    drillPages,
    look,
    reachTable: aggregates ? reachTableHtml(aggregates) : '',
    dataDate,
    aggregateMistakesAcrossOpenings,
    scoreRangeAcrossBands,
    formatSanLine,
    formatGamesAbbrev,
    lichessAnalysisUrl,
    lichessOpeningUrl,
    escapeHtml,
    displayName,
    formatPct,
    wrapTable,
    poolSpeeds,
    poolDisclosure,
    // Site-audit fix ("zero board diagrams in a chess article"): the same
    // board-building primitives renderOpeningPage's own "The position"
    // figure already uses (see this file's buildOpeningModel call site),
    // so a guide can show a real, rendered position instead of prose-only
    // move lists. A guide using these must also set meta.hasBoard:true so
    // renderArticlePage's footer carries the required piece attribution.
    // renderBoard is the single-board convenience wrapper (own doc comment:
    // "a page with more than one board must call spriteDefsHtml() itself,
    // once"); spriteDefsHtml/renderBoardDiagram are the two pieces a guide
    // with MORE than one board diagram needs instead.
    renderBoard,
    spriteDefsHtml,
    renderBoardDiagram,
    START_BOARD,
    applyUciMoves,
  };

  const written = [];
  const summaries = [];
  for (const guide of GUIDES) {
    const related = (guide.meta.related || [])
      .map((slug) => entries.find((e) => e.openingConfig.slug === slug))
      .filter(Boolean)
      .map((e) => ({ label: e.model.name, href: `${e.openingConfig.slug}.html` }));
    const bodyHtml = guide.render(ctx);
    // Site-audit fix ("index reads templated"): a guide module MAY export
    // describeResult(ctx) to compute its real description from this
    // build's own data (a concrete top-opening/worst-mistake fact) instead
    // of the static meta.description every guide still carries as its
    // fallback -- see bestOpeningsByRatingBand.js/mostCommonOpeningMistakesByBand.js's
    // own describeResult() for the two factories this actually applies to.
    // Every hand-authored guide's own description was already distinct
    // (the audit's own finding was scoped to just the 12 factory-generated
    // pages), so this is additive and changes nothing for them.
    const description = typeof guide.describeResult === 'function' ? guide.describeResult(ctx) : guide.meta.description;
    const meta = { ...guide.meta, description, datePublished: publishedDateFor(guide.meta.slug) || BUILD_DATE };
    const headHtml = typeof guide.renderHead === 'function' ? guide.renderHead(ctx) : '';
    const html = renderArticlePage({ meta, bodyHtml, headHtml, nav, related, hasBoard: guide.meta.hasBoard === true, dataDate });
    const file = `${guide.meta.slug}.html`;
    fs.writeFileSync(path.join(outDir, file), html, 'utf8');
    written.push({ file, html, slug: guide.meta.slug, title: extractTitle(html), description: extractDescription(html) });
    summaries.push({ slug: guide.meta.slug, title: guide.meta.title, description });
  }
  return { written, summaries };
}

function buildGuidesHubPage(summaries, { nav, outDir, dataDate = null }) {
  const html = renderGuidesHub(summaries, { nav, dataDate });
  fs.writeFileSync(path.join(outDir, 'guides.html'), html, 'utf8');
  return { file: 'guides.html', html, slug: 'guides-hub', title: extractTitle(html), description: extractDescription(html) };
}

/**
 * The 12 FAQ questions from spec section 1.5, answered where possible from
 * this build's own `entries` data (never a fabricated statistic) and
 * otherwise as plain, honest prose -- e.g. "how is this site funded" states
 * the real current answer (voluntary support links, no ads yet) rather than
 * a generic placeholder.
 *
 * @param {object} [opts]
 * @param {object|null} [opts.manifest] same branch buildContentPages already
 *   computes for renderOpeningPage's pool label (see that call site's own
 *   comment) -- passed through here so the "which games is this data from"
 *   FAQ answer can never claim a pool this build didn't actually use. Was
 *   previously hardcoded to "blitz and rapid" regardless of which path this
 *   build took, and also silently dropped bullet from its excluded-pools
 *   list -- the same bug class as the opening-page subtitle/footer this
 *   file's own callers already fixed.
 */
function buildFaqEntries(entries, { manifest = null, winRates = null } = {}) {
  const topBeginner = winRates ? bestOpenings(winRates, 'u1200', 'white').best : null;
  const dataDate = manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : BUILD_DATE;

  return [
    {
      question: 'What is a chess opening?',
      answerHtml: `<p>It&rsquo;s the first part of the game, when both sides get their pieces out. The common ways of doing it have names, like the Italian Game or the Sicilian. There are full pages here for <a href="openings.html">${entries.length} of the best known</a>.</p>`,
    },
    {
      question: 'Do I need to memorize openings to improve?',
      answerHtml: `<p>Not much, below about 1500. Know one opening for White and an answer to 1.e4 and to 1.d4 well enough to get a normal position, and put the rest of your time into tactics and endgames. The guide on <a href="should-you-study-openings-under-1500.html">studying openings under 1500</a> goes into more detail.</p>`,
    },
    {
      question: 'What is the best first move for beginners?',
      answerHtml: topBeginner
        ? `<p>1.e4 or 1.d4, and it doesn&rsquo;t matter which. If you want to go by results, <a href="${escapeHtml(topBeginner.href)}">${displayName(withThe(topBeginner.name))}</a> does best for White ${atBand('u1200')}, and it starts with 1.${topBeginner.line[0].san}. The <a href="best-chess-openings-for-beginners.html">beginners&rsquo; page</a> has more to choose from, for both colors.</p>`
        : `<p>1.e4 or 1.d4, and it doesn&rsquo;t matter which. There&rsquo;s a <a href="best-chess-openings-for-beginners.html">ranking of openings for beginners</a>.</p>`,
    },
    {
      question: 'What does ECO mean?',
      answerHtml: `<p>Encyclopaedia of Chess Openings. It gives every opening a code, such as C50 for the Italian Game, which helps because the names vary from book to book. They&rsquo;re all in the <a href="eco-openings.html">opening encyclopedia</a> on this site.</p>`,
    },
    {
      question: 'Which openings score best at my rating?',
      answerHtml: `<p>It depends on the rating. Set yours at the top of the <a href="openings.html">win rate table</a> and it will sort them for you.</p>`,
    },
    {
      question: 'Why do win rates change with rating?',
      answerHtml: `<p>The opponents are different. A gambit that wins quickly at 1000 may just lose a pawn at 1900, because people have learned how to answer it. The <a href="most-common-opening-mistakes-1600-1800.html">pages on common mistakes</a> show what goes wrong at each level.</p>`,
    },
    {
      question: 'What is a "system" opening, like the London System?',
      answerHtml: `<p>An opening where you put your pieces on the same squares nearly every game. You save a lot of study time and give up a little of White&rsquo;s advantage. The <a href="london-system.html">London</a> is the best-known one, and there&rsquo;s a page on <a href="how-to-beat-the-london-system.html">playing against it</a>.</p>`,
    },
    {
      question: 'How many openings should I learn?',
      answerHtml: `<p>Three will do: something for White, something against 1.e4 and something against 1.d4. The <a href="how-many-chess-openings-should-you-learn.html">guide</a> explains when it&rsquo;s worth adding another.</p>`,
    },
    {
      question: "What's the difference between the Lichess database and the masters database?",
      answerHtml: `<p>The Lichess database has everyone&rsquo;s games, so it can be split by rating. The masters database is much smaller and only has over-the-board games by strong players. The model games on the opening pages come from there.</p>`,
    },
    {
      question: 'Are these stats from blitz or classical games?',
      answerHtml: manifest
        ? `<p>Blitz, nearly everywhere. I leave out bullet, rapid and classical so that the pages can be compared with each other. The pages about <a href="opening-strategy-by-time-control.html">speeds</a>, traps, gambits and variations are the exceptions, and they say so. The <a href="methodology.html">methodology page</a> has the details.</p>`
        : `<p>Blitz and rapid games from the Lichess database. Classical and bullet games are not included, because most ratings have too few of them to give a reliable percentage.</p>`,
    },
    {
      question: 'How often is the data updated?',
      answerHtml: `<p>Every few months. ${gamesFromText(dataDate).replace(/^From/, 'The current numbers come from').replace(/^Counted/, 'The current numbers were counted')}.</p>`,
    },
    {
      question: 'How is this site funded?',
      answerHtml: `<p>Ads and donations. The tools are free and you don&rsquo;t need an account. The <a href="privacy.html">privacy policy</a> explains what the ads do.</p>`,
    },
  ];
}

function buildFaqPageFile(entries, { nav, outDir, manifest = null, winRates = null }) {
  const faqs = buildFaqEntries(entries, { manifest, winRates });
  const html = renderFaqPage({ faqs, nav, dataDate: manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : null });
  fs.writeFileSync(path.join(outDir, 'chess-opening-faq.html'), html, 'utf8');
  return { file: 'chess-opening-faq.html', html, slug: 'faq', title: extractTitle(html), description: extractDescription(html) };
}

module.exports = {
  buildContentPages,
  fetchOpeningData,
  fetchLineWithValidation,
  repertoireFileName,
  DEFAULT_BAND,
  pickRelated,
  assertPageMetadata,
  buildGuidePages,
  buildGuidesHubPage,
  buildFaqEntries,
  buildFaqPageFile,
  GUIDES,
  extractTitle,
  extractDescription,
};
