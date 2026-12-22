'use strict';

/** The tier list: shows one rating at a time, starting with the visitor's own. */

const { readBandState, writeBandState, onBandStateChange } = require('./bandState.client');

const links = [...document.querySelectorAll('.tier-switch a')];

function show(band) {
  if (!links.some((a) => a.dataset.band === band)) return;
  links.forEach((a) => {
    const on = a.dataset.band === band;
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    document.querySelector(a.getAttribute('href')).classList.toggle('is-on', on);
  });
}

links.forEach((a) => a.addEventListener('click', (event) => {
  event.preventDefault();
  writeBandState({ ...readBandState(), band: a.dataset.band });
}));
onBandStateChange((state) => show(state.band));

const linked = links.find((a) => a.getAttribute('href') === window.location.hash);
show(linked ? linked.dataset.band : readBandState().band);
