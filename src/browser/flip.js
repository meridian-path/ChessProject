'use strict';

const { reducedMotion } = require('./playLine');

/** Runs `change`, then slides every element from where it was to where it is now. */
function flip(elements, change) {
  const moving = !reducedMotion() && Boolean(document.body.animate);
  const before = new Map();
  if (moving) elements.forEach((el) => { if (el.offsetParent) before.set(el, el.getBoundingClientRect()); });
  change();
  if (!moving) return;
  elements.forEach((el) => {
    if (!el.offsetParent) return;
    const was = before.get(el);
    const now = el.getBoundingClientRect();
    if (was && was.left === now.left && was.top === now.top) return;
    const from = was ? { transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` } : { opacity: 0 };
    el.animate([from, was ? { transform: 'none' } : { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  });
}

module.exports = { flip };
