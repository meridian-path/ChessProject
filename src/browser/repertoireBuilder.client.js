'use strict';

/**
 * Repertoire Builder v1 (spec section 3.1) -- esbuild entry point for
 * repertoire-builder.html's bundle (src/buildStatic.js's
 * buildRepertoireBuilderBundle() call, unchanged by this task -- see
 * src/renderRepertoireBuilder.js's header comment).
 *
 * Everything here runs entirely in the visitor's browser: repertoires are
 * built, saved (localStorage key rb.repertoires.v1, spec 3.1 PERSISTENCE),
 * and exported with zero data ever sent to any server. Band data
 * (src/browser/bandData.client.js) is a static, same-origin fetch of this
 * site's own committed shard files -- also never a third-party call.
 *
 * State model: `current` is always either `null` (no repertoire open) or a
 * direct reference into `repertoires` (the parsed localStorage array) --
 * mutating `current` via src/repertoireModel.js's ops therefore mutates the
 * array in place with no separate write-back step; persist() just
 * re-serializes the whole array.
 *
 * `path` is the current board position as an array of NORMALIZED
 * (standard chess.js long-algebraic, never Explorer-form) UCI moves from
 * the repertoire root -- the single source of truth this module keeps for
 * "where the board currently is", mirrored into the mounted board's own
 * `chess` instance, the move-path breadcrumb, and every bandData.lookup()
 * call.
 */

const { atBand, bandLabel } = require('../ratingBands');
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
  fromPgn,
  importPackJson,
  mergeTree,
  isValidNode,
  parseRepertoireList,
  sanitizeFilename,
  STORAGE_KEY,
  MAX_REPERTOIRES,
  MAX_TOTAL_BYTES,
} = require('../repertoireModel');
const { lookup: lookupBandData } = require('./bandData.client');
const { readBandState, onBandStateChange } = require('./bandState.client');
const { count } = require('./count');
const { COLOR } = require('../boardWidget');
const { mountFreeBoard } = require('../boardWidgetFree');
// buildPackCore.js, not buildPack.js -- see src/repertoireModel.js's own
// import comment / src/buildPackCore.js's header for why.
const { applyExplorerUci } = require('../buildPackCore');
const { formatInterval } = require('../stats');
const { escapeHtml, formatPct } = require('../render');
// eslint-disable-next-line global-require -- chess.js already a hard
// dependency of boardWidget.js/bandData.client.js; used here only for
// scratch replays (normalizing a candidate move, deriving SAN for the
// tree), never for anything visitor-supplied without going through
// applyExplorerUci first.
const { Chess } = require('chess.js');

(function () {
  const rootEl = document.getElementById('rb-workspace');
  if (!rootEl) return; // markup not present (shouldn't happen on this page) -- nothing to wire up

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------
  let repertoires = [];
  let current = null; // reference into `repertoires`, or null
  let path = []; // normalized UCI moves from the root, current board position
  let boardHandle = null;
  let orientation = COLOR.white;
  let undoSnapshots = []; // { repertoireJson, path } from before each change, the newest last
  let startFrom = null; // { color, name, moves } from a link that opens the builder at a position
  let saveDebounce = null;
  let createBand = readDefaultBand();
  let activeMobilePanel = 'band';
  // Import (spec 3.1 IMPORT / W1b): the most recently parsed-but-not-yet-
  // applied import (fromPgn/importPackJson's own `{root, ...}` result plus
  // hints for prefilling the confirm form). Cleared on cancel/apply/close.
  let pendingImport = null;

  // A generous client-side pre-check on a CHOSEN FILE's size, before it is
  // ever read into memory -- distinct from (and in addition to) the real
  // security gates inside fromPgn/importPackJson themselves (their own
  // MAX_IMPORT_PGN_BYTES/MAX_PACK_JSON_BYTES, both 2 MB), so an obviously
  // oversized file is rejected without reading a single byte of it.
  const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_UNDO = 50;
  // Below this the ± itself can't be trusted: ten wins out of ten would read "100% ±0.0".
  const MIN_SCORED_GAMES = 30;

  function readDefaultBand() {
    // Read-only use of the site-wide band state (spec: bandState.client.js
    // is "THE WS-1.4 INTEGRATION POINT" and must not gain a second source
    // of truth) -- purely a friendly default for the "create repertoire"
    // band picker, never written back to from here.
    try {
      const state = readBandState();
      const offered = document.querySelectorAll('.rb-band-choice[data-band]');
      for (const btn of offered) {
        if (btn.getAttribute('data-band') === state.band) return state.band;
      }
    } catch (err) {
      // fall through to the server-rendered default below
    }
    return null; // keep whatever the server-rendered aria-pressed default already shows
  }

  // ---------------------------------------------------------------------
  // DOM refs
  // ---------------------------------------------------------------------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const libraryEl = document.getElementById('rb-library');
  const createPanel = document.getElementById('rb-create-panel');
  const createForm = document.getElementById('rb-create-form');
  const nameInput = document.getElementById('rb-name-input');
  const bandChoiceGroup = document.getElementById('rb-band-choice-group');
  const savedPanel = document.getElementById('rb-saved-panel');
  const savedItemsEl = document.getElementById('rb-saved-items');
  const newBtn = document.getElementById('rb-new-btn');

  const importToggleBtn = document.getElementById('rb-import-toggle-btn');
  const importPanel = document.getElementById('rb-import-panel');
  const importFileInput = document.getElementById('rb-import-file');
  const importPasteEl = document.getElementById('rb-import-paste');
  const importParseBtn = document.getElementById('rb-import-parse-btn');
  const importStatusEl = document.getElementById('rb-import-status');
  const importConfirmEl = document.getElementById('rb-import-confirm');
  const importSummaryEl = document.getElementById('rb-import-summary');
  const importNameInput = document.getElementById('rb-import-name-input');
  const importSideFieldset = document.getElementById('rb-import-side-fieldset');
  const importBandChoiceGroup = document.getElementById('rb-import-band-choice-group');
  const importTargetSelect = document.getElementById('rb-import-target-select');
  const importConfirmBtn = document.getElementById('rb-import-confirm-btn');
  const importCancelBtn = document.getElementById('rb-import-cancel-btn');

  const workspaceEl = document.getElementById('rb-workspace');
  const currentNameEl = document.getElementById('rb-current-name');
  const savedNoteEl = document.getElementById('rb-saved-note');
  const exportBtn = document.getElementById('rb-export-btn');
  const renameBtn = document.getElementById('rb-rename-btn');
  const closeBtn = document.getElementById('rb-close-btn');
  const segmentedEl = document.querySelector('.rb-segmented');
  const tabBand = document.getElementById('rb-tab-band');
  const tabTree = document.getElementById('rb-tab-tree');
  const bandPanel = document.getElementById('rb-band-panel');
  const treePanel = document.getElementById('rb-tree-panel');
  const boardEl = document.getElementById('rb-board');
  const movePathEl = document.getElementById('rb-move-path');
  const flipBtn = document.getElementById('rb-flip-btn');
  const resetBtn = document.getElementById('rb-reset-btn');
  const undoBtn = document.getElementById('rb-undo-btn');
  const backBtn = document.getElementById('rb-back-btn');
  const ratingEl = document.getElementById('rb-rating');
  const practiceLink = document.getElementById('rb-practice-link');
  const createCancelBtn = document.getElementById('rb-create-cancel');
  const startFromEl = document.getElementById('rb-start-from');
  const bandTableWrapper = document.getElementById('rb-band-table-wrapper');
  const treeRootEl = document.getElementById('rb-tree-root');
  const nodeCountEl = document.getElementById('rb-node-count');

  // ---------------------------------------------------------------------
  // Persistence (spec 3.1 PERSISTENCE)
  // ---------------------------------------------------------------------

  function loadRepertoires() {
    let raw;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      repertoires = [];
      return;
    }
    if (!raw) {
      repertoires = [];
      return;
    }
    const result = parseRepertoireList(raw);
    if (result.ok) {
      repertoires = result.list;
      return;
    }
    // Never a silent wipe (spec 3.1): offer a real recovery path -- export
    // whatever bytes are still there, or start fresh.
    repertoires = [];
    showRecoveryBanner(raw, result.error);
  }

  function showRecoveryBanner(raw, errorMessage) {
    const banner = document.createElement('div');
    banner.className = 'rb-out-of-book';
    banner.setAttribute('role', 'alert');
    const p = document.createElement('p');
    p.textContent = `Your saved repertoires could not be read (${errorMessage}). You can export what is still there, or start fresh.`;
    banner.appendChild(p);
    const exportRawBtn = document.createElement('button');
    exportRawBtn.type = 'button';
    exportRawBtn.className = 'btn-secondary';
    exportRawBtn.textContent = 'Export raw data';
    exportRawBtn.addEventListener('click', () => downloadText('repertoire-builder-recovery.json', raw));
    const startFreshBtn = document.createElement('button');
    startFreshBtn.type = 'button';
    startFreshBtn.className = 'btn-secondary';
    startFreshBtn.textContent = 'Start fresh (clears unreadable data)';
    startFreshBtn.addEventListener('click', () => {
      try { window.localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
      banner.remove();
    });
    banner.appendChild(exportRawBtn);
    banner.appendChild(startFreshBtn);
    libraryEl.insertBefore(banner, libraryEl.firstChild);
  }

  function setSavedNote(state, text) {
    savedNoteEl.textContent = text;
    savedNoteEl.setAttribute('data-state', state);
  }

  function persistNow() {
    saveDebounce = null;
    const payload = JSON.stringify(repertoires);
    const bytes = size(repertoires);
    if (bytes > MAX_TOTAL_BYTES) {
      setSavedNote('error', 'Could not save: your saved repertoires are too large. Delete one, or export and remove it.');
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, payload);
      setSavedNote('saved', `Saved ${new Date().toLocaleTimeString()}`);
    } catch (err) {
      setSavedNote('error', 'Could not save (your browser storage may be full or disabled).');
    }
  }

  // Visible "Saving..." within 100ms of the action (design-standards.md's
  // response-time rule), actual write debounced at 500ms (spec 3.1).
  function schedulePersist() {
    setSavedNote('saving', 'Saving…');
    if (saveDebounce) window.clearTimeout(saveDebounce);
    saveDebounce = window.setTimeout(persistNow, 500);
  }

  // Leaving right after a move must not lose it.
  window.addEventListener('pagehide', () => {
    if (!saveDebounce) return;
    window.clearTimeout(saveDebounce);
    persistNow();
  });

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------------
  // Undo
  // ---------------------------------------------------------------------

  function snapshotForUndo() {
    if (!current) return;
    undoSnapshots = [...undoSnapshots, { repertoireJson: JSON.stringify(current), path: path.slice() }].slice(-MAX_UNDO);
    undoBtn.disabled = false;
  }

  function performUndo() {
    const undoSnapshot = undoSnapshots.pop();
    if (!undoSnapshot || !current) return;
    const { root } = JSON.parse(undoSnapshot.repertoireJson);
    current.root = root;
    path = undoSnapshot.path;
    rebuildBoardAtPath();
    renderMovePath();
    renderTree();
    refreshBandTable();
    schedulePersist();
  }

  // ---------------------------------------------------------------------
  // Chess replay helpers
  // ---------------------------------------------------------------------

  /** A fresh Chess() replayed to `path` (normalized standard UCI, safe via applyExplorerUci). */
  function chessAtPath(p) {
    const chess = new Chess();
    for (const uci of p) {
      applyExplorerUci(chess, uci);
    }
    return chess;
  }

  /** Normalizes an Explorer-form (or already-standard) uci at the CURRENT path into this project's standard chess.js form, and returns the move's SAN too. */
  function normalizeUciAtCurrentPath(uci) {
    const chess = chessAtPath(path);
    const result = applyExplorerUci(chess, uci);
    return { uci: `${result.from}${result.to}${result.promotion || ''}`, san: result.san, fen: chess.fen() };
  }

  // ---------------------------------------------------------------------
  // Board mount / move commit
  // ---------------------------------------------------------------------

  function rebuildBoardAtPath() {
    const chess = chessAtPath(path);
    if (boardHandle) {
      boardHandle.reset(chess.fen());
    } else {
      boardHandle = mountFreeBoard(boardEl, { fen: chess.fen(), orientation, onMove: onBoardMove });
    }
    undoBtn.disabled = undoSnapshots.length === 0;
  }

  function onBoardMove(moveInfo) {
    // mountFreeBoard's onMove gives {san, fen, isGameOver}, not uci --
    // boardHandle.chess is the SAME chess.js instance that just made the
    // move (see boardWidget.js's mountFreeBoard), so its own history is the
    // correct, cheapest source for the move actually played.
    const history = boardHandle.chess.history({ verbose: true });
    const last = history[history.length - 1];
    if (!last) return;
    const uci = `${last.from}${last.to}${last.promotion || ''}`;
    commitMove(uci, { alreadyOnBoard: true });
  }

  /**
   * @param {string} uci already normalized, standard chess.js form.
   * @param {{alreadyOnBoard?: boolean}} [opts] true when the board's own
   *   cm-chessboard visual already reflects this move (a real drag/click on
   *   the board itself) -- false (the default, band-row clicks) means this
   *   function must also drive the board's visual via reset().
   */
  function commitMove(uci, { alreadyOnBoard = false } = {}) {
    if (!current) return;
    snapshotForUndo();
    addMove(current, path, uci);
    path = [...path, uci];
    if (!alreadyOnBoard) {
      const chess = chessAtPath(path);
      boardHandle.reset(chess.fen());
    }
    renderMovePath();
    renderTree();
    refreshBandTable();
    schedulePersist();
  }

  function jumpToPath(newPath) {
    path = newPath;
    rebuildBoardAtPath();
    renderMovePath();
    renderTree();
    refreshBandTable();
  }

  // ---------------------------------------------------------------------
  // Move-path breadcrumb
  // ---------------------------------------------------------------------

  function renderMovePath() {
    backBtn.disabled = path.length === 0;
    practiceLink.hidden = countNodes(current.root) === 0;
    const ol = document.createElement('ol');
    const startLi = document.createElement('li');
    if (path.length === 0) {
      startLi.setAttribute('aria-current', 'page');
      startLi.textContent = 'Starting position';
      ol.appendChild(startLi);
    } else {
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'rb-crumb-link';
      startBtn.textContent = 'Start';
      startBtn.addEventListener('click', () => jumpToPath([]));
      startLi.appendChild(startBtn);
      ol.appendChild(startLi);

      const chess = new Chess();
      path.forEach((uci, i) => {
        const result = applyExplorerUci(chess, uci);
        const sep = document.createElement('li');
        sep.className = 'breadcrumb-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '/';
        ol.appendChild(sep);
        const li = document.createElement('li');
        const isLast = i === path.length - 1;
        if (isLast) {
          li.setAttribute('aria-current', 'page');
          li.textContent = result.san;
        } else {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'rb-crumb-link';
          btn.textContent = result.san;
          const targetPath = path.slice(0, i + 1);
          btn.addEventListener('click', () => jumpToPath(targetPath));
          li.appendChild(btn);
        }
        ol.appendChild(li);
      });
    }
    movePathEl.replaceChildren(ol);
  }

  // ---------------------------------------------------------------------
  // Tree rendering (spec 3.1: full-width, arrow-key navigation, Enter jumps board, delete-with-confirm)
  // ---------------------------------------------------------------------

  function renderTree() {
    if (!current) {
      treeRootEl.replaceChildren();
      nodeCountEl.textContent = '';
      return;
    }
    nodeCountEl.textContent = `${countNodes(current.root)} move${countNodes(current.root) === 1 ? '' : 's'} saved`;
    const chess = new Chess();
    const rootUl = buildTreeLevel(current.root, [], chess);
    treeRootEl.replaceChildren(...rootUl.childNodes);
  }

  /** Only a choice of moves steps in. One line of play goes straight down, or its eighth move would be off the side of a phone. */
  function buildTreeLevel(node, nodePath, chess, amongOthers = false) {
    const ul = document.createElement('ul');
    ul.className = node.children.length > 1 || amongOthers ? 'rb-tree' : 'rb-tree rb-tree--straight';
    ul.setAttribute('role', 'group');
    for (const child of node.children) {
      const result = applyExplorerUci(chess, child.uci);
      const childPath = [...nodePath, child.uci];
      const li = document.createElement('li');
      li.setAttribute('role', 'none');

      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'rb-tree-node-row';
      row.setAttribute('role', 'treeitem');
      row.setAttribute('tabindex', '-1');
      row.dataset.path = JSON.stringify(childPath);
      const isCurrent = pathsEqual(childPath, path);
      if (isCurrent) row.setAttribute('aria-current', 'true');
      const label = document.createElement('span');
      label.textContent = result.san;
      row.appendChild(label);

      const delBtn = document.createElement('span');
      delBtn.className = 'rb-tree-delete';
      delBtn.setAttribute('role', 'button');
      delBtn.setAttribute('tabindex', '-1');
      delBtn.setAttribute('aria-label', `Delete ${result.san} and everything after it`);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        confirmAndDelete(childPath, result.san);
      });

      row.addEventListener('click', () => jumpToPath(childPath));
      row.addEventListener('keydown', (e) => onTreeKeydown(e, row));
      li.appendChild(row);
      li.appendChild(delBtn);

      if (child.children.length > 0) {
        li.appendChild(buildTreeLevel(child, childPath, chess, node.children.length > 1));
      }
      ul.appendChild(li);
      chess.undo();
    }
    return ul;
  }

  function pathsEqual(a, b) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }

  function confirmAndDelete(nodePath, san) {
    const node = nodeAtPath(current.root, nodePath);
    if (!node) return;
    const descendants = countNodes(node);
    const suffix = descendants > 0 ? ` and its ${descendants} following move${descendants === 1 ? '' : 's'}` : '';
    // eslint-disable-next-line no-alert -- native confirm is the deliberate choice for this task's budget (spec: "behind a confirm that names the count"); no custom modal component built here.
    if (!window.confirm(`Delete ${san}${suffix}?`)) return;
    snapshotForUndo();
    deleteNode(current, nodePath);
    if (path.length >= nodePath.length && pathsEqual(path.slice(0, nodePath.length), nodePath)) {
      // the board was somewhere inside the deleted subtree -- back up to the deleted node's parent
      jumpToPath(nodePath.slice(0, -1));
    } else {
      renderTree();
    }
    schedulePersist();
  }

  // Roving-tabindex arrow-key navigation (WAI-ARIA treeview pattern):
  // Up/Down move focus across the flattened, currently-visible row order;
  // Right moves into the first child; Left moves to the parent; Enter/Space
  // jumps the board to that row's position.
  function onTreeKeydown(e, row) {
    const rows = $$('.rb-tree-node-row', treeRootEl);
    const idx = rows.indexOf(row);
    if (idx === -1) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusRow(rows[Math.min(idx + 1, rows.length - 1)]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusRow(rows[Math.max(idx - 1, 0)]);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const li = row.closest('li');
      const childRow = li && $('ul .rb-tree-node-row', li);
      if (childRow) focusRow(childRow);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const parentUl = row.closest('li').parentElement;
      const parentRow = parentUl && parentUl.closest('li') && $(':scope > .rb-tree-node-row', parentUl.closest('li'));
      if (parentRow) focusRow(parentRow);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      jumpToPath(JSON.parse(row.dataset.path));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      // Keyboard-reachable equivalent of the row's own delete (x) control,
      // which is deliberately tabindex="-1" (a roving-tabindex treeview
      // exposes one stop per row, not two) -- without this, a keyboard-only
      // visitor could navigate the tree but never delete a node from it.
      e.preventDefault();
      const label = row.querySelector('span') ? row.querySelector('span').textContent : '';
      confirmAndDelete(JSON.parse(row.dataset.path), label);
    }
  }

  function focusRow(row) {
    if (!row) return;
    $$('.rb-tree-node-row', treeRootEl).forEach((r) => r.setAttribute('tabindex', '-1'));
    row.setAttribute('tabindex', '0');
    row.focus();
  }

  // ---------------------------------------------------------------------
  // Band reply table (spec 3.1: THE live band table -- the whole point)
  // ---------------------------------------------------------------------

  function inRepertoireUci() {
    const node = nodeAtPath(current.root, path);
    if (!node) return new Set();
    return new Set(node.children.map((c) => c.uci));
  }

  async function refreshBandTable() {
    if (!current) return;
    const requestPath = path;
    const { band, pool } = current;
    // A newer move, another rating or a closed repertoire makes this answer out of date.
    const isStale = () => requestPath !== path || !current || current.band !== band;
    bandTableWrapper.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'rb-empty-note';
    loading.textContent = 'Loading scores…';
    bandTableWrapper.appendChild(loading);

    const result = await lookupBandData({ play: requestPath, band, pool });
    if (isStale()) return;

    if (result.coverage === 'unavailable') {
      bandTableWrapper.replaceChildren();
      const p = document.createElement('p');
      p.className = 'rb-empty-note';
      p.textContent = 'The scores didn’t load. You may be offline. You can keep building, and it will try again on your next move.';
      bandTableWrapper.appendChild(p);
      return;
    }

    // A position can be in the data with no single move played often enough to list.
    if (result.coverage === 'out-of-book' || result.moves.length === 0) {
      const before = requestPath.length > 0 ? await lookupBandData({ play: requestPath.slice(0, -1), band, pool }) : null;
      if (!isStale()) renderOutOfBook(result, before);
      return;
    }

    renderBandRows(result);
  }

  function dayText(isoDate) {
    return new Date(`${isoDate}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  /** Says which rating the numbers are for, with a way to use the one at the top of the page. */
  function renderRating() {
    ratingEl.replaceChildren(`Games ${atBand(current.band)}.`);
    const wanted = readBandState().band;
    if (wanted === current.band) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rb-crumb-link';
    btn.textContent = `Show ${bandLabel(wanted)} instead`;
    btn.addEventListener('click', () => useRating(wanted));
    ratingEl.append(btn);
  }

  function useRating(band) {
    current.band = band;
    renderRating();
    refreshBandTable();
    schedulePersist();
  }

  /** @returns {[string, string]} a heading and a sentence on why there are no scores here. */
  function whyNoScores(result, before) {
    const rating = atBand(current.band);
    if (result.games > 0) return ['The games split up here', `${result.games.toLocaleString()} games ${rating} reached this position, but no move was played often enough to score.`];
    if (result.maxPly && path.length >= result.maxPly) return ['That’s as far as the scores go', `I count the first ${result.maxPly / 2} moves of each game.`];
    if (before && before.coverage === 'in' && result.minGames) {
      return ['Not enough games from here', `Fewer than ${result.minGames} games ${rating} reached this position, so I can’t show scores. The position before it had ${before.games.toLocaleString()}.`];
    }
    return ['Not enough games from here', `Too few games ${rating} get this far to show scores.`];
  }

  function renderOutOfBook(result, before) {
    const [heading, why] = whyNoScores(result, before);
    const div = document.createElement('div');
    div.className = 'rb-out-of-book';
    const h4 = document.createElement('h4');
    h4.textContent = heading;
    const p = document.createElement('p');
    p.textContent = why;
    const p2 = document.createElement('p');
    p2.textContent = 'You can keep adding moves of your own on the board.';
    div.append(h4, p, p2);
    bandTableWrapper.replaceChildren(div);
  }

  function renderBandRows(result) {
    const yours = inRepertoireUci();
    const table = document.createElement('table');
    table.className = 'rb-band-table';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr><th>Move</th><th class="num rb-games">Games</th><th class="num">Played</th><th class="num">Score</th><th><span class="sr-only">Add it</span></th></tr>';
    table.appendChild(thead);
    const tbody = document.createElement('tbody');

    const sorted = result.moves.slice().sort((a, b) => b.games - a.games);
    for (const m of sorted) {
      const normalized = normalizeUciAtCurrentPath(m.uci);
      const isYours = yours.has(normalized.uci);
      const tr = document.createElement('tr');
      if (isYours) tr.className = 'rb-band-row--yours';

      const sanTd = document.createElement('td');
      sanTd.textContent = m.san;
      tr.appendChild(sanTd);

      const gamesTd = document.createElement('td');
      gamesTd.className = 'num rb-games';
      gamesTd.textContent = m.games.toLocaleString();
      tr.appendChild(gamesTd);

      const pctTd = document.createElement('td');
      pctTd.className = 'num';
      pctTd.textContent = m.playedPct != null ? `${formatPct(m.playedPct * 100)}%` : '–';
      tr.appendChild(pctTd);

      const scoreTd = document.createElement('td');
      scoreTd.className = 'num';
      if (m.games < MIN_SCORED_GAMES) {
        scoreTd.textContent = '–';
      } else {
        scoreTd.textContent = `${formatPct(m.score * 100)}%`;
        const ci = document.createElement('span');
        ci.className = 'ci';
        ci.textContent = ` ${formatInterval((m.scoreHi - m.scoreLo) / 2)}`;
        scoreTd.appendChild(ci);
      }
      tr.appendChild(scoreTd);

      const actionTd = document.createElement('td');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rb-play-btn';
      btn.setAttribute('aria-pressed', isYours ? 'true' : 'false');
      const more = document.createElement('span');
      more.className = 'rb-wide';
      more.textContent = isYours ? ' to your repertoire' : ' this move';
      btn.append(isYours ? 'Added' : 'Play', more);
      btn.addEventListener('click', () => commitMove(normalized.uci));
      actionTd.appendChild(btn);
      tr.appendChild(actionTd);

      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    const provenance = document.createElement('p');
    provenance.className = 'rb-provenance';
    provenance.textContent = `${result.games.toLocaleString()} games ${atBand(current.band)}${result.retrieved ? `, counted on ${dayText(result.retrieved)}` : ''}.${sorted.some((m) => m.games < MIN_SCORED_GAMES) ? ` A dash means fewer than ${MIN_SCORED_GAMES} games, too few to score.` : ''}`;

    bandTableWrapper.replaceChildren(table, provenance);
  }

  // ---------------------------------------------------------------------
  // Library (create / open / delete repertoires)
  // ---------------------------------------------------------------------

  function renderLibrary() {
    if (repertoires.length === 0) {
      savedPanel.hidden = true;
      createPanel.hidden = false;
      createCancelBtn.hidden = true;
      return;
    }
    createPanel.hidden = !startFrom;
    createCancelBtn.hidden = !startFrom;
    newBtn.hidden = Boolean(startFrom);
    savedPanel.hidden = false;
    savedItemsEl.replaceChildren();
    for (const rep of repertoires) {
      const li = document.createElement('li');
      li.className = 'rb-saved-item';
      const meta = document.createElement('div');
      const nameEl = document.createElement('strong');
      nameEl.textContent = rep.name;
      const metaLine = document.createElement('div');
      metaLine.className = 'rb-saved-item-meta';
      metaLine.textContent = `${rep.side === 'white' ? 'White' : 'Black'} · ${bandLabel(rep.band)} · ${countNodes(rep.root)} move${countNodes(rep.root) === 1 ? '' : 's'}`;
      meta.appendChild(nameEl);
      meta.appendChild(metaLine);

      const actions = document.createElement('div');
      actions.className = 'rb-saved-item-actions';
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn-primary';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => {
        const moves = startFrom && startFrom.color === rep.side ? startFrom.moves : [];
        clearStartFrom();
        openRepertoire(rep.id);
        followInto(moves);
      });
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn-secondary';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => deleteRepertoire(rep.id, rep.name));
      actions.appendChild(openBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(meta);
      li.appendChild(actions);
      savedItemsEl.appendChild(li);
    }
  }

  function deleteRepertoire(id, name) {
    // eslint-disable-next-line no-alert -- native confirm, same deliberate choice as confirmAndDelete() above.
    if (!window.confirm(`Delete the whole repertoire "${name}"? This cannot be undone.`)) return;
    repertoires = repertoires.filter((r) => r.id !== id);
    persistNow();
    renderLibrary();
  }

  function openRepertoire(id) {
    const rep = repertoires.find((r) => r.id === id);
    if (!rep) return;
    current = rep;
    path = [];
    orientation = current.side === 'black' ? COLOR.black : COLOR.white;
    undoSnapshots = [];
    libraryEl.hidden = true;
    workspaceEl.hidden = false;
    currentNameEl.textContent = current.name;
    practiceLink.href = `drill.html#mine=${encodeURIComponent(current.id)}`;
    renderRating();
    setSavedNote('idle', '');
    if (boardHandle) {
      boardHandle.destroy();
      boardHandle = null;
    }
    rebuildBoardAtPath();
    renderMovePath();
    renderTree();
    refreshBandTable();
  }

  /** Goes to a line in the open repertoire, adding what's missing but never replacing a move of yours. */
  function followInto(moves) {
    if (moves.length === 0) return;
    snapshotForUndo();
    let at = [];
    let added = false;
    for (const uci of moves) {
      const { children } = nodeAtPath(current.root, at);
      const mine = (at.length % 2 === 0) === (current.side === 'white');
      if (mine && children.length > 0 && children[0].uci !== uci) break;
      added = addMove(current, at, uci).changed || added;
      at = [...at, uci];
    }
    if (added) schedulePersist();
    else undoSnapshots.pop();
    jumpToPath(at);
    if (at.length < moves.length) setSavedNote('idle', 'You already have a different move from here, so the rest wasn’t added.');
  }

  function closeWorkspace() {
    if (boardHandle) {
      boardHandle.destroy();
      boardHandle = null;
    }
    current = null;
    path = [];
    workspaceEl.hidden = true;
    libraryEl.hidden = false;
    renderLibrary();
  }

  function handleCreateSubmit(e) {
    e.preventDefault();
    if (repertoires.length >= MAX_REPERTOIRES) {
      window.alert(`You already have ${MAX_REPERTOIRES} saved repertoires, the most this tool keeps. Delete one first.`); // eslint-disable-line no-alert -- native alert, same deliberate minimal-UI choice as the confirm() calls above.
      return;
    }
    const name = nameInput.value;
    const side = $('input[name="rb-side"]:checked').value;
    const bandBtn = $('.rb-band-choice[aria-pressed="true"]', bandChoiceGroup);
    const band = bandBtn ? bandBtn.getAttribute('data-band') : '1600-1800';
    const rep = createRepertoire({ name, side, band });
    repertoires.push(rep);
    nameInput.value = '';
    const moves = startFrom && startFrom.color === side ? startFrom.moves : [];
    clearStartFrom();
    persistNow();
    openRepertoire(rep.id);
    followInto(moves);
  }

  // ---------------------------------------------------------------------
  // Import (spec 3.1 IMPORT / task title's "builder import" half): a .pgn
  // file/paste (fromPgn -- full variation tree, see repertoireModel.js) or
  // a Repertoire Pack pack.json (importPackJson). Both untrusted-on-read
  // (security-standards.md); this module never re-implements either
  // parser -- it only reads the chosen file's bytes and calls the model
  // layer, and renders every returned string via .textContent, never
  // innerHTML (the model layer explicitly does NOT sanitize a pack's
  // `title` field -- see importPackJson's own doc comment -- so THIS is
  // the boundary that makes an HTML-injection payload in a title land as
  // inert text rather than markup).
  // ---------------------------------------------------------------------

  function setImportStatus(state, text) {
    importStatusEl.textContent = text;
    importStatusEl.setAttribute('data-state', state);
  }

  function resetImportPanel() {
    pendingImport = null;
    importConfirmEl.hidden = true;
    setImportStatus('idle', '');
    importFileInput.value = '';
    importPasteEl.value = '';
  }

  importToggleBtn.addEventListener('click', () => {
    const willShow = importPanel.hidden;
    importPanel.hidden = !willShow;
    importToggleBtn.setAttribute('aria-expanded', String(willShow));
    if (!willShow) resetImportPanel();
  });

  importCancelBtn.addEventListener('click', () => {
    resetImportPanel();
  });

  /** Reads the chosen file (if any) as text, else the paste textarea's value. Never throws -- FileReader errors resolve to a { ok:false } shape the caller renders via .textContent. */
  function readImportSource() {
    return new Promise((resolve) => {
      const file = importFileInput.files && importFileInput.files[0];
      if (!file) {
        resolve({ ok: true, text: importPasteEl.value });
        return;
      }
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        resolve({ ok: false, message: `That file is too large (limit ${Math.round(MAX_IMPORT_FILE_BYTES / (1024 * 1024))} MB).` });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve({ ok: true, text: String(reader.result || '') });
      reader.onerror = () => resolve({ ok: false, message: 'That file could not be read.' });
      reader.readAsText(file);
    });
  }

  /** Format auto-detection: a pack.json is a JSON object; anything else is treated as PGN text. Trying JSON.parse first (rather than sniffing a leading "{") is the same discipline importPackJson itself uses -- never guess a format from a heuristic when an authoritative parse is one call away. */
  function detectAndParseImport(text) {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (trimmed.length === 0) {
      return { kind: 'error', message: 'Choose a file or paste some text to import.' };
    }
    let looksLikeJson = false;
    try {
      JSON.parse(trimmed);
      looksLikeJson = true;
    } catch (err) {
      looksLikeJson = false;
    }
    if (looksLikeJson) {
      const result = importPackJson(trimmed);
      if (!result.ok) return { kind: 'error', message: result.message };
      return { kind: 'pack', result };
    }
    const result = fromPgn(trimmed);
    if (!result.ok) return { kind: 'error', message: result.message };
    return { kind: 'pgn', result };
  }

  function populateImportTargetSelect() {
    importTargetSelect.replaceChildren();
    const newOption = document.createElement('option');
    newOption.value = '__new__';
    newOption.textContent = 'A new repertoire';
    importTargetSelect.appendChild(newOption);
    for (const rep of repertoires) {
      const opt = document.createElement('option');
      opt.value = rep.id;
      opt.textContent = `Merge into "${rep.name}"`;
      importTargetSelect.appendChild(opt);
    }
  }

  importParseBtn.addEventListener('click', async () => {
    setImportStatus('saving', 'Reading…');
    importConfirmEl.hidden = true;
    const source = await readImportSource();
    if (!source.ok) {
      setImportStatus('error', source.message);
      return;
    }
    const parsed = detectAndParseImport(source.text);
    if (parsed.kind === 'error') {
      setImportStatus('error', parsed.message);
      return;
    }

    if (!isValidNode(parsed.result.root)) {
      // Defense in depth -- the model layer already validates this before
      // returning ok:true, but an import target is untrusted data all the
      // way to the moment it is actually attached to a real repertoire.
      setImportStatus('error', 'That import produced a repertoire tree this tool could not accept.');
      return;
    }

    pendingImport = parsed;
    const moveCount = countNodes(parsed.result.root);
    const skippedNote = parsed.kind === 'pgn' && parsed.result.skippedVariations > 0
      ? ` (${parsed.result.skippedVariations} variation${parsed.result.skippedVariations === 1 ? '' : 's'} could not be recovered and ${parsed.result.skippedVariations === 1 ? 'was' : 'were'} skipped)`
      : '';
    importSummaryEl.textContent = parsed.kind === 'pack'
      ? `Read "${parsed.result.title}": ${moveCount} move${moveCount === 1 ? '' : 's'}, ${parsed.result.side} to prepare, band ${parsed.result.band ? bandLabel(parsed.result.band) : 'not specified'}.${skippedNote}`
      : `Read ${moveCount} move${moveCount === 1 ? '' : 's'} from the PGN.${skippedNote}`;
    setImportStatus('idle', '');

    // Prefill from a pack's own known side/band; a plain PGN carries
    // neither, so the visitor picks (defaults to whatever the create
    // form's own band picker already defaulted to).
    importNameInput.value = parsed.kind === 'pack' ? parsed.result.title : 'Imported repertoire';
    const isPack = parsed.kind === 'pack';
    if (isPack) {
      $$('input[name="rb-import-side"]', importSideFieldset).forEach((r) => { r.checked = r.value === parsed.result.side; });
    }
    if (isPack && parsed.result.band) {
      $$('.rb-band-choice', importBandChoiceGroup).forEach((b) => {
        b.setAttribute('aria-pressed', b.getAttribute('data-band') === parsed.result.band ? 'true' : 'false');
      });
    }

    populateImportTargetSelect();
    importConfirmEl.hidden = false;
  });

  importBandChoiceGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.rb-band-choice');
    if (!btn) return;
    $$('.rb-band-choice', importBandChoiceGroup).forEach((b) => b.setAttribute('aria-pressed', 'false'));
    btn.setAttribute('aria-pressed', 'true');
  });

  importConfirmBtn.addEventListener('click', () => {
    if (!pendingImport) return;
    const target = importTargetSelect.value;

    if (target === '__new__') {
      if (repertoires.length >= MAX_REPERTOIRES) {
        window.alert(`You already have ${MAX_REPERTOIRES} saved repertoires, the most this tool keeps. Delete one first, or merge this import into an existing one instead.`); // eslint-disable-line no-alert -- same deliberate minimal-UI choice as elsewhere in this file.
        return;
      }
      const side = $('input[name="rb-import-side"]:checked').value;
      const bandBtn = $('.rb-band-choice[aria-pressed="true"]', importBandChoiceGroup);
      const band = bandBtn ? bandBtn.getAttribute('data-band') : '1600-1800';
      const rep = createRepertoire({ name: importNameInput.value, side, band });
      rep.root = pendingImport.result.root; // already validated (isValidNode, checked again just above) -- replaces the fresh empty root createRepertoire() built
      repertoires.push(rep);
      persistNow();
      resetImportPanel();
      importPanel.hidden = true;
      importToggleBtn.setAttribute('aria-expanded', 'false');
      openRepertoire(rep.id);
      return;
    }

    const targetRep = repertoires.find((r) => r.id === target);
    if (!targetRep) return;
    const added = mergeTree(targetRep, pendingImport.result.root);
    persistNow();
    resetImportPanel();
    importPanel.hidden = true;
    importToggleBtn.setAttribute('aria-expanded', 'false');
    openRepertoire(targetRep.id);
    setSavedNote('saved', added > 0 ? `Imported ${added} new move${added === 1 ? '' : 's'}.` : 'There was nothing new to import.');
  });

  // ---------------------------------------------------------------------
  // Toolbar: flip, reset, undo, export, rename, close, mobile segmented tabs
  // ---------------------------------------------------------------------

  function setActiveMobilePanel(panel) {
    activeMobilePanel = panel;
    bandPanel.classList.toggle('rb-panel-hidden', panel !== 'band');
    treePanel.classList.toggle('rb-panel-hidden', panel !== 'tree');
    tabBand.setAttribute('aria-selected', String(panel === 'band'));
    tabTree.setAttribute('aria-selected', String(panel === 'tree'));
  }

  segmentedEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-panel]');
    if (!btn) return;
    setActiveMobilePanel(btn.getAttribute('data-panel'));
  });

  flipBtn.addEventListener('click', () => {
    orientation = orientation === COLOR.white ? COLOR.black : COLOR.white;
    if (boardHandle) boardHandle.board.setOrientation(orientation);
  });

  resetBtn.addEventListener('click', () => jumpToPath([]));
  undoBtn.addEventListener('click', performUndo);

  exportBtn.addEventListener('click', () => {
    if (!current) return;
    count('repertoire-export');
    const pgn = toPgn(current);
    downloadText(sanitizeFilename(current.name), pgn);
  });

  renameBtn.addEventListener('click', () => {
    if (!current) return;
    // eslint-disable-next-line no-alert -- native prompt, same deliberate minimal-UI choice as elsewhere in this file.
    const next = window.prompt('Rename this repertoire', current.name);
    if (next == null) return;
    setName(current, next);
    currentNameEl.textContent = current.name;
    persistNow();
    renderLibrary();
  });

  closeBtn.addEventListener('click', closeWorkspace);
  newBtn.addEventListener('click', () => {
    createPanel.hidden = false;
    createCancelBtn.hidden = false;
    newBtn.hidden = true;
    nameInput.focus();
  });
  createCancelBtn.addEventListener('click', () => {
    clearStartFrom();
    renderLibrary();
    newBtn.focus();
  });
  backBtn.addEventListener('click', () => jumpToPath(path.slice(0, -1)));

  /** #moves=e2e4,e7e5&color=white&name=Italian+Game: other pages link here with a position to start from. */
  function readStartFrom() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const color = params.get('color');
    if (!params.has('moves') || (color !== 'white' && color !== 'black')) return;
    const moves = params.get('moves').split(',').filter(Boolean).slice(0, 40);
    const chess = new Chess();
    const sans = [];
    try {
      moves.forEach((uci) => sans.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san));
    } catch (err) {
      return; // not a real line, so start from scratch as usual
    }
    startFrom = { color, moves };
    nameInput.value = (params.get('name') || '').slice(0, 80);
    $$('input[name="rb-side"]', createForm).forEach((r) => { r.checked = r.value === color; });
    if (sans.length > 0) {
      startFromEl.textContent = `You’re adding ${sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ')}.${repertoires.some((r) => r.side === color) ? ' Open one of your repertoires below to put it there, or start a new one.' : ''}`;
      startFromEl.hidden = false;
    }
  }

  function clearStartFrom() {
    startFrom = null;
    startFromEl.hidden = true;
    if (window.location.hash.includes('moves=')) window.history.replaceState(null, '', window.location.pathname);
  }

  function pressBand(band) {
    $$('.rb-band-choice', bandChoiceGroup).forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-band') === band)));
  }
  let rating = readBandState().band;
  onBandStateChange((state) => {
    if (state.band === rating) return;
    rating = state.band;
    pressBand(rating);
    if (current) useRating(rating);
  });

  bandChoiceGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.rb-band-choice');
    if (!btn) return;
    $$('.rb-band-choice', bandChoiceGroup).forEach((b) => b.setAttribute('aria-pressed', 'false'));
    btn.setAttribute('aria-pressed', 'true');
  });

  createForm.addEventListener('submit', handleCreateSubmit);

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------

  function init() {
    if (createBand) {
      $$('.rb-band-choice', bandChoiceGroup).forEach((b) => {
        b.setAttribute('aria-pressed', b.getAttribute('data-band') === createBand ? 'true' : 'false');
      });
    }
    loadRepertoires();
    readStartFrom();
    renderLibrary();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
