'use strict';

/**
 * The gambit tier list (src/gambits.js counts it). White's gambits are on the
 * left and Black's on the right, each with its board, what it costs and how it
 * scores. The page ships with all ratings together; gambits.client.js moves
 * the same entries around for one rating.
 */

const { atBand, bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb } = require('./render');
const { START_BOARD, applyUciMoves } = require('./chessPosition');
const { diagramPieces, diagramLines } = require('./lineDiagram');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { breadcrumbJsonLd, itemListJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { TIERS, PRIOR_GAMES, sanText } = require('./winRates');
const { SWITCH_CSS } = require('./ratingSwitch');
const { emptyBoardHtml, shortBand } = require('./renderTierList');
const { socialImageUrl } = require('./socialImages');
const { VIEWS, ALL, RANKED_GAMES, SCORED_GAMES, tierAt } = require('./gambits');
const { orderAt, numbersText } = require('./gambitRank');

const GAMBITS_FILE = 'chess-gambit-tier-list.html';
const GAMBITS_SLUG = 'chess-gambit-tier-list';
const SIDES = ['white', 'black'];

const GAMBITS_CSS = `
${SWITCH_CSS}
.g-tools { --sheet: var(--color-bg); --on-sheet: var(--color-text); margin: var(--space-5) 0 var(--space-6); }
html:not(.js) .g-tools { display: none; }
.switch--all { grid-template-columns: repeat(3, auto); }
.switch--all button:first-child { grid-column: 1 / -1; }
@media (max-width: 480px) { .switch--all { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1000px) { .switch--all { grid-template-columns: repeat(7, auto); } .switch--all button:first-child { grid-column: auto; } }
.subtitle span { display: block; }
.subtitle span + span { margin-top: var(--space-2); }
.g-sides { display: grid; margin-inline: calc(50% - 50vw); }
.g-side { min-width: 0; padding: var(--space-5) var(--gutter) var(--space-6); background: var(--sheet-canary); color: var(--on-canary); }
.g-side--black { background: var(--sheet-pink); color: var(--on-pink); }
.g-side h2 { margin: 0; font: var(--type-section-lead); font-size: clamp(1.75rem, 1.4rem + 1.4vw, 2.75rem); line-height: 1; }
.g-side > p { margin: var(--space-2) 0 var(--space-4); }
.g-side a { color: inherit; }
.g-list { list-style: none; margin: 0; padding: 0; border-top: 2px solid currentColor; }
.g-list:empty { display: none; }
main .g-list li { max-width: none; margin: 0; }
.gambit { display: grid; grid-template-columns: 2rem 84px minmax(0, 1fr) auto; gap: var(--space-2) 10px; align-items: start; padding: var(--space-4) 0; border-bottom: 1px solid currentColor; scroll-margin-top: var(--space-4); }
.gambit p { margin: 0; }
.g-tier { font: var(--weight-bold) condensed 3.75rem/0.85 var(--font-display); }
.gambit > div { display: contents; }
.gambit h3 { margin: 0; font: var(--weight-bold) condensed 1.375rem/1.05 var(--font-display); overflow-wrap: break-word; }
.gambit h3 a { text-decoration: none; }
.gambit h3 a:hover { text-decoration: underline; text-decoration-thickness: 2px; }
.g-moves { font-size: var(--text-sm); }
.gambit .g-moves { grid-column: 1 / -1; grid-row: 2; }
.g-score { text-align: right; font-size: var(--text-xs); line-height: 1.3; }
.g-score span { display: inline-block; max-width: 4.75rem; }
.g-score b { display: block; font: var(--weight-bold) condensed 1.75rem/1 var(--font-display); font-variant-numeric: tabular-nums; }
.g-score b:empty { display: none; }
.g-deal, .g-more { grid-column: 1 / -1; }
.gambit .g-more { font-size: var(--text-sm); }
.g-list--thin .g-tier { visibility: hidden; }
.g-side h3.g-thin-h { margin: var(--space-6) 0 var(--space-3); font: var(--weight-bold) condensed 1.75rem/1 var(--font-display); }
@media (min-width: 560px) { .gambit > div { display: block; } .gambit h3 { font-size: 1.5rem; } .gambit .g-moves { margin-top: var(--space-1); } .g-score span { max-width: none; } .gambit { grid-template-columns: 2.75rem 112px minmax(0, 1fr) auto; column-gap: var(--space-4); } .gambit svg { grid-row: 1 / span 3; } .g-tier { grid-row: 1 / span 3; } .g-deal, .g-more { grid-column: 3 / -1; } }
@media (min-width: 900px) {
  .g-sides { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .g-side--white { padding-left: max(var(--gutter), calc(50vw - 680px)); padding-right: var(--space-6); }
  .g-side--black { padding-left: var(--space-6); padding-right: max(var(--gutter), calc(50vw - 680px)); }
}
.g-grid th, .g-grid td { padding: var(--space-1) var(--space-2); }
.g-grid th:first-child { padding-left: 0; }
.g-grid td, .g-grid thead th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.g-grid thead th { font-size: var(--text-xs); }
.g-grid tbody th { font-weight: var(--weight-regular); }
.g-grid td b { font: var(--weight-bold) condensed 1.25rem/1.6 var(--font-display); }
.g-grid td span { font-size: var(--text-sm); }
.g-grid tbody tr:first-child th { padding-top: var(--space-4); font: var(--weight-bold) condensed 1.5rem/1 var(--font-display); }
.tier-rules { display: grid; grid-template-columns: auto 1fr; gap: var(--space-1) var(--space-4); margin: var(--space-3) 0; }
.tier-rules dt { font-weight: var(--weight-bold); }
.tier-rules dd { margin: 0; }
`;

const other = (side) => (side === 'white' ? 'black' : 'white');

/** The score to show at one rating, whether or not there are enough games for a tier. */
function shownAt(row, view) {
  return row.bands[view].score != null ? row.bands[view] : row.thin[view];
}

function cellAt(row, view) {
  const { score, half, games } = shownAt(row, view);
  return [tierAt(row, view), score, half == null ? null : half, games];
}

function cellsAt(gambits, view) {
  return Object.fromEntries(gambits.rows.map((r) => [r.slug, cellAt(r, view)]));
}

/** The board after the gambit's move, with that move drawn on it. Decorative: the moves are written next to it. */
function boardSvg(row) {
  const flip = row.side === 'black';
  const ucis = row.line.map((p) => p.uci);
  const pieces = diagramPieces(applyUciMoves(START_BOARD, ucis), { flip }).replace(/ data-sq="[^"]*"/g, '');
  return `<svg class="diagram" viewBox="-1.5 -1.5 323 323" aria-hidden="true" focusable="false"><use href="#tl-empty"/><g class="diagram-lines">${diagramLines(ucis, { flip, lastOnly: true }).replace(/ pathLength="1"/g, '')}</g>${pieces}<path class="diagram-frame" d="M0 0h320v320H0z"/></svg>`;
}

/** What happens when it's taken and when it isn't, as far as there are games for each. */
function versionsText(row) {
  if (!row.versions) return '';
  const { taken, left } = row.versions;
  const them = sideName(other(row.side));
  const score = (c, when) => `${formatPct(c.score)}% ${when} (±${formatPct(c.half)}, ${c.games.toLocaleString('en-US')} games)`;
  const parts = [];
  if (taken.score != null) parts.push(`${score(taken, `if ${them} takes`)}`);
  if (left.score != null) parts.push(`${score(left, parts.length > 0 ? 'if not' : `if ${them} doesn’t take`)}`);
  return parts.length > 0 ? `Over all ratings, ${sideName(row.side)} scores ${parts.join(' and ')}.` : '';
}

/** Only for a trend luck can't explain. */
function trendText(row) {
  if (!row.trend || !row.trend.real) return '';
  const [from, to] = [row.trend.from, row.trend.to].map((band) => `${formatPct(shownAt(row, band).score)}% ${atBand(band)}`);
  return `${row.trend.slope < 0 ? 'It gets worse' : 'It gets better'} as ratings rise: ${from}, ${to}.`;
}

function itemHtml(row, view) {
  const cell = cellAt(row, view);
  const [big, small] = numbersText(cell);
  const more = [trendText(row), versionsText(row)].filter(Boolean).join(' ');
  return `<li class="gambit" id="${row.slug}" data-gambit="${row.slug}"><b class="g-tier">${cell[0] || ''}</b>${boardSvg(row)}<div><h3><a href="${escapeHtml(row.href)}">${displayName(row.name)}</a></h3><p class="g-moves">${escapeHtml(sanText(row.line)).replace(/\. /g, '.&nbsp;')}</p></div><p class="g-score"><b>${big}</b><span>${small}</span></p><p class="g-deal">${escapeHtml(row.deal)}</p>${more ? `<p class="g-more">${escapeHtml(more)}</p>` : ''}</li>`;
}

/** "S tier for White: Vienna, Danish and King's." The top of the list below, in its order. */
function answerFor(gambits, view, side) {
  const rows = new Map(gambits.rows.filter((r) => r.side === side).map((r) => [r.slug, r]));
  const cells = cellsAt(gambits, view);
  const { ranked } = orderAt(cells, [...rows.keys()]);
  if (ranked.length === 0) return `<b>For ${sideName(side)}:</b> no gambit has enough games.`;
  const [top] = cells[ranked[0]];
  if (!['S', 'A'].includes(top)) return `<b>For ${sideName(side)}:</b> no gambit gets above ${top}.`;
  const names = ranked.filter((slug) => cells[slug][0] === top).map((slug) => `<a href="#${slug}">${displayName(rows.get(slug).name.replace(/ (Counterg|G)ambit$/, ''))}</a>`);
  return `<b>${top} tier for ${sideName(side)}:</b> ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}.`;
}

function answerHtml(gambits, view) {
  return SIDES.map((side) => `<span>${answerFor(gambits, view, side)}</span>`).join('');
}

function averageText(gambits, view, side) {
  return `${sideName(side)} averages ${formatPct(gambits.average[view][side])}% ${view === ALL ? 'over all games' : atBand(view)}. The tier says how far a gambit is above or below that.`;
}

function sideHtml(gambits, side) {
  const rows = new Map(gambits.rows.filter((r) => r.side === side).map((r) => [r.slug, r]));
  const { ranked, thin } = orderAt(cellsAt(gambits, ALL), [...rows.keys()]);
  const items = (slugs) => slugs.map((slug) => itemHtml(rows.get(slug), ALL)).join('');
  return `<section class="g-side g-side--${side}" aria-labelledby="g-${side}">
        <h2 id="g-${side}">Gambits for ${sideName(side)}</h2>
        <p id="g-average-${side}">${averageText(gambits, ALL, side)}</p>
        <ol class="g-list" id="g-ranked-${side}">${items(ranked)}</ol>
        <h3 class="g-thin-h">Not enough games for a tier</h3>
        <ul class="g-list g-list--thin" id="g-thin-${side}">${items(thin)}</ul>
      </section>`;
}

function trendHtml(gambits) {
  const real = gambits.rows.filter((r) => r.trend && r.trend.real);
  const [worse, better] = [real.filter((r) => r.trend.slope < 0), real.filter((r) => r.trend.slope > 0)];
  const ends = (r) => {
    const [from, to] = [r.trend.from, r.trend.to];
    return `<li><a href="#${r.slug}">${displayName(r.name)}</a>: ${formatPct(shownAt(r, from).score)}% ${escapeHtml(atBand(from))}, ${formatPct(shownAt(r, to).score)}% ${escapeHtml(atBand(to))}.</li>`;
  };
  const list = (rows, intro) => (rows.length > 0 ? `<p>${intro}</p>
    <ul>${rows.map(ends).join('')}</ul>` : '');
  const parts = [
    list(worse, `${worse.length > 1 ? 'These do' : 'This one does'} worse the better the players are:`),
    list(better, `${better.length > 1 ? 'These go' : 'This one goes'} the other way and ${better.length > 1 ? 'do' : 'does'} better:`),
  ].filter(Boolean);
  if (parts.length === 0) parts.push('<p>None that I can show. The scores move around from rating to rating, but luck could explain all of it.</p>');
  return `<h2>Which gambits get worse as you climb?</h2>
    ${parts.join('\n    ')}
    <p>I checked ${gambits.tested} gambits, and with that many, one or two will seem to move by luck alone. So I only list one when its trend is about ${gambits.timesUsual.toFixed(1)} times as clear as the usual test asks for. The ones I left out may be changing too. There aren&rsquo;t enough games to tell.</p>`;
}

function gridHtml(gambits) {
  const head = VIEWS.map((v) => (v === ALL ? '<th scope="col">All</th>' : `<th scope="col"><abbr title="${escapeHtml(bandLabel(v))}">${escapeHtml(shortBand(v))}</abbr></th>`)).join('');
  const cells = cellsAt(gambits, ALL);
  const body = SIDES.map((side) => {
    const rows = new Map(gambits.rows.filter((r) => r.side === side && cells[r.slug][1] != null).map((r) => [r.slug, r]));
    const { ranked, thin } = orderAt(cells, [...rows.keys()]);
    return `<tbody><tr><th scope="rowgroup" colspan="${VIEWS.length + 1}">${sideName(side)}</th></tr>${[...ranked, ...thin].map((slug) => {
      const row = rows.get(slug);
      return `<tr><th scope="row"><a href="#${slug}">${displayName(row.name)}</a></th>${VIEWS.map((v) => {
        const [tier, score] = cellAt(row, v);
        if (score == null) return '<td><span aria-hidden="true">&ndash;</span><span class="sr-only">too few games</span></td>';
        return `<td>${tier ? `<b>${tier}</b> ` : ''}<span>${formatPct(score)}</span></td>`;
      }).join('')}</tr>`;
    }).join('')}</tbody>`;
  }).join('');
  return `<section class="table-scroll" tabindex="0" aria-label="Every gambit at every rating"><table class="g-grid"><thead><tr><th scope="col">Gambit</th>${head}</tr></thead>${body}</table></section>`;
}

/** What gambits.client.js needs: the numbers and the sentences that change with the rating. */
function gambitPageData(gambits) {
  return Object.fromEntries(VIEWS.map((view) => [view, {
    answer: answerHtml(gambits, view),
    average: Object.fromEntries(SIDES.map((side) => [side, averageText(gambits, view, side)])),
    cells: cellsAt(gambits, view),
  }]));
}

function renderGambitsPage({ gambits, nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: nav.openings }, { label: 'Gambit tier list', href: GAMBITS_FILE }];
  const ranked = gambits.rows.filter((r) => tierAt(r, ALL)).sort((a, b) => b.bands[ALL].edge - a.bands[ALL].edge);
  const buttons = VIEWS.map((v) => `<button type="button" data-band="${escapeHtml(v)}" aria-pressed="${v === ALL}">${escapeHtml(v === ALL ? 'All ratings' : bandLabel(v).replace('-', ' to '))}</button>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: 'Chess Gambit Tier List: Which Gambits Win at Your Rating',
    description: 'Chess gambits ranked S to D by how they score on Lichess, from under 1200 to 2000+. What each one gives up, what it gets, and which ones stop working.',
    canonical: absoluteUrl(GAMBITS_FILE),
    jsonLd: [breadcrumbJsonLd(crumbs), ...(ranked.length > 0 ? [itemListJsonLd({ name: 'Chess gambit tier list', items: ranked.map((r) => ({ name: r.name, url: absoluteUrl(`${GAMBITS_FILE}#${r.slug}`) })) })] : [])].join('\n  '),
    extraCss: GAMBITS_CSS,
    ogImage: socialImageUrl(GAMBITS_SLUG),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'tiers')}
  <main id="main-content">
    <section>
      ${renderBreadcrumb(crumbs)}
      <h1 class="page-title">Chess gambit tier list</h1>
      <p class="subtitle" id="g-answer">${answerHtml(gambits, ALL)}</p>
      <div class="g-tools"><div class="switch switch--ratings switch--all" role="group" aria-label="Your rating">${buttons}</div></div>
    </section>
    <div class="g-sides">
      ${SIDES.map((side) => sideHtml(gambits, side)).join('\n      ')}
    </div>

    ${trendHtml(gambits)}

    <h2>Every gambit at every rating</h2>
    <p>The number is the score, for the side that plays the gambit. One without a letter comes from under ${RANKED_GAMES.toLocaleString('en-US')} games, so it can be several points off. A dash means under ${SCORED_GAMES}.</p>
    ${gridHtml(gambits)}

    <h2>How the tiers are decided</h2>
    <p>It&rsquo;s the same rule as the <a href="chess-opening-tier-list.html">main tier list</a>. Score is wins plus half the draws, and each gambit is compared with the average for its color at that rating.</p>
    <dl class="tier-rules">${TIERS.map((t) => `<dt>${t.tier}</dt><dd>${escapeHtml(t.note)}</dd>`).join('')}</dl>
    <p>A small sample gets pulled toward the average first, and with ${PRIOR_GAMES.toLocaleString('en-US')} games a gambit keeps half of its own result. Under ${RANKED_GAMES.toLocaleString('en-US')} games there&rsquo;s no letter at all.</p>
    <p>One thing is different. Gambits are rare, so I count bullet, blitz, rapid and classical together here. The main list only counts blitz, so a gambit that&rsquo;s on both can have a different letter on each.</p>
    <p>A gambit is counted from the move that offers something, and for Black that can flatter it. You only get to play the Stafford if White takes on e5 first, so the games where White does something else aren&rsquo;t in its number. My data also leaves out positions with under 50 games at a rating and speed, so the rare ones have been played a bit more than it says here. There&rsquo;s more on the <a href="methodology.html">methodology page</a>.</p>
    <div class="action-row"><a class="action-link action-link--primary" href="chess-opening-traps.html">See the traps that go with them</a><a class="action-link" href="chess-opening-tier-list.html">Tier list of all openings</a><a class="action-link" href="opening-strategy-by-time-control.html">Best openings for bullet and blitz</a></div>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${emptyBoardHtml()}
  <script type="application/json" id="g-data">${JSON.stringify(gambitPageData(gambits)).replace(/</g, '\\u003c')}</script>
  <script src="gambits.js" defer></script>
</div>
</body>
</html>
`;
}

/** How the guides page lists it. */
const GAMBITS_GUIDE = {
  slug: GAMBITS_SLUG,
  title: 'Gambit tier list',
  description: 'The well-known gambits ranked by how they score at your rating, with what each one gives up and gets.',
};

module.exports = { GAMBITS_FILE, GAMBITS_SLUG, GAMBITS_GUIDE, renderGambitsPage, gambitPageData, versionsText, trendText };
