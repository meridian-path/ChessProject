'use strict';

const { atBand, bandLabel, bandSlug } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb, HEADER_BAND_DEFAULT } = require('./render');
const { fieldDots, markStrokes } = require('./openingMark');
const { breadcrumbJsonLd, itemListJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { BANDS, PRIOR_GAMES, TIERS, tierList, withThe } = require('./winRates');
const { socialImageUrl } = require('./socialImages');

const TIER_LIST_FILE = 'chess-opening-tier-list.html';

const TIER_CSS = `
.tier-head { padding-bottom: 0; }
.tier-switch { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-5); }
.tier-switch a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--space-4); border: 1.5px solid currentColor; font-weight: var(--weight-medium); text-decoration: none; }
.tier-switch a[aria-current="true"] { background: var(--on-sheet); color: var(--sheet); }
.js .tier-band:not(.is-on) { display: none; }
.tier-row { display: grid; grid-template-columns: clamp(3rem, 9vw, 7rem) minmax(0, 1fr); border-top: 2px solid var(--on-sheet); }
.tier-letter { font: var(--weight-bold) condensed clamp(3.5rem, 10vw, 7.5rem)/0.95 var(--font-display); padding-top: var(--space-3); }
.tier-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(46%, 128px), 1fr)); gap: var(--space-3) var(--space-4); padding: var(--space-4) 0 var(--space-5); }
.tier-tiles p { grid-column: 1 / -1; margin: 0; align-self: center; }
.tier-tile { min-width: 0; text-decoration: none; overflow-wrap: break-word; }
.sheet a.tier-tile { color: inherit; }
.tier-tile b { display: block; font: var(--weight-bold) condensed 1.25rem/1.05 var(--font-display); }
.tier-tile span { font-size: var(--text-sm); }
@media (max-width: 560px) { .tier-games { display: none; } }
.tier-tile:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.tier-band h2 { font: var(--type-section-lead); margin: 0 0 var(--space-4); }
.tier-rules { display: grid; grid-template-columns: auto 1fr; gap: var(--space-1) var(--space-4); margin: var(--space-3) 0; }
.tier-rules dt { font-weight: var(--weight-bold); }
.tier-rules dd { margin: 0; }
`;

function topOf(winRates, band, side) {
  const tier = tierList(winRates, band, side).find((t) => t.rows.length > 0);
  return tier ? tier.rows[0] : null;
}

function renderTierListPage({ winRates, nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: nav.openings }, { label: 'Tier list', href: TIER_LIST_FILE }];
  const used = new Map();
  const tile = (row, band) => {
    used.set(row.slug, row);
    const cell = row.bands[band];
    return `<a class="tier-tile" href="${escapeHtml(row.href)}"><svg class="opening-mark" viewBox="0 0 80 80" aria-hidden="true" focusable="false"><use href="#m-${escapeHtml(row.slug)}"/></svg><b>${displayName(row.name)}</b><span>${formatPct(cell.score)}%<span class="tier-games">, ${cell.games.toLocaleString('en-US')} games</span></span></a>`;
  };
  const sideHtml = (band, side) => {
    const tiers = tierList(winRates, band, side);
    const sheet = side === 'white' ? 'canary' : 'pink';
    if (tiers.every((t) => t.rows.length === 0)) return '';
    return `<section class="sheet sheet--${sheet}">
        <h2>Openings for ${sideName(side)} ${escapeHtml(atBand(band))}</h2>
        ${tiers.map((t) => `<div class="tier-row"><div class="tier-letter">${t.tier}</div><div class="tier-tiles">${t.rows.length > 0 ? t.rows.map((r) => tile(r, band)).join('') : '<p>None at this rating.</p>'}</div></div>`).join('\n        ')}
      </section>`;
  };
  const bandHtml = BANDS.map((band) => `<div class="tier-band${band === HEADER_BAND_DEFAULT ? ' is-on' : ''}" id="at-${bandSlug(band)}">
      ${['white', 'black'].map((side) => sideHtml(band, side)).filter(Boolean).join('\n      ') || '<p>Not enough games at this rating yet.</p>'}
    </div>`).join('\n    ');
  const symbols = [...used.values()].map((r) => `<g id="m-${escapeHtml(r.slug)}">${fieldDots()}${markStrokes(r.line, { flip: r.side === 'black' })}</g>`).join('');

  const answers = BANDS.map((band) => {
    const [w, b] = ['white', 'black'].map((side) => topOf(winRates, band, side));
    if (!w || !b) return '';
    return `<tr><th scope="row">${escapeHtml(bandLabel(band))}</th><td><a href="${escapeHtml(w.href)}">${displayName(w.name)}</a>, ${formatPct(w.bands[band].score)}%</td><td><a href="${escapeHtml(b.href)}">${displayName(b.name)}</a>, ${formatPct(b.bands[band].score)}%</td></tr>`;
  }).filter(Boolean).join('');
  const [bestWhite, bestBlack] = ['white', 'black'].map((side) => topOf(winRates, HEADER_BAND_DEFAULT, side));
  const answer = bestWhite && bestBlack
    ? `At ${HEADER_BAND_DEFAULT} ${displayName(withThe(bestWhite.name))} comes out on top for White and ${displayName(withThe(bestBlack.name))} for Black. The tiers are worked out from win rates, so don&rsquo;t blame me for where yours landed.`
    : 'The tiers are worked out from win rates.';
  const listed = ['white', 'black'].flatMap((side) => tierList(winRates, HEADER_BAND_DEFAULT, side).flatMap((t) => t.rows));
  const answersHtml = answers
    ? `<h2>The best opening at each rating</h2>
    <section class="table-scroll" aria-label="Best opening at each rating" tabindex="0"><table><thead><tr><th scope="col">Rating</th><th scope="col">For White</th><th scope="col">For Black</th></tr></thead><tbody>${answers}</tbody></table></section>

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
  ${renderHeader(nav, 'tiers', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary tier-head">
      ${renderBreadcrumb(crumbs)}
      <h1 class="page-title">Chess opening tier list</h1>
      <p class="subtitle">${answer}</p>
      <nav class="tier-switch" aria-label="Rating">${BANDS.map((band) => `<a href="#at-${bandSlug(band)}" data-band="${escapeHtml(band)}"${band === HEADER_BAND_DEFAULT ? ' aria-current="true"' : ''}>${escapeHtml(bandLabel(band))}</a>`).join('')}</nav>
    </section>
    ${bandHtml}

    ${answersHtml}<h2>How the tiers are decided</h2>
    <p>I compare each opening with the average score for its color at that rating. White wins more often than Black, so the two colors have separate lists.</p>
    <dl class="tier-rules">${TIERS.map((t) => `<dt>${t.tier}</dt><dd>${escapeHtml(t.note)}</dd>`).join('')}</dl>
    <p>An opening with few games can look great by luck, so small samples get pulled toward the average first. With ${PRIOR_GAMES.toLocaleString('en-US')} games an opening keeps half of its own result, and with 9,000 it keeps nine tenths. Anything under 1,000 games at a rating isn&rsquo;t ranked there.</p>
    <p>Take the rare ones near the top with a grain of salt. They often score well because the opponent has never seen them before, and that wears off at higher ratings. There&rsquo;s more about the counting on the <a href="methodology.html">methodology page</a>.</p>
    <div class="action-row"><a class="action-link action-link--primary" href="openings.html">See the full ranking</a><a class="action-link" href="daily.html">Test yourself on it</a></div>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)}`, legalLinks)}
  <svg class="sprite-defs-hidden" aria-hidden="true" focusable="false"><defs>${symbols}</defs></svg>
  <script src="tiers.js" defer></script>
</div>
</body>
</html>
`;
}

module.exports = { TIER_LIST_FILE, TIER_CSS, renderTierListPage };
