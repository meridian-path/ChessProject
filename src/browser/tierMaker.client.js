'use strict';

/**
 * "Make your own tier list". The list lives in this browser and in the link
 * its maker chooses to send; nothing is uploaded. Someone else's list opens
 * read-only and never touches the visitor's own.
 */

const { readBandState, writeBandState, onBandStateChange } = require('./bandState.client');
const { createPlayer, reducedMotion } = require('./playLine');
const { flip } = require('./flip');
const { count } = require('./count');
const { drawPicture } = require('./tierPicture');
const { TIER_NAMES, emptyList, encodeList, decodeList, countList, tierOf, place, compareLists } = require('../tierMaker');

const SAVED = 'rb.tierlist';
const DRAG_AFTER = 6;
// Within this many pixels of the top or bottom edge, a drag scrolls the page.
const EDGE = 90;
const SCROLL_PER_SECOND = 1100;

function start() {
  const app = document.querySelector('.tm-app');
  const dataEl = document.getElementById('tm-data');
  if (!app || !dataEl) return;
  const data = JSON.parse(dataEl.textContent);
  const byId = (id) => document.getElementById(id);
  const openings = new Map(data.openings.map((o) => [o.slug, o]));
  const slugs = [...openings.keys()];
  const tiles = new Map([...app.querySelectorAll('li[data-slug]')].map((li) => [li.dataset.slug, li]));
  const rest = byId('tm-rest');
  const deal = byId('tm-deal');
  const maker = byId('maker');
  const rowOf = new Map(TIER_NAMES.map((t) => [t, app.querySelector(`[data-tier="${t}"]`)]));
  const player = createPlayer(byId('tm-diagram'));
  const puts = [...app.querySelectorAll('[data-put]')];
  const bandButtons = [...app.querySelectorAll('[data-band]')];
  const showButtons = [...app.querySelectorAll('.tm-tray [data-show]')];
  let list = emptyList();
  let band = data.start;
  let show = 'both';
  let queue = [...slugs];
  let current = null;
  let viewing = false;
  const history = []; // the list and the opening being ranked, before each change

  function load() {
    try { return decodeList(window.localStorage.getItem(SAVED), slugs); } catch (err) { return null; }
  }
  function save() {
    if (viewing) return;
    try { window.localStorage.setItem(SAVED, encodeList(list)); } catch (err) { /* The list still works for this visit. */ }
  }

  const waiting = () => queue.filter((slug) => !tierOf(list, slug) && (show === 'both' || openings.get(slug).side === show));
  const actual = () => Object.fromEntries(data.openings.filter((o) => o.tiers[band]).map((o) => [o.slug, o.tiers[band]]));
  const at = () => data.bands.find((b) => b.band === band).at;

  function verdict() {
    const { same, compared, gaps } = compareLists(list, actual());
    const who = viewing ? 'This list agrees' : 'You agree';
    byId('tm-verdict').textContent = compared === 0 ? 'Pick a letter to get started.' : `${who} with the win rates on ${same} of ${compared} ${at()}.`;
    byId('tm-gaps').replaceChildren(...gaps.slice(0, 3).map((g) => {
      const li = document.createElement('li');
      li.textContent = `${openings.get(g.slug).name}: ${viewing ? 'ranked' : 'you say'} ${g.mine}, the win rates say ${g.actual}.`;
      return li;
    }));
  }

  /** Puts every tile where the list says and brings the buttons up to date. */
  function draw() {
    const mine = current && tierOf(list, current);
    TIER_NAMES.forEach((tier) => rowOf.get(tier).append(...list[tier].map((slug) => tiles.get(slug))));
    queue.filter((slug) => !tierOf(list, slug)).forEach((slug) => {
      const li = tiles.get(slug);
      li.hidden = show !== 'both' && openings.get(slug).side !== show;
      rest.append(li);
    });
    TIER_NAMES.forEach((tier) => list[tier].forEach((slug) => { tiles.get(slug).hidden = false; }));
    tiles.forEach((li, slug) => {
      const button = li.firstElementChild;
      button.setAttribute('aria-pressed', String(slug === current && !viewing));
      button.disabled = viewing;
    });
    puts.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.put === mine)));
    deal.classList.toggle('is-done', !current);
    byId('tm-skip').hidden = Boolean(mine) || !current || waiting().length < 2;
    ['tm-off', 'tm-left', 'tm-right'].forEach((id) => { byId(id).hidden = !mine; });
    if (mine) {
      byId('tm-left').disabled = list[mine][0] === current;
      byId('tm-right').disabled = list[mine][list[mine].length - 1] === current;
    }
    const any = countList(list) > 0;
    ['tm-save', 'tm-share', 'tm-copy', 'tm-clear'].forEach((id) => { byId(id).disabled = !any; });
    byId('tm-undo').hidden = history.length === 0;
    verdict();
  }

  function deals(slug, { play = true } = {}) {
    current = slug || null;
    const opening = openings.get(slug);
    if (!opening) {
      byId('tm-name').textContent = 'That’s all of them';
      byId('tm-moves').textContent = 'Choose any opening on the list to move it.';
      return;
    }
    deal.dataset.side = opening.side;
    byId('tm-name').textContent = opening.name;
    byId('tm-moves').textContent = `${opening.san}, for ${opening.side === 'white' ? 'White' : 'Black'}`;
    player.set(opening.line, { flip: opening.side === 'black', label: `${opening.name}: ${opening.san}` });
    if (play) player.play();
  }

  /** Every change to the list goes through here. */
  function change(next, { then } = {}) {
    history.push({ list, current });
    flip([...tiles.values()], () => {
      list = next;
      if (then !== undefined) deals(then);
      draw();
    });
    save();
  }

  function put(tier) {
    if (!current || viewing) return;
    const wasRanked = Boolean(tierOf(list, current));
    if (tierOf(list, current) === tier) return;
    const next = place(list, current, tier);
    const following = waiting().filter((slug) => slug !== current)[0] || null;
    change(next, wasRanked ? {} : { then: following });
  }

  function choose(slug) {
    if (viewing) return;
    deals(slug);
    draw();
    deal.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  function shift(by) {
    const tier = tierOf(list, current);
    change(place(list, current, tier, list[tier].indexOf(current) + by));
  }

  puts.forEach((b) => b.addEventListener('click', () => put(b.dataset.put)));
  byId('tm-skip').addEventListener('click', () => {
    queue = [...queue.filter((s) => s !== current), current];
    deals(waiting()[0]);
    draw();
  });
  byId('tm-off').addEventListener('click', () => { change(place(list, current, null)); byId('tm-skip').focus(); });
  byId('tm-left').addEventListener('click', () => shift(-1));
  byId('tm-right').addEventListener('click', () => shift(1));
  // Letter keys work while the focus is in the maker, so they never surprise anyone elsewhere.
  maker.addEventListener('keydown', (event) => {
    const tier = event.key.toUpperCase();
    if (event.metaKey || event.ctrlKey || event.altKey || !TIER_NAMES.includes(tier)) return;
    put(tier);
  });
  showButtons.forEach((b) => b.addEventListener('click', () => {
    show = b.dataset.show;
    showButtons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (!current || (!tierOf(list, current) && show !== 'both' && openings.get(current).side !== show)) deals(waiting()[0]);
    draw();
  }));
  byId('tm-fill').addEventListener('click', () => {
    const tiers = actual();
    change(Object.fromEntries(TIER_NAMES.map((t) => [t, slugs.filter((s) => tiers[s] === t)])), { then: slugs.find((s) => !tiers[s]) || null });
  });
  byId('tm-clear').addEventListener('click', () => {
    queue = [...slugs];
    change(emptyList(), { then: show === 'both' ? slugs[0] : slugs.find((s) => openings.get(s).side === show) });
  });
  byId('tm-undo').addEventListener('click', () => {
    const back = history.pop();
    flip([...tiles.values()], () => {
      list = back.list;
      deals(back.current, { play: false });
      draw();
    });
    save();
    if (history.length === 0) puts[0].focus();
  });

  // Dragging, for a mouse or a pen. A finger scrolls the page as usual and taps instead.
  let drag = null;
  let dragged = false;
  function target(x, y) {
    const under = document.elementFromPoint(x, y);
    const row = under && under.closest('.tm-row, #tm-rest');
    if (!row) return null;
    if (row === rest) return { ul: rest, tier: null };
    const ul = row.querySelector('ul');
    const over = under.closest('li');
    const others = list[ul.dataset.tier].filter((s) => s !== drag.slug);
    let index = others.length;
    if (over && over.dataset.slug !== drag.slug) {
      const box = over.getBoundingClientRect();
      index = others.indexOf(over.dataset.slug) + (x > box.left + box.width / 2 ? 1 : 0);
    } else if (over) index = list[ul.dataset.tier].indexOf(drag.slug);
    return { ul, tier: ul.dataset.tier, index };
  }
  function mark(ul) {
    app.querySelectorAll('.is-over').forEach((el) => el.classList.remove('is-over'));
    if (ul) ul.classList.add('is-over');
  }
  function showSpot() {
    const spot = target(drag.at.x, drag.at.y);
    mark(spot && spot.ul);
  }
  /** Runs for as long as something is being dragged: faster the closer it is to the edge. */
  function scrollAtEdge(then) {
    window.requestAnimationFrame((now) => {
      if (!drag || !drag.ghost) return;
      const { y } = drag.at;
      const below = y - (window.innerHeight - EDGE);
      const pull = y < EDGE ? (y - EDGE) / EDGE : Math.max(0, below) / EDGE;
      if (pull !== 0) {
        const seconds = Math.min(50, now - then) / 1000;
        window.scrollBy({ top: Math.max(-1, Math.min(1, pull)) * SCROLL_PER_SECOND * seconds, behavior: 'instant' });
        showSpot();
      }
      scrollAtEdge(now);
    });
  }
  function endDrag() {
    if (drag && drag.ghost) { drag.ghost.remove(); tiles.get(drag.slug).classList.remove('is-dragged'); }
    mark(null);
    drag = null;
  }
  app.addEventListener('pointerdown', (event) => {
    dragged = false;
    const li = event.target.closest('li[data-slug]');
    if (!li || viewing || event.pointerType === 'touch' || event.button !== 0) return;
    drag = { slug: li.dataset.slug, x: event.clientX, y: event.clientY, ghost: null };
  });
  window.addEventListener('pointermove', (event) => {
    if (!drag) return;
    drag.at = { x: event.clientX, y: event.clientY };
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_AFTER) return;
      const li = tiles.get(drag.slug);
      const box = li.getBoundingClientRect();
      drag.ghost = li.cloneNode(true);
      drag.ghost.classList.add('tm-ghost');
      drag.ghost.setAttribute('aria-hidden', 'true');
      drag.ghost.style.width = `${box.width}px`;
      drag.dx = drag.x - box.left;
      drag.dy = drag.y - box.top;
      li.classList.add('is-dragged');
      document.body.append(drag.ghost);
      dragged = true;
      scrollAtEdge(window.performance.now());
    }
    drag.ghost.style.left = `${event.clientX - drag.dx}px`;
    drag.ghost.style.top = `${event.clientY - drag.dy}px`;
    showSpot();
  });
  window.addEventListener('pointerup', (event) => {
    if (!drag) return;
    const { slug, ghost } = drag;
    const spot = ghost && target(event.clientX, event.clientY);
    endDrag();
    if (!spot) return;
    const next = place(list, slug, spot.tier, spot.index);
    const following = slug === current && spot.tier ? waiting().filter((s) => s !== slug)[0] || null : undefined;
    change(next, following === undefined ? {} : { then: following });
  });
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') endDrag(); });
  tiles.forEach((li, slug) => li.firstElementChild.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    choose(slug);
  }));

  // Taking it away: a picture or a link.
  const link = () => `${window.location.origin}${window.location.pathname}#list=${encodeList(list)}`;
  function picture() {
    const { same, compared } = compareLists(list, actual());
    return drawPicture({
      list,
      openings,
      boardOf: (slug) => tiles.get(slug).querySelector('svg'),
      note: compared > 0 ? `Agrees with the win rates on ${same} of ${compared} ${at()}` : '',
    });
  }
  function say(button, text) {
    const usual = button.dataset.label || button.textContent;
    button.dataset.label = usual;
    button.textContent = text;
    window.setTimeout(() => { button.textContent = usual; }, 2400);
  }
  byId('tm-save').addEventListener('click', async () => {
    try {
      const url = URL.createObjectURL(await picture());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-chess-opening-tier-list.png';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      say(byId('tm-save'), 'Saved');
    } catch (err) {
      say(byId('tm-save'), 'That didn’t work, sorry');
    }
  });
  byId('tm-copy').addEventListener('click', () => {
    count('tier-maker-share');
    const done = () => say(byId('tm-copy'), 'Link copied');
    const ask = () => window.prompt('Copy this link', link());
    if (navigator.clipboard) navigator.clipboard.writeText(link()).then(done, ask); else ask();
  });
  const canShare = Boolean(navigator.canShare && window.File && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }));
  byId('tm-share').hidden = !canShare;
  byId('tm-share').addEventListener('click', async () => {
    try {
      const file = new File([await picture()], 'my-chess-opening-tier-list.png', { type: 'image/png' });
      await navigator.share({ files: [file], text: `My chess opening tier list. Make yours: ${link()}` });
    } catch (err) {
      if (err.name !== 'AbortError') say(byId('tm-share'), 'That didn’t work, sorry');
    }
  });

  function setBand(next) {
    if (!data.bands.some((b) => b.band === next)) return;
    band = next;
    bandButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === band)));
  }
  bandButtons.forEach((b) => b.addEventListener('click', () => {
    const hash = window.location.hash;
    writeBandState({ ...readBandState(), band: b.dataset.band });
    // Remembering the rating rewrites the address; a list someone sent stays in it.
    if (viewing) window.history.replaceState(null, '', hash);
    setBand(b.dataset.band);
    draw();
  }));
  onBandStateChange((state) => { if (state.band !== band) { setBand(state.band); draw(); } });

  function open() {
    const sent = window.location.hash.startsWith('#list=') ? decodeList(window.location.hash.slice(6), slugs) : null;
    viewing = Boolean(sent);
    app.classList.toggle('is-viewing', viewing);
    byId('tm-shared').hidden = !viewing;
    history.length = 0;
    list = sent || load() || emptyList();
    deals(waiting()[0], { play: false });
    draw();
  }
  byId('tm-own').addEventListener('click', () => {
    window.history.replaceState(null, '', window.location.pathname);
    open();
    byId('tm-name').scrollIntoView({ block: 'center' });
    puts[0].focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', () => { if (window.location.hash.startsWith('#list=')) open(); });
  setBand((readBandState() || {}).band || data.start);
  open();
}

start();
