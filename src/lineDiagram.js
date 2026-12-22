'use strict';

/**
 * The site's large board: a printed-book diagram with the path of every move
 * drawn over it. Pure string building with no `fs`, so the build and the
 * browser draw it with the same code (src/browser/playLine.js replays it).
 * A page using it needs boardSvg.js's spriteDefsHtml() once, for the pieces
 * and the hatching.
 */

const { START_BOARD, applyUciMoves } = require('./chessPosition');
const { movePath, squareCentre, toUcis } = require('./openingMark');

const UNIT = 40;

function escapeAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function diagramPieces(board, { flip = false } = {}) {
  return Object.keys(board).map((square) => {
    const piece = board[square];
    const [cx, cy] = squareCentre(square, { unit: UNIT, flip });
    const id = `${piece === piece.toUpperCase() ? 'w' : 'b'}${piece.toLowerCase()}`;
    return `<use href="#${id}" x="${cx - UNIT / 2}" y="${cy - UNIT / 2}" width="${UNIT}" height="${UNIT}" data-sq="${square}"/>`;
  }).join('');
}

/** `lastOnly` draws just the newest move, for a position reached by many. */
function diagramLines(ucis, { flip = false, lastOnly = false } = {}) {
  return ucis.map((uci, i) => (lastOnly && i < ucis.length - 1 ? '' : `<g class="${i % 2 === 0 ? 'mk-w' : 'mk-b'}"><path pathLength="1" d="${movePath(uci, { unit: UNIT, flip })}"/></g>`)).join('');
}

function darkSquares() {
  let d = '';
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      if ((row + col) % 2 === 1) d += `M${col * UNIT} ${row * UNIT}h${UNIT}v${UNIT}h-${UNIT}z`;
    }
  }
  return d;
}

/**
 * @param {Array<{uci:string}|string>} line
 * @param {{flip?: boolean, label?: string, id?: string, lastOnly?: boolean}} [opts]
 */
function renderLineDiagram(line, { flip = false, label = '', id = '', lastOnly = false } = {}) {
  const ucis = toUcis(line);
  const board = applyUciMoves(START_BOARD, ucis);
  return `<svg class="diagram"${id ? ` id="${escapeAttr(id)}"` : ''} viewBox="-1.5 -1.5 323 323" role="img" aria-label="${escapeAttr(label)}" data-line="${ucis.join(' ')}"${flip ? ' data-flip="1"' : ''}><path class="diagram-paper" d="M0 0h320v320H0z"/><path class="diagram-dark" d="${darkSquares()}"/><g class="diagram-lines">${diagramLines(ucis, { flip, lastOnly })}</g><g class="diagram-pieces">${diagramPieces(board, { flip })}</g><path class="diagram-frame" d="M0 0h320v320H0z"/></svg>`;
}

module.exports = { UNIT, diagramPieces, diagramLines, renderLineDiagram };
