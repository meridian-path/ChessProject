'use strict';

/** The practice page in a real browser: the real page and the real bundle, with small decks made here. */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { chromium } = require('playwright');
const { Chess } = require('chess.js');
const { renderDrillHubPage } = require('../src/renderDrillHub');
const { buildDrillHubBundle, STATIC_NAV } = require('../src/buildStatic');
const { SITE_CSS_SHIPPED, SITE_CSS_FILE } = require('../src/render');

const san = (play, uci) => {
  const chess = new Chess();
  const move = (m) => chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  play.forEach(move);
  return move(uci).san;
};
const card = (kind, line, answerUci, others = []) => {
  const play = line.split(' ').filter(Boolean);
  const moves = [[answerUci, 5000, 0.5, 0.55], ...others].map(([uci, games, playedPct, score]) => ({ uci, san: san(play, uci), games, playedPct, score, half: 0.01 }));
  return { kind, play, answerUci, answerSan: san(play, answerUci), moves };
};
const ITALIAN = 'e2e4 e7e5 g1f3 b8c6 f1c4';
const deck = (slug, name, side, cards) => ({
  v: 1, slug, opening: slug.replace('vs-', ''), name, against: slug.startsWith('vs-'), side, eco: 'C50', href: 'italian-game.html', idea: 'Get the bishop to c4.', line: ITALIAN.split(' '), bands: { '1600-1800': cards, '2000+': cards.slice(0, -1) },
});
const DECKS = [
  deck('italian-game', 'Italian Game', 'white', [
    card('line', '', 'e2e4', [['d2d4', 4000, 0.4, 0.53]]),
    card('line', 'e2e4 e7e5', 'g1f3'),
    card('line', 'e2e4 e7e5 g1f3 b8c6', 'f1c4'),
    { ...card('reply', `${ITALIAN} f8c5`, 'c2c3', [['d2d3', 3000, 0.3, 0.545], ['e1g1', 1500, 0.15, 0.49]]), at: 'Giuoco Piano' },
    card('reply', `${ITALIAN} g8f6`, 'd2d3'),
  ]),
  deck('vs-italian-game', 'Against the Italian Game', 'black', [
    card('line', 'e2e4', 'e7e5'), card('line', 'e2e4 e7e5 g1f3', 'b8c6'), card('reply', ITALIAN, 'g8f6'),
  ]),
];

let server;
let browser;
let base;
test.before(async () => {
  const served = {
    '/drill.html': ['text/html', renderDrillHubPage({ nav: STATIC_NAV, legalLinks: {}, decks: DECKS })],
    '/drill-hub.js': ['text/javascript', buildDrillHubBundle()],
    [`/${SITE_CSS_FILE}`]: ['text/css', SITE_CSS_SHIPPED],
    ...Object.fromEntries(DECKS.map((d) => [`/data/drill/${d.slug}.json`, ['application/json', JSON.stringify(d)]])),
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

/** The page with a few verbs for playing it. Fails on any script error. */
async function open(hash = '', { storage = {}, ...options } = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  await context.addInitScript((items) => { if (!sessionStorage.seeded) { Object.entries(items).forEach(([k, v]) => localStorage.setItem(k, v)); sessionStorage.seeded = 1; } }, storage);
  await context.route((url) => url.origin !== base, (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(`${base}/drill.html${hash}`);
  const asks = (text) => page.locator('.practice-ask h2', { hasText: text }).waitFor();
  const type = async (move) => {
    await page.locator('#practice-typed:visible').waitFor();
    await page.waitForFunction(() => !document.querySelector('.practice-tools button:nth-child(3)').disabled);
    await page.fill('#practice-typed', move);
    await page.press('#practice-typed', 'Enter');
  };
  const says = (text) => page.locator('.practice-said', { hasText: text }).waitFor();
  const tool = (name) => page.locator('.practice-tools').getByRole('button', { name, exact: true });
  return { page, asks, type, says, tool, saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('rb.drill.v2') || '{"cards":[]}').cards), done: async () => { assert.deepEqual(errors, []); await context.close(); } };
}

test('a wrong move stays on the board until it is taken back, and another can be tried', { timeout: 30000 }, async () => {
  const { page, asks, type, says, tool, saved, done } = await open('#opening=italian-game');
  await asks('Your first move?');
  assert.equal(await tool('Go back').isDisabled(), true);
  await type('d4');
  await says('Not d4.');
  assert.doesNotMatch(await page.textContent('#practice-session'), /\be4\b/, 'the answer is not given away');
  assert.equal(await page.locator('.practice-moves table').count(), 0);
  await tool('Take it back').click();
  await says('Try another move.');
  await type('Nf3');
  await says('Not Nf3.');
  await page.locator('.practice-said').getByRole('button', { name: 'Take it back' }).click();
  await type('e4');
  await says('Right, e4.');
  await asks('They played 1... e5');
  const [first] = await saved();
  assert.equal(first.sm2.lapses, 1, 'a position counts once, by the first try');
  await done();
});

test('any position can be gone back to, and the round started over', { timeout: 30000 }, async () => {
  const { page, asks, type, tool, says, saved, done } = await open('#opening=italian-game');
  await type('e4');
  await asks('They played 1... e5');
  await type('Nf3');
  await asks('They played 2... Nc6');
  await tool('Go back').click();
  await asks('They played 1... e5');
  await page.waitForFunction(() => !document.querySelector('.practice-tools button').disabled);
  await page.locator('.practice-ask h2').focus();
  await page.keyboard.press('ArrowLeft');
  await asks('Your first move?');
  await page.getByRole('button', { name: 'Skip back ahead' }).click();
  await asks('They played 2... Nc6');
  const before = await saved();
  await tool('Start over').click();
  await asks('Your first move?');
  assert.match(await page.textContent('.practice-top'), /1 of 5/);
  await type('e4');
  await says('Right, e4.');
  assert.deepEqual((await saved()).map((c) => c.sm2), before.map((c) => c.sm2), 'playing it again the same day changes no review date');
  await done();
});

test('the answer is nowhere in the page before a try, and Hint and Show me give it in steps', { timeout: 30000 }, async () => {
  const { page, type, tool, says, done } = await open('#opening=italian-game');
  await type('e4');
  await type('Nf3');
  await type('Bc4');
  await page.locator('.practice-ask', { hasText: 'Giuoco Piano' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('.practice-tools button:nth-child(2)').disabled);
  assert.doesNotMatch(await page.locator('#practice-session').innerHTML(), /c2c3|\bc3\b|55\.0%/);
  await tool('Hint').click();
  await says('Move the pawn on c2.');
  await tool('Show me').click();
  await says('c3');
  await page.locator('.practice-moves table').waitFor();
  assert.match(await page.textContent('.practice-moves tr.is-answer'), /c3.*55\.0%/);
  await done();
});

test('another move that does as well is accepted, and the line goes on with the deck’s own', { timeout: 30000 }, async () => {
  const { page, type, says, done } = await open('#opening=italian-game');
  for (const m of ['e4', 'Nf3', 'Bc4', 'd3']) await type(m);
  await says('d3 is good too.');
  await page.locator('.practice-moves table').waitFor();
  assert.match(await page.textContent('.practice-moves'), /d3 \(you\)/);
  await done();
});

test('a round ends with a score, asks the missed ones again, and shows on the list', { timeout: 40000 }, async () => {
  const { page, type, says, tool, done } = await open();
  await page.click('[data-slug="italian-game"] a');
  await type('a3');
  await says('Not a3.');
  await tool('Take it back').click();
  for (const m of ['e4', 'Nf3', 'Bc4', 'c3']) await type(m);
  await page.getByRole('button', { name: 'Next line' }).click();
  await type('d3');
  await page.locator('.practice-said .action-link--primary').click();
  assert.match(await page.textContent('.practice-top'), /One more try/);
  await type('e4');
  await page.getByRole('button', { name: 'See how you did' }).click();
  assert.equal((await page.textContent('.practice-score')).replace(/\s/g, ''), '4/5');
  await page.goBack();
  await page.locator('#practice-hub').waitFor();
  assert.equal(await page.textContent('[data-slug="italian-game"] span'), '4 of 5 known');
  assert.match(await page.textContent('#practice-due'), /The next one is ready/);
  await page.getByRole('button', { name: 'Clear my progress' }).click();
  assert.equal(await page.textContent('[data-slug="italian-game"] span'), '5 positions');
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await page.textContent('[data-slug="italian-game"] span'), '4 of 5 known');
  await done();
});

test('playing against an opening turns the board and asks Black’s moves', { timeout: 30000 }, async () => {
  const { page, asks, type, done } = await open('#opening=vs-italian-game');
  await asks('They played 1. e4');
  assert.match(await page.textContent('.practice-ask p'), /They’re heading for the Italian Game\./);
  assert.match(await page.getAttribute('#practice, main > .sheet', 'class'), /pink/);
  await type('e5');
  await asks('They played 2. Nf3');
  await done();
});

test('a saved repertoire and the due positions can be practiced', { timeout: 30000 }, async () => {
  const root = { uci: null, children: [{ uci: 'd2d4', children: [{ uci: 'd7d5', children: [{ uci: 'c2c4', children: [] }] }] }] };
  const rep = { v: 1, id: 'r1', name: 'My gambit', side: 'white', band: '1600-1800', pool: 'blitz', created: '2026-12-01T00:00:00.000Z', updated: '2026-12-01T00:00:00.000Z', root };
  const { page, type, says, saved, done } = await open('', { storage: { 'rb.repertoires.v1': JSON.stringify([rep]) } });
  await page.getByRole('link', { name: 'My gambit' }).click();
  await type('e4');
  await says('isn’t the move in your repertoire');
  await page.locator('.practice-tools button').first().click();
  await type('d4');
  await type('c4');
  assert.equal((await saved()).length, 2);
  await page.evaluate(() => {
    const deck = JSON.parse(localStorage.getItem('rb.drill.v2'));
    deck.cards.forEach((c) => { c.sm2.dueAt = '2026-01-01T00:00:00.000Z'; });
    localStorage.setItem('rb.drill.v2', JSON.stringify(deck));
  });
  await page.goto(`${base}/drill.html`);
  await page.reload();
  await page.getByRole('link', { name: 'Review 2 positions' }).click();
  await page.locator('.practice-top', { hasText: 'Review' }).waitFor();
  await done();
});

test('the list can be searched and narrowed to one color, and a deck that won’t load says so', { timeout: 30000 }, async () => {
  const { page, done } = await open();
  await page.fill('#practice-search', 'italian against');
  assert.deepEqual(await page.$$eval('[data-slug]', (all) => all.filter((n) => n.offsetParent).map((n) => n.dataset.slug)), ['vs-italian-game']);
  await page.fill('#practice-search', 'zzz');
  await page.locator('#practice-none', { hasText: 'Nothing here matches' }).waitFor();
  await page.fill('#practice-search', '');
  await page.click('#practice-color [data-color="white"]');
  assert.deepEqual(await page.$$eval('[data-slug]', (all) => all.filter((n) => n.offsetParent).map((n) => n.dataset.slug)), ['italian-game']);
  await page.route('**/data/drill/*.json', (route) => route.fulfill({ status: 500, body: '' }));
  await page.click('[data-slug="italian-game"] a');
  await page.locator('[role="alert"]', { hasText: 'didn’t load' }).waitFor();
  await done();
});

test('on a phone nothing runs off the side, and a piece can be tapped to its square', { timeout: 30000 }, async () => {
  const { page, says, done } = await open('#opening=italian-game', { viewport: { width: 360, height: 740 }, hasTouch: true });
  await page.waitForFunction(() => document.querySelector('.practice-tools button:nth-child(3)') && !document.querySelector('.practice-tools button:nth-child(3)').disabled);
  const box = await page.locator('.practice-board svg').first().boundingBox();
  const tap = (file, rank) => page.touchscreen.tap(box.x + (box.width * (file + 0.5)) / 8, box.y + (box.height * (7 - rank + 0.5)) / 8);
  await tap(4, 1);
  await tap(4, 3);
  await says('Right, e4.');
  await page.locator('.practice-moves table').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await done();
});
