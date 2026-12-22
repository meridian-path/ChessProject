'use strict';

/**
 * The daily five, played. Picks the day's questions from the list the build
 * published (src/daily.js), remembers an unfinished round for the rest of the
 * day, and keeps results and the streak in this browser only.
 */

const { atBand } = require('../ratingBands');
const { dayNumber, dailyQuestions, shareText, nextRecord } = require('../daily');
const { renderLineDiagram } = require('../lineDiagram');

const STORE = 'rb.daily.v1';

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === 'className') node.className = value;
    else if (key === 'onclick') node.addEventListener('click', value);
    else node.setAttribute(key, value);
  });
  node.append(...children);
  return node;
}

function typographic(name) {
  return name.replace(/(\w)'/g, '$1’');
}

function movesText(san) {
  return san.map((move, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${move}` : move)).join(' ');
}

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (err) { return {}; }
}

function save(record) {
  try { localStorage.setItem(STORE, JSON.stringify(record)); } catch (err) { /* the round still plays, it just isn't remembered */ }
}

function sideName(side) {
  return side === 'white' ? 'White' : 'Black';
}

function start(root, pool) {
  const box = document.getElementById('daily-play');
  const marks = document.getElementById('daily-marks');
  const header = document.querySelector('.site-header');
  const day = dayNumber(new Date());
  const questions = dailyQuestions(pool, day);
  if (questions.length === 0) return;
  const saved = load();
  const picks = saved.open && saved.open.day === day ? saved.open.picks : [];
  const rightAnswer = (q) => (q.options[0].score > q.options[1].score ? 0 : 1);
  const results = () => picks.map((pick, i) => pick === rightAnswer(questions[i]));

  function paint(side) {
    const white = side === 'white';
    [[root, 'sheet--'], [header, 'site-header--']].forEach(([node, prefix]) => {
      node.classList.toggle(`${prefix}canary`, white);
      node.classList.toggle(`${prefix}pink`, !white);
    });
  }

  function drawMarks(now) {
    const done = results();
    marks.replaceChildren(...questions.map((q, i) => {
      const state = i < done.length ? (done[i] ? 'is-right' : 'is-wrong') : (i === now ? 'is-now' : '');
      const label = i < done.length ? (done[i] ? 'right' : 'wrong') : 'not answered';
      return el('li', { className: state }, el('span', { className: 'sr-only' }, `Question ${i + 1}: ${label}`));
    }));
  }

  function ask(index, moveFocus) {
    const q = questions[index];
    const winner = rightAnswer(q);
    paint(q.side);
    drawMarks(index);
    const heading = el('h2', { className: 'daily-question', tabindex: '-1' }, q.kind === 'opening'
      ? `Which scores higher for ${sideName(q.side)} ${atBand(q.band)}?`
      : `${typographic(q.opening)}, ${sideName(q.side)} to move. Which scores higher ${atBand(q.band)}?`);
    const after = el('div', { className: 'daily-after', 'aria-live': 'polite' }, el('p', {}, index === 0 ? 'Pick the board you think does better. A win counts as 1 point, a draw as half.' : 'Pick one.'));
    const buttons = q.options.map((option, i) => {
      const button = el('button', { type: 'button', className: 'daily-option', onclick: () => answer(i) });
      const flip = q.side === 'black';
      button.innerHTML = renderLineDiagram(option.line, { flip, label: `Board after ${movesText(option.san)}`, lastOnly: q.kind === 'move' });
      button.append(
        el('b', {}, q.kind === 'opening' ? typographic(option.name) : option.name),
        el('span', { className: 'daily-line' }, movesText(option.san)),
        el('span', { className: 'daily-number' }, el('span', { 'aria-hidden': 'true' }, '?'))
      );
      return button;
    });

    function answer(i) {
      if (picks.length > index) return;
      picks.push(i);
      save({ ...load(), open: { day, picks } });
      const [best, other] = [q.options[winner], q.options[1 - winner]];
      buttons.forEach((button, k) => {
        button.disabled = true;
        button.querySelector('.daily-number').textContent = `${q.options[k].score.toFixed(1)}%`;
        button.classList.toggle('is-lower', k !== winner);
      });
      drawMarks(index);
      const last = index === questions.length - 1;
      const next = el('button', { type: 'button', className: 'action-link action-link--primary', onclick: () => (last ? finish(true) : ask(index + 1, true)) }, last ? 'See your score' : 'Next question');
      after.replaceChildren(
        el('p', {}, `${i === winner ? 'Right.' : 'Not this time.'} ${typographic(best.name)} scores ${(best.score - other.score).toFixed(1)} points more, over ${best.games.toLocaleString('en-US')} games. `,
          el('a', { href: `/${best.href}` }, q.kind === 'opening' ? 'See why' : `More on the ${typographic(q.opening)}`)),
        next
      );
      next.focus({ preventScroll: true });
    }

    box.replaceChildren(heading, el('div', { className: 'daily-pair' }, ...buttons), after);
    if (moveFocus) heading.focus({ preventScroll: true });
  }

  function finish(moveFocus) {
    const done = results();
    const right = done.filter(Boolean).length;
    const record = { ...nextRecord(load(), day, done), open: { day, picks } };
    save(record);
    paint('white');
    drawMarks(-1);
    const share = el('button', { type: 'button', className: 'action-link action-link--primary', onclick: async () => {
      const text = shareText(day, done);
      try {
        if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          share.textContent = 'Copied, paste it anywhere';
        }
      } catch (err) { /* closed the share sheet */ }
    } }, 'Share your score');
    const total = el('h2', { className: 'daily-result', tabindex: '-1', 'aria-label': `${right} out of ${done.length}` }, `${right}/${done.length}`);
    const review = questions.map((q, i) => {
      const best = q.options[rightAnswer(q)];
      const other = q.options[1 - rightAnswer(q)];
      const name = q.kind === 'opening' ? typographic(best.name) : `${best.name} in the ${typographic(q.opening)}`;
      return el('li', {}, el('span', {}, `${done[i] ? 'Right' : 'Missed'}: `, el('a', { href: `/${best.href}` }, name), ` over ${typographic(other.name)}`), el('span', {}, `${best.score.toFixed(1)}% to ${other.score.toFixed(1)}%`));
    });
    box.replaceChildren(
      total,
      el('p', { className: 'subtitle' }, `${record.streak === 1 ? 'Day one of a new streak.' : `${record.streak} days in a row.`} ${record.best > record.streak ? `Your best is ${record.best}. ` : ''}Five new ones tomorrow.`),
      el('div', { className: 'action-row' }, share, el('a', { className: 'action-link', href: '/drill.html' }, 'Practice an opening')),
      el('ul', { className: 'daily-review' }, ...review)
    );
    if (moveFocus) total.focus({ preventScroll: true });
  }

  if (picks.length >= questions.length) finish(false);
  else ask(picks.length, false);
}

const root = document.getElementById('daily');
if (root) {
  fetch(root.dataset.src)
    .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .then((pool) => start(root, pool))
    .catch(() => {
      document.getElementById('daily-play').append(el('p', { role: 'alert' }, 'Today’s questions didn’t load. Check your connection and refresh the page.'));
    });
}
