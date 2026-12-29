'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { buildContentPages, fetchLineWithValidation, fetchOpeningData, pickRelated, GUIDES } = require('../src/buildContent');
const { findCommonMistakes } = require('../src/processOpenings');
const { walkPositions } = require('../src/ingest/positionWalk');
const { buildOpeningModel, rankOpeningsByScore } = require('../src/processOpenings');
const { renderOpeningPage, renderGuidesHub, formatGamesAbbrev } = require('../src/renderContent');
const { escapeHtml, displayName, formatPct, wrapTable } = require('../src/render');
const { MATCHUPS } = require('../src/matchups');
const { OPENINGS } = require('../src/openings');
const { RATING_BAND_KEYS } = require('../src/ratingBands');
const { makeSmartExplorerFetch, fakeResponse } = require('./helpers/fakeExplorer');

const FIXTURES = path.join(__dirname, 'fixtures');
const italianFixture = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'explorer-italian-1600.json'), 'utf8'));
const mastersItalianFixture = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'masters-italian.json'), 'utf8'));

// Unlike buildStatic.test.js's withTempDist (which intentionally exercises
// the real project dist/ dir), these tests use their own throwaway temp
// directory per test. node:test runs test *files* concurrently by default,
// and buildStatic.test.js already claims the real dist/ dir for its own
// backup/restore dance -- sharing it here would race the two files against
// each other and corrupt both. Passing outDir explicitly (buildContentPages
// accepts it) keeps this file fully isolated.
function withTempDist(fn) {
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-dist-'));
  return Promise.resolve()
    .then(() => fn(tmpDist))
    .finally(() => {
      fs.rmSync(tmpDist, { recursive: true, force: true });
    });
}

// buildContentPages() defaults aggregatesDir to the real data/aggregates/
// (see src/explorerSource.js's fetchMoves()) -- a call deliberately testing
// the "no aggregates on disk" fallback wording/behavior needs this to
// guarantee that fallback, not just an accident of a clean checkout. Always
// empty, never written to, so aggregatesAvailable() is guaranteed false.
const EMPTY_AGGREGATES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'buildContent-empty-aggregates-'));

test('buildContentPages writes one page per configured opening plus the openings hub, every guide, the guides hub, and the FAQ -- all with a unique title/description and one H1', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });

    // openings, the ranking, tier list, tier list maker and daily five, the head-to-heads, guides, guides hub, FAQ
    assert.equal(written.length, OPENINGS.length + 4 + MATCHUPS.length + GUIDES.length + 2);

    const titles = new Set();
    const descriptions = new Set();
    for (const page of written) {
      assert.ok(fs.existsSync(path.join(outDir, page.file)), `${page.file} should exist on disk`);
      const h1Matches = page.html.match(/<h1[ >]/g) || [];
      assert.equal(h1Matches.length, 1, `${page.file} should have exactly one H1`);
      assert.ok(page.title, `${page.file} should have a <title>`);
      assert.ok(!titles.has(page.title), `${page.file}'s title "${page.title}" must be unique`);
      titles.add(page.title);
      if (page.description) {
        assert.ok(page.description.length <= 160, `${page.file}'s meta description must be <=160 chars`);
        assert.ok(!descriptions.has(page.description), `${page.file}'s description must be unique`);
        descriptions.add(page.description);
      }
      assert.match(page.html, /<link rel="canonical" href="https:\/\/repertoire-builder\.com\//);
    }
  })
);

// Site-audit fix ("garbled description on the index"): the old wording
// ("replies to 1.e4 c-pawn/e-pawn alternatives") was word salad.
test('sicilian-vs-french-vs-caro-kann has a grammatical, non-garbled meta description', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });
    const page = written.find((p) => p.file === 'sicilian-vs-french-vs-caro-kann.html');
    assert.ok(page, 'expected the comparison guide to exist');
    assert.doesNotMatch(page.description, /c-pawn\/e-pawn alternatives/);
    assert.match(page.description, /^Sicilian, French or Caro-Kann\?/);
  })
);

// Site-audit fix ("index reads templated"): 12 of the 24 guide index cards
// used to be the identical sentence with only the band/side swapped. Each
// of the 8 best-openings-by-band pages must now name a real, data-driven
// fact (the actual top opening for that specific band/side), not just
// interpolate band/side into an otherwise-fixed template. This fixture's
// own smart-explorer data always has a real top opening per band/side, so
// this integration test can assert the rich path fires for real, end to
// end; the sibling mistakes-by-band factory's own describeResult() has the
// identical fallback shape but is exercised directly (see
// test/bestOpeningsByRatingBand.test.js) since this fixture's data never
// happens to produce a qualifying "common mistake" at any band, which is
// itself the fallback's own correct, honest behavior, not a bug.
test('the best-openings-by-band guides each carry a real, distinct top-opening fact in their own description, not just a band/side swap', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });

    const bestOpeningsPages = written.filter((p) => /^best-(white|black)-openings-/.test(p.file));
    assert.equal(bestOpeningsPages.length, RATING_BAND_KEYS.length * 2);
    for (const page of bestOpeningsPages) {
      assert.doesNotMatch(
        page.description,
        /^The (white|black)-side openings this site tracks, ranked by measured score at .+, with the sample size for every number shown\.$/,
        `${page.file}'s description must not be the old fixed template verbatim`
      );
      assert.match(page.description, /is best for (White|Black) (at|under) .+: it wins [\d.]+% and scores [\d.]+%/, `${page.file} should name a real top opening and score`);
    }
    // All of them must be genuinely distinct from each other (not just distinct
    // from the old template) -- assertPageMetadata's own global uniqueness
    // check already enforces this build-wide; re-asserted here scoped to
    // just this one page family so a future regression fails close to its
    // real cause.
    assert.equal(new Set(bestOpeningsPages.map((p) => p.description)).size, RATING_BAND_KEYS.length * 2);
  })
);

// Site-audit fix ("articles that admit they can't deliver their headline" +
// "zero board diagrams in a chess article"): the London System guide now
// renders a real board diagram of its own defining position, and the
// mistake section either shows a real flagged mistake or -- when there is
// none -- honestly retitles itself and shows the top-scoring reply on a
// real board instead of shipping the bare generator empty-state sentence
// under a heading that promised a mistake.
test('how-to-beat-the-london-system renders a real board diagram and never ships the bare empty-state sentence under "A mistake the data flags"', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });
    const page = written.find((p) => p.file === 'how-to-beat-the-london-system.html');
    assert.ok(page, 'expected the London System guide to exist');

    // A real rendered board (boardSvg.js's own .board wrapper), not zero
    // diagrams -- at least the defining-position figure at the top.
    assert.match(page.html, /<div class="board" role="img"/);

    // Piece attribution required whenever a page actually has a board
    // (renderContent.js's renderArticlePage hasBoard param).
    assert.match(page.html, /Cburnett chess set/);

    // Whichever branch this fixture's own data lands in: either a real
    // mistake list renders under the original heading, or the section is
    // honestly retitled and shows a second real board (the top-scoring
    // reply) plus real prose -- never the bare generator empty-state
    // sentence under a heading that promises a mistake.
    if (page.html.includes('<h2>A mistake the data flags</h2>')) {
      assert.match(page.html, /<h2>A mistake the data flags<\/h2>\s*<p>[^<]*<\/p>\s*<ul>/, 'a real mistake list must back this heading, not an empty-state note');
    } else {
      assert.match(page.html, /<h2>The position after 2\.\.\.[^<]+<\/h2>/);
      const boardCount = (page.html.match(/<div class="board" role="img"/g) || []).length;
      assert.equal(boardCount, 2, 'expected the London setup board plus the top-scoring-reply board');
      assert.match(page.html, /% of players choose it at /);
    }
  })
);

test('buildContentPages never writes the Lichess API token into any generated content page', () =>
  withTempDist(async (outDir) => {
    const previousToken = process.env.LICHESS_API_TOKEN;
    process.env.LICHESS_API_TOKEN = 'content-fixture-fake-token-do-not-leak-98765';
    try {
      const { fetchImpl } = makeSmartExplorerFetch();
      const { written } = await buildContentPages({ fetchImpl, outDir });
      for (const page of written) {
        assert.equal(page.html.includes('content-fixture-fake-token-do-not-leak-98765'), false, `${page.file} must not contain the token`);
      }
    } finally {
      if (previousToken === undefined) delete process.env.LICHESS_API_TOKEN;
      else process.env.LICHESS_API_TOKEN = previousToken;
    }
  })
);

test('buildContentPages fails loudly on a move-order mismatch instead of publishing wrong chess', () =>
  withTempDist(async (outDir) => {
    const badFetch = async () =>
      fakeResponse({ opening: null, white: 10, draws: 1, black: 9, moves: [{ uci: 'h2h4', san: 'h4', white: 10, draws: 1, black: 9 }] });
    await assert.rejects(() => buildContentPages({ fetchImpl: badFetch, outDir }), /ply 0 expects/);
  })
);

// The known-gap fallback: an ingest run's per-family shards are sampled per
// family, not per shared ancestor position, so a position several openings
// pass through in common can be present at `dir` (aggregatesAvailable()
// true, manifest.json + root.json both on disk) while still coming back
// empty for THIS particular lookup -- distinct from "no aggregate data at
// all" (the badFetch case above, which the pre-existing move-order-mismatch
// test already covers). fetchLineWithValidation must retry live in that
// case rather than concluding the configured move order is wrong.
test('fetchLineWithValidation: aggregate data present but this position missing (known ingest-sampling gap) retries live instead of throwing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buildContent-known-gap-'));
  try {
    // manifest.json + root.json both exist (aggregatesAvailable() === true)
    // but root.json's positions map is empty -- every aggregate lookup at
    // this dir comes back with zero candidate moves, the exact shape of the
    // real ruy-lopez/scotch-game gap found via a real workflow_dispatch CI
    // run against the actual published aggregate-data Release.
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ pipelineVersion: 1, retrievedAt: new Date().toISOString() }), 'utf8');
    fs.writeFileSync(path.join(dir, 'root.json'), JSON.stringify({ positions: {}, pathIndex: {} }), 'utf8');

    let liveCalls = 0;
    const liveFetchImpl = async () => {
      liveCalls += 1;
      return fakeResponse({
        opening: null, white: 900, draws: 400, black: 700,
        moves: [{ uci: 'e2e4', san: 'e4', white: 900, draws: 400, black: 700 }],
      });
    };

    // Only the per-ply VALIDATION loop is under test here -- it must not
    // throw when the aggregate lookup for a genuinely-empty position comes
    // back empty, as long as the live fallback confirms the configured move
    // really is a valid candidate. (The trailing "full line" stats call is
    // a separate, already-disclosed degrade-gracefully path -- not what
    // this test is checking.)
    await assert.doesNotReject(() => fetchLineWithValidation({
      slug: 'test-opening',
      line: [{ uci: 'e2e4', san: 'e4' }],
      ratings: [1600, 1800],
      speeds: ['blitz', 'rapid'],
      band: '1600-1800',
      familySlug: 'test-family',
      fetchImpl: liveFetchImpl,
      aggregatesDir: dir,
    }));

    assert.equal(liveCalls > 0, true, 'expected the live-Explorer fallback to be called at least once');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the openings hub links to every configured opening page', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });
    const hub = written.find((p) => p.file === 'openings.html');
    for (const o of OPENINGS) {
      assert.match(hub.html, new RegExp(`href="${o.slug}\\.html"`), `hub should link to ${o.slug}.html`);
    }
  })
);

test('buildOpeningModel + renderOpeningPage handle a realistic full-shape fixture (per-move opening names, recentGames, master names) without crashing', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'italian-game');
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: { '1600-1800': italianFixture },
    mastersResponse: mastersItalianFixture,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  assert.equal(model.eco, 'C50');
  assert.equal(model.topReplies[0].opening.name, 'Italian Game: Giuoco Piano');
  assert.equal(model.masterGames[0].white.name, 'Caruana, Fabiano');
  assert.equal(model.recentGames.length, 1);

  const html = renderOpeningPage({
    model,
    openingConfig,
    nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
    related: [],
    repertoireLinks: { white: 'repertoire-1600-1800-white.html', black: 'repertoire-1600-1800-black.html' },
  });
  // Site-audit fix: the Model games table now normalizes a masters-DB name
  // to its surname only (see renderContent.js's normalizeMasterName) -- the
  // masters API itself renders the SAME player as "Caruana, Fabiano" in one
  // game and "Caruana, F." in another, so the full "Caruana, Fabiano" no
  // longer reaches the page, only "Caruana" does (still, verifiably, real).
  assert.match(html, /Caruana \(/);
  assert.match(html, /<h2>Watch a lesson<\/h2>[\s\S]*Video by <a href="https:\/\/www\.youtube\.com\/@/, 'the lesson names its creator');
  assert.doesNotMatch(html, /<iframe/, 'and loads nothing until it is pressed');
  assert.doesNotMatch(html, /Caruana, Fabiano/);
  assert.match(html, /Italian Game: Giuoco Piano/);
  // Site-audit fix (item 7b): with real recentGames present, the "Recent
  // club games" section must still render exactly as before.
  assert.match(html, /<h2>Recent club games in this line<\/h2>/);
  const h1Matches = html.match(/<h1[ >]/g) || [];
  assert.equal(h1Matches.length, 1);
});

// Site-audit fix (item 7b): "Recent club games in this line" shipped as a
// permanently-empty section on every build running on aggregate data --
// model.recentGames is always [] there (src/explorerSource.js's own doc
// comment: the dump aggregate has no per-game records). The whole section
// (heading, intro paragraph, table) must disappear rather than show an
// empty table with a permanent "no games yet" note.
test('renderOpeningPage hides the entire "Recent club games" section when recentGames is empty, rather than showing an empty table', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'italian-game');
  const noRecentGamesFixture = { ...italianFixture, recentGames: [] };
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: { '1600-1800': noRecentGamesFixture },
    mastersResponse: mastersItalianFixture,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  assert.equal(model.recentGames.length, 0);

  const html = renderOpeningPage({
    model,
    openingConfig,
    nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
    related: [],
    repertoireLinks: { white: 'repertoire-1600-1800-white.html', black: 'repertoire-1600-1800-black.html' },
  });
  assert.doesNotMatch(html, /Recent club games in this line/);
  assert.doesNotMatch(html, /No games available for this section yet/, 'must hide the section entirely, not show it with an empty-state note');
  // The Model games section (a genuinely separate, always-live masters-DB
  // call) is unaffected by the aggregate path's own recentGames gap.
  assert.match(html, /<h2>Model games<\/h2>/);
});

// Site-audit fix (item 7a): the masters DB's own `name` field is
// inconsistently formatted across games for the SAME player (e.g.
// "Carlsen, Magnus" in one game, "Carlsen, M." in another) -- both must
// normalize to the same surname-only label.
test('renderOpeningPage normalizes inconsistent masters-DB name formats to the same surname', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'italian-game');
  const mixedFormatMasters = {
    ...mastersItalianFixture,
    topGames: [
      { uci: 'f8c5', id: 'game1', winner: 'black', white: { name: 'Caruana, Fabiano', rating: 2835 }, black: { name: 'Carlsen, Magnus', rating: 2863 }, year: 2020, month: '2020-06' },
      { uci: 'f8c5', id: 'game2', winner: 'white', white: { name: 'Nakamura, Hikaru', rating: 2780 }, black: { name: 'Carlsen, M.', rating: 2856 }, year: 2019, month: '2019-03' },
    ],
  };
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: { '1600-1800': italianFixture },
    mastersResponse: mixedFormatMasters,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  const html = renderOpeningPage({
    model,
    openingConfig,
    nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
    related: [],
    repertoireLinks: { white: 'repertoire-1600-1800-white.html', black: 'repertoire-1600-1800-black.html' },
  });
  const carlsenOccurrences = html.match(/Carlsen[^<]*\(/g) || [];
  assert.equal(carlsenOccurrences.length, 2, 'expected both Carlsen rows');
  assert.ok(carlsenOccurrences.every((s) => s === 'Carlsen (' || s.startsWith('Carlsen (')), `both rows must normalize to the same "Carlsen (" label, got: ${carlsenOccurrences.join(', ')}`);
  assert.doesNotMatch(html, /Carlsen, M\./);
  assert.doesNotMatch(html, /Carlsen, Magnus/);
});

// AdSense low-value-content fix, part 1: every
// opening page now renders real strategy commentary, not just data tables.
test('renderOpeningPage renders a real "The idea" section with the opening\'s own strategy commentary, apostrophes typographic not straight', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'queens-gambit');
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: {},
    mastersResponse: null,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  const html = renderOpeningPage({
    model,
    openingConfig,
    nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
    related: [],
    repertoireLinks: {},
  });
  assert.match(html, /<h2>The idea<\/h2>/);
  assert.match(html, /holding on to it goes badly/, 'expected this opening\'s own real strategy text to appear, apostrophes typographic');
  assert.match(html, /pull Black&rsquo;s d-pawn/, 'strategy prose must go through displayName, not escapeHtml, for its apostrophes');
  assert.doesNotMatch(html, /pull Black&#39;s d-pawn/);
});

test('every real opening in OPENINGS renders its own distinct strategy paragraph on its own page (no shared template leaking across openings)', () => {
  const seenParagraphs = new Set();
  for (const openingConfig of OPENINGS) {
    const model = buildOpeningModel({
      openingConfig,
      bandResponses: {},
      mastersResponse: null,
      defaultBand: '1600-1800',
      minGamesForPct: 1000,
    });
    const html = renderOpeningPage({
      model,
      openingConfig,
      nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
      related: [],
      repertoireLinks: {},
    });
    const match = html.match(/<h2>The idea<\/h2>\s*<p>([\s\S]*?)<\/p>/);
    assert.ok(match, `${openingConfig.slug}: expected a rendered "The idea" paragraph`);
    assert.ok(match[1].length > 100, `${openingConfig.slug}: rendered strategy paragraph looks too short`);
    assert.ok(!seenParagraphs.has(match[1]), `${openingConfig.slug}: strategy paragraph duplicates another opening's`);
    seenParagraphs.add(match[1]);
  }
});

const DRILL_CTA = /class="[^"]*\bdrill-cta\b[^"]*"/;

test('renderOpeningPage: omitting drillFile is byte-identical to no drill CTA; passing it adds exactly one drill-cta section', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'italian-game');
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: { '1600-1800': italianFixture },
    mastersResponse: mastersItalianFixture,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  const baseOpts = {
    model,
    openingConfig,
    nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
    related: [],
    repertoireLinks: { white: 'repertoire-1600-1800-white.html', black: 'repertoire-1600-1800-black.html' },
  };

  const withoutDrill = renderOpeningPage(baseOpts);
  const withExplicitNull = renderOpeningPage({ ...baseOpts, drillFile: null });
  assert.equal(withoutDrill, withExplicitNull);
  assert.doesNotMatch(withoutDrill, DRILL_CTA);

  const withDrill = renderOpeningPage({ ...baseOpts, drillFile: 'italian-game-drill.html' });
  const drillCtaMatches = withDrill.match(new RegExp(DRILL_CTA, 'g')) || [];
  assert.equal(drillCtaMatches.length, 1);
  assert.match(withDrill, /Practice this opening/);
  assert.match(withDrill, /href="italian-game-drill\.html"/);
});

test('renderOpeningPage: data-source pool label is manifest-aware, not hardcoded -- "blitz & rapid" on the live-API fallback (manifest omitted), "blitz" only once real aggregate data lands (manifest present), matching renderMethodologyPage\'s own branch', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'italian-game');
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: { '1600-1800': italianFixture },
    mastersResponse: mastersItalianFixture,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  const baseOpts = {
    model,
    openingConfig,
    nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' },
    related: [],
    repertoireLinks: { white: 'repertoire-1600-1800-white.html', black: 'repertoire-1600-1800-black.html' },
  };

  const fallbackHtml = renderOpeningPage(baseOpts); // manifest omitted -> defaults to null (live-API-fallback shape)
  assert.match(fallbackHtml, /Lichess blitz &amp; rapid games/);
  assert.match(fallbackHtml, /Results from the <a[^>]*>Lichess Opening Explorer<\/a>/);
  assert.doesNotMatch(fallbackHtml, /Lichess blitz games/);

  const aggregateHtml = renderOpeningPage({ ...baseOpts, manifest: { dumpMonths: ['2026-07'], gamesUsed: 500000, retrievedAt: '2026-08-18T09:00:00.000Z' } });
  assert.match(aggregateHtml, /Lichess blitz games/);
  assert.match(aggregateHtml, /Results counted from the <a[^>]*>Lichess open database<\/a> on August 18, 2026\./);
  assert.doesNotMatch(aggregateHtml, /blitz &amp; rapid/);
  assert.doesNotMatch(aggregateHtml, /blitz \+ rapid/);
});

test('buildContentPages: once real aggregate data is present on disk (manifest.json + root.json), every opening page threads the manifest-aware blitz-only label through end to end -- sampled across several openings, not just one', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const aggregatesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-aggregates-'));
    // Deliberately EMPTY positions -- aggregatesAvailable() only checks file
    // presence, not content, and aggregateSource.js's explorerShapedResponse()
    // degrades any missing position to a real, honest zero-games response, so
    // this exercises the real "aggregates present" code path this test cares
    // about (the manifest-aware LABEL) without needing a full real dataset.
    fs.writeFileSync(path.join(aggregatesDir, 'root.json'), JSON.stringify({ positions: {}, pathIndex: {} }), 'utf8');
    fs.writeFileSync(path.join(aggregatesDir, 'manifest.json'), JSON.stringify({ pipelineVersion: 1, retrievedAt: new Date().toISOString(), dumpMonths: ['2026-07'], gamesUsed: 500000 }), 'utf8');

    const { written } = await buildContentPages({ fetchImpl, outDir, aggregatesDir });
    const openingSlugs = new Set(OPENINGS.map((o) => o.slug));
    const openingPages = written.filter((p) => openingSlugs.has(p.slug));
    assert.ok(openingPages.length >= 3, 'expected several real opening pages to sample');
    const sample = [openingPages[0], openingPages[Math.floor(openingPages.length / 2)], openingPages[openingPages.length - 1]];
    for (const page of sample) {
      assert.match(page.html, /Lichess blitz games/, `${page.file} should use the blitz-only label once aggregate data is present`);
      assert.match(page.html, /Results counted from the <a[^>]*>Lichess open database<\/a>/, `${page.file}'s footer should name the counted games`);
      assert.doesNotMatch(page.html, /blitz &amp; rapid/, `${page.file} must not falsely claim rapid data when aggregates supplied blitz only`);
      assert.doesNotMatch(page.html, /blitz \+ rapid/, `${page.file}'s footer must not falsely claim rapid data`);
    }
  })
);

test('buildContentPages: the FAQ page\'s "are these stats from blitz or classical games" answer is manifest-aware too, not hardcoded -- fixture aggregates dir present means blitz wording with its exceptions, and it must not silently omit rapid/bullet from the excluded clause', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const aggregatesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-faq-aggregates-'));
    fs.writeFileSync(path.join(aggregatesDir, 'root.json'), JSON.stringify({ positions: {}, pathIndex: {} }), 'utf8');
    fs.writeFileSync(path.join(aggregatesDir, 'manifest.json'), JSON.stringify({ pipelineVersion: 1, retrievedAt: new Date().toISOString(), dumpMonths: ['2026-07'], gamesUsed: 500000 }), 'utf8');

    const { written } = await buildContentPages({ fetchImpl, outDir, aggregatesDir });
    const faqPage = written.find((p) => p.file === 'chess-opening-faq.html');
    assert.ok(faqPage, 'chess-opening-faq.html should be written');
    assert.match(faqPage.html, /<p>Blitz, nearly everywhere\. I leave out bullet/, 'manifest present should give the blitz FAQ answer');
    assert.match(faqPage.html, /lists of variations and the traps count every speed/, 'the pages that add up every speed must be named as the exception');
    assert.match(faqPage.html, /I leave out bullet, rapid and classical/, 'the excluded clause must name all three excluded pools, not silently omit one');
    assert.doesNotMatch(faqPage.html, /Blitz and rapid games from the Lichess database/, 'must not claim rapid data this build never drew from');

    const { written: fallbackWritten } = await buildContentPages({ fetchImpl, outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-faq-fallback-')), aggregatesDir: EMPTY_AGGREGATES_DIR });
    const fallbackFaqPage = fallbackWritten.find((p) => p.file === 'chess-opening-faq.html');
    assert.match(fallbackFaqPage.html, /Blitz and rapid games from the Lichess database/, 'no aggregates on disk should give the honest blitz+rapid fallback answer');
    assert.match(fallbackFaqPage.html, /Classical and bullet games are not included/, 'the fallback excluded clause must name bullet too, not just classical');
  })
);

test('the time-control strategy guide discloses the real pool this build drew from (manifest-aware, matching the Repertoire Packs product\'s own poolDisclosure wording) and never fabricates a cross-pool comparison', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const aggregatesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-timecontrol-aggregates-'));
    fs.writeFileSync(path.join(aggregatesDir, 'root.json'), JSON.stringify({ positions: {}, pathIndex: {} }), 'utf8');
    fs.writeFileSync(path.join(aggregatesDir, 'manifest.json'), JSON.stringify({ pipelineVersion: 1, retrievedAt: new Date().toISOString(), dumpMonths: ['2026-07'], gamesUsed: 500000 }), 'utf8');

    const { written } = await buildContentPages({ fetchImpl, outDir, aggregatesDir });
    const page = written.find((p) => p.file === 'opening-strategy-by-time-control.html');
    assert.ok(page, 'opening-strategy-by-time-control.html should be written');
    assert.match(page.html, /blitz games only; bullet, rapid and classical are excluded/, 'with real aggregate data on disk, the disclosure must name the true single-pool figure');
    assert.doesNotMatch(page.html, /blitz and rapid games only/, 'must not claim the two-pool fallback figure when real aggregate data is actually present');

    const { written: fallbackWritten } = await buildContentPages({ fetchImpl, outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-timecontrol-fallback-')), aggregatesDir: EMPTY_AGGREGATES_DIR });
    const fallbackPage = fallbackWritten.find((p) => p.file === 'opening-strategy-by-time-control.html');
    assert.match(fallbackPage.html, /blitz and rapid games only; bullet and classical are excluded/, 'with no aggregates on disk, the disclosure must state the real live-API fallback pool');

    // The sample-size table names real tracked openings, never placeholders.
    const namedCount = OPENINGS.filter((o) => page.html.includes(o.name)).length;
    assert.ok(namedCount >= 2, 'the sample-size table should name several real opening names pulled from entries');

    // Degenerate direct render (no entries, ctx missing poolSpeeds/poolDisclosure
    // entirely): falls back to an honest default rather than crashing.
    const guide = require('../src/content/opening-strategy-by-time-control');
    const { escapeHtml, displayName, formatPct, wrapTable } = require('../src/render');
    const { formatGamesAbbrev } = require('../src/renderContent');
    const { rankOpeningsByScore } = require('../src/processOpenings');
    const emptyHtml = guide.render({ entries: [], rankOpeningsByScore, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable });
    assert.match(emptyHtml, /empty-note/);
    assert.doesNotMatch(emptyHtml, /NaN|undefined/);
  })
);

test('the aggressive-vs-positional style guide covers every tracked opening, sorts real draw-rate data correctly, and degrades gracefully with no data', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });
    const page = written.find((p) => p.file === 'aggressive-vs-positional-openings.html');
    assert.ok(page, 'aggressive-vs-positional-openings.html should be written');

    // Every real tracked opening appears, checked by slug (not name -- two
    // real opening names contain an apostrophe that escapeHtml() renders as
    // &#39;, so a raw-name substring match would false-positive as missing).
    // A slug silently missing would mean either the STYLE classification
    // map fell out of sync with openings.js, or the table dropped a row.
    const slugCount = OPENINGS.filter((o) => page.html.includes(`href="${o.slug}.html"`)).length;
    assert.equal(slugCount, OPENINGS.length, 'every tracked opening should appear in the style table');
    assert.match(page.html, /Aggressive|Positional|Flexible/);
    assert.doesNotMatch(page.html, /NaN|undefined/);

    // Degenerate direct render (no entries): falls back to honest empty
    // states rather than crashing.
    const guide = require('../src/content/aggressive-vs-positional-openings');
    const { escapeHtml, displayName, formatPct, wrapTable } = require('../src/render');
    const { formatGamesAbbrev } = require('../src/renderContent');
    const emptyHtml = guide.render({ entries: [], escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable });
    assert.match(emptyHtml, /empty-note/);
    assert.doesNotMatch(emptyHtml, /NaN|undefined/);
  })
);

test('the upgrade-your-repertoire guide computes its top-by-band and score-range checks from real entries, links every band/side combination, and degrades gracefully with no data', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });
    const page = written.find((p) => p.file === 'upgrade-your-repertoire-as-you-improve.html');
    assert.ok(page, 'upgrade-your-repertoire-as-you-improve.html should be written');

    // Both the top-by-band table and the band/side link table must be
    // present with real content, not an empty-state fallback, given this
    // fixture always returns enough band data for every opening.
    assert.doesNotMatch(page.html, /Band data was not available for this build/);
    assert.doesNotMatch(page.html, /NaN|undefined/);
    assert.match(page.html, /best-white-openings-1400-1600\.html/);
    assert.match(page.html, /best-black-openings-2000-plus\.html/);
    const transitionMatches = page.html.match(/1400-1600 to 1600-1800|1600-1800 to 1800-2000|1800-2000 to 2000\+/g) || [];
    assert.ok(transitionMatches.length >= 3, 'all three named transitions should appear');

    // Degenerate direct render (no entries): falls back to honest empty
    // states rather than crashing.
    const guide = require('../src/content/upgrade-your-repertoire-as-you-improve');
    const { escapeHtml, displayName, formatPct, wrapTable } = require('../src/render');
    const { scoreRangeAcrossBands } = require('../src/processOpenings');
    const emptyHtml = guide.render({ entries: [], scoreRangeAcrossBands, escapeHtml, displayName, formatPct, wrapTable });
    assert.match(emptyHtml, /not enough data/);
    assert.doesNotMatch(emptyHtml, /NaN|undefined/);
  })
);

test('phase 2: the guides hub links to every guide article, and every guide has exactly one H1 and real data pulled from entries', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });

    const hub = written.find((p) => p.file === 'guides.html');
    assert.ok(hub, 'guides.html should be written');
    const guideFiles = [
      'how-to-beat-the-london-system.html',
      'best-chess-openings-for-beginners.html',
      'sicilian-vs-french-vs-caro-kann.html',
      'most-common-opening-mistakes-1600-1800.html',
      'should-you-study-openings-under-1500.html',
      'scandinavian-defense-at-club-level.html',
      'how-to-build-your-opening-repertoire.html',
      'opening-principles-by-win-rate.html',
      'best-white-openings-1400-1600.html',
      'best-white-openings-1600-1800.html',
      'best-white-openings-1800-2000.html',
      'best-white-openings-2000-plus.html',
      'best-black-openings-1400-1600.html',
      'best-black-openings-1600-1800.html',
      'best-black-openings-1800-2000.html',
      'best-black-openings-2000-plus.html',
      'most-common-opening-mistakes-1400-1600.html',
      'most-common-opening-mistakes-1800-2000.html',
      'most-common-opening-mistakes-2000-plus.html',
      'how-many-chess-openings-should-you-learn.html',
    ];
    for (const file of guideFiles) {
      assert.match(hub.html, new RegExp(`href="${file}"`), `guides hub should link to ${file}`);
      const page = written.find((p) => p.file === file);
      assert.ok(page, `${file} should be written`);
      const h1Matches = page.html.match(/<h1[ >]/g) || [];
      assert.equal(h1Matches.length, 1, `${file} should have exactly one H1`);
      assert.match(page.html, /class="prose[ "]/, `${file} should use the shared .prose article wrapper`);
    }

    // best-chess-openings-for-beginners ranks openings by real score data --
    // every opening name that appears in its table must be a real name from
    // OPENINGS, not a placeholder.
    const rankingPage = written.find((p) => p.file === 'best-chess-openings-for-beginners.html');
    const namedCount = OPENINGS.filter((o) => rankingPage.html.includes(o.name)).length;
    assert.ok(namedCount >= 5, 'the beginner-ranking guide should reference several real opening names pulled from entries');
  })
);

test('renderGuidesHub: rating guides go in the by-rating table, the rest in lists, and a guide nobody sorted still appears', () => {
  const guide = (slug, title) => ({ slug, title, description: `About ${title}.` });
  const html = renderGuidesHub([
    guide('best-white-openings-1400-1600', 'White at 1400'),
    guide('best-chess-openings-for-beginners', 'Beginner openings'),
    guide('a-brand-new-guide', 'Something new'),
  ], { nav: { home: '/', guides: 'guides.html' } });
  assert.match(html, /<h3>1400-1600<\/h3><p><a href="best-white-openings-1400-1600\.html">/);
  assert.match(html, /<h2>Choosing an opening<\/h2>[\s\S]*Beginner openings[\s\S]*<h2>Learning it<\/h2>[\s\S]*Something new/);
  assert.equal((html.match(/a-brand-new-guide\.html/g) || []).length, 1);
  assert.doesNotMatch(html, /<h3>1600-1800<\/h3>/, 'a rating with no guides gets no empty column');
});

test('the repertoire how-to guide computes its worked examples from entries and degrades gracefully with no data', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir, aggregatesDir: EMPTY_AGGREGATES_DIR });
    const page = written.find((p) => p.file === 'how-to-build-your-opening-repertoire.html');
    assert.ok(page, 'how-to-build-your-opening-repertoire.html should be written');

    // The shortlist table names real tracked openings pulled from entries,
    // never placeholders.
    const namedCount = OPENINGS.filter((o) => page.html.includes(o.name)).length;
    assert.ok(namedCount >= 5, 'the shortlist should name several real opening names pulled from entries');

    // The sample-size section shows real computed +/- intervals, and the
    // article is structured as its five numbered steps.
    assert.match(page.html, /&plusmn;/);
    const stepMatches = page.html.match(/<h2>Step \d:/g) || [];
    assert.equal(stepMatches.length, 5);

    // Degenerate build (no entries at all): every worked example falls back
    // to an honest empty-note instead of crashing or printing NaN/undefined.
    const guide = require('../src/content/how-to-build-your-opening-repertoire');
    const { escapeHtml, displayName, formatPct, wrapTable } = require('../src/render');
    const { formatSanLine, formatGamesAbbrev } = require('../src/renderContent');
    const emptyHtml = guide.render({ entries: [], escapeHtml, displayName, formatPct, wrapTable, formatSanLine, formatGamesAbbrev });
    assert.match(emptyHtml, /empty-note/);
    assert.doesNotMatch(emptyHtml, /NaN|undefined/);
  })
);

test('phase 2: the FAQ page has 12 questions, no fabricated author byline, and is reachable from nav', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });

    const faq = written.find((p) => p.file === 'chess-opening-faq.html');
    assert.ok(faq, 'chess-opening-faq.html should be written');
    const h2Matches = faq.html.match(/<main[\s\S]*<\/main>/)[0].match(/<h2>/g) || [];
    assert.equal(h2Matches.length, 12);
    const h1Matches = faq.html.match(/<h1[ >]/g) || [];
    assert.equal(h1Matches.length, 1);
    // Nothing on this site should invent a personal name (see src/site.js's
    // SITE_AUTHOR comment) -- the FAQ text itself never names an individual.
    assert.doesNotMatch(faq.html, /\bByline\b/i);
  })
);

function jsonLdBlocksOf(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

test('phase 3: every emitted page has well-formed JSON-LD, and every JSON-LD block describes only what that page actually is', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir });

    for (const page of written) {
      const blocks = jsonLdBlocksOf(page.html);
      assert.ok(blocks.length > 0, `${page.file} should have at least one JSON-LD block`);
      for (const block of blocks) {
        assert.equal(block['@context'], 'https://schema.org');
      }
    }

    // Opening pages and guide pages: BreadcrumbList only (no Article on an
    // opening page, no FAQPage anywhere except the FAQ page itself).
    const italian = written.find((p) => p.file === 'italian-game.html');
    const italianTypes = jsonLdBlocksOf(italian.html).map((b) => b['@type']);
    assert.deepEqual(italianTypes, ['BreadcrumbList']);

    // Guides: BreadcrumbList + Article, author/publisher are the site
    // Organization, never an invented person.
    const guide = written.find((p) => p.file === 'how-to-beat-the-london-system.html');
    const guideBlocks = jsonLdBlocksOf(guide.html);
    assert.deepEqual(guideBlocks.map((b) => b['@type']).sort(), ['Article', 'BreadcrumbList']);
    const article = guideBlocks.find((b) => b['@type'] === 'Article');
    assert.equal(article.author['@type'], 'Organization');
    assert.equal(article.publisher['@type'], 'Organization');
    // Author must be the site itself (src/site.js's SITE_AUTHOR), never an
    // invented individual name -- see the binding spec's section 5.2.
    assert.equal(article.author.name, require('../src/site').SITE_AUTHOR);

    // FAQ page: BreadcrumbList + FAQPage (and ONLY there -- spec 2.6).
    const faq = written.find((p) => p.file === 'chess-opening-faq.html');
    const faqBlocks = jsonLdBlocksOf(faq.html);
    assert.deepEqual(faqBlocks.map((b) => b['@type']).sort(), ['BreadcrumbList', 'FAQPage']);
    const faqPage = faqBlocks.find((b) => b['@type'] === 'FAQPage');
    assert.equal(faqPage.mainEntity.length, 12);
    for (const q of faqPage.mainEntity) {
      assert.doesNotMatch(q.acceptedAnswer.text, /<[a-z]/i); // plain text, no leftover HTML tags
    }
    for (const page of written) {
      if (page.file !== 'chess-opening-faq.html') {
        assert.ok(!jsonLdBlocksOf(page.html).some((b) => b['@type'] === 'FAQPage'), `${page.file} must not carry FAQPage structured data`);
      }
    }

    // The ranking is a list and a downloadable table; the guides hub is neither.
    const hub = written.find((p) => p.file === 'openings.html');
    assert.deepEqual(jsonLdBlocksOf(hub.html).map((b) => b['@type']), ['BreadcrumbList', 'ItemList', 'Dataset']);
    const guidesHub = written.find((p) => p.file === 'guides.html');
    assert.deepEqual(jsonLdBlocksOf(guidesHub.html).map((b) => b['@type']), ['BreadcrumbList']);
  })
);

test('buildContentPages: only the opening named in drillPages gets a drill CTA; every other opening page has none', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({
      fetchImpl,
      outDir,
      drillPages: { 'italian-game': 'italian-game-drill.html' },
    });

    const italian = written.find((p) => p.file === 'italian-game.html');
    assert.match(italian.html, DRILL_CTA);
    assert.match(italian.html, /href="italian-game-drill\.html"/);

    const others = written.filter((p) => p.file !== 'italian-game.html' && p.file.endsWith('.html') && p.slug !== 'openings-hub');
    assert.ok(others.length > 0);
    for (const page of others) {
      assert.doesNotMatch(page.html, DRILL_CTA, `${page.file} must not carry a drill CTA`);
    }
  })
);

test('best-chess-openings-for-beginners: each pick is openings.html\'s, with a board, its moves and practice', () => {
  const guide = require('../src/content/best-chess-openings-for-beginners');
  const { buildWinRates, bestOpenings, sanText } = require('../src/winRates');
  const { sampleEntries } = require('./helpers/sampleWinRates');
  // The sample has no games under 1200, so this one's 1400-1600 row stands in.
  const entries = sampleEntries({ 'italian-game': [51, 9000], 'scotch-game': [55, 5000], 'ruy-lopez': [54.5, 5000], 'caro-kann-defense': [50, 5000], 'french-defense': [46, 6000] })
    .map((e) => ({ ...e, model: { ...e.model, bands: [{ ...e.model.bands[0], band: 'u1200' }] } }));
  const winRates = buildWinRates({ entries, totals: { u1200: { white: 50000, draws: 4000, black: 46000 } } });
  const ctx = { entries, winRates, drillPages: { 'scotch-game': 'drill.html#opening=scotch-game' }, look: null };
  const html = guide.render(ctx);
  const head = guide.renderHead(ctx);
  for (const side of ['white', 'black']) {
    const { best } = bestOpenings(winRates, 'u1200', side);
    assert.match(head, new RegExp(`<strong><a href="${best.href}">`), `${best.name} leads for ${side}`);
    assert.match(html, new RegExp(`id="board-${best.slug}"[\\s\\S]*?<figcaption><span>${sanText(best.line).replace(/[.]/g, '\\.')}</span>`));
  }
  assert.match(html, /id="board-ruy-lopez"/, 'the one close behind gets a board too');
  assert.match(html, /href="drill\.html#opening=scotch-game&amp;band=u1200">Practice it</);
  assert.doesNotMatch(html, /NaN|undefined|null/);
  assert.match(guide.render({ entries: [] }), /not enough games/, 'and it says so with nothing to rank');
});

test('best-chess-openings-for-beginners: the ideas are for openings that exist', () => {
  const { IDEAS } = require('../src/content/best-chess-openings-for-beginners');
  const { FAMILY_STRATEGY } = require('../src/ecoFamilyStrategy');
  for (const slug of Object.keys(IDEAS)) assert.ok(OPENINGS.some((o) => o.slug === slug) || FAMILY_STRATEGY[slug], `${slug} is not an opening on the site`);
});

test('the FAQ and the beginners\' page name the same best opening for White', () => {
  const { buildFaqEntries } = require('../src/buildContent');
  const { buildWinRates } = require('../src/winRates');
  const { sampleEntries } = require('./helpers/sampleWinRates');
  const entries = sampleEntries({ 'italian-game': [51, 9000], 'scotch-game': [55, 5000] }).map((e) => ({ ...e, model: { ...e.model, bands: [{ ...e.model.bands[0], band: 'u1200' }] } }));
  const winRates = buildWinRates({ entries, totals: { u1200: { white: 50000, draws: 4000, black: 46000 } } });
  const answer = buildFaqEntries(entries, { winRates }).find((f) => /best first move/.test(f.question)).answerHtml;
  assert.match(answer, /href="scotch-game\.html">the Scotch Game<\/a> does best for White under 1200, and it starts with 1\.e4/);
});

test('renderOpeningPage: title and description use "win rate" with the plain win percentage, and the variations section appears only when there is a page to link', () => {
  const openingConfig = OPENINGS.find((o) => o.slug === 'italian-game');
  const model = buildOpeningModel({
    openingConfig,
    bandResponses: { '1600-1800': italianFixture },
    mastersResponse: mastersItalianFixture,
    defaultBand: '1600-1800',
    minGamesForPct: 1000,
  });
  const baseOpts = { model, openingConfig, nav: { repertoire: 'index.html', openings: 'openings.html', player: 'player.html' } };
  const band = model.bands.find((b) => b.band === '1600-1800');
  assert.notEqual(band.whitePct, band.scoreForSide, 'fixture must tell win percentage and score apart');

  const without = renderOpeningPage(baseOpts);
  assert.match(without, /<title>Italian Game Win Rate by Rating \| Repertoire Builder<\/title>/);
  const description = without.match(/<meta name="description" content="([^"]+)">/)[1];
  assert.ok(description.includes(`White wins ${band.whitePct.toFixed(1)}% of Italian Game games at 1600-1800`), description);
  assert.ok(description.length <= 160);
  assert.doesNotMatch(without, /Every named variation/);

  const withLink = renderOpeningPage({
    ...baseOpts,
    variationPages: [{ family: 'Italian Game', href: 'italian-game-variations.html', lineCount: 187, ecoCodes: ['C50', 'C59'] }],
  });
  assert.match(withLink, /<h2>Every named variation<\/h2>\s*<p>The Italian Game has 187 named lines, ECO C50 to C59\./);
  assert.match(withLink, /<a href="italian-game-variations\.html">Italian Game variations by win rate &rarr;<\/a>/);
});

test('guides say when the numbers were retrieved, not when the page was built, and keep their own publish date', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const aggregatesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-content-dates-'));
    fs.writeFileSync(path.join(aggregatesDir, 'root.json'), JSON.stringify({ positions: {}, pathIndex: {} }), 'utf8');
    fs.writeFileSync(path.join(aggregatesDir, 'manifest.json'), JSON.stringify({ pipelineVersion: 1, retrievedAt: '2026-07-31T00:00:00.000Z', dumpMonths: ['2026-07'], gamesUsed: 500000 }), 'utf8');
    const { written } = await buildContentPages({ fetchImpl, outDir, aggregatesDir });
    const page = written.find((p) => p.file === 'how-to-beat-the-london-system.html');
    assert.match(page.html, /Numbers updated July 31, 2026/);
    const article = jsonLdBlocksOf(page.html).find((b) => b['@type'] === 'Article');
    assert.equal(article.datePublished, '2026-08-11');
  })
);

test('every guide has a recorded publish date', () => {
  const { GUIDES } = require('../src/buildContent');
  const { publishedDateFor } = require('../src/content/publishedDates');
  for (const guide of GUIDES) assert.match(publishedDateFor(guide.meta.slug) || '', /^\d{4}-\d\d-\d\d$/, guide.meta.slug);
});

test('a mistakes guide with no qualifying mistake shows the lowest-scoring popular replies, never an empty page', () => {
  const guide = require('../src/content/most-common-opening-mistakes-1600-1800');
  const { aggregateMistakesAcrossOpenings } = require('../src/processOpenings');
  const entry = (slug, name, score) => ({
    openingConfig: { slug, name, side: 'white' },
    model: { slug, name, side: 'white', opponentColor: 'black', defaultBand: '1600-1800', mistakes: [], mistakesByBand: {}, weakestReplyByBand: { '1600-1800': { san: 'd6', uci: 'd7d6', games: 900, playedPct: 12, score } } },
  });
  const html = guide.render({ entries: [entry('a', 'Opening A', 48), entry('b', 'Opening B', 41)], aggregateMistakesAcrossOpenings, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable });
  assert.ok(html.indexOf('Opening B') < html.indexOf('Opening A'), 'lowest score first');
  assert.match(html, /no single move at 1600-1800 where I can rule out bad luck/);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('the King’s Gambit’s mistakes are checked although its games are filed as Accepted and Declined', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-kings-gambit-'));
  try {
    const nodes = walkPositions(['e4', 'e5', 'f4']);
    const [start, afterE4, afterE5, afterF4] = nodes.map((n) => n.posKey);
    const after = (san) => walkPositions(['e4', 'e5', 'f4', san])[4].posKey;
    const even = [5000, 0, 5000, 5000, 0, 5000, 0, 0];
    const bad = [1400, 0, 600, 1400, 0, 600, 0, 0];
    const only = (uci) => [5000, 0, 5000, 5000, 0, 5000, { [uci]: even }];
    const positions = { '1600-1800': { blitz: {
      [start]: only('e2e4'), [afterE4]: only('e7e5'), [afterE5]: only('f2f4'),
      [afterF4]: [6400, 0, 5600, 6400, 0, 5600, { e5f4: even, d7d6: bad }],
    } } };
    fs.mkdirSync(path.join(dir, 'f'));
    fs.writeFileSync(path.join(dir, 'root.json'), JSON.stringify({ positions }), 'utf8');
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ shards: [{ file: 'root.json' }, { file: 'f/kings-gambit-declined.json' }] }), 'utf8');
    fs.writeFileSync(path.join(dir, 'f', 'kings-gambit-declined.json'), JSON.stringify({ positions: { '1600-1800': { blitz: { [after('d6')]: [1400, 0, 600, 1400, 0, 600, {}] } } } }), 'utf8');

    const { fetchImpl } = makeSmartExplorerFetch();
    const { bandResponses } = await fetchOpeningData(OPENINGS.find((o) => o.slug === 'kings-gambit'), { fetchImpl, aggregatesDir: dir });
    assert.deepEqual(findCommonMistakes(bandResponses['1600-1800'], 'black').map((m) => m.san), ['d6']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('related openings are the ones named in openings.js, and three for the same color without them', () => {
  const entries = OPENINGS.map((openingConfig) => ({ openingConfig }));
  const related = (slug) => pickRelated(OPENINGS.find((o) => o.slug === slug), entries).map((e) => e.openingConfig.slug);
  assert.deepEqual(related('vienna-game'), ['kings-gambit', 'italian-game', 'scotch-game']);
  assert.deepEqual(related('english-opening'), ['queens-gambit', 'sicilian-defense', 'kings-indian-defense']);
  assert.deepEqual(related('italian-game'), ['ruy-lopez', 'scotch-game', 'queens-gambit']);
});

test('no page says how many openings there are from memory', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildContentPages({ fetchImpl, outDir, aggregatesDir: EMPTY_AGGREGATES_DIR });
    const counts = written.flatMap((p) => [...`${p.description} ${p.html}`.matchAll(/\b(\d+) (?:main )?openings\b/g)].map((m) => [p.file, Number(m[1])]));
    assert.ok(counts.filter(([, n]) => n === OPENINGS.length).length >= 7, 'the guides that give the count still do');
    assert.deepEqual(counts.filter(([, n]) => n === 12), []);
  })
);
