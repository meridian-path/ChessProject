'use strict';

/**
 * The bar above the header for people who have been here before: their streak
 * and today's five if they haven't played, and any positions due for review.
 * Everyone else never sees it. It is filled by a script written into the page
 * right after it, so it's there before anything is drawn and nothing jumps.
 */

const { DAY_ONE, DAYS_FORGIVEN } = require('./daily');

/**
 * Written into the page as text, so it can use nothing from outside itself.
 * Reads the records src/daily.js and src/drillDeck.js keep.
 */
function fillToday(box, dayOne, forgiven, now) {
  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (err) { return {}; }
  }
  function part(text, link, href, event) {
    var p = document.createElement('p');
    var a = document.createElement('a');
    a.href = href;
    a.textContent = link;
    a.setAttribute('data-goatcounter-click', event);
    p.append(text, a);
    box.append(p);
  }
  var day = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - dayOne) / 86400000) + 1;
  var daily = read('rb.daily.v1');
  var played = Object.keys(daily.days || {}).map(Number);
  var last = daily.last || Math.max.apply(null, played.concat(0));
  var streak = day - last <= forgiven + 1 ? Number(daily.streak) || 0 : 0;
  if (played.length && last < day) part(streak > 1 ? 'Your streak is ' + streak + '. ' : '', 'Play today’s five', '/daily.html', 'today-daily');
  var cards = read('rb.drill.v2').cards;
  var due = Array.isArray(cards) ? cards.filter(function (c) { return c && c.sm2 && c.sm2.dueAt && new Date(c.sm2.dueAt) <= now; }).length : 0;
  if (due) part(due === 1 ? '1 position is ready. ' : due + ' positions are ready. ', 'Review', '/drill.html', 'today-review');
  box.hidden = !box.firstChild;
}

function todayStripHtml() {
  const source = fillToday.toString().replace(/\n\s*/g, ' ');
  return `<section class="today" id="today" aria-label="Waiting for you" hidden></section>
  <script>(${source})(document.getElementById('today'),${DAY_ONE},${DAYS_FORGIVEN},new Date())</script>`;
}

module.exports = { fillToday, todayStripHtml };
