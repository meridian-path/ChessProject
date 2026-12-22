'use strict';

/**
 * Builds the practice deck behind each tracked opening: dist/data/drill/
 * <slug>.json, read by src/browser/drill.client.js.
 *
 * Why this exists: the drill used to seed itself from data/rep/ alone,
 * which stops about four plies in. Eight of the twelve tracked openings
 * (the Italian Game included) start at or past that depth, so picking one
 * added zero cards. The monthly aggregate dataset goes deep enough, but is
 * far too large to query from a browser, so the decks are cut at build time.
 *
 * A deck is two kinds of card:
 *   - 'line': the opening's own moves for its side (1.e4, 2.Nf3, 3.Bc4 for
 *     the Italian). The answer is what makes it that opening.
 *   - 'reply': what to play against the most common answers. The answer is
 *     the move with the highest score lower bound among moves with at least
 *     MIN_MOVE_GAMES games, the same rule the repertoire packs use. The
 *     games floor is lower than the packs' own (300) because a practice card
 *     shows its sample size next to the answer.
 */

const { explorerShapedResponse } = require('./aggregateSource');
const { posKeyFor } = require('./bandShards');
const { scoreInterval } = require('./stats');
const { RATING_BAND_KEYS } = require('./ratingBands');

const DECK_BANDS = RATING_BAND_KEYS;
// An opening is offered when all of these can fill a deck. Few people play
// the King's Indian or the Slav below them, so a deck may leave the lower
// ratings out; drillDeck.js then uses the next rating up.
const REQUIRED_BANDS = DECK_BANDS.slice(DECK_BANDS.indexOf('1400-1600'));
const DECK_POOL = 'blitz';
const DECK_SIZE = 8;
const MIN_MOVE_GAMES = 100;
// Below this many cards an opening is not worth offering as a practice deck.
const MIN_DECK_CARDS = 4;
const MAX_REPLIES_PER_POSITION = 3;
const MAX_LOOKUPS = 80;
const MAX_LISTED_MOVES = 12;

function sideToMove(play) {
  return play.length % 2 === 0 ? 'white' : 'black';
}

function familySlugs(aggregates) {
  return (aggregates.manifest.shards || [])
    .map((s) => /^f\/(.+)\.json$/.exec(s.file))
    .filter(Boolean)
    .map((m) => m[1]);
}

/**
 * Positions past the first few plies are filed under whichever opening
 * family the games belong to (1.d4 d5 2.c4 e6 sits under the Queen's Gambit
 * Declined, not "queens-gambit"), so the family has to be searched for. When
 * more than one holds the position, the one with the most games wins.
 */
function familyHolding({ aggregates, families, band, posKey }) {
  let best = null;
  let bestGames = 0;
  for (const slug of families) {
    const data = aggregates.family(slug);
    const byBand = data && data.positions && data.positions[band];
    const record = byBand && byBand[DECK_POOL] && byBand[DECK_POOL][posKey];
    if (!record) continue;
    const games = record[0] + record[1] + record[2];
    if (games > bestGames) {
      best = slug;
      bestGames = games;
    }
  }
  return best;
}

function lookupPosition({ aggregates, families, band, play }) {
  const familySlug = familyHolding({ aggregates, families, band, posKey: posKeyFor(play).posKey });
  const response = explorerShapedResponse({ aggregates, play, band, pool: DECK_POOL, familySlug });
  const total = response.white + response.draws + response.black;
  const forWhite = sideToMove(play) === 'white';
  const moves = response.moves.map((m) => {
    const games = m.white + m.draws + m.black;
    const interval = forWhite ? scoreInterval(m.white, m.draws, m.black) : scoreInterval(m.black, m.draws, m.white);
    return { uci: m.uci, san: m.san, games, playedPct: total > 0 ? games / total : null, score: interval.score, scoreLo: interval.low };
  });
  return { total, moves };
}

function round(n) {
  return n == null ? null : Number(n.toFixed(4));
}

function card({ kind, play, answer, moves }) {
  const listed = moves.slice(0, MAX_LISTED_MOVES);
  const inData = moves.find((m) => m.uci === answer.uci);
  if (inData && !listed.includes(inData)) listed.push(inData);
  return {
    kind,
    play,
    answerUci: answer.uci,
    answerSan: answer.san,
    moves: listed.map((m) => ({ uci: m.uci, san: m.san, games: m.games, playedPct: round(m.playedPct), score: round(m.score) })),
  };
}

/** @returns {object[]} up to DECK_SIZE cards for one opening at one band. */
function buildDeckForBand({ aggregates, families = familySlugs(aggregates), opening, band }) {
  const line = opening.line.map((p) => p.uci);
  const cards = [];
  opening.line.forEach((ply, i) => {
    const play = line.slice(0, i);
    if (sideToMove(play) !== opening.side) return;
    cards.push(card({ kind: 'line', play, answer: ply, moves: lookupPosition({ aggregates, families, band, play }).moves }));
  });

  // Most-reached positions first.
  const frontier = [{ play: line, games: Infinity }];
  for (let i = 0; frontier.length > 0 && cards.length < DECK_SIZE && i < MAX_LOOKUPS; i += 1) {
    frontier.sort((a, b) => b.games - a.games);
    const { play } = frontier.shift();
    const { total, moves } = lookupPosition({ aggregates, families, band, play });
    const eligible = moves.filter((m) => m.games >= MIN_MOVE_GAMES);
    if (eligible.length === 0) continue;
    if (sideToMove(play) === opening.side) {
      const best = eligible.reduce((a, b) => (b.scoreLo > a.scoreLo ? b : a));
      cards.push(card({ kind: 'reply', play, answer: best, moves }));
      frontier.push({ play: [...play, best.uci], games: total });
    } else {
      for (const m of eligible.slice(0, MAX_REPLIES_PER_POSITION)) {
        frontier.push({ play: [...play, m.uci], games: m.games });
      }
    }
  }
  return cards;
}

/**
 * @param {{aggregates: object, openings: object[]}} args
 * @returns {Array<{v:1, slug:string, name:string, side:string, eco:string, bands:Object<string, object[]>}>}
 *   only openings with MIN_DECK_CARDS or more at every REQUIRED_BANDS rating.
 *   A rating with fewer is left out of `bands`, so a visitor is never sent to
 *   a deck that turns out to be nearly empty.
 */
function buildDrillDecks({ aggregates, openings }) {
  const families = familySlugs(aggregates);
  return openings
    .map((opening) => {
      const bands = {};
      for (const band of DECK_BANDS) {
        const cards = buildDeckForBand({ aggregates, families, opening, band });
        if (cards.length >= MIN_DECK_CARDS) bands[band] = cards;
      }
      return { v: 1, slug: opening.slug, name: opening.name, side: opening.side, eco: opening.ecoHint, bands };
    })
    .filter((deck) => REQUIRED_BANDS.every((band) => deck.bands[band]));
}

module.exports = { buildDrillDecks, buildDeckForBand, DECK_BANDS, REQUIRED_BANDS, DECK_POOL, DECK_SIZE, MIN_MOVE_GAMES, MIN_DECK_CARDS };
