'use strict';

/**
 * Practice, played (/drill.html). You pick an opening and play your side of
 * it; the other side answers with the moves people use at your rating. The
 * page after the # says what is on: #opening=<slug>, #mine=<repertoire id>,
 * #seed=leak (the report on your games), #review and #missed. No # is the
 * list of openings, so the Back button and a reload both do what they should.
 *
 * What you know is saved in this browser only (src/drillDeck.js). The answer
 * to a position is never put in the page before it has been played or asked for.
 */

const { Chess } = require('chess.js');
const { atBand } = require('../ratingBands');
const { boardFromFen } = require('../chessPosition');
const { judge, whyRight, whyWrong, findTyped, moveText, openingOf } = require('../drillLogic');
const { withThe } = require('../withThe');
const deckOf = require('../drillDeck');
const { parse: parseLeakReport } = require('../leakModel');
const { STORAGE_KEY: REPERTOIRES_KEY, parseRepertoireList } = require('../repertoireModel');
const bandData = require('./bandData.client');
const bandState = require('./bandState.client');
const { count: countVisit } = require('./count');
const { createMoveBoard, wait } = require('./moveBoard');

const REPORT_KEY = 'rb.leakReport.v1';
const OPENINGS_KEY = 'rb.myOpenings.v1';
const REVIEW_AT_ONCE = 20;
const READ_FOR = 1100;
const NOT_LOADED = 'That didn’t load. Check your connection and try again.';

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === 'className') node.className = value;
    else if (key === 'onclick') node.addEventListener('click', value);
    else if (typeof value === 'boolean') node[key] = value;
    else node.setAttribute(key, value);
  });
  node.append(...children.filter((c) => c != null));
  return node;
}

function button(text, onclick, className = 'action-link') {
  return el('button', { type: 'button', className, onclick }, text);
}

function typographic(text) {
  return text.replace(/(\w)'/g, '$1’');
}

function count(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function read(key) {
  try { return localStorage.getItem(key); } catch (err) { return null; }
}

function whenText(date) {
  const days = Math.round((date - Date.now()) / 86400000);
  if (days < 1) return 'later today';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** The game after some moves: where the pieces are, what was played and what can be. */
function replay(play) {
  const chess = new Chess();
  const sans = play.map((uci) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
  const legal = Object.fromEntries(chess.moves({ verbose: true })
    .filter((m) => !m.promotion || m.promotion === 'q')
    .map((m) => [`${m.from}${m.to}${m.promotion || ''}`, m.san]));
  return { fen: chess.fen(), board: boardFromFen(chess.fen()), sans, legal };
}

function start(root) {
  const byId = (id) => document.getElementById(id);
  const intro = byId('practice-intro');
  const hub = byId('practice-hub');
  const sessionBox = byId('practice-session');
  const dueBox = byId('practice-due');
  const header = document.querySelector('.site-header');
  const sizes = JSON.parse(byId('practice-data').textContent);
  let deck = deckOf.parseDeck(read(deckOf.STORAGE_KEY));
  let session = null;
  // Goes up whenever the page moves on, so whatever was still waiting stops.
  let turn = 0;

  function save(next) {
    deck = next;
    try { localStorage.setItem(deckOf.STORAGE_KEY, JSON.stringify(deck)); } catch (err) { /* practice still works, it just isn't remembered */ }
  }

  function paint(side) {
    [[root, 'sheet--'], [header, 'site-header--']].forEach(([node, prefix]) => {
      if (!node) return;
      node.classList.toggle(`${prefix}canary`, side === 'white');
      node.classList.toggle(`${prefix}pink`, side === 'black');
    });
  }

  // ---- The list of openings ----

  function renderHub() {
    const now = new Date();
    const { band } = bandState.readBandState();
    hub.querySelectorAll('[data-slug]').forEach((item) => {
      const { slug } = item.dataset;
      const at = deckOf.nearestBand(sizes[slug], band);
      const cards = deckOf.cardsIn(deck, slug).filter((c) => c.band === at);
      const known = cards.filter(deckOf.isKnown).length;
      const due = cards.filter((c) => c.sm2.dueAt != null && deckOf.isReady(c, now)).length;
      const total = sizes[slug][at];
      item.querySelector('span').textContent = known > 0
        ? `${known} of ${total} known${due > 0 ? `, ${due} due` : ''}`
        : count(total, 'position');
    });

    const due = deckOf.dueCards(deck, now);
    const missed = deckOf.missedCards(deck);
    const next = deckOf.nextReviewAt(deck, now);
    const rows = [];
    if (due.length > 0) {
      rows.push(el('div', { className: 'action-row' }, el('a', { className: 'action-link action-link--primary', href: '#review' }, `Review ${count(due.length, 'position')}`)));
    } else if (next) rows.push(el('p', {}, `Nothing to review right now. The next one is ready ${whenText(next)}.`));
    if (missed.length > 0) rows.push(el('p', {}, `You keep missing ${count(missed.length, 'position')}. `, el('a', { href: '#missed' }, missed.length === 1 ? 'Practice it' : 'Practice those'), '.'));
    dueBox.replaceChildren(...rows);
    dueBox.hidden = rows.length === 0;

    const saved = parseRepertoireList(read(REPERTOIRES_KEY) || '[]');
    const mine = saved.ok ? saved.list.map((r) => ({ r, cards: deckOf.seedFromRepertoire(r) })).filter(({ cards }) => cards.length > 0) : [];
    if (mine.length > 0) {
      byId('practice-mine').replaceChildren(el('ul', {}, ...mine.map(({ r, cards }) => el('li', {}, el('a', { href: `#mine=${encodeURIComponent(r.id)}` }, r.name || 'My repertoire'), `, ${count(cards.length, 'position')}`))));
    }
    const report = parseLeakReport(read(REPORT_KEY) || '');
    const seen = openingsSeen();
    const parts = [];
    if (seen.length > 0) parts.push(el('ul', {}, ...seen.map(({ slug, games }) => el('li', {}, el('a', { href: `#opening=${slug}` }, hub.querySelector(`[data-slug="${slug}"] b`).textContent), `, ${count(games, 'game')}`))));
    if (report.ok && report.report.leaks.length > 0) parts.push(el('p', {}, 'There are also ', el('a', { href: '#seed=leak' }, `${count(report.report.leaks.length, 'move')} you could change`), '.'));
    if (parts.length > 0) byId('practice-report').replaceChildren(...parts);
    renderClear();
  }

  /** The openings that came up most in the visitor's own games, from the report page. */
  function openingsSeen() {
    try {
      const { practice } = JSON.parse(read(OPENINGS_KEY));
      return practice.filter((p) => Object.hasOwn(sizes, p.slug) && Number.isInteger(p.games)).slice(0, 3);
    } catch (err) {
      return [];
    }
  }

  function renderClear() {
    byId('practice-clear').replaceChildren(...(deck.cards.length === 0 ? [] : [button('Clear my progress', () => {
      const before = deck;
      save(deckOf.newDeck());
      renderHub();
      const undo = button('Undo', () => { save(before); renderHub(); }, 'practice-link');
      byId('practice-clear').replaceChildren('Your progress is cleared. ', undo);
      undo.focus();
    }, 'practice-link')]));
  }

  const search = byId('practice-search');
  const colors = byId('practice-color');
  let color = 'all';
  function filter() {
    const words = search.value.toLowerCase().replace(/[’']/g, '').split(/\s+/).filter(Boolean);
    let shown = 0;
    hub.querySelectorAll('[data-side]').forEach((part) => {
      part.querySelectorAll('[data-slug]').forEach((item) => {
        const name = item.querySelector('b').textContent.toLowerCase().replace(/[’']/g, '');
        item.hidden = !words.every((w) => name.includes(w));
      });
      part.querySelectorAll('.practice-list').forEach((list) => {
        const empty = !list.querySelector('li:not([hidden])');
        list.hidden = empty;
        if (list.previousElementSibling.tagName === 'H3') list.previousElementSibling.hidden = empty;
      });
      const left = part.querySelectorAll('li:not([hidden])').length;
      part.hidden = left === 0 || (color !== 'all' && part.dataset.side !== color);
      if (!part.hidden) shown += left;
    });
    const none = byId('practice-none');
    none.hidden = shown > 0;
    none.textContent = shown > 0 ? '' : `Nothing here matches “${search.value.trim()}”.`;
  }
  search.addEventListener('input', filter);
  colors.addEventListener('click', (event) => {
    const picked = event.target.closest('button');
    if (!picked) return;
    color = picked.dataset.color;
    colors.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === picked)));
    filter();
  });

  // ---- Which cards ----

  const loaded = new Map();
  function loadBuilt(slug) {
    if (!loaded.has(slug)) {
      loaded.set(slug, fetch(`/data/drill/${encodeURIComponent(slug)}.json`).then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      }).catch((err) => { loaded.delete(slug); throw err; }));
    }
    return loaded.get(slug);
  }

  /** What people play in a card's position, and what the position is called. */
  async function detailsOf(card) {
    try {
      if (card.source === 'opening-deck') {
        const built = await loadBuilt(card.openingSlug);
        const found = (built.bands[card.band] || []).find((c) => c.answerUci === card.answerUci && c.play.join() === card.play.join());
        if (found) return found;
      }
      const { coverage, moves } = await bandData.lookup({ play: card.play, band: card.band, pool: card.pool });
      return { moves: coverage === 'in' ? moves : [] };
    } catch (err) {
      return { moves: [] };
    }
  }

  async function openDeck(slug) {
    const { band } = bandState.readBandState();
    const built = await loadBuilt(slug);
    const { deck: next, cards } = deckOf.syncDeck(deck, slug, deckOf.seedFromOpeningDeck(built, band));
    save(next);
    const said = cards[0].band === band ? '' : `There aren’t enough games ${atBand(band)} for this one, so these are from games ${atBand(cards[0].band)}. `;
    return { name: built.name, slug, cards, said, href: built.href, idea: built.idea, against: built.against };
  }

  /** The cards a page address asks for, or null when it asks for none. */
  async function wanted(params, bare) {
    if (sizes[params.get('opening')]) return openDeck(params.get('opening'));
    if (params.get('mine')) {
      const saved = parseRepertoireList(read(REPERTOIRES_KEY) || '[]');
      const found = saved.ok && saved.list.find((r) => r.id === params.get('mine'));
      if (!found) return null;
      const { deck: next, cards } = deckOf.syncDeck(deck, deckOf.repertoireDeck(found.id), deckOf.seedFromRepertoire(found));
      save(next);
      return { name: found.name || 'My repertoire', cards };
    }
    if (params.get('seed') === 'leak') {
      const parsed = parseLeakReport(read(REPORT_KEY) || '');
      if (!parsed.ok) return null;
      const { deck: next, cards } = deckOf.syncDeck(deck, deckOf.REPORT_DECK, deckOf.seedFromLeakReport(parsed.report));
      save(next);
      const first = cards.filter((c) => c.id.endsWith(`|${params.get('posKey')}`));
      return { name: 'From your games', cards: [...first, ...cards.filter((c) => !first.includes(c))], ordered: true, all: true };
    }
    if (bare === 'review') return { name: 'Review', cards: deckOf.dueCards(deck, new Date()).slice(0, REVIEW_AT_ONCE) };
    if (bare === 'missed') return { name: 'The ones you keep missing', cards: deckOf.missedCards(deck), all: true };
    return null;
  }

  async function route() {
    turn += 1;
    const mine = turn;
    const bare = location.hash.slice(1);
    let found = null;
    let failed = false;
    try { found = await wanted(new URLSearchParams(bare), bare); } catch (err) { failed = true; }
    if (mine !== turn) return;
    if (found && found.cards.length > 0) {
      const ready = found.cards.filter((c) => deckOf.isReady(c, new Date()));
      begin(found, found.all || ready.length === 0 ? found.cards : ready);
      return;
    }
    showHub();
    if (failed) {
      dueBox.hidden = false;
      dueBox.prepend(el('p', { role: 'alert' }, NOT_LOADED));
    }
  }

  function showHub() {
    turn += 1;
    const was = session;
    session = null;
    sessionBox.hidden = true;
    sessionBox.replaceChildren();
    intro.hidden = false;
    hub.hidden = false;
    paint('white');
    renderHub();
    if (!was) return;
    const tile = was.slug && hub.querySelector(`[data-slug="${was.slug}"] a`);
    if (tile) tile.focus();
    else window.scrollTo(0, 0);
  }

  function leave() {
    history.pushState(null, '', location.pathname);
    showHub();
  }

  // ---- Playing ----

  /** @param {object} from what `wanted` found  @param {object[]} cards the ones to ask now */
  function begin(from, cards) {
    intro.hidden = true;
    hub.hidden = true;
    sessionBox.hidden = false;
    const skipped = from.cards.length - cards.length;
    session = {
      ...from,
      steps: from.ordered ? [...cards] : deckOf.playOrder(cards),
      total: cards.length,
      results: new Map(), // card id to how the first try went: right, helped or missed
      reached: 0,
      note: `${from.said || ''}${skipped > 0 ? `You know ${skipped} of these already, so here ${cards.length === 1 ? 'is the other one' : `are the other ${cards.length}`}. Start over plays all ${from.cards.length}.` : ''}`,
      ...frame(from),
    };
    root.scrollIntoView({ block: 'start' });
    ask(0);
  }

  function frame(from) {
    const board = el('div', { className: 'practice-board' });
    const progress = el('p', {});
    const bar = el('i');
    const heading = el('h2', { tabindex: '-1' });
    const line = el('p', {});
    const said = el('div', { className: 'practice-said', 'aria-live': 'polite' });
    const back = button('Go back', goBack, '');
    const hint = button('Hint', giveHint, '');
    const show = button('Show me', showAnswer, '');
    const over = button('Start over', startOver, '');
    const moves = el('div', { className: 'practice-moves' });
    const typed = el('input', { type: 'text', id: 'practice-typed', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const form = el('form', { className: 'practice-type' }, el('label', {}, 'Or type your move', typed), el('button', { type: 'submit', className: 'action-link' }, 'Play'));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      type(typed);
    });
    let idea = null;
    if (from.idea) {
      idea = el('details', {}, el('summary', {}, from.against ? 'What they’re going for' : 'The idea behind it'));
      idea.addEventListener('toggle', () => { if (idea.children.length === 1) idea.append(el('p', {}, typographic(from.idea))); });
    }
    sessionBox.replaceChildren(
      el('div', { className: 'practice-top' }, el('h1', { className: 'practice-name' }, typographic(from.name)), progress, button('Stop', leave, 'practice-link')),
      el('div', { className: 'practice-bar', 'aria-hidden': 'true' }, bar),
      el('div', { className: 'practice-play' },
        el('div', { className: 'practice-table' }, board, el('div', { className: 'practice-tools', role: 'group', 'aria-label': 'Practice controls' }, back, hint, show, over)),
        el('div', { className: 'practice-side' }, el('div', { className: 'practice-ask' }, heading, line), said, form, moves, idea))
    );
    return { board, progress, bar, heading, line, said, back, hint, show, over, moves, form };
  }

  function drawProgress(card) {
    const { results, total, steps, at } = session;
    const again = results.has(card.id);
    session.progress.textContent = again && at >= total ? 'One more try' : `${Math.min(steps.indexOf(card) + 1, total)} of ${total}`;
    session.bar.style.width = `${(results.size / total) * 100}%`;
  }

  /** Asks the position at one step. `keep` leaves the last answer's text up, since the game just goes on. */
  async function ask(at, { keep = false } = {}) {
    turn += 1;
    const mine = turn;
    const s = session;
    if (s.live) s.live.cancel();
    const card = s.steps[at];
    s.at = at;
    s.reached = Math.max(s.reached, at);
    s.state = 'waiting';
    s.wrong = null;
    const info = await detailsOf(card);
    if (mine !== turn) return;
    const { play, side } = card;
    const last = play[play.length - 1];
    const now = replay(play);
    const before = replay(play.slice(0, -1));
    s.card = card;
    s.info = info;
    s.position = now;
    paint(side);
    drawProgress(card);
    const mover = side === 'white' ? 'White' : 'Black';
    const theirs = last ? `${Math.ceil(play.length / 2)}.${side === 'white' ? '..' : ''} ${now.sans[now.sans.length - 1]}` : '';
    s.heading.textContent = last ? `They played ${theirs}. Your move?` : 'You’re White. Your first move?';
    s.line.replaceChildren(...[
      info.at ? el('b', {}, `${typographic(info.at)}. `) : null,
      card.kind === 'line' ? `${/^Against /.test(card.openingName) ? 'They’re' : 'You’re'} heading for ${withThe(typographic(openingOf(card)))}. ` : null,
      card.kind !== 'line' && !s.slug ? `${typographic(card.openingName)}. ` : null,
      play.length > 1 ? moveText(now.sans) : null,
    ].filter(Boolean));
    s.live = createMoveBoard(s.board, {
      board: before.board, flip: side === 'black', blackFirst: play.length > 0 && play.length % 2 === 0,
      label: last ? `The board after ${moveText(now.sans)}, ${mover} to move` : 'The starting position, White to move',
    });
    if (!keep) {
      say(at === 0 && s.note ? s.note : 'Click a piece to see where it can go, or drag it.');
      s.moves.replaceChildren();
    }
    if (at < s.reached) s.said.append(el('div', { className: 'action-row' }, button('Skip back ahead', () => ask(s.reached))));
    tools();
    if (document.activeElement === document.body) s.heading.focus({ preventScroll: true });
    if (last) await s.live.play(last);
    if (mine !== turn) return;
    s.state = 'asking';
    tools();
    answered(await s.live.ask(now.legal), mine);
  }

  function say(...parts) {
    session.said.replaceChildren(el('p', {}, ...parts));
  }

  /** Turns the four buttons under the board on and off. */
  function tools() {
    const { state, at } = session;
    session.back.disabled = state === 'waiting' || (state === 'asking' && at === 0);
    session.back.textContent = state === 'wrong' ? 'Take it back' : 'Go back';
    session.hint.disabled = state !== 'asking';
    session.show.disabled = state !== 'asking' && state !== 'wrong';
    session.over.disabled = state === 'waiting' || (at === 0 && state === 'asking');
    session.form.hidden = state !== 'asking' && state !== 'waiting';
  }

  /** Only the first try at a position counts, and only when it was due. */
  function record(result, grade) {
    const { card, results, steps } = session;
    if (results.has(card.id)) return;
    results.set(card.id, result);
    if (result === 'missed') steps.push(card);
    const saved = deck.cards.find((c) => c.id === card.id);
    if (saved && deckOf.isReady(saved, new Date())) save(deckOf.applyGrade(deck, card.id, grade, new Date()));
    drawProgress(card);
  }

  async function answered(uci, mine) {
    if (mine !== turn) return;
    const s = session;
    const { card, info, position } = s;
    const san = position.legal[uci];
    const verdict = judge(card, uci, info.moves);
    if (verdict === 'wrong') {
      record('missed', 2);
      s.state = 'wrong';
      say(el('b', {}, `Not ${san}.`), whyWrong(card, uci, san, info.moves));
      const again = button('Take it back', goBack, 'action-link action-link--primary');
      s.said.append(el('div', { className: 'action-row' }, again, button('Show me the move', showAnswer)));
      tools();
      again.focus({ preventScroll: true });
      reveal(s.said);
      return;
    }
    record(s.hinted === card.id ? 'helped' : 'right', s.hinted === card.id ? 3 : 4);
    s.state = 'right';
    tools();
    if (verdict === 'fine') {
      const { score } = info.moves.find((m) => m.uci === uci);
      say(el('b', {}, `${san} is good too.`), `It scores ${(score * 100).toFixed(1)}%, about the same as ${card.answerSan}. This line goes on with ${card.answerSan}.`);
      await wait(READ_FOR);
      if (mine !== turn) return;
      s.live.undo();
      await s.live.play(card.answerUci);
      if (mine !== turn) return;
    } else {
      const next = s.steps[s.at + 1];
      const onTheWay = card.kind === 'line' && next && next.kind === 'line' && deckOf.follows(card, next);
      say(el('b', {}, `Right, ${san}.`), onTheWay ? '' : whyRight(card, info.moves, info.to && typographic(info.to)));
    }
    carryOn(mine, uci);
  }

  /** After the right move is on the board: goes on by itself inside a line, and waits at the end of one. */
  async function carryOn(mine, played, { stay = false } = {}) {
    const s = session;
    const { card, info, position } = s;
    s.live.setLabel(`The board after ${moveText([...position.sans, position.legal[card.answerUci]])}`);
    s.moves.replaceChildren(...movesTable(card, info, position, played));
    const next = s.steps[s.at + 1];
    if (next && !stay && deckOf.follows(card, next)) {
      await wait(READ_FOR);
      if (mine === turn) ask(s.at + 1, { keep: true });
      return;
    }
    const onward = next
      ? button(deckOf.follows(card, next) ? 'Keep going' : (s.slug ? 'Next line' : 'Next position'), () => ask(s.at + 1, { keep: false }), 'action-link action-link--primary')
      : button('See how you did', finish, 'action-link action-link--primary');
    s.said.append(el('div', { className: 'action-row' }, onward));
    onward.focus({ preventScroll: true });
    reveal(s.said);
  }

  function reveal(node) {
    if (node.getBoundingClientRect().bottom > window.innerHeight) node.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function movesTable(card, info, position, played) {
    const rows = info.moves.filter((m) => m.games > 0 && m.score != null).slice(0, 6);
    if (rows.length < 2) return [];
    const after = position.sans.length > 0 ? `after ${moveText(position.sans).split(' ').slice(-3).join(' ').replace(/^(?!\d)\S+ (?=\d)/, '')}` : 'first';
    const fen = new Chess(position.fen).fen().replace(/ /g, '_');
    return [
      el('table', {}, el('caption', {}, `What people play ${after}`),
        el('thead', {}, el('tr', {}, ...['Move', 'Played', 'Score', 'Games'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...rows.map((m) => el('tr', { className: m.uci === card.answerUci ? 'is-answer' : '' },
          el('td', {}, m.san, m.uci === played && played !== card.answerUci ? ' (you)' : ''), el('td', {}, `${(m.playedPct * 100).toFixed(0)}%`), el('td', {}, `${(m.score * 100).toFixed(1)}%`), el('td', {}, m.games.toLocaleString('en-US')))))),
      el('p', {}, el('a', { href: `https://lichess.org/analysis/standard/${fen}?color=${card.side}`, rel: 'noopener noreferrer', target: '_blank' }, 'Look at this position on Lichess')),
    ];
  }

  function goBack() {
    const s = session;
    if (s.state === 'wrong') {
      turn += 1;
      const mine = turn;
      s.live.undo();
      s.state = 'asking';
      say('Try another move.');
      tools();
      s.heading.focus({ preventScroll: true });
      s.live.ask(s.position.legal).then((uci) => answered(uci, mine));
    } else if (s.state === 'right') ask(s.at);
    else if (s.state === 'asking' && s.at > 0) ask(s.at - 1);
  }

  function giveHint() {
    const s = session;
    if (s.state !== 'asking') return;
    s.hinted = s.card.id;
    const from = s.card.answerUci.slice(0, 2);
    s.live.hint(from);
    const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
    say(`Move the ${names[s.position.board[from].toLowerCase()]} on ${from}.`);
  }

  async function showAnswer() {
    const s = session;
    if (s.state !== 'asking' && s.state !== 'wrong') return;
    turn += 1;
    const mine = turn;
    record('missed', 0);
    s.live.cancel();
    if (s.state === 'wrong') s.live.undo();
    s.state = 'right';
    tools();
    say(el('b', {}, `It’s ${s.card.answerSan}.`), whyRight(s.card, s.info.moves, s.info.to && typographic(s.info.to)));
    await s.live.play(s.card.answerUci);
    if (mine === turn) carryOn(mine, null, { stay: true });
  }

  function startOver() {
    begin({ ...session, said: '' }, session.cards);
  }

  function type(input) {
    const s = session;
    if (s.state !== 'asking' || !input.value.trim()) return;
    const uci = findTyped(input.value, s.position.legal);
    if (uci) s.live.answer(uci);
    else say(`I can’t find a legal move called “${input.value.trim()}”. Write it like Nf3 or e4.`);
    input.value = '';
  }

  function finish() {
    turn += 1;
    countVisit('practice-done');
    const s = session;
    const firstTry = [...s.results.values()].filter((r) => r === 'right').length;
    const missed = s.steps.slice(0, s.total).filter((c) => s.results.get(c.id) === 'missed');
    const next = deckOf.nextReviewAt(deck, new Date());
    const total = el('h2', { className: 'practice-score', tabindex: '-1', 'aria-label': `${firstTry} out of ${s.total}` }, `${firstTry}/${s.total}`);
    const moreDue = s.name === 'Review' ? deckOf.dueCards(deck, new Date()).length : 0;
    const again = (cards) => begin({ ...s, cards, said: '', all: true }, cards);
    const actions = [
      missed.length > 0 ? button(`Practice the ${missed.length === 1 ? 'one' : missed.length} you missed`, () => again(missed)) : null,
      moreDue > 0 ? button(`Review ${moreDue} more`, route) : null,
      button('Play it again', startOver),
      button('Pick another opening', leave),
      s.href ? el('a', { className: 'action-link', href: `/${s.href}` }, 'Read about it') : null,
    ].filter(Boolean);
    actions[0].classList.add('action-link--primary');
    paint('white');
    sessionBox.replaceChildren(...[
      el('h1', { className: 'practice-name' }, typographic(s.name)),
      total,
      el('p', { className: 'subtitle' }, `${firstTry === s.total ? 'Every one right on the first try.' : 'Right on the first try.'}${next ? ` The next review is ready ${whenText(next)}.` : ''}`),
      el('div', { className: 'action-row' }, ...actions),
      missed.length > 0 ? el('ul', { className: 'practice-missed' }, ...missed.map((c) => el('li', {},
        el('span', {}, c.play.length > 0 ? `${moveText(replay(c.play).sans)}: ` : 'First move: ', el('b', {}, c.answerSan)),
        button('Try it again', () => again([c]), 'practice-link')))) : null,
      el('p', {}, 'Something different? ', el('a', { href: '/daily.html' }, 'Play the daily five'), ' or ', el('a', { href: '/chess-opening-trap-quiz.html' }, 'see which traps you’d fall for'), '.'),
    ].filter(Boolean));
    total.focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' || event.altKey || event.ctrlKey || event.metaKey || !session || sessionBox.querySelector('.practice-score')) return;
    if (event.target.closest('input, select, textarea') || session.back.disabled) return;
    event.preventDefault();
    goBack();
  });

  // Also called when only the rest of the # changed, which route() handles.
  let rating = bandState.readBandState().band;
  bandState.onBandStateChange(async ({ band }) => {
    if (band === rating) return;
    rating = band;
    if (!session) { renderHub(); return; }
    if (!session.slug) return;
    history.replaceState(null, '', `#opening=${session.slug}`);
    turn += 1;
    const mine = turn;
    try {
      const found = await openDeck(session.slug);
      if (mine === turn) begin(found, found.cards);
    } catch (err) { /* the one on the board still works */ }
  });
  window.addEventListener('hashchange', route);
  route();
}

const root = document.getElementById('practice');
if (root) start(root);
