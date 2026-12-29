'use strict';

const { renderDocumentHead, renderHeader, renderFooter } = require('./render');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { absoluteUrl } = require('./site');
const { renderPositionDiagram } = require('./lineDiagram');
const { MOVE_BOARD_CSS } = require('./moveBoardCss');
const { QUESTIONS_PER_DAY } = require('./daily');
const { breadcrumbJsonLd } = require('./structuredData');
const { socialImageUrl } = require('./socialImages');

const DAILY_FILE = 'daily.html';
const DAILY_CSS = `
${MOVE_BOARD_CSS}.daily-top { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-6); align-items: end; justify-content: space-between; }
.daily-status { display: grid; gap: var(--space-2); }
.daily-status p { margin: 0; font-weight: var(--weight-medium); }
@media (min-width: 800px) { .daily-status { justify-items: end; } }
.daily-days { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: var(--space-2); list-style: none; margin: var(--space-4) 0 0; padding: 0; }
main .daily-days li { max-width: none; margin: 0; }
.daily-days button { width: 100%; min-height: 64px; padding: var(--space-2); border: 1.5px solid currentColor; border-radius: 0; background: none; color: inherit; font: var(--type-compact); text-align: left; cursor: pointer; }
.daily-days button:hover { box-shadow: inset 0 0 0 1.5px currentColor; }
.daily-days button.is-played { background: var(--sheet-canary); color: var(--on-canary); }
.daily-days b { display: block; font: var(--weight-bold) condensed 1.5rem/1 var(--font-display); }
.daily-marks { display: flex; gap: 6px; list-style: none; margin: 0; padding: 0; }
.daily-marks li { width: 30px; height: 30px; border: 2px solid currentColor; }
.daily-marks li.is-right { background: currentColor; }
.daily-marks li.is-wrong { background: linear-gradient(to top right, transparent 46%, currentColor 46%, currentColor 54%, transparent 54%); }
.daily-marks li.is-now { box-shadow: 0 6px 0 -3px currentColor; }
.daily-position { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-5) var(--space-8); margin-top: var(--space-5); align-items: start; }
.daily-board { width: 100%; max-width: 560px; aspect-ratio: 1; }
.daily-question { margin: 0 0 var(--space-3); font: var(--type-section-lead); font-size: clamp(1.75rem, 1.3rem + 2vw, 3rem); line-height: 1; }
@media (min-width: 800px) { .daily-position { grid-template-columns: minmax(0, 560px) minmax(0, 1fr); } }
@media (max-width: 799px) { .daily-position { gap: var(--space-3); } .daily-side { display: contents; } .daily-question, .daily-side > p { order: -1; margin-bottom: 0; } }
.daily-verdict { display: block; font: var(--weight-bold) condensed clamp(2.25rem, 1.6rem + 2vw, 3.5rem)/1 var(--font-display); margin-bottom: var(--space-2); }
.daily-line { font-weight: var(--weight-bold); }
.daily-source { font-size: var(--text-sm); }
.daily-after { min-height: 9rem; }
.daily-after .action-row { margin: var(--space-4) 0; }
.daily-after p { margin: 0 0 var(--space-3); }
.daily-result { font: var(--weight-bold) condensed clamp(5rem, 3rem + 12vw, 13rem)/0.85 var(--font-display); margin: var(--space-5) 0; }
.daily-review { list-style: none; margin: var(--space-5) 0 0; padding: 0; border-top: 2px solid currentColor; }
main .daily-review li { max-width: none; display: flex; flex-wrap: wrap; gap: 0 var(--space-4); justify-content: space-between; padding: var(--space-3) 0; border-bottom: 1px solid currentColor; }
.daily-again { border: 0; padding: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; min-height: 0; }
`;

/** What's on the page before a position loads has the same shape as one, so nothing jumps when it arrives. */
function renderDailyPage({ nav, legalLinks, totalDays }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'The daily five', href: DAILY_FILE }];
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    ads: false,
    title: 'Daily Chess Puzzles: Find the Best Move in the Opening',
    description: 'Five chess positions a day from real opening games, easy to hard. Play the best move on the board. Everyone gets the same five, and it’s free.',
    canonical: absoluteUrl(DAILY_FILE),
    jsonLd: breadcrumbJsonLd(crumbs),
    extraCss: DAILY_CSS,
    ogImage: socialImageUrl('daily'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'daily', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary" id="daily" data-days="${totalDays}">
      <div class="daily-top">
        <h1 class="page-title">The daily five</h1>
        <div class="daily-status"><p id="daily-note" hidden></p><ol class="daily-marks" id="daily-marks" aria-label="Your answers">${'<li></li>'.repeat(QUESTIONS_PER_DAY)}</ol></div>
      </div>
      <div id="daily-play"><div class="daily-position"><div class="daily-board">${renderPositionDiagram({}, { label: 'An empty board' })}</div><div class="daily-side"><h2 class="daily-question">Five positions. What&rsquo;s the best move?</h2><p>They go from easy to hard.</p><div class="daily-after"><p>Click a piece to see where it can go, or drag it. You get one try.</p></div></div></div></div>
      <noscript><p>You need JavaScript to play these. The <a href="openings.html">ranked list of openings</a> works without it.</p></noscript>
    </section>

    <section id="daily-older" hidden>
      <h2>The days before</h2>
      <p>You can still play any day you missed. They don&rsquo;t change your streak.</p>
      <ol class="daily-days" id="daily-days"></ol>
    </section>

    <h2>How it works</h2>
    <p>Each position comes from a real game that started with an opening on this site. You get one try to find the best move. Then you can play through what comes next and see why it works.</p>
    <p>The first one is easy and the fifth is hard. The positions and answers come from the <a href="https://database.lichess.org/#puzzles" rel="noopener noreferrer">Lichess puzzle database</a>, where a computer checked every answer. If there&rsquo;s more than one way to checkmate, they all count.</p>
    <p>Everyone gets the same five on the same day, so you can compare with a friend. Your streak goes up on every day you play, and you can miss up to two days in a row without losing it.</p>
    <p>It&rsquo;s saved in this browser and nowhere else. Clearing your browser data resets it, and Safari can clear it by itself if you don&rsquo;t come back for a week or so. You can <a href="keep.html">keep a copy</a>.</p>
    <div class="action-row"><a class="action-link" href="drill.html">Practice an opening</a><a class="action-link" href="chess-opening-trap-quiz.html">Try the trap quiz</a><a class="action-link" href="chess-opening-tier-list.html">See the tier list</a></div>
  </main>
  ${renderFooter(`Positions from the <a href="https://database.lichess.org/#puzzles" rel="noopener noreferrer">Lichess puzzle database</a>. ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  <script src="daily.js" defer></script>
</div>
</body>
</html>
`;
}

module.exports = { DAILY_FILE, DAILY_CSS, renderDailyPage };
