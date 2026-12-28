'use strict';

/**
 * Replays an opening on one of the site's own diagrams (src/lineDiagram.js):
 * each piece slides along its path while the path is drawn behind it. Built
 * on the Web Animations API, about 2 KB, no chess engine and no board
 * library. With reduced motion on, it jumps to the finished position.
 */

const { START_BOARD, applyUciMove, applyUciMoves } = require('../chessPosition');
const { squareCentre } = require('../openingMark');
const { UNIT, diagramPieces, diagramLines } = require('../lineDiagram');

const MOVE_MS = 420;
const PAUSE_MS = 170;

function reducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/** Slides one piece along its newly drawn path; `linesHtml` is every path, that one last. */
async function slideMove(svg, uci, linesHtml, flip) {
  const lines = svg.querySelector('.diagram-lines');
  const pieces = svg.querySelector('.diagram-pieces');
  const piece = pieces.querySelector(`[data-sq="${uci.slice(0, 2)}"]`);
  const from = squareCentre(uci.slice(0, 2), { unit: UNIT, flip });
  const to = squareCentre(uci.slice(2, 4), { unit: UNIT, flip });
  lines.innerHTML = linesHtml;
  const path = lines.lastElementChild.firstElementChild;
  const timing = { duration: MOVE_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' };
  path.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], timing);
  pieces.appendChild(piece);
  const slide = piece.animate([{ transform: 'none' }, { transform: `translate(${to[0] - from[0]}px, ${to[1] - from[1]}px)` }], timing);
  await slide.finished;
}

function createPlayer(svg) {
  const lines = svg.querySelector('.diagram-lines');
  const pieces = svg.querySelector('.diagram-pieces');
  let run = 0;

  function current() {
    return { ucis: (svg.getAttribute('data-line') || '').split(' ').filter(Boolean), flip: svg.hasAttribute('data-flip') };
  }

  function settle(ucis, flip) {
    lines.innerHTML = diagramLines(ucis, { flip });
    pieces.innerHTML = diagramPieces(applyUciMoves(START_BOARD, ucis), { flip });
  }

  function set(ucis, { flip = false, label = '' } = {}) {
    run += 1;
    svg.setAttribute('data-line', ucis.join(' '));
    if (flip) svg.setAttribute('data-flip', '1'); else svg.removeAttribute('data-flip');
    if (label) svg.setAttribute('aria-label', label);
    settle(ucis, flip);
  }

  async function play() {
    const { ucis, flip } = current();
    run += 1;
    const mine = run;
    if (reducedMotion() || !svg.animate) {
      settle(ucis, flip);
      return;
    }
    let board = START_BOARD;
    lines.innerHTML = '';
    pieces.innerHTML = diagramPieces(board, { flip });
    for (let i = 0; i < ucis.length; i += 1) {
      const uci = ucis[i];
      await new Promise((resolve) => { setTimeout(resolve, i === 0 ? 260 : PAUSE_MS); });
      if (mine !== run) return;
      try { await slideMove(svg, uci, diagramLines(ucis.slice(0, i + 1), { flip }), flip); } catch (err) { return; }
      if (mine !== run) return;
      board = applyUciMove(board, uci);
      pieces.innerHTML = diagramPieces(board, { flip });
    }
  }

  return { play, set };
}

module.exports = { createPlayer, slideMove, reducedMotion };
