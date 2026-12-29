'use strict';

/**
 * Loading a PGN (or an old pack file) back in. The text is only ever read by
 * fromPgn and importPackJson, which check it, and everything in it that shows
 * up on the page goes in as text.
 */

const { fromPgn, importPackJson, likelySide } = require('../repertoireModel');
const { bandLabel } = require('../ratingBands');

const MAX_FILE_BYTES = 5 * 1024 * 1024; // turned down before it's read at all
const NEW = '__new__';

const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

function isJson(text) {
  try {
    JSON.parse(text);
    return true;
  } catch (err) {
    return false;
  }
}

/** @returns {{ok:true, root, moveCount, name, side, band, note}|{ok:false, message}} */
function read(text) {
  if (isJson(text)) {
    const pack = importPackJson(text);
    if (!pack.ok) return pack;
    return { ...pack, name: pack.title, note: `${plural(pack.moveCount, 'move')} for ${pack.side === 'white' ? 'White' : 'Black'}${pack.band ? `, ${bandLabel(pack.band)}` : ''}.` };
  }
  const pgn = fromPgn(text);
  if (!pgn.ok) return pgn;
  const skipped = pgn.skippedVariations;
  return {
    ...pgn,
    band: null,
    side: pgn.side || likelySide(pgn.root),
    note: `${plural(pgn.moveCount, 'move')}.${skipped > 0 ? ` I couldn’t follow ${plural(skipped, 'variation')}, so I left ${skipped === 1 ? 'it' : 'them'} out.` : ''}`,
  };
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('That file could not be read.'));
    reader.readAsText(file);
  });
}

/**
 * @param {{repertoires:() => object[], onLoad:(loaded:object, into:string|null) => void}} opts
 *   `onLoad` gets what was read, and the id of the repertoire it goes into or null for a new one
 */
function createLoad({ repertoires, onLoad }) {
  const byId = (id) => document.getElementById(id);
  const panel = byId('rb-load');
  const toggle = byId('rb-load-btn');
  const text = byId('rb-load-text');
  const file = byId('rb-load-file');
  const status = byId('rb-load-status');
  const confirm = byId('rb-load-confirm');
  const into = byId('rb-load-into');
  const name = byId('rb-load-name');
  let loaded = null;

  function say(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function show(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) return;
    loaded = null;
    confirm.hidden = true;
    say('');
    text.value = '';
    file.value = '';
  }

  function showIfNew() {
    const isNew = into.value === NEW;
    byId('rb-load-name-row').hidden = !isNew;
    byId('rb-load-side-row').hidden = !isNew;
  }

  async function readIt() {
    loaded = null;
    confirm.hidden = true;
    const [chosen] = file.files;
    if (chosen && chosen.size > MAX_FILE_BYTES) {
      say('That file is too big. The limit is 5 MB.', 'error');
      return;
    }
    let source;
    try {
      source = (chosen ? await readFile(chosen) : text.value).trim();
    } catch (err) {
      say(err.message, 'error');
      return;
    }
    if (!source) {
      say('Paste a PGN or choose a file first.', 'error');
      return;
    }
    const result = read(source);
    if (!result.ok) {
      say(result.message, 'error');
      return;
    }
    loaded = result;
    say(`I read ${result.note}`);
    name.value = result.name || 'My repertoire';
    panel.querySelector(`input[name="rb-load-side"][value="${result.side}"]`).checked = true;
    into.replaceChildren(new Option('A new repertoire', NEW), ...repertoires().map((r) => new Option(r.name, r.id)));
    showIfNew();
    confirm.hidden = false;
  }

  toggle.addEventListener('click', () => show(panel.hidden));
  file.addEventListener('change', () => { if (file.files.length > 0) readIt(); });
  byId('rb-load-read').addEventListener('click', readIt);
  byId('rb-load-cancel').addEventListener('click', () => show(false));
  into.addEventListener('change', showIfNew);
  byId('rb-load-confirm-btn').addEventListener('click', () => {
    if (!loaded) return;
    const side = panel.querySelector('input[name="rb-load-side"]:checked').value;
    const ok = onLoad({ ...loaded, name: name.value, side }, into.value === NEW ? null : into.value);
    if (ok) show(false);
  });
}

module.exports = { createLoad };
