'use strict';

/**
 * The tier list. Moves the tiles between tiers when the rating changes,
 * starting with the visitor's own, and opens an opening in a panel with its
 * board, its tier at every rating and a video. A video loads from YouTube
 * only after someone presses play.
 */

const { readBandState, writeBandState, onBandStateChange } = require('./bandState.client');
const { bandSlug } = require('../ratingBands');
const { createPlayer, reducedMotion } = require('./playLine');

const TIER_ORDER = ['S', 'A', 'B', 'C', 'D'];

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key in node) node[key] = value; else node.setAttribute(key, value);
  });
  node.append(...children);
  return node;
}

function typographic(name) {
  return name.replace(/(\w)'/g, '$1’');
}

function start() {
  const list = document.getElementById('tiers');
  const dataEl = document.getElementById('tl-data');
  if (!list || !dataEl) return;
  const data = JSON.parse(dataEl.textContent);
  const waiting = document.getElementById('tl-waiting');
  const dialog = document.getElementById('tl-dialog');
  const details = document.getElementById('tl-details');
  const player = createPlayer(document.getElementById('tl-diagram'));
  const bandButtons = [...document.querySelectorAll('.tl-controls [data-band]')];
  const sideButtons = [...document.querySelectorAll('.tl-controls [data-side]')];
  const bySlug = new Map(data.openings.map((o) => [o.slug, o]));
  const tiles = new Map([...document.querySelectorAll('[data-slug]')].map((li) => [li.dataset.slug, li]));
  let band = data.start;
  let open = null;
  let hashBefore = '';

  function ordered(side) {
    return data.openings
      .filter((o) => o.side === side && o.at[band])
      .sort((a, b) => TIER_ORDER.indexOf(a.at[band][0]) - TIER_ORDER.indexOf(b.at[band][0]) || b.at[band][1] - a.at[band][1] || b.at[band][2] - a.at[band][2]);
  }

  function layOut(nextBand, { animate = false } = {}) {
    if (!data.bands.some((b) => b.band === nextBand)) return;
    const moving = animate && !reducedMotion() && Boolean(list.animate);
    const before = new Map();
    if (moving) tiles.forEach((li, slug) => { if (li.offsetParent) before.set(slug, li.getBoundingClientRect()); });
    band = nextBand;
    bandButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === band)));
    const { at } = data.bands.find((b) => b.band === band);
    list.querySelectorAll('.tl-at').forEach((span) => { span.textContent = at; });
    data.openings.filter((o) => !o.at[band]).forEach((o) => waiting.append(tiles.get(o.slug)));
    ['white', 'black'].forEach((side) => {
      const openings = ordered(side);
      TIER_ORDER.forEach((tier) => {
        const here = openings.filter((o) => o.at[band][0] === tier);
        here.forEach((o) => { tiles.get(o.slug).querySelector('span').textContent = `${o.at[band][1].toFixed(1)}%`; });
        list.querySelector(`[data-tier="${tier}"] [data-side="${side}"]`).append(...here.map((o) => tiles.get(o.slug)));
      });
    });
    if (!moving) return;
    tiles.forEach((li, slug) => {
      if (!li.offsetParent) return;
      const was = before.get(slug);
      const now = li.getBoundingClientRect();
      const from = was ? { transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` } : { opacity: 0 };
      li.animate([from, was ? { transform: 'none' } : { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    });
  }

  function showSide(side) {
    list.dataset.show = side;
    sideButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === side)));
  }

  function videoBlock(video) {
    const box = el('div', { className: 'tl-video' });
    const watch = el('button', { type: 'button', className: 'tl-watch' }, document.getElementById('tl-play-icon').content.cloneNode(true), el('span', {}, video.title));
    watch.addEventListener('click', () => {
      const frame = el('iframe', { title: video.title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin' });
      frame.src = `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`;
      watch.replaceWith(frame);
      frame.focus();
    });
    const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
    box.append(watch, el('p', { className: 'tl-credit' }, 'Video by ', out(video.channelUrl, video.channel), `, ${video.minutes} min. `, out(`https://www.youtube.com/watch?v=${video.id}`, 'Watch it on YouTube'), '.'));
    return box;
  }

  function fill(opening) {
    const color = opening.side === 'white' ? 'White' : 'Black';
    const here = data.bands.find((b) => b.band === band);
    const at = opening.at[band];
    dialog.dataset.side = opening.side;
    const ladder = el('ol', { className: 'tl-ladder', 'aria-label': 'Tier at each rating' }, ...data.bands.map((b) => {
      const cell = opening.at[b.band];
      return el('li', { className: b.band === band ? 'is-on' : '' }, el('b', {}, cell ? cell[0] : '–'), b.short);
    }));
    const actions = el('div', { className: 'action-row' }, el('a', { className: 'action-link action-link--primary', href: opening.href }, 'See all its numbers'));
    if (opening.practice) actions.append(el('a', { className: 'action-link', href: opening.practice }, 'Practice it'));
    details.replaceChildren(
      el('h2', { id: 'tl-name' }, typographic(opening.name)),
      el('p', {}, `${opening.san}. ${at ? `${color} scores ${at[1].toFixed(1)}% over ${at[2].toLocaleString('en-US')} games ${here.at}.` : `There aren’t enough games ${here.at} to rank it.`}`),
      ladder,
      ...(opening.video ? [videoBlock(opening.video)] : []),
      el('p', {}, typographic(opening.about)),
      actions
    );
    player.set(opening.line, { flip: opening.side === 'black', label: `${opening.name}: ${opening.san}` });
  }

  function setHash(hash) {
    window.history.replaceState(null, '', hash || window.location.pathname + window.location.search);
  }

  function show(slug) {
    const opening = bySlug.get(slug);
    if (!opening) return;
    open = slug;
    fill(opening);
    if (!dialog.open) {
      hashBefore = window.location.hash === `#${slug}` ? '' : window.location.hash;
      dialog.showModal();
    }
    dialog.scrollTop = 0;
    setHash(`#${slug}`);
    player.play();
  }

  function step(by) {
    const row = ordered(bySlug.get(open).side);
    if (row.length === 0) return;
    const i = row.findIndex((o) => o.slug === open);
    show(row[(i + by + row.length) % row.length].slug);
  }

  tiles.forEach((li, slug) => li.querySelector('a').addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !dialog.showModal) return;
    event.preventDefault();
    show(slug);
  }));
  document.getElementById('tl-prev').addEventListener('click', () => step(-1));
  document.getElementById('tl-next').addEventListener('click', () => step(1));
  document.getElementById('tl-close').addEventListener('click', () => dialog.close());
  document.getElementById('tl-replay').addEventListener('click', () => player.play());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  });
  // Emptying the panel is what stops a playing video.
  dialog.addEventListener('close', () => {
    const link = tiles.get(open) && tiles.get(open).querySelector('a');
    open = null;
    details.replaceChildren();
    setHash(hashBefore);
    if (link && link.offsetParent) link.focus({ preventScroll: true });
  });

  bandButtons.forEach((b) => b.addEventListener('click', () => {
    layOut(b.dataset.band, { animate: true });
    writeBandState({ ...readBandState(), band: b.dataset.band });
  }));
  sideButtons.forEach((b) => b.addEventListener('click', () => showSide(b.dataset.side)));
  onBandStateChange((state) => { if (state.band !== band) layOut(state.band); });

  // A link can name a rating (#at-2000-plus) or an opening (#ruy-lopez).
  const linkedBand = () => data.bands.find((b) => window.location.hash === `#at-${bandSlug(b.band)}`);
  function followLink() {
    const opening = bySlug.get(window.location.hash.slice(1));
    if (!opening) return;
    showSide(opening.side);
    show(opening.slug);
  }
  layOut((linkedBand() || {}).band || (readBandState() || {}).band || data.start);
  followLink();
  window.addEventListener('hashchange', () => {
    if (linkedBand()) layOut(linkedBand().band);
    followLink();
  });
}

start();
