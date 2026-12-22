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
const { sanText, scoreHalfWidth } = require('./winRates');
const { clearlyDifferent } = require('./daily');
const { homeJsonLd } = require('./structuredData');
const { absoluteUrl } = require('./site');
const { PRICE_USD, packsIndexFilename } = require('./renderPackPages');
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
.versus { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); overflow-wrap: break-word; margin: var(--space-8) calc(50% - 50vw) 0; }
.versus h2 { font: var(--type-section-lead); font-size: clamp(2.25rem, 1.6rem + 2.6vw, 3.75rem); line-height: 0.98; margin: 0 0 var(--space-3); }
.versus-half { background: var(--sheet-pink); color: var(--on-pink); padding: var(--space-6) var(--space-3); display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; align-content: center; text-align: center; }
.versus--white .versus-half { background: var(--sheet-canary); color: var(--on-canary); }
.versus-half + .versus-half { border-left: 2px solid currentColor; }
.versus-half .opening-mark { width: min(100%, 260px); }
.versus-half b { max-width: 100%; font: var(--weight-bold) condensed clamp(1.375rem, 1rem + 2vw, 2.25rem)/1.05 var(--font-display); }
.versus-foot { grid-column: 1 / -1; background: var(--color-ink-9); color: var(--color-ink-0); padding: var(--space-6) calc(50vw - min(50vw - var(--gutter), var(--width-page) / 2)); display: flex; flex-wrap: wrap; gap: var(--space-4) var(--space-7); align-items: center; justify-content: space-between; }
.versus-foot p { margin: 0; }
.versus-foot .action-link--primary { background: var(--sheet-canary); border-color: var(--sheet-canary); color: var(--on-canary); }
.home-openings { margin-top: var(--space-8); }
.poster { overflow-wrap: break-word; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr)); margin: var(--space-5) calc(50% - 50vw) 0; }
.poster a > * { min-width: 0; max-width: 100%; }
@media (min-width: 900px) { .poster { grid-template-columns: repeat(6, 1fr); } }
.poster a { display: grid; grid-template-rows: auto 1fr; padding: clamp(0.875rem, 1.6vw, 1.75rem); color: var(--on-canary); background: var(--sheet-canary); text-decoration: none; }
.poster a.is-black { background: var(--sheet-pink); color: var(--on-pink); }
.poster a:hover { background: var(--color-ink-9); color: var(--color-ink-0); --mark-core: var(--color-ink-9); }
.poster b { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.375rem/1.05 var(--font-display); }
.poster span { font-size: var(--text-sm); }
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

function heroHtml(entries, returnPrompt) {
  const head = renderPageHead({
    title: 'Build a chess repertoire from what wins at your rating',
    subtitle: 'Every opening here is scored on real Lichess games between players like you. Pick your color and rating to see what works.',
  }).replace('class="page-title"', 'class="page-title hero-title"');
  const rows = ranked(entries, 'white', HEADER_BAND_DEFAULT);
  if (rows.length === 0) return `<section class="sheet sheet--canary hero">${head}${returnPrompt}</section>`;
  const first = rows[0];
  const list = rows.map(({ entry, at }) => `<li><a class="hero-row" href="${escapeHtml(entry.openingConfig.slug)}.html">${openingMarkSvg(entry.openingConfig.line)}<span class="hero-name">${displayName(entry.model.name)}</span><span class="hero-score">${at ? `${formatPct(at.score)}%` : 'too few games'}</span></a></li>`).join('');
  const bandButtons = BANDS.map((b) => `<button type="button" data-band="${escapeHtml(b)}" aria-pressed="${b === HEADER_BAND_DEFAULT}">${escapeHtml(bandLabel(b).replace('-', ' to '))}</button>`).join('');
  return `<section class="sheet sheet--canary hero" id="hero">
      <div class="hero-grid">
        <div class="hero-text">
          ${head}${returnPrompt}
          <div class="hero-controls">
            <div class="switch" role="group" aria-label="Your color"><button type="button" data-side="white" aria-pressed="true">White</button><button type="button" data-side="black" aria-pressed="false">Black</button></div>
            <div class="switch switch--ratings" role="group" aria-label="Your rating">${bandButtons}</div>
          </div>
          <ol class="hero-list" id="hero-list">${list}</ol>
          <p class="footnote">Score counts a win as 1 and a draw as half. Above 50% means you take more points than you give.</p>
        </div>
        <div class="hero-board">
          ${renderLineDiagram(first.entry.openingConfig.line, { id: 'hero-diagram', label: `${first.entry.model.name}: ${sanText(first.entry.openingConfig.line)}` })}
          <div class="hero-caption" id="hero-caption" aria-live="polite">
            <strong>${displayName(first.entry.model.name)}</strong>
            ${escapeHtml(sanText(first.entry.openingConfig.line))}
          </div>
          <div class="hero-actions">
            <a class="action-link action-link--primary" id="hero-open" href="${escapeHtml(first.entry.openingConfig.slug)}.html">See its numbers</a>
            <button type="button" class="action-link" id="hero-play" hidden>Play the moves</button>
          </div>
        </div>
      </div>
    </section>`;
}

function reportHtml(reportFile) {
  return `<section class="home-split">
      <div>
        <h2>Find the opening moves that cost you points</h2>
        <p>We read your recent Lichess games in your browser and list the moves worth fixing first. Free, no signup.</p>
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

/** The closest two openings of one color at one rating whose gap is still bigger than chance, or null. */
function closestClearPair(entries, side, band) {
  const rows = ranked(entries, side, band).filter((r) => r.at).map(({ entry }) => {
    const b = entry.model.bands.find((x) => x.band === band);
    const win = side === 'white' ? b.whitePct : b.blackPct;
    return { entry, score: b.scoreForSide, half: scoreHalfWidth(win, b.drawPct, b.games) };
  });
  const pairs = rows.flatMap((a, i) => rows.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => clearlyDifferent(a, b));
  if (pairs.length === 0) return null;
  const [closest] = pairs.sort((x, y) => (x[0].score - x[1].score) - (y[0].score - y[1].score));
  // By name, so the order on the page doesn't give the answer away.
  return { side, band, pair: closest.map((r) => r.entry).sort((a, b) => a.model.name.localeCompare(b.model.name)) };
}

/**
 * The teaser has to have an answer, so it asks about the first rating where
 * two openings really differ. Black first, because the list at the top of the
 * page already shows White's scores; White at the default rating comes last.
 */
function teaser(entries) {
  const others = Object.keys(RATING_BANDS).filter((band) => band !== HEADER_BAND_DEFAULT);
  const order = [...[HEADER_BAND_DEFAULT, ...others].map((band) => ['black', band]), ...[...others, HEADER_BAND_DEFAULT].map((band) => ['white', band])];
  for (const [side, band] of order) {
    const found = closestClearPair(entries, side, band);
    if (found) return found;
  }
  return null;
}

function dailyHtml(entries) {
  const found = teaser(entries);
  if (!found) return '';
  const { side, band, pair } = found;
  const half = (e) => `<div class="versus-half">${openingMarkSvg(e.openingConfig.line, { flip: side === 'black' })}<b>${displayName(e.model.name)}</b></div>`;
  return `<section class="versus versus--${side}" aria-labelledby="daily-heading">
      ${half(pair[0])}
      ${half(pair[1])}
      <div class="versus-foot"><div><h2 id="daily-heading">Which one scores higher ${atBand(band)}?</h2><p>Five questions like this every day, the same five for everyone.</p></div>
        <a class="action-link action-link--primary" href="daily.html">Play today&rsquo;s five</a></div>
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
      <h2>Every opening, drawn by its own moves</h2>
      <p>Open lines are White&rsquo;s moves, solid lines are Black&rsquo;s. Yellow openings are for White, pink for Black, each seen from its own side of the board. <a href="openings.html">All openings ranked by win rate &rarr;</a></p>
      <div class="poster">${cells}</div>
    </section>`;
}

function ratingsHtml(entries, repertoireHref) {
  const cols = BANDS.map((band) => {
    const best = (side) => {
      const top = ranked(entries, side, band)[0];
      return top && top.at
        ? `<a href="${escapeHtml(top.entry.openingConfig.slug)}.html">${displayName(top.entry.model.name)}</a>, ${formatPct(top.at.score)}%`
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
      <p>These are the best of the ${entries.length} main openings above. Rarer ones sometimes score higher: see <a href="openings.html">the full ranking</a>.</p>
      <div class="rating-grid">
        ${cols}
      </div>
    </section>`;
}

function workHtml(drillFile, builderFile) {
  const items = [
    ...(drillFile ? [[drillFile, 'Practice an opening', 'Play it from the board, one position at a time. The ones you miss come back for review.']] : []),
    [builderFile, 'Build your repertoire', 'Choose your moves, see how each one scores at your rating, and export it as a PGN.'],
    ['chess-opening-tier-list.html', 'Check the tier list', 'Every opening from S to D, ranked by results and nothing else.'],
    ['compare-openings.html', 'Compare two openings', 'Put any two side by side at any rating.'],
    [packsIndexFilename(), 'Get it printed', `A finished repertoire for your rating with a study guide and practice file, $${PRICE_USD}.`],
  ];
  return `<section class="home-work">
      <h2>Then put it to work</h2>
      <ul class="work-list">${items.map(([href, name, text]) => `<li><a href="${escapeHtml(href)}"><b>${name}</b><span>${text}</span></a></li>`).join('')}</ul>
    </section>`;
}

function renderHomePage({ entries = [], drillFile = null, returnPrompt = '', nav, legalLinks, reportFile, builderFile, repertoireHref }) {
  const description = 'Build a chess opening repertoire from what players at your rating actually play. Real win rates from Lichess games, from under 1200 to 2000+. Free.';
  const sections = [
    heroHtml(entries, returnPrompt),
    reportHtml(reportFile),
    dailyHtml(entries),
    posterHtml(entries),
    entries.length > 0 ? ratingsHtml(entries, repertoireHref) : '',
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
