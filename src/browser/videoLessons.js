'use strict';

/** Plays a lesson (src/videoLesson.js) on the page itself once it is pressed. */
function playInPlace(root) {
  root.querySelectorAll('[data-video]').forEach((link) => link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const frame = document.createElement('iframe');
    frame.title = link.textContent;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = `https://www.youtube-nocookie.com/embed/${link.dataset.video}?autoplay=1&rel=0`;
    link.replaceWith(frame);
    frame.focus();
  }));
}

module.exports = { playInPlace };
