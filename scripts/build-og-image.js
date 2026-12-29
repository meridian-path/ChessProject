'use strict';

/**
 * Draws the site's share pictures and the home-screen icon, all from the
 * same marks and colors the pages use. Run by hand when the artwork or the
 * list of openings changes, then commit what it writes under assets/:
 *
 *   node scripts/build-og-image.js
 *
 * No picture carries a number, so a data refresh never makes one wrong.
 * buildStatic.js only copies these files; it never needs a browser itself.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { DESIGN_TOKENS, THEME_ROLES, designTokensCss } = require('../src/render');
const { openingMarkSvg } = require('../src/openingMark');
const { OPENINGS } = require('../src/openings');
const { MATCHUPS } = require('../src/matchups');
const { GAMBITS } = require('../src/gambits');
const { playLine } = require('../src/positionCounts');
const { socialImageFile } = require('../src/socialImages');
const { packOgImageFilename } = require('../src/renderPackPages');
const { PACK_CATALOGUE } = require('../src/buildPackPages');

const ASSETS_DIR = path.join(__dirname, '..', 'assets');
const FAVICON = fs.readFileSync(path.join(ASSETS_DIR, 'favicon.svg'), 'utf8');
const WIDTH = 1200;
const HEIGHT = 630;

const CSS = `
:root { ${designTokensCss(DESIGN_TOKENS)}\n${designTokensCss(THEME_ROLES.light)} }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; font-family: var(--font-sans); color: var(--on-canary); background: var(--sheet-canary); }
body.pink { background: var(--sheet-pink); color: var(--on-pink); }
.opening-mark { display: block; width: 100%; height: auto; overflow: visible; }
.mk path, .mk circle { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.mk-field { stroke: currentColor; stroke-width: 1.2; stroke-linecap: round; opacity: 0.4; }
.mk .mk-case { stroke: currentColor; stroke-width: 5.6; }
.mk circle.mk-case { stroke-width: 2.8; fill: currentColor; }
.mk .mk-core { stroke: var(--mark-core); stroke-width: 2.8; }
.mk .mk-line { stroke: currentColor; stroke-width: 4.4; }
.mk .mk-dot { fill: currentColor; stroke: none; }
.mk-w .mk-dot { fill: var(--mark-core); }
h1 { font: bold condensed 128px/0.92 var(--font-display); }
.brand { display: flex; align-items: center; gap: 18px; font: bold condensed 38px/1 var(--font-display); }
.brand svg { width: 52px; height: 52px; }
.one { display: grid; grid-template-columns: 510px 1fr; gap: 64px; height: 100%; padding: 60px; }
.one > div { display: flex; flex-direction: column; justify-content: space-between; }
.two { display: grid; grid-template-columns: 1fr 1fr; height: 520px; }
.two > div { display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 26px 30px 30px; }
.two .opening-mark { width: 360px; }
.two > div + div { border-left: 4px solid; }
.foot { display: flex; justify-content: space-between; align-items: center; height: 110px; padding: 0 44px; background: var(--on-canary); color: #fff; }
.grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 0; }
.grid > div { padding: 26px; background: var(--sheet-canary); color: var(--on-canary); }
.grid > .pink { background: var(--sheet-pink); color: var(--on-pink); }
.band { display: flex; align-items: center; justify-content: space-between; padding: 0 44px; }
.letters { display: flex; justify-content: space-between; padding: 24px 60px 0; font: bold condensed 330px/0.9 var(--font-display); }
.maker { display: grid; grid-template-columns: 150px 1fr; height: 450px; background: #fff; }
.maker > b { display: grid; place-items: center; background: var(--on-canary); color: #fff; font: bold condensed 104px/1 var(--font-display); }
.maker > div { display: flex; gap: 10px; padding: 8px 10px; border-bottom: 3px solid var(--on-canary); }
.maker > div > div { height: 131px; width: 131px; padding: 8px; background: var(--sheet-canary); color: var(--on-canary); }
.maker > div > .pink { background: var(--sheet-pink); color: var(--on-pink); }
.boxes { display: flex; gap: 26px; padding: 70px 60px 50px; }
.boxes i { width: 128px; height: 128px; border: 9px solid; }
.boxes i.on { background: currentColor; }
`;

const brand = `<div class="brand">${FAVICON}Repertoire Builder</div>`;

function page(body, className = '') {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${CSS}</style></head><body class="${className}">${body}</body></html>`;
}

/** Straight quotes are for code; a picture is typography. */
function typographic(text) {
  return text.replace(/(\w)'/g, '$1’');
}

/** Long names step down so the longest word still fits its column. */
function fitted(text, widest, column) {
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length));
  return Math.min(widest, Math.floor(column / (longest * 0.47)));
}

function openingHtml(opening) {
  const flip = opening.side === 'black';
  const name = typographic(opening.name);
  return page(`<div class="one">${openingMarkSvg(opening.line, { flip })}<div><h1 style="font-size:${fitted(name, 132, 500)}px">${name}</h1>${brand}</div></div>`, flip ? 'pink' : '');
}

function matchupHtml(matchup) {
  const half = (slug, label) => {
    const o = OPENINGS.find((x) => x.slug === slug);
    return `<div>${openingMarkSvg(o.line, { flip: o.side === 'black' })}<h1 style="font-size:92px;white-space:nowrap">${label}</h1></div>`;
  };
  const black = OPENINGS.find((o) => o.slug === matchup.a).side === 'black';
  return page(`<div class="two">${half(matchup.a, matchup.short[0])}${half(matchup.b, matchup.short[1])}</div><div class="foot"><span style="font:bold condensed 46px/1 var(--font-display)">Win rates at every rating, compared</span>${brand}</div>`, black ? 'pink' : '');
}

// Two rows of six. The openings added to the list later aren't in this picture.
function allMarksHtml(headline) {
  const cells = OPENINGS.slice(0, 12).map((o) => `<div${o.side === 'black' ? ' class="pink"' : ''}>${openingMarkSvg(o.line, { flip: o.side === 'black' })}</div>`).join('');
  return page(`<div class="grid">${cells}</div><div class="foot" style="height:230px"><h1 style="font-size:76px;max-width:760px">${headline}</h1>${brand}</div>`);
}

function tierListHtml() {
  return page(`<div class="letters"><span>S</span><span>A</span><span>B</span><span>C</span><span>D</span></div><div class="foot" style="position:absolute;bottom:0;width:100%;height:230px"><h1 style="font-size:84px">Chess opening<br>tier list</h1>${brand}</div>`);
}

/** Six gambits for each color. No tier letters: which one a gambit gets is up to the data. */
function gambitsHtml() {
  const cells = ['white', 'black'].flatMap((side) => GAMBITS.filter((g) => g.side === side).slice(0, 6))
    .map((g) => `<div${g.side === 'black' ? ' class="pink"' : ''}>${openingMarkSvg(playLine(g.line).moves, { flip: g.side === 'black' })}</div>`).join('');
  return page(`<div class="grid">${cells}</div><div class="foot" style="height:230px"><h1 style="font-size:112px">Gambit tier list</h1>${brand}</div>`);
}

function tierMakerHtml() {
  const rows = [['S', 0, 5, 8], ['A', 1, 6, 3, 10, 7], ['B', 2, 9, 4, 11]];
  const cards = (picks) => picks.map((i) => {
    const o = OPENINGS[i];
    return `<div${o.side === 'black' ? ' class="pink"' : ''}>${openingMarkSvg(o.line, { flip: o.side === 'black' })}</div>`;
  }).join('');
  return page(`<div class="maker">${rows.map(([tier, ...picks]) => `<b>${tier}</b><div>${cards(picks)}</div>`).join('')}</div><div class="foot" style="position:absolute;bottom:0;width:100%;height:180px"><h1 style="font-size:76px">Make your own<br>opening tier list</h1>${brand}</div>`);
}

function dailyHtml() {
  return page(`<div class="boxes"><i class="on"></i><i class="on"></i><i></i><i class="on"></i><i></i></div><h1 style="padding:0 60px;font-size:150px">The daily five</h1><div class="foot" style="position:absolute;bottom:0;width:100%"><span style="font:bold condensed 46px/1 var(--font-display)">Find the best move</span>${brand}</div>`);
}

function trapHtml(headline) {
  // The Fried Liver, after White's knight takes on f7.
  const line = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5', 'g5f7'].map((uci) => ({ uci }));
  return page(`<div class="one">${openingMarkSvg(line)}<div><h1 style="font-size:104px">${headline}</h1>${brand}</div></div>`);
}

function packHtml(def) {
  const flip = def.color === 'black';
  return page(`<div class="one">${openingMarkSvg([def.firstMoveUci], { flip })}<div><h1 style="font-size:84px">${typographic(def.title).replace(/-/g, '\u2011')}</h1><p style="font-size:34px;line-height:1.35">Printable repertoire pack</p>${brand}</div></div>`, flip ? 'pink' : '');
}

function appIconHtml() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>*{margin:0}svg{display:block;width:180px;height:180px}</style></head><body>${FAVICON}</body></html>`;
}

function pictures() {
  return [
    ['og-default.png', allMarksHtml('A chess repertoire that wins at your rating')],
    ...OPENINGS.map((o) => [socialImageFile(o.slug), openingHtml(o)]),
    ...MATCHUPS.map((m) => [socialImageFile(m.slug), matchupHtml(m)]),
    [socialImageFile('openings'), allMarksHtml('Chess opening win rates, ranked')],
    [socialImageFile('chess-opening-tier-list'), tierListHtml()],
    [socialImageFile('chess-opening-tier-list-maker'), tierMakerHtml()],
    [socialImageFile('chess-gambit-tier-list'), gambitsHtml()],
    [socialImageFile('daily'), dailyHtml()],
    [socialImageFile('chess-opening-traps'), trapHtml('Opening traps, and who falls for them')],
    [socialImageFile('chess-opening-trap-quiz'), trapHtml('Would you fall for it?')],
    ...PACK_CATALOGUE.map((def) => [packOgImageFilename(def.id), packHtml(def)]),
  ];
}

async function main() {
  fs.mkdirSync(path.join(ASSETS_DIR, 'social'), { recursive: true });
  const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {});
  try {
    const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    // Name files on the command line to redraw only those.
    const only = process.argv.slice(2);
    for (const [file, html] of pictures().filter(([name]) => only.length === 0 || only.includes(name))) {
      await tab.setContent(html);
      await tab.screenshot({ path: path.join(ASSETS_DIR, file) });
    }
    await tab.setViewportSize({ width: 180, height: 180 });
    await tab.setContent(appIconHtml());
    await tab.screenshot({ path: path.join(ASSETS_DIR, 'apple-touch-icon.png') });
  } finally {
    await browser.close();
  }
  console.log('Pictures written. Commit them with the change that needed them.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('build-og-image failed:', err.message);
    process.exitCode = 1;
  });
}

module.exports = { pictures, appIconHtml };
