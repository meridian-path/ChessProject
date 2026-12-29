'use strict';

/**
 * The rules behind "make your own tier list": how a list is written in a
 * link, and how it compares with the win rates. A list is an object with an
 * array of opening slugs per tier. No requires: the page's script loads it.
 */

const TIER_NAMES = ['S', 'A', 'B', 'C', 'D'];

/**
 * One letter per opening, for links. Links people have already shared depend
 * on these, so add to the list and never change or reuse a letter.
 */
const OPENING_CODES = {
  'queens-gambit': 'a', 'scotch-game': 'b', 'ruy-lopez': 'c', 'london-system': 'd', 'bishops-opening': 'e',
  'center-game': 'f', 'italian-game': 'g', 'english-opening': 'h', 'vienna-game': 'i', 'zukertort-opening': 'j',
  'bird-opening': 'k', 'hungarian-opening': 'l', 'nimzo-larsen-attack': 'm', 'caro-kann-defense': 'n', 'sicilian-defense': 'o',
  'modern-defense': 'p', 'owen-defense': 'q', 'englund-gambit': 'r', 'french-defense': 's', 'pirc-defense': 't',
  'philidor-defense': 'u', 'scandinavian-defense': 'v', 'nimzowitsch-defense': 'w', 'petrovs-defense': 'x', 'alekhine-defense': 'y',
  'queens-gambit-accepted': 'z', 'queens-gambit-declined': 'A', 'slav-defense': 'B', 'kings-gambit-accepted': 'C', 'dutch-defense': 'D',
  'kings-indian-defense': 'E', 'nimzo-indian-defense': 'F', 'kings-gambit': 'G',
};

function emptyList() {
  return Object.fromEntries(TIER_NAMES.map((tier) => [tier, []]));
}

/** "ab.c..d." : the five tiers in order, one letter per opening. */
function encodeList(list) {
  return TIER_NAMES.map((tier) => list[tier].map((slug) => OPENING_CODES[slug] || '').join('')).join('.');
}

/** Anything unknown, repeated or malformed is left out. Null when nothing is left. */
function decodeList(text, known = Object.keys(OPENING_CODES)) {
  const parts = String(text || '').split('.');
  if (parts.length !== TIER_NAMES.length) return null;
  const slugOf = new Map(known.filter((slug) => OPENING_CODES[slug]).map((slug) => [OPENING_CODES[slug], slug]));
  const list = emptyList();
  TIER_NAMES.forEach((tier, i) => [...parts[i]].forEach((code) => {
    if (!slugOf.has(code)) return;
    list[tier].push(slugOf.get(code));
    slugOf.delete(code);
  }));
  return countList(list) > 0 ? list : null;
}

function countList(list) {
  return TIER_NAMES.reduce((n, tier) => n + list[tier].length, 0);
}

function tierOf(list, slug) {
  return TIER_NAMES.find((tier) => list[tier].includes(slug)) || null;
}

/** The same list with `slug` in `tier` at `index` (the end by default), or in none. */
function place(list, slug, tier, index = Infinity) {
  const next = Object.fromEntries(TIER_NAMES.map((t) => [t, list[t].filter((s) => s !== slug)]));
  if (tier) next[tier].splice(index, 0, slug);
  return next;
}

/**
 * @param {object} list
 * @param {Object<string,string>} actual slug -> the tier its win rate earns
 * @returns {{same:number, compared:number, gaps:Array<{slug,mine,actual,steps}>}}
 *   gaps are two tiers apart or more, widest first.
 */
function compareLists(list, actual) {
  const rows = TIER_NAMES.flatMap((mine) => list[mine].filter((slug) => actual[slug]).map((slug) => ({
    slug, mine, actual: actual[slug], steps: Math.abs(TIER_NAMES.indexOf(mine) - TIER_NAMES.indexOf(actual[slug])),
  })));
  return {
    same: rows.filter((r) => r.steps === 0).length,
    compared: rows.length,
    gaps: rows.filter((r) => r.steps >= 2).sort((a, b) => b.steps - a.steps),
  };
}

module.exports = { TIER_NAMES, OPENING_CODES, emptyList, encodeList, decodeList, countList, tierOf, place, compareLists };
