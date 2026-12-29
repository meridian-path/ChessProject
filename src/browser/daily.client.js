'use strict';

/**
 * The daily five, played: five positions, one try at the best move in each.
 * Loads the day's positions (src/dailyPuzzles.js), remembers an unfinished
 * round for the rest of the day, and keeps results and the streak in this
 * browser only. A shared link opens the day it was made on, and any day so
 * far can be played late.
 */

const { boardFromFen } = require('../chessPosition');
const { IDEAS, dayNumber, dateOfDay, placeOfDay, isRight, shareText, readChallenge, streakOn, nextRecord } = require('../daily');
const { count } = require('./count');
const { createMoveBoard, wait } = require('./moveBoard');
const { reducedMotion } = require('./playLine');

const STORE = 'rb.daily.v1';
// A streak this long is worth a word about keeping it, and again every so often.
const KEEP_FROM = 3;
const KEEP_EVERY = 10;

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

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (err) { return {}; }
}

function save(record) {
  try { localStorage.setItem(STORE, JSON.stringify(record)); } catch (err) { /* the round still plays, it just isn't remembered */ }
}

function sideName(side) {
  return side === 'white' ? 'White' : 'Black';
}

/** "9. Nxe5 Qe7 10. Qh5", from the move the position asks for. */
function lineText(q) {
  return q.sans.map((san, i) => {
    const whiteMoves = (i % 2 === 0) === (q.side === 'white');
    const number = q.number + Math.floor((i + (q.side === 'white' ? 0 : 1)) / 2);
    if (whiteMoves) return `${number}. ${san}`;
    return i === 0 ? `${number}... ${san}` : san;
  }).join(' ');
}

/** `today` is the real day; `day` is the one being played. `vs` is the score a friend's link asks you to beat. `jumped` when you picked the day on this page. */
function start(root, questions, { day, today, vs, jumped, openDay }) {
  const late = day !== today;
  const note = document.getElementById('daily-note');
  const box = document.getElementById('daily-play');
  const marks = document.getElementById('daily-marks');
  const header = document.querySelector('.site-header');
  const saved = load();
  const open = !late && saved.open && saved.open.day === day && Array.isArray(saved.open.moves) ? saved.open.moves : [];
  const picks = open.filter((uci, i) => questions[i] && questions[i].moves[uci]);
  const results = () => picks.map((uci, i) => isRight(questions[i], uci));

  function paint(side) {
    const white = side === 'white';
    [[root, 'sheet--'], [header, 'site-header--']].forEach(([node, prefix]) => {
      node.classList.toggle(`${prefix}canary`, white);
      node.classList.toggle(`${prefix}pink`, !white);
    });
  }

  function say(text) {
    note.textContent = text;
    note.hidden = !text;
  }

  function drawMarks(now) {
    const done = results();
    marks.replaceChildren(...questions.map((q, i) => {
      const state = i < done.length ? (done[i] ? 'is-right' : 'is-wrong') : (i === now ? 'is-now' : '');
      const label = i < done.length ? (done[i] ? 'right' : 'wrong') : 'not answered';
      return el('li', { className: state }, el('span', { className: 'sr-only' }, `Position ${i + 1}: ${label}`));
    }));
  }

  /** Shows one position. `again` is a look back after the round: already answered, straight to the solution. */
  async function show(index, { moveFocus = false, again = false } = {}) {
    const q = questions[index];
    const best = q.line[0];
    const mover = sideName(q.side);
    const other = sideName(q.side === 'white' ? 'black' : 'white');
    const lastNumber = q.side === 'white' ? `${q.number - 1}...` : `${q.number}.`;
    paint(q.side);
    drawMarks(again ? -1 : index);
    const heading = el('h2', { className: 'daily-question', tabindex: '-1' }, `${mover} to move. What’s the best move?`);
    const boardBox = el('div', { className: 'daily-board' });
    const opening = q.href ? el('a', { href: `/${q.href}` }, typographic(q.opening)) : typographic(q.opening);
    const intro = el('p', {}, opening, `. ${other} just played ${lastNumber} ${q.last[1]}.`);
    const after = el('div', { className: 'daily-after', 'aria-live': 'polite' });
    const how = el('p', { className: 'daily-how' }, 'Click a piece to see where it can go, or drag it. You get one try.');
    if (!again) after.append(how);
    box.replaceChildren(el('div', { className: 'daily-position' }, boardBox, el('div', { className: 'daily-side' }, heading, intro, after)));
    if (moveFocus) heading.focus({ preventScroll: true });
    if (moveFocus && box.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });

    const board = createMoveBoard(boardBox, {
      board: boardFromFen(q.board), flip: q.side === 'black', blackFirst: q.side === 'white',
      label: `The board in the ${q.opening} after ${other} played ${q.last[1]}, ${mover} to move`,
    });
    await board.play(q.last[0]);

    let uci = picks[index];
    if (!again) {
      uci = await board.ask(q.moves);
      picks[index] = uci;
      if (!late) save({ ...load(), open: { day, moves: picks } });
      drawMarks(index);
    }
    const right = isRight(q, uci);
    if (!right && !again) {
      if (!reducedMotion()) await wait(500);
      board.undo();
    }
    if (again || !right) await board.play(best);
    board.setLabel(`The board after the best move, ${q.sans[0]}`);

    const answer = right ? q.moves[uci] : q.sans[0];
    const verdict = again
      ? el('p', {}, el('b', {}, `${q.sans[0]} is the best move.`), ` ${IDEAS[q.idea] || ''}`)
      : el('p', {}, el('b', { className: 'daily-verdict' }, right ? 'Right.' : 'Not this time.'), ' ',
        right ? `${answer} is the best move. ${IDEAS[q.idea] || ''}` : `You played ${q.moves[uci]}. The best move is ${q.sans[0]}. ${IDEAS[q.idea] || ''}`);
    const last = index === questions.length - 1;
    const next = again
      ? el('button', { type: 'button', className: 'action-link action-link--primary', onclick: () => finish(true) }, 'Back to your score')
      : el('button', { type: 'button', className: 'action-link action-link--primary', onclick: () => (last ? finish(true) : show(index + 1, { moveFocus: true })) }, last ? 'See your score' : 'Next position');
    const buttons = el('div', { className: 'action-row' }, next);
    after.replaceChildren(verdict, buttons);
    // Another mate than the one in the answer ends the game there, so there's nothing to play on.
    if (q.line.length > 1 && (right ? uci === best : true)) {
      const onward = el('button', { type: 'button', className: 'action-link', onclick: async () => {
        next.focus({ preventScroll: true });
        onward.remove();
        const moves = el('p', { className: 'daily-line' }, lineText(q));
        buttons.before(moves);
        for (const move of q.line.slice(1)) {
          if (!reducedMotion()) await wait(450);
          await board.play(move);
        }
        board.setLabel(`The board after ${lineText(q)}`);
      } }, 'Show what comes next');
      buttons.append(onward);
    }
    after.append(el('p', { className: 'daily-source' }, el('a', { href: `https://lichess.org/training/${q.id}`, rel: 'noopener noreferrer' }, 'Study it on Lichess'), `, where it’s rated ${q.rating}.`));
    if (document.activeElement === document.body || again) next.focus({ preventScroll: true });
    if (after.getBoundingClientRect().bottom > window.innerHeight) after.scrollIntoView({ block: 'end', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  function finish(moveFocus) {
    const done = results();
    const right = done.filter(Boolean).length;
    const before = load();
    const first = !(before.days && before.days[day]);
    const record = { ...nextRecord(before, day, done, today), open: late ? before.open : { day, moves: picks } };
    save(record);
    if (first) count(late ? 'daily-older-done' : 'daily-done');
    say('');
    drawDays(today, openDay);
    paint('white');
    drawMarks(-1);
    const share = el('button', { type: 'button', className: 'action-link action-link--primary', onclick: async () => {
      const text = shareText(day, done);
      count('daily-share');
      try {
        if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          share.textContent = 'Copied, paste it anywhere';
        }
      } catch (err) { /* closed the share sheet */ }
    } }, 'Share your score');
    const friend = vs === null ? '' : `Your friend got ${vs}. ${right > vs ? 'You win. ' : (right === vs ? 'It’s a draw. ' : '')}`;
    const missed = Array.from({ length: today }, (_, i) => today - i).find((d) => !record.days[d]);
    const go = (text, to) => el('button', { type: 'button', className: 'action-link', onclick: () => openDay(to) }, text);
    const more = missed === undefined
      ? el('a', { className: 'action-link', href: '/chess-opening-trap-quiz.html' }, 'Try the trap quiz')
      : go(missed === today ? 'Play today’s five' : `Play the five from ${dateOfDay(missed)}`, missed);
    const total = el('h2', { className: 'daily-result', tabindex: '-1', 'aria-label': `${right} out of ${done.length}` }, `${right}/${done.length}`);
    const review = questions.map((q, i) => el('li', {},
      el('span', {}, `${done[i] ? 'Right' : 'Missed'}: `, el('b', {}, q.sans[0]), ` in the ${typographic(q.opening)}`),
      el('button', { type: 'button', className: 'daily-again', onclick: () => show(i, { moveFocus: true, again: true }) }, 'Look again', el('span', { className: 'sr-only' }, ` at position ${i + 1}`))));
    box.replaceChildren(
      total,
      el('p', { className: 'subtitle' }, `${friend}${late ? `That was ${dateOfDay(day)}.` : `Your streak is ${record.streak}.${record.best > record.streak ? ` Your best is ${record.best}.` : ''} Five new ones tomorrow.`}`),
      el('div', { className: 'action-row' }, share, more),
      ...(!late && record.streak >= KEEP_FROM && record.streak % KEEP_EVERY === KEEP_FROM ? [el('p', {}, 'Your streak only lives in this browser. ', el('a', { href: '/keep.html' }, 'Keep a copy'), ' so you can’t lose it.')] : []),
      el('ul', { className: 'daily-review' }, ...review)
    );
    if (moveFocus) {
      total.focus({ preventScroll: true });
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    }
  }

  const streak = streakOn(saved, today);
  if (vs !== null) say(`Your friend got ${vs} out of ${questions.length} on these.`);
  else if (late) say(`The five from ${dateOfDay(day)}`);
  else if (streak > 1 && saved.last !== today) say(`Your streak is ${streak}`);
  else say('');
  if (picks.length >= questions.length) finish(jumped);
  else show(picks.length, { moveFocus: jumped });
}

/** Every day so far, newest first, with your score on the ones you've played. */
function drawDays(today, openDay) {
  const played = load().days || {};
  const days = Array.from({ length: Math.min(today, 90) }, (_, i) => today - i);
  document.getElementById('daily-days').replaceChildren(...days.map((day) => {
    const done = played[day];
    const score = done ? `${done.filter(Boolean).length}/${done.length}` : 'Play';
    return el('li', {}, el('button', { type: 'button', className: done ? 'is-played' : '', onclick: () => openDay(day) }, el('b', {}, score), day === today ? 'Today' : dateOfDay(day)));
  }));
  document.getElementById('daily-older').hidden = false;
}

const root = document.getElementById('daily');
if (root) {
  const today = dayNumber(new Date());
  const open = async (day, { vs = null, jumped = true } = {}) => {
    const { file, at } = placeOfDay(day, Number(root.dataset.days));
    try {
      const response = await fetch(`/${file}`);
      if (!response.ok) throw new Error(String(response.status));
      const days = await response.json();
      start(root, days[at], { day, today, vs, jumped, openDay: open });
    } catch (err) {
      document.getElementById('daily-play').append(el('p', { role: 'alert' }, 'Those positions didn’t load. Check your connection and refresh the page.'));
    }
  };
  const asked = readChallenge(window.location.hash, today);
  open(asked.day, { vs: asked.vs, jumped: false });
  drawDays(today, open);
}
