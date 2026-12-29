'use strict';

/**
 * The ranked list of traps and the quiz's scoring, shared by the build and
 * the browser. No requires of Node APIs: the bundles load this file.
 */

const { RATING_BAND_KEYS, atBand } = require('./ratingBands');

function pct(at) {
  return `${Math.round(at.pct)}%`;
}

function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function bar(at) {
  const width = at.enough ? Math.max(0.5, at.pct).toFixed(1) : 0;
  return `<svg class="trap-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><path class="trap-bar-rest" d="M0 0h100v4H0z"/><path d="M0 0h${width}v4H0z"/></svg>`;
}

/** Most fallen-for first; traps with too few games at this rating go last. */
function rankRows(traps, band) {
  const at = (t) => t.bands[band];
  const order = [...traps].sort((a, b) => Number(at(b).enough) - Number(at(a).enough) || (at(a).enough ? at(b).pct - at(a).pct : b.all.pct - a.all.pct));
  return order.map((t) => `<li><a href="#${t.slug}"><b>${escapeText(t.name)}</b>${at(t).enough ? `<strong>${pct(at(t))}</strong>` : '<span class="is-few">too few games</span>'}${bar(at(t))}</a></li>`).join('');
}

/** How many of these a typical player at a rating avoids: each trap's own rate, or everyone's where that rating has too few games. */
function typicalDodges(questions, band) {
  const caught = questions.reduce((sum, q) => sum + (q.rates[band] === undefined ? q.rates.all : q.rates[band]) / 100, 0);
  return Math.round(questions.length - caught);
}

/** "31% of players fall for this one at 1400-1600." */
function rateText(question, band) {
  const own = question.rates[band];
  if (own !== undefined) return `${atBand(band, true)}, ${own}% of players fall for this one.`;
  return `${question.rates.all}% of players fall for this one.`;
}

/** What gets pasted into a chat: the score and the squares, never which trap was which. */
function quizShareText(results) {
  const dodged = results.filter(Boolean).length;
  return `I got past ${dodged} of ${results.length} chess opening traps.\n${results.map((r) => (r ? '■' : '□')).join('')}\nWould you fall for them? https://repertoire-builder.com/chess-opening-trap-quiz.html#vs=${dodged}`;
}

/** The score in a shared link, or null when there isn't a sensible one. */
function friendScore(hash, most) {
  const value = new URLSearchParams(String(hash || '').replace(/^#/, '')).get('vs') || '';
  return /^\d{1,2}$/.test(value) && Number(value) <= most ? Number(value) : null;
}

module.exports = { RATING_BAND_KEYS, pct, rankRows, typicalDodges, rateText, quizShareText, friendScore };
