'use strict';

/**
 * Page controller for T3, the interactive ECO explorer
 * (dist/eco-explorer.html). esbuild entry point (see
 * src/buildEcoExplorer.js's bundleEcoExplorer(), same
 * bundleBrowserEntry()-into-IIFE strategy as every other browser bundle on
 * this site -- src/buildStatic.js's own header comment explains why: a
 * pre-bundled IIFE has no runtime require() and no bare module resolution,
 * so it works from a file:// URL where native ESM `import` is CORS-blocked).
 *
 * require()s src/boardWidget.js's shared cm-chessboard setup indirectly via
 * src/boardWidgetReplay.js (mountReplayBoard -- manages its own board +
 * controls markup inside whatever single container element it's given) and
 * src/boardWidgetFree.js (mountFreeBoard, needs chess.js) -- both split into
 * their own modules, along with src/pgnWrapper.js (the ONLY place on this entire site
 * untrusted input reaches a chess engine -- see that file's own header
 * comment for the full security rationale) and chess.js directly, same as
 * any other module in this project -- esbuild inlines the whole graph at
 * build time.
 *
 * Two data sources, two different loading strategies (see
 * src/ecoExplorerData.js's header comment for the full reasoning):
 *   - The ~50 KB-gzip search index (craft-audit item 5, 2026-08-28) is
 *     fetched eagerly, once, as soon as this script runs -- search is this
 *     page's primary feature, so the fetch starts immediately rather than
 *     waiting on any user action, and is cached in memory once resolved.
 *   - The ~170 KB-gzip FEN reverse-lookup table is fetched lazily, once,
 *     the first time a visitor pastes a game or moves a piece -- deferred because it is used far less often
 *     than search and is over 3x the payload.
 * Both are declared exceptions to this site's file:// invariant (see
 * TESTING.md). Either fetch() failing (e.g. this page opened directly from
 * disk) degrades to a plain, honest status message rather than a silent
 * no-op or a thrown error.
 */

const { mountReplayBoard } = require('../boardWidgetReplay');
const { mountFreeBoard } = require('../boardWidgetFree');
const { parsePgnSafe, parseFenSafe } = require('../pgnWrapper');
const { Chess } = require('chess.js');

const MAX_RESULTS_RENDERED = 100; // keep the results DOM small regardless of how many rows match

(function () {
  const app = document.querySelector('[data-explorer-app]');
  if (!app) return; // no explorer markup present -- nothing to wire up (defensive, mirrors drill.client.js's own bail-out pattern)

  const t0MapEl = document.getElementById('explorer-t0-map');
  const configEl = document.getElementById('explorer-config');
  if (!t0MapEl || !configEl) return;

  let t0Map;
  let config;
  try {
    t0Map = JSON.parse(t0MapEl.textContent);
    config = JSON.parse(configEl.textContent);
  } catch (err) {
    return; // corrupt baked data -- leave the server-rendered no-JS content as-is
  }

  const boardMount = document.getElementById('explorer-board-mount');
  const nameEl = document.getElementById('explorer-current-line');
  const noteEl = document.getElementById('explorer-identify-status');
  const searchInput = document.getElementById('explorer-search-input');
  const resultCountEl = document.getElementById('explorer-result-count');
  const resultsEl = document.getElementById('explorer-results');
  if (!boardMount || !searchInput || !resultsEl) return;

  // --- search line index: fetched eagerly (this page's primary feature), cached in memory --

  let lineIndexData = null;
  let lineIndexFailed = false;
  const lineIndexPromise = fetch(config.lineIndexUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      if (!Array.isArray(data)) throw new Error('line index is not an array');
      lineIndexData = data;
      return data;
    })
    .catch(() => {
      lineIndexFailed = true;
      return null;
    });

  // --- reverse-lookup: lazy-fetched once, cached in memory -----------------

  let reverseLookupPromise = null;
  function loadReverseLookup() {
    if (reverseLookupPromise) return reverseLookupPromise;
    reverseLookupPromise = fetch(config.reverseLookupUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch(() => null); // null = "identification unavailable" (offline, file://, or a bad response) -- callers must handle this honestly, not silently
    return reverseLookupPromise;
  }

  function truncateFenForLookup(fen) {
    return String(fen).split(' ').slice(0, 4).join(' ');
  }

  /** Binary search over reverseIndex (sorted [fen, eco, name] rows). */
  function binarySearchFen(reverseIndex, key) {
    let lo = 0;
    let hi = reverseIndex.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const midKey = reverseIndex[mid][0];
      if (midKey === key) return reverseIndex[mid];
      if (midKey < key) lo = mid + 1;
      else hi = mid - 1;
    }
    return null;
  }

  // --- what the position or game is called ------------------------------------

  /** [fen, eco, name] of a position, null without one. Throws when the table didn't load. */
  async function nameOf(fen) {
    const table = await loadReverseLookup();
    if (!table) throw new Error('no table');
    return binarySearchFen(table, truncateFenForLookup(fen));
  }

  /**
   * The last position of a game that has a name of its own, which is how
   * Lichess names a whole game too. Names from the searchable list win over the
   * second source, whose wording is different.
   */
  async function nameOfGame(fens) {
    await lineIndexPromise;
    const listed = new Set((lineIndexData || []).map((row) => row[1]));
    let other = null;
    for (let i = fens.length - 1; i >= 0; i--) {
      const row = await nameOf(fens[i]);
      if (row && listed.has(row[2])) return { row, ply: i + 1 };
      if (row && !other) other = { row, ply: i + 1 };
    }
    return other;
  }

  function showName(name, eco) {
    nameEl.textContent = eco ? `${name} (${eco})` : name;
  }

  /** A sentence under the name, then links to the pages about that opening. */
  function showNote(text, name) {
    noteEl.replaceChildren(document.createTextNode(text));
    if (!name) return;
    const row = (lineIndexData || []).find((r) => r[1] === name);
    const base = name.split(':')[0];
    const links = [[t0Map[name] || t0Map[base], `${base}: win rate and replies`], [row && row[4], 'Its variations']];
    for (const [href, label] of links) {
      if (!href) continue;
      const a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      noteEl.append(' ', a);
    }
  }

  const NO_TABLE = 'I can’t look the name up right now because the list didn’t load. Try reloading the page.';

  function numbered(sans) {
    return sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ');
  }

  // --- board -----------------------------------------------------------------

  let freeBoardHandle = null;
  let replayHandle = null;

  function teardownBoard() {
    if (freeBoardHandle) { freeBoardHandle.destroy(); freeBoardHandle = null; }
    if (replayHandle) { replayHandle.destroy(); replayHandle = null; }
    boardMount.replaceChildren();
  }

  /** Replays a baked, TRUSTED (build-time-validated) SAN line through chess.js into a FEN array. */
  function replaySanLine(sanTokens) {
    const chess = new Chess();
    const fens = [chess.fen()];
    const labels = ['Starting position'];
    for (const san of sanTokens) {
      const move = chess.move(san, { strict: true });
      if (!move) throw new Error(`ecoExplorer: illegal SAN in trusted baked data: "${san}"`);
      fens.push(move.after);
      labels.push(move.san);
    }
    return { fens, labels, finalFen: chess.fen() };
  }

  function mountLine(row) {
    asked++;
    teardownBoard();
    const [eco, name, , sanText] = row;
    const { fens, labels } = replaySanLine(sanText.split(' ').filter(Boolean));
    replayHandle = mountReplayBoard(boardMount, { fens, labels, startIndex: fens.length - 1 });
    showName(name, eco);
    showNote(`${numbered(labels.slice(1))}.`, name);
  }

  // Goes up with everything the visitor asks for, so a slow answer to an older
  // question never lands on top of a newer one.
  let asked = 0;

  /** The board to move pieces on, from the start or from a pasted position. */
  async function mountFreePlay(fen) {
    const mine = ++asked;
    teardownBoard();
    let last = null;
    const sayWhere = async (position) => {
      const now = ++asked;
      try {
        const row = await nameOf(position);
        if (now !== asked) return;
        if (row) last = row;
        if (last) showName(last[2], last[1]);
        else showName('No name for this position');
        showNote(row ? '' : last ? 'That’s the last name it had. The position on the board has none of its own.' : 'It isn’t in the list. A pasted game works better, because I can look back through its moves.', last && last[2]);
      } catch (err) {
        if (now === asked) showNote(NO_TABLE);
      }
    };
    freeBoardHandle = mountFreeBoard(boardMount, { fen, onMove: (info) => sayWhere(info.fen) });
    if (fen && mine === asked) await sayWhere(freeBoardHandle.chess.fen());
  }

  async function mountGame(game) {
    const mine = ++asked;
    const fens = game.moves.map((m) => m.fen);
    const labels = game.moves.map((m) => m.san);
    let found = null;
    let failed = false;
    try { found = await nameOfGame(fens); } catch (err) { failed = true; }
    if (mine !== asked) return;
    teardownBoard();
    const { White: white, Black: black } = game.headers;
    if (white && black && white !== '?' && black !== '?') labels[labels.length - 1] += ` (${white} against ${black})`;
    replayHandle = mountReplayBoard(boardMount, { fens, labels, startIndex: found ? found.ply - 1 : fens.length - 1 });
    if (failed) { showName('Your game'); showNote(NO_TABLE); return; }
    if (!found) { showName('No name for this one'); showNote('None of its positions are in the list.'); return; }
    showName(found.row[2], found.row[1]);
    const moves = numbered(labels.slice(0, found.ply));
    showNote(found.ply < fens.length ? `Named by its first ${found.ply === 1 ? 'move' : `${Math.ceil(found.ply / 2)} moves`}: ${moves}. After that it has no name of its own.` : `${moves}.`, found.row[2]);
  }

  /**
   * What was typed or pasted: a position, a game, moves with a mistake in them,
   * or none of those, which makes it a name to search for.
   */
  function readPasted(text) {
    if (/^\s*([pnbrqk1-8]+\/){7}[pnbrqk1-8]+/i.test(text)) {
      const fields = text.trim().split(/\s+/);
      const result = parseFenSafe([...fields, ...['w', 'KQkq', '-', '0', '1'].slice(fields.length - 1)].join(' '));
      return result.ok ? { fen: result.fen } : { problem: result.message };
    }
    const isGame = /^\s*(\[|1\s*\.)/.test(text);
    if (!isGame && !/^\s*([a-h][1-8]|[a-h]x|[KQRBN][a-h1-8x]|O-O)/.test(text)) return {};
    const result = parsePgnSafe(isGame ? text : text.replace(/[,;]/g, ' '));
    if (result.ok && result.moves.length) return { game: result };
    return { problem: result.ok ? 'There are no moves in there.' : result.message };
  }

  // --- search / filter ---------------------------------------------------------

  // Other spellings people type, and what the list calls them.
  const SPELLINGS = [[/\bpetroff?s?\b/g, 'petrov'], [/\bsicill?ian\b|\bsicillan\b/g, 'sicilian'], [/\bspanish\b/g, 'ruy lopez'], [/\bcaro ?can+\b/g, 'caro kann'], [/\bgruenfeld\b/g, 'grunfeld'], [/\bdefence\b/g, 'defense'], [/\bphilidors\b/g, 'philidor']];

  /** Lower case, with no accents, apostrophes, hyphens, colons or move numbers. */
  function plain(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase()
      .replace(/\d+\.+/g, ' ').replace(/[^a-z0-9+#=]+/g, ' ').trim();
  }

  const plainRows = new Map();
  function matchesQuery(row, needle) {
    if (!plainRows.has(row)) {
      const [eco, name, family, sanText] = row;
      plainRows.set(row, [plain(eco), plain(name), plain(family), plain(sanText)]);
    }
    return plainRows.get(row).some((text) => text.includes(needle));
  }

  function needleFor(text) {
    return SPELLINGS.reduce((found, [from, to]) => found.replace(from, to), plain(text));
  }

  function renderResults(rows, totalMatched) {
    resultsEl.replaceChildren();
    if (rows.length === 0) {
      resultCountEl.textContent = totalMatched === 0 && searchInput.value.trim() ? 'No matches. Try the opening’s name on its own, or its first moves.' : '';
      return;
    }
    resultCountEl.textContent = totalMatched > rows.length
      ? `Showing ${rows.length} of ${totalMatched} matches. Narrow your search to see more.`
      : `${totalMatched} match${totalMatched === 1 ? '' : 'es'}.`;

    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const label of ['ECO', 'Name', 'Moves']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const row of rows) {
      const [eco, name, , sanText, hubFile] = row;
      const tr = document.createElement('tr');

      const ecoTd = document.createElement('td');
      const chip = document.createElement('span');
      chip.className = 'eco-chip';
      chip.textContent = eco; // textContent throughout -- see this file's header comment
      ecoTd.appendChild(chip);
      tr.appendChild(ecoTd);

      const nameTd = document.createElement('td');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'explorer-result-name';
      btn.textContent = name;
      btn.addEventListener('click', () => {
        mountLine(row);
        // On a phone the board is above the list, so picking a line looked like nothing happened.
        const { bottom } = boardMount.getBoundingClientRect();
        if (nameEl.getBoundingClientRect().top < 0 || bottom > window.innerHeight) nameEl.scrollIntoView({ block: 'start' });
      });
      nameTd.appendChild(btn);
      if (t0Map[name]) {
        nameTd.appendChild(document.createTextNode(' '));
        const t0Link = document.createElement('a');
        t0Link.href = t0Map[name];
        t0Link.textContent = 'full page →';
        nameTd.appendChild(t0Link);
      }
      if (hubFile) {
        nameTd.appendChild(document.createTextNode(' '));
        const hubLink = document.createElement('a');
        hubLink.href = hubFile;
        hubLink.textContent = 'family guide →';
        nameTd.appendChild(hubLink);
      }
      tr.appendChild(nameTd);

      const movesTd = document.createElement('td');
      movesTd.className = 'explorer-moves-cell';
      movesTd.textContent = sanText;
      tr.appendChild(movesTd);

      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    resultsEl.appendChild(table);
  }

  async function runSearch() {
    const typed = searchInput.value.trim();
    // A pasted game is too long for an address, and has people's names in it.
    window.history.replaceState(null, '', typed && typed.length < 200 && !typed.startsWith('[') ? `#q=${encodeURIComponent(typed)}` : window.location.pathname);
    const { fen, game, problem } = readPasted(typed);
    if (fen) mountFreePlay(fen);
    if (game) mountGame(game);
    const needle = fen || typed.startsWith('[') ? '' : needleFor(typed);
    if (needle.length === 0) {
      renderResults([], 0);
      resultCountEl.textContent = problem || '';
      return;
    }
    if (!lineIndexData && !lineIndexFailed) resultCountEl.textContent = 'Loading the list…';
    const lineIndex = lineIndexData || (await lineIndexPromise);
    // The visitor may have kept typing (or cleared the field) while this
    // awaited -- a newer input event already re-triggered runSearch for
    // whatever the field holds now, so a stale resolution here must not
    // clobber that newer render.
    if (searchInput.value.trim() !== typed) return;
    if (!lineIndex) {
      resultCountEl.textContent = 'Search is unavailable right now because the list of openings didn’t load. Try reloading, or browse by family below.';
      return;
    }
    const matched = lineIndex.filter((row) => matchesQuery(row, needle));
    renderResults(matched.slice(0, MAX_RESULTS_RENDERED), matched.length);
    if (matched.length === 0 && game) resultCountEl.textContent = '';
    if (matched.length === 0 && problem) resultCountEl.textContent = problem;
  }

  let searchDebounceHandle = null;
  searchInput.addEventListener('input', () => {
    if (searchDebounceHandle) clearTimeout(searchDebounceHandle);
    searchDebounceHandle = setTimeout(runSearch, 80);
  });

  // --- initial state ---------------------------------------------------------

  mountFreePlay();
  const searched = new URLSearchParams(window.location.hash.slice(1)).get('q');
  if (searched) {
    searchInput.value = searched;
    runSearch();
  }
})();
