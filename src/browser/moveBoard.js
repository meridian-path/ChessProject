'use strict';

/**
 * A board you can move on, laid over one of the site's own diagrams. Pieces
 * that can move are real buttons, so it works by click, by dragging, by touch,
 * from the keyboard and with a screen reader. The legal moves are handed in,
 * so there is no chess engine here.
 */

const { applyUciMoves } = require('../chessPosition');
const { squareCentre } = require('../openingMark');
const { UNIT, diagramLines, diagramPieces, renderPositionDiagram } = require('../lineDiagram');
const { slideMove, reducedMotion } = require('./playLine');

const PIECES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
const DRAG_AFTER = 5;

function wait(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/**
 * @param {HTMLElement} root emptied and filled
 * @param {{board: object, flip: boolean, blackFirst: boolean, label: string}} opts
 *   `blackFirst` when the first move played on it will be Black's
 */
function createMoveBoard(root, { board, flip, blackFirst, label }) {
  const played = [];
  root.classList.add('move-board');
  root.innerHTML = renderPositionDiagram(board, { flip, label });
  const svg = root.firstElementChild;
  const layer = document.createElement('div');
  layer.className = 'move-squares';
  root.append(layer);
  let selected = null;
  let hold = null;
  let suppressClick = false;
  let stopAsking = null;

  const now = () => applyUciMoves(board, played);
  const linesHtml = (ucis) => diagramLines(ucis, { flip, blackFirst });

  function settle() {
    svg.querySelector('.diagram-lines').innerHTML = linesHtml(played);
    svg.querySelector('.diagram-pieces').innerHTML = diagramPieces(now(), { flip });
  }

  /** Plays a move on the board, sliding the piece unless it was dragged there. */
  async function play(uci, { slide = true } = {}) {
    if (slide && !reducedMotion() && svg.animate) {
      try { await slideMove(svg, uci, linesHtml([...played, uci]), flip); } catch (err) { /* replaced while sliding */ }
    }
    played.push(uci);
    settle();
  }

  function undo() {
    played.pop();
    settle();
  }

  function place(node, square) {
    const [x, y] = squareCentre(square, { unit: 100, flip });
    node.style.left = `${(x - 50) / 8}%`;
    node.style.top = `${(y - 50) / 8}%`;
  }

  function squareAt(clientX, clientY) {
    const box = layer.getBoundingClientRect();
    const col = Math.floor(((clientX - box.left) / box.width) * 8);
    const row = Math.floor(((clientY - box.top) / box.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return `${'abcdefgh'[flip ? 7 - col : col]}${flip ? row + 1 : 8 - row}`;
  }

  let answer = () => {};

  /** Stops waiting for a move. The promise from ask() then never settles. */
  function cancel() {
    if (stopAsking) stopAsking();
    stopAsking = null;
    answer = () => {};
    selected = null;
    hold = null;
    layer.replaceChildren();
  }

  /** Points out the piece on a square, while a move is being asked for. */
  function hint(square) {
    layer.querySelectorAll('.move-from').forEach((node) => node.classList.toggle('is-hint', node.dataset.square === square));
  }

  /** Waits for one legal move. @param {Record<string,string>} moves uci to its written name */
  function ask(moves) {
    return new Promise((resolve) => {
      const position = now();
      const byPiece = new Map();
      Object.keys(moves).forEach((uci) => byPiece.set(uci.slice(0, 2), [...(byPiece.get(uci.slice(0, 2)) || []), uci]));

      function finish(uci, opts) {
        cancel();
        play(uci, opts).then(() => resolve(uci));
      }
      stopAsking = () => document.removeEventListener('keydown', onKey);
      answer = (uci) => finish(uci);

      function select(square) {
        layer.querySelectorAll('.move-to').forEach((node) => node.remove());
        layer.querySelectorAll('.move-from').forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.square === square)));
        selected = square;
        if (!square) return;
        const after = layer.querySelector(`[data-square="${square}"]`);
        after.after(...byPiece.get(square).map((uci) => {
          const to = uci.slice(2, 4);
          const taken = position[to];
          const node = document.createElement('button');
          node.type = 'button';
          node.className = `move-to${taken ? ' is-capture' : ''}`;
          node.dataset.square = to;
          node.setAttribute('aria-label', taken ? `Take the ${PIECES[taken.toLowerCase()].toLowerCase()} on ${to}` : `Move to ${to}`);
          place(node, to);
          node.addEventListener('click', () => finish(uci));
          return node;
        }));
      }

      function onKey(event) {
        if (event.key !== 'Escape' || !selected) return;
        const was = layer.querySelector(`.move-from[data-square="${selected}"]`);
        select(null);
        if (was) was.focus();
      }
      document.addEventListener('keydown', onKey);

      function letGo(event) {
        if (!hold) return;
        const { node, piece, moved, id } = hold;
        if (event.pointerId !== id) return;
        hold = null;
        if (!moved) return;
        // The click that follows a drag must not pick the piece up again.
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        node.classList.remove('is-held');
        piece.removeAttribute('transform');
        const to = event.type === 'pointerup' ? squareAt(event.clientX, event.clientY) : null;
        const uci = byPiece.get(node.dataset.square).find((m) => m.slice(2, 4) === to);
        if (uci) finish(uci, { slide: false });
      }

      layer.replaceChildren(...[...byPiece.keys()].map((square) => {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'move-from';
        node.dataset.square = square;
        node.setAttribute('aria-pressed', 'false');
        node.setAttribute('aria-label', `${PIECES[position[square].toLowerCase()]} on ${square}`);
        place(node, square);
        node.addEventListener('click', () => {
          if (!suppressClick) select(selected === square ? null : square);
        });
        node.addEventListener('pointerdown', (event) => {
          if (event.button !== 0) return;
          hold = { node, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, piece: svg.querySelector(`.diagram-pieces [data-sq="${square}"]`) };
          node.setPointerCapture(event.pointerId);
        });
        node.addEventListener('pointermove', (event) => {
          if (!hold || event.pointerId !== hold.id) return;
          const [dx, dy] = [event.clientX - hold.x, event.clientY - hold.y];
          if (!hold.moved) {
            if (Math.hypot(dx, dy) < DRAG_AFTER) return;
            hold.moved = true;
            select(square);
            node.classList.add('is-held');
            hold.piece.parentNode.append(hold.piece);
          }
          const scale = (UNIT * 8) / layer.getBoundingClientRect().width;
          hold.piece.setAttribute('transform', `translate(${dx * scale} ${dy * scale})`);
        });
        node.addEventListener('pointerup', letGo);
        node.addEventListener('pointercancel', letGo);
        return node;
      }));
    });
  }

  return { play, undo, ask, cancel, hint, answer: (uci) => answer(uci), setLabel: (text) => svg.setAttribute('aria-label', text) };
}

module.exports = { createMoveBoard, wait };
