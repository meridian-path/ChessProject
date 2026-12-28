'use strict';

/**
 * The practice deck: the positions someone is learning, saved in their own
 * browser under STORAGE_KEY. Pure, with no DOM and no storage access; that is
 * src/browser/drill.client.js's job.
 *
 * A card is one position where it's your move: `play`, the moves that reach
 * it; `answerUci`/`answerSan`; `side`; `band`;
 * `sm2`, its review schedule (src/scheduler.js); and `decks`, the slugs of
 * every deck it belongs to. Openings share their first moves, so 1. e4 is
 * one card that several decks list.
 */

const { Chess } = require('chess.js');
const { posKeyFor } = require('./bandShards');
const { newCardState, schedule } = require('./scheduler');
const { RATING_BAND_KEYS } = require('./ratingBands');

const STORAGE_KEY = 'rb.drill.v2';
const MAX_DECK_CARDS = 1500;
const REPORT_DECK = 'report';
// 'band-meta' cards are from before the decks were built with the site.
const SOURCES = new Set(['leak', 'band-meta', 'repertoire', 'opening-deck']);
// Missed this often and still not known: worth practicing on its own.
const KEEPS_MISSING = 2;

function makeCardId({ band, side, play }) {
  return `${band}|${side}|${posKeyFor(play).posKey}`;
}

/** The deck a saved repertoire's positions belong to. */
function repertoireDeck(id) {
  return `mine-${id}`;
}

/** Cards saved before `decks` existed belong to the opening they came from. */
function decksOf(card) {
  if (Array.isArray(card.decks)) return card.decks;
  return [card.source === 'leak' ? REPORT_DECK : card.openingSlug];
}

function newDeck() {
  return { v: 2, cards: [] };
}

/** Reads a saved deck. Storage is never trusted: a broken card is dropped, a broken save is a new deck. */
function parseDeck(raw) {
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (err) {
    return newDeck();
  }
  if (!doc || !Array.isArray(doc.cards)) return newDeck();
  return { v: 2, cards: doc.cards.filter(isValidCardShape) };
}

function isValidCardShape(c) {
  if (!c || typeof c !== 'object') return false;
  if (typeof c.id !== 'string' || c.id.length === 0 || c.id.length > 100) return false;
  if (typeof c.band !== 'string' || typeof c.pool !== 'string') return false;
  if (c.side !== 'white' && c.side !== 'black') return false;
  if (!SOURCES.has(c.source)) return false;
  if (c.decks !== undefined && !(Array.isArray(c.decks) && c.decks.every((d) => typeof d === 'string'))) return false;
  if (!Array.isArray(c.play) || c.play.length > 40 || !c.play.every((m) => typeof m === 'string')) return false;
  if (typeof c.answerUci !== 'string' || c.answerUci.length < 4 || c.answerUci.length > 5) return false;
  if (!c.sm2 || typeof c.sm2 !== 'object') return false;
  return Number.isInteger(c.sm2.rep) && Number.isFinite(c.sm2.ef) && Number.isFinite(c.sm2.intervalDays);
}

function isReady(card, now) {
  return card.sm2.dueAt == null || new Date(card.sm2.dueAt).getTime() <= now.getTime();
}

/** Seen before and due again, the longest wait first. */
function dueCards(deck, now) {
  return deck.cards
    .filter((c) => c.sm2.dueAt != null && isReady(c, now))
    .sort((a, b) => new Date(a.sm2.dueAt) - new Date(b.sm2.dueAt));
}

/** Known: right on the first try, the last time it was asked. */
function isKnown(card) {
  return card.sm2.rep > 0;
}

function missedCards(deck) {
  return deck.cards.filter((c) => c.sm2.lapses >= KEEPS_MISSING && c.sm2.rep < 2);
}

function cardsIn(deck, slug) {
  return deck.cards.filter((c) => decksOf(c).includes(slug));
}

/**
 * Puts one deck's current cards in, keeping what is already known about them.
 * Positions it no longer has are dropped, unless another deck has them too, and
 * a position whose answer changed starts over.
 * @returns {{deck: object, cards: object[]}} the saved deck, and this deck's cards in it
 */
function syncDeck(deck, slug, cards) {
  const wanted = new Map(cards.map((c) => [c.id, c]));
  const kept = [];
  for (const old of deck.cards) {
    const fresh = wanted.get(old.id);
    const others = decksOf(old).filter((d) => d !== slug);
    if (fresh) {
      wanted.delete(old.id);
      const decks = [...others, slug];
      kept.push(old.answerUci === fresh.answerUci ? { ...old, decks } : { ...fresh, decks });
    } else if (!decksOf(old).includes(slug) || (old.source === 'opening-deck' && cards.length > 0 && old.band !== cards[0].band)) {
      kept.push(old);
    } else if (others.length > 0) {
      kept.push({ ...old, decks: others });
    }
  }
  const added = [...wanted.values()].slice(0, Math.max(MAX_DECK_CARDS - kept.length, 0)).map((c) => ({ ...c, decks: [slug] }));
  const next = { ...deck, cards: [...kept, ...added] };
  const ids = new Set(cards.map((c) => c.id));
  return { deck: next, cards: next.cards.filter((c) => ids.has(c.id)) };
}

/** Records an answer (a scheduler.js grade) and when to ask again. */
function applyGrade(deck, cardId, grade, now) {
  if (!deck.cards.some((c) => c.id === cardId)) throw new Error(`applyGrade: no card with id "${cardId}"`);
  return { ...deck, cards: deck.cards.map((c) => (c.id === cardId ? { ...c, sm2: schedule(c.sm2, grade, now) } : c)) };
}

/** Whether `next` is what the board shows after `card` is answered and the other side replies. */
function follows(card, next) {
  return next.side === card.side && next.play.length === card.play.length + 2
    && [...card.play, card.answerUci].every((uci, i) => next.play[i] === uci);
}

/** Orders cards so each line is played to its end before the next one starts. */
function playOrder(cards) {
  const left = [...cards];
  const ordered = [];
  const take = (card) => {
    ordered.push(card);
    left.splice(left.indexOf(card), 1);
    for (let next = left.find((c) => follows(card, c)); next; next = left.find((c) => follows(card, c))) take(next);
  };
  while (left.length > 0) take(left.reduce((a, b) => (b.play.length < a.play.length ? b : a)));
  return ordered;
}

function nextReviewAt(deck, now) {
  const upcoming = deck.cards
    .map((c) => (c.sm2.dueAt == null ? NaN : new Date(c.sm2.dueAt).getTime()))
    .filter((t) => t > now.getTime());
  return upcoming.length > 0 ? new Date(Math.min(...upcoming)) : null;
}

/** The nearest rating that has a deck: the wanted one, then up from it, then down. */
function nearestBand(bands, wanted) {
  const at = Math.max(RATING_BAND_KEYS.indexOf(wanted), 0);
  return [...RATING_BAND_KEYS.slice(at), ...RATING_BAND_KEYS.slice(0, at).reverse()].find((b) => bands[b]) || null;
}

/** Cards from a built deck (src/buildDrillDecks.js). */
function seedFromOpeningDeck(built, wantedBand) {
  const band = nearestBand(built.bands, wantedBand);
  if (!band) return [];
  return built.bands[band].map((c) => ({
    id: `${makeCardId({ band, side: built.side, play: c.play })}|${c.answerUci}`,
    play: c.play.slice(),
    answerUci: c.answerUci,
    answerSan: c.answerSan,
    kind: c.kind,
    side: built.side,
    band,
    pool: 'blitz',
    openingSlug: built.slug,
    openingName: built.name,
    source: 'opening-deck',
    sm2: newCardState(),
  }));
}

/** Cards from the report on someone's own games (src/leakModel.js). */
function seedFromLeakReport(report) {
  return report.leaks.map((leak) => ({
    id: makeCardId({ band: report.band, side: leak.color, play: leak.play }),
    play: leak.play,
    answerUci: leak.bandMove.uci,
    answerSan: leak.bandMove.san,
    side: leak.color,
    band: report.band,
    pool: report.pool,
    openingSlug: leak.opening.slug || null,
    openingName: leak.opening.name,
    source: 'leak',
    sm2: newCardState(),
  }));
}

/** Cards from a repertoire built on the site: its own moves are the answers, the shortest lines first. */
function seedFromRepertoire(repertoire, { count = 200 } = {}) {
  const cards = [];
  const seen = new Set();
  let level = [{ node: repertoire.root, play: [] }];
  while (level.length > 0 && cards.length < count) {
    const next = [];
    for (const { node, play } of level) {
      const mine = (play.length % 2 === 0 ? 'white' : 'black') === repertoire.side;
      const [first] = node.children;
      if (mine && first) {
        const id = makeCardId({ band: repertoire.band, side: repertoire.side, play });
        if (!seen.has(id)) {
          seen.add(id);
          cards.push({
            id,
            play,
            answerUci: first.uci,
            answerSan: sanAfter(play, first.uci),
            side: repertoire.side,
            band: repertoire.band,
            pool: repertoire.pool,
            openingSlug: null,
            openingName: repertoire.name || 'My repertoire',
            source: 'repertoire',
            sm2: newCardState(),
          });
        }
      }
      next.push(...node.children.map((child) => ({ node: child, play: [...play, child.uci] })));
    }
    level = next;
  }
  return cards.slice(0, count);
}

function sanAfter(play, uci) {
  const chess = new Chess();
  const move = (m) => chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  play.forEach(move);
  return move(uci).san;
}

module.exports = {
  STORAGE_KEY,
  MAX_DECK_CARDS,
  REPORT_DECK,
  repertoireDeck,
  newDeck,
  parseDeck,
  isReady,
  isKnown,
  dueCards,
  missedCards,
  cardsIn,
  syncDeck,
  applyGrade,
  follows,
  playOrder,
  nextReviewAt,
  nearestBand,
  seedFromOpeningDeck,
  seedFromLeakReport,
  seedFromRepertoire,
};
