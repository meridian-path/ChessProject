'use strict';

/** Opening pages: turns on the "Play the moves" button and the video lesson. */

const { createPlayer } = require('./playLine');
const { playInPlace } = require('./videoLessons');
const { atBand } = require('../ratingBands');
const { readBandState } = require('./bandState.client');

playInPlace(document);

// Points out the visitor's own rating, and sends them on with it.
const { band } = readBandState();
document.querySelectorAll('tr[data-band]').forEach((row) => {
  if (row.dataset.band === band) row.classList.add('is-yours');
});
document.querySelectorAll('a[data-rated]').forEach((link) => {
  link.href = link.getAttribute('href').replace(/band=[^&]*/, `band=${encodeURIComponent(band)}`);
  link.querySelector('span').textContent = atBand(band);
});

document.querySelectorAll('[data-play]').forEach((button) => {
  const svg = document.getElementById(button.getAttribute('data-play'));
  if (!svg) return;
  const player = createPlayer(svg);
  button.hidden = false;
  button.addEventListener('click', () => { player.play(); });
});

document.querySelectorAll('[data-copy]').forEach((button) => {
  const source = document.getElementById(button.getAttribute('data-copy'));
  if (!source || !navigator.clipboard) return;
  button.hidden = false;
  button.addEventListener('click', () => {
    navigator.clipboard.writeText(source.value).then(() => { button.textContent = 'Copied'; }, () => { source.select(); });
  });
});
