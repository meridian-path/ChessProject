'use strict';

const { renderDocumentHead, renderHeader, renderFooter } = require('./render');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { breadcrumbJsonLd } = require('./structuredData');
const { socialImageUrl } = require('./socialImages');

const DAILY_FILE = 'daily.html';
const DAILY_DATA_FILE = 'data/daily.json';

const DAILY_CSS = `
.daily-top { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-6); align-items: end; justify-content: space-between; }
.daily-marks { display: flex; gap: 6px; list-style: none; margin: 0; padding: 0; }
.daily-marks li { width: 30px; height: 30px; border: 2px solid currentColor; }
.daily-marks li.is-right { background: currentColor; }
.daily-marks li.is-wrong { background: linear-gradient(to top right, transparent 46%, currentColor 46%, currentColor 54%, transparent 54%); }
.daily-marks li.is-now { box-shadow: 0 6px 0 -3px currentColor; }
.daily-question { margin: var(--space-5) 0 var(--space-4); font: var(--type-section-lead); font-size: clamp(1.75rem, 1.3rem + 2vw, 3rem); line-height: 1; }
.daily-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); overflow-wrap: break-word; gap: clamp(0.75rem, 4vw, 3.5rem); align-items: start; max-width: 860px; }
.daily-option { display: block; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.daily-option:disabled { cursor: default; opacity: 1; }
.daily-option .diagram { outline: 0 solid var(--on-sheet); }
.daily-option:not(:disabled):hover .diagram, .daily-option:focus-visible .diagram { outline-width: 5px; }
.daily-option b { display: block; margin-top: var(--space-3); font: var(--weight-bold) condensed clamp(1.375rem, 1rem + 1.8vw, 2.25rem)/1.05 var(--font-display); }
.daily-option .daily-line { display: block; font-size: var(--text-sm); }
.daily-option .daily-number { display: block; min-height: 1em; font: var(--weight-bold) condensed clamp(2.5rem, 1.6rem + 4vw, 5rem)/1 var(--font-display); font-variant-numeric: tabular-nums; }
.daily-option:not(:disabled) .daily-number { opacity: 0.6; }
.daily-option.is-lower { opacity: 0.55; }
.daily-after { min-height: 7.5rem; margin-top: var(--space-4); }
.daily-after p { margin: 0 0 var(--space-3); }
.daily-result { font: var(--weight-bold) condensed clamp(5rem, 3rem + 12vw, 13rem)/0.85 var(--font-display); margin: var(--space-5) 0; }
.daily-review { list-style: none; margin: var(--space-5) 0 0; padding: 0; border-top: 2px solid currentColor; }
main .daily-review li { max-width: none; display: flex; flex-wrap: wrap; gap: 0 var(--space-4); justify-content: space-between; padding: var(--space-3) 0; border-bottom: 1px solid currentColor; }
`;

function renderDailyPage({ nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'The daily five', href: DAILY_FILE }];
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: 'Daily Chess Opening Quiz: Which One Scores Higher?',
    description: 'Five questions a day about which chess openings and moves win more often. Everyone gets the same five, and the answers come from Lichess games.',
    canonical: absoluteUrl(DAILY_FILE),
    jsonLd: breadcrumbJsonLd(crumbs),
    extraCss: DAILY_CSS,
    ogImage: socialImageUrl('daily'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'daily', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary" id="daily" data-src="/${DAILY_DATA_FILE}">
      <div class="daily-top">
        <h1 class="page-title">The daily five</h1>
        <ol class="daily-marks" id="daily-marks" aria-label="Your answers"></ol>
      </div>
      <div id="daily-play"><p class="subtitle">Which of these two scores higher? You get five questions, and there are new ones tomorrow.</p></div>
      <noscript><p>The quiz needs JavaScript. The answers are all in the <a href="openings.html">ranked list of openings</a>.</p></noscript>
    </section>

    <h2>How it works</h2>
    <p>Each question shows two openings, or two moves in the same position. You pick the one that scores higher for the side playing it, with a win counting as 1 and a draw as half.</p>
    <p>The answers come from Lichess blitz games at the rating shown. If two moves score too close to call, they don&rsquo;t get used as a question.</p>
    <p>Everyone gets the same five on the same day, so you can compare with a friend. Your streak is only saved in this browser, which means clearing your browser data resets it.</p>
    <div class="action-row"><a class="action-link" href="chess-opening-tier-list.html">Study the tier list</a><a class="action-link" href="openings.html">See every opening ranked</a></div>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  <script src="daily.js" defer></script>
</div>
</body>
</html>
`;
}

module.exports = { DAILY_FILE, DAILY_DATA_FILE, DAILY_CSS, renderDailyPage };
