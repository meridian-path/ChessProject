'use strict';

/**
 * Builds the practice decks: dist/data/drill/<slug>.json, read by
 * src/browser/drill.client.js. The monthly dataset is far too large to query
 * from a browser, so the decks are cut from it at build time.
 *
 * Every opening gets up to two decks: one for the side that plays it, and
 * "vs-<slug>" for the side facing it. A deck is a small tree of positions
 * where it's your move, in two kinds:
 *   - 'line': the moves that reach the opening. The answer is fixed.
 *   - 'reply': what to play against the most common answers. The answer is
 *     the move with the highest score lower bound among moves that at least
 *     MIN_MOVE_GAMES games and MIN_MOVE_SHARE of players chose, so a rare
 *     move with a lucky month is never what gets taught.
 */

const { explorerShapedResponse } = require('./aggregateSource');
const { posKeyFor } = require('./bandShards');
const { scoreInterval } = require('./stats');
const { RATING_BAND_KEYS } = require('./ratingBands');
const { withThe, FIRST_MOVES } = require('./winRates');
const { fenToEpd, posKeyFromEpd } = require('./ingest/positionWalk');
const { OPENINGS } = require('./openings');
const { FAMILY_STRATEGY } = require('./ecoFamilyStrategy');
const { buildFamilyIndex, t1Families, familyHubFilename } = require('./ecoFamilies');

const DECK_BANDS = RATING_BAND_KEYS;
const DECK_POOL = 'blitz';
const DECK_SIZE = 24;
const MIN_MOVE_GAMES = 100;
const MIN_MOVE_SHARE = 0.1;
// A rating needs this many positions, and this many past the opening's own
// moves, or practice would be over before it started.
const MIN_DECK_CARDS = 5;
const MIN_REPLY_CARDS = 3;
// An opening is offered when at least this many ratings can fill a deck. The
// others use the nearest rating that can (drillDeck.js), and the page says so.
const MIN_DECK_BANDS = 3;
const MAX_REPLIES_PER_POSITION = 3;
const MAX_LOOKUPS = 160;
const MAX_LISTED_MOVES = 6;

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

// The same early positions come up in deck after deck.
const lookedUp = new WeakMap();
function lookupPosition(args) {
  const { aggregates, band, play } = args;
  if (!lookedUp.has(aggregates)) lookedUp.set(aggregates, new Map());
  const known = lookedUp.get(aggregates);
  const key = `${band} ${play.join(' ')}`;
  if (!known.has(key)) known.set(key, readPosition(args));
  return known.get(key);
}

/**
 * (band, play) => {total, moves}, for a page that wants to look something up.
 * Scores are for the side to move, as shares of 1.
 */
function positionReader(aggregates) {
  const families = familySlugs(aggregates);
  return (band, play) => lookupPosition({ aggregates, families, band, play });
}

function readPosition({ aggregates, families, band, play }) {
  const familySlug = familyHolding({ aggregates, families, band, posKey: posKeyFor(play).posKey });
  const response = explorerShapedResponse({ aggregates, play, band, pool: DECK_POOL, familySlug });
  const total = response.white + response.draws + response.black;
  const forWhite = sideToMove(play) === 'white';
  const moves = response.moves.map((m) => {
    const games = m.white + m.draws + m.black;
    const interval = forWhite ? scoreInterval(m.white, m.draws, m.black) : scoreInterval(m.black, m.draws, m.white);
    return { uci: m.uci, san: m.san, games, playedPct: total > 0 ? games / total : null, score: interval.score, scoreLo: interval.low, half: interval.half };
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
    moves: listed.map((m) => ({ uci: m.uci, san: m.san, games: m.games, playedPct: round(m.playedPct), score: round(m.score), half: round(m.half) })),
  };
}

/** The move worth teaching: the best score among moves enough people play, or null. */
function bestAnswer(moves) {
  const common = moves.filter((m) => m.games >= MIN_MOVE_GAMES && m.playedPct >= MIN_MOVE_SHARE);
  return common.length > 0 ? common.reduce((a, b) => (b.scoreLo > a.scoreLo ? b : a)) : null;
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
      const best = bestAnswer(moves);
      if (!best) continue;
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
 * The openings to offer: the ones with their own page, then the bigger
 * families from the encyclopedia. A family named after a first move is not
 * an opening to practice.
 */
function practiceOpenings(ecoLines) {
  const own = OPENINGS.map((o) => ({ ...o, href: `${o.slug}.html`, idea: o.strategy }));
  const names = new Set(own.map((o) => o.name));
  const families = t1Families(buildFamilyIndex(ecoLines))
    .filter((f) => !names.has(f.family) && !FIRST_MOVES[f.family])
    .map((f) => ({ slug: f.slug, name: f.family, side: f.mainLineSide, ecoHint: f.mainLine.eco, line: f.mainLine.plies, href: familyHubFilename(f.slug), idea: FAMILY_STRATEGY[f.slug] || '' }));
  return [...own, ...families];
}

/** What a position is called, by position, so a transposition gets its name too. */
function positionNames(ecoLines) {
  return new Map(ecoLines.map((l) => [posKeyFromEpd(fenToEpd(l.finalFen)), { family: l.family, name: l.name }]));
}

/** "Two Knights Defense" where the opening is the Italian Game; null for no name of its own. */
function shortName(found, openingName) {
  if (!found) return null;
  if (found.family !== openingName) return found.name;
  return found.name.startsWith(`${openingName}: `) ? found.name.slice(openingName.length + 2) : null;
}

/** Adds the variation's name at a card's position, and the new one its answer makes. */
function withNames(cards, names, openingName) {
  const lookUp = (play) => names.get(posKeyFor(play).posKey);
  const nameOf = (play) => shortName(lookUp(play), openingName);
  return cards.map((c) => {
    if (c.kind === 'line') return c;
    // The last named position on the way here, which may be the opening itself.
    let n = c.play.length;
    while (n > 0 && !lookUp(c.play.slice(0, n))) n -= 1;
    const at = nameOf(c.play.slice(0, n));
    const to = nameOf([...c.play, c.answerUci]);
    return { ...c, ...(at ? { at } : {}), ...(to && to !== at ? { to } : {}) };
  });
}

function enough(cards) {
  return cards.length >= MIN_DECK_CARDS && cards.filter((c) => c.kind === 'reply').length >= MIN_REPLY_CARDS;
}

/**
 * @param {{aggregates: object, openings: Array<{slug, name, side, ecoHint, line: Array<{uci, san}>, href, idea}>, names?: Map}} args
 * @returns {Array<{v:1, slug:string, opening:string, name:string, against:boolean, side:string, eco:string, line:string[], bands:Object<string, object[]>}>}
 *   `opening` is the opening's own slug, which both of its decks share.
 */
function buildDrillDecks({ aggregates, openings, names = new Map() }) {
  const families = familySlugs(aggregates);
  const deck = (opening, against) => {
    const side = against === (opening.side === 'white') ? 'black' : 'white';
    const bands = {};
    for (const band of DECK_BANDS) {
      const cards = buildDeckForBand({ aggregates, families, opening: { ...opening, side }, band });
      if (enough(cards)) bands[band] = withNames(cards, names, opening.name);
    }
    return {
      v: 1,
      slug: against ? `vs-${opening.slug}` : opening.slug,
      opening: opening.slug,
      name: against ? `Against ${withThe(opening.name)}` : opening.name,
      against,
      side,
      eco: opening.ecoHint,
      href: opening.href,
      idea: opening.idea,
      line: opening.line.map((p) => p.uci),
      bands,
    };
  };
  return openings
    .flatMap((opening) => [deck(opening, false), deck(opening, true)])
    .filter((d) => Object.keys(d.bands).length >= MIN_DECK_BANDS);
}

module.exports = { buildDrillDecks, practiceOpenings, positionNames, buildDeckForBand, positionReader, bestAnswer, DECK_BANDS, DECK_POOL, DECK_SIZE, MIN_MOVE_GAMES, MIN_MOVE_SHARE, MIN_DECK_CARDS, MIN_REPLY_CARDS, MIN_DECK_BANDS };
