'use strict';

/** Opening pages: turns on the "Play the moves" button and the video lesson. */

const { createPlayer } = require('./playLine');
const { playInPlace } = require('./videoLessons');

playInPlace(document);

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
