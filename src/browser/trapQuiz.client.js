'use strict';

/**
 * The trap quiz: you're put in front of each trap and make one move. Keeps
 * your last and best score in this browser only.
 */

const { boardFromFen } = require('../chessPosition');
const { typicalDodges, rateText, quizShareText, friendScore } = require('../trapRank');
const { count } = require('./count');
const { atBand } = require('../ratingBands');
const { readBandState } = require('./bandState.client');
const { createMoveBoard, wait } = require('./moveBoard');
const { reducedMotion } = require('./playLine');

const STORE = 'rb.traps.v1';
const TRAPS_PAGE = '/chess-opening-traps.html';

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

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (err) { return {}; }
}

function save(record) {
  try { localStorage.setItem(STORE, JSON.stringify(record)); } catch (err) { /* the quiz still plays, the score isn't remembered */ }
}

function start(root, questions) {
  const box = document.getElementById('quiz-play');
  const marks = document.getElementById('quiz-marks');
  const header = document.querySelector('.site-header');
  const band = readBandState().band;
  const vs = friendScore(window.location.hash, questions.length);
  let results = [];

  function paint(side) {
    const white = side === 'white';
    [[root, 'sheet--'], [header, 'site-header--']].forEach(([node, prefix]) => {
      node.classList.toggle(`${prefix}canary`, white);
      node.classList.toggle(`${prefix}pink`, !white);
    });
  }

  function drawMarks(now) {
    marks.replaceChildren(...questions.map((q, i) => {
      const done = i < results.length;
      const state = done ? (results[i] ? 'is-right' : 'is-wrong') : (i === now ? 'is-now' : '');
      return el('li', { className: state }, el('span', { className: 'sr-only' }, `Trap ${i + 1}: ${done ? (results[i] ? 'got past it' : 'fell for it') : 'not played'}`));
    }));
  }

  async function show(index, moveFocus) {
    const q = questions[index];
    const [mover, other] = q.side === 'white' ? ['White', 'Black'] : ['Black', 'White'];
    paint(q.side);
    drawMarks(index);
    const heading = el('h2', { className: 'quiz-question', tabindex: '-1' }, `You’re ${mover}. What do you play?`);
    const boardBox = el('div', { className: 'quiz-board' });
    const after = el('div', { className: 'quiz-after', 'aria-live': 'polite' }, el('p', {}, index === 0 ? `${vs === null ? '' : `Your friend got past ${vs} of ${questions.length}. `}Click a piece to see where it can go, or drag it. There’s a trap here, and you get one try.` : 'There’s a trap here.'));
    box.replaceChildren(el('div', { className: 'quiz-position' }, boardBox, el('div', { className: 'quiz-side' }, heading, el('p', {}, q.line), after)));
    if (moveFocus) {
      heading.focus({ preventScroll: true });
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    }
    const board = createMoveBoard(boardBox, {
      board: boardFromFen(q.board), flip: q.side === 'black', blackFirst: q.side === 'white',
      label: `The board after ${other} played ${q.last.san}, ${mover} to move`,
    });
    await board.play(q.last.uci);
    const uci = await board.ask(q.moves);
    const fell = q.falls.includes(uci);
    results.push(!fell);
    drawMarks(-1);
    const last = index === questions.length - 1;
    const next = el('button', { type: 'button', className: 'action-link action-link--primary', onclick: () => (last ? finish(true) : show(index + 1, true)) }, last ? 'See how you did' : 'Next one');
    const buttons = el('div', { className: 'action-row' }, next);
    const more = el('p', {}, el('a', { href: `${TRAPS_PAGE}#${q.slug}` }, q.name), `. ${rateText(q, band)}`);
    if (fell) {
      after.replaceChildren(el('p', {}, el('b', { className: 'quiz-verdict' }, 'It got you.'), ' ', q.why), el('p', {}, `Play ${q.instead} next time. ${q.fix}`), more, buttons);
      for (const move of q.punish.slice(1)) {
        if (!reducedMotion()) await wait(480);
        await board.play(move);
      }
      board.setLabel(`The board after the trap: ${q.punishText}`);
    } else {
      const safe = q.moves[uci] === q.insteadSan;
      after.replaceChildren(
        el('p', {}, el('b', { className: 'quiz-verdict' }, 'You got past it.'), ' ', safe ? `${q.instead} is the move I’d play. ${q.fix}` : `You played ${q.moves[uci]}, and that avoids it. I’d play ${q.instead}. ${q.fix}`),
        el('p', {}, `The trap was ${q.punishText}`),
        more, buttons);
    }
    if (document.activeElement === document.body) next.focus({ preventScroll: true });
    if (after.getBoundingClientRect().bottom > window.innerHeight) after.scrollIntoView({ block: 'end', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  function finish(moveFocus) {
    const right = results.filter(Boolean).length;
    const before = load();
    const best = Math.max(right, before.best || 0);
    save({ best, last: right });
    count('trap-quiz-done');
    paint('white');
    drawMarks(-1);
    const text = quizShareText(results);
    const friend = vs === null ? '' : `Your friend got past ${vs}. ${right > vs ? 'You win. ' : (right === vs ? 'It’s a draw. ' : '')}`;
    const share = el('button', { type: 'button', className: 'action-link action-link--primary', onclick: async () => {
      count('trap-quiz-share');
      try {
        if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          share.textContent = 'Copied, paste it anywhere';
        }
      } catch (err) { /* closed the share sheet */ }
    } }, 'Send it to a friend');
    const again = el('button', { type: 'button', className: 'action-link', onclick: () => { results = []; show(0, true); } }, 'Play them again');
    const total = el('h2', { className: 'quiz-result', tabindex: '-1', 'aria-label': `${right} out of ${results.length}` }, `${right}/${results.length}`);
    const typical = typicalDodges(questions, band);
    box.replaceChildren(
      total,
      el('p', { className: 'subtitle' }, `${friend}A typical player ${atBand(band)} gets past ${typical}, and they don’t know a trap is coming.${before.best !== undefined ? ` Your best is ${best}.` : ''}`),
      el('div', { className: 'action-row' }, share, again),
      el('ul', { className: 'quiz-review' }, ...questions.map((q, i) => el('li', {},
        el('span', {}, `${results[i] ? 'Got past' : 'Fell for'}: `, el('b', {}, q.name)),
        el('a', { href: `${TRAPS_PAGE}#${q.slug}` }, 'See how it works', el('span', { className: 'sr-only' }, `: ${q.name}`))))));
    if (moveFocus) {
      total.focus({ preventScroll: true });
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    }
  }

  show(0, false);
}

const root = document.getElementById('quiz');
if (root) start(root, JSON.parse(document.getElementById('quiz-data').textContent));
