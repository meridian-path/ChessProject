'use strict';

const { atBand, atBands, bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb } = require('./render');
const { spriteDefsHtml, pieceAttributionHtml } = require('./boardSvg');
const { renderLineDiagram } = require('./lineDiagram');
const { breadcrumbJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { sanText, BANDS } = require('./winRates');
const { MATCHUPS, matchupFile } = require('./matchups');
const { socialImageUrl } = require('./socialImages');

const MATCHUP_CSS = `
.title-note { display: block; margin-top: var(--space-2); font: var(--weight-bold) condensed 1.5rem/1.1 var(--font-display); letter-spacing: 0; }
.duel { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: clamp(1rem, 4vw, 4rem); margin-top: var(--space-6); }
.duel h2 { margin: 0 0 var(--space-3); font: var(--type-section-lead); }
.duel p { margin: var(--space-3) 0 0; font-size: var(--text-sm); }
.duel-table { margin: var(--space-4) 0 var(--space-3); border-top: 2px solid var(--color-text); }
.duel-row { display: grid; grid-template-columns: 5.6rem 3.6rem minmax(0, 1fr) 3.6rem; gap: var(--space-3); align-items: center; padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); font-variant-numeric: tabular-nums; }
.duel-row svg { display: block; overflow: visible; }
.duel-row b { white-space: nowrap; }
.duel-row .is-ahead { font-weight: var(--weight-bold); }
.duel-row span:last-child { text-align: right; }
.duel-axis { stroke: var(--color-border-strong); stroke-width: 1; }
.duel-gap { stroke: var(--color-text); stroke-width: 3; }
.duel-a { fill: var(--color-accent-5); }
.duel-b { fill: var(--color-loss-5); }
.duel-key { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); margin: 0; font-size: var(--text-sm); }
.duel-key span::before { content: ""; display: inline-block; width: 0.8em; height: 0.8em; margin-right: 0.45em; border-radius: var(--radius-pill); background: var(--color-accent-5); }
.duel-key span + span::before { background: var(--color-loss-5); }
.verdict { display: grid; gap: var(--space-5); margin: var(--space-6) 0; }
.verdict > div { border-top: 2px solid var(--color-text); padding-top: var(--space-3); }
.verdict h3 { margin: 0 0 var(--space-2); }
.verdict p { margin: 0; }
@media (min-width: 720px) { .verdict { grid-template-columns: 1fr 1fr; gap: var(--space-7); } }
@media (max-width: 480px) { .duel-row { grid-template-columns: 5.2rem 3.1rem minmax(0, 1fr) 3.1rem; gap: var(--space-2); font-size: var(--text-sm); } }
`;

const LO = 43;
const HI = 57;

function at(row, band) {
  return row.bands[band];
}

function x(score) {
  return `${(4 + ((Math.max(LO, Math.min(HI, score)) - LO) / (HI - LO)) * 92).toFixed(2)}%`;
}

/** Bands where both openings have a score, and whether the gap is more than chance. */
function comparedBands(a, b) {
  return BANDS.map((band) => ({ band, a: at(a, band), b: at(b, band) }))
    .filter((r) => r.a.score != null && r.b.score != null)
    .map((r) => ({ ...r, clear: Math.abs(r.a.score - r.b.score) > Math.sqrt(r.a.half ** 2 + r.b.half ** 2) }));
}

function answerText(a, b, short, bands) {
  if (bands.length === 0) return 'There are not enough games with both yet to say which one scores better.';
  const side = sideName(a.side);
  const clearA = bands.filter((r) => r.clear && r.a.score > r.b.score);
  const clearB = bands.filter((r) => r.clear && r.b.score > r.a.score);
  const list = (rows) => atBands(rows.map((r) => r.band));
  const main = bands.find((r) => r.band === '1600-1800') || bands[0];
  const numbers = `${atBand(main.band, true)}, ${side} scores ${formatPct(main.a.score)}% with the ${short[0]} and ${formatPct(main.b.score)}% with the ${short[1]}.`;
  if (clearA.length === 0 && clearB.length === 0) return `${numbers} That’s within the margin of error, and so is every other rating.`;
  if (clearA.length > 0 && clearB.length > 0) return `${numbers} The ${short[0]} does clearly better ${list(clearA)}, the ${short[1]} ${list(clearB)}.`;
  const [winner, rows] = clearA.length > 0 ? [short[0], clearA] : [short[1], clearB];
  return `${numbers} The ${winner} does clearly better ${rows.length === bands.length ? 'at every rating' : list(rows)}${rows.length === bands.length ? '.' : '. At other ratings it’s too close to say.'}`;
}

function renderMatchupPage({ matchup, a, b, nav, legalLinks, dataDate, drillPages = {} }) {
  const [shortA, shortB] = matchup.short;
  const file = matchupFile(matchup);
  const plain = `${a.name} vs ${b.name}`;
  const title = `${plain}: Which Scores Better?`.length <= 70 ? `${plain}: Which Scores Better?` : `${shortA} vs ${shortB}: Which Scores Better?`;
  const bands = comparedBands(a, b);
  const main = bands.find((r) => r.band === '1600-1800') || bands[0];
  const description = main
    ? `${shortA} or ${shortB}? ${formatPct(main.a.score) === formatPct(main.b.score) ? `Both score ${formatPct(main.a.score)}% for ${sideName(a.side)}` : `${sideName(a.side)} scores ${formatPct(main.a.score)}% and ${formatPct(main.b.score)}% with them`} ${atBand(main.band)}. Scores at every rating, and how the two openings differ.`
    : `${shortA} or ${shortB}? What each one leads to, who it suits, and how it scores in Lichess games.`;
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: nav.openings }, { label: `${shortA} vs ${shortB}`, href: file }];
  const flip = a.side === 'black';
  const half = (row) => {
    const moves = sanText(row.line);
    return `<div>
          <h2><a href="${escapeHtml(row.href)}">${displayName(row.name)}</a></h2>
          ${renderLineDiagram(row.line, { flip, label: `${row.name}: ${moves}` })}
          <p>${escapeHtml(moves)}</p>
        </div>`;
  };
  const rows = bands.map((r) => {
    const aheadA = r.clear && r.a.score > r.b.score;
    const aheadB = r.clear && r.b.score > r.a.score;
    return `<div class="duel-row"><b>${escapeHtml(bandLabel(r.band))}</b><span${aheadA ? ' class="is-ahead"' : ''}>${formatPct(r.a.score)}%</span><svg width="100%" height="30" aria-hidden="true" focusable="false"><line class="duel-axis" x1="0" x2="100%" y1="15" y2="15"/><line class="duel-axis" x1="50%" x2="50%" y1="4" y2="26"/><line class="duel-gap" x1="${x(r.a.score)}" x2="${x(r.b.score)}" y1="15" y2="15"/><circle class="duel-a" cx="${x(r.a.score)}" cy="15" r="9"/><circle class="duel-b" cx="${x(r.b.score)}" cy="15" r="9"/></svg><span${aheadB ? ' class="is-ahead"' : ''}>${formatPct(r.b.score)}%</span></div>`;
  }).join('\n      ');
  const others = MATCHUPS.filter((m) => m !== matchup && [m.a, m.b].some((s) => s === matchup.a || s === matchup.b));
  const sheet = flip ? 'pink' : 'canary';
  const numbersHtml = bands.length > 0
    ? `<h2>The score at each rating</h2>
    <p class="duel-key"><span>${escapeHtml(shortA)}</span><span>${escapeHtml(shortB)}</span></p>
    <div class="duel-table">
      ${rows}
    </div>
    <p class="footnote">Score is wins plus half the draws, for ${sideName(a.side)}. The middle line is 50%. Bold means the difference is too big to be luck. Based on ${bands.reduce((n, r) => n + r.a.games + r.b.games, 0).toLocaleString('en-US')} Lichess blitz games.</p>

    `
    : '';
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical: absoluteUrl(file), ogType: 'article', jsonLd: breadcrumbJsonLd(crumbs), extraCss: MATCHUP_CSS, ogImage: socialImageUrl(matchup.slug) })}
<body>
<div class="page">
  ${renderHeader(nav, 'compare', { sheet })}
  <main id="main-content">
    <section class="sheet sheet--${sheet}">
      ${renderBreadcrumb(crumbs)}
      <h1 class="page-title">${escapeHtml(shortA)} vs ${escapeHtml(shortB)} <span class="title-note">which one scores better?</span></h1>
      <p class="subtitle">${escapeHtml(answerText(a, b, matchup.short, bands))}</p>
      <div class="duel">
        ${half(a)}
        ${half(b)}
      </div>
    </section>

    ${numbersHtml}<h2>How they differ</h2>
    ${matchup.text.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n    ')}

    <div class="verdict">
      <div><h3>Pick the ${escapeHtml(shortA)} if</h3><p>${escapeHtml(matchup.pickA)}</p></div>
      <div><h3>Pick the ${escapeHtml(shortB)} if</h3><p>${escapeHtml(matchup.pickB)}</p></div>
    </div>

    <div class="action-row"><a class="action-link action-link--primary" href="${escapeHtml(a.href)}">${displayName(a.name)}</a><a class="action-link action-link--primary" href="${escapeHtml(b.href)}">${displayName(b.name)}</a>${[[a, shortA], [b, shortB]].filter(([row]) => drillPages[row.slug]).map(([row, short]) => `<a class="action-link" href="${escapeHtml(drillPages[row.slug])}">Practice the ${escapeHtml(short)}</a>`).join('')}</div>

    <h2>Similar comparisons</h2>
    <ul class="link-list">${others.map((m) => `<li><a href="${matchupFile(m)}">${escapeHtml(m.short[0])} or ${escapeHtml(m.short[1])}?</a></li>`).join('')}<li><a href="compare-openings.html">Compare any two openings</a></li></ul>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} ${pieceAttributionHtml()}`, legalLinks)}
  ${spriteDefsHtml()}
</div>
</body>
</html>
`;
}

module.exports = { MATCHUP_CSS, renderMatchupPage, comparedBands, answerText };
