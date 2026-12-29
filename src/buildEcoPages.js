'use strict';

/**
 * Orchestrates the T1 family hub + T2 ECO volume/browse index build:
 * fetch (main-line-only, 4-band Explorer stats for the ~64 T1 families) and
 * look up every named line in the counted games (src/lineResults.js) ->
 * model -> render -> write, mirroring src/buildContent.js's own
 * fetchImpl-injection convention -- no live network call happens anywhere
 * except when the real build is actually run, and every test in
 * test/buildEcoPages.test.js supplies a fake fetchImpl.
 *
 * Explorer request budget: exactly 4 requests per T1 family (one per
 * processRepertoire.js RATING_BANDS key), issued strictly one at a time via
 * the same fetchImpl chain buildStatic.js already wraps with politeFetch's
 * 429/retry-after handling and explorerCache.js's on-disk cache -- never
 * parallelized, per Lichess's own "only make one request at a time" rule
 * (see fetchOpeningExplorer.js's header comment). ~64 families x 6 bands =
 * ~384 requests total.
 */

const fs = require('fs');
const path = require('path');

const { buildEcoDataset } = require('./ecoData');
const { buildFamilyIndex, t1Families, familyHubFilename } = require('./ecoFamilies');
const { withThe } = require('./withThe');
const { FAMILY_STRATEGY, VOLUME_STRATEGY, assertFamilyStrategyComplete } = require('./ecoFamilyStrategy');
const { buildFamilyBandStats } = require('./processEcoFamilies');
const { RATING_BANDS, DEFAULT_SPEEDS } = require('./processRepertoire');
const { fetchMoves, AGGREGATES_DIR, aggregatesAvailable, countedOn } = require('./explorerSource');
const { loadAggregates } = require('./aggregateSource');
const { indexPositions, countLines, hasEnoughResults } = require('./lineResults');
const { OPENINGS } = require('./openings');
const {
  VOLUME_LABELS,
  ecoVolumeFilename,
  ecoIndexPageFilename,
  renderFamilyHubPage,
  renderEcoVolumeIndexPage,
  renderEcoIndexPage,
} = require('./renderEcoPages');
const { assertPageMetadata, extractTitle, extractDescription } = require('./buildContent');

const OUT_DIR = path.join(__dirname, '..', 'dist');

// How many pages the all-families browse index is split across. One: with two,
// half the family hubs were linked only from page 2, which search engines had
// not crawled, so nothing they had crawled led to those hubs. The pagination
// code stays, in case the family count ever outgrows a single table.
const ECO_INDEX_PAGE_COUNT = 1;

/**
 * Fetches one family's main-line 4-band stats, one request at a time (see
 * this module's header comment). `moves: 0` -- callers here only need the
 * position's own win/draws/black totals, never its candidate-move list.
 *
 * `familySlug` is REQUIRED once aggregate data is present: a T1 family's
 * main line frequently runs well past root.json's ply<=ROOT_MAX_PLY coverage
 * (3 as of the 2026-08-15 shard-size fix, src/ingest/aggregate.js -- unlike
 * buildRepertoire.js's shallow walk), so the position almost always needs
 * the family shard, not just root.
 */
async function fetchFamilyBandResponses(mainLine, { fetchImpl, familySlug, aggregatesDir = AGGREGATES_DIR }) {
  const fullPlay = mainLine.plies.map((p) => p.uci);
  const bandResponses = {};
  for (const band of Object.keys(RATING_BANDS)) {
    // eslint-disable-next-line no-await-in-loop -- intentionally serial, see header comment
    bandResponses[band] = await fetchMoves({
      play: fullPlay, band, ratings: RATING_BANDS[band], speeds: DEFAULT_SPEEDS, moves: 0, familySlug, fetchImpl, dir: aggregatesDir,
    });
  }
  return bandResponses;
}

/**
 * A T1 family's matching T0 deep-dive page, when one exists by exact name
 * match against src/openings.js's curated 10 -- e.g. the "Sicilian Defense"
 * T1 hub cross-links to the existing sicilian-defense.html T0 page. `null`
 * for the 56 T1 families with no T0 counterpart (never a fabricated link).
 */
function findT0CrossLink(familyEntry) {
  const match = OPENINGS.find((o) => o.name === familyEntry.family);
  return match ? { label: match.name, href: `${match.slug}.html` } : null;
}

/** The Queen's Gambit page, for its Accepted and Declined: the full page of the opening whose name this family's starts with. */
function findParentLink(familyEntry) {
  const match = OPENINGS.find((o) => familyEntry.family.startsWith(`${o.name} `));
  return match ? { label: match.name, href: `${match.slug}.html` } : null;
}

/**
 * The link to practice this family, or to practice against it when that's the
 * only deck. `drillPages` maps an opening's slug to its page.
 */
function findDrillCrossLink(familyEntry, drillPages) {
  const match = OPENINGS.find((o) => o.name === familyEntry.family);
  const slug = match ? match.slug : familyEntry.slug;
  const href = drillPages[slug] || drillPages[`vs-${slug}`];
  const verb = drillPages[slug] ? 'Practice' : 'Practice against';
  return href ? { label: `${verb} ${withThe(familyEntry.family)}`, href, note: 'Play it on the board against the moves people use at your rating.' } : null;
}

/**
 * ecoFamilies.js's sideForLine() heuristic (color of the family's own main
 * line's last ply) matches openings.js's hand-picked `side` for every T0
 * family EXCEPT King's Indian Defense -- verified against the real data:
 * that family's canonical root row (E61) ends one ply past the Black move
 * that traditionally defines it. Rather than let that known exception
 * mislabel this family's own T0-overlapping page, prefer openings.js's own
 * `side` whenever a T0 cross-link exists (a human already made that call
 * for these 8 families); fall back to the heuristic for the other 56,
 * where no ground truth exists to defer to.
 */
function resolveMainLineSide(familyEntry) {
  const match = OPENINGS.find((o) => o.name === familyEntry.family);
  return match ? match.side : familyEntry.mainLineSide;
}

/**
 * Whose opening a variations page is about. A defense is Black's and a game,
 * opening, attack or system is White's, whatever move the main line happens
 * to stop on: the Old Indian Defense is filed under 2. c4. Anything else goes
 * by resolveMainLineSide(). The ranking on openings.html leaves those few
 * families out (src/winRates.js), so familyStats keeps the plain answer.
 */
function pageSide(familyEntry) {
  const [name] = familyEntry.family.split(',');
  if (/ (Defense|Countergambit)$/.test(name)) return 'black';
  if (/ (Game|Opening|Attack|System)$/.test(name)) return 'white';
  return resolveMainLineSide(familyEntry);
}

/**
 * Search engines get a page when it can answer something: either the main
 * line has a percentage at one rating or more, or enough of its named lines
 * have results of their own. Without counted games only the first can hold.
 */
function worthIndexing(bandStats, results) {
  return bandStats.bands.some((b) => b.enoughData) || (results !== null && hasEnoughResults(results));
}

/** Up to 3 sibling T1 families: same primary ECO volume first, then any others. */
function pickRelatedFamilies(familyEntry, t1List) {
  const others = t1List.filter((f) => f.slug !== familyEntry.slug);
  const primaryVolume = familyEntry.mainLine.eco[0];
  const sameVolume = others.filter((f) => f.mainLine.eco[0] === primaryVolume);
  const rest = others.filter((f) => f.mainLine.eco[0] !== primaryVolume);
  return [...sameVolume, ...rest]
    .slice(0, 3)
    .map((f) => ({ label: f.family, href: familyHubFilename(f.slug), note: `${f.lineCount} named lines, ECO ${f.ecoCodes[0]}` }));
}

/**
 * The one variation name that accounts for a strict majority of a code+family's own
 * lines, or null when no single variation dominates (several distinct variations split
 * the lines roughly evenly, or most rows are bare family-root lines with no variation at
 * all) -- never invents a name, only surfaces one the vendored data itself already backs
 * with real majority support. Threshold verified against the audit's own worked examples:
 * B90 Najdorf (12/15), B33 Lasker-Pelikan (10/11), B22 Alapin (9/15), B23 Closed (6/11),
 * B70 Dragon (3/3) all clear >50%; B20's own plurality (Wing Gambit, 8/27) does not, and
 * B20 genuinely has no one common name, so it correctly falls back to family-only.
 */
function dominantVariation(familyLines) {
  const counts = new Map();
  for (const line of familyLines) {
    if (!line.variation) continue;
    counts.set(line.variation, (counts.get(line.variation) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [variation, count] of counts) {
    if (count > bestCount) {
      best = variation;
      bestCount = count;
    }
  }
  return bestCount > familyLines.length / 2 ? best : null;
}

/**
 * Groups one ECO volume's lines by exact code (not family -- a single code
 * can carry more than one distinct family, e.g. A00 alone covers 21
 * differently-named "uncommon openings" families), for the T2 volume index
 * table. Each row's `names` links to a family's T1 hub only when that
 * family actually has one (>= ecoFamilies.MIN_T1_LINES lines) -- otherwise
 * plain text, never a link to a page that doesn't exist. Each name also
 * carries `variation`, the code's own dominant named variation within that
 * family (see dominantVariation() above), so codes that share one family
 * (e.g. 80 Sicilian codes in Volume B) still read as distinct rows instead
 * of 80 repeats of "Sicilian Defense".
 *
 * @param {Array} lines buildEcoDataset().lines
 * @param {string} volume 'A'..'E'
 * @param {Array} familyIndex ecoFamilies.buildFamilyIndex() output (all 149)
 */
function buildVolumeCodeRows(lines, volume, familyIndex) {
  const familyByName = new Map(familyIndex.map((f) => [f.family, f]));
  const byCode = new Map();
  for (const line of lines) {
    if (line.eco[0] !== volume) continue;
    if (!byCode.has(line.eco)) byCode.set(line.eco, []);
    byCode.get(line.eco).push(line);
  }
  return [...byCode.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([eco, codeLines]) => {
      const familyNames = [...new Set(codeLines.map((l) => l.family))];
      const names = familyNames.map((name) => {
        const fe = familyByName.get(name);
        const href = fe && fe.lineCount >= 8 ? familyHubFilename(fe.slug) : null;
        const variation = dominantVariation(codeLines.filter((l) => l.family === name));
        return { name, href, variation };
      });
      return { eco, names, lineCount: codeLines.length };
    });
}

/**
 * @param {object} opts
 * @param {Function} [opts.fetchImpl] injectable fetch, default global fetch
 * @param {string} [opts.outDir] where to write the generated files
 * @param {object} opts.nav nav object passed to renderHeader
 * @param {string} [opts.aggregatesDir] see src/explorerSource.js's `dir` param.
 * @returns {Promise<{written: Array<{file,html,slug,title,description,noindex}>,
 *   familyIndex: Array, t1: Array, stats: object}>}
 */
async function buildEcoPages({ fetchImpl = fetch, outDir = OUT_DIR, nav, aggregatesDir = AGGREGATES_DIR, drillPages = {} } = {}) {
  fs.mkdirSync(outDir, { recursive: true });

  const dataset = buildEcoDataset();
  const familyIndex = buildFamilyIndex(dataset.lines);
  const t1 = t1Families(familyIndex);
  assertFamilyStrategyComplete(t1.map((f) => f.slug), Object.keys(VOLUME_LABELS));

  const written = [];
  const familyStats = [];
  const dataDate = countedOn(aggregatesDir);
  const aggregates = aggregatesAvailable(aggregatesDir) ? loadAggregates({ dir: aggregatesDir }) : null;
  const index = aggregates && indexPositions(aggregates);
  const sample = aggregates && { minGames: aggregates.manifest.minGames, maxPlies: aggregates.manifest.maxPlies };

  // --- T1: family hub pages ---------------------------------------------
  for (const familyEntry of t1) {
    const side = pageSide(familyEntry);
    // eslint-disable-next-line no-await-in-loop -- serial by design, see header comment
    const bandResponses = await fetchFamilyBandResponses(familyEntry.mainLine, { fetchImpl, familySlug: familyEntry.slug, aggregatesDir });
    const bandStats = buildFamilyBandStats({ side, bandResponses });
    const results = index && countLines(familyEntry, side, index);
    const noindex = !worthIndexing(bandStats, results);
    const html = renderFamilyHubPage({
      dataDate, familyEntry, bandStats, results, sample, nav, noindex,
      mainLineSide: side,
      t0CrossLink: findT0CrossLink(familyEntry),
      parentLink: findParentLink(familyEntry),
      drillCrossLink: findDrillCrossLink(familyEntry, drillPages),
      relatedFamilies: pickRelatedFamilies(familyEntry, t1),
      strategy: FAMILY_STRATEGY[familyEntry.slug],
    });
    const file = familyHubFilename(familyEntry.slug);
    fs.writeFileSync(path.join(outDir, file), html, 'utf8');
    written.push({ file, html, slug: familyEntry.slug, title: extractTitle(html), description: extractDescription(html), noindex });
    const statsSide = resolveMainLineSide(familyEntry);
    familyStats.push({ slug: familyEntry.slug, family: familyEntry.family, side: statsSide, eco: familyEntry.mainLine.eco, line: familyEntry.mainLine.plies, bands: buildFamilyBandStats({ side: statsSide, bandResponses }).bands, href: file });
  }

  // --- T2: ECO volume index pages (A-E) -----------------------------------
  for (const volume of Object.keys(VOLUME_LABELS)) {
    const codeRows = buildVolumeCodeRows(dataset.lines, volume, familyIndex);
    const html = renderEcoVolumeIndexPage({ volume, codeRows, nav, strategy: VOLUME_STRATEGY[volume] });
    const file = ecoVolumeFilename(volume);
    fs.writeFileSync(path.join(outDir, file), html, 'utf8');
    written.push({ file, html, slug: `eco-volume-${volume.toLowerCase()}`, title: extractTitle(html), description: extractDescription(html) });
  }

  // --- T2: paginated all-families browse index ----------------------------
  const stats = { totalFamilies: familyIndex.length, t1Count: t1.length, totalLines: dataset.stats.totalLines };
  const pageSize = Math.ceil(familyIndex.length / ECO_INDEX_PAGE_COUNT);
  const totalPages = Math.ceil(familyIndex.length / pageSize);
  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    const pageFamilies = familyIndex.slice((pageNum - 1) * pageSize, pageNum * pageSize);
    const html = renderEcoIndexPage({ pageFamilies, pageNum, totalPages, stats, nav });
    const file = ecoIndexPageFilename(pageNum);
    fs.writeFileSync(path.join(outDir, file), html, 'utf8');
    written.push({ file, html, slug: `eco-openings-page-${pageNum}`, title: extractTitle(html), description: extractDescription(html) });
  }

  assertPageMetadata(written);

  return { written, familyIndex, t1, stats, familyStats };
}

module.exports = {
  buildEcoPages,
  fetchFamilyBandResponses,
  findT0CrossLink,
  findParentLink,
  findDrillCrossLink,
  pageSide,
  worthIndexing,
  pickRelatedFamilies,
  buildVolumeCodeRows,
  dominantVariation,
  ECO_INDEX_PAGE_COUNT,
};
