'use strict';

/**
 * The homepage. Its first screen is the product working: pick a color and a
 * rating, and the openings re-rank beside a board that plays the one you
 * choose. The whole screen changes color with the side, canary for White and
 * pink for Black, like the carbon copies of a scoresheet.
 *
 * Everything is readable without JavaScript (White, 1600-1800). home.client.js
 * redraws the same markup from the JSON at the foot of the page.
 */

const { atBand, bandLabel, bandSlug } = require('./ratingBands');
const {
  escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderPageHead, HEADER_BAND_DEFAULT,
} = require('./render');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { renderLineDiagram } = require('./lineDiagram');
const { openingMarkSvg } = require('./openingMark');
const { RATING_BANDS } = require('./processRepertoire');
const { bestOpenings, buildWinRates, sanText } = require('./winRates');
const { dailySummary } = require('./dailyPuzzles');
const { dailyTeaser } = require('./dailyTeaser');
const { homeJsonLd } = require('./structuredData');
const { absoluteUrl } = require('./site');
const { SWITCH_CSS } = require('./ratingSwitch');

const BANDS = Object.keys(RATING_BANDS);

const HOME_CSS = `
.hero { transition: background-color 250ms ease, color 250ms ease; }
.hero-title.page-title { font-size: clamp(2.75rem, 1.6rem + 3.9vw, 4.75rem); line-height: 0.95; }
.hero-grid { display: grid; gap: var(--space-6); }
.hero-controls { display: none; flex-wrap: wrap; gap: var(--space-3) var(--space-4); margin: var(--space-6) 0 var(--space-4); }
.js .hero-controls { display: flex; }
${SWITCH_CSS}
.hero-list { list-style: none; margin: 0; padding: 0; border-top: 2px solid currentColor; }
main .hero-list li { max-width: none; border-bottom: 1px solid currentColor; }
.hero-row { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: var(--space-3); align-items: center; width: 100%; min-height: 52px; padding: 3px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; text-decoration: none; cursor: pointer; }
.hero-row .opening-mark { width: 44px; height: 44px; }
.hero-row .mk .mk-case { stroke-width: 8; }
.hero-row .mk circle.mk-case { stroke-width: 4; }
.hero-row .mk .mk-core { stroke-width: 4; }
.hero-row .mk .mk-line { stroke-width: 6.5; }
.hero-name { font: var(--weight-bold) condensed 1.5rem/1.05 var(--font-display); }
.hero-score { font: var(--weight-bold) condensed 1.5rem/1 var(--font-display); font-variant-numeric: tabular-nums; }
.hero-row:hover .hero-name { text-decoration: underline; text-decoration-thickness: 2px; }
.hero-row[aria-pressed="true"] { background: var(--on-sheet); color: var(--sheet); --mark-core: var(--sheet); box-shadow: -10px 0 0 var(--on-sheet), 10px 0 0 var(--on-sheet); }
.hero-row[aria-pressed="true"] .hero-name { text-decoration: none; }
.hero-board { max-width: 560px; width: 100%; }
.hero-caption { margin: var(--space-3) 0 0; }
.hero-caption strong { display: block; font: var(--weight-bold) condensed 1.75rem/1.1 var(--font-display); }
.hero-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-3); }
.home-split { display: grid; gap: var(--space-5) var(--space-7); align-items: end; margin-top: var(--space-8); }
.home-split h2, .home-openings h2, .home-ratings h2, .home-work h2 { font: var(--type-section-lead); font-size: clamp(2.25rem, 1.6rem + 2.6vw, 3.75rem); line-height: 0.98; margin: 0; }
.home-split .lookup-form { margin: 0; }
.home-daily { display: grid; grid-template-columns: minmax(0, 1fr); margin: var(--space-8) calc(50% - 50vw) 0; overflow-wrap: break-word; }
.home-daily-board { display: grid; justify-items: center; padding: var(--space-6) var(--gutter); background: var(--sheet-pink); color: var(--on-pink); }
.home-daily--white .home-daily-board { background: var(--sheet-canary); color: var(--on-canary); }
.home-daily-board .diagram { width: min(100%, 420px); }
.home-daily-text { padding: var(--space-6) var(--gutter); background: var(--color-ink-9); color: var(--color-ink-0); align-content: center; }
.home-daily h2 { font: var(--type-section-lead); font-size: clamp(2.25rem, 1.6rem + 2.6vw, 3.75rem); line-height: 0.98; margin: 0 0 var(--space-3); }
.home-daily .action-link--primary { margin-top: var(--space-3); background: var(--sheet-canary); border-color: var(--sheet-canary); color: var(--on-canary); }
@media (min-width: 800px) { .home-daily { grid-template-columns: repeat(2, minmax(0, 1fr)); } .home-daily-text { display: grid; justify-items: start; padding-left: var(--space-8); } }
.home-openings { margin-top: var(--space-8); }
/* Three or five to a row, so the last row of fifteen is always full. */
.poster { overflow-wrap: break-word; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: var(--space-5) calc(50% - 50vw) 0; }
.poster a > * { min-width: 0; max-width: 100%; }
.poster a { display: grid; grid-template-rows: auto 1fr; padding: clamp(0.875rem, 1.6vw, 1.75rem); color: var(--on-canary); background: var(--sheet-canary); text-decoration: none; }
.poster a.is-black { background: var(--sheet-pink); color: var(--on-pink); }
.poster a:hover { background: var(--color-ink-9); color: var(--color-ink-0); --mark-core: var(--color-ink-9); }
.poster b { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.375rem/1.05 var(--font-display); }
.poster span { font-size: var(--text-sm); }
@media (min-width: 900px) { .poster { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
@media (max-width: 599px) {
  .poster a { padding: var(--space-3) var(--space-2); }
  .poster b { font-size: 1.125rem; }
}
@media (max-width: 359px) { .poster b { font-size: 1rem; } }
.home-ratings { margin-top: var(--space-8); }
.home-work { margin-top: var(--space-8); }
@media (min-width: 720px) {
  .home-split { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
@media (min-width: 960px) {
  .hero-grid { grid-template-columns: minmax(0, 1.02fr) minmax(0, 1fr); gap: var(--space-6) var(--space-8); align-items: start; }
  .hero-text { grid-column: 1; }
  .hero-board { grid-column: 2; grid-row: 1; max-width: none; position: sticky; top: var(--space-5); }
}
`;

function scoreAt(entry, band) {
  const b = (entry.model.bands || []).find((x) => x.band === band);
  return b && b.enoughData && b.scoreForSide != null ? { score: b.scoreForSide, games: b.games } : null;
}

function ranked(entries, side, band) {
  return entries
    .filter((e) => e.openingConfig.side === side)
    .map((e) => ({ entry: e, at: scoreAt(e, band) }))
    .sort((a, b) => (b.at ? b.at.score : -1) - (a.at ? a.at.score : -1));
}

/** The numbers home.client.js re-ranks from. */
function homeData(entries) {
  return {
    bands: BANDS,
    openings: entries.map((e) => ({
      name: e.model.name,
      href: `${e.openingConfig.slug}.html`,
      side: e.openingConfig.side,
      line: e.openingConfig.line.map((p) => p.uci),
      san: sanText(e.openingConfig.line),
      bands: Object.fromEntries(BANDS.map((band) => [band, scoreAt(e, band)]).filter(([, at]) => at).map(([band, at]) => [band, [at.score, at.games]])),
    })),
  };
}

function heroHtml(entries, builderFile) {
  const head = renderPageHead({
    title: 'Build a chess repertoire from what wins at your rating',
    subtitle: 'The scores come from Lichess blitz games, split by rating. Pick yours and see which openings do best.',
  }).replace('class="page-title"', 'class="page-title hero-title"');
  const rows = ranked(entries, 'white', HEADER_BAND_DEFAULT);
  if (rows.length === 0) return `<section class="sheet sheet--canary hero">${head}</section>`;
  const first = rows[0];
  const list = rows.map(({ entry, at }) => `<li><a class="hero-row" href="${escapeHtml(entry.openingConfig.slug)}.html">${openingMarkSvg(entry.openingConfig.line)}<span class="hero-name">${displayName(entry.model.name)}</span><span class="hero-score">${at ? `${formatPct(at.score)}%` : 'too few games'}</span></a></li>`).join('');
  const bandButtons = BANDS.map((b) => `<button type="button" data-band="${escapeHtml(b)}" aria-pressed="${b === HEADER_BAND_DEFAULT}">${escapeHtml(bandLabel(b).replace('-', ' to '))}</button>`).join('');
  return `<section class="sheet sheet--canary hero" id="hero">
      <div class="hero-grid">
        <div class="hero-text">
          ${head}
          <div class="hero-controls">
            <div class="switch" role="group" aria-label="Your color"><button type="button" data-side="white" aria-pressed="true">White</button><button type="button" data-side="black" aria-pressed="false">Black</button></div>
            <div class="switch switch--ratings" role="group" aria-label="Your rating">${bandButtons}</div>
          </div>
          <ol class="hero-list" id="hero-list">${list}</ol>
          <p class="footnote">A win counts as 1 and a draw as half, so 50% is breaking even.</p>
          <div class="hero-actions"><a class="action-link action-link--primary" href="${escapeHtml(builderFile)}">Build your own repertoire</a><a class="action-link" href="openings.html">See every opening ranked</a></div>
        </div>
        <div class="hero-board">
          ${renderLineDiagram(first.entry.openingConfig.line, { id: 'hero-diagram', label: `${first.entry.model.name}: ${sanText(first.entry.openingConfig.line)}` })}
          <div class="hero-caption" id="hero-caption" aria-live="polite">
            <strong>${displayName(first.entry.model.name)}</strong>
            ${escapeHtml(sanText(first.entry.openingConfig.line))}
          </div>
          <div class="hero-actions">
            <a class="action-link" id="hero-open" href="${escapeHtml(first.entry.openingConfig.slug)}.html">See its numbers</a>
            <button type="button" class="action-link" id="hero-play" hidden>Play the moves</button>
          </div>
        </div>
      </div>
    </section>`;
}

function reportHtml(reportFile) {
  return `<section class="home-split">
      <div>
        <h2>What openings do you play?</h2>
        <p>Type in your Lichess name. I&rsquo;ll count your last 300 games and show what you play, what you keep running into and what to practice first. It&rsquo;s free and you don&rsquo;t need an account here.</p>
      </div>
      <form class="lookup-form" action="${escapeHtml(reportFile)}" method="get">
        <label for="home-username">Your Lichess username</label>
        <div class="lookup-row">
          <input type="text" id="home-username" name="username" placeholder="e.g. DrNykterstein" autocomplete="off" maxlength="30" pattern="[\\w-]{2,30}" required>
          <button type="submit">Check my openings</button>
        </div>
      </form>
    </section>`;
}

/** Today's first position, loaded by home.client.js; the build puts day one's there so there's always a board. */
function dailyHtml() {
  const { totalDays, first } = dailySummary();
  const { svg, text } = dailyTeaser(first);
  return `<section class="home-daily home-daily--${first.side}" id="home-daily" data-days="${totalDays}" aria-labelledby="daily-heading">
      <a class="home-daily-board" href="daily.html" tabindex="-1" aria-hidden="true">${svg}</a>
      <div class="home-daily-text"><h2 id="daily-heading">Find the best move</h2><p id="home-daily-now">${text}</p><p>You get five positions a day, from easy to hard, and everyone gets the same five.</p>
        <a class="action-link action-link--primary" id="home-daily-go" href="daily.html">Play today&rsquo;s five</a></div>
    </section>`;
}

function posterHtml(entries) {
  if (entries.length === 0) return '';
  const cells = [...entries].sort((a, b) => Number(a.openingConfig.side === 'black') - Number(b.openingConfig.side === 'black')).map((e) => {
    const black = e.openingConfig.side === 'black';
    const at = scoreAt(e, HEADER_BAND_DEFAULT);
    return `<a${black ? ' class="is-black"' : ''} href="${escapeHtml(e.openingConfig.slug)}.html">${openingMarkSvg(e.openingConfig.line, { flip: black })}<span><b>${displayName(e.model.name)}</b>${at ? `${formatPct(at.score)}% for ${sideName(e.openingConfig.side)}` : `For ${sideName(e.openingConfig.side)}`}</span></a>`;
  }).join('');
  return `<section class="home-openings">
      <h2>The ${entries.length} main openings</h2>
      <p>Each drawing shows the opening&rsquo;s first moves, with White&rsquo;s as open lines and Black&rsquo;s as solid ones. Yellow is for White and pink is for Black. There&rsquo;s also a <a href="openings.html">longer list ranked by win rate</a>.</p>
      <div class="poster">${cells}</div>
    </section>`;
}

/** The best ones come from bestOpenings(), the same as on every other page. */
function ratingsHtml(winRates, repertoireHref) {
  const cols = BANDS.map((band) => {
    const best = (side) => {
      const { best: top } = bestOpenings(winRates, band, side);
      return top
        ? `<a href="${escapeHtml(top.href)}">${displayName(top.name)}</a>, ${formatPct(top.bands[band].score)}%`
        : 'Not enough games yet';
    };
    const slug = bandSlug(band);
    return `<div><h3>${escapeHtml(bandLabel(band))}</h3>
          <p><b>Best for White</b>${best('white')}</p>
          <p><b>Best for Black</b>${best('black')}</p>
          <p><a href="best-white-openings-${slug}.html">White ${escapeHtml(atBand(band))}</a><br><a href="best-black-openings-${slug}.html">Black ${escapeHtml(atBand(band))}</a><br><a href="${escapeHtml(repertoireHref(band, 'white'))}">Every move they play</a></p></div>`;
  }).join('\n        ');
  return `<section class="home-ratings" id="rating-band">
      <h2>The best openings change with your rating</h2>
      <p>These are the best scores among the openings people play a lot. Some rarer ones score higher, and they&rsquo;re in <a href="openings.html">the full ranking</a>.</p>
      <div class="rating-grid">
        ${cols}
      </div>
    </section>`;
}

function workHtml(drillFile, builderFile) {
  const items = [
    ...(drillFile ? [[drillFile, 'Practice an opening', 'You get a position, you play the move. The ones you get wrong come back later.']] : []),
    [builderFile, 'Build your repertoire', 'Pick your moves on the board with the scores next to them, then export them as a PGN.'],
    ['chess-opening-trap-quiz.html', 'Try the trap quiz', 'Twelve famous opening traps. See which ones you&rsquo;d fall for.'],
    ['chess-opening-tier-list.html', 'Check the tier list', 'Every opening in a tier from S to D, for each rating.'],
    ['compare-openings.html', 'Compare two openings', 'Any two openings side by side, at any rating.'],
  ];
  return `<section class="home-work">
      <h2>Other things to try</h2>
      <ul class="work-list">${items.map(([href, name, text]) => `<li><a href="${escapeHtml(href)}"><b>${name}</b><span>${text}</span></a></li>`).join('')}</ul>
    </section>`;
}

function renderHomePage({ entries = [], winRates = buildWinRates({ entries }), drillFile = null, nav, legalLinks, reportFile, builderFile, repertoireHref }) {
  const description = 'Build a chess opening repertoire from what players at your rating play. Win rates from Lichess games, from under 1200 to 2000+. Free to use.';
  const sections = [
    heroHtml(entries, builderFile),
    reportHtml(reportFile),
    dailyHtml(),
    posterHtml(entries),
    entries.length > 0 ? ratingsHtml(winRates, repertoireHref) : '',
    workHtml(drillFile, builderFile),
  ].filter(Boolean).join('\n\n    ');
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    // Leads with the words visitors search for ("chess repertoire builder").
    // No " | Repertoire Builder" suffix here: the name is already in it.
    title: 'Chess Repertoire Builder: Openings by Rating and Win Rate',
    description,
    canonical: absoluteUrl(''),
    jsonLd: homeJsonLd({ url: absoluteUrl(''), description }),
    feedUrl: absoluteUrl('feed.xml'),
    extraCss: HOME_CSS,
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'home', { sheet: 'canary' })}
  <main id="main-content">
    ${sections}
  </main>
  ${renderFooter(`Data source: <a href="https://lichess.org/api" rel="noopener noreferrer">lichess.org/api</a>. ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${entries.length > 0 ? `<script type="application/json" id="home-data">${JSON.stringify(homeData(entries)).replace(/</g, '\\u003c')}</script>
  <script src="home.js" defer></script>` : '<!-- no opening data in this build -->'}
</div>
</body>
</html>
`;
}

module.exports = { HOME_CSS, homeData, renderHomePage };
