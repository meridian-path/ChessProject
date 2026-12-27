'use strict';

/**
 * Draws a finished tier list as a picture, 1080 pixels wide, for posting.
 * The boards are the ones already on the page, put into one standalone SVG
 * with their colors written out; the words are drawn straight on the canvas,
 * which has the page's fonts. Always in the light colors.
 */

const { TIER_NAMES } = require('../tierMaker');

const WIDTH = 1080;
const RAIL = 132;
const GAP = 10;
const HEADER = 132;
const FOOTER = 104;
const INK = '#141310';
const PAPER = '#F2F1EE';
const SHEET = { white: '#FFEAB0', black: '#FFB6C4' };
const NAME_SIZE = 25;

const BOARD_CSS = '.diagram-paper{fill:#fff}.diagram-dark{fill:url(#hatch) #C9C8C3}.hatch-line{stroke:#141310;stroke-width:1.6}.diagram-frame{fill:none;stroke:#141310;stroke-width:2.5}.diagram-lines path{fill:none;stroke-width:11;stroke-linecap:round;stroke-linejoin:round}.diagram-lines .mk-w path{stroke:#385EE6}.diagram-lines .mk-b path{stroke:#D12018}';

/** As many lines as the name needs; it is never cut. */
function wrap(ctx, text, width) {
  const lines = [''];
  text.split(' ').forEach((word) => {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (!lines[lines.length - 1] || ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  });
  return lines;
}

function layOut(list, columns) {
  const tile = (WIDTH - RAIL - GAP * (columns + 1)) / columns;
  const height = tile + NAME_SIZE * 3;
  let y = HEADER;
  const rows = TIER_NAMES.map((tier) => {
    const lines = Math.max(1, Math.ceil(list[tier].length / columns));
    const row = { tier, y, height: list[tier].length > 0 ? lines * (height + GAP) + GAP : 128 };
    row.tiles = list[tier].map((slug, i) => ({ slug, x: RAIL + GAP + (i % columns) * (tile + GAP), y: y + GAP + Math.floor(i / columns) * (height + GAP) }));
    y += row.height;
    return row;
  });
  return { rows, tile, tileHeight: height, height: Math.round(y + FOOTER) };
}

/** The biggest boards that still make a picture no taller than a 4:5 post. */
function bestLayout(list) {
  const options = [4, 5, 6, 7, 8].map((columns) => layOut(list, columns));
  return options.find((o) => o.height <= 1350) || options[options.length - 1];
}

function boardsImage(layout, boardOf) {
  const { tile } = layout;
  const serialize = (node) => new XMLSerializer().serializeToString(node);
  const inside = (node) => [...node.childNodes].map(serialize).join('');
  const defs = inside(document.querySelector('#cm-chessboard-sprite svg')) + serialize(document.querySelector('#tl-empty'));
  const boards = layout.rows.flatMap((row) => row.tiles.map((t) => `<svg x="${t.x + 9}" y="${t.y + 9}" width="${tile - 18}" height="${tile - 18}" viewBox="-1.5 -1.5 323 323">${inside(boardOf(t.slug))}</svg>`)).join('');
  // The sprite's groups are drawn only where a board uses them.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${layout.height}"><style>${BOARD_CSS}</style><defs>${defs}</defs>${boards}</svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return image.decode().then(() => image);
}

/**
 * @param {object} opts
 * @param {object} opts.list slugs per tier
 * @param {Map<string,{name:string, side:string}>} opts.openings
 * @param {(slug:string) => SVGElement} opts.boardOf the board on the page
 * @param {string} opts.note the line at the bottom right
 * @returns {Promise<Blob>}
 */
async function drawPicture({ list, openings, boardOf, note }) {
  const layout = bestLayout(list);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  const family = getComputedStyle(document.querySelector('h1')).fontFamily;
  const font = (size) => { ctx.font = `bold condensed ${size}px ${family}`; };
  const fitted = (text, size, width) => {
    font(size);
    const wide = ctx.measureText(text).width;
    if (wide > width) font(Math.floor((size * width) / wide));
  };

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, WIDTH, layout.height);
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  fitted('My chess opening tier list', 84, WIDTH - 72);
  ctx.fillText('My chess opening tier list', 36, HEADER / 2 + 4);

  // Every name in one size, small enough for the longest word.
  font(NAME_SIZE);
  const words = layout.rows.flatMap((row) => row.tiles.flatMap((t) => openings.get(t.slug).name.split(' ')));
  const widest = Math.max(1, ...words.map((w) => ctx.measureText(w).width));
  const nameSize = Math.min(NAME_SIZE, Math.floor((NAME_SIZE * (layout.tile - 18)) / widest));

  layout.rows.forEach((row) => {
    ctx.fillStyle = INK;
    ctx.fillRect(0, row.y, WIDTH, 3);
    ctx.fillRect(0, row.y, RAIL, row.height);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, row.y, RAIL, 1);
    ctx.textAlign = 'center';
    font(104);
    ctx.fillText(row.tier, RAIL / 2, row.y + row.height / 2 + 6);
    ctx.textAlign = 'left';
    row.tiles.forEach((t) => {
      const opening = openings.get(t.slug);
      ctx.fillStyle = SHEET[opening.side];
      ctx.fillRect(t.x, t.y, layout.tile, layout.tileHeight);
      ctx.fillStyle = INK;
      font(nameSize);
      wrap(ctx, opening.name, layout.tile - 18).forEach((line, i) => ctx.fillText(line, t.x + 9, t.y + layout.tile + 8 + i * nameSize * 0.98));
    });
  });

  const top = layout.height - FOOTER;
  ctx.fillStyle = INK;
  ctx.fillRect(0, top, WIDTH, FOOTER);
  ctx.fillStyle = PAPER;
  font(40);
  ctx.fillText('repertoire-builder.com', 36, top + FOOTER / 2 + 2);
  const left = 36 + ctx.measureText('repertoire-builder.com').width + 40;
  ctx.textAlign = 'right';
  fitted(note, 30, WIDTH - 36 - left);
  ctx.fillText(note, WIDTH - 36, top + FOOTER / 2 + 2);

  ctx.drawImage(await boardsImage(layout, boardOf), 0, 0);
  return new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no picture'))), 'image/png'); });
}

module.exports = { drawPicture };
