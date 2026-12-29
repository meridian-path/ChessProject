'use strict';

/** openings.html: re-ranks the table for another rating or color. */

const { atBand } = require('../ratingBands');
const { openingMarkSvg } = require('../openingMark');
const { readBandState, savedBand, writeBandState, onBandStateChange } = require('./bandState.client');

const data = JSON.parse(document.getElementById('rank-data').textContent);
const tools = document.getElementById('rank-tools');
const body = document.getElementById('rank-body');
const caption = document.getElementById('rank-caption');
const answer = document.getElementById('rank-answer');
const note = document.getElementById('rank-note');
const rowsByHref = new Map([...body.rows].map((row) => [row.querySelector('a').getAttribute('href'), row]));
const ALL = 'all';
const state = { band: ALL, side: '' };

function makeRow(opening) {
  const row = document.createElement('tr');
  if (opening.side === 'black') row.className = 'is-black';
  row.innerHTML = '<td class="num rank-pos"></td><td><a class="rank-name"><span><b></b><span class="rank-moves"><span></span><span class="rank-side"></span></span></span></a></td><td class="rank-split"><svg class="wdl-bar" viewBox="0 0 100 12" preserveAspectRatio="none" role="img"><rect class="wdl-seg--win" x="0" y="0" height="12"></rect><rect class="wdl-seg--draw" y="0" height="12"></rect></svg></td><td class="num rank-games"></td><td class="num rank-wins"></td><td class="num rank-score"></td>';
  const link = row.querySelector('a');
  link.href = opening.href;
  link.insertAdjacentHTML('afterbegin', openingMarkSvg(opening.line, { flip: opening.side === 'black' }));
  row.querySelector('b').textContent = opening.name.replace(/(\w)'/g, '$1’');
  row.querySelector('.rank-moves').firstChild.textContent = opening.moves;
  row.querySelector('.rank-side').textContent = `, for ${opening.side === 'white' ? 'White' : 'Black'}`;
  return row;
}

function fill(row, cell, position) {
  row.querySelector('.rank-pos').textContent = position;
  row.querySelector('.rank-games').textContent = cell.games.toLocaleString('en-US');
  row.querySelector('.rank-wins').textContent = `${cell.win.toFixed(1)}%`;
  row.querySelector('.rank-score').textContent = `${cell.score.toFixed(1)}%`;
  const bar = row.querySelector('.wdl-bar');
  bar.setAttribute('aria-label', `${cell.win.toFixed(1)}% won, ${cell.draw.toFixed(1)}% drawn, ${cell.loss.toFixed(1)}% lost`);
  bar.querySelector('.wdl-seg--win').setAttribute('width', cell.win);
  const draw = bar.querySelector('.wdl-seg--draw');
  draw.setAttribute('x', cell.win);
  draw.setAttribute('width', cell.draw);
}

function render() {
  tools.querySelectorAll('[data-band]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === state.band)));
  tools.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === state.side)));
  const ranked = data.rows
    .filter((r) => r.bands[state.band] && (!state.side || r.side === state.side))
    .sort((a, b) => b.bands[state.band].score - a.bands[state.band].score || b.bands[state.band].games - a.bands[state.band].games);
  body.replaceChildren(...ranked.map((opening, i) => {
    if (!rowsByHref.has(opening.href)) rowsByHref.set(opening.href, makeRow(opening));
    const row = rowsByHref.get(opening.href);
    fill(row, opening.bands[state.band], i + 1);
    return row;
  }));
  const who = state.side ? `Openings for ${state.side === 'white' ? 'White' : 'Black'}` : 'Openings';
  caption.textContent = `${who} ranked by score${state.band === ALL ? ', all ratings' : ` ${atBand(state.band)}`}`;
  // Written by the build for every rating (src/renderOpenings.js).
  answer.innerHTML = data.text[state.band].answer;
  note.innerHTML = data.text[state.band].note;
}

tools.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.band && button.dataset.band !== ALL) {
    const { band } = button.dataset;
    writeBandState({ ...readBandState(), band });
    if (state.band !== band) { state.band = band; render(); }
  } else if (button.dataset.band) {
    state.band = ALL;
    render();
  }
  else {
    state.side = button.dataset.side;
    render();
  }
});
onBandStateChange((next) => {
  if (!data.bands.includes(next.band) || next.band === state.band) return;
  state.band = next.band;
  render();
});

// A rating somebody has picked before, here or on another page. Everyone else starts with all of them.
const saved = savedBand();
if (data.bands.includes(saved)) {
  state.band = saved;
  render();
}
