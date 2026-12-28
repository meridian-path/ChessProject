'use strict';

/** How practice judges a move, and what it says about it. Pure, browser safe. */

const { atBand } = require('./ratingBands');
const { withThe } = require('./withThe');

// A move other than the deck's counts too when it is just as common and
// scores within this much of it: the numbers can't tell the two apart.
const AS_GOOD = 0.02;
const COMMON_GAMES = 100;
const COMMON_SHARE = 0.1;

function pct(n) {
  return `${(n * 100).toFixed(1)}%`;
}

/** The opening a card is about, without the "Against" of a deck that faces it. */
function openingOf(card) {
  return card.openingName.replace(/^Against /, '').replace(/^the /, '');
}

/**
 * @param {object} card
 * @param {string} uci the move played
 * @param {Array<{uci, san, games, playedPct, score}>} moves what people play here
 * @returns {'right'|'fine'|'wrong'} 'fine' is another move that does as well
 */
function judge(card, uci, moves) {
  if (uci === card.answerUci) return 'right';
  if (card.kind === 'line' || card.source === 'repertoire') return 'wrong';
  const best = moves.find((m) => m.uci === card.answerUci);
  const played = moves.find((m) => m.uci === uci);
  if (!best || !played || best.score == null || played.score == null) return 'wrong';
  return played.games >= COMMON_GAMES && played.playedPct >= COMMON_SHARE && played.score >= best.score - AS_GOOD ? 'fine' : 'wrong';
}

/** Why the answer is the answer. */
function whyRight(card, moves, to = null) {
  if (card.kind === 'line') return `That gets you to ${withThe(openingOf(card))}.`;
  if (card.source === 'repertoire') return 'That’s the move in your repertoire.';
  const best = moves.find((m) => m.uci === card.answerUci);
  const named = to ? ` It’s called the ${to}.` : '';
  if (!best || best.score == null) return named.trim();
  return `It scores ${pct(best.score)} ${atBand(card.band)}, over ${best.games.toLocaleString('en-US')} games.${named}`;
}

/** What is wrong with a move, without giving the answer away. */
function whyWrong(card, uci, san, moves) {
  if (card.kind === 'line') return `${san} doesn’t get you to ${withThe(openingOf(card))}.`;
  if (card.source === 'repertoire') return `${san} isn’t the move in your repertoire.`;
  const played = moves.find((m) => m.uci === uci);
  if (!played || played.score == null) return `Hardly anyone ${atBand(card.band)} plays ${san} here.`;
  if (played.games < COMMON_GAMES) return `Only ${played.games} ${played.games === 1 ? 'game' : 'games'} ${atBand(card.band)} had ${san} here.`;
  return `${pct(played.playedPct)} of people play ${san} here, and it scores ${pct(played.score)}.`;
}

/** Finds the legal move someone typed: "Nf3", "nf3", "exd5", "ed5", "g1f3", "O-O", "0-0". */
function findTyped(text, legal) {
  const plain = (move) => move.toLowerCase().replace(/0/g, 'o').replace(/[^a-z1-8]/g, '');
  const exact = text.trim().replace(/[+#!?x]/g, '');
  const entries = Object.entries(legal);
  // "bc3" is a pawn and "Bc3" is a bishop, so the spelling as typed goes first.
  const found = entries.find(([, san]) => san.replace(/[+#x]/g, '') === exact)
    || entries.find(([uci, san]) => plain(san).replace(/x/g, '') === plain(text).replace(/x/g, '') || uci === plain(text));
  return found ? found[0] : null;
}

/** "1. e4 e5 2. Nf3". */
function moveText(sans) {
  return sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ');
}

module.exports = { judge, whyRight, whyWrong, findTyped, moveText, openingOf };
