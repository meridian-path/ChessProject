'use strict';

/**
 * repertoire-builder.html. Everything happens in the visitor's browser: the
 * repertoires live in localStorage, the scores are this site's own files, and
 * nothing is sent anywhere.
 *
 * `current` is the repertoire on the board. It's one of `repertoires` (the saved
 * list, changed in place and written out whole), or a new one that joins the
 * list with its first move. `path` is the position on the board, as the moves
 * that lead to it.
 */

const { atBand } = require('../ratingBands');
const {
  createRepertoire,
  nodeAtPath,
  isOwnPly,
  addMove,
  deleteNode,
  setName,
  countNodes,
  size,
  toPgn,
  mergeTree,
  parseRepertoireList,
  sanitizeFilename,
  STORAGE_KEY,
  MAX_REPERTOIRES,
  MAX_TOTAL_BYTES,
} = require('../repertoireModel');
const { AS_GOOD, compareCommon } = require('../commonMoves');
const { coverage, progress, outOf100 } = require('../repertoireCoverage');
const { moveText } = require('../drillLogic');
const { lookup } = require('./bandData.client');
const { readBandState, writeBandState } = require('./bandState.client');
const { nameOfLine } = require('./openingNames');
const { createTree, samePath } = require('./repertoireTree');
const { createLoad } = require('./repertoireLoad');
const { count } = require('./count');
const { COLOR } = require('../boardWidget');
const { mountFreeBoard } = require('../boardWidgetFree');
const { applyExplorerUci } = require('../buildPackCore');
const { formatInterval } = require('../stats');
const { formatPct } = require('../render');
const { Chess } = require('chess.js');

const DEFAULT_NAME = 'My repertoire';
const MAX_UNDO = 50;
// Below this the ± itself can't be trusted: ten wins out of ten would read "100% ±0.0".
const MIN_SCORED_GAMES = 30;
const SHOWN_MOVES = 6;
const WORTH_ANSWERING = 0.01; // a reply rarer than 1 in 100 can wait

const byId = (id) => document.getElementById(id);
const colorName = (side) => (side === 'white' ? 'White' : 'Black');
const other = (side) => (side === 'white' ? 'black' : 'white');
const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const listed = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join(''));

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function start() {
  const layout = byId('rb-layout');
  const boardEl = byId('rb-board');
  const movesEl = byId('rb-moves');
  const noteEl = byId('rb-note');
  const noticeEl = byId('rb-notice');
  const aboutEl = byId('rb-about');
  const savedEl = byId('rb-saved');
  const ratingSelect = byId('rb-rating');
  const picker = byId('rb-current');
  const nameInput = byId('rb-name-input');
  const removeBtn = byId('rb-remove-btn');

  let repertoires = [];
  let current = null;
  let path = [];
  let board = null;
  let orientation = COLOR.white;
  let undoSnapshots = []; // the tree and the path from before each change, the newest last
  let showAll = false; // the rarer moves of this position too
  let progressRun = 0;

  const isSaved = () => repertoires.includes(current);
  const isEmpty = () => current.root.children.length === 0;
  const newest = (list) => list.reduce((a, b) => (!a || b.updated > a.updated ? b : a), null);

  // --- keeping it ------------------------------------------------------------

  function say(text, state = '') {
    noteEl.textContent = text;
    noteEl.dataset.state = state;
  }

  function loadRepertoires() {
    let raw = null;
    try { raw = window.localStorage.getItem(STORAGE_KEY); } catch (err) { /* storage is off */ }
    if (!raw) return;
    const result = parseRepertoireList(raw);
    if (result.ok) {
      repertoires = result.list;
      return;
    }
    // Never a silent wipe: whatever is there can be saved to a file first.
    notice('I couldn’t read the repertoires saved in this browser. You can download what’s there before you start over.', [
      ['Download it', () => download('repertoire-builder-recovery.json', raw)],
      ['Start over', () => {
        try { window.localStorage.removeItem(STORAGE_KEY); } catch (err) { /* storage is off */ }
        noticeEl.hidden = true;
      }],
    ]);
  }

  /** Writes the whole list, after every change, so closing the page at any moment loses nothing. */
  function save() {
    let problem = '';
    if (size(repertoires) > MAX_TOTAL_BYTES) {
      problem = 'This didn’t save, because your repertoires have grown past what fits here. Save this one as a PGN, then delete one.';
    } else {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(repertoires));
      } catch (err) {
        problem = 'This didn’t save. Your browser’s storage is full or turned off, so save it as a PGN before you leave.';
      }
    }
    savedEl.dataset.state = problem ? 'error' : '';
    if (problem) say(problem, 'error');
    showSaved(problem ? 'not saved' : 'saved in this browser');
  }

  function showSaved(how) {
    savedEl.textContent = `${plural(countNodes(current.root), 'move')}, ${how}`;
  }

  // Another tab saves the whole list too, so take over what it wrote before adding to it.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    const result = parseRepertoireList(event.newValue || '[]');
    if (!result.ok) return;
    const wasSaved = isSaved();
    repertoires = result.list;
    const same = repertoires.find((r) => r.id === current.id);
    if (same && JSON.stringify(same.root) === JSON.stringify(current.root)) current = same;
    else if (same || wasSaved) {
      const at = path;
      open(same || newest(repertoires) || draft('white'));
      if (same && nodeAtPath(current.root, at)) goTo(at);
      return;
    }
    draw();
  });

  function download(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = el('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /** Puts a new repertoire on the saved list, unless the list is full. */
  function keep() {
    if (isSaved()) return true;
    if (repertoires.length >= MAX_REPERTOIRES) {
      say(`You already have ${MAX_REPERTOIRES} repertoires, and that’s all I can keep here. Delete one you don’t need first.`, 'error');
      return false;
    }
    repertoires.push(current);
    return true;
  }

  function uniqueName(name) {
    const taken = new Set(repertoires.map((r) => r.name));
    let unique = name;
    for (let n = 2; taken.has(unique); n += 1) unique = `${name} ${n}`;
    return unique;
  }

  function draft(side, name = DEFAULT_NAME) {
    return createRepertoire({ name: uniqueName(name), side, band: readBandState().band });
  }

  // --- chess -----------------------------------------------------------------

  function chessAt(moves) {
    const chess = new Chess();
    moves.forEach((uci) => applyExplorerUci(chess, uci));
    return chess;
  }

  function sansOf(moves) {
    return chessAt(moves).history();
  }

  // Undo puts new nodes in the tree, so a node always stands for the same line.
  const sans = new WeakMap();
  function sanAt(node, moves) {
    if (!sans.has(node)) sans.set(node, sansOf(moves).pop());
    return sans.get(node);
  }

  /** The files write castling as the king taking its own rook. */
  function plainUci({ uci, san }) {
    if (san.startsWith('O-O-O')) return `${uci.slice(0, 2)}c${uci[1]}`;
    return san.startsWith('O-O') ? `${uci.slice(0, 2)}g${uci[1]}` : uci;
  }

  // --- moving about ----------------------------------------------------------

  function showBoard({ slide = false } = {}) {
    const fen = chessAt(path).fen();
    if (board) {
      board.reset(fen, slide);
      return;
    }
    boardEl.replaceChildren();
    board = mountFreeBoard(boardEl, { fen, orientation, onMove: onBoardMove });
  }

  function turnBoard(side) {
    orientation = side === 'black' ? COLOR.black : COLOR.white;
    if (board) board.board.setOrientation(orientation);
  }

  function onBoardMove() {
    const last = board.chess.history({ verbose: true }).pop();
    if (last) playMove(last.lan, { onBoard: true });
  }

  function goTo(newPath, opts) {
    path = newPath;
    showAll = false;
    showBoard(opts);
    draw();
  }

  /** Plays a move from the position on the board and saves it if it's new. */
  function playMove(uci, { onBoard = false } = {}) {
    const node = nodeAtPath(current.root, path);
    const next = [...path, uci];
    let said = '';
    if (!node.children.some((c) => c.uci === uci)) {
      const san = sansOf(next).pop();
      const replaced = isOwnPly(current.side, path) ? node.children : [];
      const old = listed(replaced.map((c) => sanAt(c, [...path, c.uci])));
      const later = replaced.reduce((n, c) => n + countNodes(c), 0);
      // eslint-disable-next-line no-alert -- the site has no dialog of its own
      const goAhead = later === 0 || window.confirm(`Play ${san} here in place of ${old}? That deletes ${old} and the ${plural(later, 'move')} after it.`);
      if (!goAhead || !keep()) {
        showBoard();
        return;
      }
      remember();
      addMove(current, path, uci);
      save();
      if (old) said = `${san} took the place of ${old}.`;
      noticeEl.hidden = true;
    }
    path = next;
    showAll = false;
    if (!onBoard) showBoard({ slide: true });
    say(said);
    draw();
  }

  /** Goes to a line, adding what's missing but never replacing a move of yours. */
  function follow(moves, opts) {
    let at = [];
    let added = false;
    remember();
    for (const uci of moves) {
      const { children } = nodeAtPath(current.root, at);
      if (isOwnPly(current.side, at) && children.length > 0 && !children.some((c) => c.uci === uci)) break;
      if (!children.some((c) => c.uci === uci)) {
        if (!keep()) break;
        addMove(current, at, uci);
        added = true;
      }
      at = [...at, uci];
    }
    if (added) save();
    else undoSnapshots.pop();
    goTo(at, opts);
    if (at.length < moves.length && isSaved()) say('You already play a different move from here, so I didn’t add the rest.');
  }

  function remember() {
    undoSnapshots = [...undoSnapshots, { root: JSON.stringify(current.root), path }].slice(-MAX_UNDO);
  }

  function undo() {
    const before = undoSnapshots.pop();
    if (!before) return;
    current.root = JSON.parse(before.root);
    current.updated = new Date().toISOString();
    save();
    say('');
    goTo(before.path);
  }

  function remove(target) {
    const node = nodeAtPath(current.root, target);
    if (!node || target.length === 0) return;
    const later = countNodes(node);
    // eslint-disable-next-line no-alert -- the site has no dialog of its own
    if (later > 0 && !window.confirm(`Delete ${sanAt(node, target)} and the ${plural(later, 'move')} after it?`)) return;
    remember();
    deleteNode(current, target);
    save();
    if (samePath(path.slice(0, target.length), target)) goTo(target.slice(0, -1));
    else draw();
  }

  // --- what's on the page ----------------------------------------------------

  function draw() {
    const empty = isEmpty();
    byId('rb-back-btn').disabled = path.length === 0;
    byId('rb-reset-btn').disabled = path.length === 0;
    byId('rb-undo-btn').disabled = undoSnapshots.length === 0;
    byId('rb-starters').hidden = !empty || path.length > 0;
    byId('rb-starters').querySelectorAll('[data-side]').forEach((a) => { a.hidden = a.dataset.side !== current.side; });
    for (const id of ['rb-export-btn', 'rb-copy-btn']) byId(id).disabled = empty;
    byId('rb-delete-btn').disabled = !isSaved();
    byId('rb-side-switch').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === current.side)));
    byId('rb-current-name').textContent = current.name;
    byId('rb-practice-link').href = `drill.html#mine=${encodeURIComponent(current.id)}`;
    ratingSelect.value = current.band;
    if (document.activeElement !== nameInput) nameInput.value = current.name;
    drawPicker();
    drawLine();
    drawTree();
    drawMoves();
    drawProgress();
  }

  function drawPicker() {
    const all = isSaved() ? repertoires : [...repertoires, current];
    byId('rb-picker').hidden = all.length < 2;
    picker.replaceChildren(...all.map((r) => new Option(`${r.name} (${colorName(r.side)}, ${isSaved() || r !== current ? plural(countNodes(r.root), 'move') : 'new'})`, r.id, false, r === current)));
  }

  /** The moves so far, each one a way back, and what the opening is called. */
  function drawLine() {
    const here = path;
    byId('rb-where').hidden = path.length === 0;
    const chess = new Chess();
    const fens = [];
    const parts = path.map((uci, i) => {
      const { san } = applyExplorerUci(chess, uci);
      fens.push(chess.fen());
      const button = el('button', { type: 'button' }, san);
      if (i === path.length - 1) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => goTo(here.slice(0, i + 1)));
      return [...(i % 2 === 0 ? [el('span', { className: 'rb-num' }, `${i / 2 + 1}.`), ' '] : []), button, ' '];
    });
    byId('rb-line').replaceChildren(...parts.flat());
    if (path.length === 0) return;
    nameOfLine(fens).then((name) => { if (here === path) byId('rb-opening-name').textContent = name || ''; });
  }

  const tree = createTree(byId('rb-tree'), { onJump: (target) => goTo(target, { slide: true }), onRemove: remove });

  function drawTree() {
    byId('rb-tree-panel').hidden = isEmpty();
    tree.draw({ root: current.root, side: current.side, path, sanAt });
    if (!savedEl.dataset.state) showSaved(isSaved() ? 'saved in this browser' : 'not saved yet');
    const here = path.length > 0 && nodeAtPath(current.root, path);
    removeBtn.hidden = !here;
    if (!here) return;
    const later = countNodes(here);
    removeBtn.textContent = `Delete ${sanAt(here, path)}${later > 0 ? ` and the ${plural(later, 'move')} after it` : ''}`;
  }

  /** On a phone the list is below the board, and may have been scrolled away from its first row. */
  function showFromTheTop() {
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    const top = layout.getBoundingClientRect().top;
    const listTop = movesEl.getBoundingClientRect().top;
    if (top < -4 || listTop > window.innerHeight * 0.6) window.scrollTo({ top: window.scrollY + top, behavior: 'auto' });
  }

  // --- the moves people play here --------------------------------------------

  async function drawMoves() {
    const [here, rep, { band, pool }] = [path, current, current];
    // Another move, rating or repertoire since then makes this answer out of date.
    const isStale = () => here !== path || rep !== current || band !== current.band;
    const mine = isOwnPly(current.side, path);
    const mover = mine ? current.side : other(current.side);
    byId('rb-turn').textContent = mine
      ? (path.length < 2 ? 'Your first move' : 'Your move')
      : `${colorName(mover)}’s ${path.length === 0 ? 'first moves' : 'replies'}`;
    const hadFocus = movesEl.contains(document.activeElement);
    movesEl.inert = true;

    const result = await lookup({ play: here, band, pool });
    if (isStale()) return;
    const thin = result.coverage !== 'in' || result.moves.length === 0;
    const before = result.coverage !== 'unavailable' && thin && here.length > 0 ? await lookup({ play: here.slice(0, -1), band, pool }) : null;
    if (isStale()) return;

    // Pointing out a best move is for your own turn only.
    const compared = mine ? compareCommon(result.moves) : null;
    const top = compared && compared.common > 1 && compared.level.length === 0 ? compared.best : null;
    const rows = movesHere(result, mine);
    const parts = [];
    if (result.coverage === 'unavailable') parts.push(el('p', {}, 'The scores didn’t load. You may be offline. You can keep playing moves, and I’ll try again on the next one.'));
    else if (thin) parts.push(whyNoScores(result, before));
    if (rows.length > 0) parts.push(...table(rows, mine, top));
    movesEl.replaceChildren(...parts);
    if (!thin) movesEl.append(el('p', { className: 'rb-source' }, footnote(result, compared, top)));
    movesEl.inert = false;
    const first = hadFocus && movesEl.querySelector('.rb-pick');
    if (first) first.focus({ preventScroll: true }); // so the keyboard can go straight on
  }

  /** What people play, then anything of yours they don't. Scores turned to your side. */
  function movesHere(result, mine) {
    const { children } = nodeAtPath(current.root, path);
    const answerTo = (child) => child && child.children[0] && sanAt(child.children[0], [...path, child.uci, child.children[0].uci]);
    const rows = result.moves.slice().sort((a, b) => b.games - a.games).map((m) => {
      const uci = plainUci(m);
      const child = children.find((c) => c.uci === uci);
      return { uci, san: m.san, games: m.games, share: m.playedPct, score: mine ? m.score : 1 - m.score, half: (m.scoreHi - m.scoreLo) / 2, saved: Boolean(child), answer: mine ? null : answerTo(child) };
    });
    const known = new Set(rows.map((r) => r.uci));
    const rare = children.filter((c) => !known.has(c.uci)).map((c) => ({ uci: c.uci, san: sanAt(c, [...path, c.uci]), games: 0, saved: true, answer: mine ? null : answerTo(c) }));
    return [...rows, ...rare];
  }

  function table(rows, mine, top) {
    // Replies still without an answer come first, because those are the ones to do.
    const todo = mine ? rows : rows.filter((r) => !r.answer);
    const done = mine ? [] : rows.filter((r) => r.answer);
    const shown = todo.filter((r, i) => showAll || (mine ? i < SHOWN_MOVES || r.saved : i < SHOWN_MOVES && r.share >= WORTH_ANSWERING));
    const body = (list) => el('tbody', {}, ...list.map((r) => moveRow(r, mine, top)));
    const head = el('tr', {}, ...[['Move'], ['Of 100 games', 'num'], ['Your score', 'num'], ...(mine ? [] : [['Your answer']])]
      .map(([text, className = '']) => el('th', { scope: 'col', className }, text)));
    const parts = [el('table', { className: 'rb-moves' }, el('thead', {}, head), ...[shown, done].filter((list) => list.length > 0).map(body))];
    const hidden = todo.length - shown.length;
    if (hidden > 0) {
      const more = el('button', { type: 'button', className: 'rb-link' }, `Show ${plural(hidden, 'rarer move')}`);
      more.addEventListener('click', () => { showAll = true; drawMoves(); });
      parts.push(more);
    }
    return parts;
  }

  function moveRow(r, mine, top) {
    const here = path;
    const pick = el('button', { type: 'button', className: 'rb-pick' }, r.san);
    const move = el('td', {}, pick);
    if (top && r.san === top.san) move.append(' ', el('span', { className: 'rb-tag' }, 'Top score'));
    if (mine && r.saved) move.append(' ', el('span', { className: 'rb-tag rb-tag--yours' }, 'Yours'));
    const often = el('td', { className: 'num' }, r.games > 0 ? outOf100(r.share) : '–', ...(r.games > 0 ? [el('small', {}, plural(r.games, 'game'))] : []));
    const score = el('td', { className: 'num' }, r.games < MIN_SCORED_GAMES ? el('span', { className: 'rb-dash' }, '–') : `${formatPct(r.score * 100)}%`);
    if (r.games >= MIN_SCORED_GAMES) score.append(el('small', {}, formatInterval(r.half)));
    const row = el('tr', { className: mine && r.saved ? 'is-yours' : '' }, move, often, score, ...(mine ? [] : [el('td', {}, r.answer || el('span', { className: 'rb-num' }, 'none yet'))]));
    row.addEventListener('click', () => {
      if (here !== path) return; // a second tap before the next position's moves are in
      playMove(r.uci);
      showFromTheTop();
    });
    return row;
  }

  function footnote(result, compared, top) {
    const said = [`Your score, as ${colorName(current.side)}, is your wins plus half your draws.`];
    if (top) said.push('Top score is the best of the moves that at least 1 in 10 people play.');
    else if (compared && compared.common > 1) {
      const { best, level, common } = compared;
      const scores = [best, ...level].map((m) => m.score);
      const close = Math.max(...scores) - Math.min(...scores) <= AS_GOOD ? `within ${AS_GOOD * 100} points of each other` : 'too close to call';
      said.push(level.length === common - 1
        ? `The moves people play most score ${close}, so go with the one you like.`
        : `${listed([best, ...level].map((m) => m.san))} score ${close}.`);
    }
    said.push(`Counted from ${plural(result.games, 'blitz game')} ${atBand(current.band)}${result.retrieved ? ` on ${dayText(result.retrieved)}` : ''}.`);
    if (movesEl.querySelector('.rb-dash')) said.push(`A dash means fewer than ${MIN_SCORED_GAMES} games, too few to score.`);
    return said.join(' ');
  }

  function dayText(isoDate) {
    return new Date(`${isoDate}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function whyNoScores(result, before) {
    const rating = atBand(current.band);
    const [heading, why] = (() => {
      if (result.games > 0) return ['The games split up here', `${plural(result.games, 'game')} ${rating} reached this position, but no move was played often enough to score.`];
      if (result.maxPly && path.length >= result.maxPly) return ['That’s as far as the scores go', `I count the first ${result.maxPly / 2} moves of each game.`];
      if (before && before.coverage === 'in' && result.minGames) {
        return ['Not enough games from here', `Fewer than ${result.minGames} games ${rating} reached this position, so I can’t show scores. The position before it had ${before.games.toLocaleString('en-US')}.`];
      }
      return ['Not enough games from here', `Too few games ${rating} get this far to show scores.`];
    })();
    return el('div', { className: 'rb-thin' }, el('p', {}, el('strong', {}, `${heading}.`), ` ${why} You can keep playing moves of your own on the board.`));
  }

  // --- how far along it is ---------------------------------------------------

  const replies = new Map(); // what the other side plays, by rating and line
  async function repliesAt(band, pool, moves) {
    const key = `${band} ${moves.join(' ')}`;
    if (!replies.has(key)) {
      const result = await lookup({ play: moves, band, pool });
      if (result.coverage === 'unavailable') throw new Error('offline');
      replies.set(key, { moves: result.coverage === 'in' ? result.moves.map((m) => ({ uci: plainUci(m), share: m.playedPct })) : null });
    }
    return replies.get(key);
  }

  function shortLine(moves) {
    const all = sansOf(moves);
    if (all.length <= 8) return moveText(all);
    const from = (all.length - 3) - ((all.length - 3) % 2);
    return `… ${all.slice(from).map((san, i) => ((from + i) % 2 === 0 ? `${(from + i) / 2 + 1}. ${san}` : san)).join(' ')}`;
  }

  /** What to do here, until there's progress to show in its place. */
  async function drawProgress() {
    progressRun += 1;
    const run = progressRun;
    const { root, side, band, pool } = current;
    let counted = null;
    if (!isEmpty()) {
      try { counted = await coverage(root, side, (moves) => repliesAt(band, pool, moves)); } catch (err) { /* offline, and the list says so */ }
    }
    if (run !== progressRun) return;
    const at = counted && progress(counted, side);
    if (!at) {
      aboutEl.replaceChildren(el('p', {}, isOwnPly(side, path) ? 'Pick the move you want to play.' : 'Pick one, then choose your answer to it.'));
      return;
    }
    const parts = [el('p', {}, `${atBand(band, true)} you’re ready for `, el('strong', {}, `${at.atLeast ? 'at least ' : ''}${outOf100(at.share)} of 100 games`), ` up to move ${at.upTo}${at.next >= 0.005 ? `, and ${outOf100(at.next)} up to move ${at.upTo + 1}` : ''}.`)];
    const gap = counted.gaps[0];
    if (gap && gap.reach < WORTH_ANSWERING) {
      parts.push(el('p', {}, 'Nothing you haven’t answered comes up in more than 1 of 100 games.'));
    } else if (gap && !samePath(gap.path, path) && !samePath(gap.path.slice(0, -1), path)) {
      const go = el('button', { type: 'button', className: 'rb-link' }, shortLine(gap.path));
      go.addEventListener('click', () => { follow(gap.path, { slide: true }); showFromTheTop(); });
      parts.push(el('p', {}, 'Next: ', go, `, in ${outOf100(gap.reach)} of 100 games.`));
    }
    aboutEl.replaceChildren(...parts);
  }

  // --- which repertoire ------------------------------------------------------

  function open(rep) {
    current = rep;
    undoSnapshots = [];
    savedEl.dataset.state = '';
    say('');
    turnBoard(rep.side);
    goTo([]);
  }

  /** White and Black each have their own repertoire, so the switch goes to the other one. */
  function playAs(side) {
    if (side === current.side) return;
    noticeEl.hidden = true;
    if (isEmpty()) {
      current.side = side;
      if (isSaved()) save();
      turnBoard(side);
      goTo([]);
      return;
    }
    open(newest(repertoires.filter((r) => r.side === side)) || draft(side));
  }

  function notice(text, choices) {
    noticeEl.replaceChildren(el('p', {}, text), el('div', { className: 'rb-buttons' }, ...choices.map(([label, onClick]) => {
      const button = el('button', { type: 'button', className: 'rb-button' }, label);
      button.addEventListener('click', onClick);
      return button;
    })));
    noticeEl.hidden = false;
  }

  /** #moves=e2e4,e7e5&color=white&name=Italian%20Game: other pages link here with a position to start from. */
  function readLink() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const color = params.get('color');
    if (!params.has('moves') || (color !== 'white' && color !== 'black')) return null;
    window.history.replaceState(null, '', window.location.pathname);
    const chess = new Chess();
    try {
      const moves = params.get('moves').split(',').filter(Boolean).slice(0, 40)
        .map((uci) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).lan);
      return { moves, color, name: params.get('name') || DEFAULT_NAME };
    } catch (err) {
      return null; // not a real line
    }
  }

  function followLink({ moves, color, name }) {
    noticeEl.hidden = true;
    if (current && isEmpty() && current.side === color) { // an opening picked for the board in front of you
      if (current.name.startsWith(DEFAULT_NAME)) setName(current, uniqueName(name));
      follow(moves, { slide: true });
      return;
    }
    const same = repertoires.filter((r) => r.side === color && r.root.children.length > 0);
    const holding = newest(same.filter((r) => nodeAtPath(r.root, moves)));
    if (holding) {
      open(holding);
      goTo(moves);
      return;
    }
    open(draft(color, name));
    if (same.length === 0) {
      follow(moves);
      return;
    }
    // On the board, but in none of the saved ones until they say which.
    for (let i = 0; i < moves.length; i += 1) addMove(current, moves.slice(0, i), moves[i]);
    goTo(moves);
    notice(`${moveText(sansOf(moves))} isn’t in your repertoires yet. Where should it go?`, [
      ...same.map((r) => [r.name, () => { noticeEl.hidden = true; open(r); follow(moves); }]),
      ['A new one', () => { if (keep()) { noticeEl.hidden = true; save(); draw(); } }],
    ]);
  }

  function addLoaded({ root, name, side, band }, into) {
    if (into) {
      const target = repertoires.find((r) => r.id === into);
      const added = mergeTree(target, root);
      save();
      open(target);
      say(added > 0 ? `${plural(added, 'new move')} added.` : 'Everything in that PGN was here already.');
    } else {
      const was = current;
      current = { ...draft(side, name.trim() || DEFAULT_NAME), root };
      if (band) current.band = band;
      if (!keep()) {
        current = was;
        return false;
      }
      save();
      open(current);
      say(`${plural(countNodes(root), 'move')} loaded.`);
    }
    noticeEl.hidden = true;
    layout.scrollIntoView();
    return true;
  }

  // --- controls --------------------------------------------------------------

  byId('rb-side-switch').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) playAs(button.dataset.side);
  });
  ratingSelect.addEventListener('change', () => {
    current.band = ratingSelect.value;
    writeBandState({ ...readBandState(), band: current.band }); // the other pages follow
    if (isSaved()) save();
    draw();
  });
  picker.addEventListener('change', () => {
    noticeEl.hidden = true;
    const rep = repertoires.find((r) => r.id === picker.value);
    if (rep) open(rep);
  });
  nameInput.addEventListener('change', () => {
    setName(current, nameInput.value.trim() || DEFAULT_NAME);
    nameInput.value = current.name;
    if (isSaved()) save();
    byId('rb-current-name').textContent = current.name;
    drawPicker();
  });
  byId('rb-new-btn').addEventListener('click', () => {
    noticeEl.hidden = true;
    open(draft(current.side));
    layout.scrollIntoView();
  });
  byId('rb-delete-btn').addEventListener('click', () => {
    // eslint-disable-next-line no-alert -- the site has no dialog of its own
    if (!window.confirm(`Delete “${current.name}” and its ${plural(countNodes(current.root), 'move')}? You can’t undo this.`)) return;
    const { side } = current;
    repertoires = repertoires.filter((r) => r !== current);
    open(newest(repertoires.filter((r) => r.side === side)) || newest(repertoires) || draft(side));
    save();
    layout.scrollIntoView();
  });

  byId('rb-back-btn').addEventListener('click', () => goTo(path.slice(0, -1), { slide: true }));
  byId('rb-reset-btn').addEventListener('click', () => goTo([]));
  byId('rb-undo-btn').addEventListener('click', undo);
  byId('rb-flip-btn').addEventListener('click', () => turnBoard(orientation === COLOR.white ? 'black' : 'white'));
  removeBtn.addEventListener('click', () => remove(path));

  byId('rb-export-btn').addEventListener('click', () => {
    count('repertoire-export');
    download(sanitizeFilename(current.name), toPgn(current));
  });
  byId('rb-copy-btn').addEventListener('click', async ({ target }) => {
    const label = target.textContent;
    try {
      await navigator.clipboard.writeText(toPgn(current));
      count('repertoire-export');
      target.textContent = 'Copied';
    } catch (err) {
      target.textContent = 'Couldn’t copy';
    }
    window.setTimeout(() => { target.textContent = label; }, 2000);
  });
  createLoad({ repertoires: () => repertoires, onLoad: addLoaded });

  window.addEventListener('hashchange', () => {
    const link = readLink();
    if (link) followLink(link);
  });

  // --- first look ------------------------------------------------------------

  loadRepertoires();
  const link = readLink();
  if (link) followLink(link);
  else open(newest(repertoires) || draft('white'));
}

if (document.getElementById('rb-workspace')) start();
