'use strict';

/**
 * The tier list. White's openings are on the left, Black's on the right and
 * the tier letters run down the middle. The page ships with one rating laid
 * out; tiers.client.js moves the same tiles between tiers for the others and
 * opens each one in a panel. Without scripts every tile is a plain link, and
 * the table further down has every tier at every rating.
 */

const { atBand, bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb, HEADER_BAND_DEFAULT } = require('./render');
const { START_BOARD, applyUciMoves } = require('./chessPosition');
const { diagramPieces, diagramLines, renderLineDiagram } = require('./lineDiagram');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { MATCHUPS, matchupFile } = require('./matchups');
const { breadcrumbJsonLd, itemListJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { BANDS, PRIOR_GAMES, TIERS, tierList, bestOpenings, tierFor, sanText, withThe } = require('./winRates');
const { SWITCH_CSS } = require('./ratingSwitch');
const { FAMILY_STRATEGY } = require('./ecoFamilyStrategy');
const { OPENINGS } = require('./openings');
const { OPENING_VIDEOS } = require('./openingVideos');
const { VIDEO_CSS } = require('./videoLesson');
const { socialImageUrl } = require('./socialImages');

const TIER_LIST_FILE = 'chess-opening-tier-list.html';
const TIER_MAKER_FILE = 'chess-opening-tier-list-maker.html';
const SIDES = ['white', 'black'];

const TIER_CSS = `
${SWITCH_CSS}${VIDEO_CSS}.tl-head .subtitle { margin-bottom: 0; }
.tl-controls { --sheet: var(--color-bg); --on-sheet: var(--color-text); display: flex; flex-wrap: wrap; gap: var(--space-3); margin: var(--space-5) 0 var(--space-6); }
.tl-hint { margin: 0 0 var(--space-4); }
.tl-controls + .tl-hint { margin-top: calc(-1 * var(--space-3)); }
html:not(.js) :is(.tl-controls, .tl-hint) { display: none; }
.tl { --rail: clamp(2.75rem, 11vw, 6rem); margin-inline: calc(50% - 50vw); overflow: hidden; }
.tl-row { display: grid; grid-template-columns: var(--rail) minmax(0, 1fr); }
.tl-letter { grid-row: 1 / span 2; margin: 0; padding: var(--space-4) 0; background: var(--color-ink-9); color: var(--color-ink-0); border-bottom: 2px solid var(--color-ink-7); font: var(--weight-bold) condensed clamp(2.75rem, 9vw, 5.5rem)/0.9 var(--font-display); text-align: center; }
.tl-row:last-child .tl-letter { border-bottom: 0; }
.tl-heads .tl-letter { padding: 0; }
.tl-side { min-width: 0; padding: var(--space-4) var(--gutter) var(--space-5) var(--space-3); background: var(--sheet-canary); color: var(--on-canary); border-bottom: 2px solid currentColor; }
.tl-side--black { background: var(--sheet-pink); color: var(--on-pink); }
.tl-heads .tl-side { padding-block: var(--space-4) var(--space-3); }
.tl-heads h2 { margin: 0; font: var(--type-section-lead); font-size: clamp(1.75rem, 1.4rem + 1.4vw, 2.75rem); line-height: 1; }
.tl-heads h2 span { display: block; margin-top: var(--space-1); font: var(--weight-regular) var(--text-sm)/1.3 var(--font-sans); }
.tl-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(30%, 104px), 1fr)); gap: var(--space-4) var(--space-3); margin: 0; padding: 0; list-style: none; }
.tl-tiles:empty::after { content: "None at this rating"; grid-column: 1 / -1; font-size: var(--text-sm); }
.tl-tiles li { min-width: 0; margin: 0; }
.tl-tile { display: block; color: inherit; text-decoration: none; overflow-wrap: break-word; }
.tl-side a.tl-tile { color: inherit; }
.tl-tile .diagram { transition: transform 160ms cubic-bezier(0.2, 0.7, 0.2, 1); }
.tl-tile .diagram-lines path { stroke-width: 11; }
.tl-tile:hover .diagram { transform: translateY(-4px); }
.tl-tile:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.tl-tile b { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.1875rem/1.05 var(--font-display); }
/* The top tier gets the biggest boards. */
[data-tier="S"] .tl-tiles { grid-template-columns: repeat(auto-fill, minmax(min(46%, 140px), 1fr)); }
[data-tier="S"] .tl-tile b { font-size: 1.625rem; }
[data-tier="S"] .tl-tile span { font-size: var(--text-base); }
[data-tier="S"] .tl-tile .diagram-lines path { stroke-width: 9; }
.tl-tile span { font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
@media (max-width: 899px) {
  .js .tl[data-show="white"] .tl-side--black, .js .tl[data-show="black"] .tl-side--white { display: none; }
}
@media (min-width: 900px) {
  .js .tl-color { display: none; }
  .tl-row { grid-template-columns: minmax(0, 1fr) var(--rail) minmax(0, 1fr); }
  .tl-letter { grid-row: 1; grid-column: 2; }
  .tl-side { padding-inline: max(var(--gutter), calc(50vw - 680px)) var(--space-5); }
  .tl-side--black { padding-inline: var(--space-5) max(var(--gutter), calc(50vw - 680px)); }
  .tl-side--white { grid-row: 1; grid-column: 1; }
  .tl-side--black { grid-row: 1; grid-column: 3; }
  /* Both colors read outward from the letter, best opening first. */
  .tl-side--white .tl-tiles { direction: rtl; }
  .tl-side--white .tl-tiles li { direction: ltr; }
  .tl-heads .tl-side--white { text-align: right; }
  .tl-tiles { grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); }
  [data-tier="S"] .tl-tiles { grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); }
}
.tl-dialog { width: min(100vw, 980px); max-width: none; max-height: 100dvh; padding: 0; border: 0; background: var(--sheet); color: var(--on-sheet); overflow: auto; overscroll-behavior: contain; }
.tl-dialog::backdrop { background: rgb(20 19 16 / 0.72); }
.tl-dialog[data-side="white"] { --sheet: var(--sheet-canary); --on-sheet: var(--on-canary); }
.tl-dialog[data-side="black"] { --sheet: var(--sheet-pink); --on-sheet: var(--on-pink); }
.tl-bar { position: sticky; top: 0; z-index: 1; display: flex; background: var(--color-ink-9); color: var(--color-ink-0); }
.tl-bar button { min-height: 48px; padding: 0 var(--space-4); border: 0; background: none; color: inherit; font: var(--weight-medium) var(--text-sm)/1 var(--font-sans); cursor: pointer; }
.tl-bar button:hover { text-decoration: underline; text-underline-offset: 0.3em; }
.tl-bar button:last-child { margin-left: auto; }
.tl-card { display: grid; gap: var(--space-5) var(--space-6); padding: var(--space-5) var(--gutter) var(--space-6); }
.tl-card h2 { margin: 0; font: var(--type-section-lead); font-size: clamp(2rem, 1.6rem + 2vw, 3.25rem); line-height: 0.98; }
.tl-card p { margin: var(--space-3) 0 0; }
.tl-board { width: min(100%, 340px); }
.tl-board .action-link { margin-top: var(--space-3); }
.tl-ladder { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); margin: var(--space-4) 0 0; padding: 0; list-style: none; border: 1.5px solid currentColor; }
.tl-ladder li { margin: 0; padding: var(--space-2) 2px; text-align: center; font-size: var(--text-xs); line-height: 1.3; border-left: 1.5px solid; }
.tl-ladder li:first-child { border-left: 0; }
.tl-ladder b { display: block; font: var(--weight-bold) condensed 1.875rem/1 var(--font-display); }
.tl-ladder .is-on { background: var(--on-sheet); color: var(--sheet); border-color: var(--on-sheet); }
.tl-card .video { margin-top: var(--space-5); }
.tl-card .video-credit { margin-top: var(--space-2); }
.tl-card a:not(.action-link, .video-play) { color: inherit; }
@media (min-width: 760px) {
  .tl-dialog { max-height: min(94dvh, 900px); }
  .tl-card { grid-template-columns: 340px minmax(0, 1fr); }
}
@media (max-width: 759px) { .tl-dialog { width: 100vw; height: 100dvh; margin: 0; } 
  .tl-board { display: flex; gap: var(--space-3); align-items: end; width: auto; }
  .tl-board .diagram { flex: 0 1 210px; min-width: 0; }
  .tl-board .action-link { flex: 1 1 0; max-width: 12rem; justify-content: center; margin: 0; padding-inline: var(--space-2); text-align: center; }
}
.tl-grid, .tl-best { min-width: 0; }
.tl-grid th, .tl-grid td { padding: var(--space-1) var(--space-2); }
.tl-grid td, .tl-grid thead th:not(:first-child) { text-align: center; }
.tl-grid thead th { font-size: var(--text-xs); }
.tl-grid tbody th { font-weight: var(--weight-regular); white-space: normal; overflow-wrap: anywhere; }
.tl-grid td b { display: inline-block; min-width: 2rem; font: var(--weight-bold) condensed 1.25rem/1.6 var(--font-display); }
.tl-grid .t-S b { background: var(--color-text); color: var(--color-bg); }
.tl-grid .t-A b { background: color-mix(in oklab, var(--color-text) 26%, var(--color-bg)); }
.tl-grid .t-B b { background: color-mix(in oklab, var(--color-text) 11%, var(--color-bg)); }
.tl-grid tbody tr:first-child th { padding-top: var(--space-4); font: var(--weight-bold) condensed 1.5rem/1 var(--font-display); }
@media (max-width: 560px) {
  .tl-grid th, .tl-grid td { padding-inline: 1px; }
  .tl-grid td, .tl-grid thead th:not(:first-child) { width: 2.25rem; }
  .tl-grid thead th { font-size: 0.6875rem; }
  .tl-grid td b { min-width: 1.5rem; }
  .tl-best th, .tl-best td { padding-inline: 0 var(--space-2); }
}
.tier-rules { display: grid; grid-template-columns: auto 1fr; gap: var(--space-1) var(--space-4); margin: var(--space-3) 0; }
.tier-rules dt { font-weight: var(--weight-bold); }
.tier-rules dd { margin: 0; }
`;

function strategyFor(slug) {
  const own = OPENINGS.find((o) => o.slug === slug);
  return FAMILY_STRATEGY[slug] || (own && own.strategy) || '';
}

/** A tier's openings as shown: highest score first. */
function byScore(rows, band) {
  return [...rows].sort((a, b) => b.bands[band].score - a.bands[band].score || b.bands[band].games - a.bands[band].games);
}

/** Every opening that has a tier at some rating, the default rating's order first. */
function tieredRows(winRates) {
  return SIDES.flatMap((side) => {
    const seen = new Set();
    [HEADER_BAND_DEFAULT, ...BANDS].forEach((band) => tierList(winRates, band, side).forEach((t) => t.rows.forEach((r) => seen.add(r))));
    return [...seen];
  });
}

function topOf(winRates, band, side) {
  return bestOpenings(winRates, band, side).best;
}

/** Short names for a narrow column: "<1200", "1200", ... "2000+". */
function shortBand(band) {
  return bandLabel(band).replace(/^Under /, '<').replace(/-\d+$/, '');
}

/** The board on a tile. Decorative: the opening's name is right under it. */
function thumbSvg(row) {
  const flip = row.side === 'black';
  const ucis = row.line.map((p) => p.uci);
  const pieces = diagramPieces(applyUciMoves(START_BOARD, ucis), { flip }).replace(/ data-sq="[^"]*"/g, '');
  return `<svg class="diagram" viewBox="-1.5 -1.5 323 323" aria-hidden="true" focusable="false"><use href="#tl-empty"/><g class="diagram-lines">${diagramLines(ucis, { flip }).replace(/ pathLength="1"/g, '')}</g>${pieces}<path class="diagram-frame" d="M0 0h320v320H0z"/></svg>`;
}

/** The empty board that every thumbnail draws its pieces over. */
function emptyBoardHtml() {
  return `<svg class="sprite-defs-hidden" aria-hidden="true" focusable="false"><defs><g id="tl-empty">${renderLineDiagram([], {}).match(/<path class="diagram-paper"[^>]*><path class="diagram-dark"[^>]*>/)[0]}</g></defs></svg>`;
}

/** Who comes out on top at a rating, for the line under the heading. */
function leadFor(winRates, band) {
  const [white, black] = SIDES.map((side) => topOf(winRates, band, side));
  if (!white || !black) return '';
  return `${atBand(band, true)} ${displayName(withThe(white.name))} does best for White and ${displayName(withThe(black.name))} for Black, out of the ones people play a lot.`;
}

/** Everything the page's script needs to lay out another rating and fill the panel. */
function tierData(rows, drillPages, winRates) {
  return {
    start: HEADER_BAND_DEFAULT,
    bands: BANDS.map((band) => ({ band, label: bandLabel(band), short: shortBand(band), at: atBand(band), lead: leadFor(winRates, band) })),
    openings: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      side: r.side,
      href: r.href,
      line: r.line.map((p) => p.uci),
      san: sanText(r.line),
      about: strategyFor(r.slug),
      practice: drillPages[r.slug] || null,
      video: OPENING_VIDEOS[r.slug] || null,
      // [tier, score, games]
      at: Object.fromEntries(BANDS.filter((band) => r.bands[band].score != null).map((band) => {
        const c = r.bands[band];
        return [band, [tierFor(c.edge), c.score, c.games]];
      })),
    })),
  };
}

function gridHtml(rows) {
  const head = BANDS.map((band) => `<th scope="col"><abbr title="${escapeHtml(bandLabel(band))}">${escapeHtml(shortBand(band))}</abbr></th>`).join('');
  const body = SIDES.map((side) => {
    const mine = rows.filter((r) => r.side === side);
    if (mine.length === 0) return '';
    return `<tbody><tr><th scope="rowgroup" colspan="${BANDS.length + 1}">${sideName(side)}</th></tr>${mine.map((r) => `<tr><th scope="row"><a href="${escapeHtml(r.href)}">${displayName(r.name)}</a></th>${BANDS.map((band) => {
      const c = r.bands[band];
      if (c.score == null) return '<td><span class="sr-only">too few games</span></td>';
      const tier = tierFor(c.edge);
      return `<td class="t-${tier}"><b>${tier}</b></td>`;
    }).join('')}</tr>`).join('')}</tbody>`;
  }).join('');
  return `<table class="tl-grid"><thead><tr><th scope="col">Opening</th>${head}</tr></thead>${body}</table>`;
}

function renderTierListPage({ winRates, nav, legalLinks, dataDate, drillPages = {} }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: nav.openings }, { label: 'Tier list', href: TIER_LIST_FILE }];
  const lists = Object.fromEntries(SIDES.map((side) => [side, tierList(winRates, HEADER_BAND_DEFAULT, side)]));
  const listed = SIDES.flatMap((side) => lists[side].flatMap((t) => t.rows));
  const everyone = tieredRows(winRates);
  const tile = (r) => {
    const c = r.bands[HEADER_BAND_DEFAULT];
    return `<li data-slug="${escapeHtml(r.slug)}"><a class="tl-tile" href="${escapeHtml(r.href)}">${thumbSvg(r)}<b>${displayName(r.name)}</b><span>${c.score == null ? '' : `${formatPct(c.score)}%`}</span></a></li>`;
  };
  const sideCell = (side, inner) => `<div class="tl-side tl-side--${side}">${inner}</div>`;
  const rowsHtml = TIERS.map(({ tier }, i) => `<div class="tl-row" data-tier="${tier}">
        <h3 class="tl-letter"><span class="sr-only">Tier </span>${tier}</h3>
        ${SIDES.map((side) => sideCell(side, `<ul class="tl-tiles" data-side="${side}" aria-label="${sideName(side)}, tier ${tier}">${byScore(lists[side][i].rows, HEADER_BAND_DEFAULT).map(tile).join('')}</ul>`)).join('\n        ')}
      </div>`).join('\n      ');
  const waiting = everyone.filter((r) => !listed.includes(r));

  const answers = BANDS.map((band) => {
    const [w, b] = SIDES.map((side) => topOf(winRates, band, side));
    if (!w || !b) return '';
    return `<tr><th scope="row">${escapeHtml(bandLabel(band))}</th><td><a href="${escapeHtml(w.href)}">${displayName(w.name)}</a>, ${formatPct(w.bands[band].score)}%</td><td><a href="${escapeHtml(b.href)}">${displayName(b.name)}</a>, ${formatPct(b.bands[band].score)}%</td></tr>`;
  }).filter(Boolean).join('');
  const lead = leadFor(winRates, HEADER_BAND_DEFAULT);
  const answer = lead
    ? `<span id="tl-lead">${lead}</span> The tiers are worked out from win rates, so don&rsquo;t blame me for where yours landed.`
    : 'The tiers are worked out from win rates.';
  const first = listed[0];
  const listHtml = first
    ? `<section class="tl" id="tiers" data-show="white" aria-label="Tier list">
      <div class="tl-row tl-heads"><div class="tl-letter" aria-hidden="true"></div>${SIDES.map((side) => sideCell(side, `<h2>Openings for ${sideName(side)} <span class="tl-at">${escapeHtml(atBand(HEADER_BAND_DEFAULT))}</span></h2>`)).join('')}</div>
      ${rowsHtml}
    </section>
    <ul id="tl-waiting" hidden>${waiting.map(tile).join('')}</ul>`
    : '<p>Not enough games in this build to rank any opening yet.</p>';
  const dialogHtml = first
    ? `<dialog class="tl-dialog" id="tl-dialog" aria-labelledby="tl-name">
    <div class="tl-bar"><button type="button" id="tl-prev">Previous</button><button type="button" id="tl-next">Next</button><button type="button" id="tl-close">Close</button></div>
    <div class="tl-card">
      <div class="tl-board">${renderLineDiagram(first.line, { id: 'tl-diagram', label: first.name })}<button type="button" class="action-link" id="tl-replay">Play the moves</button></div>
      <div id="tl-details"></div>
    </div>
  </dialog>
  <script type="application/json" id="tl-data">${JSON.stringify(tierData(everyone, drillPages, winRates)).replace(/</g, '\\u003c')}</script>`
    : '';
  const tablesHtml = answers
    ? `<h2>The best opening at each rating</h2>
    <section class="table-scroll" aria-label="Best opening at each rating" tabindex="0"><table class="tl-best"><thead><tr><th scope="col">Rating</th><th scope="col">For White</th><th scope="col">For Black</th></tr></thead><tbody>${answers}</tbody></table></section>

    <h2>Every opening&rsquo;s tier at every rating</h2>
    <p>A blank means there were under 1,000 games at that rating.</p>
    ${gridHtml(everyone)}

    `
    : '';
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: 'Chess Opening Tier List by Win Rate, at Every Rating',
    description: `Chess openings ranked S to D by how they score in Lichess games, from under 1200 to 2000+. ${listed.length > 0 ? `${listed.length} openings, for White and Black.` : 'For White and Black.'}`,
    canonical: absoluteUrl(TIER_LIST_FILE),
    jsonLd: [breadcrumbJsonLd(crumbs), ...(listed.length > 0 ? [itemListJsonLd({ name: `Chess opening tier list at ${HEADER_BAND_DEFAULT}`, items: listed.map((r) => ({ name: r.name, url: absoluteUrl(r.href) })) })] : [])].join('\n  '),
    extraCss: TIER_CSS,
    ogImage: socialImageUrl('chess-opening-tier-list'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'tiers')}
  <main id="main-content">
    <section class="tl-head">
      ${renderBreadcrumb(crumbs)}
      <h1 class="page-title">Chess opening tier list</h1>
      <p class="subtitle">${answer}</p>
      <div class="tl-controls">
        <div class="switch switch--ratings switch--wide" role="group" aria-label="Your rating">${BANDS.map((band) => `<button type="button" data-band="${escapeHtml(band)}" aria-pressed="${band === HEADER_BAND_DEFAULT}">${escapeHtml(bandLabel(band).replace('-', ' to '))}</button>`).join('')}</div>
        <div class="switch tl-color" role="group" aria-label="Your color">${SIDES.map((side) => `<button type="button" data-side="${side}" aria-pressed="${side === 'white'}">${sideName(side)}</button>`).join('')}</div>
      </div>
      <p class="tl-hint">Pick an opening to see its moves, its tier at your rating and a video lesson.${first ? ` Think I&rsquo;ve got one wrong? <a href="${TIER_MAKER_FILE}">Make your own tier list</a>.` : ''}</p>
    </section>
    ${listHtml}
    ${tablesHtml}<h2>How the tiers are decided</h2>
    <p>I compare each opening with the average score for its color at that rating. White wins more often than Black, so the two colors have separate lists.</p>
    <dl class="tier-rules">${TIERS.map((t) => `<dt>${t.tier}</dt><dd>${escapeHtml(t.note)}</dd>`).join('')}</dl>
    <p>An opening with few games can look great by luck, so small samples get pulled toward the average first. With ${PRIOR_GAMES.toLocaleString('en-US')} games an opening keeps half of its own result, and with 9,000 it keeps nine tenths. Anything under 1,000 games at a rating isn&rsquo;t ranked there.</p>
    <p>Take the rare ones near the top with a grain of salt. They often score well because the opponent has never seen them before, and that wears off at higher ratings. There&rsquo;s more about the counting on the <a href="methodology.html">methodology page</a>.</p>
    <p>The videos belong to the people who made them. Nobody paid for a spot, and they don&rsquo;t affect the tiers.</p>
    <h2>Two you can&rsquo;t choose between</h2>
    <ul class="link-list link-list--columns">${MATCHUPS.map((m) => `<li><a href="${matchupFile(m)}">${escapeHtml(m.short[0])} vs ${escapeHtml(m.short[1])}</a></li>`).join('')}<li><a href="aggressive-vs-positional-openings.html">Aggressive or quiet openings?</a></li></ul>
    <h2>More lists</h2>
    <ul class="link-list"><li><a href="chess-gambit-tier-list.html">Gambit tier list</a></li><li><a href="opening-strategy-by-time-control.html">The best openings for bullet, blitz and rapid</a></li></ul>
    <div class="action-row"><a class="action-link action-link--primary" href="${TIER_MAKER_FILE}">Make your own tier list</a><a class="action-link" href="openings.html">See the full ranking</a><a class="action-link" href="daily.html">Test yourself on it</a></div>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${emptyBoardHtml()}
  ${dialogHtml}
  <script src="tiers.js" defer></script>
</div>
</body>
</html>
`;
}

module.exports = { TIER_LIST_FILE, TIER_MAKER_FILE, TIER_CSS, renderTierListPage, tieredRows, thumbSvg, emptyBoardHtml, shortBand };
