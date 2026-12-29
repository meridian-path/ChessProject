'use strict';

/**
 * Pure data model for a user-built chess opening repertoire (spec section
 * 3.1, "MODEL"). No DOM, no localStorage I/O, no fetch -- every persistence
 * *decision* (when to save, debouncing, quota handling, the visible "Saved"
 * state) is src/browser/repertoireBuilder.client.js's job; this module only
 * knows how to build, mutate, measure, validate and serialize the tree, so
 * every one of those operations is independently testable with no DOM.
 *
 * Node shape (spec 3.1): `{ uci: string|null, children: Node[], note?: string }`.
 * `uci` is ALWAYS this project's normalized, standard chess.js long-algebraic
 * form (e.g. "e1g1" for kingside castling) -- NEVER the Lichess Opening
 * Explorer's king-captures-own-rook encoding (see src/buildPack.js's
 * applyExplorerUci doc comment for that quirk). Every caller adding a move
 * sourced from band-table data (which arrives in Explorer form) must
 * normalize it first -- src/browser/repertoireBuilder.client.js's
 * addMoveFromBandRow() does this by replaying the candidate through
 * applyExplorerUci and storing the move RESULT's own from/to/promotion,
 * never the raw shard uci string. Storing one consistent encoding
 * everywhere is what keeps addMove/toPgn/nodeAtPath from needing to special-
 * case castling at every call site.
 *
 * The tree's root node represents "no move played yet" (`uci: null`); its
 * children are the actual ply-0 moves. A repertoire whose `side` is
 * 'black' can legitimately have MULTIPLE root children (several first
 * moves White might play that the user is preparing against) -- see
 * toPgn()'s doc comment for how that's exported.
 *
 * Repertoire shape: `{ v:1, id, name, side:'white'|'black', band, pool,
 *   created, updated, root: Node }`.
 */

const { Chess } = require('chess.js');
// buildPackCore.js, not buildPack.js -- the latter requires ./explorerSource
// (fs/path) at module load, which breaks any browser bundle needing these
// two pure helpers (see buildPackCore.js's own header comment). This
// module is required by src/browser/repertoireBuilder.client.js, so it
// must stay on the browser-safe import path.
const { applyExplorerUci, pgnFromTree } = require('./buildPackCore');
const { RATING_BAND_KEYS } = require('./ratingBands');
const { parsePgnSafe, splitPgnHeaderAndMovetext } = require('./pgnWrapper');

const FORMAT_VERSION = 1;
const VALID_SIDES = new Set(['white', 'black']);

// test/repertoireModel.test.js asserts these stay identical to
// leakModel.js's own set.
const VALID_BANDS = new Set(RATING_BAND_KEYS);
const VALID_POOLS = new Set(['bullet', 'blitz', 'rapid_classical']);

const MAX_REPERTOIRES = 10; // spec 3.1 PERSISTENCE
const MAX_TOTAL_BYTES = 1024 * 1024; // 1 MB, spec 3.1 PERSISTENCE
const MAX_NAME_LENGTH = 80;
const MAX_NODE_CHILDREN = 40; // sanity cap per node, well above any real repertoire's branching factor
const MAX_TREE_DEPTH = 60; // guards a pathological/adversarial or corrupt document, same spirit as pgnWrapper.js's MAX_PAREN_DEPTH

const STORAGE_KEY = 'rb.repertoires.v1';

const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

// --- Import (spec 3.1 IMPORT, W1b's stated scope) --------------------------

// Repertoire Pack manifest format string (src/buildPack.js's
// packJsonFromResult -- the one other place in this codebase that writes
// this literal). MAX_PACK_POSITIONS mirrors security-standards.md /
// the monetization spec's own section 1.7 #2 stated cap.
const PACK_FORMAT = 'repertoire-pack/1';
const MAX_PACK_POSITIONS = 2000;
const MAX_PACK_JSON_BYTES = 2 * 1024 * 1024; // 2 MB -- same order of magnitude as pgnWrapper's own MAX_PGN_BYTES headroom reasoning; a real pack tops out around a few hundred KB.
const MAX_PACK_PLY = 60; // matches MAX_TREE_DEPTH's sanity ceiling below

// A PGN is read in one pass, so this only has to stop a file made to fill the
// browser's storage. A big repertoire is a few thousand moves.
const MAX_IMPORT_MOVES = 10000;

// Whole-document caps for a (possibly multi-game) PGN import -- checked
// before splitting into per-game text (MAX_IMPORT_PGN_BYTES) and after
// (MAX_IMPORT_GAMES), so a many-tiny-games adversarial file can't dodge
// the byte cap. MAX_IMPORT_GAMES is generous over any
// realistic multi-game export this tool itself produces (bounded by
// MAX_NODE_CHILDREN root branches) while still bounding adversarial input.
const MAX_IMPORT_PGN_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_GAMES = 60;
const NO_MOVES = 'There are no moves in that PGN.';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function byteLength(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
  return Buffer.byteLength(str, 'utf8'); // Node test environment fallback
}

/**
 * Not a security-sensitive id (never used as a capability or secret --
 * only a localStorage array key and a DOM data attribute), so a timestamp
 * plus a short random suffix is enough to avoid same-millisecond
 * collisions from two rapid "create" clicks.
 */
function newId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `rep_${Date.now().toString(36)}${rand}`;
}

function sanitizeName(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const base = trimmed.length > 0 ? trimmed : 'Untitled repertoire';
  return base.slice(0, MAX_NAME_LENGTH);
}

function emptyNode() {
  return { uci: null, children: [] };
}

/**
 * @param {{name?:string, side:'white'|'black', band:string, pool?:string}} opts
 * @returns {object} a new Repertoire, empty (root has no children yet).
 */
function createRepertoire({ name, side, band, pool = 'blitz' } = {}) {
  if (!VALID_SIDES.has(side)) throw new Error(`createRepertoire: side must be "white" or "black", got ${JSON.stringify(side)}`);
  if (!VALID_BANDS.has(band)) throw new Error(`createRepertoire: unrecognized band ${JSON.stringify(band)}`);
  if (!VALID_POOLS.has(pool)) throw new Error(`createRepertoire: unrecognized pool ${JSON.stringify(pool)}`);
  const now = new Date().toISOString();
  return {
    v: FORMAT_VERSION,
    id: newId(),
    name: sanitizeName(name),
    side,
    band,
    pool,
    created: now,
    updated: now,
    root: emptyNode(),
  };
}

/**
 * @param {object} root
 * @param {string[]} [path] UCI moves from the root.
 * @returns {object|null} the Node at `path`, or null if it doesn't exist.
 */
function nodeAtPath(root, path = []) {
  let node = root;
  for (const uci of path) {
    if (!node || !Array.isArray(node.children)) return null;
    const next = node.children.find((c) => c.uci === uci);
    if (!next) return null;
    node = next;
  }
  return node;
}

/**
 * True when the move about to be played at `path` (i.e. the move that
 * would become the child at ply `path.length`) is the repertoire owner's
 * OWN move -- ply parity (even ply = White to move) matched against the
 * repertoire's `side`. Spec 3.1: "on your turn the chosen move becomes
 * YOUR move ... on the opponent's turn the chosen move becomes a BRANCH".
 */
function isOwnPly(side, path) {
  const plyIsWhite = path.length % 2 === 0;
  return plyIsWhite === (side === 'white');
}

/**
 * Adds `uci` as a child of the node at `path`.
 *
 * On the repertoire owner's own ply this REPLACES any existing child (spec
 * 3.1: "exactly one per position, replacing any previous choice, with an
 * undo") -- the caller gets the replaced children array back
 * (`replacedChildren`) so it can implement undo via restoreChildren() below.
 * On the opponent's ply this ADDS a sibling branch (multiple allowed); if a
 * child with the same `uci` already exists, this is a no-op that returns
 * the existing node unchanged (clicking an already-prepared branch again
 * navigates to it rather than duplicating it).
 *
 * @param {object} repertoire mutated in place; `updated` bumped on any real change.
 * @param {string[]} path
 * @param {string} uci must already be normalized, standard chess.js UCI.
 * @returns {{node: object, replacedChildren: object[]|null, changed: boolean}}
 */
function addMove(repertoire, path, uci) {
  if (!UCI_RE.test(uci)) throw new Error(`addMove: "${uci}" is not a valid UCI move`);
  const parent = nodeAtPath(repertoire.root, path);
  if (!parent) throw new Error('addMove: path does not resolve to a node in this repertoire');

  if (isOwnPly(repertoire.side, path)) {
    if (parent.children.length === 1 && parent.children[0].uci === uci) {
      return { node: parent.children[0], replacedChildren: null, changed: false };
    }
    const replacedChildren = parent.children;
    const node = { uci, children: [] };
    parent.children = [node];
    repertoire.updated = new Date().toISOString();
    return { node, replacedChildren, changed: true };
  }

  const existing = parent.children.find((c) => c.uci === uci);
  if (existing) return { node: existing, replacedChildren: null, changed: false };
  const node = { uci, children: [] };
  parent.children.push(node);
  repertoire.updated = new Date().toISOString();
  return { node, replacedChildren: null, changed: true };
}

/**
 * Undo counterpart to addMove()'s `replacedChildren` -- restores the
 * children array at `path` to a prior snapshot.
 */
function restoreChildren(repertoire, path, children) {
  const parent = nodeAtPath(repertoire.root, path);
  if (!parent) throw new Error('restoreChildren: path does not resolve to a node in this repertoire');
  parent.children = children;
  repertoire.updated = new Date().toISOString();
}

/**
 * Deletes the node at `path` from its parent -- its whole subtree goes with
 * it, since it's detached with `children` still attached. Throws on the
 * root path (`[]`); the root is never itself deletable.
 *
 * @returns {{removed: object, parentPath: string[]}}
 */
function deleteNode(repertoire, path) {
  if (!Array.isArray(path) || path.length === 0) throw new Error('deleteNode: cannot delete the repertoire root');
  const parentPath = path.slice(0, -1);
  const targetUci = path[path.length - 1];
  const parent = nodeAtPath(repertoire.root, parentPath);
  if (!parent) throw new Error('deleteNode: path does not resolve to a node in this repertoire');
  const index = parent.children.findIndex((c) => c.uci === targetUci);
  if (index === -1) throw new Error('deleteNode: no such child at this path');
  const [removed] = parent.children.splice(index, 1);
  repertoire.updated = new Date().toISOString();
  return { removed, parentPath };
}

function setName(repertoire, name) {
  repertoire.name = sanitizeName(name);
  repertoire.updated = new Date().toISOString();
}

/**
 * Whose repertoire a bare tree looks like: you have one move in each position,
 * and the other side has several.
 */
function likelySide(root) {
  const spare = [0, 0]; // choices beyond the first, on White's turns and on Black's
  (function walk(node, ply) {
    spare[ply % 2] += Math.max(0, node.children.length - 1);
    node.children.forEach((child) => walk(child, ply + 1));
  }(root, 0));
  return spare[0] > spare[1] ? 'black' : 'white';
}

/** Counts real moves (nodes with a non-null uci) -- the root itself never counts, it holds no move. */
function countNodes(root) {
  let count = 0;
  function walk(node) {
    for (const child of node.children || []) {
      count += 1;
      walk(child);
    }
  }
  walk(root);
  return count;
}

/** Serialized byte size of `repertoire` -- what MAX_TOTAL_BYTES is checked against (per-repertoire or summed across a list, caller's choice). */
function size(value) {
  return byteLength(JSON.stringify(value));
}

function pgnHeaderEscape(v) {
  return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function defaultHeaders(repertoire) {
  const isoDate = repertoire.updated || repertoire.created || '';
  const dateStr = /^\d{4}-\d{2}-\d{2}/.test(isoDate) ? isoDate.slice(0, 10).replace(/-/g, '.') : '????.??.??';
  return {
    Event: repertoire.name || 'Repertoire',
    Site: 'https://repertoire-builder.com',
    Date: dateStr,
    Round: '-',
    White: repertoire.side === 'white' ? 'You' : 'Opponent',
    Black: repertoire.side === 'black' ? 'You' : 'Opponent',
    Result: '*',
  };
}

/**
 * Replays `node`'s children onto `chess` (which already holds the position
 * BEFORE any of them), building buildPack.js's pgnFromTree()-shaped nodes
 * (`fen`/`ply`/`san`/`children`) one level at a time. Every candidate move
 * is applied via applyExplorerUci (a safe passthrough for an
 * already-standard uci -- see this module's header comment) so a
 * not-yet-normalized Explorer-form uci reaching this function some other
 * way still replays correctly, then undone before the next sibling so
 * `chess` is left exactly as handed in.
 */
function adaptChildren(node, chess, ply) {
  return (node.children || []).map((child) => {
    const moveResult = applyExplorerUci(chess, child.uci);
    const adapted = {
      fen: chess.fen(),
      ply,
      san: moveResult.san,
      uci: child.uci,
      isOurMove: false, // repertoire export carries no band-stat annotation (spec 3.1 doesn't ask for one); commentFor() is a no-op without it
      children: adaptChildren(child, chess, ply + 1),
    };
    chess.undo();
    return adapted;
  });
}

/**
 * Serializes `repertoire` as PGN, reusing buildPack.js's pgnFromTree
 * (spec 3.1: "toPgn REUSES buildPack.js's pgnFromTree (adapting the tree
 * shape) rather than writing a second variation serializer").
 *
 * pgnFromTree's public shape only ever renders ONE top-level move (it
 * always calls its own internal renderLine wrapped around a single root
 * node) -- variations at any DEEPER ply nest correctly via that same
 * function, but a genuine fork at ply 0 (only possible for a `side:
 * 'black'` repertoire, where the opponent's first move is itself a branch
 * point) cannot be expressed as PGN variations on a single root without
 * reaching into buildPack.js's own unexported renderLine/renderSingleLine
 * helpers, which is out of this task's file footprint. The adaptation
 * this function makes instead: each of the repertoire root's children
 * becomes its OWN complete PGN game, and multiple games are joined into
 * one multi-game PGN document (blank-line separated, ordinary PGN, the
 * same shape a "several games in one .pgn file" export from any chess
 * database tool produces) -- both chess.js's own loadPgn and Lichess
 * Study read a multi-game file correctly (Study imports each game as its
 * own chapter). The common case (a `side: 'white'` repertoire, or a
 * `side: 'black'` repertoire the user has only ever answered one first
 * move against) has exactly one root child and therefore produces an
 * ordinary single-game PGN, byte-identical to calling pgnFromTree directly.
 *
 * @param {object} repertoire
 * @param {Record<string,string>} [headers] overrides for defaultHeaders()
 * @returns {string} one or more PGN games, trailing newline included.
 */
function toPgn(repertoire, headers = {}) {
  const finalHeaders = { ...defaultHeaders(repertoire), ...headers };
  const topLevel = repertoire.root.children || [];

  if (topLevel.length === 0) {
    const headerLines = Object.entries(finalHeaders)
      .map(([k, v]) => `[${k} "${pgnHeaderEscape(v)}"]`)
      .join('\n');
    return `${headerLines}\n\n*\n`;
  }

  const chess = new Chess();
  const games = topLevel.map((branch) => {
    const moveResult = applyExplorerUci(chess, branch.uci);
    const adaptedRoot = {
      fen: chess.fen(),
      ply: 0,
      san: moveResult.san,
      uci: branch.uci,
      isOurMove: false,
      children: adaptChildren(branch, chess, 1),
    };
    chess.undo();
    return pgnFromTree(adaptedRoot, finalHeaders);
  });
  return games.join('\n');
}

/**
 * Reads someone's PGN into a fresh tree, variations and all.
 *
 * parsePgnSafe goes first, on the whole text: it checks the size and the
 * brackets, and chess.js decides whether it's a real game. chess.js then throws
 * the variations away, so walkMovetext goes through the same text once more to
 * place them, and chess.js still judges every move. A variation it can't follow
 * is counted in `skippedVariations`, and the rest is kept.
 *
 * toPgn writes a Black repertoire as one game for each of White's first moves,
 * so every game in the file goes into the same tree. It also writes the name and
 * the side into the tags, and those come back too.
 *
 * @param {string} pgnText
 * @returns {{ok:true, root:object, moveCount:number, skippedVariations:number,
 *   name:string|null, side:'white'|'black'|null} | {ok:false, message:string}}
 */
function fromPgn(pgnText) {
  if (typeof pgnText !== 'string' || pgnText.trim().length === 0) {
    return { ok: false, message: 'Paste a PGN to import.' };
  }
  if (byteLength(pgnText) > MAX_IMPORT_PGN_BYTES) {
    return { ok: false, message: `That PGN is too large (limit ${MAX_IMPORT_PGN_BYTES / 1024} KB).` };
  }

  const games = splitPgnGames(pgnText);
  if (games.length === 0) {
    return { ok: false, message: 'Paste a PGN to import.' };
  }
  if (games.length > MAX_IMPORT_GAMES) {
    return { ok: false, message: `That PGN has more games than can be imported at once (limit ${MAX_IMPORT_GAMES}).` };
  }

  const root = emptyNode();
  const tally = { moves: 0, skipped: 0 };
  for (const gameText of games) {
    const { headerBlock, movetext } = splitPgnHeaderAndMovetext(gameText);
    const fen = pgnTag(headerBlock, 'FEN');
    if (fen && !START_FEN.startsWith(fen.split(' ').slice(0, 4).join(' '))) {
      return { ok: false, message: 'That PGN starts from a position someone set up. I can only read games from the normal starting position.' };
    }
    // Without its tags: chess.js gives up on a name with a quotation mark in it.
    const parsed = parsePgnSafe(movetext);
    if (!parsed.ok) return { ok: false, message: parsed.reason === 'empty' ? NO_MOVES : parsed.message };
    walkMovetext(root, movetext, tally);
  }

  if (tally.moves > MAX_IMPORT_MOVES || !isValidNode(root)) {
    return { ok: false, message: 'That PGN has too many moves, or lines that are too long, to load here.' };
  }

  if (tally.moves === 0) return { ok: false, message: NO_MOVES };

  const { headerBlock } = splitPgnHeaderAndMovetext(games[0]);
  const side = pgnTag(headerBlock, 'White') === 'You' ? 'white' : pgnTag(headerBlock, 'Black') === 'You' ? 'black' : null;
  return { ok: true, root, moveCount: countNodes(root), skippedVariations: tally.skipped, name: side && pgnTag(headerBlock, 'Event'), side };
}

/** One tag's value, null without one. */
function pgnTag(headerBlock, tag) {
  const found = new RegExp(`^\\s*\\[${tag}\\s+"(.*)"\\s*\\]\\s*$`, 'm').exec(headerBlock);
  return found ? found[1].replace(/\\(["\\])/g, '$1') : null;
}

/**
 * Finds each game's own text in a file of several, by the first tag line after
 * some moves. It has no opinion on whether any of it is chess.
 */
function splitPgnGames(pgnText) {
  const lines = pgnText.split('\n');
  const games = [];
  let current = [];
  let sawMovetext = false;
  for (const line of lines) {
    const isHeaderLine = /^\s*\[.*\]\s*$/.test(line);
    if (isHeaderLine && sawMovetext) {
      games.push(current.join('\n'));
      current = [];
      sawMovetext = false;
    }
    current.push(line);
    if (!isHeaderLine && line.trim().length > 0) sawMovetext = true;
  }
  if (current.some((l) => l.trim().length > 0)) games.push(current.join('\n'));
  return games;
}

/** The moves, brackets and nothing else: no comments, move numbers, glyphs or result. */
function movetextTokens(movetext) {
  return movetext
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ')
    .replace(/([()])/g, ' $1 ')
    .split(/\s+/)
    .map((token) => token.replace(/^\d+\.+/, ''))
    .filter((token) => token && !/^(\$\d+|\.+|\d+|\*|1-0|0-1|1\/2-1\/2|[!?]+)$/.test(token));
}

/** Adds one game's moves to the tree. A bracket takes back the move before it and plays something else. */
function walkMovetext(root, movetext, tally) {
  const chess = new Chess();
  let line = [root]; // every position from the start to here
  const open = []; // the lines we stepped out of
  let lost = false; // in a variation that stopped making sense, until it closes
  for (const token of movetextTokens(movetext)) {
    if (token === '(') {
      open.push({ line, lost, from: line.length - 2 });
      if (!lost && line.length > 1) {
        line = line.slice(0, -1);
        chess.undo();
      } else {
        lost = true;
      }
    } else if (token === ')') {
      const was = open.pop();
      if (!was) return;
      if (lost && !was.lost) tally.skipped += 1;
      if (!was.lost && was.from >= 0) {
        for (let i = line.length - 1; i > was.from; i -= 1) chess.undo();
        play(chess, was.line[was.line.length - 1].uci);
      }
      ({ line, lost } = was);
    } else if (!lost) {
      let move = null;
      try { move = chess.move(token, { strict: false }); } catch (err) { /* not a move from here */ }
      const parent = line[line.length - 1];
      let child = move && parent.children.find((c) => c.uci === move.lan);
      if (move && !child && parent.children.length < MAX_NODE_CHILDREN && tally.moves <= MAX_IMPORT_MOVES) {
        child = { uci: move.lan, children: [] };
        parent.children.push(child);
        tally.moves += 1;
      }
      if (child) {
        line = [...line, child];
      } else {
        if (move) chess.undo();
        lost = true;
      }
    }
  }
}

function play(chess, uci) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

/**
 * Shape-validates and imports a Repertoire Pack manifest (pack.json,
 * src/buildPack.js's `packJsonFromResult` output -- spec 3.1 IMPORT, and
 * the monetization spec's own section 1.7 #2 untrusted-input rules for this exact
 * artifact: "format" must equal exactly, "positions" under a hard length
 * cap, every numeric field range-checked, unknown format refused never
 * coerced). `positions` is a FLATTENED depth-first-preorder walk of the
 * pack's tree (buildPack.js's `flattenPositions`, not a tree itself) --
 * rebuilt into a real Node tree here purely from each entry's `ply`
 * (depth from the pack's own root, itself ply 0 -- see buildPack.js's
 * `buildPackTree`), using a per-ply "last node seen" stack: DFS preorder
 * guarantees a ply-P entry's parent is always whichever ply-(P-1) node was
 * most recently pushed, with no need to trust or replay `fen`/`side`.
 *
 * Every uci is Explorer-form (the Lichess Opening Explorer's
 * king-captures-own-rook castling encoding this codebase's own
 * `applyExplorerUci` exists to normalize -- see that function's and
 * repertoireModel's own header comments) -- normalized here by REPLAYING
 * the whole tree through a live chess.js instance, which doubles as this
 * import's real legality check (spec 1.7 #2's "every FEN validated by
 * chess.js before it reaches the board": this project replays moves
 * rather than trusting the manifest's own `fen` strings, a strictly
 * stronger check that also gets normalization for free -- the manifest's
 * `fen` field is never read or trusted). Any illegal move anywhere in the
 * tree fails the WHOLE import (never a partial/coerced result -- "unknown
 * format refused, never coerced" extends to "an internally inconsistent
 * one is too", since a corrupt manifest is not a case this importer
 * should try to partially salvage the way a merely-malformed PGN
 * variation is).
 *
 * @param {string} rawText
 * @returns {{ok:true, root:object, side:string, band:string|null, title:string, moveCount:number} | {ok:false, message:string}}
 */
function importPackJson(rawText) {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, message: 'Paste or choose a pack file to import.' };
  }
  if (byteLength(rawText) > MAX_PACK_JSON_BYTES) {
    return { ok: false, message: `That file is too large (limit ${MAX_PACK_JSON_BYTES / 1024} KB) to be a repertoire pack.` };
  }
  let candidate;
  try {
    candidate = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, message: 'That does not look like a valid pack file (not valid JSON).' };
  }
  if (!isValidPackJson(candidate)) {
    return { ok: false, message: `That file is not a recognized repertoire pack (expected format "${PACK_FORMAT}").` };
  }

  const root = treeFromPackPositions(candidate.positions);
  if (!normalizePackTree(root)) {
    return { ok: false, message: 'That pack file contains a move sequence this importer could not read as legal chess moves.' };
  }
  if (!isValidNode(root)) {
    return { ok: false, message: 'That pack produced a repertoire tree too large or deep to import.' };
  }

  return {
    ok: true,
    root,
    side: candidate.color,
    band: VALID_BANDS.has(candidate.band) ? candidate.band : null,
    title: typeof candidate.title === 'string' && candidate.title.trim().length > 0 ? candidate.title.trim().slice(0, MAX_NAME_LENGTH) : 'Imported pack',
    moveCount: countNodes(root),
  };
}

function isFiniteNumberOrNull(v) {
  return v === null || v === undefined || (typeof v === 'number' && Number.isFinite(v));
}

/** One entry of pack.json's flat `positions` array (spec 1.7 #2: "every numeric field Number.isFinite and range-checked"). Only the fields this importer actually uses (`uci`, `ply`) are structurally required; the stats fields (n/w/d/l/score/wilson/reach) are validated when present but never required -- this importer discards them (the live band table looks up fresh data, spec 3.1), so a manifest missing them is still a usable import. */
function isValidPackPosition(p) {
  if (!p || typeof p !== 'object') return false;
  if (typeof p.uci !== 'string' || !UCI_RE.test(p.uci)) return false;
  if (!Number.isInteger(p.ply) || p.ply < 0 || p.ply > MAX_PACK_PLY) return false;
  if (!isFiniteNumberOrNull(p.n) || (p.n != null && p.n < 0)) return false;
  if (!isFiniteNumberOrNull(p.score) || (p.score != null && (p.score < 0 || p.score > 1))) return false;
  if (!isFiniteNumberOrNull(p.reach) || (p.reach != null && (p.reach < 0 || p.reach > 1))) return false;
  return true;
}

function isValidPackJson(candidate) {
  return Boolean(candidate)
    && typeof candidate === 'object'
    && candidate.format === PACK_FORMAT
    && (candidate.color === 'white' || candidate.color === 'black')
    && typeof candidate.band === 'string'
    && Array.isArray(candidate.positions)
    && candidate.positions.length > 0
    && candidate.positions.length <= MAX_PACK_POSITIONS
    && candidate.positions.every(isValidPackPosition);
}

/** Rebuilds a Node tree from pack.json's flat, depth-first-preorder `positions` array -- see importPackJson's doc comment for the "last node seen per ply" reconstruction this relies on. Uci values are still Explorer-form at this point; normalizePackTree() below normalizes them. */
function treeFromPackPositions(positions) {
  const root = emptyNode();
  const lastAtPly = []; // lastAtPly[k] = the most recently created node at ply k
  for (const pos of positions) {
    const parent = pos.ply === 0 ? root : lastAtPly[pos.ply - 1];
    if (!parent) continue; // a ply-P entry with no ply-(P-1) predecessor yet -- malformed ordering, skip defensively rather than mis-attach it
    const node = { uci: pos.uci, children: [] };
    parent.children.push(node);
    lastAtPly[pos.ply] = node;
  }
  return root;
}

/** Replays `root`'s whole tree through a fresh chess.js instance via applyExplorerUci, normalizing every node's uci in place (Explorer-form -> this project's standard form) and doubling as the real legality check. Returns false (leaving the tree partially normalized -- callers must discard it, never persist) the moment any move is illegal. */
function normalizePackTree(root) {
  const chess = new Chess();
  function walk(node) {
    for (const child of node.children) {
      let moveResult;
      try {
        moveResult = applyExplorerUci(chess, child.uci);
      } catch (err) {
        return false;
      }
      child.uci = `${moveResult.from}${moveResult.to}${moveResult.promotion || ''}`;
      const childOk = walk(child);
      chess.undo();
      if (!childOk) return false;
    }
    return true;
  }
  return walk(root);
}

/**
 * Multi-repertoire management (task title's other half): merges an
 * already-imported Node tree (`sourceRoot` -- from fromPgn/importPackJson,
 * already normalized/validated) into an EXISTING repertoire's tree, in
 * place. Pure set-union on uci children -- a uci already present at a
 * given position is left untouched (its own subtree, and any `note`, are
 * never overwritten by an import); a new uci is appended as an additional
 * branch, respecting MAX_NODE_CHILDREN the same way a manual addMove()
 * would. Deliberately does NOT apply addMove()'s "own ply replaces"
 * semantics -- an import is describing existing prepared lines (both
 * "your" moves and opponent replies already resolved by whoever built the
 * source), not a single new choice the live board just made, so a union
 * merge is the correct, non-destructive operation. Returns the number of
 * newly added nodes so the caller can report something honest ("12 new
 * moves added" / "nothing new -- already in this repertoire").
 *
 * @param {object} targetRepertoire mutated in place; `updated` bumped iff anything was actually added.
 * @param {object} sourceRoot
 * @returns {number} nodes added
 */
function mergeTree(targetRepertoire, sourceRoot) {
  const added = unionMergeChildren(targetRepertoire.root, sourceRoot);
  if (added > 0) targetRepertoire.updated = new Date().toISOString();
  return added;
}

/**
 * The actual recursive set-union walk `mergeTree` (merging an import into
 * an existing saved repertoire) and `fromPgn` (recombining a multi-game
 * PGN document's separately-imported games back into one tree, since each
 * game is really just one root branch of the same original repertoire --
 * see fromPgn's own doc comment) both need. A uci already present at a
 * given position is left untouched; a new one is appended as an
 * additional branch, respecting MAX_NODE_CHILDREN.
 *
 * @returns {number} nodes newly added to `targetNode`'s subtree.
 */
function unionMergeChildren(targetNode, sourceNode) {
  let added = 0;
  for (const sourceChild of sourceNode.children) {
    let targetChild = targetNode.children.find((c) => c.uci === sourceChild.uci);
    if (!targetChild) {
      if (targetNode.children.length >= MAX_NODE_CHILDREN) continue;
      targetChild = { uci: sourceChild.uci, children: [] };
      targetNode.children.push(targetChild);
      added += 1;
    }
    added += unionMergeChildren(targetChild, sourceChild);
  }
  return added;
}

/**
 * Shape-validates a Node read from an untrusted source (localStorage, or a
 * fromPgn/import result before it's trusted). Recursion-depth capped the
 * same way pgnWrapper.js caps PGN variation nesting -- a real repertoire
 * built through addMove() is nowhere near MAX_TREE_DEPTH plies deep.
 */
function isValidNode(candidate, depth = 0) {
  if (depth > MAX_TREE_DEPTH) return false;
  if (!candidate || typeof candidate !== 'object') return false;
  if (candidate.uci !== null && !UCI_RE.test(candidate.uci)) return false;
  if (!Array.isArray(candidate.children) || candidate.children.length > MAX_NODE_CHILDREN) return false;
  return candidate.children.every((c) => isValidNode(c, depth + 1));
}

/**
 * Shape-validates one whole Repertoire document read from an untrusted
 * source (security-standards.md: "localStorage is untrusted on read").
 * Every consumer of a stored repertoire reads it through this function
 * (via parseRepertoireList below), never `JSON.parse` directly.
 */
function isValidRepertoire(candidate) {
  return Boolean(candidate)
    && typeof candidate === 'object'
    && candidate.v === FORMAT_VERSION
    && typeof candidate.id === 'string' && candidate.id.length > 0 && candidate.id.length <= 64
    && typeof candidate.name === 'string' && candidate.name.length > 0 && candidate.name.length <= MAX_NAME_LENGTH
    && VALID_SIDES.has(candidate.side)
    && VALID_BANDS.has(candidate.band)
    && VALID_POOLS.has(candidate.pool)
    && typeof candidate.created === 'string' && !Number.isNaN(Date.parse(candidate.created))
    && typeof candidate.updated === 'string' && !Number.isNaN(Date.parse(candidate.updated))
    && isValidNode(candidate.root);
}

/**
 * Parses/validates the whole `rb.repertoires.v1` localStorage payload. The
 * ONE path repertoireBuilder.client.js should use to read it -- never
 * `JSON.parse` directly (security-standards.md).
 *
 * @param {string} raw
 * @returns {{ok:true, list:object[]} | {ok:false, error:string}}
 */
function parseRepertoireList(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'expected a string' };
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: `not valid JSON: ${err.message}` };
  }
  if (!Array.isArray(doc)) return { ok: false, error: 'expected an array' };
  if (doc.length > MAX_REPERTOIRES) return { ok: false, error: `more than ${MAX_REPERTOIRES} repertoires stored` };
  if (!doc.every((r) => isValidRepertoire(r))) return { ok: false, error: 'one or more stored repertoires failed shape validation' };
  return { ok: true, list: doc };
}

/** Filename-safe slug for a .pgn export: strips path separators, dot-dot sequences and control characters, caps length (spec 3.1 EXPORT). */
function sanitizeFilename(name, ext = 'pgn') {
  const stripped = String(name || 'repertoire')
    .split('').filter((ch) => ch.charCodeAt(0) > 0x1f && ch.charCodeAt(0) !== 0x7f).join('')
    .split('..').join('')
    .split('/').join('-')
    .split('\\').join('-')
    // Also strip the Windows-reserved filename characters -- not required by
    // spec 3.1's own wording (path separators/dot-dot/control chars only),
    // but a downloaded .pgn is a real file on a real filesystem, and this
    // set is otherwise silently mangled or rejected by Windows specifically.
    .split(/[<>:"|?*]/).join('')
    .trim();
  const base = (stripped.length > 0 ? stripped : 'repertoire').slice(0, 80);
  return `${base}.${ext}`;
}

module.exports = {
  FORMAT_VERSION,
  VALID_SIDES,
  VALID_BANDS,
  VALID_POOLS,
  MAX_REPERTOIRES,
  MAX_TOTAL_BYTES,
  MAX_NAME_LENGTH,
  STORAGE_KEY,
  UCI_RE,
  PACK_FORMAT,
  MAX_PACK_POSITIONS,
  MAX_PACK_JSON_BYTES,
  MAX_IMPORT_MOVES,
  createRepertoire,
  emptyNode,
  nodeAtPath,
  isOwnPly,
  likelySide,
  addMove,
  restoreChildren,
  deleteNode,
  setName,
  countNodes,
  size,
  toPgn,
  fromPgn,
  importPackJson,
  mergeTree,
  isValidNode,
  isValidRepertoire,
  isValidPackJson,
  parseRepertoireList,
  sanitizeFilename,
  sanitizeName,
};
