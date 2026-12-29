'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { buildEcoPages, findT0CrossLink, findParentLink, findDrillCrossLink, pageSide, pickRelatedFamilies, buildVolumeCodeRows, dominantVariation } = require('../src/buildEcoPages');
const { buildEcoDataset } = require('../src/ecoData');
const { buildFamilyIndex, t1Families, familyHubFilename, variationPagesForOpening } = require('../src/ecoFamilies');
const { ecoVolumeFilename, ecoIndexPageFilename, VOLUME_LABELS } = require('../src/renderEcoPages');
const { OPENINGS } = require('../src/openings');
const { RATING_BAND_KEYS } = require('../src/ratingBands');
const { makeSmartExplorerFetch } = require('./helpers/fakeExplorer');
const { keyOf } = require('./helpers/namedLines');

const NAV = { repertoire: '/', openings: 'openings.html', eco: 'eco-openings.html', player: 'player.html' };

// Same isolated-temp-dir pattern as test/buildContent.test.js -- own
// throwaway dist dir per test, since node:test runs files concurrently and
// buildStatic.test.js already claims the real project dist/ dir for its own
// backup/restore dance.
function withTempDist(fn) {
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'lichess-eco-dist-'));
  return Promise.resolve()
    .then(() => fn(tmpDist))
    .finally(() => {
      fs.rmSync(tmpDist, { recursive: true, force: true });
    });
}

// buildEcoPages() defaults aggregatesDir to the real data/aggregates/ (see
// src/explorerSource.js's fetchMoves()) -- if a developer/agent has run
// `npm run fetch-local-aggregates` and cached real shard data there, a call
// asserting the exact fetchImpl call count would silently stop exercising
// fetchImpl at all. Always empty, never written to, so aggregatesAvailable()
// is guaranteed false below.
const EMPTY_AGGREGATES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'buildEcoPages-empty-aggregates-'));

test('buildEcoPages: writes exactly 64 T1 hub pages, 5 T2 volume pages, and 1 browse-index page, all with a unique title/description and one H1', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written, t1, familyIndex, stats } = await buildEcoPages({ fetchImpl, outDir, nav: NAV });

    assert.equal(t1.length, 64);
    assert.equal(familyIndex.length, 149);
    assert.equal(stats.t1Count, 64);
    assert.equal(written.length, 64 + 5 + 1);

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

test('buildEcoPages: every T1 hub filename matches ecoFamilies.familyHubFilename and none collide with a T0 filename', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written, t1 } = await buildEcoPages({ fetchImpl, outDir, nav: NAV });
    const t1Files = new Set(written.map((w) => w.file).filter((f) => f.endsWith('-variations.html')));
    assert.equal(t1Files.size, 64);
    for (const f of t1) {
      assert.ok(t1Files.has(familyHubFilename(f.slug)));
    }
    const t0Filenames = new Set(OPENINGS.map((o) => `${o.slug}.html`));
    for (const file of t1Files) {
      assert.ok(!t0Filenames.has(file));
    }
  })
);

test('buildEcoPages: issues exactly one Explorer request per rating band for each T1 family (main line only), never more', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl, getCallCount } = makeSmartExplorerFetch();
    const { t1 } = await buildEcoPages({ fetchImpl, outDir, nav: NAV, aggregatesDir: EMPTY_AGGREGATES_DIR });
    assert.equal(getCallCount(), t1.length * RATING_BAND_KEYS.length);
  })
);

test('buildEcoPages: a T1 family hub whose family name matches a T0 opening links to that T0 page', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildEcoPages({ fetchImpl, outDir, nav: NAV });
    const sicilianHub = written.find((w) => w.file === 'sicilian-defense-variations.html');
    assert.ok(sicilianHub);
    assert.match(sicilianHub.html, /href="sicilian-defense\.html"/);
  })
);

test('buildEcoPages: with healthy Explorer game counts, no T1 hub is noindexed', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildEcoPages({ fetchImpl, outDir, nav: NAV });
    const t1Hubs = written.filter((w) => w.file.endsWith('-variations.html'));
    assert.equal(t1Hubs.length, 64);
    for (const hub of t1Hubs) {
      assert.equal(hub.noindex, false, `${hub.file} should not be noindexed`);
      assert.doesNotMatch(hub.html, /content="noindex/);
    }
  })
);

test('buildEcoPages: a T1 family whose main line has too few games at every rating band is noindexed, its html carries the robots meta tag, and its sibling T2 pages are unaffected', () =>
  withTempDist(async (outDir) => {
    // Alekhine's Defense (1.e4 Nf6...) shares no line with any of the 12
    // curated openings.js T0 openings (findT0CrossLink returns null for it,
    // asserted above) -- its band requests always fall through to
    // makeSmartExplorerFetch's fallbackJson branch, so this low count is
    // guaranteed to apply to it specifically, not routed around it.
    const { fetchImpl } = makeSmartExplorerFetch({ fallbackJson: { white: 10, draws: 5, black: 5 } });
    const { written } = await buildEcoPages({ fetchImpl, outDir, nav: NAV });
    const alekhineHub = written.find((w) => w.file === 'alekhine-defense-variations.html');
    assert.ok(alekhineHub);
    assert.equal(alekhineHub.noindex, true);
    assert.match(alekhineHub.html, /<meta name="robots" content="noindex">/);

    const volumePages = written.filter((w) => w.slug.startsWith('eco-volume-'));
    assert.equal(volumePages.length, 5);
    for (const page of volumePages) {
      assert.doesNotMatch(page.html, /content="noindex/);
    }
  })
);

// A counted dataset with chosen results for chosen lines, everything else missing.
function writeAggregates(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buildEcoPages-aggregates-'));
  const positions = Object.fromEntries(lines.map(([moves, white, draws, black]) => [keyOf(moves), [white, draws, black, 0, 0, 0, {}]]));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ retrievedAt: '2026-12-22T00:00:00Z', minGames: 50, maxPlies: 16, bands: RATING_BAND_KEYS, pools: ['bullet', 'blitz', 'rapid_classical'], shards: [{ file: 'root.json' }] }));
  fs.writeFileSync(path.join(dir, 'root.json'), JSON.stringify({ positions: { '1400-1600': { bullet: positions } } }));
  return dir;
}

test('buildEcoPages: a page with enough counted lines gets indexed even when its main line has no percentage at any rating', () =>
  withTempDist(async (outDir) => {
    const grunfeld = 'd4 Nf6 c4 g6 Nc3 d5';
    const counted = [[grunfeld, 700, 100, 700], [`${grunfeld} Nf3 Bg7`, 300, 30, 300], [`${grunfeld} Nf3`, 200, 30, 210], [`${grunfeld} cxd5 Nxd5`, 240, 20, 230]];
    const build = async (lines) => {
      const aggregatesDir = writeAggregates(lines);
      try {
        const { written } = await buildEcoPages({ fetchImpl: () => { throw new Error('no network'); }, outDir, nav: NAV, aggregatesDir });
        return written.find((w) => w.file === 'grunfeld-defense-variations.html');
      } finally { fs.rmSync(aggregatesDir, { recursive: true, force: true }); }
    };
    const thin = await build(counted);
    assert.equal(thin.noindex, true, 'four lines are not enough');
    const page = await build([...counted, [`${grunfeld} cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3`, 80, 5, 70]]);
    assert.equal(page.noindex, false);
    assert.doesNotMatch(page.html, /content="noindex/);
    assert.match(page.title, /Variations by Win Rate/);
    assert.match(page.html, /I found results for 5 of the 59 named lines/);
    assert.match(page.html, /every rating and speed added together/);
    assert.doesNotMatch(page.html, /there are no results/);
    // No line of the family is lost between the tables and the fold.
    const rows = (page.html.match(/<tr><th scope="row"><b>[^<]*<\/b><span class="line-moves">E|<tr><th scope="row"><b>[^<]*<\/b><span class="line-moves">D/g) || []).length;
    const folded = (/<ul class="line-list">[\s\S]*?<\/ul>/.exec(page.html)[0].match(/<li>/g) || []).length;
    assert.equal(rows + folded, 59);
  })
);

test('pageSide: a defense is Black’s and a game is White’s, whatever move the main line stops on', () => {
  const side = (family, mainLineSide) => pageSide({ family, mainLineSide });
  assert.equal(side('Old Indian Defense', 'white'), 'black');
  assert.equal(side('Four Knights Game', 'black'), 'white');
  assert.equal(side("Queen's Indian Defense, with e3", 'white'), 'black');
  assert.equal(side('Vienna Gambit, with Max Lange Defense', 'white'), 'white', 'the gambit is White’s');
  assert.equal(side("King's Gambit Accepted", 'black'), 'black');
});

test('findParentLink: the Accepted and Declined halves of the Queen’s Gambit lead to its page, as the King’s Gambit’s do', () => {
  const t1 = t1Families(buildFamilyIndex(buildEcoDataset().lines));
  const linked = t1.filter((f) => findParentLink(f)).map((f) => [f.slug, findParentLink(f).href]);
  assert.deepEqual(linked, [['kings-gambit-accepted', 'kings-gambit.html'], ['kings-gambit-declined', 'kings-gambit.html'], ['queens-gambit-accepted', 'queens-gambit.html'], ['queens-gambit-declined', 'queens-gambit.html']]);
});

test('findDrillCrossLink: an opening with only a deck against it links to that one, and says so', () => {
  const entry = { family: "King's Gambit Accepted", slug: 'kings-gambit-accepted' };
  const link = findDrillCrossLink(entry, { 'vs-kings-gambit-accepted': 'drill.html#opening=vs-kings-gambit-accepted' });
  assert.equal(link.label, "Practice against the King's Gambit Accepted");
  assert.equal(link.href, 'drill.html#opening=vs-kings-gambit-accepted');
});

// ---------------------------------------------------------------------------
// findT0CrossLink / resolveMainLineSide (via findT0CrossLink's own side data)
// ---------------------------------------------------------------------------

test('findT0CrossLink: returns the matching T0 opening for an exact family-name match, null otherwise', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const sicilian = familyIndex.find((f) => f.family === 'Sicilian Defense');
  const link = findT0CrossLink(sicilian);
  assert.deepEqual(link, { label: 'Sicilian Defense', href: 'sicilian-defense.html' });

  const alekhine = familyIndex.find((f) => f.family === 'Alekhine Defense');
  assert.equal(findT0CrossLink(alekhine), null);
});

// ---------------------------------------------------------------------------
// findDrillCrossLink (site-audit item 5, 2026-08-26)
// ---------------------------------------------------------------------------

test('findDrillCrossLink: links a family to its practice deck, by its own slug or its opening page’s, and is null without one', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const vienna = familyIndex.find((f) => f.family === 'Vienna Game');
  const drillPages = { 'italian-game': 'drill.html#opening=italian-game', [vienna.slug]: 'drill.html#opening=vienna' };

  const italian = familyIndex.find((f) => f.family === 'Italian Game');
  assert.deepEqual(findDrillCrossLink(italian, drillPages), {
    label: 'Practice the Italian Game',
    href: 'drill.html#opening=italian-game',
    note: 'Play it on the board against the moves people use at your rating.',
  });
  assert.equal(findDrillCrossLink(vienna, drillPages).href, 'drill.html#opening=vienna');

  const sicilian = familyIndex.find((f) => f.family === 'Sicilian Defense');
  assert.equal(findDrillCrossLink(sicilian, drillPages), null);
});

test('findDrillCrossLink: returns null with an empty drillPages map, never throws', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const italian = familyIndex.find((f) => f.family === 'Italian Game');
  assert.equal(findDrillCrossLink(italian, {}), null);
});

// ---------------------------------------------------------------------------
// pickRelatedFamilies
// ---------------------------------------------------------------------------

test('pickRelatedFamilies: prefers same-ECO-volume siblings, never includes the family itself, caps at 3', () => {
  const { lines } = buildEcoDataset();
  const t1 = t1Families(buildFamilyIndex(lines));
  const sicilian = t1.find((f) => f.family === 'Sicilian Defense'); // volume B
  const related = pickRelatedFamilies(sicilian, t1);
  assert.ok(related.length <= 3);
  assert.ok(!related.some((r) => r.href === familyHubFilename(sicilian.slug)));
  // Sicilian has plenty of volume-B siblings (Caro-Kann, Scandinavian, ...),
  // so every related pick here should be a same-volume family.
  const volumeBFamilies = new Set(t1.filter((f) => f.mainLine.eco[0] === 'B').map((f) => f.slug));
  for (const r of related) {
    const slug = r.href.replace('-variations.html', '');
    assert.ok(volumeBFamilies.has(slug), `${slug} should be a volume-B sibling`);
  }
});

// ---------------------------------------------------------------------------
// buildVolumeCodeRows
// ---------------------------------------------------------------------------

test('buildVolumeCodeRows: groups a volume\'s lines by exact ECO code, one row per code, only that volume\'s codes', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const rows = buildVolumeCodeRows(lines, 'A', familyIndex);
  assert.equal(rows.length, 100); // measured: exactly 100 distinct codes per volume
  assert.ok(rows.every((r) => r.eco.startsWith('A')));
  assert.deepEqual(rows.map((r) => r.eco), [...rows.map((r) => r.eco)].sort());
  const a00 = rows.find((r) => r.eco === 'A00');
  assert.equal(a00.lineCount, 144);
  assert.equal(a00.names.length, 21); // measured: 21 distinct families under A00
});

test('buildVolumeCodeRows: a code\'s family name links to its T1 hub only when that family actually has >= 8 lines', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const rows = buildVolumeCodeRows(lines, 'B', familyIndex);
  const b20 = rows.find((r) => r.eco === 'B20');
  const sicilianEntry = b20.names.find((n) => n.name === 'Sicilian Defense');
  assert.ok(sicilianEntry);
  assert.equal(sicilianEntry.href, 'sicilian-defense-variations.html');
});

// ---------------------------------------------------------------------------
// dominantVariation / per-code variation names (80-identical-Sicilian-rows fix)
// ---------------------------------------------------------------------------

test('dominantVariation: returns the variation used by a strict majority of the family\'s own lines', () => {
  const lines = [
    { variation: 'Najdorf Variation' },
    { variation: 'Najdorf Variation' },
    { variation: 'Najdorf Variation' },
    { variation: 'Scheveningen Variation' },
  ];
  assert.equal(dominantVariation(lines), 'Najdorf Variation');
});

test('dominantVariation: returns null when the plurality falls short of a strict majority', () => {
  // measured real B20 shape: "Wing Gambit" is the single most common variation but only
  // 8 of 27 lines (~30%) -- B20 genuinely has no one common name, so this must stay honest
  // rather than naming the code after its largest-but-still-minority bucket.
  const lines = [
    ...Array(8).fill({ variation: 'Wing Gambit' }),
    ...Array(19).fill(0).map((_, i) => ({ variation: `Other Line ${i}` })),
  ];
  assert.equal(dominantVariation(lines), null);
});

test('dominantVariation: null/bare family-root lines never count toward any variation, only toward the denominator', () => {
  const lines = [
    { variation: null },
    { variation: null },
    { variation: 'Closed' },
    { variation: 'Closed' },
    { variation: 'Closed' },
  ];
  assert.equal(dominantVariation(lines), 'Closed'); // 3/5, a strict majority
  assert.equal(dominantVariation([{ variation: null }, { variation: 'Closed' }]), null); // 1/2, not a majority
});

test('buildVolumeCodeRows: real data -- the 5 codes the audit cited by name all resolve to their well-known dominant variation', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const rowsB = buildVolumeCodeRows(lines, 'B', familyIndex);
  const byEco = (eco) => rowsB.find((r) => r.eco === eco).names.find((n) => n.name === 'Sicilian Defense').variation;
  assert.equal(byEco('B90'), 'Najdorf Variation');
  assert.equal(byEco('B33'), 'Lasker-Pelikan Variation'); // the dataset's own name for the Sveshnikov complex
  assert.equal(byEco('B22'), 'Alapin Variation');
  assert.equal(byEco('B23'), 'Closed');
  assert.equal(byEco('B70'), 'Dragon Variation');
});

test('buildVolumeCodeRows: real data -- B20 has no one dominant variation and stays family-only, honestly', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const rowsB = buildVolumeCodeRows(lines, 'B', familyIndex);
  const b20Sicilian = rowsB.find((r) => r.eco === 'B20').names.find((n) => n.name === 'Sicilian Defense');
  assert.equal(b20Sicilian.variation, null);
});

test('buildVolumeCodeRows: real data -- the 80 B20-B99 Sicilian rows are no longer all identical (audit\'s own headline finding)', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const rowsB = buildVolumeCodeRows(lines, 'B', familyIndex);
  const sicilianRows = rowsB.filter((r) => r.eco >= 'B20' && r.eco <= 'B99' && r.names.some((n) => n.name === 'Sicilian Defense'));
  assert.equal(sicilianRows.length, 80); // measured: B20-B99 inclusive
  const distinctVariations = new Set(
    sicilianRows.map((r) => r.names.find((n) => n.name === 'Sicilian Defense').variation).filter(Boolean),
  );
  assert.ok(distinctVariations.size >= 10, `expected many distinct dominant variations across 80 codes, got ${distinctVariations.size}`);
});

test('every variations page an opening links down to links back up to it', () =>
  withTempDist(async (outDir) => {
    const { fetchImpl } = makeSmartExplorerFetch();
    const { written } = await buildEcoPages({ fetchImpl, outDir, nav: NAV });
    const familyIndex = buildFamilyIndex(buildEcoDataset().lines);
    const pairs = OPENINGS.flatMap((o) => variationPagesForOpening(o.name, familyIndex).map((v) => [o.slug, v.href]));
    for (const pair of [['english-opening', 'english-opening-variations.html'], ['vienna-game', 'vienna-game-variations.html'], ['kings-gambit', 'kings-gambit-accepted-variations.html'], ['kings-gambit', 'kings-gambit-declined-variations.html']]) {
      assert.ok(pairs.some(([slug, href]) => slug === pair[0] && href === pair[1]), pair.join(' to '));
    }
    for (const [slug, file] of pairs) {
      assert.ok(written.find((w) => w.file === file).html.includes(`href="${slug}.html"`), `${file} should link to ${slug}.html`);
    }
  })
);

test('one branch of an opening keeps its own page as it was and gains a link, never the "same opening" treatment', () => {
  const familyIndex = buildFamilyIndex(buildEcoDataset().lines);
  const accepted = familyIndex.find((f) => f.family === "King's Gambit Accepted");
  assert.equal(findT0CrossLink(accepted), null);
  assert.equal(findParentLink(accepted).href, 'kings-gambit.html');
  assert.equal(findParentLink(familyIndex.find((f) => f.family === 'Vienna Game')), null);
});
