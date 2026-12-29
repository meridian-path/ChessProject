'use strict';

/**
 * A copy of what somebody has built up on the site, packed into a link or a
 * file they keep themselves. Everything lives in the browser and Safari
 * deletes a site's storage after about a week of not visiting, so this is the
 * only way not to lose a streak or a repertoire. Pure functions: what goes in,
 * how two copies become one, and how to say what a copy holds.
 *
 * Not included: the opening report and the games behind it. They come back by
 * checking the same username again, and a link shouldn't carry a username.
 */

const { parseDeck } = require('./drillDeck');
const { parseRepertoireList, MAX_REPERTOIRES } = require('./repertoireModel');
const { decodeList, countList } = require('./tierMaker');

const DAILY = 'rb.daily.v1';
const DRILL = 'rb.drill.v2';
const REPERTOIRES = 'rb.repertoires.v1';
const TIERS = 'rb.tierlist';
const TRAPS = 'rb.traps.v1';
const VERSION = 1;
// Longer than this, some apps cut a link short when it's sent, so only the file is offered.
const MAX_LINK = 8000;
const MAX_UNPACKED = 5e6;

const isCount = (n) => Number.isInteger(n) && n >= 0 && n < 1e6;

function parseJson(text) {
  try { return JSON.parse(text); } catch (err) { return null; }
}

/** The daily record with anything that isn't one left out; null when nothing is left. */
function cleanDaily(value) {
  if (!value || typeof value !== 'object' || !value.days || typeof value.days !== 'object') return null;
  const days = Object.fromEntries(Object.entries(value.days)
    .filter(([day, marks]) => /^\d{1,5}$/.test(day) && Array.isArray(marks) && marks.length > 0 && marks.length <= 10)
    .map(([day, marks]) => [day, marks.map((m) => (m ? 1 : 0))]));
  const played = Object.keys(days).map(Number);
  if (played.length === 0) return null;
  const last = isCount(value.last) ? value.last : Math.max(...played);
  const streak = isCount(value.streak) ? value.streak : 0;
  return { days, last, streak, best: Math.max(streak, isCount(value.best) ? value.best : 0) };
}

/** Only positions somebody has been asked. The site makes the others again by itself. */
function practicedCards(text) {
  return parseDeck(text || '').cards.filter((c) => typeof c.sm2.dueAt === 'string' && !Number.isNaN(Date.parse(c.sm2.dueAt)));
}

function repertoiresIn(text) {
  const parsed = parseRepertoireList(text || '[]');
  return parsed.ok ? parsed.list : [];
}

/** @param {(key:string) => string|null} read */
function collect(read) {
  const daily = cleanDaily(parseJson(read(DAILY)));
  const cards = practicedCards(read(DRILL));
  const repertoires = repertoiresIn(read(REPERTOIRES));
  const tiers = decodeList(read(TIERS)) ? read(TIERS) : null;
  const traps = parseJson(read(TRAPS));
  return check({ v: VERSION, daily, cards, repertoires, tiers, traps: traps && traps.best });
}

/** A copy that came from outside, with everything unusable dropped. Null when it isn't one. */
function check(copy) {
  if (!copy || typeof copy !== 'object' || copy.v !== VERSION) return null;
  return {
    v: VERSION,
    daily: cleanDaily(copy.daily),
    cards: practicedCards(JSON.stringify({ cards: Array.isArray(copy.cards) ? copy.cards : [] })),
    repertoires: Array.isArray(copy.repertoires) ? copy.repertoires.filter((r) => repertoiresIn(JSON.stringify([r])).length === 1) : [],
    tiers: typeof copy.tiers === 'string' && decodeList(copy.tiers) ? copy.tiers : null,
    traps: isCount(copy.traps) ? copy.traps : null,
  };
}

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** What a copy holds, one line each. Empty when there is nothing to keep. */
function describe(copy) {
  const lines = [];
  if (copy.daily) lines.push(`${plural(Object.keys(copy.daily.days).length, 'day')} of the daily five${copy.daily.best > 1 ? `, with a best streak of ${copy.daily.best}` : ''}`);
  if (copy.cards.length) lines.push(`${plural(copy.cards.length, 'position')} you’ve practiced, and when to see ${copy.cards.length === 1 ? 'it' : 'them'} again`);
  if (copy.repertoires.length) lines.push(plural(copy.repertoires.length, 'repertoire'));
  if (copy.tiers) lines.push(`Your tier list, with ${plural(countList(decodeList(copy.tiers)), 'opening')} ranked`);
  if (copy.traps !== null) lines.push(`Your best score in the trap quiz: ${copy.traps}`);
  return lines;
}

/** Adds the days up and goes on from whichever streak was played last. */
function mergeDaily(here, there) {
  if (!here || !there) return here || there;
  const later = there.last > here.last || (there.last === here.last && there.streak > here.streak) ? there : here;
  return { days: { ...there.days, ...here.days }, last: later.last, streak: later.streak, best: Math.max(here.best, there.best) };
}

/**
 * What to write into this browser so that it has both. Nothing that's already
 * here is lost: where both have the same thing, the one used later stays.
 *
 * @param {(key:string) => string|null} read
 * @param {object} copy from check()
 * @returns {Object<string,string>} storage key to new value
 */
function merge(read, copy) {
  const writes = {};
  if (copy.daily) {
    const raw = parseJson(read(DAILY));
    const next = mergeDaily(cleanDaily(raw), copy.daily);
    writes[DAILY] = JSON.stringify(raw && raw.open ? { ...next, open: raw.open } : next);
  }
  if (copy.cards.length) {
    const deck = parseDeck(read(DRILL) || '');
    const due = (card) => Date.parse(card.sm2.dueAt) || 0;
    const there = new Map(copy.cards.map((c) => [c.id, c]));
    const cards = deck.cards.map((card) => {
      const other = there.get(card.id);
      there.delete(card.id);
      if (!other) return card;
      const sm2 = other.answerUci === card.answerUci && due(other) > due(card) ? other.sm2 : card.sm2;
      return { ...card, sm2, decks: [...new Set([...(card.decks || []), ...(other.decks || [])])] };
    });
    writes[DRILL] = JSON.stringify({ ...deck, cards: [...cards, ...there.values()] });
  }
  if (copy.repertoires.length) {
    const here = new Map(repertoiresIn(read(REPERTOIRES)).map((r) => [r.id, r]));
    copy.repertoires.forEach((r) => {
      const mine = here.get(r.id);
      if (!mine || Date.parse(r.updated) > Date.parse(mine.updated)) here.set(r.id, r);
    });
    writes[REPERTOIRES] = JSON.stringify([...here.values()].slice(0, MAX_REPERTOIRES));
  }
  if (copy.tiers && !decodeList(read(TIERS))) writes[TIERS] = copy.tiers;
  if (copy.traps !== null) {
    const mine = parseJson(read(TRAPS)) || {};
    if (!(mine.best >= copy.traps)) writes[TRAPS] = JSON.stringify({ last: copy.traps, ...mine, best: copy.traps });
  }
  return writes;
}

async function through(stream, bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNPACKED) throw new Error('too big');
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** A copy as text that fits in a link: letters, digits, - and _. */
async function pack(copy) {
  const bytes = await through(new CompressionStream('deflate-raw'), new TextEncoder().encode(JSON.stringify(copy)));
  let text = '';
  bytes.forEach((b) => { text += String.fromCharCode(b); });
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The copy in a link, a file's text or just the packed part. Null when there isn't one. */
async function unpack(text) {
  const found = /(?:#restore=)?([A-Za-z0-9_-]{20,})\s*$/.exec(String(text).trim());
  if (!found) return null;
  try {
    const raw = atob(found[1].replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = await through(new DecompressionStream('deflate-raw'), Uint8Array.from(raw, (ch) => ch.charCodeAt(0)));
    return check(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (err) {
    return null;
  }
}

module.exports = { MAX_LINK, collect, check, describe, merge, pack, unpack };
