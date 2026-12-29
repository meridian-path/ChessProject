'use strict';

/**
 * Two pages about opening traps (src/openingTraps.js): the list, ranked by how
 * many people fall for each one at a rating, and a quiz that puts you in front
 * of them. Both read without scripts; traps.client.js re-ranks the list and
 * plays the moves, trapQuiz.client.js runs the quiz.
 */

const { Chess } = require('chess.js');
const { atBand, bandLabel, RATING_BAND_KEYS, DEFAULT_BAND } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter } = require('./render');
const { boardFromFen } = require('./chessPosition');
const { renderPositionDiagram } = require('./lineDiagram');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { breadcrumbJsonLd, itemListJsonLd } = require('./structuredData');
const { absoluteUrl } = require('./site');
const { SWITCH_CSS } = require('./ratingSwitch');
const { MOVE_BOARD_CSS } = require('./moveBoardCss');
const { socialImageUrl } = require('./socialImages');
const { fallingMoves, MIN_GAMES } = require('./openingTraps');
const { pct, rankRows } = require('./trapRank');

const TRAPS_FILE = 'chess-opening-traps.html';
const TRAP_QUIZ_FILE = 'chess-opening-trap-quiz.html';

const TRAPS_CSS = `
${SWITCH_CSS}.trap-head .switch { margin-top: var(--space-5); }
html:not(.js) .trap-head .switch, html:not(.js) .trap-buttons { display: none; }
.trap-rank { list-style: none; margin: var(--space-5) 0 0; padding: 0; border-top: 2px solid currentColor; }
main .trap-rank li { max-width: none; border-bottom: 1px solid currentColor; }
.trap-rank a { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 var(--space-4); align-items: center; min-height: 52px; padding: var(--space-2) 0; color: inherit; text-decoration: none; }
.trap-rank b { font: var(--weight-bold) condensed 1.5rem/1.05 var(--font-display); }
.trap-rank a:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.trap-rank strong { font: var(--weight-bold) condensed 1.75rem/1 var(--font-display); font-variant-numeric: tabular-nums; }
.trap-rank .is-few { font: var(--type-compact); }
.trap-bar { grid-column: 1 / -1; display: block; width: 100%; height: 6px; margin-top: var(--space-1); }
.trap-bar path { fill: currentColor; }
.trap-bar .trap-bar-rest { opacity: 0.18; }
.trap { margin-top: 0; padding-block: var(--space-7); }
.trap-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4) var(--space-8); align-items: start; }
.trap-title p, .trap-big { margin: var(--space-2) 0 0; }
.trap-board { width: 100%; max-width: 440px; aspect-ratio: 1; }
.trap h2 { margin: 0; font: var(--type-section-lead); font-size: clamp(2rem, 1.6rem + 2vw, 3.25rem); line-height: 0.98; }
.trap-big { font: var(--weight-bold) condensed clamp(1.5rem, 1.3rem + 0.8vw, 2rem)/1.1 var(--font-display); margin-bottom: var(--space-4); }
.trap a:not(.action-link) { color: inherit; }
.trap-buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }
.trap-line { font-size: var(--text-sm); }
@media (min-width: 800px) {
  .trap-grid { grid-template-columns: 440px minmax(0, 1fr); grid-template-rows: auto 1fr; }
  .trap-play { grid-row: 1 / span 2; }
}
.trap-table td, .trap-table thead th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; }
.trap-free { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: var(--space-5); max-width: 760px; }
.trap-free .diagram { max-width: 340px; }
${MOVE_BOARD_CSS}`;

const QUIZ_CSS = `
${MOVE_BOARD_CSS}.quiz-top { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-6); align-items: end; justify-content: space-between; }
.quiz-marks { display: flex; flex-wrap: wrap; gap: 5px; list-style: none; margin: 0; padding: 0; }
.quiz-marks li { width: 22px; height: 22px; border: 2px solid currentColor; }
.quiz-marks li.is-right { background: currentColor; }
.quiz-marks li.is-wrong { background: linear-gradient(to top right, transparent 44%, currentColor 44%, currentColor 56%, transparent 56%); }
.quiz-marks li.is-now { box-shadow: 0 6px 0 -3px currentColor; }
.quiz-position { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-5) var(--space-8); margin-top: var(--space-5); align-items: start; }
.quiz-board { width: 100%; max-width: 560px; aspect-ratio: 1; }
.quiz-question { margin: 0 0 var(--space-3); font: var(--type-section-lead); font-size: clamp(1.75rem, 1.3rem + 2vw, 3rem); line-height: 1; }
.quiz-verdict { display: block; font: var(--weight-bold) condensed clamp(2.25rem, 1.6rem + 2vw, 3.5rem)/1 var(--font-display); margin-bottom: var(--space-2); }
.quiz-after { min-height: 11rem; }
.quiz-after p { margin: 0 0 var(--space-3); }
.quiz-after .action-row { margin: var(--space-4) 0; }
.quiz-result { font: var(--weight-bold) condensed clamp(5rem, 3rem + 12vw, 13rem)/0.85 var(--font-display); margin: var(--space-7) 0 var(--space-5); }
.quiz-review { list-style: none; margin: var(--space-5) 0 0; padding: 0; border-top: 2px solid currentColor; }
main .quiz-review li { max-width: none; display: flex; flex-wrap: wrap; gap: 0 var(--space-4); justify-content: space-between; padding: var(--space-3) 0; border-bottom: 1px solid currentColor; }
.quiz-review a, .quiz-after a:not(.action-link) { color: inherit; }
@media (min-width: 800px) { .quiz-position { grid-template-columns: minmax(0, 560px) minmax(0, 1fr); } }
@media (max-width: 799px) { .quiz-position { gap: var(--space-3); } .quiz-side { display: contents; } .quiz-question, .quiz-side > p { order: -1; margin-bottom: 0; } }
`;

const other = (side) => (side === 'white' ? 'black' : 'white');

/** "1. e4 e5 2. Nf3", carrying on from `plies` moves already played. `follows` when those are written just before. */
function movesText(sans, plies = 0, follows = false) {
  return sans.map((san, i) => {
    const ply = plies + i;
    if (ply % 2 === 0) return `${ply / 2 + 1}. ${san}`;
    return i === 0 && !follows ? `${(ply + 1) / 2}... ${san}` : san;
  }).join(' ');
}

/** The sentence that says how the numbers move with rating, only as strong as the margins allow. */
function fallSentence(trap) {
  const known = RATING_BAND_KEYS.filter((b) => trap.bands[b].enough);
  if (known.length < 2) return `${pct(trap.all)} of players fall for it.`;
  const [low, high] = [known[0], known[known.length - 1]];
  const [a, b] = [trap.bands[low], trap.bands[high]];
  if (Math.abs(a.pct - b.pct) <= a.margin + b.margin) return `About ${pct(trap.all)} of players fall for it, at every rating.`;
  return `${pct(a)} fall for it ${atBand(low)}. ${atBand(high, true)} it’s ${pct(b)}.`;
}

/** What the browser needs: numbers for the ranking, positions and moves for the boards. */
function trapsData(traps) {
  return traps.map((t) => ({
    slug: t.slug, name: t.name, by: t.by, fen: t.fen, bands: t.bands, all: t.all,
    punish: t.punish.map((m) => m.uci), instead: t.insteadMoves.map((m) => m.uci),
  }));
}

function jsonBlock(id, data) {
  return `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function diagramFor(t, view) {
  const faller = other(t.by || other(t.side));
  const last = t.moves[t.moves.length - 1];
  return renderPositionDiagram(boardFromFen(t.fen), {
    ucis: [last.uci], flip: view === 'black', blackFirst: faller === 'white', label: `${movesText(t.moves.map((m) => m.san))}. ${sideName(faller)} to move.`,
  });
}

function trapSection(t) {
  const faller = other(t.by);
  const plies = t.moves.length;
  const works = t.score ? ` When it works, ${sideName(t.by)} scores ${formatPct(100 * t.score.score)}% from there (±${Math.round(100 * t.score.half)}).` : '';
  const opening = t.href ? `<a href="${escapeHtml(t.href)}">${displayName(t.opening)}</a>` : displayName(t.opening);
  return `<section class="sheet sheet--${t.by === 'white' ? 'canary' : 'pink'} trap" id="${t.slug}" aria-labelledby="${t.slug}-name">
      <div class="trap-grid">
        <div class="trap-title">
          <h2 id="${t.slug}-name">${escapeHtml(t.name)}</h2>
          <p>${sideName(t.by)} sets it. ${opening}.</p>
        </div>
        <div class="trap-play">
          <div class="trap-board" data-trap="${t.slug}">${diagramFor(t, t.by)}</div>
          <div class="trap-buttons"><button type="button" class="action-link action-link--primary" data-play="punish">Show the trap</button><button type="button" class="action-link" data-play="instead">Show the way out</button></div>
        </div>
        <div>
          <p class="trap-big">${escapeHtml(fallSentence(t))}</p>
          <p>${escapeHtml(t.why)}</p>
          <p><b>Play ${escapeHtml(movesText([t.insteadMoves[0].san], plies))}.</b> ${escapeHtml(t.fix)}</p>
          <p class="trap-line">${escapeHtml(movesText(t.moves.map((m) => m.san)))} <b>${escapeHtml(movesText(t.punish.map((m) => m.san), plies, true))}</b></p>
          <p class="trap-line">I found ${t.all.games.toLocaleString('en-US')} games where ${sideName(faller)} had to choose.${works}</p>
        </div>
      </div>
    </section>`;
}

function tableHtml(traps) {
  const head = RATING_BAND_KEYS.map((b) => `<th scope="col">${escapeHtml(bandLabel(b))}</th>`).join('');
  const rows = traps.map((t) => `<tr><th scope="row"><a href="#${t.slug}">${escapeHtml(t.name)}</a></th><td>${pct(t.all)}</td>${RATING_BAND_KEYS.map((b) => `<td>${t.bands[b].enough ? pct(t.bands[b]) : '&ndash;'}</td>`).join('')}</tr>`).join('');
  return `<section class="table-scroll" tabindex="0" aria-label="How often each trap works at every rating"><table class="trap-table"><thead><tr><th scope="col">Trap</th><th scope="col">Everyone</th>${head}</tr></thead><tbody>${rows}</tbody></table></section>`;
}

function freeHtml(free) {
  if (free.length === 0) return '';
  const items = free.map((f) => `<div>${renderPositionDiagram(boardFromFen(f.fen), { ucis: [f.moves[f.moves.length - 1].uci], flip: f.side === 'black', blackFirst: f.side === 'white', label: `${movesText(f.moves.map((m) => m.san))}. ${sideName(f.side)} to move.` })}
        <p><b>${pct(f.all)} don’t take it.</b> ${escapeHtml(f.what)} (${escapeHtml(movesText(f.moves.map((m) => m.san)))}, ${f.all.games} games.)</p></div>`).join('');
  return `<h2>Free bishops nobody takes</h2>
    <p>These aren&rsquo;t traps. Someone leaves a bishop to be taken on move two, and most people play the move they had ready. All of these games are bullet, so I&rsquo;d guess a lot of them were premoves.</p>
    <div class="trap-free">${items}</div>`;
}

function renderTrapsPage({ traps, free = [], nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Opening traps', href: TRAPS_FILE }];
  const games = traps.reduce((sum, t) => sum + t.all.games, 0);
  const top = traps[0].bands.u1200.enough ? traps[0] : traps.find((t) => t.bands.u1200.enough) || traps[0];
  const bands = RATING_BAND_KEYS.map((b) => `<button type="button" data-band="${escapeHtml(b)}" aria-pressed="${b === DEFAULT_BAND}">${escapeHtml(bandLabel(b).replace('-', ' to '))}</button>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: 'Chess Opening Traps, Ranked by How Often They Work',
    description: `${traps.length} chess opening traps and how many people fall for each at your rating. The ${top.name.replace(/’/g, '\'')} catches ${pct(top.bands.u1200)} under 1200. Boards for each.`,
    canonical: absoluteUrl(TRAPS_FILE),
    jsonLd: [breadcrumbJsonLd(crumbs), itemListJsonLd({ name: 'Chess opening traps by how often they work', items: traps.map((t) => ({ name: t.name, url: absoluteUrl(`${TRAPS_FILE}#${t.slug}`) })) })].join('\n  '),
    extraCss: TRAPS_CSS,
    ogImage: socialImageUrl('chess-opening-traps'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'traps', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary trap-head" id="traps">
      <h1 class="page-title">Opening traps, and how often they work</h1>
      <p class="subtitle">I looked at ${games.toLocaleString('en-US')} games where somebody walked up to one of these, and counted how many fell in. Pick your rating.</p>
      <div class="switch switch--ratings switch--wide" role="group" aria-label="Your rating">${bands}</div>
      <ol class="trap-rank" id="trap-rank">${rankRows(traps, DEFAULT_BAND)}</ol>
      <div class="action-row"><a class="action-link action-link--primary" href="${TRAP_QUIZ_FILE}">Would you fall for them? Take the quiz</a></div>
    </section>
    ${traps.map(trapSection).join('\n    ')}
    <h2>Every trap at every rating</h2>
    <p>This is the share of players who make the losing move when they get the chance. A dash means I found fewer than ${MIN_GAMES} games.</p>
    ${tableHtml(traps)}
    ${freeHtml(free)}
    <h2>How I counted</h2>
    <p>The games are bullet, blitz, rapid and classical together, from <a href="https://database.lichess.org/" rel="noopener noreferrer">Lichess</a>. I count every game that reaches the position, whatever order the moves came in. The rating is the average of the two players. There&rsquo;s more on the <a href="methodology.html">methodology page</a>.</p>
    <p>The percentages have a margin of error, usually 1 to 5 points and wider for the rarer traps, so don&rsquo;t read much into small gaps.</p>
    <div class="action-row"><a class="action-link" href="${TRAP_QUIZ_FILE}">Take the trap quiz</a><a class="action-link" href="chess-opening-tier-list.html">See the tier list</a></div>
  </main>
  ${renderFooter(`Results counted from public <a href="https://database.lichess.org/" rel="noopener noreferrer">Lichess</a> games, last updated ${escapeHtml(dataDate)}. ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${jsonBlock('traps-data', trapsData(traps))}
  <script src="traps.js" defer></script>
</div>
</body>
</html>
`;
}

/** The quiz starts with traps most people know and saves the strangest for last. */
const QUIZ_ORDER = ['fried-liver', 'early-queen-fork', 'englund-gambit', 'greedy-pawn', 'trapped-knight', 'blackburne-shilling', 'petrov-copycat', 'scholars-mate', 'tennison-gambit', 'stafford-gambit', 'vienna-gambit', 'scotch-king-walk'];

function quizData(traps) {
  const place = (t) => (QUIZ_ORDER.includes(t.slug) ? QUIZ_ORDER.indexOf(t.slug) : QUIZ_ORDER.length);
  return [...traps].sort((a, b) => place(a) - place(b)).map((t) => {
    const game = new Chess(t.fen);
    const before = new Chess();
    t.moves.slice(0, -1).forEach((m) => before.move(m.san));
    const plies = t.moves.length;
    return {
      slug: t.slug,
      name: t.name,
      opening: t.opening,
      side: other(t.by),
      board: before.fen(),
      last: t.moves[plies - 1],
      line: movesText(t.moves.map((m) => m.san)),
      moves: Object.fromEntries(game.moves({ verbose: true }).map((m) => [m.from + m.to + (m.promotion || ''), m.san])),
      falls: [...fallingMoves(t, game)],
      punish: t.punish.map((m) => m.uci),
      punishText: movesText(t.punish.map((m) => m.san), plies),
      instead: movesText([t.insteadMoves[0].san], plies),
      insteadSan: t.insteadMoves[0].san,
      why: t.why,
      fix: t.fix,
      rates: Object.fromEntries([...RATING_BAND_KEYS.map((b) => [b, t.bands[b]]), ['all', t.all]].filter(([, at]) => at.enough).map(([b, at]) => [b, Math.round(at.pct)])),
    };
  });
}

function renderTrapQuizPage({ traps, nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Opening traps', href: TRAPS_FILE }, { label: 'Quiz', href: TRAP_QUIZ_FILE }];
  const data = quizData(traps);
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    ads: false,
    title: 'Chess Opening Trap Quiz: Would You Fall for It?',
    description: `${data.length} real opening traps, and it’s your move. See which ones catch you, and how many players at your rating fall for the same thing.`,
    canonical: absoluteUrl(TRAP_QUIZ_FILE),
    jsonLd: breadcrumbJsonLd(crumbs),
    extraCss: QUIZ_CSS,
    ogImage: socialImageUrl('chess-opening-trap-quiz'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'traps', { sheet: 'pink' })}
  <main id="main-content">
    <section class="sheet sheet--pink" id="quiz">
      <div class="quiz-top">
        <h1 class="page-title">Would you fall for it?</h1>
        <ol class="quiz-marks" id="quiz-marks" aria-label="Your answers">${'<li></li>'.repeat(data.length)}</ol>
      </div>
      <div id="quiz-play"><div class="quiz-position"><div class="quiz-board">${renderPositionDiagram(boardFromFen(traps.find((t) => t.slug === data[0].slug).fen), { flip: data[0].side === 'black', label: 'The first position' })}</div><div class="quiz-side"><h2 class="quiz-question">${data.length} traps, and it&rsquo;s your move</h2><p>Each position has a move that looks fine and walks into a trap. Play something else.</p><div class="quiz-after"></div></div></div></div>
      <noscript><p>You need JavaScript to play this. The <a href="${TRAPS_FILE}">list of traps</a> works without it.</p></noscript>
    </section>
    <h2>Where these come from</h2>
    <p>They&rsquo;re all traps people fall for on Lichess every day. After each one you&rsquo;ll see how many players at your rating got caught. The <a href="${TRAPS_FILE}">full list of traps</a> has a board and the way out for all of them.</p>
    <div class="action-row"><a class="action-link" href="${TRAPS_FILE}">See all the traps</a><a class="action-link" href="daily.html">Play the daily five</a></div>
  </main>
  ${renderFooter(`Results counted from public <a href="https://database.lichess.org/" rel="noopener noreferrer">Lichess</a> games, last updated ${escapeHtml(dataDate)}. ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${jsonBlock('quiz-data', data)}
  <script src="trap-quiz.js" defer></script>
</div>
</body>
</html>
`;
}

module.exports = { TRAPS_FILE, TRAP_QUIZ_FILE, renderTrapsPage, renderTrapQuizPage, movesText, fallSentence, quizData };
