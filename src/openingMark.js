'use strict';

/**
 * The site's own way of drawing an opening: the paths its pieces take, on an
 * empty 8x8 field. White's moves are open lines and Black's are solid ones,
 * the same way printed diagrams tell the two sets of pieces apart. The same
 * paths are drawn over the full board on an opening's page, so the small
 * mark in a list and the large diagram are recognisably one picture.
 *
 * Pure string building, no I/O and no DOM: used by the static build, by
 * scripts/buildOpeningArt.js and (through esbuild) in the browser.
 */

const FILES = 'abcdefgh';

/** Centre of a square on a board whose squares are `unit` wide. */
function squareCentre(square, { unit = 10, flip = false } = {}) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  const col = flip ? 7 - file : file;
  const row = flip ? rank : 7 - rank;
  return [col * unit + unit / 2, row * unit + unit / 2];
}

function round(n) {
  return Number(n.toFixed(2));
}

/**
 * The path one move travels. Knights turn a rounded corner, two squares and
 * then one, because that is how the move is taught and it keeps a knight
 * readable at 40 pixels. Everything else runs straight.
 */
function movePath(uci, opts = {}) {
  const unit = opts.unit || 10;
  const [x1, y1] = squareCentre(uci.slice(0, 2), opts);
  const [x2, y2] = squareCentre(uci.slice(2, 4), opts);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const isKnight = Math.abs(Math.abs(dx) - Math.abs(dy)) === unit && Math.abs(dx) + Math.abs(dy) === unit * 3;
  if (!isKnight) return `M${round(x1)} ${round(y1)}L${round(x2)} ${round(y2)}`;
  const r = unit * 0.55;
  const tall = Math.abs(dy) > Math.abs(dx);
  const cx = tall ? x1 : x2;
  const cy = tall ? y2 : y1;
  const ax = tall ? cx : cx - Math.sign(dx) * r;
  const ay = tall ? cy - Math.sign(dy) * r : cy;
  const bx = tall ? cx + Math.sign(dx) * r : cx;
  const by = tall ? cy : cy + Math.sign(dy) * r;
  return `M${round(x1)} ${round(y1)}L${round(ax)} ${round(ay)}Q${round(cx)} ${round(cy)} ${round(bx)} ${round(by)}L${round(x2)} ${round(y2)}`;
}

/** `line` may hold UCI strings or {uci} objects. */
function toUcis(line) {
  return line.map((ply) => (typeof ply === 'string' ? ply : ply.uci));
}

/**
 * The strokes for a line, in playing order. Each move is two elements for
 * White (a dark casing and a light core) and one for Black, plus the square
 * it lands on.
 */
function markStrokes(line, opts = {}) {
  const unit = opts.unit || 10;
  return toUcis(line).map((uci, i) => {
    const d = movePath(uci, opts);
    const [x, y] = squareCentre(uci.slice(2, 4), opts);
    const white = i % 2 === 0;
    const r = round(unit * 0.34);
    return white
      ? `<g class="mk mk-w"><path class="mk-case" d="${d}"/><circle class="mk-case" cx="${round(x)}" cy="${round(y)}" r="${r}"/><path class="mk-core" d="${d}"/><circle class="mk-dot" cx="${round(x)}" cy="${round(y)}" r="${r}"/></g>`
      : `<g class="mk mk-b"><path class="mk-line" d="${d}"/><circle class="mk-dot" cx="${round(x)}" cy="${round(y)}" r="${r}"/></g>`;
  }).join('');
}

function fieldDots(unit = 10) {
  let d = '';
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) d += `M${col * unit + unit / 2} ${row * unit + unit / 2}h0`;
  }
  return `<path class="mk-field" d="${d}"/>`;
}

/**
 * @param {Array<string|{uci:string}>} line
 * @param {{flip?: boolean, className?: string, label?: string}} [opts]
 *   Decorative unless `label` is given: next to the opening's own name a
 *   second announcement of it only gets in a screen reader's way.
 */
function openingMarkSvg(line, { flip = false, className = '', label = '' } = {}) {
  const cls = ['opening-mark', className].filter(Boolean).join(' ');
  const a11y = label ? `role="img" aria-label="${label.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="${cls}" viewBox="0 0 80 80" ${a11y}>${fieldDots()}${markStrokes(line, { flip })}</svg>`;
}

module.exports = { squareCentre, movePath, markStrokes, fieldDots, openingMarkSvg, toUcis };
