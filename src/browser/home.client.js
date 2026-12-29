'use strict';

/**
 * The homepage's first screen: re-ranks the list for a color and rating,
 * turns the sheet canary or pink, and plays the chosen opening on the board.
 * The rating is the one every other page remembers (bandState.client.js).
 */

const { dayNumber, placeOfDay, streakOn } = require('../daily');
const { dailyTeaser } = require('../dailyTeaser');
const { atBand } = require('../ratingBands');
const { createPlayer } = require('./playLine');
const { openingMarkSvg } = require('../openingMark');
const { readBandState, writeBandState, onBandStateChange } = require('./bandState.client');
const { usernameFragment } = require('../usernameFragment');

function text(tag, className, value) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = value;
  return el;
}

function typographic(name) {
  return name.replace(/(\w)'/g, '$1’');
}

function start() {
  const hero = document.getElementById('hero');
  const dataEl = document.getElementById('home-data');
  if (!hero || !dataEl) return;
  const data = JSON.parse(dataEl.textContent);
  const list = document.getElementById('hero-list');
  const caption = document.getElementById('hero-caption');
  const open = document.getElementById('hero-open');
  const play = document.getElementById('hero-play');
  const header = document.querySelector('.site-header');
  const player = createPlayer(document.getElementById('hero-diagram'));
  const saved = readBandState() || {};
  const state = { side: saved.color === 'black' ? 'black' : 'white', band: data.bands.includes(saved.band) ? saved.band : '1600-1800', name: null };

  function rows() {
    return data.openings
      .filter((o) => o.side === state.side)
      .sort((a, b) => ((b.bands[state.band] || [-1])[0]) - ((a.bands[state.band] || [-1])[0]));
  }

  function choose(opening, { animate }) {
    state.name = opening.name;
    list.querySelectorAll('.hero-row').forEach((row) => row.setAttribute('aria-pressed', String(row.dataset.name === opening.name)));
    const at = opening.bands[state.band];
    const side = opening.side === 'white' ? 'White' : 'Black';
    caption.replaceChildren(
      text('strong', '', typographic(opening.name)),
      document.createTextNode(`${opening.san}. ${at ? `${side} scores ${at[0].toFixed(1)}% over ${at[1].toLocaleString('en-US')} games ${atBand(state.band)}.` : `Too few games ${atBand(state.band)} to score it.`}`)
    );
    open.href = opening.href;
    player.set(opening.line, { flip: opening.side === 'black', label: `${opening.name}: ${opening.san}` });
    if (animate) player.play();
  }

  function render({ animate = false } = {}) {
    const ordered = rows();
    list.replaceChildren(...ordered.map((opening) => {
      const at = opening.bands[state.band];
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'hero-row';
      row.dataset.name = opening.name;
      row.innerHTML = openingMarkSvg(opening.line, { flip: opening.side === 'black' });
      row.append(text('span', 'hero-name', typographic(opening.name)), text('span', 'hero-score', at ? `${at[0].toFixed(1)}%` : 'too few games'));
      row.addEventListener('click', () => {
        // On a narrow screen the board is under the whole list, so a tap that
        // only changed the board would look like nothing happened.
        if (window.matchMedia('(max-width: 959px)').matches) window.location.href = opening.href;
        else choose(opening, { animate: true });
      });
      const item = document.createElement('li');
      item.append(row);
      return item;
    }));
    const white = state.side === 'white';
    [[hero, 'sheet--'], [header, 'site-header--']].forEach(([el, prefix]) => {
      el.classList.toggle(`${prefix}canary`, white);
      el.classList.toggle(`${prefix}pink`, !white);
    });
    hero.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === state.side)));
    hero.querySelectorAll('[data-band]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.band === state.band)));
    choose(ordered.find((o) => o.name === state.name) || ordered[0], { animate });
  }

  hero.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => {
    if (state.side === b.dataset.side) return;
    state.side = b.dataset.side;
    writeBandState({ ...readBandState(), color: state.side });
    render({ animate: true });
  }));
  hero.querySelectorAll('[data-band]').forEach((b) => b.addEventListener('click', () => {
    state.band = b.dataset.band;
    writeBandState({ ...(readBandState() || {}), band: state.band });
    render();
  }));
  onBandStateChange((next) => {
    if (next && next.band !== state.band && data.bands.includes(next.band)) {
      state.band = next.band;
      render();
    }
  });
  play.hidden = false;
  play.addEventListener('click', () => player.play());
  render();
}

start();

/** Swaps today's first position in when the visitor gets near it, so the page itself loads nothing extra. */
function watchDaily() {
  const section = document.getElementById('home-daily');
  if (!section || !window.IntersectionObserver) return;
  const today = dayNumber(new Date());
  let record = {};
  try { record = JSON.parse(localStorage.getItem('rb.daily.v1')) || {}; } catch (err) { /* nothing saved */ }
  const played = record.days && record.days[today];
  if (played) {
    document.getElementById('home-daily-now').textContent = `You got ${played.filter(Boolean).length} of ${played.length} today. Your streak is ${streakOn(record, today)}, and there are five new ones tomorrow.`;
    document.getElementById('home-daily-go').textContent = 'See your score';
    return;
  }
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    const { file, at } = placeOfDay(today, Number(section.dataset.days));
    fetch(`/${file}`).then((r) => r.json()).then((days) => {
      const [first] = days[at];
      const { svg, text: now } = dailyTeaser(first);
      section.querySelector('.home-daily-board').innerHTML = svg;
      document.getElementById('home-daily-now').textContent = now;
      section.classList.toggle('home-daily--white', first.side === 'white');
      section.classList.toggle('home-daily--black', first.side === 'black');
    }).catch(() => { /* the board from the build stays */ });
  }, { rootMargin: '600px' });
  seen.observe(section);
}

watchDaily();

/** Takes the username to the report behind the "#", where only the browser sees it. */
function watchLookup() {
  const form = document.querySelector('.home-split .lookup-form');
  if (!form) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    window.location.href = `${form.action}${usernameFragment('', form.elements.username.value.trim(), 'lichess')}`;
  });
}

watchLookup();
