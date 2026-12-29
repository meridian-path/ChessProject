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
const { dayNumber, placeOfDay } = require('../src/daily');
const { dailySummary, buildDailyPuzzles } = require('../src/dailyPuzzles');
const { SITE_CSS_SHIPPED, SITE_CSS_FILE } = require('../src/render');
const { BANDS, sampleEntries } = require('./helpers/sampleWinRates');
const { sampleAggregates } = require('./helpers/sampleAggregates');

const SCORES = {
  'italian-game': [51, 9000], 'scotch-game': [55, 9000], 'ruy-lopez': [53, 9000], 'london-system': [47, 9000],
  'caro-kann-defense': [49, 9000], 'french-defense': [46, 9000], 'sicilian-defense': [52, 9000], 'scandinavian-defense': [43, 9000],
};

/** The Scotch wins in bullet and the Italian in rapid; the Danish is a good gambit until 2000+. */
function aggregates() {
  const rapid = (pool) => pool === 'rapid_classical';
  return sampleAggregates([
    { side: 'white', line: 'e4 e5 Nf3 Nc6 d4', at: (band, pool) => [rapid(pool) ? 50 : 56, 9000] },
    { side: 'white', line: 'e4 e5 Nf3 Nc6 Bc4', at: (band, pool) => [rapid(pool) ? 58 : 50, 9000] },
    { side: 'white', line: 'd4 d5 c4', at: () => [54, 3000] },
    { side: 'white', line: 'e4 e5 d4 exd4 c3', at: (band) => (band === '2000+' ? [40, 200] : [58, 3000]) },
    { side: 'white', line: 'e4 e5 f4', at: (band) => [band === '2000+' ? 58 : 50, 3000] },
  ]);
}

function files() {
  const entries = sampleEntries(SCORES);
  // The order flips at 2000+, so switching rating has something to show.
  for (const e of entries) {
    const b = e.model.bands.find((x) => x.band === '2000+');
    b.scoreForSide = 100 - b.scoreForSide;
    [b.whitePct, b.blackPct] = [b.blackPct, b.whitePct];
  }
  const totals = Object.fromEntries(BANDS.map((b) => [b, { white: 48000, draws: 4000, black: 48000 }]));
  const built = buildRankedPages({ entries, totals, nav: STATIC_NAV, legalLinks: {}, dataDate: '2026-08-18', aggregates: aggregates() });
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

/** Today's five, as the page itself would load them. */
function todaysFive() {
  const { file, at } = placeOfDay(dayNumber(new Date()), dailySummary().totalDays);
  return JSON.parse(buildDailyPuzzles().files.find((f) => f.file === file).text)[at];
}

async function clickMove(page, uci) {
  await page.locator(`.move-from[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`.move-to[data-square="${uci.slice(2, 4)}"]`).click();
}

test('the daily five plays through, right and wrong, and remembers the round and the streak', { timeout: 60000 }, async () => {
  const five = todaysFive();
  const { page, done } = await open('/daily.html');
  for (let i = 0; i < 5; i += 1) {
    const q = five[i];
    await page.locator('.move-from').first().waitFor();
    const wrong = Object.keys(q.moves).find((m) => m !== q.line[0] && !q.moves[m].endsWith('#'));
    await clickMove(page, i === 1 ? wrong : q.line[0]);
    const verdict = await page.locator('.daily-after').textContent();
    if (i === 1) {
      assert.match(verdict, /^Not this time\./);
      assert.ok(verdict.includes(`You played ${q.moves[wrong]}. The best move is ${q.sans[0]}.`), verdict);
    } else {
      assert.ok(verdict.startsWith(`Right. ${q.sans[0]} is the best move.`), verdict);
    }
    assert.equal(await page.locator('.move-squares button').count(), 0, 'one try');
    if (i === 2) {
      await page.reload();
      await page.locator('.move-from').first().waitFor();
      assert.equal(await page.locator('.daily-marks .is-right, .daily-marks .is-wrong').count(), 3, 'three answers survive the reload');
    } else {
      await page.locator('.daily-after .action-link--primary').click();
    }
  }
  assert.equal(await page.locator('.daily-result').textContent(), '4/5');
  assert.match(await page.locator('#daily-play .subtitle').textContent(), /^Your streak is 1\. Five new ones tomorrow\.$/);
  await page.reload();
  assert.equal(await page.locator('.daily-result').textContent(), '4/5', 'a finished day stays finished');
  await page.locator('.daily-again').nth(1).click();
  assert.ok((await page.locator('.daily-after').textContent()).startsWith(`${five[1].sans[0]} is the best move.`));
  await page.getByRole('button', { name: 'Back to your score' }).click();
  assert.equal(await page.locator('.daily-result').textContent(), '4/5', 'looking again changes nothing');
  await done();
});

test('a daily position can be played by dragging or from the keyboard, and shows what comes next', { timeout: 60000 }, async () => {
  const [first, second] = todaysFive();
  // Tall enough that the whole board is in the window in any font.
  const { page, done } = await open('/daily.html', { viewport: { width: 1280, height: 1400 } });
  const from = page.locator(`.move-from[data-square="${first.line[0].slice(0, 2)}"]`);
  const box = await from.boundingBox();
  const middle = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(...middle);
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.locator('.daily-marks .is-right, .daily-marks .is-wrong').count(), 0, 'dropped off the board: no move');
  await page.mouse.move(...middle);
  await page.mouse.down();
  await page.mouse.move(middle[0] + 10, middle[1] + 10);
  const to = await page.locator(`.move-to[data-square="${first.line[0].slice(2, 4)}"]`).boundingBox();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.locator('.daily-verdict', { hasText: 'Right.' }).waitFor();
  await page.keyboard.press('Enter'); // the next button has the focus
  await page.locator(`.move-from[data-square="${second.line[0].slice(0, 2)}"]`).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.move-to').count(), 0, 'Escape puts the piece back');
  await page.keyboard.press('Enter');
  await page.locator(`.move-to[data-square="${second.line[0].slice(2, 4)}"]`).focus();
  await page.keyboard.press('Enter');
  await page.locator('.daily-verdict', { hasText: 'Right.' }).waitFor();
  if (second.line.length > 1) {
    await page.getByRole('button', { name: 'Show what comes next' }).click();
    const line = await page.locator('.daily-line').textContent();
    for (const san of second.sans) assert.ok(line.includes(san), `${san} is missing from ${line}`);
  }
  await done();
});

test('the homepage loads today’s first position when it comes into view', { timeout: 30000 }, async () => {
  const [first] = todaysFive();
  const { page, done } = await open('/');
  await page.locator('#home-daily').scrollIntoViewIfNeeded();
  await page.waitForFunction((san) => document.getElementById('home-daily-now').textContent.includes(` just played ${san}.`), first.last[1]);
  await done();
});

test('the ranking starts with every rating, re-sorts for one, says so in words, and keeps to one color', { timeout: 30000 }, async () => {
  const { page, done } = await open('/openings.html');
  const names = () => page.locator('#rank-body tr b').allTextContents();
  assert.equal((await names())[0], 'Scotch Game');
  assert.equal(await page.locator('#rank-tools [data-band="all"]').getAttribute('aria-pressed'), 'true');
  await page.locator('#rank-tools [data-band="2000+"]').click();
  assert.equal((await names())[0], 'Scandinavian Defense');
  assert.match(await page.locator('#rank-answer').textContent(), /^At 2000\+: For White .* For Black it’s the Scandinavian Defense/);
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
  await page.goto(`${base}/`);
  assert.equal(await page.locator('#hero [data-side="black"]').getAttribute('aria-pressed'), 'true', 'the color is still Black after coming back');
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
  assert.ok(await panel.locator('.video-credit a').count() === 2, 'the creator and the video are both linked');
  assert.deepEqual(asked, []);
  await panel.locator('.video-play').click();
  assert.match(await panel.locator('iframe').getAttribute('src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?/);
  await page.locator('#tl-next').click();
  assert.notEqual(await panel.locator('h2').textContent(), 'London System');
  assert.equal(await panel.locator('iframe').count(), 0, 'moving on stops the video');
  await page.keyboard.press('Escape');
  assert.equal(await panel.isVisible(), false);
  assert.doesNotMatch(page.url(), /#london-system/);
  await done();
});

test('Back closes an open panel on the tier list and stays on the page', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list.html');
  await page.locator('#tiers [data-slug="ruy-lopez"] a').click();
  await page.locator('#tl-next').click();
  assert.equal(await page.locator('#tl-dialog').evaluate((d) => d.open), true);
  await page.goBack();
  await page.waitForFunction(() => !document.getElementById('tl-dialog').open);
  assert.equal(page.url(), `${base}/chess-opening-tier-list.html`);
  await page.locator('#tiers [data-slug="ruy-lopez"] a').click();
  await page.locator('#tl-close').click();
  await page.waitForFunction(() => window.location.hash === '');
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

test('a visitor can make a tier list, keep it, move openings around and start over', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list-maker.html');
  const tier = (t) => page.locator(`[data-tier="${t}"] li`).evaluateAll((all) => all.map((li) => li.dataset.slug));
  const total = await page.locator('#tm-rest li').count();
  assert.equal(total, 8);
  assert.equal(await page.locator('#tm-save').isDisabled(), true);
  const first = await page.locator('#tm-name').textContent();
  await page.locator('[data-put="S"]').click();
  assert.notEqual(await page.locator('#tm-name').textContent(), first, 'the next opening comes up');
  await page.keyboard.press('b');
  assert.equal((await tier('S')).length, 1);
  assert.equal((await tier('B')).length, 1);
  assert.match(await page.locator('#tm-verdict').textContent(), /^You agree with the win rates on \d of 2 at 1600-1800\.$/);

  const [mover] = await tier('B');
  await page.locator(`[data-slug="${mover}"] button`).click();
  await page.locator('[data-put="S"]').click();
  assert.equal((await tier('S'))[1], mover);
  await page.locator('#tm-left').click();
  assert.equal((await tier('S'))[0], mover);

  await page.reload();
  assert.equal((await tier('S'))[0], mover, 'the list is still there after a reload');
  await page.locator('#tm-clear').click();
  assert.equal(await page.locator('#tm-rest li').count(), total);
  await page.locator('#tm-undo').click();
  assert.equal((await tier('S')).length, 2);

  await page.locator('#tm-fill').click();
  assert.match(await page.locator('#tm-verdict').textContent(), /on 8 of 8 /);
  assert.equal(await page.locator('#tm-name').textContent(), 'That’s all of them');
  await done();
});

test('every wrong letter in the tier list maker can be undone, one at a time', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list-maker.html');
  const name = () => page.locator('#tm-name').textContent();
  const first = await name();
  await page.locator('[data-put="S"]').click();
  const second = await name();
  await page.locator('[data-put="D"]').click();
  await page.locator('#tm-undo').click();
  assert.equal(await name(), second);
  await page.locator('#tm-undo').click();
  assert.equal(await name(), first);
  assert.equal(await page.locator('#tm-rest li').count(), 8);
  assert.equal(await page.locator('#tm-undo').isVisible(), false);
  await done();
});

test('openings can be dragged with a mouse, into a tier and out again', { timeout: 30000 }, async () => {
  // Tall enough that both ends of a drag stay in the window in any font.
  const { page, done } = await open('/chess-opening-tier-list-maker.html', { viewport: { width: 1280, height: 2400 } });
  const drag = async (from, to) => {
    const [a, b] = [await from.boundingBox(), await to.boundingBox()];
    await page.mouse.move(a.x + a.width / 2, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + 20, { steps: 5 });
    await page.mouse.up();
  };
  const italian = page.locator('[data-slug="italian-game"]');
  await drag(italian, page.locator('[data-tier="C"]'));
  assert.equal(await page.locator('[data-tier="C"] [data-slug="italian-game"]').count(), 1);
  await drag(italian, page.locator('#tm-rest'));
  assert.equal(await page.locator('#tm-rest [data-slug="italian-game"]').count(), 1);
  assert.equal(await page.locator('.tm-ghost').count(), 0);
  await done();
});

test('dragging an opening to the edge of a small window scrolls the page to the tiers', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list-maker.html', { viewport: { width: 1280, height: 600 } });
  const italian = page.locator('[data-slug="italian-game"]');
  await italian.scrollIntoViewIfNeeded();
  const from = await italian.boundingBox();
  const top = page.locator('[data-tier="S"]');
  assert.ok((await top.boundingBox()).y < 0, 'the top tier starts out of sight');
  await page.mouse.move(from.x + 40, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(700, 300, { steps: 4 });
  const still = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.scrollY), still, 'nothing scrolls away from the edges');
  await page.mouse.move(700, 10, { steps: 4 });
  await page.waitForFunction(() => document.querySelector('[data-tier="S"]').getBoundingClientRect().top > 100);
  const to = await top.boundingBox();
  await page.mouse.move(to.x + 30, to.y + 40, { steps: 3 });
  await page.mouse.up();
  assert.equal(await page.locator('[data-tier="S"] [data-slug="italian-game"]').count(), 1);
  const after = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.scrollY), after, 'letting go stops it');
  await done();
});

test('a list someone sent is read-only and leaves the visitor’s own alone, and the picture is a real one', { timeout: 30000 }, async () => {
  const { page, done } = await open('/chess-opening-tier-list-maker.html', { acceptDownloads: true });
  await page.locator('[data-put="A"]').click();
  const own = await page.evaluate(() => window.localStorage.getItem('rb.tierlist'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#tm-save').click()]);
  const png = require('fs').readFileSync(await download.path());
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.ok(png.length > 20000, 'something is drawn on it');

  await page.evaluate(() => { window.location.hash = 'list=bc..g..n'; });
  await page.locator('#tm-shared').waitFor();
  assert.deepEqual(await page.locator('[data-tier="S"] li').evaluateAll((all) => all.map((li) => li.dataset.slug)), ['scotch-game', 'ruy-lopez']);
  assert.equal(await page.locator('#tm-deal').isVisible(), false);
  assert.match(await page.locator('#tm-verdict').textContent(), /^This list agrees/);
  await page.locator('#maker [data-band="2000+"]').click();
  assert.match(page.url(), /#list=bc\.\.g\.\.n$/, 'the list stays in the address');
  assert.equal(await page.evaluate(() => window.localStorage.getItem('rb.tierlist')), own);
  await page.locator('#tm-own').click();
  assert.equal(await page.locator('[data-tier="A"] li').count(), 1);
  assert.equal(await page.locator('#tm-deal').isVisible(), true);
  await done();
});

// The last case is a device without the condensed headline face, where every
// heading is set about a third wider.
for (const [width, face] of [[320, null], [1280, null], [320, 'Verdana, sans-serif']]) {
  test(`nothing runs off the side of the screen at ${width} pixels${face ? ' in a wide fallback font' : ''}`, { timeout: 60000 }, async () => {
    const { page, done } = await open('/', { viewport: { width, height: 800 } });
    for (const path of ['/', '/openings.html', '/chess-opening-tier-list.html', '/chess-opening-tier-list-maker.html', '/daily.html', '/caro-kann-vs-french-defense.html', '/opening-strategy-by-time-control.html', '/chess-gambit-tier-list.html']) {
      await page.goto(base + path);
      if (face) await page.addStyleTag({ content: `:root { --font-display: ${face} !important; }` });
      const over = await page.evaluate(() => document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth);
      assert.ok(over <= 0, `${path} is ${over}px too wide`);
    }
    await done();
  });
}

test('the speeds page starts with all ratings and redraws every list for the one picked', { timeout: 60000 }, async () => {
  const { page, done } = await open('/opening-strategy-by-time-control.html');
  const first = (column) => page.locator(`#speed-white > div:nth-child(${column}) li b`).first().textContent();
  assert.deepEqual([await first(1), await first(3)], ['Scotch Game', 'Italian Game']);
  assert.match(await page.locator('#speed-changes').textContent(), /Too big for luck.*Italian Game/);
  await page.locator('.speed-tools [data-band="1600-1800"]').click();
  assert.equal(await page.locator('[aria-pressed="true"]').textContent(), '1600 to 1800');
  assert.equal(await page.locator('.speed-at').first().textContent(), 'at 1600-1800');
  assert.match(await page.locator('#speed-changes').textContent(), /openings at 1600-1800/);
  assert.equal(await first(1), 'Scotch Game');
  await page.reload();
  assert.equal(await page.locator('.speed-at').first().textContent(), 'at 1600-1800', 'the rating is remembered');
  await page.locator('.speed-tools [data-band="all"]').click();
  assert.equal(await page.locator('.speed-at').first().textContent(), 'all ratings');
  await done();
});

test('the gambit list re-sorts for a rating, and one short of games there loses its letter', { timeout: 60000 }, async () => {
  const { page, done } = await open('/chess-gambit-tier-list.html');
  const order = () => page.locator('#g-ranked-white > li').evaluateAll((els) => els.map((li) => `${li.querySelector('.g-tier').textContent} ${li.id}`));
  assert.deepEqual(await order(), ['S danish-gambit', 'A queens-gambit', 'B kings-gambit']);
  const all = await page.locator('[data-gambit]').count();
  await page.locator('.g-tools [data-band="2000+"]').click();
  assert.deepEqual(await order(), ['S kings-gambit', 'A queens-gambit']);
  assert.equal(await page.locator('#g-thin-white #danish-gambit .g-tier').textContent(), '');
  assert.match(await page.locator('#danish-gambit .g-score').textContent(), /^40\.0%±.*600 games$/);
  assert.match(await page.locator('#g-answer').textContent(), /^S tier for White: King’s\./);
  assert.equal(await page.locator('[data-gambit]').count(), all, 'nothing is lost in the move');
  await page.locator('.g-tools [data-band="all"]').click();
  assert.deepEqual(await order(), ['S danish-gambit', 'A queens-gambit', 'B kings-gambit']);
  await done();
});
