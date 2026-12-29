'use strict';

/** The gambit tier list: sorts the same entries for another rating. */

const { orderAt, numbersText } = require('../gambitRank');
const { flip } = require('./flip');
const { readBandState, savedBand, writeBandState, onBandStateChange } = require('./bandState.client');

const data = JSON.parse(document.getElementById('g-data').textContent);
const buttons = [...document.querySelectorAll('.g-tools [data-band]')];
const items = new Map([...document.querySelectorAll('[data-gambit]')].map((li) => [li.dataset.gambit, li]));
const ALL = 'all';
let shown = ALL;

const SIDES = ['white', 'black'].map((side) => {
  const [ranked, thin] = [`g-ranked-${side}`, `g-thin-${side}`].map((id) => document.getElementById(id));
  return { side, ranked, thin, slugs: [...ranked.children, ...thin.children].map((li) => li.dataset.gambit) };
});

function show(view, { animate = false } = {}) {
  if (view === shown || !data[view]) return;
  shown = view;
  const { answer, average, cells } = data[view];
  buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === view)));
  // Written by the build for every rating (src/renderGambits.js).
  document.getElementById('g-answer').innerHTML = answer;
  flip(animate ? [...items.values()] : [], () => SIDES.forEach(({ side, ranked, thin, slugs }) => {
    document.getElementById(`g-average-${side}`).textContent = average[side];
    slugs.forEach((slug) => {
      const li = items.get(slug);
      const [big, small] = numbersText(cells[slug]);
      li.querySelector('.g-tier').textContent = cells[slug][0] || '';
      li.querySelector('.g-score b').textContent = big;
      li.querySelector('.g-score span').textContent = small;
    });
    const order = orderAt(cells, slugs);
    ranked.append(...order.ranked.map((slug) => items.get(slug)));
    thin.append(...order.thin.map((slug) => items.get(slug)));
    thin.previousElementSibling.hidden = order.thin.length === 0;
  }));
}

buttons.forEach((b) => b.addEventListener('click', () => {
  const { band } = b.dataset;
  if (band !== ALL) writeBandState({ ...readBandState(), band });
  show(band, { animate: true });
}));
onBandStateChange((next) => show(next.band));
// A rating somebody has picked before, here or on another page. Everyone else starts with all of them.
show(savedBand() || ALL);
