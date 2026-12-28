'use strict';

const { boardFromFen, applyUciMove } = require('./chessPosition');
const { renderPositionDiagram } = require('./lineDiagram');

/** The homepage's picture of one of the daily positions. Used by the build and in the browser. */
function dailyTeaser(q) {
  const [mover, other] = q.side === 'white' ? ['White', 'Black'] : ['Black', 'White'];
  const text = `${other} just played ${q.last[1]}. What should ${mover} play?`;
  const svg = renderPositionDiagram(applyUciMove(boardFromFen(q.board), q.last[0]), { ucis: [q.last[0]], flip: q.side === 'black', blackFirst: q.side === 'white', label: text });
  return { text, svg };
}

module.exports = { dailyTeaser };
