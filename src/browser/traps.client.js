'use strict';

/**
 * The opening traps page: re-ranks the list for the visitor's rating and
 * plays each trap, and the way out of it, on that trap's own board.
 */

const { boardFromFen } = require('../chessPosition');
const { rankRows } = require('../trapRank');
const { readBandState, writeBandState, onBandStateChange } = require('./bandState.client');
const { createMoveBoard, wait } = require('./moveBoard');
const { reducedMotion } = require('./playLine');

const data = JSON.parse(document.getElementById('traps-data').textContent);
const list = document.getElementById('trap-rank');
const buttons = [...document.querySelectorAll('.trap-head [data-band]')];
const bySlug = new Map(data.map((trap) => [trap.slug, trap]));
let shown = (buttons.find((b) => b.getAttribute('aria-pressed') === 'true') || {}).dataset.band;

function rank(band) {
  if (band === shown || !data[0].bands[band]) return;
  shown = band;
  buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === band)));
  list.innerHTML = rankRows(data, band);
}

buttons.forEach((b) => b.addEventListener('click', () => writeBandState({ ...readBandState(), band: b.dataset.band })));
onBandStateChange((next) => rank(next.band));
rank(readBandState().band);

document.querySelectorAll('[data-trap]').forEach((box) => {
  const trap = bySlug.get(box.dataset.trap);
  const said = box.firstElementChild.getAttribute('aria-label');
  let run = 0;
  box.parentElement.querySelectorAll('[data-play]').forEach((button) => button.addEventListener('click', async () => {
    run += 1;
    const mine = run;
    const board = createMoveBoard(box, { board: boardFromFen(trap.fen), flip: trap.by === 'black', blackFirst: trap.by === 'white', label: said });
    for (const uci of trap[button.dataset.play]) {
      if (!reducedMotion()) await wait(420);
      if (mine !== run) return;
      await board.play(uci);
    }
    if (mine === run) board.setLabel(`${button.dataset.play === 'punish' ? 'The trap' : 'The way out'}, played to the end. The moves are written next to the board.`);
  }));
});
