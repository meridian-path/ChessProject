'use strict';

/**
 * The lists and tables on the bullet, blitz and rapid page, drawn by the build
 * for all ratings together and by the browser for the one somebody picks. No
 * requires of Node APIs: the bundle loads this file.
 *
 * `data` comes from speedPageData() in renderSpeeds.js:
 *   openings  slug -> {name, side, href, line}
 *   views     rating -> {answer, top, change, every}
 */

const { openingMarkSvg } = require('./openingMark');

const SPEED_LABELS = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid' };
const SPEED_KEYS = Object.keys(SPEED_LABELS);

function nameHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(\w)'/g, '$1&rsquo;');
}

function percent(n) {
  return n == null ? '<span aria-hidden="true">&ndash;</span><span class="sr-only">not enough games</span>' : `${n.toFixed(1)}%`;
}

function signed(n) {
  return `${n < 0 ? '&minus;' : '+'}${Math.abs(n).toFixed(1)}`;
}

function linkHtml(opening) {
  return `<a href="${opening.href}">${nameHtml(opening.name)}</a>`;
}

/** One color's three lists, a column for each speed. */
function columnsHtml(data, view, side) {
  return SPEED_KEYS.map((speed) => {
    const { rows, note } = data.views[view].top[side][speed];
    const items = rows.map(([slug, score, half, games]) => {
      const o = data.openings[slug];
      return `<li><a href="${o.href}">${openingMarkSvg(o.line, { flip: o.side === 'black' })}<b>${nameHtml(o.name)}</b><strong>${percent(score)}</strong><span>&plusmn;${half.toFixed(1)}, ${games.toLocaleString('en-US')} games</span></a></li>`;
    }).join('');
    return `<div><h3>${SPEED_LABELS[speed]}</h3>${items ? `<ol class="speed-list">${items}</ol>` : ''}<p>${note}</p></div>`;
  }).join('');
}

/** The openings whose score moves with the clock, the ones luck can't explain first. */
function changesHtml(data, view) {
  const { text, rows } = data.views[view].change;
  const group = (heading, list) => (list.length > 0
    ? `<tbody><tr><th scope="rowgroup" colspan="5">${heading}</th></tr>${list.map(([slug, bullet, blitz, rapid, change, half]) => `<tr><th scope="row">${linkHtml(data.openings[slug])}</th><td>${percent(bullet)}</td><td>${percent(blitz)}</td><td>${percent(rapid)}</td><td><b>${signed(change)}</b> <span>&plusmn;${half.toFixed(1)}</span></td></tr>`).join('')}</tbody>`
    : '');
  const table = rows.length > 0
    ? `<section class="table-scroll" tabindex="0" aria-label="Openings that change most between speeds"><table class="speed-table"><thead><tr><th scope="col">Opening</th>${SPEED_KEYS.map((s) => `<th scope="col">${SPEED_LABELS[s]}</th>`).join('')}<th scope="col">Change</th></tr></thead>${group('Too big for luck', rows.filter((r) => r[6]))}${group('Could be luck', rows.filter((r) => !r[6]))}</table></section>`
    : '';
  return `<p>${text}</p>${table}`;
}

/** Every opening with enough games at one speed or more. */
function everyHtml(data, view) {
  const body = [['white', 'White'], ['black', 'Black']].map(([side, label]) => {
    const rows = data.views[view].every.filter(([slug]) => data.openings[slug].side === side);
    return rows.length > 0
      ? `<tbody><tr><th scope="rowgroup" colspan="4">${label}</th></tr>${rows.map(([slug, ...scores]) => `<tr><th scope="row">${linkHtml(data.openings[slug])}</th>${scores.map((n) => `<td>${percent(n)}</td>`).join('')}</tr>`).join('')}</tbody>`
      : '';
  }).join('');
  return `<table class="speed-table"><thead><tr><th scope="col">Opening</th>${SPEED_KEYS.map((s) => `<th scope="col">${SPEED_LABELS[s]}</th>`).join('')}</tr></thead>${body}</table>`;
}

module.exports = { SPEED_KEYS, SPEED_LABELS, nameHtml, columnsHtml, changesHtml, everyHtml };
