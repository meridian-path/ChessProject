'use strict';

/**
 * A small chart of one opening's results that anyone can put on their own
 * page: a club site, a coach's blog, a forum post. Each opening page offers
 * the snippet. The framed page is noindex and points its canonical at the
 * real one, so it never competes with it in search.
 */

const { bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName } = require('./render');
const { openingMarkSvg } = require('./openingMark');
const { absoluteUrl } = require('./site');
const { BANDS, sanText } = require('./winRates');

const EMBED_HEIGHT = 330;

function embedFile(slug) {
  return `embed/${slug}.html`;
}

/**
 * The credit under the chart uses the site's name and is marked nofollow.
 * Google's spam rules name keyword links handed out in widgets, so this one
 * is only there for readers.
 */
function embedSnippet(row) {
  const page = absoluteUrl(row.href);
  return `<iframe src="${absoluteUrl(embedFile(row.slug))}" title="${row.name} win rate by rating" width="100%" height="${EMBED_HEIGHT}" style="border:0;max-width:560px" loading="lazy"></iframe>\n<p>${row.name} results by rating, from <a href="${page}" rel="nofollow">Repertoire Builder</a></p>`;
}

function renderEmbedPage(row) {
  const rows = BANDS.map((band) => {
    const c = row.bands[band];
    if (c.score == null) return `<tr><th scope="row">${escapeHtml(bandLabel(band))}</th><td colspan="2">Not enough games</td></tr>`;
    return `<tr><th scope="row">${escapeHtml(bandLabel(band))}</th><td><svg viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${formatPct(c.win)}% won, ${formatPct(c.draw)}% drawn, ${formatPct(c.loss)}% lost"><path d="M0 0h${c.win}v10H0z"/><path class="d" d="M${c.win} 0h${c.draw}v10h-${c.draw}z"/></svg></td><td class="n">${formatPct(c.score)}%</td></tr>`;
  }).join('');
  const sheet = row.side === 'white' ? '#FFEAB0' : '#FFB6C4';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${displayName(row.name)} win rate by rating</title>
  <link rel="canonical" href="${absoluteUrl(row.href)}">
  <style>
    body { margin: 0; padding: 16px 18px; background: ${sheet}; color: #141310; font: 15px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; --mark-core: #fff; }
    header { display: grid; grid-template-columns: 84px 1fr; gap: 14px; align-items: center; }
    h1 { margin: 0; font: bold condensed 28px/1 Bahnschrift, "DIN Condensed", "Roboto Condensed", sans-serif-condensed, "Arial Narrow", sans-serif; }
    p { margin: 4px 0 0; }
    a { color: inherit; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; border-top: 2px solid; }
    th, td { padding: 7px 0; border-bottom: 1px solid; text-align: left; font-variant-numeric: tabular-nums; }
    th { width: 84px; }
    .n { width: 58px; text-align: right; font-weight: bold; }
    td svg { display: block; width: 100%; height: 12px; background: #fff; outline: 1.5px solid; }
    td svg .d { fill: #999894; }
    .opening-mark { width: 100%; overflow: visible; }
    .mk path, .mk circle { fill: none; stroke-linecap: round; stroke-linejoin: round; }
    .mk-field { stroke: currentColor; stroke-width: 1.2; stroke-linecap: round; opacity: 0.4; }
    .mk .mk-case { stroke: currentColor; stroke-width: 5.6; }
    .mk circle.mk-case { stroke-width: 2.8; fill: currentColor; }
    .mk .mk-core { stroke: var(--mark-core); stroke-width: 2.8; }
    .mk .mk-line { stroke: currentColor; stroke-width: 4.4; }
    .mk .mk-dot { fill: currentColor; stroke: none; }
    .mk-w .mk-dot { fill: var(--mark-core); }
  </style>
</head>
<body>
  <header>${openingMarkSvg(row.line, { flip: row.side === 'black' })}<div><h1>${displayName(row.name)}</h1><p>${escapeHtml(sanText(row.line))}<br>Score for ${sideName(row.side)} by rating</p></div></header>
  <table><tbody>${rows}</tbody></table>
  <p><a href="${absoluteUrl(row.href)}" target="_blank" rel="noopener">Repertoire Builder</a>, from Lichess games</p>
</body>
</html>
`;
}

module.exports = { EMBED_HEIGHT, embedFile, embedSnippet, renderEmbedPage };
