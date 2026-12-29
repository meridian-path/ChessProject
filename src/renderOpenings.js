'use strict';

/**
 * openings.html: which opening has the highest win rate, over every rating and
 * at each one. The page ships with all ratings together; openings.client.js
 * re-ranks the same rows from the JSON at the foot of the page.
 */

const { atBand, bandLabel } = require('./ratingBands');
const {
  escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb,
} = require('./render');
const { openingMarkSvg } = require('./openingMark');
const { renderLineDiagram } = require('./lineDiagram');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { MATCHUPS, matchupFile } = require('./matchups');
const { breadcrumbJsonLd, itemListJsonLd, datasetJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml, gamesFromText } = require('./site');
const { worstOpeningsHtml } = require('./worstOpenings');
const { BANDS, FIRST_MOVES, rankedRows, bestOpenings, sanText, withThe } = require('./winRates');
const { socialImageUrl } = require('./socialImages');
const { SWITCH_CSS } = require('./ratingSwitch');

const OPENINGS_FILE = 'openings.html';
const CSV_FILE = 'data/chess-opening-win-rates.csv';
const ALL = 'all';
const VIEWS = [ALL, ...BANDS];

const OPENINGS_CSS = `
.rank-tools { display: none; flex-wrap: wrap; gap: var(--space-3) var(--space-4); margin: var(--space-6) 0 0; }
.js .rank-tools { display: flex; }
${SWITCH_CSS}
.switch--all { grid-template-columns: repeat(3, auto); }
.switch--all button:first-child { grid-column: 1 / -1; }
@media (max-width: 480px) { .switch--all { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1000px) { .switch--all { grid-template-columns: repeat(7, auto); } .switch--all button:first-child { grid-column: auto; } }
.rank-top { display: grid; gap: var(--space-5) var(--space-7); align-items: center; }
.rank-answer { margin: var(--space-4) 0 0; font-size: var(--text-md); line-height: 1.5; max-width: 40rem; }
.rank-answer a { color: inherit; font-weight: var(--weight-bold); }
.rank-boards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); max-width: 480px; }
.rank-boards a { color: inherit; text-decoration: none; }
.rank-boards a:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.rank-boards b { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.5rem/1.05 var(--font-display); }
.rank-boards .diagram-lines path { stroke-width: 10; }
@media (min-width: 900px) { .rank-top { grid-template-columns: minmax(0, 1fr) minmax(0, 440px); } }
@media (max-width: 899px) { .rank-boards { order: 2; } }
.rank-key { margin: var(--space-3) 0 0; font-size: var(--text-sm); }
.rank-by-rating td, .rank-by-rating th { padding-block: var(--space-2); }
.rank-by-rating td a { color: inherit; }
@media (max-width: 640px) { table.rank-by-rating { min-width: 0; } .rank-by-rating thead th { white-space: normal; vertical-align: bottom; } }
.rank-scroll { margin-top: var(--space-6); }
.rank-table { min-width: 0; font-size: var(--text-base); }
.rank-table td { padding-block: var(--space-2); vertical-align: middle; }
.rank-table .rank-name { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: var(--space-3); align-items: center; }
.rank-table .opening-mark { width: 64px; height: 64px; padding: 3px; background: var(--sheet-canary); color: var(--on-canary); }
.rank-table .is-black .opening-mark { background: var(--sheet-pink); color: var(--on-pink); }
.rank-table b { display: block; font: var(--weight-bold) condensed 1.375rem/1.1 var(--font-display); }
.rank-table .mk .mk-case { stroke-width: 8; }
.rank-table .mk circle.mk-case { stroke-width: 4; }
.rank-table .mk .mk-core { stroke-width: 4; }
.rank-table .mk .mk-line { stroke-width: 6.5; }
.rank-table a { color: inherit; text-decoration: none; }
.rank-table tr:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.rank-table .rank-moves { font-size: var(--text-sm); color: var(--color-muted); }
.rank-table .rank-score { font: var(--weight-bold) condensed 1.625rem/1 var(--font-display); font-variant-numeric: tabular-nums; }
.rank-table .rank-games { white-space: nowrap; }
.rank-table .wdl-bar { width: min(100%, 220px); min-width: 90px; height: 14px; }
@media (max-width: 640px) {
  .rank-table .rank-pos, .rank-table .rank-split, .rank-table .rank-games { display: none; }
  .rank-table .rank-name { grid-template-columns: 48px minmax(0, 1fr); }
  .rank-table .opening-mark { width: 48px; height: 48px; }
  .rank-table .rank-side { display: none; }
  .rank-table th:nth-child(2), .rank-table td:nth-child(2) { padding-left: 0; }
}
`;

function splitBar(c) {
  return `<svg class="wdl-bar" viewBox="0 0 100 12" preserveAspectRatio="none" role="img" aria-label="${formatPct(c.win)}% won, ${formatPct(c.draw)}% drawn, ${formatPct(c.loss)}% lost"><rect class="wdl-seg--win" x="0" y="0" width="${c.win}" height="12"></rect><rect class="wdl-seg--draw" x="${c.win}" y="0" width="${c.draw}" height="12"></rect></svg>`;
}

function movesText(row) {
  return FIRST_MOVES[row.name] || sanText(row.line);
}

function rankRowHtml(row, cell, position) {
  return `<tr${row.side === 'black' ? ' class="is-black"' : ''}><td class="num rank-pos">${position}</td><td><a class="rank-name" href="${escapeHtml(row.href)}">${openingMarkSvg(row.line, { flip: row.side === 'black' })}<span><b>${displayName(row.name)}</b><span class="rank-moves">${escapeHtml(movesText(row))}<span class="rank-side">, for ${sideName(row.side)}</span></span></span></a></td><td class="rank-split">${splitBar(cell)}</td><td class="num rank-games">${cell.games.toLocaleString('en-US')}</td><td class="num rank-wins">${formatPct(cell.win)}%</td><td class="num rank-score">${formatPct(cell.score)}%</td></tr>`;
}

function rankBodyHtml(winRates, band, side) {
  return rankedRows(winRates, band, side).map((r, i) => rankRowHtml(r, r.bands[band], i + 1)).join('');
}

function playable(winRates, view, side) {
  return rankedRows(winRates, view, side).filter((r) => !FIRST_MOVES[r.name]);
}

function link(row, text) {
  return `<a href="${escapeHtml(row.href)}">${displayName(text)}</a>`;
}

function named(rows) {
  const names = rows.map((r) => displayName(withThe(r.name)));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
}

/** "For White it's the Queen's Gambit, which wins 52.8% of its games, with the Scotch Game close behind." */
function answerFor(winRates, view, side) {
  const { best, close, rarer } = bestOpenings(winRates, view, side);
  if (!best) return '';
  const behind = close.length > 0 ? `, with ${named(close.slice(0, 2))} close behind` : '';
  const [rare] = rarer;
  return `For ${sideName(side)} it&rsquo;s ${link(best, withThe(best.name))}, which wins ${formatPct(best.bands[view].win)}% of its games${behind}.${rare ? ` ${displayName(withThe(rare.name).replace(/^the/, 'The'))} scores higher, from only ${rare.bands[view].games.toLocaleString('en-US')} games.` : ''}`;
}

/** The first thing on the page, for every rating someone can pick. */
function answerHtml(winRates, view) {
  const parts = ['white', 'black'].map((side) => answerFor(winRates, view, side)).filter(Boolean);
  if (parts.length === 0) return '';
  const when = view === ALL ? '' : `${escapeHtml(atBand(view, true))}: `;
  return `${when}${parts.join(' ')}`;
}

function footnoteHtml(winRates, view) {
  const games = winRates.games[view];
  const short = winRates.rows.filter((r) => r.full && r.bands[view].score == null);
  const why = view === ALL ? 'Not ranked over all ratings, with under 1,000 games at most of them' : `Not ranked ${escapeHtml(atBand(view))} yet, with under 1,000 games`;
  return `${games > 0 ? `From ${games.toLocaleString('en-US')} blitz games ${view === ALL ? 'on Lichess' : escapeHtml(atBand(view))}. ` : ''}With 1,300 games a score can be off by about 3 points either way, with 5,000 by about 1.4.${short.length > 0 ? ` ${why}: ${short.map((r) => link(r, r.name)).join(', ')}.` : ''}`;
}

/** The best for each color at each rating, for anyone who wants it at a glance. */
function byRatingHtml(winRates) {
  const cell = (view, side) => {
    const { best: top } = bestOpenings(winRates, view, side);
    return top ? `<td>${link(top, top.name)}, ${formatPct(top.bands[view].win)}%</td>` : '<td>Not enough games</td>';
  };
  const rows = VIEWS.map((view) => `<tr><th scope="row">${escapeHtml(view === ALL ? 'All ratings' : bandLabel(view))}</th>${cell(view, 'white')}${cell(view, 'black')}</tr>`).join('');
  return `<section class="table-scroll" tabindex="0" aria-label="The best scoring opening at each rating"><table class="rank-by-rating"><thead><tr><th scope="col">Rating</th><th scope="col">For White</th><th scope="col">For Black</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function boardsHtml(winRates) {
  const tops = ['white', 'black'].map((side) => bestOpenings(winRates, ALL, side).best).filter(Boolean);
  if (tops.length < 2) return '';
  return `<div class="rank-boards">${tops.map((r) => `<a href="${escapeHtml(r.href)}">${renderLineDiagram(r.line, { flip: r.side === 'black', label: `${r.name}: ${sanText(r.line)}` })}<b>${displayName(r.name)}</b>Best for ${sideName(r.side)}, all ratings</a>`).join('')}</div>`;
}

function renderOpeningsPage({ winRates, nav, legalLinks, ecoIndexLink = null, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: OPENINGS_FILE }];
  const scored = winRates.rows.filter((r) => BANDS.some((b) => r.bands[b].score != null));
  const listed = rankedRows(winRates, ALL);
  const answer = answerHtml(winRates, ALL);
  const [white, black] = ['white', 'black'].map((side) => bestOpenings(winRates, ALL, side).best);
  const worst = worstOpeningsHtml(winRates);
  const questions = [];
  if (answer) {
    const drawish = playable(winRates, ALL, null).sort((a, b) => b.bands[ALL].draw - a.bands[ALL].draw)[0];
    questions.push(['The highest win rate at each rating', `</p>${byRatingHtml(winRates)}<p>Black wins less than White in almost every opening, because White moves first. Anything near 50% is a good result for Black.`]);
    questions.push(['Should I just play the one at the top?', 'You can, but I wouldn&rsquo;t pick on win rate alone. Rare openings do well partly because nobody knows how to answer them. It also matters who plays what, because an opening that attracts stronger or better prepared players will score well for that reason. I&rsquo;d use the list to avoid the ones that do badly at your rating, and choose from the rest by taste.']);
    questions.push(['Which opening leads to the most draws?', `${displayName(withThe(drawish.name).replace(/^the/, 'The'))}, with ${formatPct(drawish.bands[ALL].draw)}% of games drawn. That&rsquo;s about as high as it gets in online blitz.`]);
  }
  const ecoHtml = ecoIndexLink
    ? `\n\n    <h2>Rarer openings</h2>
    <p>The <a href="${escapeHtml(ecoIndexLink.href)}">opening encyclopedia</a> lists ${ecoIndexLink.lineCount.toLocaleString('en-US')} named lines with their moves and ECO codes.</p>`
    : '';
  const viewButtons = VIEWS.map((v) => `<button type="button" data-band="${escapeHtml(v)}" aria-pressed="${v === ALL}">${escapeHtml(v === ALL ? 'All ratings' : bandLabel(v).replace('-', ' to '))}</button>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: scored.length >= 10 ? `Which Chess Opening Has the Highest Win Rate? ${scored.length} Ranked` : 'Which Chess Opening Has the Highest Win Rate?',
    description: white && black ? `The ${white.name} wins ${Math.round(white.bands[ALL].win)}% for White and the ${black.name} ${Math.round(black.bands[ALL].win)}% for Black, but it changes with rating. ${scored.length} openings ranked.` : 'Chess openings ranked by win rate at every rating, from under 1200 to 2000+, counted from Lichess games. For White and for Black.',
    canonical: absoluteUrl(OPENINGS_FILE),
    jsonLd: [breadcrumbJsonLd(crumbs), ...(listed.length > 0 ? [itemListJsonLd({ name: 'Chess openings by score, all ratings', items: listed.map((r) => ({ name: r.name, url: absoluteUrl(r.href) })) }), datasetJsonLd({
      name: 'Chess opening win rates by rating',
      description: `Win, draw and loss rates for ${scored.length} chess openings at ${BANDS.length} rating levels, counted from Lichess blitz games.`,
      url: absoluteUrl(OPENINGS_FILE),
      license: 'http://creativecommons.org/publicdomain/zero/1.0/',
      fileUrl: absoluteUrl('data/chess-opening-win-rates.csv'),
      dateModified: dataDate,
    })] : [])].join('\n  '),
    extraCss: OPENINGS_CSS,
    ogImage: socialImageUrl('openings'),
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'openings', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      ${renderBreadcrumb(crumbs)}
      <div class="rank-top">
        <div>
          <h1 class="page-title">Which chess opening has the highest win rate?</h1>
          <p class="rank-answer" id="rank-answer">${answer || 'How each opening does on Lichess, for the side that plays it.'}</p>
        </div>
        ${boardsHtml(winRates)}
      </div>
      <div class="rank-tools" id="rank-tools">
        <div class="switch switch--ratings switch--all" role="group" aria-label="Rating">${viewButtons}</div>
        <div class="switch" role="group" aria-label="Color"><button type="button" data-side="" aria-pressed="true">Both</button><button type="button" data-side="white" aria-pressed="false">White</button><button type="button" data-side="black" aria-pressed="false">Black</button></div>
      </div>
    </section>

    <p class="rank-key">Ranked by score, which is wins plus half the draws, for the side that plays the opening.</p>
    <section class="table-scroll rank-scroll" aria-label="Openings ranked by score" tabindex="0">
      <table class="rank-table">
        <caption class="sr-only" id="rank-caption">Openings ranked by score, all ratings</caption>
        <thead><tr><th scope="col" class="num rank-pos">#</th><th scope="col">Opening</th><th scope="col" class="rank-split">Won, drawn, lost</th><th scope="col" class="num rank-games">Games</th><th scope="col" class="num">Wins</th><th scope="col" class="num">Score</th></tr></thead>
        <tbody id="rank-body">${listed.length > 0 ? rankBodyHtml(winRates, ALL, null) : '<tr><td colspan="6">Not enough games in this build to rank any opening.</td></tr>'}</tbody>
      </table>
    </section>
    <p class="footnote"><span id="rank-note">${footnoteHtml(winRates, ALL)}</span> ${gamesFromText(dataDate)}.</p>
    <div class="action-row"><a class="action-link action-link--primary" href="chess-opening-tier-list.html">See it as a tier list</a><a class="action-link" href="drill.html">Practice one</a><a class="action-link" href="chess-opening-trap-quiz.html">Would you fall for these traps?</a></div>
${questions.map(([q, a]) => `
    <h2>${q}</h2>
    <p>${a}</p>`).join('\n').replace(/<p><\/p>/g, '')}

    <h2>Can&rsquo;t pick between two?</h2>
    <ul class="link-list link-list--columns">${MATCHUPS.map((m) => `<li><a href="${matchupFile(m)}">${escapeHtml(m.short[0])} vs ${escapeHtml(m.short[1])}</a></li>`).join('')}<li><a href="compare-openings.html">Any other two</a></li></ul>${worst ? `\n\n    ${worst}` : ''}

    <h2>More rankings</h2>
    <ul class="link-list"><li><a href="chess-gambit-tier-list.html">Gambits, ranked</a></li><li><a href="opening-strategy-by-time-control.html">Bullet, blitz or rapid: what changes?</a></li><li><a href="how-many-chess-openings-should-you-learn.html">How often will you get to play your opening?</a></li></ul>

    <h2>Use the numbers</h2>
    <p>The whole table is free to <a href="/${CSV_FILE}" download>download as a CSV</a>, for anything you like. A link back would be nice.</p>${ecoHtml}
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
  ${listed.length > 0 ? `<script type="application/json" id="rank-data">${JSON.stringify(rankData(winRates)).replace(/</g, '\\u003c')}</script>
  <script src="openings.js" defer></script>` : '<!-- nothing to rank in this build -->'}
</div>
</body>
</html>
`;
}

/** What openings.client.js needs to re-rank the table. A rating without enough games is left out. */
function rankData(winRates) {
  return {
    bands: BANDS,
    text: Object.fromEntries(VIEWS.map((v) => [v, { answer: answerHtml(winRates, v), note: footnoteHtml(winRates, v) }])),
    rows: winRates.rows.map((r) => ({
      name: r.name,
      side: r.side,
      href: r.href,
      moves: movesText(r),
      line: r.line.map((p) => p.uci),
      bands: Object.fromEntries(VIEWS.filter((b) => r.bands[b].score != null).map((b) => {
        const { games, win, draw, loss, score } = r.bands[b];
        return [b, { games, win, draw, loss, score }];
      })),
    })),
  };
}

module.exports = { OPENINGS_FILE, CSV_FILE, OPENINGS_CSS, renderOpeningsPage, rankBodyHtml, rankData };
