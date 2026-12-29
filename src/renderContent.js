'use strict';

/**
 * Markup for the content layer: board diagrams, opening pages, the openings
 * hub, editorial guide articles, the guides hub, and the FAQ page.
 * Deliberately a SEPARATE module from render.js (which is concatenated
 * verbatim into the browser bundle -- see that file's own header comment) --
 * this module MAY require() render.js/site.js/chessPosition.js because it is
 * never bundled into anything that runs in a visitor's browser; every
 * content page is fully pre-rendered static HTML with zero client-side JS.
 *
 * Titles, meta descriptions, and canonical links are in scope on every page
 * type here -- they were never treated as optional, since a page without
 * them isn't a finished page. JSON-LD structured data (BreadcrumbList on
 * every page below that renders a visible breadcrumb, Article on guide
 * pages, FAQPage on the FAQ page) is built via src/structuredData.js and
 * passed through renderDocumentHead's `jsonLd` param -- each block mirrors
 * only what that same page already renders visibly, never anything extra.
 */

const { atBand, bandLabel, bandSlug, gamesCountText } = require('./ratingBands');
const { escapeHtml, displayName, sideName, formatPct, renderDocumentHead, renderHeader, renderFooter, wrapTable, renderSheetHead, renderBreadcrumb, HEADER_BAND_OPTIONS } = require('./render');
const { SITE_NAME, SITE_AUTHOR, BUILD_DATE, absoluteUrl, dataSourceHtml, lastChanged, longDate, pageTitle } = require('./site');
const { breadcrumbJsonLd, articleJsonLd, faqPageJsonLd, datasetJsonLd } = require('./structuredData');
const { spriteDefsHtml, renderBoardDiagram, pieceAttributionHtml } = require('./boardSvg');
const { formatInterval } = require('./stats');
const { OPENING_HERO_CSS, renderOpeningHero } = require('./renderOpeningHero');
const { OPENING_VIDEOS } = require('./openingVideos');
const { VIDEO_CSS, lessonHtml } = require('./videoLesson');
const { embedSnippet } = require('./renderEmbed');
const { MATCHUPS, matchupFile, matchupsFor } = require('./matchups');
const { TRAPS } = require('./openingTraps');
const { socialImageUrl } = require('./socialImages');
const { sanText } = require('./winRates');

// Half-width (percentage points) at or above which a confidence interval is
// wide enough to change the reading, per spec WS-3.3 section 3.2 -- the
// row also gets a visible "wide interval, small sample" note, not just the
// .ci figure, since a technically-present-but-visually-ignorable interval
// is disclosure theatre (the spec's own words).
//
// Site-audit fix (2026-08-29): 1.0pp fired on rows the site's own homepage
// presents with no caveat at all (e.g. n=7,493, +/-1.1pp) -- a half-width
// this small doesn't change the reading, so calling it "wide" was simply
// false, and firing on nearly every row trained readers to ignore the note
// entirely, burying the rows that actually deserve it (e.g. n=192,
// +/-7.0pp). 3.0pp is the real dividing line: at typical opening-page score
// rates (~45-55%), that's roughly where a band's row starts trading places
// with a neighboring band under repeated sampling -- i.e. where the caution
// is factually earned, not just present. Keep this in sync with
// compareOpeningsShared.js's own copy of the same constant.
const WIDE_INTERVAL_THRESHOLD_PP = 3.0;

/**
 * The exact markup spec section 3.2 requires for a rate/score with a
 * confidence interval: the point value's sibling `.ci` span (a de-
 * emphasized "±0.4"), and a `.sr-only` span spelling out the full interval
 * and sample size for assistive tech -- never `title=`, which design-
 * standards.md notes isn't reliably exposed to screen readers. Returns ''
 * when there's no interval to show (a suppressed/missing number), so a
 * caller can always concatenate this right after its own point-value markup
 * with no extra branching.
 *
 * Split into renderCIVisible/renderCISr (craft-audit fix, item 3): the
 * visible `.ci` span is now `aria-hidden="true"`, since its own sr-only
 * sibling already speaks the same number in full -- without aria-hidden,
 * assistive tech announced BOTH the terse "±X.X" figure and its own
 * expansion back to back, which is what the audit flagged. renderCI() below
 * still concatenates both pieces immediately (unchanged output for every
 * existing caller); a caller that needs the sr-only sentence to land at the
 * END of a longer sentence instead (so it isn't read out
 * mid-clause) calls renderCIVisible()/renderCISr() separately.
 *
 * @param {object} opts
 * @param {number|null} halfWidthPct half-width in PERCENTAGE POINTS (not a
 *   fraction) -- every caller in this codebase already computes this shape
 *   (processRepertoire.js's winCI/drawCI/lossCI, processOpenings.js's
 *   scoreForSideCI/scoreCI), so this function multiplies nothing itself.
 * @param {string} srLabel e.g. "White win rate" -- prefixed onto the
 *   sr-only sentence so a screen-reader user knows which figure this
 *   interval belongs to.
 * @param {number|null} lowPct
 * @param {number|null} highPct
 * @param {number} sampleSize
 */
function renderCIVisible({ halfWidthPct, lowPct, highPct }) {
  if (halfWidthPct == null || lowPct == null || highPct == null) return '';
  return `<span class="ci" aria-hidden="true"> ${escapeHtml(formatInterval(halfWidthPct / 100))}</span>`;
}

function renderCISr({ halfWidthPct, srLabel, lowPct, highPct, sampleSize }) {
  if (halfWidthPct == null || lowPct == null || highPct == null) return '';
  const srText = `${escapeHtml(srLabel)}: 95 percent confidence interval ${formatPct(lowPct)} to ${formatPct(highPct)} percent, ${sampleSize.toLocaleString()} games.`;
  return `<span class="sr-only">${srText}</span>`;
}

function renderCI(opts) {
  return renderCIVisible(opts) + renderCISr(opts);
}

/**
 * The visible "wide interval, small sample" note spec section 3.2 requires
 * whenever a displayed interval's half-width is >= WIDE_INTERVAL_THRESHOLD_PP
 * -- a disclosure a caller can drop right after its own table row/figure.
 * Returns '' below the threshold (or with no interval at all), so it's
 * always safe to concatenate unconditionally.
 */
function wideIntervalNote(halfWidthPct) {
  if (typeof halfWidthPct !== 'number' || halfWidthPct < WIDE_INTERVAL_THRESHOLD_PP) return '';
  return '<span class="wide-interval-note">Small sample, so read this one loosely.</span>';
}

// PIECE_GLYPH removed: its one
// remaining consumer was the Italian Game drill's own unicode-glyph board
// (the old drill page's now-removed renderDrillBoard/pieceSpanHtml). Grep
// confirmed zero remaining requires of this export before deleting it.

// This module's pages are always part of the static build (never dynamic
// dev-server routes -- see this file's own header comment), so unlike
// render.js's renderRepertoirePage(), these footer links can be hardcoded to
// the static compliance-page filenames directly rather than threaded
// through as a parameter. Keep in sync with buildStatic.js's LEGAL_LINKS,
// which points at the same three flat filenames.
const CONTENT_LEGAL_LINKS = { privacy: 'privacy.html', about: 'about.html', contact: 'contact.html', methodology: 'methodology.html', faq: 'chess-opening-faq.html' };

/**
 * @param {Record<string,string>} board square -> FEN piece letter (see chessPosition.js)
 * @param {{flip?: boolean, label: string}} opts `label` becomes both the
 *   aria-label and the visible figcaption text -- nothing on this page is
 *   diagram-only, so a missing piece render degrades to "diagram missing",
 *   never "content missing".
 *
 * Phase 7c: renders real Cburnett SVG piece artwork (src/boardSvg.js)
 * instead of the old per-platform Unicode glyph + text-shadow hack this
 * function used before -- same `.board`/`.board-sq` markup and
 * `--color-board-light`/`--color-board-dark` tokens, so no other CSS
 * changed. Includes the page-level sprite-definitions block (spriteDefsHtml())
 * inline since exactly one board renders per content page today; a future
 * page with more than one board must call spriteDefsHtml() itself, once,
 * and pass a board-only render instead (see boardSvg.js's own header
 * comment).
 */
function renderBoard(board, opts = {}) {
  return `${spriteDefsHtml()}${renderBoardDiagram(board, opts)}`;
}


/**
 * @param {Array<{label:string, href:string, note?:string}>} items
 */
function renderRelated(items, heading = 'Related') {
  if (!items || items.length === 0) return '';
  const cards = items
    .map(
      (i) => `<div class="card card--nav"><h3><a href="${escapeHtml(i.href)}">${displayName(i.label)}</a></h3>${
        i.note ? `<p>${displayName(i.note)}</p>` : ''
      }</div>`
    )
    .join('');
  return `<section><h2>${escapeHtml(heading)}</h2><div class="card-grid">${cards}</div></section>`;
}

function formatGamesAbbrev(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

/** "1.e4 e5 2.Nf3 Nc6 3.Bc4" style move text from an openings.js `line` array. */
function formatSanLine(line) {
  return line
    .map((ply, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}.${ply.san}` : ply.san))
    .join(' ');
}

function lichessAnalysisUrl(line) {
  return `https://lichess.org/analysis/pgn/${encodeURIComponent(formatSanLine(line))}`;
}

/**
 * The page's short answer: at which rating the opening scores best, or that
 * rating makes no measurable difference when the best and worst bands sit
 * inside each other's margin of error.
 */
/** The usual rating, or for a rare opening the one with the most games. */
function countedBand(model) {
  const counted = model.bands.filter((b) => b.enoughData).sort((a, b) => b.games - a.games);
  return counted.find((b) => b.band === model.defaultBand) || counted[0] || null;
}

function bandVerdictHtml(model) {
  const bands = model.bands.filter((b) => b.enoughData && b.scoreForSide != null);
  if (bands.length < 2) return '';
  const best = bands.reduce((a, b) => (b.scoreForSide > a.scoreForSide ? b : a));
  const worst = bands.reduce((a, b) => (b.scoreForSide < a.scoreForSide ? b : a));
  const side = model.side === 'white' ? 'White' : 'Black';
  const clear = best.scoreForSide - worst.scoreForSide > (best.scoreForSideCI || 0) + (worst.scoreForSideCI || 0);
  const text = clear
    ? `${side} does best with it ${escapeHtml(atBand(best.band))}, with ${formatPct(best.scoreForSide)}%, and worst ${escapeHtml(atBand(worst.band))}, with ${formatPct(worst.scoreForSide)}%.`
    : `${side} scores about the same with it at ${bands.length === model.bands.length ? 'every rating' : `the ${bands.length} ratings with enough games`}, between ${formatPct(worst.scoreForSide)}% and ${formatPct(best.scoreForSide)}%.`;
  const main = countedBand(model);
  const win = main ? (model.side === 'white' ? main.whitePct : main.blackPct) : null;
  const plain = win == null ? '' : ` ${escapeHtml(atBand(main.band))[0].toUpperCase()}${escapeHtml(atBand(main.band)).slice(1)}, ${side} wins ${formatPct(win)}% of the games and draws ${formatPct(main.drawPct)}%.`;
  return `<p class="opening-verdict">${text}${plain}</p>
        `;
}

/**
 * Answers "what rating is this opening for?": how often it appears at each
 * rating, and whether that rises or falls as players improve.
 */
function popularityHtml(model, bandTotals, reach) {
  const shares = model.bands
    .map((b) => {
      const t = bandTotals[b.band];
      const all = t ? t.white + t.draws + t.black : 0;
      return all > 0 && b.games > 0 ? { band: b.band, pct: (b.games / all) * 100 } : null;
    })
    .filter(Boolean);
  if (shares.length < 2) return '';
  const [first, last] = [shares[0], shares[shares.length - 1]];
  const ratio = last.pct / first.pct;
  const trend = ratio > 1.25 ? 'so stronger players use it more.' : (ratio < 0.8 ? 'so people drop it as they improve.' : 'which is about the same.');
  const pct = (n) => (n >= 1 ? n.toFixed(1) : n.toFixed(2));
  // Too rare at some ratings to have been counted at all.
  const unseen = model.bands.filter((b) => !b.games).map((b) => atBand(b.band));
  const rare = unseen.length > 0 ? ` Almost nobody plays it ${escapeHtml(unseen.join(' or '))}.` : '';
  return `
      <section>
        <h2>Who plays it?</h2>
        <p>The ${displayName(model.name)} comes up in ${pct(first.pct)}% of games ${escapeHtml(atBand(first.band))} and ${pct(last.pct)}% ${escapeHtml(atBand(last.band))}, ${trend}${rare}</p>${reach ? `
        <h2>How often will you get it?</h2>
        <p>${escapeHtml(reach)}</p>` : ''}
      </section>`;
}

function lichessOpeningUrl(name) {
  return `https://lichess.org/opening/${encodeURIComponent(name.replace(/\s+/g, '_'))}`;
}

/**
 * @param {{large?: boolean, ci?: {games:number, winCI:number|null, drawCI:number|null,
 *   lossCI:number|null, winLow:number|null, winHigh:number|null, drawLow:number|null,
 *   drawHigh:number|null, lossLow:number|null, lossHigh:number|null}}} [opts]
 *   `large` widens the bar to fill its cell (`.wdl-bar--lg`, render.js),
 *   used only for the one hero table per opening page (renderBandsTable
 *   below). The adjacent percentages (.wdl-label) always render too, so
 *   color is never the sole encoding. `ci`, when given (spec WS-3.3
 *   section 3.2), adds a `.ci` half-width span plus a `.sr-only` full-
 *   interval sentence after EACH of win/draw/loss, and a visible
 *   "wide interval" note when any of the three is wide enough to matter --
 *   see renderCI()/wideIntervalNote() above. Omitted entirely (undefined)
 *   is a fully backward-compatible no-CI render, unchanged from before this
 *   field existed.
 *
 * Rendered as an inline <svg> with three <rect> segments on a 0-100 viewBox
 * (x/width map directly to the percentages), not <span style="width:X%">.
 * Each segment's width is a real per-row data value, and there is no way to
 * express that as a static CSS class -- but html-validate's no-inline-style
 * rule flags any `style` attribute outright, on any element. SVG rect x/
 * width are geometry attributes, not the flagged `style` attribute, so this
 * keeps the exact same stacked-percentage-bar visual with zero inline
 * styles. The <svg><title> child (not the HTML `title` attribute, which
 * `aria-label-misuse` would flag on a non-widget/landmark element) is both
 * the accessible name and the native hover tooltip.
 */
function wdlBar(winPct, drawPct, lossPct, title, opts = {}) {
  if (winPct == null) return '<span class="wdl-label">not enough games</span>';
  const barClass = opts.large ? 'wdl-bar wdl-bar--lg' : 'wdl-bar';
  const drawX = winPct;
  const lossX = winPct + drawPct;
  const c = opts.ci;
  const winCI = c ? renderCI({ halfWidthPct: c.winCI, srLabel: 'Win rate', lowPct: c.winLow, highPct: c.winHigh, sampleSize: c.games }) : '';
  const drawCI = c ? renderCI({ halfWidthPct: c.drawCI, srLabel: 'Draw rate', lowPct: c.drawLow, highPct: c.drawHigh, sampleSize: c.games }) : '';
  const lossCI = c ? renderCI({ halfWidthPct: c.lossCI, srLabel: 'Loss rate', lowPct: c.lossLow, highPct: c.lossHigh, sampleSize: c.games }) : '';
  // suppressWideNote: renderBandsTable's row has a SECOND CI figure
  // (scoreForSide, not part of win/draw/loss) and needs to fold both into
  // one combined once-per-row note rather than this bar rendering its own
  // -- see that function's own comment. Every other caller (e.g.
  // renderTopRepliesTable) has no second figure, so leaves this default.
  const wideNote = c && !opts.suppressWideNote ? wideIntervalNote(Math.max(c.winCI || 0, c.drawCI || 0, c.lossCI || 0)) : '';
  return `<svg class="${barClass}" viewBox="0 0 100 12" preserveAspectRatio="none" role="img"><title>${escapeHtml(title)}</title><rect class="wdl-seg--win" x="0" y="0" width="${winPct}" height="12"></rect><rect class="wdl-seg--draw" x="${drawX}" y="0" width="${drawPct}" height="12"></rect><rect class="wdl-seg--loss" x="${lossX}" y="0" width="${lossPct}" height="12"></rect></svg>
    <span class="wdl-label">${formatPct(winPct)}%${winCI} / ${formatPct(drawPct)}%${drawCI} / ${formatPct(lossPct)}%${lossCI}</span>${wideNote}`;
}

/** Opens the builder with an opening's moves already in. */
function builderUrl({ name, side, line }) {
  return `repertoire-builder.html#moves=${line.map((p) => p.uci).join(',')}&color=${side}&name=${encodeURIComponent(name)}`;
}

function renderBandsTable(model) {
  const rows = model.bands
    .map((b) => {
      if (!b.enoughData) {
        return `<tr data-band="${escapeHtml(b.band)}"><td>${escapeHtml(bandLabel(b.band))}</td><td class="num">${gamesCountText(b.games)}</td><td colspan="4" class="rep-pct">Not enough games yet.</td></tr>`;
      }
      // buildOpeningModel only stores the Wilson HALF-WIDTH per band rate
      // (whiteCI/drawCI/blackCI), not the exact (slightly asymmetric) low/
      // high bounds moveStatsFromExplorerResponse computes per-move -- a
      // symmetric pct+/-half reconstruction here is a disclosed, minor
      // approximation for the sr-only sentence's "X to Y" wording only; the
      // displayed +/-half figure itself (what a sighted reader actually
      // sees) is always the exact Wilson value.
      const bandLowHigh = (pct, half) => (half == null ? { low: null, high: null } : { low: Number((pct - half).toFixed(1)), high: Number((pct + half).toFixed(1)) });
      const whiteLH = bandLowHigh(b.whitePct, b.whiteCI);
      const drawLH = bandLowHigh(b.drawPct, b.drawCI);
      const blackLH = bandLowHigh(b.blackPct, b.blackCI);
      const black = model.side === 'black';
      const [winPct, lossPct, winCI, lossCI, winLH, lossLH] = black
        ? [b.blackPct, b.whitePct, b.blackCI, b.whiteCI, blackLH, whiteLH]
        : [b.whitePct, b.blackPct, b.whiteCI, b.blackCI, whiteLH, blackLH];
      const bar = wdlBar(winPct, b.drawPct, lossPct, `${sideName(model.side)} won ${formatPct(winPct)}%, drew ${formatPct(b.drawPct)}%, lost ${formatPct(lossPct)}%`, {
        large: true,
        suppressWideNote: true,
        ci: {
          games: b.games, winCI, drawCI: b.drawCI, lossCI,
          winLow: winLH.low, winHigh: winLH.high, drawLow: drawLH.low, drawHigh: drawLH.high, lossLow: lossLH.low, lossHigh: lossLH.high,
        },
      });
      const scoreCI = renderCI({
        halfWidthPct: b.scoreForSideCI, srLabel: `Score for ${b.games ? model.side : ''}`.trim(),
        lowPct: b.scoreForSideCI != null ? Number((b.scoreForSide - b.scoreForSideCI).toFixed(1)) : null,
        highPct: b.scoreForSideCI != null ? Number((b.scoreForSide + b.scoreForSideCI).toFixed(1)) : null,
        sampleSize: b.games,
      });
      // One combined note per row (site-audit fix, 2026-08-29), not one
      // under the bar AND another under the score -- folds in every CI this
      // row displays (white/draw/black from the bar, plus scoreForSide),
      // so the row is flagged if ANY of its own figures is genuinely wide.
      const wideNote = wideIntervalNote(Math.max(b.whiteCI || 0, b.drawCI || 0, b.blackCI || 0, b.scoreForSideCI || 0));
      return `<tr data-band="${escapeHtml(b.band)}">
        <td>${escapeHtml(bandLabel(b.band))}</td>
        <td class="num">${b.games.toLocaleString()}</td>
        <td>${bar}</td>
        <td class="num">${formatPct(b.scoreForSide)}%${scoreCI}${wideNote}</td>
      </tr>`;
    })
    .join('');
  return wrapTable(`
    <table>
      <caption class="sr-only">Win/draw/loss rate by rating</caption>
      <thead>
        <tr><th scope="col">Rating</th><th scope="col" class="num">Games</th><th scope="col">Won / drawn / lost</th><th scope="col" class="num">Score</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`, 'Win/draw/loss rate by rating');
}

function renderTopRepliesTable(model) {
  if (model.topReplies.length === 0) {
    return '<p class="empty-note">No reply data available for this band yet.</p>';
  }
  const rows = model.topReplies
    .map((m) => {
      const label = m.opening ? ` <span class="rep-pct">(${displayName(m.opening.name)})</span>` : '';
      const bar = wdlBar(m.winPct, m.drawPct, m.lossPct, `${m.san} win/draw/loss`, {
        ci: {
          games: m.games, winCI: m.winCI, drawCI: m.drawCI, lossCI: m.lossCI,
          winLow: m.winLow, winHigh: m.winHigh, drawLow: m.drawLow, drawHigh: m.drawHigh, lossLow: m.lossLow, lossHigh: m.lossHigh,
        },
      });
      return `<tr>
        <td><a href="${lichessAnalysisUrl([...(model.line || []), { uci: m.uci, san: m.san }])}" rel="noopener noreferrer">${escapeHtml(m.san)}</a>${label}</td>
        <td class="num">${m.games.toLocaleString()}</td>
        <td class="num">${formatPct(m.playedPct)}%</td>
        <td>${bar}</td>
      </tr>`;
    })
    .join('');
  return wrapTable(`
    <table>
      <caption class="sr-only">Most common replies ${escapeHtml(atBand(model.defaultBand))}</caption>
      <thead><tr><th scope="col">Move</th><th scope="col" class="num">Games</th><th scope="col" class="num">Played</th><th scope="col">Win / draw / loss</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`, `Most common replies ${atBand(model.defaultBand)}`);
}

function renderMistakesSection(model) {
  if (model.mistakes.length === 0) {
    const weak = (model.weakestReplyByBand || {})[model.defaultBand];
    const weakest = weak
      ? ` The one that does worst is <strong>${escapeHtml(weak.san)}</strong>, with ${formatPct(weak.score)}% over ${weak.games.toLocaleString()} games.`
      : '';
    return `<p>${sideName(model.opponentColor)} has no common reply that&rsquo;s clearly bad here.${weakest}</p>`;
  }
  const items = model.mistakes
    .map((m) => {
      const ci = renderCI({
        halfWidthPct: m.scoreCI, srLabel: `Score for ${model.opponentColor}, rating-gap-controlled`,
        lowPct: m.scoreCI != null ? Number((m.score - m.scoreCI).toFixed(1)) : null,
        highPct: m.scoreCI != null ? Number((m.score + m.scoreCI).toFixed(1)) : null,
        sampleSize: m.balancedGames,
      });
      const base = `<strong>${escapeHtml(m.san)}</strong> is played in ${formatPct(m.playedPct)}% of games here but scores only ${formatPct(m.score)}%${ci} for ${sideName(model.opponentColor)} when the players are within 50 rating points.`;
      const follow = m.punishingReply
        ? ` After ${escapeHtml(m.san)}, <strong>${escapeHtml(m.punishingReply.san)}</strong> is the most common answer and scores ${m.punishingReply.winPct != null ? formatPct(m.punishingReply.winPct + m.punishingReply.drawPct / 2) : '?'}% for ${sideName(model.side)}.`
        : '';
      return `<li class="callout">${base}${follow}</li>`;
    })
    .join('');
  return `<ul class="callout-list">${items}</ul>`;
}

/**
 * The Lichess Masters DB's own `name` field is inconsistently formatted
 * across games -- the SAME player appears as "Carlsen, Magnus" in one row
 * and "Carlsen, M." in another (a real, live-observed inconsistency, not a
 * hypothetical). Rather than guess a missing first name from an initial
 * (which would occasionally be wrong for a less-famous player), this keeps
 * only the one thing every variant already agrees on: the surname before
 * the first comma. A name with no comma at all (already just a surname, or
 * a single-word handle) passes through unchanged.
 */
function normalizeMasterName(name) {
  const commaIndex = name.indexOf(',');
  return commaIndex === -1 ? name : name.slice(0, commaIndex).trim();
}

function renderGameRows(games, { asMaster = false } = {}) {
  if (!games || games.length === 0) return null;
  return games
    .map((g) => {
      const white = g.white ? `${escapeHtml(asMaster ? normalizeMasterName(g.white.name) : g.white.name)} (${g.white.rating ?? '?'})` : 'White';
      const black = g.black ? `${escapeHtml(asMaster ? normalizeMasterName(g.black.name) : g.black.name)} (${g.black.rating ?? '?'})` : 'Black';
      const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½';
      const link = g.id ? `https://lichess.org/${escapeHtml(g.id)}` : null;
      const dateNote = g.year ? `${g.year}` : '';
      return `<tr>
        <td>${white}</td>
        <td>${black}</td>
        <td>${result}</td>
        <td>${dateNote}</td>
        <td>${link ? `<a href="${link}" rel="noopener noreferrer">View game</a>` : '–'}</td>
      </tr>`;
    })
    .join('');
}

function renderGamesTable(games, caption, { asMaster = false } = {}) {
  const rows = renderGameRows(games, { asMaster });
  if (!rows) return '<p class="empty-note">No games available for this section yet.</p>';
  return wrapTable(`
    <table>
      <caption class="sr-only">${escapeHtml(caption)}</caption>
      <thead><tr><th scope="col">White</th><th scope="col">Black</th><th scope="col">Result</th><th scope="col">Year</th><th scope="col">Game</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`, caption);
}

// The guides that are about one opening, for its own page.
const OPENING_GUIDES = {
  'scandinavian-defense': [['scandinavian-defense-at-club-level.html', 'The Scandinavian at club level']],
  'london-system': [['how-to-beat-the-london-system.html', 'How to beat the London']],
  'sicilian-defense': [['sicilian-vs-french-vs-caro-kann.html', 'Sicilian, French or Caro-Kann?']],
  'french-defense': [['sicilian-vs-french-vs-caro-kann.html', 'Sicilian, French or Caro-Kann?']],
  'caro-kann-defense': [['sicilian-vs-french-vs-caro-kann.html', 'Sicilian, French or Caro-Kann?']],
};

/**
 * @param {object} opts
 * @param {object} opts.model output of processOpenings.buildOpeningModel
 * @param {object} opts.openingConfig the matching openings.js entry (for line/slug)
 * @param {object} opts.nav nav object for renderHeader (STATIC_NAV plus `openings`)
 * @param {Array<{label,href,note}>} [opts.related]
 * @param {{white:string, black:string}} [opts.repertoireLinks] filenames of
 *   the matching repertoire-<band>-<color>.html pages for "Build a
 *   repertoire from here"
 * @param {string} [opts.drillFile] filename of the matching opening-drill
 *   page (single-opening drill pilot). When present, a "Drill this opening"
 *   CTA section is emitted right after "The position"; when absent (every
 *   opening page except the pilot's), this function's output is byte-for-byte
 *   identical to before the drill pilot existed.
 * @param {object|null} [opts.manifest] same manifest object renderMethodologyPage
 *   takes (src/buildStatic.js: `aggregatesAvailable(dir) ? loadAggregates({dir}).manifest
 *   : null`) -- truthy iff THIS build actually ran on dump-sourced aggregates
 *   (src/explorerSource.js's DEFAULT_POOL = 'blitz', blitz only), falsy iff
 *   it's on the live-Explorer-API fallback (src/processRepertoire.js's
 *   DEFAULT_SPEEDS = ['blitz', 'rapid'], blended). Drives the data-source
 *   pool label below so it never claims a pool this build didn't actually
 *   use -- see the "blitz & rapid" label bug this param exists to fix
 *   (site-wide false claim on every opening page when aggregates data.json
 *   is present, since the deployed build always is).
 * @param {Array<{family:string, href:string, lineCount:number, ecoCodes:string[]}>} [opts.variationPages]
 *   ecoFamilies.variationPagesForOpening() output. Empty for an opening whose
 *   family has no page of its own, which renders no section at all.
 */
function renderOpeningPage({ model, openingConfig, nav, related = [], repertoireLinks = {}, drillFile = null, againstFile = null, manifest = null, variationPages = [], bandTotals = {}, reach = '' }) {
  const line = openingConfig.line;
  const mainBand = model.bands.find((b) => b.band === model.defaultBand) || model.bands[0];
  // Source-aware pool label, same branch renderMethodologyPage already uses
  // (this function's `manifest` param doc comment above). Literal &amp;
  // (not a raw &) in the blended-fallback case -- this string is
  // interpolated directly into the page subtitle below with no further
  // escaping pass (unlike sanLine/model.side right next to it, which go
  // through escapeHtml() at the call site), matching how every other static
  // entity in this codebase's templates (&mdash;, &rarr;, etc.) is written
  // pre-escaped inline.
  const poolLabel = manifest ? 'Lichess blitz games' : 'Lichess blitz &amp; rapid games';
  const totalGamesNote = mainBand && mainBand.games
    ? `data from ${mainBand.games.toLocaleString()} ${poolLabel} ${escapeHtml(atBand(model.defaultBand))}`
    : `data from ${poolLabel}`;

  // Worded the way people search ("caro kann win rate"). The description
  // quotes the plain win percentage, not the score (win + half the draws),
  // because "win rate" is what it calls the number.
  const title = pageTitle(`${model.name} Win Rate by Rating`);
  const counted = countedBand(model);
  const sideWinPct = counted ? (model.side === 'white' ? counted.whitePct : counted.blackPct) : null;
  const description = sideWinPct == null
    ? `${model.name} (${model.eco}): win rates by rating, common replies and master games, from Lichess data.`
    : [
      `${sideName(model.side)} wins ${formatPct(sideWinPct)}% of ${model.name} games ${atBand(counted.band)} and draws ${formatPct(counted.drawPct)}%. See every rating, the replies you’ll meet and the mistakes people make.`,
      `${sideName(model.side)} wins ${formatPct(sideWinPct)}% of ${model.name} games ${atBand(counted.band)}. See every rating, the common replies and the usual mistakes.`,
    ].find((d) => d.length <= 160);
  const canonical = absoluteUrl(`${openingConfig.slug}.html`);
  const openingFile = `${openingConfig.slug}.html`;
  const breadcrumbItems = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: nav.openings }, { label: model.name, href: openingFile }];

  const repFile = repertoireLinks[openingConfig.side];

  // Computed as a variable (not an inline `${drillFile ? ... : ''}` in the
  // template below) specifically so the "no drill on this page" case
  // contributes NOTHING -- an inline empty ternary at an indented call
  // site, immediately followed by a blank template line for readability,
  // leaves a text node that is only whitespace before the next real line;
  // html-validate's no-trailing-whitespace flags exactly that. See
  // src/render.js's renderPageHead doc comment for the general form of
  // this same bug.
  const drillCtaHtml = drillFile
    ? `<a class="action-link action-link--primary drill-cta" href="${escapeHtml(drillFile)}">Practice this opening</a>
          ${againstFile ? `<a class="action-link" href="${escapeHtml(againstFile)}">Practice against it</a>
          ` : ''}`
    : '';

  // Same reasoning as drillCtaHtml just above: renderRelated() legitimately
  // returns '' when there's nothing related to show, and interpolating
  // that at an indented "    ${...}" template line -- immediately followed
  // by more literal content on the next line -- would leave a whitespace-
  // only line when it's empty.
  const relatedSection = renderRelated(related, 'Related openings');
  const relatedHtml = relatedSection ? `\n\n    ${relatedSection}` : '';

  // Site-audit fix: "Recent club games in this line" shipped as a
  // permanently-empty section on every page this build's own data pipeline
  // runs on -- model.recentGames flows through the aggregate-shaped
  // fetchMoves() (src/explorerSource.js), whose own doc comment discloses
  // that the dump aggregate stores position/move counts only, never
  // individual game records, so recentGames is always [] there (unlike
  // model.masterGames, a genuinely separate always-live masters-DB call
  // that does carry real per-game data). Hide the whole section rather
  // than show an empty table with a permanent "no games yet" note -- it
  // graduates back automatically the moment a live-Explorer-API build (no
  // aggregates on disk) or a future per-game aggregate ever populates it,
  // no further code change needed here.
  const recentGamesHtml = model.recentGames.length > 0
    ? `\n\n    <h2>Recent club games in this line</h2>
    <p>Recent rated games ${escapeHtml(atBand(model.defaultBand))}: these are ordinary games by players at that rating.</p>
    ${renderGamesTable(model.recentGames, 'Recent games in this line')}`
    : '';

  const picture = socialImageUrl(openingConfig.slug);
  const pictureHtml = picture ? `
      <p>Or take the picture. It&rsquo;s free to use anywhere.</p>
      <img src="/social/${escapeHtml(openingConfig.slug)}.png" width="1200" height="630" loading="lazy" alt="${escapeHtml(`${model.name} on a chess board, after ${sanText(line)}`)}">` : '';
  const guides = (OPENING_GUIDES[openingConfig.slug] || []).map(([href, label]) => `<li><a href="${href}">${label}</a></li>`).join('');
  const matchups = matchupsFor(openingConfig.slug);
  const matchupsHtml = matchups.length > 0
    ? `
      <section>
        <h2>Can&rsquo;t decide?</h2>
        <ul class="link-list">${matchups.map((m) => `<li><a href="${m.file}">${escapeHtml(m.label)}</a></li>`).join('')}</ul>
      </section>`
    : '';

  const traps = TRAPS.filter((t) => t.href === `${openingConfig.slug}.html`);
  const trapsHtml = traps.length > 0
    ? `\n\n    <h2>${traps.length > 1 ? 'Traps' : 'A trap'} to know</h2>
    <p>${traps.map((t) => `<a href="chess-opening-traps.html#${t.slug}">${escapeHtml(t.name)}</a>`).join(' and ')}. I counted how many people fall for ${traps.length > 1 ? 'them' : 'it'} at each rating. <a href="chess-opening-trap-quiz.html">Would you?</a></p>`
    : '';

  // Precomputed with its own leading newline, same whitespace-only-line
  // reasoning as relatedHtml above.
  const variationsHtml = variationPages.length > 0
    ? `\n\n    <h2>Every named variation</h2>
    ${variationPages.map((v) => {
      const codes = v.ecoCodes.length > 1 ? `${v.ecoCodes[0]} to ${v.ecoCodes[v.ecoCodes.length - 1]}` : v.ecoCodes[0];
      return `<p>The ${displayName(v.family)} has ${v.lineCount} named lines, ECO ${escapeHtml(codes)}.
      <a href="${escapeHtml(v.href)}">${displayName(v.family)} variations by win rate &rarr;</a></p>`;
    }).join('\n    ')}`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, ogType: 'article', jsonLd: breadcrumbJsonLd(breadcrumbItems), extraCss: OPENING_VIDEOS[openingConfig.slug] ? OPENING_HERO_CSS + VIDEO_CSS : OPENING_HERO_CSS, ogImage: socialImageUrl(openingConfig.slug) })}
<body>
<div class="page">
  ${renderHeader(nav, 'openings', { sheet: model.side === 'white' ? 'canary' : 'pink' })}
  <main id="main-content">
    ${renderOpeningHero({
      breadcrumb: renderBreadcrumb(breadcrumbItems),
      titleHtml: displayName(model.name),
      titleNote: 'win rate by rating',
      plainName: model.name,
      line,
      side: model.side,
      bands: model.bands,
      introHtml: bandVerdictHtml(model).trim(),
      actionsHtml: `${drillCtaHtml}<a class="action-link" href="${escapeHtml(builderUrl({ name: model.name, side: model.side, line }))}">Build a repertoire from it</a>`,
      captionHtml: `<a href="${lichessAnalysisUrl(line)}" rel="noopener noreferrer">Open on Lichess</a>`,
    })}

    <div class="two-up">
      <section>
        <h2>The idea</h2>
        <p>${displayName(openingConfig.strategy)}</p>
      </section>${popularityHtml(model, bandTotals, reach)}
    </div>${lessonHtml(OPENING_VIDEOS[openingConfig.slug])}

    <h2>Wins, draws and losses by rating</h2>
    <div class="table-fits">${renderBandsTable(model)}</div>
    <p class="footnote">${totalGamesNote[0].toUpperCase()}${totalGamesNote.slice(1)}. ECO code ${escapeHtml(model.eco)}.</p>

    <h2>What ${sideName(model.opponentColor)} plays next</h2>
    <p>These are the most common replies ${escapeHtml(atBand(model.defaultBand))}, with ${sideName(model.opponentColor)}&rsquo;s wins listed first.</p>
    <div class="table-fits">${renderTopRepliesTable(model)}</div>${variationsHtml}

    <h2>Common mistakes ${escapeHtml(atBand(model.defaultBand))}</h2>
    ${renderMistakesSection(model)}${trapsHtml}

    <h2>Model games</h2>
    <p>Games by strong players from this position, from the Lichess masters database.</p>
    ${renderGamesTable(model.masterGames, 'Master games in this line', { asMaster: true })}${recentGamesHtml}

    <div class="two-up">${matchupsHtml}
      <section>
        <h2>More on this opening</h2>
        <ul class="link-list">${guides}<li>${repFile ? `<a href="${escapeHtml(repFile)}" data-rated>What else ${sideName(openingConfig.side)} plays <span>${escapeHtml(atBand(model.defaultBand))}</span></a>` : '<a href="openings.html">All openings ranked by win rate</a>'}</li><li><a href="chess-opening-tier-list.html#${escapeHtml(openingConfig.slug)}">Its place on the tier list</a></li><li><a href="${lichessOpeningUrl(model.name)}" rel="noopener noreferrer">${displayName(model.name)} on Lichess</a></li></ul>
      </section>
    </div>${relatedHtml}

    <details class="embed">
      <summary>Use this chart or picture on your own site</summary>
      <p>Copy this into your page. The numbers stay up to date by themselves.</p>
      <label class="sr-only" for="embed-code">Code to paste</label>
      <textarea class="embed-code" id="embed-code" readonly>${escapeHtml(embedSnippet({ slug: openingConfig.slug, name: model.name, href: openingFile }))}</textarea>
      <button type="button" class="action-link" data-copy="embed-code" hidden>Copy the code</button>${pictureHtml}
    </details>
  </main>
  ${renderFooter(`${dataSourceHtml(manifest && manifest.retrievedAt)} Master games from the Lichess masters database. ${pieceAttributionHtml()}`, CONTENT_LEGAL_LINKS)}
  ${spriteDefsHtml()}
  <script src="play.js" defer></script>
</div>
</body>
</html>
`;
}

/**
 * Full page wrapper for one editorial guide/article (phase 2). The article's
 * OWN markup (headings, tables, callouts -- all built from real computed
 * data, see src/content/*.js) is passed in pre-rendered as `bodyHtml`; this
 * function only owns the shared document chrome (head/nav/breadcrumb/
 * dateline/footer), same division of labor as renderOpeningPage.
 *
 * Emits BreadcrumbList and Article JSON-LD (phase 3). Article's `author`
 * comes from src/site.js's SITE_AUTHOR, which is the site name as an
 * Organization -- never an invented person (see that file's own comment).
 * `meta.datePublished`/BUILD_DATE map to Article's datePublished/dateModified.
 *
 * @param {object} opts
 * @param {{slug:string, title:string, description:string, datePublished:string}} opts.meta
 * @param {string} opts.bodyHtml pre-rendered article content (inside <article class="prose">)
 * @param {object} opts.nav nav object for renderHeader (STATIC_NAV plus `guides`/`faq`)
 * @param {Array<{label,href,note}>} [opts.related]
 * @param {string|null} [opts.dataDate] the day the numbers were retrieved, which
 *   is not the build date when a build reuses an earlier dataset.
 */
function renderArticlePage({ meta, bodyHtml, headHtml = '', nav, related = [], hasBoard = false, dataDate = null }) {
  const title = meta.seoTitle || pageTitle(meta.title);
  const canonical = absoluteUrl(`${meta.slug}.html`);
  const breadcrumbItems = [{ label: 'Home', href: nav.home }, { label: 'Guides', href: nav.guides }, { label: meta.crumb || meta.title, href: `${meta.slug}.html` }];
  const sheet = meta.sheet || 'canary';
  const jsonLd = [
    breadcrumbJsonLd(breadcrumbItems),
    articleJsonLd({
      headline: meta.title,
      description: meta.description,
      datePublished: meta.datePublished,
      dateModified: lastChanged(dataDate),
      url: canonical,
      authorName: SITE_AUTHOR,
      publisherName: SITE_NAME,
    }),
  ].join('\n  ');

  // See renderOpeningPage's relatedHtml (above) for why this is precomputed
  // rather than interpolated inline: renderRelated() can legitimately
  // return '', and this function's own leading indentation carries the
  // "\n    " prefix instead of the template site, so an empty result
  // contributes nothing (not a whitespace-only line).
  const relatedSection = renderRelated(related, 'Related');
  const relatedHtml = relatedSection ? `\n    ${relatedSection}` : '';

  const breadcrumb = renderBreadcrumb(breadcrumbItems);
  const sheetHtml = headHtml
    ? `<section class="sheet sheet--${sheet}">
      ${breadcrumb}
      ${headHtml}
    </section>`
    : renderSheetHead({
      breadcrumb,
      title: displayName(meta.title),
      meta: `<p class="article-meta">Numbers updated ${longDate(dataDate || BUILD_DATE)}</p>`,
    });
  // A guide with a head of its own draws its boards on the site's diagrams,
  // which need the pieces on the page once.
  const pieces = headHtml ? `\n  ${spriteDefsHtml()}` : '';
  const script = meta.script ? `\n  <script src="${escapeHtml(meta.script)}" defer></script>` : '';

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description: meta.description, canonical, ogType: 'article', jsonLd, extraCss: meta.css })}
<body>
<div class="page">
  ${renderHeader(nav, 'guides', { sheet })}
  <main id="main-content">
    ${sheetHtml}
    <article class="prose${meta.wide ? ' prose--wide' : ''}">
      ${bodyHtml.trim()}
    </article>${relatedHtml}
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)}${hasBoard ? ` ${pieceAttributionHtml()}` : ''}`, CONTENT_LEGAL_LINKS)}${pieces}${script}
</div>
</body>
</html>
`;
}

// The guides hub's two reading lists. A guide in neither still shows up, at
// the end of the second.
const CHOOSING_GUIDES = [
  'best-chess-openings-for-beginners', 'opening-strategy-by-time-control', 'chess-gambit-tier-list', 'sicilian-vs-french-vs-caro-kann', 'aggressive-vs-positional-openings',
  'how-to-beat-the-london-system', 'scandinavian-defense-at-club-level', 'how-many-chess-openings-should-you-learn',
];

/** The guides that exist once per rating, as one table instead of twelve cards. */
function guidesByRatingHtml(slugs) {
  const cols = HEADER_BAND_OPTIONS.map((band) => {
    const at = bandSlug(band);
    const links = [
      [`best-white-openings-${at}`, 'Best openings for White'],
      [`best-black-openings-${at}`, 'Best openings for Black'],
      [`most-common-opening-mistakes-${at}`, 'Most common mistakes'],
    ].filter(([slug]) => slugs.has(slug));
    return links.length > 0
      ? `<div><h2>${escapeHtml(bandLabel(band))}</h2>${links.map(([slug, label]) => `<p><a href="${slug}.html">${label}</a></p>`).join('')}</div>`
      : '';
  }).filter(Boolean).join('');
  return cols ? `<div class="rating-grid">${cols}</div>` : '';
}

/**
 * @param {Array<{slug:string, title:string, description:string}>} articles
 * @param {object} opts
 * @param {object} opts.nav
 */
function renderGuidesHub(articles, { nav, dataDate = null }) {
  const title = `Chess Opening Guides, Backed by Real Data | ${SITE_NAME}`;
  const description = `${articles.length} short guides to choosing and learning chess openings, with win rates from Lichess games at every rating.`;
  const canonical = absoluteUrl('guides.html');
  const breadcrumbItems = [{ label: 'Home', href: nav.home }, { label: 'Guides', href: 'guides.html' }];
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const ratingHtml = guidesByRatingHtml(new Set(bySlug.keys()));
  const choosing = CHOOSING_GUIDES.map((slug) => bySlug.get(slug)).filter(Boolean);
  const learning = articles.filter((a) => !choosing.includes(a) && !/^(best-(white|black)-openings|most-common-opening-mistakes)-/.test(a.slug));
  const list = (items) => `<ul class="work-list">${items.map((a) => `<li><a href="${escapeHtml(a.slug)}.html"><b>${displayName(a.title)}</b><span>${escapeHtml(a.description)}</span></a></li>`).join('')}</ul>`;
  const sections = [
    choosing.length > 0 ? `<h2>Choosing an opening</h2>\n    ${list(choosing)}` : '',
    `<h2>Can&rsquo;t decide between two?</h2>
    <ul class="link-list link-list--columns">${MATCHUPS.map((m) => `<li><a href="${matchupFile(m)}">${escapeHtml(m.short[0])} or ${escapeHtml(m.short[1])}?</a></li>`).join('')}</ul>`,
    learning.length > 0 ? `<h2>Learning it</h2>\n    ${list(learning)}` : '',
  ].filter(Boolean).join('\n\n    ');

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, jsonLd: breadcrumbJsonLd(breadcrumbItems) })}
<body>
<div class="page">
  ${renderHeader(nav, 'guides', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      ${renderBreadcrumb(breadcrumbItems)}
      <h1 class="page-title">Chess opening guides</h1>
      <p class="subtitle">${articles.length} short guides to choosing an opening and learning it. The numbers in them are from Lichess games.</p>${ratingHtml ? `\n      ${ratingHtml}` : ''}
    </section>

    ${sections}
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)}`, CONTENT_LEGAL_LINKS)}
</div>
</body>
</html>
`;
}

/**
 * @param {object} opts
 * @param {Array<{question:string, answerHtml:string}>} opts.faqs `answerHtml`
 *   is already-escaped/pre-built markup (may include internal links), never
 *   raw user input.
 * @param {object} opts.nav
 */
function renderFaqPage({ faqs, nav, dataDate = null }) {
  const title = `Chess Opening FAQ: Data-Backed Answers | ${SITE_NAME}`;
  const description = 'Answers to common questions about chess openings, ECO codes, how many to learn, and where the win rates on this site come from.';
  const canonical = absoluteUrl('chess-opening-faq.html');
  const breadcrumbItems = [{ label: 'Home', href: nav.home }, { label: 'FAQ', href: 'chess-opening-faq.html' }];
  // FAQPage JSON-LD lives ONLY on this page, never bolted onto any other --
  // FAQ rich results were removed by Google on 2026-05-07, so this is for
  // parsing value only, not a SERP-feature bet.
  const jsonLd = [breadcrumbJsonLd(breadcrumbItems), faqPageJsonLd(faqs)].join('\n  ');

  const items = faqs.map((f) => `<h2>${escapeHtml(f.question)}</h2>${f.answerHtml}`).join('');

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, jsonLd })}
<body>
<div class="page">
  ${renderHeader(nav, 'faq', { sheet: 'canary' })}
  <main id="main-content">
    ${renderSheetHead({
    breadcrumb: renderBreadcrumb(breadcrumbItems),
    title: 'Chess opening FAQ',
    subtitle: 'Questions about openings, and about this site.',
  })}
    <div class="prose">${items}</div>
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)}`, CONTENT_LEGAL_LINKS)}
</div>
</body>
</html>
`;
}

/**
 * /methodology.html -- the public page documenting exactly how every
 * displayed rate on this site is computed (spec WS-3.3 section 3.5, all 7
 * required sections). Renders from LIVE values (the manifest, when this
 * build is sourced from src/aggregateSource.js; MISTAKE_THRESHOLDS'
 * actual numbers either way) rather than retyping a number into prose, per
 * the spec's explicit instruction -- and is honest about which data source
 * this SPECIFIC build actually used (Non-Negotiable 1/5): describing an
 * aspirational dump pipeline as live when a build is still running on the
 * live Explorer-API fallback would itself be exactly the false-precision
 * problem this page exists to prevent.
 *
 * @param {object} opts
 * @param {object} opts.nav
 * @param {object|null} [opts.manifest] data/aggregates/manifest.json's
 *   parsed contents, when this build is sourced from the dump pipeline --
 *   null when it isn't (today's actual production state, pending WS-3 B2's
 *   human-gated first live ingest).
 * @param {{minPlayedPct:number, minBalancedN:number, limit:number}} opts.thresholds
 *   processOpenings.js's MISTAKE_THRESHOLDS, passed in rather than imported
 *   here to keep this module's existing "renderContent.js doesn't import
 *   processOpenings.js" boundary (buildContent.js orchestrates, this module
 *   only renders what it's handed).
 * @param {number} [opts.minGamesForPct] processOpenings.js's minGamesForPct
 *   default (1000) -- the number every band-level percentage is suppressed
 *   below.
 * @param {number} [opts.balancedEloWindow] src/ingest/gameFilter.js's
 *   BALANCED_ELO_WINDOW (50) -- the rating-gap cutoff for the "balanced"
 *   subset every rating-diff control on this site uses.
 */
function renderMethodologyPage({ nav, manifest = null, thresholds, minGamesForPct = 1000, balancedEloWindow = 50 }) {
  const title = pageTitle('Methodology: How Opening Stats Are Computed');
  const description = 'How Repertoire Builder computes opening win rates: sample sizes, confidence intervals, rating-diff controls, and what is not controlled for.';
  const canonical = absoluteUrl('methodology.html');
  const breadcrumbItems = [{ label: 'Home', href: nav.home }, { label: 'Methodology', href: 'methodology.html' }];

  const datasetName = 'Repertoire Builder opening aggregate dataset';
  const datasetDescription = manifest
    ? `Position and move aggregates computed from Lichess database dump(s) ${(manifest.dumpMonths || []).join(', ')}, ${(manifest.gamesUsed || 0).toLocaleString()} games used.`
    : 'Position and move aggregates computed from the live Lichess Opening Explorer API (blitz and rapid).';
  const jsonLd = [
    breadcrumbJsonLd(breadcrumbItems),
    articleJsonLd({
      headline: 'How Repertoire Builder computes its numbers',
      description,
      datePublished: manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : BUILD_DATE,
      dateModified: lastChanged(manifest && manifest.retrievedAt ? manifest.retrievedAt.slice(0, 10) : null),
      url: canonical,
      authorName: SITE_AUTHOR,
      publisherName: SITE_NAME,
    }),
    datasetJsonLd({
      name: datasetName,
      description: datasetDescription,
      url: canonical,
      license: 'http://creativecommons.org/publicdomain/zero/1.0/',
      temporalCoverage: manifest && manifest.observedGameDateRange ? manifest.observedGameDateRange : undefined,
    }),
  ].join('\n  ');

  // The first section says what THIS build really used: counted games, or the
  // live Explorer when there are none.
  const months = manifest ? (manifest.dumpMonths || []).map((m) => longDate(`${m}-01`).replace(' 1,', '')).join(' and ') : '';
  const range = manifest && manifest.observedGameDateRange;
  const played = !range ? '' : range[0] === range[1]
    ? ` They were all played on ${longDate(range[0])}.`
    : ` They were played between ${longDate(range[0])} and ${longDate(range[1])}.`;
  // An ingest in slices reads from all over the month; without them it stops early.
  const spread = Boolean(manifest && manifest.slices > 1);
  const sourceSection = manifest
    ? `<p>Lichess publishes every rated game played on it at <a href="https://database.lichess.org" rel="noopener noreferrer">database.lichess.org</a>, free for anyone to use. I download them and count the wins, draws and losses.</p>
      <p>This version uses games from ${escapeHtml(months || 'an unrecorded month')}. A month of Lichess is tens of gigabytes, so ${spread ? `I take games from ${manifest.slices} places spread across it` : 'I start at the first day and stop when there&rsquo;s enough'}. That was ${(manifest.gamesScanned || 0).toLocaleString()} games this time, and ${(manifest.gamesUsed || 0).toLocaleString()} of them passed the filters below.${played}${spread ? '' : ' If something changed later in the month, it won&rsquo;t show up here.'}</p>
      <p>The count was done on ${longDate(manifest.retrievedAt || BUILD_DATE)}.</p>`
    : `<p>This version asks the <a href="https://lichess.org/api#tag/Opening-Explorer" rel="noopener noreferrer">Lichess Opening Explorer</a> for its numbers. It asked on ${longDate(BUILD_DATE)}. The games behind it are free for anyone to use, at <a href="https://database.lichess.org" rel="noopener noreferrer">database.lichess.org</a>.</p>`;

  const bucketingSection = `<p>By <strong>rating</strong>, using the average of the two players at the time of the game. The Lichess Opening Explorer does it the same way, so you can check my numbers against theirs. The groups go from under 1200 to 2000+.</p>
    <p>By <strong>speed</strong>. Everything is blitz unless a page says otherwise. I leave out correspondence games, because people are allowed to look up the opening in those.</p>
    <p>There&rsquo;s also a smaller set of <strong>balanced</strong> games, where the two ratings are within ${balancedEloWindow} points. If one player is a lot stronger, they&rsquo;ll win whatever the opening was. The mistakes pages use these when there are enough of them. The rankings and win rates use every game.</p>`;

  const computationSection = `<p>There are two kinds of number on the site.</p>
    <ul>
      <li><strong>Win, draw and loss rates.</strong> These are the share of games that ended each way. Their margin of error is a <a href="https://en.wikipedia.org/wiki/Binomial_proportion_confidence_interval#Wilson_score_interval" rel="noopener noreferrer">Wilson score interval</a>, which holds up in small samples.</li>
      <li><strong>Score.</strong> This is the average result, with a win as 1 and a draw as 0.5. The margin of error is worked out from how spread out the results are, because a Wilson interval only works for a plain share.</li>
    </ul>
    <p>The small &plusmn; next to a number is its 95% margin of error. If it&rsquo;s wide enough to change how you&rsquo;d read the number, there&rsquo;s a note beside it.</p>
    <p>If an opening has fewer than ${minGamesForPct.toLocaleString()} games at a rating, it gets no percentage there. The lists of variations go lower, because most named lines are rare. They add up every rating and speed, and print the margin next to every score.</p>`;

  const uncontrolledSection = `<ul>
      <li><strong>Who plays what.</strong> The people who choose the London and the people who choose the Scotch aren&rsquo;t the same, and some of the difference between two openings is down to that. Balanced games fix the rating difference but not this.</li>
      <li><strong>Clock settings.</strong> Blitz covers several time controls and they&rsquo;re all counted together.</li>
      <li><strong>The date.</strong> The games come from ${spread ? 'one month' : 'the start of one month'}, as described above.</li>
      <li><strong>Rating is not everything.</strong> Two players with the same rating can understand very different things about a position.</li>
    </ul>`;

  const mistakeSection = `<p>A move has to pass all four of these before I call it a common mistake.</p>
    <ol>
      <li><strong>People play it.</strong> It turns up in at least ${thresholds.minPlayedPct}% of games at that rating.</li>
      <li><strong>There are enough balanced games.</strong> At least ${thresholds.minBalancedN} between players within ${balancedEloWindow} points of each other.</li>
      <li><strong>The gap is bigger than chance.</strong> The move&rsquo;s whole margin of error sits below the position&rsquo;s.</li>
      <li><strong>The position it reaches is bad too.</strong> Positions are counted by every move order that gets there, so a move isn&rsquo;t blamed just for reaching a normal position in an odd way.</li>
    </ol>
    <p>That&rsquo;s a strict rule, so on a lot of opening pages you&rsquo;ll find that no move qualifies.</p>`;

  const changeSection = `<p>Every few months I count a newer month, and every page switches to it at once. The date of the current count is at the top of this page.</p>`;

  const correctionsSection = `<p>If a number looks wrong, please <a href="contact.html">tell me</a>. Confirmed errors get fixed in the next version, and if something was badly wrong I&rsquo;ll say so on the page.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, ogType: 'article', jsonLd })}
<body>
<div class="page">
  ${renderHeader(nav, null, { sheet: 'canary' })}
  <main id="main-content">
    ${renderSheetHead({
    breadcrumb: renderBreadcrumb(breadcrumbItems),
    title: 'How the numbers are counted',
    subtitle: 'Where the games come from, how they&rsquo;re counted, and what the numbers can&rsquo;t tell you.',
  })}
    <article class="prose">
      <section>
        <h2>Where the numbers come from</h2>
        ${sourceSection}
      </section>

      <section>
        <h2>How games are grouped</h2>
        ${bucketingSection}
      </section>

      <section>
        <h2>What the numbers mean</h2>
        ${computationSection}
      </section>

      <section>
        <h2>What they can&rsquo;t tell you</h2>
        ${uncontrolledSection}
      </section>

      <section>
        <h2>What counts as a common mistake</h2>
        ${mistakeSection}
      </section>

      <section>
        <h2>What changes a number</h2>
        ${changeSection}
      </section>

      <section>
        <h2>Corrections</h2>
        ${correctionsSection}
      </section>
    </article>
  </main>
  ${renderFooter(`${dataSourceHtml(manifest && manifest.retrievedAt)} ${pieceAttributionHtml()}`, CONTENT_LEGAL_LINKS)}
</div>
</body>
</html>
`;
}

module.exports = {
  CONTENT_LEGAL_LINKS,
  renderBoard,
  renderBreadcrumb,
  renderRelated,
  renderOpeningPage,
  renderArticlePage,
  renderGuidesHub,
  renderFaqPage,
  renderMethodologyPage,
  formatSanLine,
  formatGamesAbbrev,
  lichessAnalysisUrl,
  lichessOpeningUrl,
  // Exported for src/renderEcoPages.js (Phase 7d family hub pages), which
  // needs the exact same win/draw/loss-bar and 4-band table markup this
  // module already builds for a T0 opening page -- previously private to
  // this file, now shared so the two tiers can never render that number
  // two different ways.
  wdlBar,
  renderBandsTable,
  // Exported for direct unit tests (site-audit fix, 2026-08-29): both were
  // previously private-to-this-file, only exercised indirectly through a
  // full renderOpeningPage() call, which made it easy for the
  // once-per-row/real-threshold regression this fix corrects to go
  // unnoticed by the test suite in the first place.
  renderTopRepliesTable,
  wideIntervalNote,
};
