'use strict';

/**
 * The builder, the comparison and the report in a real browser: undo, keeping
 * your place, and starting from a link. Real pages and bundles, small data.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { buildRepertoireBuilderBundle, buildCompareOpeningsBundle, buildOpeningReportBundle, STATIC_NAV } = require('../src/buildStatic');
const { renderRepertoireBuilderPage } = require('../src/renderRepertoireBuilder');
const { renderCompareOpeningsPage } = require('../src/renderCompareOpenings');
const { renderOpeningReportPage } = require('../src/renderOpeningReport');
const { posKeyFor, buildShard } = require('../src/bandShards');
const { SITE_CSS_SHIPPED, SITE_CSS_FILE } = require('../src/render');
const { sampleEntries } = require('./helpers/sampleWinRates');

/** What people play first: d4 does clearly better at one rating, and just as well at the other. */
function firstMoves(band, d4Wins) {
  const moves = [['e2e4', 50000, 0, 50000, 1700], ['d2d4', d4Wins, 0, 100000 - d4Wins, 1700]];
  return shardOf(band, { [posKeyFor([]).posKey]: [50000 + d4Wins, 0, 150000 - d4Wins, moves] });
}

function shardOf(band, positions) {
  return ['application/json', JSON.stringify(buildShard({ band, pool: 'blitz', retrieved: '2026-12-22', minGames: 50, maxPly: 16, positions }))];
}

let server;
let browser;
let base;
test.before(async () => {
  const entries = sampleEntries({ 'italian-game': [51, 9000], 'ruy-lopez': [53, 9000], 'sicilian-defense': [52, 9000] });
  const served = {
    '/': ['text/html', '<!DOCTYPE html><title>elsewhere</title>'],
    '/repertoire-builder.html': ['text/html', renderRepertoireBuilderPage({ nav: STATIC_NAV, legalLinks: {} })],
    '/repertoire-builder.js': ['text/javascript', buildRepertoireBuilderBundle()],
    '/compare-openings.html': ['text/html', renderCompareOpeningsPage(entries, { nav: STATIC_NAV })],
    '/compare-openings.js': ['text/javascript', buildCompareOpeningsBundle()],
    '/opening-report.html': ['text/html', renderOpeningReportPage({ nav: STATIC_NAV, legalLinks: {}, openings: [{ slug: 'italian-game', name: 'Italian Game', side: 'white', line: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], href: 'italian-game.html', deck: 'drill.html#opening=italian-game', against: null, score: {}, shares: { '1600-1800': [36, 64] } }] })],
    '/opening-report.js': ['text/javascript', buildOpeningReportBundle()],
    '/data/rep/1600-1800/root.json': firstMoves('1600-1800', 60000),
    '/data/rep/1600-1800/e2e4-e7e5.json': shardOf('1600-1800', { [posKeyFor(['e2e4', 'e7e5', 'g1f3']).posKey]: [2600, 0, 2420, [['b8c6', 2600, 0, 2400, 1700], ['d7d6', 0, 0, 20, 1700]]] }),
    '/data/rep/2000%2B/root.json': firstMoves('2000+', 50000),
    [`/${SITE_CSS_FILE}`]: ['text/css', SITE_CSS_SHIPPED],
  };
  server = http.createServer((req, res) => {
    const hit = served[req.url.split('?')[0]];
    if (!hit) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': `${hit[0]}; charset=utf-8` });
    res.end(hit[1]);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
test.after(async () => {
  await browser.close();
  server.close();
});

async function open(path, options = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  await context.route((url) => url.origin !== base, (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(base + path);
  return { page, context, done: async () => { assert.deepEqual(errors, []); await context.close(); } };
}

const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('rb.repertoires.v1') || '[]'));

test('the builder starts from a linked position, steps back, and undoes more than one change', { timeout: 30000 }, async () => {
  const { page, done } = await open('/repertoire-builder.html#moves=e2e4,e7e5,g1f3&color=white&name=King%27s%20Knight');
  assert.match(await page.locator('#rb-start-from').textContent(), /You’re adding 1\. e4 e5 2\. Nf3\./);
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  assert.equal(await page.locator('#rb-current-name').textContent(), "King's Knight");
  await page.locator('#rb-back-btn').click();
  await page.locator('#rb-back-btn').click();
  await page.locator('#rb-back-btn').click();
  assert.equal(await page.locator('#rb-back-btn').isDisabled(), true);
  assert.equal(await page.locator('#rb-undo-btn').isDisabled(), false, 'stepping back deletes nothing');
  await page.waitForTimeout(600);
  assert.equal((await saved(page))[0].root.children[0].children[0].children[0].uci, 'g1f3');
  await page.locator('#rb-undo-btn').click();
  await page.waitForTimeout(600);
  assert.deepEqual((await saved(page))[0].root.children, []);
  await done();
});

test('the builder scores moves past the first two, on a phone too, and says why when the games run out', { timeout: 30000 }, async () => {
  const { page, done } = await open('/repertoire-builder.html#moves=e2e4,e7e5,g1f3&color=white&name=Italian', { viewport: { width: 390, height: 844 } });
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  const row = (san) => page.locator('.rb-band-table tbody tr', { hasText: san });
  await row('Nc6').waitFor();
  // Score is Black's here: 2,400 wins out of 5,000.
  assert.match(await row('Nc6').innerText(), /5,000\s+99\.6%\s+48\.0%\s+±1\.4/, 'the count and the margin both show on a phone');
  assert.match(await row('d6').innerText(), /20\s+0\.4%\s+–/, '20 losses out of 20 is not a score of 0.0% ±0.0');
  assert.match(await page.locator('.rb-provenance').last().innerText(), /A dash means fewer than 30 games/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0);

  await row('Nc6').getByRole('button').click();
  const why = page.locator('.rb-out-of-book');
  await why.waitFor();
  assert.match(await why.innerText(), /Fewer than 50 games at 1600-1800 reached this position.*The position before it had 5,020\./);
  await done();
});

test('the builder tells apart moves nobody plays, the end of what was counted, and a failed load', { timeout: 30000 }, async () => {
  const { page, done } = await open('/repertoire-builder.html#moves=a2a3,h7h6,b2b3&color=white&name=Odd', { viewport: { width: 390, height: 844 } });
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  const scores = page.locator('#rb-band-table-wrapper');
  await scores.getByText('Too few games at 1600-1800 get this far').waitFor();

  await page.goto(`${base}/`);
  const eightMoves = 'e2e4,e7e5,g1f3,b8c6,f1c4,f8c5,c2c3,g8f6,d2d3,d7d6,e1g1,e8g8,f1e1,a7a6,a2a4,c5a7';
  await page.goto(`${base}/repertoire-builder.html#moves=${eightMoves}&color=black&name=Long`);
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  await scores.getByText('I count the first 8 moves of each game.').waitFor();
  await page.locator('#rb-tab-tree').click();
  const edge = await page.locator('.rb-tree-delete').evaluateAll((all) => Math.max(...all.map((x) => x.getBoundingClientRect().right)));
  assert.ok(edge > 0 && edge <= 390, `eight moves deep, the list still fits a phone (it reaches ${edge})`);

  await page.context().route('**/data/rep/**', (route) => route.abort());
  await page.goto(`${base}/`);
  await page.goto(`${base}/repertoire-builder.html#moves=e2e4&color=white&name=Offline`);
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  await scores.getByText('The scores didn’t load.').waitFor();
  await done();
});

test('a link into a repertoire that already plays something else adds nothing and says so', { timeout: 30000 }, async () => {
  const { page, done } = await open('/repertoire-builder.html#moves=e2e4,e7e5&color=white&name=One');
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  await page.goto(`${base}/`); // leaving at once must not lose the moves
  await page.goto(`${base}/repertoire-builder.html#moves=d2d4,d7d5&color=white&name=Two`);
  const before = await saved(page);
  assert.equal(before[0].root.children[0].uci, 'e2e4');
  await page.getByRole('button', { name: 'Open' }).click();
  await page.locator('#rb-saved-note', { hasText: 'different move' }).waitFor();
  assert.deepEqual((await saved(page))[0].root, before[0].root);
  await done();
});

test('starting another repertoire can be cancelled, and a made-up link is ignored', { timeout: 30000 }, async () => {
  const { page, done } = await open('/repertoire-builder.html#moves=e2e5&color=white&name=x');
  assert.equal(await page.locator('#rb-start-from').isVisible(), false);
  await page.getByRole('button', { name: 'Create repertoire' }).click();
  await page.goto(`${base}/`);
  await page.goto(`${base}/repertoire-builder.html`);
  await page.locator('#rb-new-btn').click();
  assert.equal(await page.getByRole('button', { name: 'Open' }).isVisible(), true);
  await page.locator('#rb-create-cancel').click();
  assert.equal(await page.getByRole('button', { name: 'Create repertoire' }).isVisible(), false);
  assert.equal(await page.locator('#rb-new-btn').isVisible(), true);
  await done();
});

test('a comparison is kept over a reload and Back, swaps, and never compares an opening with itself', { timeout: 30000 }, async () => {
  const { page, done } = await open('/compare-openings.html');
  const pair = () => page.evaluate(() => ['a', 'b'].map((s) => document.getElementById(`compare-opening-${s}`).value));
  const [a, b] = await pair();
  await page.selectOption('#compare-opening-a', b);
  assert.deepEqual(await pair(), [b, a], 'picking the other one swaps them');
  await page.locator('#compare-swap').click();
  assert.deepEqual(await pair(), [a, b]);
  await page.selectOption('#compare-opening-b', 'ruy-lopez');
  await page.reload();
  assert.deepEqual(await pair(), [a, 'ruy-lopez']);
  await page.goto(`${base}/`);
  await page.goBack();
  await page.waitForFunction(() => document.getElementById('compare-results').textContent.includes('Ruy Lopez'));
  assert.deepEqual(await pair(), [a, 'ruy-lopez']);
  await done();
});

test('the report can be stopped while it waits, and changing the rating works it out again without a second download', { timeout: 40000 }, async () => {
  const { page, context, done } = await open('/');
  let downloads = 0;
  const cors = { 'access-control-allow-origin': '*' };
  const games = Array.from({ length: 40 }, (_, i) => JSON.stringify({ id: `game${1000 + i}`, players: { white: { user: { name: 'tester' } }, black: { user: { name: `other${i}` } } }, winner: i % 2 ? 'white' : 'black', moves: 'e4 e5 Nf3 Nc6' }));
  await context.route('https://lichess.org/api/**', async (route) => {
    if (!route.request().url().includes('max=300')) { await route.fulfill({ status: 404, headers: cors, body: '' }); return; }
    downloads += 1;
    if (downloads > 1) await route.fulfill({ headers: cors, body: games.join('\n') }); // the first one never answers
  });
  await page.goto(`${base}/opening-report.html?username=tester`);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('#report-result', { hasText: 'You stopped it' }).waitFor();

  await page.getByRole('button', { name: 'Check my games' }).click();
  await page.locator('.report-verdict', { hasText: 'The move to look at first is e4 on move 1.' }).waitFor();
  assert.match(await page.locator('#report-result .report-provenance').first().textContent(), /1600-1800/);
  assert.match(await page.locator('#report-openings .report-verdict').textContent(), /the Italian Game: 40 times with White, out of your last 40 games/);
  assert.equal(await page.locator('.mine-practice a').getAttribute('href'), 'drill.html#opening=italian-game');
  await page.locator('#chance-opening').selectOption('italian-game');
  assert.match(await page.locator('#chance-answer').textContent(), /100 of 100 games\. That’s from your own opponents/);
  const toggle = page.locator('.leak-toggle');
  await toggle.click();
  assert.equal(await toggle.textContent(), 'Hide the numbers');
  const add = await page.locator('.leak-actions a').last().getAttribute('href');
  assert.match(add, /^repertoire-builder\.html#moves=&color=white&name=/);

  await page.evaluate(() => { window.location.hash = 'band=2000%2B'; });
  await page.locator('.report-verdict', { hasText: 'Nothing stands out.' }).waitFor();
  assert.match(await page.locator('#report-result .report-provenance').first().textContent(), /2000\+/);
  assert.equal(downloads, 2);
  await page.goto(`${base}/opening-report.html`);
  await page.locator('#report-openings .report-verdict', { hasText: '40 times' }).waitFor(); // still there on the next visit
  await done();
});
