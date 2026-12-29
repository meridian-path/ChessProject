'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MIN_T1_LINES,
  T1_FILENAME_SUFFIX,
  slugifyFamilyName,
  familyHubFilename,
  pickMainLine,
  sideForLine,
  buildFamilyIndex,
  t1Families,
} = require('../src/ecoFamilies');
const { buildEcoDataset } = require('../src/ecoData');
const { OPENINGS } = require('../src/openings');

// ---------------------------------------------------------------------------
// slugifyFamilyName / familyHubFilename
// ---------------------------------------------------------------------------

test('slugifyFamilyName: strips diacritics, drops apostrophes, hyphenates the rest', () => {
  assert.equal(slugifyFamilyName('Réti Opening'), 'reti-opening');
  assert.equal(slugifyFamilyName('Grünfeld Defense'), 'grunfeld-defense');
  assert.equal(slugifyFamilyName("King's Gambit Accepted"), 'kings-gambit-accepted');
  assert.equal(slugifyFamilyName("Queen's Indian Defense, with e3"), 'queens-indian-defense-with-e3');
});

test("slugifyFamilyName: matches src/openings.js's own hand-picked slug convention for the same family names", () => {
  // Every T0 opening whose name is also a family name in the CC0 dataset
  // must slugify to the exact same string a human editor already chose --
  // otherwise ecoFamilies.js's own apostrophe-handling has silently
  // diverged from the site's existing URL convention.
  const matchable = OPENINGS.filter((o) => ['Sicilian Defense', 'French Defense', 'Caro-Kann Defense', "King's Indian Defense", 'Ruy Lopez', 'Scandinavian Defense', 'Scotch Game', 'Italian Game'].includes(o.name));
  assert.ok(matchable.length >= 6);
  for (const o of matchable) {
    assert.equal(slugifyFamilyName(o.name), o.slug);
  }
});

test('familyHubFilename: applies the -variations suffix, never a bare slug', () => {
  assert.equal(familyHubFilename('sicilian-defense'), 'sicilian-defense-variations.html');
  assert.equal(T1_FILENAME_SUFFIX, '-variations');
});

// ---------------------------------------------------------------------------
// pickMainLine / sideForLine
// ---------------------------------------------------------------------------

function line(overrides) {
  return {
    eco: 'A00', name: 'Test', family: 'Test', variation: null, subvariation: null, segments: [],
    sourceFile: 'a.tsv', sourceRow: 2, plies: [{ ply: 1, color: 'white', san: 'e4', uci: 'e2e4', fen: 'x' }], finalFen: 'x', inSourceB: false,
    ...overrides,
  };
}

test('pickMainLine: prefers the family-root line (variation === null) when one exists', () => {
  const root = line({ variation: null, plies: [{ color: 'white' }, { color: 'black' }] });
  const deep = line({ variation: 'Deep', plies: [{ color: 'white' }] });
  assert.equal(pickMainLine([deep, root]), root);
});

test('pickMainLine: falls back to the shortest line when no family-root line exists', () => {
  const long = line({ eco: 'B02', variation: 'Long', plies: [{ color: 'white' }, { color: 'black' }, { color: 'white' }] });
  const short = line({ eco: 'B01', variation: 'Short', plies: [{ color: 'white' }] });
  assert.equal(pickMainLine([long, short]), short);
});

test('pickMainLine: ties on ply count broken by ECO code ascending', () => {
  const b = line({ eco: 'B02', variation: 'B', plies: [{ color: 'white' }] });
  const a = line({ eco: 'A01', variation: 'A', plies: [{ color: 'white' }] });
  assert.equal(pickMainLine([b, a]), a);
});

test('sideForLine: derives side from the color of the LAST ply', () => {
  assert.equal(sideForLine(line({ plies: [{ color: 'white' }, { color: 'black' }] })), 'black');
  assert.equal(sideForLine(line({ plies: [{ color: 'white' }] })), 'white');
});

test('sideForLine: matches src/openings.js\'s own hand-picked `side` field for most T0 family names it shares, with one documented, known exception', () => {
  // The "color of the last ply" heuristic matches openings.js's own side
  // for every T0-overlapping family EXCEPT King's Indian Defense: the CC0
  // dataset's own canonical root row for that family (E61, "1. d4 Nf6 2.
  // c4 g6 3. Nc3") ends on White's consolidating move, one ply past the
  // Black g6 that traditionally defines the opening -- a real, dataset-
  // driven edge case, not a bug in this heuristic. src/buildEcoPages.js's
  // findT0CrossLink() resolves this by preferring openings.js's own `side`
  // whenever a T0 cross-link exists (see test/buildEcoPages.test.js) --
  // this test documents the raw heuristic's own known limitation instead
  // of silently asserting something false.
  const KNOWN_HEURISTIC_EXCEPTIONS = new Set(['King\'s Indian Defense']);
  const { lines } = buildEcoDataset();
  const byFamily = new Map();
  for (const l of lines) {
    if (!byFamily.has(l.family)) byFamily.set(l.family, []);
    byFamily.get(l.family).push(l);
  }
  let checked = 0;
  for (const o of OPENINGS) {
    const familyLines = byFamily.get(o.name);
    if (!familyLines || KNOWN_HEURISTIC_EXCEPTIONS.has(o.name)) continue;
    const main = pickMainLine(familyLines);
    assert.equal(sideForLine(main), o.side, `${o.name}'s derived side should match openings.js`);
    checked += 1;
  }
  assert.ok(checked >= 5, 'expected at least 5 non-exception T0 openings to share a family name with the real dataset');
});

// ---------------------------------------------------------------------------
// buildFamilyIndex / t1Families -- against the REAL vendored dataset, so a
// change to the pinned CC0 data or the grouping logic is caught immediately
// (same "one end-to-end test against real data" pattern as ecoData.test.js).
// ---------------------------------------------------------------------------

test('buildFamilyIndex + t1Families: exactly 64 families have >= MIN_T1_LINES lines, covering ~94% of the dataset', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  assert.equal(familyIndex.length, 149);
  const t1 = t1Families(familyIndex);
  assert.equal(t1.length, 64);
  assert.equal(MIN_T1_LINES, 8);
  const t1LineCount = t1.reduce((sum, f) => sum + f.lineCount, 0);
  assert.equal(t1LineCount, 3607);
  assert.ok(t1LineCount / lines.length > 0.94);
});

test('buildFamilyIndex: every family has a unique slug, a main line, and a non-empty sorted ecoCodes list', () => {
  const { lines } = buildEcoDataset();
  const familyIndex = buildFamilyIndex(lines);
  const slugs = new Set();
  for (const f of familyIndex) {
    assert.ok(f.mainLine, `${f.family} should have a main line`);
    assert.ok(f.ecoCodes.length > 0);
    assert.deepEqual(f.ecoCodes, [...f.ecoCodes].sort());
    assert.ok(!slugs.has(f.slug), `${f.slug} should be unique across all 149 families`);
    slugs.add(f.slug);
  }
});

test('t1Families: none of the 64 T1 family hub filenames collide with an existing T0 opening filename', () => {
  const { lines } = buildEcoDataset();
  const t1 = t1Families(buildFamilyIndex(lines));
  const t0Filenames = new Set(OPENINGS.map((o) => `${o.slug}.html`));
  for (const f of t1) {
    assert.ok(!t0Filenames.has(familyHubFilename(f.slug)), `${f.slug}'s hub filename must not collide with a T0 page`);
  }
});

// ---------------------------------------------------------------------------
// variationPagesForOpening
// ---------------------------------------------------------------------------

test('variationPagesForOpening: exact family first, "Accepted"/"Declined" as the fallback, never a family too small for a page', () => {
  const { variationPagesForOpening } = require('../src/ecoFamilies');
  const index = [
    { family: 'Caro-Kann Defense', slug: 'caro-kann-defense', lineCount: 110, ecoCodes: ['B10', 'B19'] },
    { family: 'London System', slug: 'london-system', lineCount: 4, ecoCodes: ['A48', 'D02'] },
    { family: "Queen's Gambit", slug: 'queens-gambit', lineCount: 1, ecoCodes: ['D06'] },
    { family: "Queen's Gambit Accepted", slug: 'queens-gambit-accepted', lineCount: 58, ecoCodes: ['D20', 'D29'] },
    { family: "Queen's Gambit Declined", slug: 'queens-gambit-declined', lineCount: 198, ecoCodes: ['D02', 'D69'] },
  ];
  assert.deepEqual(variationPagesForOpening('Caro-Kann Defense', index).map((v) => v.href), ['caro-kann-defense-variations.html']);
  assert.deepEqual(variationPagesForOpening("Queen's Gambit", index).map((v) => v.href), ['queens-gambit-accepted-variations.html', 'queens-gambit-declined-variations.html']);
  assert.deepEqual(variationPagesForOpening('London System', index), []);
});
