'use strict';

/**
 * The top half of the report on someone's games: which openings they play and
 * meet, which to practice first, and whether an opening they're thinking of
 * would ever come up. Counting only. How well they did is shown and not
 * judged, because forty games say very little about that.
 */

const { tallyOpenings, chanceOf } = require('../gameOpenings');
const { atBand } = require('../ratingBands');
const { longDate } = require('../site');
const { withThe } = require('../withThe');
const { escapeHtml, displayName } = require('../render');

const STORAGE_KEY = 'rb.myOpenings.v1';
const RESULTS = ['win', 'draw', 'loss'];
const SHOWN = 6;

const colorName = (color) => (color === 'white' ? 'White' : 'Black');
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const gamesText = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'game' : 'games'}`;
const the = (name) => displayName(withThe(name));

/** Saved games are only ever counted, but they still have to look like games. */
function parseSaved(text) {
  try {
    const saved = JSON.parse(text);
    if (!saved || typeof saved.username !== 'string' || !/^[\w-]{2,30}$/.test(saved.username) || !Array.isArray(saved.games)) return null;
    const games = saved.games.slice(0, 500).map(([color, result, moves]) => ({ color, result, moves: String(moves).split(' ') }))
      .filter((g) => ['white', 'black'].includes(g.color) && RESULTS.includes(g.result) && g.moves.every((m) => /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(m)));
    return games.length > 0 && /^\d{4}-\d\d-\d\d$/.test(saved.date) ? { username: saved.username, platform: saved.platform === 'chesscom' ? 'chesscom' : 'lichess', date: saved.date, games } : null;
  } catch (err) {
    return null;
  }
}

/** The practice decks for what comes up most, a deck once each. */
function toPractice(tally) {
  return ['white', 'black'].flatMap((color) => tally[color].rows.map((r) => ({
    ...r, color, own: r.row.side === color, href: r.row.side === color ? r.row.deck : r.row.against,
  }))).filter((r) => r.href && r.games >= 3).sort((a, b) => b.games - a.games).slice(0, 3);
}

function colorHtml(color, at) {
  if (at.games === 0) return '';
  const cells = (r) => RESULTS.map((k) => `<td class="num">${r[k]}</td>`).join('');
  const rows = at.rows.slice(0, SHOWN).map((r) => `<tr><td><a href="${escapeHtml(r.row.href)}">${displayName(r.row.name)}</a></td><td class="num">${r.games}</td>${cells(r)}</tr>`).join('');
  const rest = at.other + at.rows.slice(SHOWN).reduce((n, r) => n + r.games, 0);
  return `<section><h3>With ${colorName(color)}, ${gamesText(at.games)}</h3>
    <table class="mine-table"><thead><tr><th scope="col">Opening</th><th scope="col" class="num">Games</th><th scope="col" class="num">Won</th><th scope="col" class="num">Drawn</th><th scope="col" class="num">Lost</th></tr></thead><tbody>${rows}${rest > 0 ? `<tr><td>Everything else</td><td class="num">${rest}</td><td colspan="3"></td></tr>` : ''}</tbody></table></section>`;
}

function minePracticeHtml(list) {
  if (list.length === 0) return '';
  return `<h2>Practice what you see most</h2>
    <ol class="mine-practice">${list.map((r) => `<li><div><b>${displayName(r.row.name)}</b><span>${r.own ? `You play it with ${colorName(r.color)}` : `You face it with ${colorName(r.color)}`}, ${gamesText(r.games)}</span></div><a class="action-link action-link--primary" href="${escapeHtml(r.href)}">${r.own ? 'Practice it' : 'Practice against it'}</a></li>`).join('')}</ol>`;
}

function mineHtml(saved, tally) {
  const every = ['white', 'black'].flatMap((color) => tally[color].rows.map((r) => ({ ...r, color }))).sort((a, b) => b.games - a.games);
  const top = every[0];
  const lead = top
    ? `The opening that comes up most is ${the(top.row.name)}: ${times(top.games)} with ${colorName(top.color)}, out of your last ${gamesText(saved.games.length)}.`
    : `None of your last ${gamesText(saved.games.length)} reached an opening on my list.`;
  return `<h2>What you play and what you meet</h2>
    <p class="report-verdict">${lead}</p>
    ${minePracticeHtml(toPractice(tally))}
    <div class="two-up">${colorHtml('white', tally.white)}${colorHtml('black', tally.black)}</div>
    <p class="report-provenance">Counted from ${escapeHtml(saved.username)}&rsquo;s rated blitz and rapid games on ${saved.platform === 'chesscom' ? 'Chess.com' : 'Lichess'} on ${longDate(saved.date)}. I sort by how often you see an opening. Don&rsquo;t read much into the wins and losses, because over 40 games luck can move your score by 15 points either way. <button type="button" class="text-button" data-count-again>Count again</button></p>`;
}

/** Whether an opening would come up, for this player or for anyone at `band`. */
function chanceHtml(row, band, games) {
  const color = colorName(row.side);
  const { had, games: mine, chance, own } = chanceOf(games, row, row.shares[band]);
  const pct = chance == null ? null : Math.round(100 * chance);
  const parts = [];
  if (row.line.length === 1 && row.side === 'white') parts.push('Every time you have White. It’s your first move, so nobody can stop you.');
  else if (pct == null) parts.push(`I don’t have enough games ${atBand(band)} to say how often it comes up.`);
  else parts.push(`Aim for it every time you have ${color} and you’d get it in about <strong>${pct < 1 ? 'fewer than 1' : pct} of 100 games</strong>${mine > 0 && own ? '. That’s from your own opponents.' : mine > 0 ? `, going by your opponents where I’ve seen enough of them and by everyone ${atBand(band)} where I haven’t.` : ` ${atBand(band)}.`}`);
  if (mine > 0) parts.push(had === 0 ? `So far you haven’t had it in ${gamesText(mine)} with ${color}.` : `You’ve had it ${times(had)} in your last ${gamesText(mine)} with ${color}.`);
  if (row.score[band] != null) parts.push(`${color} scores ${row.score[band].toFixed(1)}% with it ${atBand(band)}.`);
  return `<p>${parts.join(' ')}</p><div class="action-row"><a class="action-link" href="${escapeHtml(row.href)}">Read about it</a>${row.deck ? `<a class="action-link" href="${escapeHtml(row.deck)}">Practice it</a>` : ''}</div>`;
}

/**
 * @param {{band:() => string, onCountAgain:(saved:object) => void}} opts
 * @returns {{show:Function, hide:Function, restore:Function, refresh:Function}}
 */
function createMyOpenings({ band, onCountAgain }) {
  const mount = document.getElementById('report-openings');
  const data = document.getElementById('report-openings-data');
  const picker = document.getElementById('chance-opening');
  const answer = document.getElementById('chance-answer');
  const none = () => null;
  if (!mount || !data) return { show: none, hide: none, restore: none, refresh: none };
  const rows = JSON.parse(data.textContent);
  let games = [];

  function refresh() {
    const row = rows.find((r) => r.slug === picker.value);
    answer.innerHTML = row ? chanceHtml(row, band(), games) : '';
  }
  picker.addEventListener('change', refresh);

  function draw(saved) {
    games = saved.games;
    const tally = tallyOpenings(games, rows);
    mount.innerHTML = mineHtml(saved, tally);
    mount.querySelector('[data-count-again]').addEventListener('click', () => onCountAgain(saved));
    refresh();
    return tally;
  }

  return {
    refresh,
    hide() { mount.innerHTML = ''; games = []; refresh(); },
    show(username, platform, found) {
      if (found.length === 0) return;
      const saved = { username, platform, date: new Date().toISOString().slice(0, 10), games: found };
      const practice = toPractice(draw(saved)).map((r) => ({ slug: r.href.split('=')[1], games: r.games }));
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, games: found.map((g) => [g.color, g.result, g.moves.slice(0, 14).join(' ')]), practice }));
      } catch (err) { /* it's still on the page, it just isn't remembered */ }
    },
    restore() {
      let saved = null;
      try { saved = parseSaved(window.localStorage.getItem(STORAGE_KEY)); } catch (err) { /* nothing to show */ }
      if (saved) draw(saved);
      return saved;
    },
  };
}

module.exports = { STORAGE_KEY, createMyOpenings, parseSaved, toPractice, mineHtml, chanceHtml };
