'use strict';

/** The repertoire builder in a real browser. The real page and script, on a few made-up positions. */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { buildRepertoireBuilderBundle, STATIC_NAV } = require('../src/buildStatic');
const { renderRepertoireBuilderPage } = require('../src/renderRepertoireBuilder');
const { posKeyFor, buildShard, shardKeyFor } = require('../src/bandShards');
const { SITE_CSS_SHIPPED, SITE_CSS_FILE } = require('../src/render');

/**
 * What people play, by line: each move as [White's wins, Black's wins]. A total
 * is written where some games went on with a move too rare to list.
 */
const PLAYED = {
  '': { e2e4: [31000, 29000], d2d4: [15500, 14500], total: 100000 },
  e2e4: { e7e5: [21600, 18400], c7c5: [9900, 10100], e7e6: [5000, 5000], total: 100000 },
  'e2e4,e7e5': { g1f3: [15000, 10000], f1c4: [5000, 5000], total: 40000 },
  'e2e4,c7c5': { g1f3: [6000, 6000], b1c3: [2400, 2600], total: 20000 },
  'e2e4,e7e5,g1f3': { b8c6: [2400, 2600], d7d6: [20, 0], total: 5020 },
};
const NAMES = [['e2e4', 'King’s Pawn Game'], ['e2e4,e7e5', 'King’s Pawn Game'], ['e2e4,c7c5', 'Sicilian Defense']];

function shards(band) {
  const files = {};
  for (const [line, { total, ...moves }] of Object.entries(PLAYED)) {
    const play = line ? line.split(',') : [];
    const white = Object.values(moves).reduce((n, [w]) => n + w, 0);
    (files[shardKeyFor(play)] ||= {})[posKeyFor(play).posKey] = [white, 0, total - white, Object.entries(moves).map(([uci, [w, b]]) => [uci, w, 0, b, 1700])];
  }
  return Object.fromEntries(Object.entries(files).map(([key, positions]) => [`/data/rep/${band}/${key}.json`,
    ['application/json', JSON.stringify(buildShard({ band, pool: 'blitz', retrieved: '2026-12-22', minGames: 50, maxPly: 16, positions }))]]));
}

let server;
let browser;
let base;
const asked = [];
test.before(async () => {
  const names = NAMES.map(([line, name]) => [posKeyFor(line.split(',')).fen.split(' ').slice(0, 4).join(' '), 'A00', name]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const served = {
    '/': ['text/html', '<!DOCTYPE html><title>elsewhere</title>'],
    '/repertoire-builder.html': ['text/html', renderRepertoireBuilderPage({ nav: STATIC_NAV, legalLinks: {} })],
    '/repertoire-builder.js': ['text/javascript', buildRepertoireBuilderBundle()],
    '/eco-reverse-lookup.json': ['application/json', JSON.stringify(names)],
    [`/${SITE_CSS_FILE}`]: ['text/css', SITE_CSS_SHIPPED],
    ...shards('1600-1800'),
  };
  server = http.createServer((req, res) => {
    asked.push(req.url);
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

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const BUILDER = '/repertoire-builder.html';
const LONG = { timeout: 30000 };

async function open(hash = '', options = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  await context.route((url) => url.origin !== base, (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  const asks = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('dialog', (d) => { asks.push(d.message()); (page.sayNo ? d.dismiss() : d.accept()); });
  await page.goto(base + BUILDER + hash);
  const row = (san) => page.locator('.rb-moves tbody tr').filter({ has: page.getByRole('button', { name: san, exact: true }) });
  return {
    page,
    context,
    asks,
    row,
    turn: (text) => page.locator('#rb-turn', { hasText: text }).waitFor(),
    // Leaves and comes back, like someone following another page's link.
    comeBack: async (to = '') => { await page.goto(`${base}/`); await page.goto(base + BUILDER + to); },
    pick: async (...sans) => {
      for (const san of sans) {
        await row(san).getByRole('button').click();
        await page.locator('#rb-line button[aria-current]', { hasText: san }).waitFor();
      }
    },
    line: async () => (await page.locator('#rb-line').innerText()).replace(/\s+/g, ' ').trim(),
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('rb.repertoires.v1') || '[]')),
    done: async () => { assert.deepEqual(errors, []); await context.close(); },
  };
}

const linesOf = (node, at = []) => (node.children.length === 0 ? [at.join(' ')] : node.children.flatMap((c) => linesOf(c, [...at, c.uci])));

/** Taps one square and then another on the board itself. */
async function moveOnBoard(page, from, to) {
  for (const square of [from, to]) {
    const box = await page.locator(`#rb-board [data-square="${square}"]`).first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
}

test('a stranger can move a piece straight away, and that starts and saves a repertoire', LONG, async () => {
  asked.length = 0;
  const { page, line, saved, turn, done } = await open();
  await page.locator('#rb-board svg').waitFor();
  assert.deepEqual(await saved(), [], 'looking around saves nothing');
  assert.equal(asked.includes('/eco-reverse-lookup.json'), false, 'the big list of names waits until there’s something to name');
  await moveOnBoard(page, 'e2', 'e4');
  await turn('Black’s replies');
  assert.equal(await line(), '1. e4');
  await page.locator('#rb-opening-name', { hasText: 'King’s Pawn Game' }).waitFor();
  await page.goto(`${base}/`); // at once
  const [rep] = await saved();
  assert.deepEqual([rep.name, rep.side, rep.band, linesOf(rep.root)], ['My repertoire', 'white', '1600-1800', ['e2e4']]);
  await done();
});

test('every score is yours, also on the other side’s moves, and stays yours as Black', LONG, async () => {
  const { page, row, pick, done } = await open();
  await pick('e4');
  assert.match(await row('e5').innerText(), /40\s+40,000 games\s+54\.0%\s+±0\.5/, 'White won 21,600 of 40,000');
  assert.match(await row('c5').innerText(), /49\.5%/);
  await page.getByRole('button', { name: 'Black', exact: true }).click();
  assert.match(await row('e4').innerText(), /48\.3%/, 'White won 31,000 of 60,000, so Black scored the rest');
  assert.match(await page.locator('.rb-source').innerText(), /Your score, as Black, is your wins plus half your draws\./);
  await pick('e4');
  assert.match(await row('e5').innerText(), /46\.0%/);
  await done();
});

test('the best common move is marked when it’s clear, and not when it’s close', LONG, async () => {
  const { page, row, pick, done } = await open();
  await row('e4').waitFor();
  assert.equal(await page.locator('.rb-tag').count(), 0);
  assert.match(await page.locator('.rb-source').innerText(), /The moves people play most score within 2 points of each other, so go with the one you like\./);
  await pick('e4', 'e5');
  await row('Nf3').waitFor();
  assert.match(await row('Nf3').innerText(), /Top score/);
  assert.equal(await page.locator('.rb-tag').count(), 1);
  await done();
});

test('it lists the replies you haven’t answered first, and says how many games you’re ready for', LONG, async () => {
  const { page, row, pick, turn, line, done } = await open();
  await pick('e4', 'e5', 'Nf3');
  const about = page.locator('#rb-about');
  // 1...e5 is 40 of 100 games. Nothing is answered on move 3.
  await about.getByText('At 1600-1800 you’re ready for 40 of 100 games up to move 2.').waitFor();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await pick('e4');
  await turn('Black’s replies');
  await row('c5').waitFor();
  assert.deepEqual(await page.locator('.rb-pick').allInnerTexts(), ['c5', 'e6', 'e5'], 'most common first, the answered one last');
  assert.match(await row('e5').innerText(), /Nf3/);
  assert.match(await row('c5').innerText(), /none yet/);

  await pick('c5', 'Nf3');
  await about.getByText('60 of 100 games').waitFor();
  // The biggest hole is now 1...e5 2.Nf3 Nc6: 40% of 5,000 in 5,020.
  await about.getByRole('button', { name: '1. e4 e5 2. Nf3 Nc6' }).click();
  await turn('Your move');
  assert.equal(await line(), '1. e4 e5 2. Nf3 Nc6');
  await done();
});

test('the repertoire reads as numbered moves, several to a row', LONG, async () => {
  const { page, pick, line, done } = await open('#moves=e2e4,e7e5,g1f3,b8c6,f1b5&color=white&name=Mine');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await pick('e4', 'c5');
  const rows = page.locator('#rb-tree li');
  const text = async (i) => (await rows.nth(i).evaluate((li) => [...li.children].filter((c) => c.tagName !== 'UL').map((c) => c.textContent).join(' '))).replace(/\s+/g, ' ');
  assert.equal(await text(0), '1. e4');
  assert.equal(await text(1), '1…e5 2. Nf3 Nc6 3. Bb5');
  assert.equal(await text(2), '1…c5 no answer yet');
  const tops = await rows.nth(1).locator('button').evaluateAll((all) => new Set(all.map((b) => Math.round(b.getBoundingClientRect().top))).size);
  assert.equal(tops, 1, 'one row');
  await rows.nth(1).getByRole('button', { name: 'Nf3' }).click();
  assert.equal(await line(), '1. e4 e5 2. Nf3');
  await page.getByRole('button', { name: 'Delete Nf3 and the 2 moves after it' }).click();
  assert.equal(await text(1), '1…e5 no answer yet');
  await done();
});

test('on a phone the board stays in view while you pick, with room for the moves', LONG, async () => {
  const { page, pick, row, done } = await open('', PHONE);
  await row('e4').getByRole('button').scrollIntoViewIfNeeded();
  await pick('e4');
  await row('e6').waitFor();
  const on = (selector) => page.locator(selector).evaluate((node) => { const r = node.getBoundingClientRect(); return [r.top, r.bottom]; });
  const [top] = await on('#rb-board');
  const [, bottom] = await on('.rb-moves');
  assert.ok(top >= 0 && bottom <= 844, `board from ${top}, moves down to ${bottom}`);
  await page.evaluate(() => window.scrollBy(0, 250));
  assert.ok((await on('#rb-board'))[0] >= 0, 'still there when the page scrolls');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0);
  await done();
});

test('a move of yours with a line behind it isn’t replaced without asking', LONG, async () => {
  const { page, pick, asks, line, saved, comeBack, done } = await open('#moves=e2e4,e7e5,g1f3&color=white&name=Mine');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  page.sayNo = true;
  await page.locator('.rb-pick', { hasText: 'd4' }).click();
  assert.deepEqual(asks, ['Play d4 here in place of e4? That deletes e4 and the 2 moves after it.']);
  assert.equal(await page.locator('#rb-where').isVisible(), false, 'still at the start');
  page.sayNo = false;
  await pick('d4');
  await page.locator('#rb-note', { hasText: 'd4 took the place of e4.' }).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await comeBack();
  assert.deepEqual(linesOf((await saved())[0].root), ['e2e4 e7e5 g1f3']);
  assert.equal(await line(), '');
  await done();
});

test('an opening from the row starts it, and undo goes back more than one step', LONG, async () => {
  const { page, line, saved, pick, done } = await open();
  await page.getByRole('link', { name: 'Caro-Kann Defense' }).first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('#rb-starters').getByRole('link', { name: 'Caro-Kann Defense' }).isVisible(), false, 'Black’s openings wait for Black');
  await page.locator('#rb-starters').getByRole('link', { name: 'Italian Game' }).click();
  await page.locator('#rb-line', { hasText: 'Bc4' }).waitFor();
  assert.equal(await line(), '1. e4 e5 2. Nf3 Nc6 3. Bc4');
  assert.equal(await page.locator('#rb-current-name').innerText(), 'Italian Game');
  assert.equal(await page.locator('#rb-starters').isVisible(), false);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await pick('e4', 'c5');
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.click();
  assert.equal(await line(), '1. e4');
  await undo.click();
  assert.equal(await undo.isDisabled(), true, 'stepping back and forth changed nothing, so there’s nothing to undo');
  assert.equal(await page.locator('#rb-starters').isVisible(), true);
  assert.deepEqual((await saved())[0].root.children, []);
  await done();
});

test('links with moves still work: they start one, find one that has them, or ask', LONG, async () => {
  const { page, line, saved, comeBack, done } = await open('#moves=e2e4,e7e5,g1f3&color=white&name=King%27s%20Knight');
  assert.equal(await line(), '1. e4 e5 2. Nf3');
  await comeBack('#moves=e2e4,e7e5&color=white&name=Again');
  assert.equal(await line(), '1. e4 e5');
  assert.deepEqual((await saved()).map((r) => r.name), ['King\'s Knight'], 'the same moves don’t make a second one');

  // A different opening with White: it could go in there, or be its own.
  await comeBack('#moves=e2e4,c7c5,g1f3&color=white&name=Sicilian');
  await page.locator('#rb-notice', { hasText: '1. e4 c5 2. Nf3 isn’t in your repertoires yet. Where should it go?' }).waitFor();
  assert.equal((await saved()).length, 1, 'nothing is saved before the answer');
  await page.locator('#rb-notice').getByRole('button', { name: 'King\'s Knight' }).click();
  assert.deepEqual((await saved()).map((r) => linesOf(r.root)), [['e2e4 e7e5 g1f3', 'e2e4 c7c5 g1f3']]);

  await comeBack('#moves=d2d4,d7d5&color=white&name=Two');
  await page.locator('#rb-notice').getByRole('button', { name: 'King\'s Knight' }).click();
  await page.locator('#rb-note', { hasText: 'You already play a different move from here' }).waitFor();
  await comeBack('#moves=d2d4,d7d5&color=white&name=Two');
  await page.locator('#rb-notice').getByRole('button', { name: 'A new one' }).click();
  assert.deepEqual((await saved()).map((r) => r.name), ['King\'s Knight', 'Two']);

  await comeBack('#moves=e2e5&color=white&name=x');
  await page.locator('#rb-board svg').waitFor();
  assert.equal((await saved()).length, 2, 'a made-up link is ignored');
  await comeBack('#moves=&color=black&name=First%20move'); // what the report links to for a mistake on move 1
  assert.equal(await page.getByRole('button', { name: 'Black', exact: true }).getAttribute('aria-pressed'), 'true');
  await done();
});

test('repertoires saved by the old page open, and practice still finds them', LONG, async () => {
  const old = { v: 1, name: 'Old one', band: '1600-1800', pool: 'blitz', created: '2026-09-01T00:00:00.000Z' };
  const branch = (uci, ...children) => ({ uci, children });
  const list = [
    { ...old, id: 'rep_a', side: 'white', updated: '2026-09-01T00:00:00.000Z', root: branch(null, branch('e2e4', branch('e7e5', branch('g1f3')))) },
    { ...old, id: 'rep_b', name: 'Newer', side: 'black', updated: '2026-10-01T00:00:00.000Z', root: branch(null, branch('e2e4', branch('c7c5'))) },
  ];
  const { page, comeBack, saved, done } = await open();
  await page.evaluate((all) => localStorage.setItem('rb.repertoires.v1', JSON.stringify(all)), list);
  await comeBack();
  assert.equal(await page.locator('#rb-current-name').innerText(), 'Newer', 'the last one worked on');
  assert.equal(await page.getByRole('link', { name: 'Practice these moves' }).getAttribute('href'), 'drill.html#mine=rep_b');
  await page.locator('#rb-current').selectOption('rep_a');
  assert.equal(await page.getByRole('link', { name: 'Practice these moves' }).getAttribute('href'), 'drill.html#mine=rep_a');
  await page.getByRole('button', { name: 'Black', exact: true }).click();
  assert.equal(await page.locator('#rb-current-name').innerText(), 'Newer');
  await page.getByRole('button', { name: 'Delete it' }).click();
  assert.deepEqual((await saved()).map((r) => r.id), ['rep_a']);
  await done();
});

test('a saved PGN brings the repertoire back after the browser forgets it', LONG, async () => {
  const { page, pick, saved, comeBack, done } = await open('#moves=e2e4,e7e5,g1f3&color=white&name=My%20%22best%22%20lines', { acceptDownloads: true });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await pick('e4', 'c5', 'Nf3');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as PGN' }).click()]);
  const pgn = fs.readFileSync(await download.path(), 'utf8');
  const [before] = await saved();
  await page.evaluate(() => localStorage.clear());
  await comeBack();

  await page.getByRole('button', { name: 'Load a PGN' }).click();
  await page.getByLabel('Paste it here').fill('1. e4 e5 2. Ke4');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.locator('#rb-load-status', { hasText: 'valid PGN' }).waitFor();
  await page.getByLabel('Paste it here').fill(pgn);
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.locator('#rb-load-status', { hasText: 'I read 5 moves.' }).waitFor();
  await page.getByRole('button', { name: 'Load it' }).click();
  await page.locator('#rb-note', { hasText: '5 moves loaded.' }).waitFor();
  const [after] = await saved();
  assert.deepEqual([after.name, after.side, linesOf(after.root)], [before.name, 'white', linesOf(before.root)]);
  await done();
});

test('it says why when the games run out, the count ends or the scores don’t load', LONG, async () => {
  const { page, row, pick, comeBack, context, done } = await open('#moves=e2e4,e7e5,g1f3&color=white&name=Italian', PHONE);
  await row('Nc6').waitFor();
  assert.doesNotMatch(await page.locator('.rb-source').innerText(), /A dash/, 'nothing here has one yet');
  await page.getByRole('button', { name: 'Show 1 rarer move' }).click();
  await row('d6').waitFor();
  assert.match(await row('d6').innerText(), /under 1\s+20 games\s+–/, '20 wins out of 20 is not a score of 100%');
  assert.match(await page.locator('.rb-source').innerText(), /A dash means fewer than 30 games/);
  await pick('Nc6');
  const moves = page.locator('#rb-moves');
  await moves.getByText(/Fewer than 50 games at 1600-1800 reached this position.*The position before it had 5,020\./).waitFor();

  await page.evaluate(() => localStorage.clear());
  await comeBack('#moves=a2a3,h7h6,b2b3&color=white&name=Odd');
  await moves.getByText('Too few games at 1600-1800 get this far').waitFor();
  await page.evaluate(() => localStorage.clear());
  await comeBack('#moves=e2e4,e7e5,g1f3,b8c6,f1c4,f8c5,c2c3,g8f6,d2d3,d7d6,e1g1,e8g8,f1e1,a7a6,a2a4,c5a7&color=black&name=Long');
  await moves.getByText('I count the first 8 moves of each game.').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, 'eight moves fit a phone');

  await context.route('**/data/rep/**', (route) => route.abort());
  await page.evaluate(() => localStorage.clear());
  await comeBack('#moves=e2e4&color=white&name=Offline');
  await moves.getByText('The scores didn’t load.').waitFor();
  await done();
});

test('two tabs don’t save over each other', LONG, async () => {
  const { page, context, pick, saved, done } = await open('#moves=e2e4&color=white&name=First');
  const second = await context.newPage();
  await second.goto(`${base}${BUILDER}#moves=d2d4,d7d5&color=black&name=Second`);
  await second.locator('#rb-current-name', { hasText: 'Second' }).waitFor();
  await second.close();
  await pick('c5');
  assert.deepEqual((await saved()).map((r) => r.name).sort(), ['First', 'Second']);
  await done();
});

test('the page credits the pieces, and its row of openings are real lines', () => {
  const html = renderRepertoireBuilderPage({ nav: STATIC_NAV, legalLinks: {} });
  assert.match(html, /Cburnett chess set/);
  assert.match(html, /href="#moves=e2e4,e7e5,g1f3,b8c6,f1c4&amp;color=white&amp;name=Italian%20Game"/);
  assert.doesNotMatch(html, / style="/);
});
