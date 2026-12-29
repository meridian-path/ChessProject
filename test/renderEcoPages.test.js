'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  VOLUME_LABELS,
  ecoVolumeFilename,
  ecoIndexPageFilename,
  ecoRangeLabel,
  renderFamilyHubPage,
  renderEcoVolumeIndexPage,
  renderEcoIndexPage,
} = require('../src/renderEcoPages');
const { buildFamilyIndex } = require('../src/ecoFamilies');
const { buildFamilyBandStats } = require('../src/processEcoFamilies');
const { countLines } = require('../src/lineResults');
const { family, indexOf } = require('./helpers/namedLines');

const NAV = { repertoire: '/', openings: 'openings.html', eco: 'eco-openings.html' };

function makeLine(overrides) {
  return {
    eco: 'A00', name: "King's Gambit", family: "King's Gambit", variation: null, subvariation: null, segments: [],
    sourceFile: 'a.tsv', sourceRow: 2,
    plies: [
      { ply: 1, color: 'white', san: 'e4', uci: 'e2e4', fen: 'x' },
      { ply: 2, color: 'black', san: 'e5', uci: 'e7e5', fen: 'y' },
    ],
    finalFen: 'y', inSourceB: false,
    ...overrides,
  };
}

function makeFamilyEntry(overrides) {
  const lines = overrides.lines || [makeLine({})];
  const familyIndex = buildFamilyIndex(lines);
  return { ...familyIndex[0], ...overrides };
}

// ---------------------------------------------------------------------------
// ecoVolumeFilename / ecoIndexPageFilename / ecoRangeLabel
// ---------------------------------------------------------------------------

test('ecoVolumeFilename / ecoIndexPageFilename: stable, predictable filenames', () => {
  assert.equal(ecoVolumeFilename('B'), 'eco-volume-b.html');
  assert.equal(ecoIndexPageFilename(1), 'eco-openings.html');
  assert.equal(ecoIndexPageFilename(2), 'eco-openings-2.html');
});

test('ecoRangeLabel: a single code prints bare; more than one prints a min-max range', () => {
  assert.equal(ecoRangeLabel(['B20']), 'B20');
  assert.equal(ecoRangeLabel(['B20', 'B50', 'B99']), 'B20–B99');
});

// ---------------------------------------------------------------------------
// renderFamilyHubPage
// ---------------------------------------------------------------------------

test('renderFamilyHubPage: escapes an apostrophe in the family name everywhere it appears, never raw', () => {
  const line = makeLine({ eco: 'C30', name: "King's Gambit", family: "King's Gambit" });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats, nav: NAV });
  assert.ok(!html.includes("King's Gambit <"), 'a raw apostrophe should never appear unescaped next to markup');
  assert.match(html, /King&#39;s Gambit/);
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/repertoire-builder\.com\/kings-gambit-variations\.html">/);
});

test('renderFamilyHubPage: a t0CrossLink renders as a visible related-page link', () => {
  const line = makeLine({ eco: 'C50', name: 'Italian Game', family: 'Italian Game' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({
    familyEntry: entry,
    bandStats,
    nav: NAV,
    t0CrossLink: { label: 'Italian Game', href: 'italian-game.html' },
  });
  assert.match(html, /href="italian-game\.html"/);
  assert.doesNotMatch(html, /Watch a lesson/, 'the full page has the lesson');
});

test('renderFamilyHubPage: an opening without a full page gets its video lesson here', () => {
  const entry = makeFamilyEntry({ lines: [makeLine({ eco: 'B07', name: 'Pirc Defense', family: 'Pirc Defense' })] });
  entry.slug = 'pirc-defense';
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats: buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} }), nav: NAV });
  assert.match(html, /Watch a lesson[\s\S]*Video by <a href="https:\/\/www\.youtube\.com\/@/);
});

test('renderFamilyHubPage: a drillCrossLink renders as a visible related-page link alongside the t0CrossLink (site-audit item 5)', () => {
  const line = makeLine({ eco: 'C50', name: 'Italian Game', family: 'Italian Game' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({
    familyEntry: entry,
    bandStats,
    nav: NAV,
    t0CrossLink: { label: 'Italian Game', href: 'italian-game.html' },
    drillCrossLink: { label: 'Italian Game drill', href: 'drill.html', note: 'Pick the move.' },
  });
  assert.match(html, /href="italian-game\.html"/);
  assert.match(html, /href="drill\.html">Italian Game drill/);
});

test('renderFamilyHubPage: omitting drillCrossLink renders no drill link -- never a fabricated one', () => {
  const line = makeLine({ eco: 'B90', name: 'Sicilian Defense: Najdorf', family: 'Sicilian Defense' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats, nav: NAV });
  assert.doesNotMatch(html, /href="drill\.html"/);
});

test('renderFamilyHubPage: mainLineSide override changes which side the bands table reports a score for', () => {
  const line = makeLine({ eco: 'E61', name: "King's Indian Defense", family: "King's Indian Defense", plies: [
    { ply: 1, color: 'white', san: 'd4', uci: 'd2d4', fen: 'x' },
    { ply: 2, color: 'black', san: 'Nf6', uci: 'g8f6', fen: 'y' },
    { ply: 3, color: 'white', san: 'c4', uci: 'c2c4', fen: 'z' },
  ] });
  const entry = makeFamilyEntry({ lines: [line] });
  assert.equal(entry.mainLineSide, 'white'); // last ply is White's c4
  const bandStats = buildFamilyBandStats({ side: 'black', bandResponses: { '1600-1800': { white: 900, draws: 100, black: 1000 } } });
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats, nav: NAV, mainLineSide: 'black' });
  assert.match(html, /played by Black/);
  assert.match(html, /<h2>Results by rating<\/h2>\s*<p>Blitz games only, after 1\.\u00a0d4 Nf6 2\.\u00a0c4, for Black\.<\/p>/);
  assert.match(html, /52\.5/); // (1000 + 100 / 2) / 2000, not White's 47.5
});

// ---------------------------------------------------------------------------
// renderFamilyHubPage with results for its lines
// ---------------------------------------------------------------------------

const PETROV = [
  ["Petrov's Defense", 'e4 e5 Nf3 Nf6', 12000, 1000, 11000],
  ["Petrov's Defense: Three Knights Game", 'e4 e5 Nf3 Nf6 Nc3', 5000, 500, 4500],
  ["Petrov's Defense", 'e4 e5 Nf3 Nf6 Nxe5 d6', 1100, 100, 800],
  ["Petrov's Defense: Stafford Gambit", 'e4 e5 Nf3 Nf6 Nxe5 Nc6', 900, 100, 1200],
  ["Petrov's Defense: Damiano Variation", 'e4 e5 Nf3 Nf6 Nxe5 Nxe4', 1000, 100, 500],
  ["Petrov's Defense: Classical Attack, Marshall Variation", 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Bd6'],
];

function hub(rows, side, opts = {}) {
  const entry = family(rows);
  const results = countLines(entry, side, indexOf(rows));
  return renderFamilyHubPage({ familyEntry: entry, bandStats: buildFamilyBandStats({ side, bandResponses: {} }), results, sample: { minGames: 50, maxPlies: 16 }, nav: NAV, mainLineSide: side, ...opts });
}

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');

test('variations page: the first screen names the most played variation and the best scoring one, with the board of the first', () => {
  const html = hub(PETROV, 'black');
  const facts = text(/<dl class="line-facts">[\s\S]*?<\/dl>/.exec(html)[0]);
  assert.match(facts, /Played most Three Knights Game 10,000 games after 1\. e4 e5 2\. Nf3 Nf6 3\. Nc3\. Black scores 47\.5%/);
  assert.match(facts, /Best score for Black Stafford Gambit 56\.8% \(±\d\.\d\) in 2,200 games/);
  assert.match(facts, /Next is 1\. e4 e5 2\. Nf3 Nf6 3\. Nxe5 d6, 42\.5%/, 'a line without a name goes by its moves');
  assert.match(html, /id="line-diagram" data-line="e2e4 e7e5 g1f3 g8f6 b1c3"/);
  assert.match(html, /<title>Petrov’s Defense Variations by Win Rate \|/);
});

test('variations page: a gap inside the margins is called too close, and the description says so too', () => {
  const rows = PETROV.map((row) => (row[0].includes('Damiano') ? [row[0], row[1], 910, 100, 1190] : row));
  const html = hub(rows, 'black');
  assert.match(html, /Too close to call/);
  assert.match(html, /That gap is inside the margins/);
  assert.match(html, /<meta name="description" content="[^"]*no variation is clearly best\.">/);
});

test('variations page: every line is on it once, with results in the table or without them in the fold', () => {
  const html = hub(PETROV, 'black');
  const table = /<table class="lines-table"><thead>[\s\S]*?<\/table>/.exec(html)[0];
  assert.equal((table.match(/<tr><th scope="row">/g) || []).length, 5);
  assert.ok(table.indexOf('Three Knights Game') < table.indexOf('Stafford Gambit'), 'most played first');
  assert.match(text(table), /3\.\.\. d6 [A-E]\d\d &middot; 1\. e4 e5 2\. Nf3 Nf6 3\. Nxe5 d6 2,000 40\.0% 42\.5%/);
  const fold = /<ul class="line-list">[\s\S]*?<\/ul>/.exec(html)[0];
  assert.equal((fold.match(/<li>/g) || []).length, 1);
  assert.match(fold, /Classical Attack, Marshall Variation/);
  assert.match(text(html), /The other named line It didn&rsquo;t get 50 games at any one rating and speed\./);
});

test('variations page: rows past the first thirty wait in a closed fold', () => {
  const firsts = ['a3', 'a4', 'b3', 'b4', 'c3', 'c4', 'd3', 'd4', 'f3', 'f4', 'g3', 'g4', 'h3', 'h4', 'Na3', 'Nc3', 'Nf3', 'Nh3'];
  const rows = [['Test Game', 'e4 e5', 9000, 0, 9000], ...firsts.flatMap((first) => ['a6', 'h6'].map((reply, i) => [`Test Game: ${first} ${reply}`, `e4 ${reply} ${first}`, 2000 - i, 0, 2000]))];
  const html = hub(rows, 'white');
  const [open, folded] = html.split('<details class="lines-more"><summary>Show ');
  assert.equal((/<table class="lines-table"><thead>[\s\S]*?<\/table>/.exec(open)[0].match(/<th scope="row">/g) || []).length, 30);
  assert.equal(parseInt(folded, 10), rows.length - 30);
  assert.doesNotMatch(html, /<details class="lines-more" open/);
});

test('variations page: without counted games it lists the lines and claims no results', () => {
  const html = renderFamilyHubPage({ familyEntry: family(PETROV), bandStats: buildFamilyBandStats({ side: 'black', bandResponses: {} }), nav: NAV });
  assert.match(html, /<h2>All 6 named lines<\/h2>/);
  assert.equal((/<ul class="line-list">[\s\S]*?<\/ul>/.exec(html)[0].match(/<li>/g) || []).length, 6);
  assert.doesNotMatch(html, /class="line-facts|class="lines-table|by Win Rate/);
});

test('variations page: names are escaped with a curly apostrophe, and nothing on the page is an inline style', () => {
  const html = hub(PETROV, 'black');
  assert.match(html, /Petrov&rsquo;s Defense/);
  assert.doesNotMatch(html, / style="/);
});

test('variations page: the title stays under 70 characters and the description under 160', () => {
  const entry = family([['Pterodactyl Defense', 'e4 g6 d4 Bg7 Nc3 c5'], ['Pterodactyl Defense: Eastern, Benoni', 'e4 g6 d4 Bg7 Nc3 c5 d5']]);
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats: buildFamilyBandStats({ side: 'black', bandResponses: {} }), nav: NAV });
  assert.ok(/<title>([^<]*)/.exec(html)[1].length < 70);
  assert.ok(/name="description" content="([^"]*)/.exec(html)[1].length < 160);
});

test('renderFamilyHubPage: noindex defaults to false -- no robots meta tag unless the caller explicitly passes noindex:true', () => {
  const line = makeLine({ eco: 'B90', name: 'Sicilian Defense: Najdorf', family: 'Sicilian Defense' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats, nav: NAV });
  assert.doesNotMatch(html, /content="noindex/);
});

test('renderFamilyHubPage: noindex:true (src/buildEcoPages.js, main line too few games at every band) renders the noindex robots meta tag', () => {
  const line = makeLine({ eco: 'D00', name: 'Blackmar-Diemer Gambit Accepted', family: 'Blackmar-Diemer Gambit Accepted' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({
    side: entry.mainLineSide,
    bandResponses: { '1400-1600': { white: 60, draws: 10, black: 61 } }, // 131 games, under minGamesForPct
  });
  assert.ok(bandStats.bands.every((b) => !b.enoughData));
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats, nav: NAV, noindex: true });
  assert.match(html, /<meta name="robots" content="noindex">/);
});

// AdSense content-depth fix, part 2 (src/ecoFamilyStrategy.js): every T1
// family hub gets its own "The idea" section, same heading src/openings.js's
// T0 pages use, but describing the FAMILY's own major branches rather than
// one specific line -- see that module's own header comment for why.
test('renderFamilyHubPage: renders the strategy paragraph under an "The idea" heading, escaped and curly-quoted like any other prose', () => {
  const line = makeLine({ eco: 'C50', name: 'Italian Game', family: 'Italian Game' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({
    familyEntry: entry,
    bandStats,
    nav: NAV,
    strategy: "The family's branches split on how quickly White's own bishop trade resolves.",
  });
  assert.match(html, /<h2>The idea<\/h2>\s*<p>The family&rsquo;s branches split on how quickly White&rsquo;s own bishop trade resolves\.<\/p>/);
});

test('renderFamilyHubPage: omitting strategy renders an empty paragraph, never the literal word "undefined"', () => {
  const line = makeLine({ eco: 'C50', name: 'Italian Game', family: 'Italian Game' });
  const entry = makeFamilyEntry({ lines: [line] });
  const bandStats = buildFamilyBandStats({ side: entry.mainLineSide, bandResponses: {} });
  const html = renderFamilyHubPage({ familyEntry: entry, bandStats, nav: NAV });
  assert.doesNotMatch(html, /undefined/);
});

// ---------------------------------------------------------------------------
// renderEcoVolumeIndexPage
// ---------------------------------------------------------------------------

test('renderEcoVolumeIndexPage: renders a DefinedTermSet with one DefinedTerm per code, url only when a code row carries one', () => {
  const codeRows = [
    { eco: 'B20', names: [{ name: 'Sicilian Defense', href: 'sicilian-defense-variations.html' }], lineCount: 4 },
    { eco: 'B21', names: [{ name: 'Smith-Morra Gambit', href: null }], lineCount: 2 },
  ];
  const html = renderEcoVolumeIndexPage({ volume: 'B', codeRows, nav: NAV });
  const jsonLdBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const termSet = jsonLdBlocks.find((b) => b['@type'] === 'DefinedTermSet');
  assert.ok(termSet);
  assert.equal(termSet.hasDefinedTerm.length, 2);
  const b20Term = termSet.hasDefinedTerm.find((t) => t.termCode === 'B20');
  assert.ok(b20Term.url.endsWith('sicilian-defense-variations.html'));
  const b21Term = termSet.hasDefinedTerm.find((t) => t.termCode === 'B21');
  assert.equal(b21Term.url, undefined);
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
});

test('renderEcoVolumeIndexPage: an unlinked code name renders as plain text, never a dangling <a href>', () => {
  const codeRows = [{ eco: 'A99', names: [{ name: 'Some Obscure Line', href: null }], lineCount: 1 }];
  const html = renderEcoVolumeIndexPage({ volume: 'A', codeRows, nav: NAV });
  assert.ok(!html.includes('<a href="">'));
  assert.match(html, /Some Obscure Line/);
});

// 80-identical-Sicilian-rows fix: a row's variation renders alongside its family name.
test('renderEcoVolumeIndexPage: a name with a dominant variation renders "Family: Variation", linked when the family has one', () => {
  const codeRows = [{ eco: 'B90', names: [{ name: 'Sicilian Defense', href: 'sicilian-defense-variations.html', variation: 'Najdorf Variation' }], lineCount: 15 }];
  const html = renderEcoVolumeIndexPage({ volume: 'B', codeRows, nav: NAV });
  assert.match(html, /<a href="sicilian-defense-variations\.html">Sicilian Defense: Najdorf Variation<\/a>/);
});

test('renderEcoVolumeIndexPage: a name with no dominant variation renders the family name alone, exactly as before', () => {
  const codeRows = [{ eco: 'B20', names: [{ name: 'Sicilian Defense', href: 'sicilian-defense-variations.html', variation: null }], lineCount: 27 }];
  const html = renderEcoVolumeIndexPage({ volume: 'B', codeRows, nav: NAV });
  assert.match(html, /<a href="sicilian-defense-variations\.html">Sicilian Defense<\/a>/);
  assert.ok(!html.includes('Sicilian Defense:'));
});

// AdSense content-depth fix, part 2: every ECO volume page gets its own
// differentiating strategy paragraph under "What's in this volume".
test('renderEcoVolumeIndexPage: renders the strategy paragraph under a "What’s in this volume" heading', () => {
  const codeRows = [{ eco: 'B20', names: [{ name: 'Sicilian Defense', href: 'sicilian-defense-variations.html' }], lineCount: 4 }];
  const html = renderEcoVolumeIndexPage({
    volume: 'B',
    codeRows,
    nav: NAV,
    strategy: "Volume B's own openings all share one asymmetrical reply to White's first move.",
  });
  assert.match(html, /<h2>What&rsquo;s in this volume<\/h2>\s*<p>Volume B&rsquo;s own openings all share one asymmetrical reply to White&rsquo;s first move\.<\/p>/);
});

test('renderEcoVolumeIndexPage: omitting strategy renders an empty paragraph, never the literal word "undefined"', () => {
  const codeRows = [{ eco: 'A99', names: [{ name: 'Some Obscure Line', href: null }], lineCount: 1 }];
  const html = renderEcoVolumeIndexPage({ volume: 'A', codeRows, nav: NAV });
  assert.doesNotMatch(html, /undefined/);
});

// ---------------------------------------------------------------------------
// renderEcoIndexPage
// ---------------------------------------------------------------------------

test('renderEcoIndexPage: links a >=8-line family to its hub, renders a <8-line family as plain text', () => {
  const pageFamilies = [
    { family: 'Big Family', slug: 'big-family', lineCount: 20, ecoCodes: ['A10', 'A19'] },
    { family: 'Tiny Family', slug: 'tiny-family', lineCount: 3, ecoCodes: ['A50'] },
  ];
  const html = renderEcoIndexPage({
    pageFamilies, pageNum: 1, totalPages: 1,
    stats: { totalFamilies: 149, t1Count: 64, totalLines: 3810 },
    nav: NAV,
  });
  assert.match(html, /<a href="big-family-variations\.html">Big Family<\/a>/);
  assert.ok(!html.includes('tiny-family-variations.html'));
  assert.match(html, /Tiny Family/);
});

test('renderEcoIndexPage: pagination links appear only when totalPages > 1, and point at the right page filenames', () => {
  const pageFamilies = [{ family: 'A Family', slug: 'a-family', lineCount: 10, ecoCodes: ['A10'] }];
  const single = renderEcoIndexPage({ pageFamilies, pageNum: 1, totalPages: 1, stats: { totalFamilies: 1, t1Count: 1, totalLines: 10 }, nav: NAV });
  assert.ok(!single.includes('class="pagination"'));
  assert.doesNotMatch(single, /^[ \t]+$/m, 'no whitespace-only line where the pagination would have been');

  const page1 = renderEcoIndexPage({ pageFamilies, pageNum: 1, totalPages: 2, stats: { totalFamilies: 1, t1Count: 1, totalLines: 10 }, nav: NAV });
  assert.match(page1, /href="eco-openings-2\.html" rel="next"/);
  assert.ok(!page1.includes('rel="prev"'));

  const page2 = renderEcoIndexPage({ pageFamilies, pageNum: 2, totalPages: 2, stats: { totalFamilies: 1, t1Count: 1, totalLines: 10 }, nav: NAV });
  assert.match(page2, /href="eco-openings\.html" rel="prev"/);
  assert.ok(!page2.includes('rel="next"'));
});

test('VOLUME_LABELS: exactly the 5 ECO volumes A-E', () => {
  assert.deepEqual(Object.keys(VOLUME_LABELS), ['A', 'B', 'C', 'D', 'E']);
});
