'use strict';

/** The bullet, blitz and rapid page: redraws its lists for another rating. */

const { columnsHtml, changesHtml, everyHtml } = require('../speedRank');
const { readBandState, savedBand, writeBandState, onBandStateChange } = require('./bandState.client');

const data = JSON.parse(document.getElementById('speed-data').textContent);
const buttons = [...document.querySelectorAll('.speed-tools [data-band]')];
const ALL = 'all';
let shown = ALL;

function show(view) {
  if (view === shown || !data.views[view]) return;
  shown = view;
  buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === view)));
  // Written by the build for every rating (src/renderSpeeds.js).
  document.getElementById('speed-answer').innerHTML = data.views[view].answer;
  document.querySelectorAll('.speed-at').forEach((span) => { span.textContent = data.views[view].at; });
  ['white', 'black'].forEach((side) => { document.getElementById(`speed-${side}`).innerHTML = columnsHtml(data, view, side); });
  document.getElementById('speed-changes').innerHTML = changesHtml(data, view);
  document.getElementById('speed-every').innerHTML = everyHtml(data, view);
}

buttons.forEach((b) => b.addEventListener('click', () => {
  const { band } = b.dataset;
  if (band !== ALL) writeBandState({ ...readBandState(), band });
  show(band);
}));
onBandStateChange((next) => show(next.band));
// A rating somebody has picked before, here or on another page. Everyone else starts with all of them.
show(savedBand() || ALL);
