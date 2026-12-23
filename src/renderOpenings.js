'use strict';

/**
 * openings.html: every opening with enough games, ranked, at any rating. The
 * default rating is in the HTML; openings.client.js re-ranks the same rows
 * from the JSON at the foot of the page.
 */

const { atBand, bandLabel } = require('./ratingBands');
const {
  escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb, HEADER_BAND_DEFAULT,
} = require('./render');
const { openingMarkSvg } = require('./openingMark');
const { breadcrumbJsonLd, itemListJsonLd, datasetJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml, longDate } = require('./site');
const { BANDS, FIRST_MOVES, rankedRows, sanText, withThe } = require('./winRates');
const { socialImageUrl } = require('./socialImages');
const { SWITCH_CSS } = require('./ratingSwitch');

const OPENINGS_FILE = 'openings.html';
const CSV_FILE = 'data/chess-opening-win-rates.csv';

const OPENINGS_CSS = `
.rank-tools { display: none; flex-wrap: wrap; gap: var(--space-3) var(--space-4); margin: var(--space-6) 0 0; }
.js .rank-tools { display: flex; }
${SWITCH_CSS}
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
  .rank-table .rank-pos, .rank-table .rank-split { display: none; }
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
  return `<tr${row.side === 'black' ? ' class="is-black"' : ''}><td class="num rank-pos">${position}</td><td><a class="rank-name" href="${escapeHtml(row.href)}">${openingMarkSvg(row.line, { flip: row.side === 'black' })}<span><b>${displayName(row.name)}</b><span class="rank-moves">${escapeHtml(movesText(row))}<span class="rank-side">, for ${sideName(row.side)}</span></span></span></a></td><td class="rank-split">${splitBar(cell)}</td><td class="num rank-games">${cell.games.toLocaleString('en-US')}</td><td class="num rank-score">${formatPct(cell.score)}%</td></tr>`;
}

function rankBodyHtml(winRates, band, side) {
  return rankedRows(winRates, band, side).map((r, i) => rankRowHtml(r, r.bands[band], i + 1)).join('');
}

function playable(winRates, band, side) {
  return rankedRows(winRates, band, side).filter((r) => !FIRST_MOVES[r.name]);
}

function bestSentence(winRates, band) {
  const [w, b] = ['white', 'black'].map((side) => playable(winRates, band, side)[0]);
  if (!w || !b) return '';
  return `${atBand(band, true)}, the opening with the highest score for White is ${displayName(withThe(w.name))} (${formatPct(w.bands[band].score)}%), and for Black it is ${displayName(withThe(b.name))} (${formatPct(b.bands[band].score)}%).`;
}

function renderOpeningsPage({ winRates, nav, legalLinks, ecoIndexLink = null, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: OPENINGS_FILE }];
  const band = HEADER_BAND_DEFAULT;
  const scored = winRates.rows.filter((r) => BANDS.some((b) => r.bands[b].score != null));
  const short = winRates.rows.filter((r) => r.full && r.bands[band].score == null);
  const games = rankedRows(winRates, band).filter((r) => !FIRST_MOVES[r.name]).reduce((n, r) => n + r.bands[band].games, 0);
  const listed = rankedRows(winRates, band);
  const answer = bestSentence(winRates, band);
  const drawish = playable(winRates, band, null).sort((a, b) => b.bands[band].draw - a.bands[band].draw)[0];
  const questions = [];
  if (answer) {
    const climb = BANDS.map((b) => playable(winRates, b, 'black')[0] && `${displayName(withThe(playable(winRates, b, 'black')[0].name))} ${atBand(b)} (${formatPct(playable(winRates, b, 'black')[0].bands[b].score)}%)`).filter(Boolean);
    const climbWhite = BANDS.map((b) => playable(winRates, b, 'white')[0] && `${displayName(withThe(playable(winRates, b, 'white')[0].name))} ${atBand(b)} (${formatPct(playable(winRates, b, 'white')[0].bands[b].score)}%)`).filter(Boolean);
    questions.push(['Which opening has the highest win rate for White?', `By score, it is ${climbWhite.join(', ')}.`]);
    questions.push(['Which opening has the highest win rate for Black?', `By score, it is ${climb.join(', ')}. Black scores ${formatPct(winRates.average[band].black)}% on average ${atBand(band)}, so anything near 50% is a good result.`]);
    questions.push(['Which opening leads to the most draws?', `${displayName(withThe(drawish.name).replace(/^the/, 'The'))} ${atBand(band)}, and even there only ${formatPct(drawish.bands[band].draw)}% of games are drawn. Blitz games at club level almost always have a winner.`]);
    questions.push(['Should I just play the one at the top?', 'Not for that reason alone. Rare openings score well partly because opponents don’t know them, and the people who choose an opening are not the same players who choose another. Use the ranking to rule out openings that do badly at your rating, then pick the one you enjoy.']);
  }
  const shortHtml = short.length > 0
    ? `\n    <p class="footnote">Not ranked ${escapeHtml(atBand(band))} yet, with under 1,000 games: ${short.map((r) => `<a href="${escapeHtml(r.href)}">${displayName(r.name)}</a>`).join(', ')}.</p>`
    : '';
  const ecoHtml = ecoIndexLink
    ? `\n\n    <h2>Looking for a rarer line?</h2>
    <p>The <a href="${escapeHtml(ecoIndexLink.href)}">opening encyclopedia</a> has all ${ecoIndexLink.lineCount.toLocaleString('en-US')} named lines in ${ecoIndexLink.familyCount} families, with their moves and codes.</p>`
    : '';
  const bandButtons = BANDS.map((b) => `<button type="button" data-band="${escapeHtml(b)}" aria-pressed="${b === band}">${escapeHtml(bandLabel(b).replace('-', ' to '))}</button>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: scored.length >= 10 ? `Chess Opening Win Rates: ${scored.length} Openings Ranked by Rating` : 'Chess Opening Win Rates, Ranked by Rating',
    description: `Chess openings ranked by real win rate at every rating, from under 1200 to 2000+. ${listed.length > 0 ? `${scored.length} openings from Lichess games, for White and Black.` : 'From Lichess games, for White and Black.'} Free table and CSV.`,
    canonical: absoluteUrl(OPENINGS_FILE),
    jsonLd: [breadcrumbJsonLd(crumbs), ...(listed.length > 0 ? [itemListJsonLd({ name: `Chess openings by score ${atBand(band)}`, items: listed.map((r) => ({ name: r.name, url: absoluteUrl(r.href) })) }), datasetJsonLd({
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
      <h1 class="page-title">Chess opening win rates, ranked</h1>
      <p class="subtitle">${answer || 'How each opening scores in real Lichess games, for the side that plays it.'}</p>
      <div class="rank-tools" id="rank-tools">
        <div class="switch switch--ratings switch--wide" role="group" aria-label="Rating">${bandButtons}</div>
        <div class="switch" role="group" aria-label="Color"><button type="button" data-side="" aria-pressed="true">Both</button><button type="button" data-side="white" aria-pressed="false">White</button><button type="button" data-side="black" aria-pressed="false">Black</button></div>
      </div>
    </section>

    <section class="table-scroll rank-scroll" aria-label="Openings ranked by score" tabindex="0">
      <table class="rank-table">
        <caption class="sr-only" id="rank-caption">Openings ranked by score ${escapeHtml(atBand(band))}</caption>
        <thead><tr><th scope="col" class="num rank-pos">#</th><th scope="col">Opening</th><th scope="col" class="rank-split">Won, drawn, lost</th><th scope="col" class="num">Games</th><th scope="col" class="num">Score</th></tr></thead>
        <tbody id="rank-body">${listed.length > 0 ? rankBodyHtml(winRates, band, null) : '<tr><td colspan="5">Not enough games in this build to rank any opening.</td></tr>'}</tbody>
      </table>
    </section>
    <p class="footnote">Score is wins plus half the draws, for the side that plays the opening. ${games > 0 ? `${games.toLocaleString('en-US')} blitz games ${escapeHtml(atBand(band))}. ` : ''}Counted on ${longDate(dataDate)}. With 1,300 games a score can be off by about 3 points either way, with 5,000 by about 1.4.</p>${shortHtml}
    <div class="action-row"><a class="action-link action-link--primary" href="chess-opening-tier-list.html">See it as a tier list</a><a class="action-link" href="compare-openings.html">Compare two</a><a class="action-link" href="/${CSV_FILE}" download>Download the data (CSV)</a></div>
${questions.map(([q, a]) => `
    <h2>${q}</h2>
    <p>${a}</p>`).join('\n')}${ecoHtml}
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} The CSV is free to use with a link back.`, legalLinks)}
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
    rows: winRates.rows.map((r) => ({
      name: r.name,
      side: r.side,
      href: r.href,
      moves: movesText(r),
      line: r.line.map((p) => p.uci),
      bands: Object.fromEntries(BANDS.filter((b) => r.bands[b].score != null).map((b) => {
        const { games, win, draw, loss, score } = r.bands[b];
        return [b, { games, win, draw, loss, score }];
      })),
    })),
  };
}

module.exports = { OPENINGS_FILE, CSV_FILE, OPENINGS_CSS, renderOpeningsPage, rankBodyHtml, rankData };
