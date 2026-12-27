'use strict';

/**
 * The interactive pages in a real browser: the daily five played to the end,
 * the ranking and homepage re-ranked, the tier list switched. The real pages
 * and the real bundles, served locally.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { indexPage, buildPageScript, PAGE_SCRIPTS, STATIC_NAV } = require('../src/buildStatic');
const { buildRankedPages } = require('../src/rankedPages');
const { SITE_CSS_SHIPPED, SITE_CSS_FILE } = require('../src/render');
const { BANDS, sampleEntries } = require('./helpers/sampleWinRates');

const SCORES = {
  'italian-game': [51, 9000], 'scotch-game': [55, 9000], 'ruy-lopez': [53, 9000], 'london-system': [47, 9000],
  'caro-kann-defense': [49, 9000], 'french-defense': [46, 9000], 'sicilian-defense': [52, 9000], 'scandinavian-defense': [43, 9000],
};

function files() {
  const entries = sampleEntries(SCORES);
  // The order flips at 2000+, so switching rating has something to show.
  for (const e of entries) {
    const b = e.model.bands.find((x) => x.band === '2000+');
    b.scoreForSide = 100 - b.scoreForSide;
    [b.whitePct, b.blackPct] = [b.blackPct, b.whitePct];
  }
  const totals = Object.fromEntries(BANDS.map((b) => [b, { white: 48000, draws: 4000, black: 48000 }]));
  const built = buildRankedPages({ entries, totals, nav: STATIC_NAV, legalLinks: {}, dataDate: '2026-08-18' });
  return Object.fromEntries([
    ['/', ['text/html', indexPage(entries, 'drill.html')]],
    [`/${SITE_CSS_FILE}`, ['text/css', SITE_CSS_SHIPPED]],
    ...built.pages.map((p) => [`/${p.file}`, ['text/html', p.html]]),
    ...built.files.map((f) => [`/${f.file}`, [f.file.endsWith('.json') ? 'application/json' : 'text/plain', f.text]]),
    ...Object.entries(PAGE_SCRIPTS).map(([file, entry]) => [`/${file}`, ['text/javascript', buildPageScript(entry)]]),
  ]);
}

let server;
let browser;
let base;

test.before(async () => {
  const served = files();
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

/** A page that reaches nothing outside this test and fails on any script error. */
async function open(path, options = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  await context.route((url) => url.origin !== base, (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(base + path);
  return { page, errors, done: async () => { assert.deepEqual(errors, []); await context.close(); } };
}

test('the daily five plays through, remembers the round after a reload, and counts the streak', { timeout: 60000 }, async () => {
  const { page, done } = await open('/daily.html');
  for (let i = 0; i < 5; i += 1) {
    await page.locator('.daily-option').first().click();
    await page.locator('.daily-after button').waitFor();
    const numbers = await page.locator('.daily-number').allTextContents();
    assert.equal(numbers.length, 2);
    for (const n of numbers) assert.match(n, /^\d+\.\d%$/);
    assert.equal(await page.locator('.daily-option.is-lower').count(), 1);
    if (i === 2) {
      await page.reload();
      await page.locator('.daily-option').first().waitFor();
      assert.equal(await page.locator('.daily-marks .is-right, .daily-marks .is-wrong').count(), 3, 'three answers survive the reload');
    } else {
      await page.locator('.daily-after button').click();
    }
  }
  const total = await page.locator('.daily-result').textContent();
  assert.match(total, /^[0-5]\/5$/);
  const right = await page.locator('.daily-marks .is-right').count();
  assert.equal(total, `${right}/5`);
  assert.match(await page.locator('#daily-play .subtitle').textContent(), /Day one of a new streak/);
  await page.reload();
  assert.equal(await page.locator('.daily-result').textContent(), total, 'a finished day stays finished');
  await done();
});

test('the ranking re-sorts for another rating and keeps to one color', { timeout: 30000 }, async () => {
  const { page, done } = await open('/openings.html');
  const names = () => page.locator('#rank-body tr b').allTextContents();
  assert.equal((await names())[0], 'Scotch Game');
  await page.locator('#rank-tools [data-band="2000+"]').click();
  assert.equal((await names())[0], 'Scandinavian Defense');
  await page.locator('#rank-tools [data-side="white"]').click();
  assert.deepEqual(await names(), ['London System', 'Italian Game', 'Ruy Lopez', 'Scotch Game']);
  await done();
});

test('the homepage switches color and rating, and the choice carries to the tier list', { timeout: 30000 }, async () => {
  const { page, done } = await open('/');
  await page.locator('.hero-controls [data-side="black"]').click();
  assert.equal(await page.locator('.hero-name').first().textContent(), 'Sicilian Defense');
  await page.locator('.hero-controls [data-band="2000+"]').click();
  assert.equal(await page.locator('.hero-name').first().textContent(), 'Scandinavian Defense');
  // A new rating re-ranks the list but leaves the opening you were looking at on the board.
  assert.equal(await page.locator('#hero-open').getAttribute('href'), 'sicilian-defense.html');
  await page.locator('.hero-row').first().click();
  assert.equal(await page.locator('#hero-open').getAttribute('href'), 'scandinavian-defense.html');
  await page.goto(`${base}/chess-opening-tier-list.html`);
  assert.equal(await page.locator('.tl-controls [data-band][aria-pressed="true"]').textContent(), '2000+');
  await done();
});

test('the tier list moves openings between tiers, opens one in a panel, and asks YouTube for nothing until play', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list.html');
  const asked = [];
  page.on('request', (req) => { if (/youtu/.test(req.url())) asked.push(req.url()); });
  const names = (tier, side) => page.locator(`[data-tier="${tier}"] [data-side="${side}"] b`).allTextContents();
  const visible = () => page.locator('.tl-tile:visible').count();
  assert.deepEqual(await names('S', 'white'), ['Scotch Game', 'Ruy Lopez']);
  assert.equal(await visible(), 8);
  await page.locator('.tl-controls [data-band="2000+"]').click();
  assert.equal((await names('S', 'white'))[0], 'London System');
  assert.equal(await page.locator('.tl-at').first().textContent(), 'at 2000+');

  await page.locator('[data-slug="london-system"] a').click();
  const panel = page.locator('#tl-dialog');
  assert.equal(await panel.locator('h2').textContent(), 'London System');
  assert.equal(await panel.locator('.tl-ladder li').count(), 6);
  assert.equal(await panel.locator('.tl-ladder .is-on b').textContent(), 'S');
  assert.match(page.url(), /#london-system$/);
  assert.ok(await panel.locator('.tl-credit a').count() === 2, 'the creator and the video are both linked');
  assert.deepEqual(asked, []);
  await panel.locator('.tl-watch').click();
  assert.match(await panel.locator('iframe').getAttribute('src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?/);
  await page.locator('#tl-next').click();
  assert.notEqual(await panel.locator('h2').textContent(), 'London System');
  assert.equal(await panel.locator('iframe').count(), 0, 'moving on stops the video');
  await page.keyboard.press('Escape');
  assert.equal(await panel.isVisible(), false);
  assert.doesNotMatch(page.url(), /#london-system/);
  await done();
});

test('a link to an opening opens it, and a phone shows one color at a time', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list.html#french-defense', { viewport: { width: 375, height: 800 } });
  assert.equal(await page.locator('#tl-dialog h2').textContent(), 'French Defense');
  await page.locator('#tl-close').click();
  assert.equal(await page.locator('.tl-tile:visible').count(), 4);
  assert.equal(await page.locator('[data-slug="french-defense"]').isVisible(), true);
  await page.locator('.tl-controls [data-side="white"]').click();
  assert.equal(await page.locator('[data-slug="french-defense"]').isVisible(), false);
  await page.evaluate(() => { window.location.hash = 'sicilian-defense'; });
  await page.locator('#tl-dialog h2', { hasText: 'Sicilian Defense' }).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-slug="sicilian-defense"]').isVisible(), true, 'a link followed on the open page works too');
  await done();
});

// The last case is a device without the condensed headline face, where every
// heading is set about a third wider.
for (const [width, face] of [[320, null], [1280, null], [320, 'Verdana, sans-serif']]) {
  test(`nothing runs off the side of the screen at ${width} pixels${face ? ' in a wide fallback font' : ''}`, { timeout: 60000 }, async () => {
    const { page, done } = await open('/', { viewport: { width, height: 800 } });
    for (const path of ['/', '/openings.html', '/chess-opening-tier-list.html', '/daily.html', '/caro-kann-vs-french-defense.html']) {
      await page.goto(base + path);
      if (face) await page.addStyleTag({ content: `:root { --font-display: ${face} !important; }` });
      const over = await page.evaluate(() => document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth);
      assert.ok(over <= 0, `${path} is ${over}px too wide`);
    }
    await done();
  });
}
