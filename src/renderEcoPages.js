'use strict';

/**
 * Markup for the ECO-coded content tiers: T1 family hub pages (one per
 * opening family with >=8 lines, ~64 of them) and T2 ECO volume/browse
 * index pages. Same
 * server-only division of labor as src/renderContent.js (may require()
 * Node/site modules freely -- never bundled into the browser).
 *
 * Deliberately reuses src/renderContent.js's existing document chrome
 * (renderBreadcrumb/renderRelated/renderBandsTable/wdlBar/renderBoard) and
 * src/render.js's shared header/footer/table helpers rather than
 * reinventing them -- one visual language across T0/T1/T2, per
 * design-standards.md's "conform at the interaction layer" rule.
 */

const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, wrapTable } = require('./render');
const { SITE_NAME, absoluteUrl, dataSourceHtml, pageTitle } = require('./site');
const { breadcrumbJsonLd, itemListJsonLd, definedTermSetJsonLd } = require('./structuredData');
const { pieceAttributionHtml, spriteDefsHtml } = require('./boardSvg');
const { OPENING_HERO_CSS, renderOpeningHero } = require('./renderOpeningHero');
const { OPENING_VIDEOS } = require('./openingVideos');
const { VIDEO_CSS, lessonHtml } = require('./videoLesson');
const {
  renderBreadcrumb,
  renderRelated,
  renderBandsTable,
  lichessAnalysisUrl,
} = require('./renderContent');
const { familyHubFilename } = require('./ecoFamilies');
const { sanText } = require('./winRates');
const { withThe } = require('./withThe');
const { RANKED_GAMES, USEFUL_LINES, other, mostPlayed, ranked, bestLine } = require('./lineResults');

// Standard ECO (Encyclopaedia of Chess Openings) volume descriptions -- the
// same five-way split the classification itself has used since its first
// print edition; not this project's own invention. Source A's own
// data (data/eco/lichess-chess-openings/{a..e}.tsv) is already split along
// exactly this boundary, one file per volume.
const VOLUME_LABELS = {
  A: 'Flank Openings',
  B: 'Semi-Open Games (other than the French Defense)',
  C: 'Open Games and the French Defense',
  D: 'Closed Games and Semi-Closed Games',
  E: 'Indian Defenses',
};

// Short form of VOLUME_LABELS, <title> only (buildContent.js's
// assertPageMetadata enforces a 70-char decoded-title cap, and volume B/C/D's
// full descriptive labels above don't fit alongside "ECO Volume X: " and the
// " | Repertoire Builder" suffix). On-page prose (h1, subtitle, table
// captions) always uses the full VOLUME_LABELS text -- only <title>/breadcrumb
// use this shortened form.
const VOLUME_LABELS_SHORT = {
  A: 'Flank Openings',
  B: 'Semi-Open Games',
  C: 'Open Games & French Defense',
  D: 'Closed & Semi-Closed Games',
  E: 'Indian Defenses',
};

const ECO_INDEX_FILE = 'eco-openings.html';

// Must match src/renderEcoExplorerPage.js's own ECO_EXPLORER_FILE constant
// exactly -- not imported directly to avoid a circular require (that module
// already requires THIS one, for ecoVolumeFilename/ECO_INDEX_FILE), same
// "kept in sync by comment" precedent as src/renderContent.js's
// CONTENT_LEGAL_LINKS / src/buildStatic.js's LEGAL_LINKS.
const ECO_EXPLORER_FILE = 'eco-explorer.html';
const ECO_LEGAL_LINKS = { privacy: 'privacy.html', about: 'about.html', contact: 'contact.html', methodology: 'methodology.html', faq: 'chess-opening-faq.html' };

function ecoVolumeFilename(volume) {
  return `eco-volume-${volume.toLowerCase()}.html`;
}

function ecoIndexPageFilename(pageNum) {
  return pageNum <= 1 ? ECO_INDEX_FILE : `eco-openings-${pageNum}.html`;
}

/** ECO code range label, e.g. "B20" for one code or "B20–B99" for a span. */
function ecoRangeLabel(ecoCodes) {
  if (ecoCodes.length === 1) return ecoCodes[0];
  return `${ecoCodes[0]}–${ecoCodes[ecoCodes.length - 1]}`;
}

// The table shows this many names before the rest go behind a button.
const OPEN_ROWS = 30;
const LIST_ROWS = 5;

const LINES_CSS = `
.line-facts { margin: var(--space-4) 0 0; border-bottom: 2px solid currentColor; }
.line-facts > div { border-top: 1px solid currentColor; padding: var(--space-2) 0 var(--space-3); }
.line-facts > div:first-child { border-top-width: 2px; }
.line-facts dt { font-size: var(--text-sm); }
.line-facts dd { margin: 0; max-width: var(--measure); }
.line-facts .line-answer { margin: var(--space-1) 0; font: var(--weight-bold) condensed clamp(1.625rem, 1.3rem + 1.4vw, 2.5rem)/1.05 var(--font-display); }
.lines-table { min-width: 0; font-size: var(--text-base); }
.lines-table tbody th { padding-left: 0; font-weight: inherit; white-space: normal; }
.lines-table tbody tr:last-child th { border-bottom: 0; }
.lines-table td { vertical-align: top; }
.lines-table b { display: block; }
.line-moves { font-size: var(--text-sm); color: var(--color-muted); }
.line-rank { margin-bottom: 0; }
.lines-more { border-bottom: 2px solid var(--color-text); }
.table-scroll + .lines-more { margin-top: calc(-1 * var(--space-6)); }
.lines-more summary { cursor: pointer; min-height: 48px; padding: var(--space-3) 0; font-weight: var(--weight-bold); }
.lines-more .table-scroll { border-bottom: 0; margin: 0; }
.line-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--color-text); }
main .line-list li { max-width: none; margin: 0; padding: var(--space-2) 0; break-inside: avoid; }
.line-list b { display: block; }
@media (min-width: 720px) { .line-list { columns: 2; column-gap: var(--space-8); } }
@media (max-width: 640px) {
  .lines-table td, .lines-table th { padding-inline: 5px; }
  .lines-table .ci { display: block; }
}
`;

/** Moves with each number tied to its move, so a line never breaks between them. */
function movesHtml(line) {
  return escapeHtml(sanText(line.plies).replace(/\. /g, '.\u00a0'));
}

/** "Two Knights Defense, Knight Attack" reads as "Two Knights Defense (Knight Attack)" in a sentence. */
function inSentence(label) {
  const [first, ...rest] = label.split(', ');
  return rest.length > 0 ? `${first} (${rest.join(', ')})` : first;
}

const gamesText = (n) => n.toLocaleString('en-US');
const marginText = (row) => `\u00b1${row.half.toFixed(1)}`;

/** A line in the middle of a sentence: its name, or its moves when it has none of its own. */
function named(row) {
  return row.name ? displayName(withThe(inSentence(row.label))) : movesHtml(row.line);
}

/** What the first screen says: the variation played most, and the best scoring one when the sample can tell. */
function factsHtml(results) {
  const { side } = results;
  const me = sideName(side);
  const played = mostPlayed(results);
  const playedFact = { dt: played.sure ? 'Played most' : 'Probably played most', dd: displayName(played.label), note: `${gamesText(played.games)} games after ${movesHtml(played.line)}. ${me} scores ${formatPct(played.score)}% (${marginText(played)}).` };

  let picker = side;
  let answer = bestLine(results, side);
  if (answer.verdict === 'few') {
    const theirs = bestLine(results, other(side));
    if (theirs.verdict !== 'few') { answer = theirs; picker = other(side); }
  }
  const mine = picker === side;
  const { verdict, best, next, others, compared } = answer;
  const bestFact = { dt: mine ? `Best score for ${me}` : `${me} does best against` };
  if (verdict === 'clear') {
    bestFact.dd = displayName(best.label);
    bestFact.note = `${formatPct(best.score)}% (${marginText(best)}) in ${gamesText(best.games)} games after ${movesHtml(best.line)}. Next is ${named(next)}, ${formatPct(next.score)}%, out of ${compared} with ${gamesText(RANKED_GAMES)} games or more.`;
  } else if (verdict === 'close') {
    bestFact.dd = 'Too close to call';
    bestFact.note = `The first two are ${named(best)}, ${formatPct(best.score)}%, and ${named(next)}, ${formatPct(next.score)}%. ${others > 0 ? `Allow for the margins and ${others === 1 ? 'one' : others} more could be first.` : 'That gap is inside the margins.'}`;
  } else {
    bestFact.dt = `Best score for ${me}`;
    bestFact.dd = 'Too few games to say';
    bestFact.note = `I want ${gamesText(RANKED_GAMES)} games before I rank a variation, and there aren&rsquo;t two here to compare.`;
  }
  return `<dl class="line-facts">${[playedFact, bestFact].map((f) => `<div><dt>${f.dt}</dt><dd><p class="line-answer">${f.dd}</p>${f.note}</dd></div>`).join('')}</dl>`;
}

function resultRow(row) {
  return `<tr><th scope="row"><b>${displayName(row.label)}</b><span class="line-moves">${escapeHtml(row.line.eco)} &middot; ${movesHtml(row.line)}</span></th><td class="num">${gamesText(row.games)}</td><td class="num">${formatPct(row.win)}%</td><td class="num">${formatPct(row.score)}% <span class="ci">${marginText(row)}</span></td></tr>`;
}

function resultTable(rows, caption) {
  return `<section class="table-scroll" tabindex="0" aria-label="${escapeHtml(caption)}"><table class="lines-table"><thead><tr><th scope="col">Variation</th><th scope="col" class="num">Games</th><th scope="col" class="num">Wins</th><th scope="col" class="num">Score</th></tr></thead><tbody>${rows.map(resultRow).join('\n')}</tbody></table></section>`;
}

/** The lines with results, most played first. Rare ones, and further positions of a name already shown, wait behind a button. */
function playedSection(familyEntry, results, sample) {
  const { family, lineCount } = familyEntry;
  const { side, main, later, counted } = results;
  if (counted === 0) return '';
  const folded = [...main.slice(OPEN_ROWS), ...later].sort((a, b) => b.games - a.games);
  const more = folded.length > 0
    ? `\n    <details class="lines-more"><summary>Show ${folded.length} more: ${main.length > OPEN_ROWS ? 'rarer lines, and ' : ''}later positions of the names above</summary>${resultTable(folded, `More ${family} variations`)}</details>`
    : '';
  return `

    <h2>Variations by number of games</h2>
    <p>I found results for ${counted} of the ${lineCount} named lines in ${displayName(withThe(family))}. They&rsquo;re for ${sideName(side)}, with every rating and speed added together. Most of this site counts blitz only, but rare lines need all the games they can get.${main.slice(0, OPEN_ROWS).some((row) => !row.name && !row.isOpening) ? ' A row that&rsquo;s only a move has no name of its own.' : ''}</p>
    ${resultTable(main.slice(0, OPEN_ROWS), `${family} variations, most played first`)}${more}
    <p class="footnote">Wins is the share of games ${sideName(side)} won. Score adds half the draws, and &plusmn; is its margin of error.${sample ? ` I leave out any rating and speed with under ${sample.minGames} games, so the small counts run a little low.` : ''}</p>`;
}

/** Two short rankings: what the opening's own side can choose, and what the opponent can. */
function rankedSection(results) {
  const { side } = results;
  const [me, them] = [sideName(side), sideName(other(side))];
  const list = (heading, rows) => (rows.length < 2 ? '' : `<section>
        <h3>${heading}</h3>
        <table class="lines-table line-rank"><thead><tr><th scope="col">Variation</th><th scope="col" class="num">${me} scores</th></tr></thead><tbody>${rows.slice(0, LIST_ROWS).map((row) => `<tr><th scope="row"><b>${displayName(row.label)}</b><span class="line-moves">${movesHtml(row.line)}</span></th><td class="num">${formatPct(row.score)}% <span class="ci">${marginText(row)}</span></td></tr>`).join('')}</tbody></table>
      </section>`);
  const lists = [list(`${me}&rsquo;s best choices`, ranked(results, side)), list(`${them}&rsquo;s best tries`, ranked(results, other(side)).reverse())].filter(Boolean);
  return lists.length === 0 ? '' : `

    <h2>Which ones score best</h2>
    <p>Only lines with ${gamesText(RANKED_GAMES)} games or more, sorted by who makes the last move. If two are closer than their margins, don&rsquo;t read much into the order.</p>
    <div class="two-up">
      ${lists.join('\n      ')}
    </div>`;
}

/** Every line without a result, and why it has none. */
function uncountedSection(results, lines, sample) {
  if (lines.length === 0) return '';
  const long = sample ? lines.filter((line) => line.plies.length > sample.maxPlies).length : 0;
  const rare = lines.length - long;
  const stop = sample ? `past move ${sample.maxPlies / 2}, where my count stops` : '';
  const few = sample ? `didn&rsquo;t get ${sample.minGames} games at any one rating and speed` : '';
  let why = '';
  const one = lines.length === 1;
  if (sample && long === 0) why = `${one ? 'It' : 'These'} ${few}.`;
  else if (sample && rare === 0) why = `${one ? 'It runs' : 'These run'} ${stop}.`;
  else if (sample) why = `${long} of these run${long === 1 ? 's' : ''} ${stop}. The other${rare === 1 ? '' : 's'} ${few}.`;
  const sorted = lines.slice().sort((a, b) => a.name.localeCompare(b.name) || a.plies.length - b.plies.length);
  const items = sorted.map((line) => `<li><b>${displayName(line.segments.join(', ') || line.family)}</b><span class="line-moves">${escapeHtml(line.eco)} &middot; ${movesHtml(line)}</span></li>`).join('\n');
  const some = results && results.counted > 0;
  return `

    <h2>${some ? `The other ${one ? 'named line' : `${lines.length} named lines`}` : `All ${lines.length} named lines`}</h2>${why ? `\n    <p>${why}</p>` : ''}
    <details class="lines-more"><summary>Show the names and moves</summary><ul class="line-list">${items}</ul></details>`;
}

/** The first of these that fits. The last one always has to. */
function firstFit(options, max) {
  return options.find((text) => text.length <= max) || options[options.length - 1];
}

function hubTitle(family, results, hasRatings) {
  if (results && results.counted >= USEFUL_LINES) return firstFit([pageTitle(`${family} Variations by Win Rate`), pageTitle(`${family} Variations`), pageTitle(family)], 69);
  if (hasRatings) return firstFit([pageTitle(`${family}: Win Rate and Variations`), pageTitle(`${family} Variations`), pageTitle(family)], 69);
  return firstFit([pageTitle(`${family}: All Variations and ECO Codes`), pageTitle(`${family} Variations and ECO Codes`), pageTitle(family)], 69);
}

function hubDescription(familyEntry, results, hasRatings) {
  const { family, lineCount, ecoCodes } = familyEntry;
  const played = results && mostPlayed(results);
  if (!played) {
    const codes = `ECO ${ecoRangeLabel(ecoCodes)}`;
    const plain = `${lineCount} named ${family} lines with their moves and codes, ${codes}.`;
    return firstFit([...(hasRatings ? [`${plain} And how the opening scores at each rating on Lichess.`] : []), plain], 159);
  }
  const answer = bestLine(results, results.side);
  const most = `${withThe(inSentence(played.label))} is ${played.sure ? '' : 'probably '}played most`;
  const best = answer.verdict === 'clear'
    ? `, and ${withThe(inSentence(answer.best.label))} scores best for ${sideName(results.side)}`
    : answer.verdict === 'close' ? ', and no variation is clearly best' : '';
  const start = `Games, win rate and score for ${results.counted} of ${lineCount} named ${family} lines.`;
  const upper = (text) => text[0].toUpperCase() + text.slice(1);
  return firstFit([`${start} ${upper(most)}${best}.`, `${start} ${upper(most)}.`, start], 159);
}

/**
 * T1: one family's variations page. The first screen answers which variation
 * is played most and which scores best; under it are the lines with results,
 * and the lines without any are folded away.
 *
 * @param {object} opts
 * @param {object} opts.familyEntry ecoFamilies.buildFamilyIndex() entry
 * @param {{side:string, bands:Array}} opts.bandStats processEcoFamilies.buildFamilyBandStats() output
 * @param {object} [opts.results] lineResults.countLines() output; null when
 *   the build has no counted games, and the page then only lists the lines.
 * @param {{minGames:number, maxPlies:number}} [opts.sample] what the count leaves out
 * @param {object} opts.nav
 * @param {{label:string, href:string}|null} [opts.t0CrossLink] this family's
 *   own full page, when it has one (src/openings.js).
 * @param {{label:string, href:string}|null} [opts.parentLink] the full page of
 *   the opening this family is one half of: the Queen's Gambit, for its
 *   Accepted and Declined.
 * @param {{label:string, href:string, note:string}|null} [opts.drillCrossLink]
 *   its practice deck, when it has one.
 * @param {Array<{label:string, href:string}>} [opts.relatedFamilies] up to 3
 *   sibling T1 family hubs.
 * @param {string} [opts.mainLineSide] whose opening it is, when the last move
 *   of the main line gives the wrong answer (src/buildEcoPages.js).
 * @param {boolean} [opts.noindex] see src/buildEcoPages.js's worthIndexing().
 */
function renderFamilyHubPage({ dataDate = null, familyEntry, bandStats, results = null, sample = null, nav, t0CrossLink = null, parentLink = null, drillCrossLink = null, relatedFamilies = [], mainLineSide = familyEntry.mainLineSide, noindex = false, strategy = '' }) {
  const { family, mainLine, ecoCodes, lineCount } = familyEntry;
  // An opening with a full page has its lesson and its results by rating there.
  const video = t0CrossLink ? null : OPENING_VIDEOS[familyEntry.slug];
  const hasRatings = !t0CrossLink && bandStats.bands.some((b) => b.enoughData);
  const filename = familyHubFilename(familyEntry.slug);
  const primaryVolume = mainLine.eco[0];

  const title = hubTitle(family, results, hasRatings);
  const description = hubDescription(familyEntry, results, hasRatings);
  const canonical = absoluteUrl(filename);
  const volumeFile = ecoVolumeFilename(primaryVolume);
  const breadcrumbItems = [
    { label: 'Home', href: nav.home },
    { label: 'Chess Opening Encyclopedia', href: ECO_INDEX_FILE },
    { label: `Volume ${primaryVolume}`, href: volumeFile },
    { label: family, href: filename },
  ];

  const counted = results !== null && results.counted > 0;
  const shown = counted ? mostPlayed(results) : null;
  const heroLine = shown ? shown.line : mainLine;
  const jsonLd = [
    breadcrumbJsonLd(breadcrumbItems),
    ...(counted ? [itemListJsonLd({ name: `${family} variations, most played first`, items: results.main.filter((row) => row.name).slice(0, OPEN_ROWS).map((row) => ({ name: `${family}: ${row.name}` })) })] : []),
  ].join('\n  ');

  const actions = [
    ...(drillCrossLink ? [{ href: drillCrossLink.href, label: drillCrossLink.label }] : []),
    ...(t0CrossLink ? [{ href: t0CrossLink.href, label: 'Replies and common mistakes' }] : []),
    ...(parentLink ? [{ href: parentLink.href, label: `More on ${withThe(parentLink.label)}` }] : []),
  ];
  const actionsHtml = actions.map((a, i) => `<a class="action-link${i === 0 ? ' action-link--primary' : ''}" href="${escapeHtml(a.href)}">${displayName(a.label)}</a>`).join('');

  const ratingHtml = !hasRatings ? '' : `

    <h2>Results by rating</h2>
    <p>Blitz games only, after ${movesHtml(mainLine)}, for ${sideName(mainLineSide)}.</p>
    <div class="table-fits">${renderBandsTable({ side: mainLineSide, bands: bandStats.bands })}</div>`;

  const related = [
    ...(t0CrossLink ? [{ label: `${t0CrossLink.label} (full page)`, href: t0CrossLink.href, note: 'Common replies, mistakes and master games.' }] : []),
    ...(drillCrossLink ? [drillCrossLink] : []),
    ...relatedFamilies,
  ];
  // Carries its own leading newline: renderRelated() is '' for a family with
  // nothing related, and an indented template line would be left blank.
  const relatedSection = renderRelated(related, 'Related');
  const relatedHtml = relatedSection ? `\n\n    ${relatedSection}` : '';

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, ogType: 'article', jsonLd, noindex, extraCss: OPENING_HERO_CSS + LINES_CSS + (video ? VIDEO_CSS : '') })}
<body>
<div class="page">
  ${renderHeader(nav, 'eco', { sheet: mainLineSide === 'white' ? 'canary' : 'pink' })}
  <main id="main-content">
    ${renderOpeningHero({
      breadcrumb: renderBreadcrumb(breadcrumbItems),
      titleHtml: displayName(family),
      titleNote: shown ? 'variations by games and win rate' : 'all variations and ECO codes',
      plainName: shown ? `${family}, ${shown.label}` : family,
      line: heroLine.plies,
      side: mainLineSide,
      leadHtml: shown ? factsHtml(results) : undefined,
      introHtml: shown ? '' : `<p>${lineCount} named lines, ECO ${escapeHtml(ecoRangeLabel(ecoCodes))}.${results ? ' None of the variations turned up often enough to count.' : ''}</p>`,
      actionsHtml,
      captionHtml: `<a href="${lichessAnalysisUrl(heroLine.plies)}" rel="noopener noreferrer">Open on Lichess</a>`,
    })}${counted ? playedSection(familyEntry, results, sample) + rankedSection(results) : ''}

    <h2>The idea</h2>
    <p>${displayName(strategy)}</p>${lessonHtml(video)}${ratingHtml}${uncountedSection(results, counted ? results.uncounted : familyEntry.lines, sample)}

    <h2>Other openings</h2>
    <p><a href="${escapeHtml(volumeFile)}">ECO Volume ${escapeHtml(primaryVolume)}: ${escapeHtml(VOLUME_LABELS[primaryVolume])} &rarr;</a> &middot;
       <a href="${ECO_INDEX_FILE}">All ECO families &rarr;</a> &middot;
       <a href="${ECO_EXPLORER_FILE}">Search and play every line in the interactive explorer &rarr;</a></p>${relatedHtml}
  </main>
  ${renderFooter(`${dataSourceHtml(dataDate)} Names and codes from the CC0-licensed <a href="https://github.com/lichess-org/chess-openings" rel="noopener noreferrer">Lichess opening names</a>. ${pieceAttributionHtml()}`, ECO_LEGAL_LINKS)}
  ${spriteDefsHtml()}
  <script src="play.js" defer></script>
</div>
</body>
</html>
`;
}

/**
 * T2: one ECO volume index page (A-E). Pure navigation over that volume's
 * 100 ECO codes -- zero Explorer requests. `codeRows` groups the vendored
 * dataset by code (not family), since a single ECO code can carry more than
 * one distinct family/name (spec 3.2's own measured example: A00 alone
 * covers 144 differently-named "Uncommon Openings" lines).
 *
 * @param {object} opts
 * @param {string} opts.volume 'A'..'E'
 * @param {Array<{eco:string, names:Array<{name:string, href:string|null}>, lineCount:number}>} opts.codeRows sorted by eco code
 * @param {object} opts.nav
 */
function renderEcoVolumeIndexPage({ volume, codeRows, nav, strategy = '' }) {
  const label = VOLUME_LABELS[volume];
  const filename = ecoVolumeFilename(volume);
  const totalLines = codeRows.reduce((sum, r) => sum + r.lineCount, 0);
  const title = pageTitle(`ECO Volume ${volume}: ${VOLUME_LABELS_SHORT[volume]}`);
  let description = `All ${codeRows.length} ECO codes in Volume ${volume} (${label}), Encyclopaedia of Chess Openings, with links to the openings tracked on this site.`;
  if (description.length > 160) {
    description = `All ${codeRows.length} ECO codes in Volume ${volume}: ${VOLUME_LABELS_SHORT[volume]}, with links to the openings tracked on this site.`;
  }
  const canonical = absoluteUrl(filename);
  const breadcrumbItems = [
    { label: 'Home', href: nav.home },
    { label: 'Chess Opening Encyclopedia', href: ECO_INDEX_FILE },
    { label: `Volume ${volume}`, href: filename },
  ];

  const terms = codeRows.map((r) => ({
    termCode: r.eco,
    name: r.names.map((n) => n.name).join(', '),
    url: r.names.find((n) => n.href) ? absoluteUrl(r.names.find((n) => n.href).href) : undefined,
  }));
  const jsonLd = [
    breadcrumbJsonLd(breadcrumbItems),
    definedTermSetJsonLd({ name: `ECO Volume ${volume}: ${label}`, url: canonical, terms }),
  ].join('\n  ');

  const rows = codeRows
    .map((r) => {
      const names = r.names
        .map((n) => {
          const label = n.variation ? `${displayName(n.name)}: ${displayName(n.variation)}` : displayName(n.name);
          return n.href ? `<span><a href="${escapeHtml(n.href)}">${label}</a></span>` : `<span>${label}</span>`;
        })
        .join('');
      return `<tr><td><span class="eco-chip">${escapeHtml(r.eco)}</span></td><td class="eco-names">${names}</td><td class="num">${r.lineCount}</td></tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, jsonLd })}
<body>
<div class="page">
  ${renderHeader(nav, 'eco')}
  <main id="main-content">
    ${renderBreadcrumb(breadcrumbItems)}
    <h1 class="page-title">ECO Volume ${escapeHtml(volume)}: ${escapeHtml(label)}</h1>
    <p class="subtitle">${codeRows.length} ECO codes, ${totalLines.toLocaleString()} named lines. Openings with a link
       have their own page here.</p>

    <h2>What&rsquo;s in this volume</h2>
    <p>${displayName(strategy)}</p>

    <h2>All codes in Volume ${escapeHtml(volume)}</h2>
    ${wrapTable(`
      <table class="eco-index-table">
        <caption class="sr-only">ECO Volume ${escapeHtml(volume)} codes</caption>
        <thead><tr><th scope="col">Code</th><th scope="col">Name(s)</th><th scope="col" class="num">Lines</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`, `ECO Volume ${volume} codes`)}

    <h2>Other volumes</h2>
    <p>${Object.keys(VOLUME_LABELS).filter((v) => v !== volume).map((v) => `<a href="${ecoVolumeFilename(v)}">Volume ${v}</a>`).join(' &middot; ')}
       &middot; <a href="${ECO_INDEX_FILE}">All ECO families &rarr;</a></p>
  </main>
  ${renderFooter(`ECO classification data from the CC0-licensed <a href="https://github.com/lichess-org/chess-openings" rel="noopener noreferrer">lichess.org opening database</a>.`, ECO_LEGAL_LINKS)}
</div>
</body>
</html>
`;
}

/**
 * T2: one page of the paginated all-families browse index -- every one of
 * the dataset's 149 families (not just the 64 T1 families), alphabetical,
 * a different traversal than the volume pages above (which are code-order
 * and therefore volume-bound by construction). Families under the T1
 * threshold (ecoFamilies.MIN_T1_LINES) render as plain text, honestly, with
 * no link to a page that doesn't exist.
 *
 * @param {object} opts
 * @param {Array<object>} opts.pageFamilies this page's slice of the full,
 *   sorted family index (ecoFamilies.buildFamilyIndex() entries)
 * @param {number} opts.pageNum 1-based
 * @param {number} opts.totalPages
 * @param {{totalFamilies:number, t1Count:number, totalLines:number}} opts.stats
 * @param {object} opts.nav
 */
function renderEcoIndexPage({ pageFamilies, pageNum, totalPages, stats, nav }) {
  const filename = ecoIndexPageFilename(pageNum);
  const title = pageNum === 1
    ? pageTitle('Chess Opening Explorer: All 500 ECO Codes')
    : pageTitle(`Chess Opening Families, Page ${pageNum} of ${totalPages}`);
  const description = pageNum === 1
    ? `Browse all ${stats.totalFamilies} named chess opening families across all 500 ECO codes, from the standard Encyclopaedia of Chess Openings classification.`
    : `Chess opening families ${pageFamilies[0].family}–${pageFamilies[pageFamilies.length - 1].family}, page ${pageNum} of ${totalPages}.`;
  const canonical = absoluteUrl(filename);
  const breadcrumbItems = [
    { label: 'Home', href: nav.home },
    { label: 'Chess Opening Encyclopedia', href: ECO_INDEX_FILE },
    ...(pageNum > 1 ? [{ label: `Page ${pageNum}`, href: filename }] : []),
  ];

  const jsonLd = [
    breadcrumbJsonLd(breadcrumbItems),
    itemListJsonLd({
      name: 'Chess opening families',
      items: pageFamilies.map((f) => ({
        name: f.family,
        url: f.lineCount >= 8 ? absoluteUrl(familyHubFilename(f.slug)) : undefined,
      })),
    }),
  ].join('\n  ');

  const rows = pageFamilies
    .map((f) => {
      const isT1 = f.lineCount >= 8;
      const nameCell = isT1
        ? `<a href="${escapeHtml(familyHubFilename(f.slug))}">${displayName(f.family)}</a>`
        : displayName(f.family);
      return `<tr><td>${nameCell}</td><td><span class="eco-chip">${escapeHtml(ecoRangeLabel(f.ecoCodes))}</span></td><td class="num">${f.lineCount}</td></tr>`;
    })
    .join('');

  // Carries its own leading newline + indent, same reasoning as introSection
  // below: with a single page this is '', and an indented template line of its
  // own would be left holding nothing but whitespace.
  const pagination = totalPages > 1
    ? `\n    <nav class="pagination" aria-label="Chess Opening Encyclopedia pages">
      ${pageNum > 1 ? `<a href="${escapeHtml(ecoIndexPageFilename(pageNum - 1))}" rel="prev">&larr; Previous page</a>` : '<span></span>'}
      <span class="pagination-status">Page ${pageNum} of ${totalPages}</span>
      ${pageNum < totalPages ? `<a href="${escapeHtml(ecoIndexPageFilename(pageNum + 1))}" rel="next">Next page &rarr;</a>` : '<span></span>'}
    </nav>`
    : '';

  // '' on every page after the first (see the template below) --
  // precomputed with its own leading "\n    " so the call site can
  // interpolate it directly against the preceding tag with no separate
  // indented template line, same reasoning as renderOpeningPage's
  // drillCtaHtml (src/renderContent.js): an indented "    ${introSection}"
  // line would be a whitespace-only line on every page but the first.
  const introSection = pageNum === 1
    ? `\n    <p class="subtitle">The Encyclopaedia of Chess Openings (ECO) sorts openings into
       500 codes in five volumes, A to E. There are ${stats.totalLines.toLocaleString()} named lines here in ${stats.totalFamilies} families.
       The ${stats.t1Count} families with 8 or more lines have their own page, linked in the table.</p>
    <p>You can also <a href="${ECO_EXPLORER_FILE}">search all ${stats.totalLines.toLocaleString()} lines and play them on a board</a>.</p>
    <h2>Browse by ECO volume</h2>
    <p>${Object.keys(VOLUME_LABELS).map((v) => `<a href="${ecoVolumeFilename(v)}">Volume ${v}: ${escapeHtml(VOLUME_LABELS[v])}</a>`).join(' &middot; ')}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical, jsonLd })}
<body>
<div class="page">
  ${renderHeader(nav, 'eco')}
  <main id="main-content">
    ${renderBreadcrumb(breadcrumbItems)}
    <h1 class="page-title">${pageNum === 1 ? 'Chess opening families, A–Z' : `Chess opening families, page ${pageNum} of ${totalPages}`}</h1>${introSection}

    <h2>Families ${escapeHtml(pageFamilies[0].family)}&ndash;${escapeHtml(pageFamilies[pageFamilies.length - 1].family)}</h2>
    ${wrapTable(`
      <table>
        <caption class="sr-only">Chess opening families, page ${pageNum}</caption>
        <thead><tr><th scope="col">Family</th><th scope="col">ECO codes</th><th scope="col" class="num">Lines</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`, `Chess opening families, page ${pageNum}`)}${pagination}
  </main>
  ${renderFooter(`ECO classification data from the CC0-licensed <a href="https://github.com/lichess-org/chess-openings" rel="noopener noreferrer">lichess.org opening database</a>.`, ECO_LEGAL_LINKS)}
</div>
</body>
</html>
`;
}

module.exports = {
  VOLUME_LABELS,
  ECO_INDEX_FILE,
  ecoVolumeFilename,
  ecoIndexPageFilename,
  ecoRangeLabel,
  renderFamilyHubPage,
  renderEcoVolumeIndexPage,
  renderEcoIndexPage,
};
