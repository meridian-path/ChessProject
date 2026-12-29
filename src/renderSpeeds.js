'use strict';

/**
 * The best openings for bullet, blitz and rapid, at every rating
 * (src/speedRates.js does the counting). The page ships with all ratings
 * together; speeds.client.js redraws the same lists for one rating from the
 * JSON at the foot of the page. It lives at the address of the guide it
 * replaced, which could only talk about speeds in general.
 */

const { atBand, bandLabel } = require('./ratingBands');
const { escapeHtml, displayName, formatPct, sideName, renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb } = require('./render');
const { breadcrumbJsonLd } = require('./structuredData');
const { absoluteUrl, dataSourceHtml } = require('./site');
const { FIRST_MOVES, withThe } = require('./winRates');
const { SWITCH_CSS } = require('./ratingSwitch');
const { SPEEDS, VIEWS, ALL, LEAST_GAMES, topAt, speedChanges, rowAt } = require('./speedRates');
const { SPEED_LABELS, columnsHtml, changesHtml, everyHtml } = require('./speedRank');

const SPEEDS_FILE = 'opening-strategy-by-time-control.html';
const SPEEDS_SLUG = 'opening-strategy-by-time-control';
const SIDES = ['white', 'black'];
const TITLE = 'Best Chess Openings for Bullet, Blitz and Rapid, by Win Rate';
// Changes shown when luck could explain them: enough to see where to look.
const MAYBES = 5;

const SPEEDS_CSS = `
${SWITCH_CSS}
html:not(.js) .speed-tools { display: none; }
.speed-tools { margin-top: var(--space-5); }
.switch--all { grid-template-columns: repeat(3, auto); }
.switch--all button:first-child { grid-column: 1 / -1; }
@media (max-width: 480px) { .switch--all { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1000px) { .switch--all { grid-template-columns: repeat(7, auto); } .switch--all button:first-child { grid-column: auto; } }
.speed-answer { margin: var(--space-4) 0 0; font-size: var(--text-md); line-height: 1.4; }
.speed-answer span { display: block; margin-top: var(--space-2); }
.speed-answer small { display: block; margin-top: var(--space-3); max-width: 40rem; font-size: var(--text-sm); }
.speed-answer a { color: inherit; }
.speed-side { padding-block: var(--space-6); }
.speed-side + .speed-side { margin-top: 0; }
.speed-side h2 { margin: 0; font: var(--type-section-lead); font-size: clamp(1.75rem, 1.4rem + 1.4vw, 2.75rem); line-height: 1; }
.speed-columns { display: grid; gap: var(--space-6); margin-top: var(--space-5); }
.speed-columns h3 { margin: 0; padding-bottom: var(--space-2); border-bottom: 2px solid currentColor; font: var(--weight-bold) condensed 1.75rem/1 var(--font-display); }
.speed-columns p { margin: var(--space-3) 0 0; font-size: var(--text-sm); }
.speed-list { list-style: none; margin: 0; padding: 0; }
main .speed-list li { max-width: none; margin: 0; border-bottom: 1px solid currentColor; }
.speed-list a { display: grid; grid-template-columns: 52px minmax(0, 1fr) auto; gap: 0 var(--space-3); align-items: center; padding: var(--space-2) 0; color: inherit; text-decoration: none; }
.speed-list .opening-mark { grid-row: 1 / span 2; }
.speed-list b { align-self: end; font: var(--weight-bold) condensed 1.375rem/1.1 var(--font-display); }
.speed-list a:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
.speed-list strong { grid-row: 1 / span 2; grid-column: 3; font: var(--weight-bold) condensed 1.625rem/1 var(--font-display); font-variant-numeric: tabular-nums; }
.speed-list span { grid-column: 2; align-self: start; font-size: var(--text-sm); }
.speed-list .mk .mk-case { stroke-width: 8; }
.speed-list .mk circle.mk-case { stroke-width: 4; }
.speed-list .mk .mk-core { stroke-width: 4; }
.speed-list .mk .mk-line { stroke-width: 6.5; }
.speed-table { min-width: 0; }
.speed-table td, .speed-table thead th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; }
.speed-table td, .speed-table th { padding-block: var(--space-2); }
.speed-table tbody th { font-weight: var(--weight-regular); }
.speed-table tbody tr:first-child th { padding-top: var(--space-4); font: var(--weight-bold) condensed 1.5rem/1 var(--font-display); }
.speed-table td b + span { font-size: var(--text-sm); }
.speed-best { min-width: 0; }
@media (min-width: 900px) { .speed-columns { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-7); } }
@media (max-width: 480px) { .speed-best { font-size: var(--text-sm); } .speed-best td, .speed-best th { padding: var(--space-2) var(--space-2) var(--space-2) 0; } .speed-table td, .speed-table th { padding-inline: 0 var(--space-2); } .speed-table td:last-child, .speed-table th:last-child { padding-right: 0; } .speed-table td b + span { display: block; } }
`;

function sentence(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function link(row, text = withThe(row.name)) {
  return `<a href="${escapeHtml(row.href)}">${displayName(text)}</a>`;
}

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/** Three lines, one for each speed: who scores best with White and with Black. */
function answerHtml(speeds, view) {
  const tops = speeds.flatMap((speed) => SIDES.map((side) => topAt(speeds, speed, view, side))).filter((top) => top.rows.length > 0);
  const tied = tops.filter((top) => top.level > 1).length;
  let caution = '';
  if (tied === tops.length && tied > 1) caution = ' Every one of these leads is too close to call, so look at who else is up there in the lists below.';
  else if (tied > 0) caution = ` ${sentence(COUNT_WORDS[tied])} of these ${COUNT_WORDS[tops.length]} ${tied > 1 ? 'leads are' : 'leads is'} too close to call, and the lists below say which.`;
  const lines = speeds.map((speed) => {
    const best = SIDES.map((side) => [side, topAt(speeds, speed, view, side).rows[0]]).filter(([, row]) => row);
    const said = best.map(([side, row]) => `${link(row)} for ${sideName(side)} (${formatPct(row.bands[view].score)}%)`).join(' and ');
    return `<span><b>${speed.label}:</b> ${said || 'not enough games to say'}.</span>`;
  });
  return `${lines.join('')}<small>The number is the score, wins plus half the draws.${caution}</small>`;
}

/** Under each list: who can't be told apart, and who sits higher on too few games. */
function noteFor(top, speed, view) {
  if (top.rows.length === 0) return `No opening has ${LEAST_GAMES.toLocaleString('en-US')} ${speed.label.toLowerCase()} games ${view === ALL ? 'at enough ratings' : escapeHtml(atBand(view))}.`;
  const [first, second] = top.rows;
  const tied = Math.min(top.level, top.rows.length);
  let level = `${sentence(displayName(withThe(first.name)))} is clear of the rest.`;
  if (!second) level = 'It&rsquo;s the only one with enough games.';
  else if (tied === top.rows.length) level = `${tied === 2 ? 'Both' : `All ${COUNT_WORDS[tied]}`} are too close to call.`;
  else if (tied > 1) level = `The first ${COUNT_WORDS[tied]} are too close to call.`;
  const { rarer } = top;
  return rarer ? `${level} ${link(rarer, sentence(withThe(rarer.name)))} scores higher, ${formatPct(rarer.bands[view].score)}%, but from only ${rarer.bands[view].games.toLocaleString('en-US')} games.` : level;
}

function scoresOf(speeds, slug, view) {
  return speeds.map((s) => rowAt(s, slug).bands[view].score);
}

/** The changes worth showing at one rating, and a sentence no stronger than they are. */
function changeAt(speeds, view) {
  const { compared, changes } = speedChanges(speeds, view);
  const real = changes.filter((c) => c.real);
  const maybe = changes.filter((c) => !c.real && Math.abs(c.change) > c.half).slice(0, MAYBES);
  const where = view === ALL ? '' : ` ${escapeHtml(atBand(view))}`;
  const row = (c) => rowAt(speeds[0], c.slug);
  let text = `I compared ${compared} openings${where}, and none of them changes by more than luck could explain.`;
  if (compared === 0) text = `There aren&rsquo;t enough games${where} to compare speeds.`;
  else if (real.length === 1) {
    const [c] = real;
    const score = (speed) => formatPct(rowAt(speeds.find((s) => s.key === speed), c.slug).bands[view].score);
    text = `I compared ${compared} openings${where}, and one of them changes by more than luck can explain: ${link(row(c))}. ${sideName(c.side)} scores ${score(c.from)}% with it in ${c.from} and ${score(c.to)}% in ${c.to}.`;
  } else if (real.length > 1) text = `I compared ${compared} openings${where}, and ${COUNT_WORDS[real.length] || real.length} of them change by more than luck can explain.`;
  if (maybe.length > 0) text += ` ${real.length > 0 ? 'The others in the table might be real too, but I wouldn&rsquo;t bet on them.' : 'These are the widest gaps, and they might be real, but I wouldn&rsquo;t bet on it.'}`;
  return { text, rows: [...real, ...maybe].map((c) => [c.slug, ...scoresOf(speeds, c.slug, view), Number(c.change.toFixed(1)), Number(c.half.toFixed(1)), c.real ? 1 : 0]) };
}

/** Everything on the page that depends on the rating. */
function speedPageData(speeds) {
  const views = Object.fromEntries(VIEWS.map((view) => {
    const top = Object.fromEntries(SIDES.map((side) => [side, Object.fromEntries(speeds.map((speed) => {
      const at = topAt(speeds, speed, view, side);
      return [speed.key, { rows: at.rows.map((r) => [r.slug, r.bands[view].score, r.bands[view].half, r.bands[view].games]), note: noteFor(at, speed, view) }];
    }))]));
    const every = speeds[0].rates.rows.filter((r) => !FIRST_MOVES[r.name])
      .map((r) => [r.slug, ...scoresOf(speeds, r.slug, view)])
      .filter(([, ...scores]) => scores.some((n) => n != null))
      .sort((a, b) => (b[2] || 0) - (a[2] || 0) || (b[1] || 0) - (a[1] || 0));
    return [view, { at: view === ALL ? 'all ratings' : atBand(view), answer: answerHtml(speeds, view), top, change: changeAt(speeds, view), every }];
  }));
  const used = new Set(Object.values(views).flatMap((v) => v.every.map(([slug]) => slug)));
  return {
    openings: Object.fromEntries(speeds[0].rates.rows.filter((r) => used.has(r.slug)).map((r) => [r.slug, { name: r.name, side: r.side, href: r.href, line: r.line.map((p) => p.uci) }])),
    views,
  };
}

/** One table per color: the best opening at every rating and speed. */
function bestTableHtml(speeds, side) {
  const rows = VIEWS.map((view) => `<tr><th scope="row">${escapeHtml(view === ALL ? 'All ratings' : bandLabel(view))}</th>${speeds.map((speed) => {
    const [best] = topAt(speeds, speed, view, side).rows;
    return `<td>${best ? `${link(best, best.name)}, ${formatPct(best.bands[view].score)}%` : 'Not enough games'}</td>`;
  }).join('')}</tr>`).join('');
  return `<section class="table-scroll" tabindex="0" aria-label="Best openings for ${sideName(side)} at every rating and speed"><table class="speed-best"><thead><tr><th scope="col">Rating</th>${speeds.map((s) => `<th scope="col">${s.label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></section>`;
}

function descriptionFor(speeds) {
  const plain = 'Which chess openings score best in bullet, blitz and rapid at your rating, and which ones really change with the clock. Counted from Lichess games.';
  if (!speeds) return plain;
  const [bullet, , rapid] = speeds.map((s) => SIDES.map((side) => topAt(speeds, s, ALL, side).rows[0]));
  if (![...bullet, ...rapid].every(Boolean)) return plain;
  const text = `In bullet ${withThe(bullet[0].name)} and ${withThe(bullet[1].name)} score best, in rapid ${withThe(rapid[0].name)} and ${withThe(rapid[1].name)}. See the best at your rating.`;
  return text.length <= 160 ? text : plain;
}

const ADVICE_HTML = `<h2>Should you play different openings at each speed?</h2>
    <p>I wouldn&rsquo;t learn a second set. What changes is how well you need to know the ones you have.</p>
    <p>In bullet and blitz, an opening you can play without thinking beats a better one you have to work out. The <a href="london-system.html">London System</a> is handy for that, since you make the same moves against almost anything. In a classical game your opponent can sit there for ten minutes and work out what&rsquo;s wrong with your gambit, so play something sound. That&rsquo;s the usual coaching advice, and I haven&rsquo;t measured it.</p>
    <p>For rapid there&rsquo;s <a href="rapid-chess-opening-prep.html">a guide to preparing your openings</a>. For blitz, ten minutes on the <a href="drill.html">practice board</a> will do more for you than this page, because it drills the moves until you stop thinking about them.</p>`;

function numbersHtml(speeds, data) {
  const { timesUsual } = speedChanges(speeds, ALL);
  const sides = SIDES.map((side) => `<section class="sheet sheet--${side === 'white' ? 'canary' : 'pink'} speed-side" aria-labelledby="speed-${side}-h">
      <h2 id="speed-${side}-h">Best for ${sideName(side)}, <span class="speed-at">${data.views[ALL].at}</span></h2>
      <div class="speed-columns" id="speed-${side}">${columnsHtml(data, ALL, side)}</div>
    </section>`).join('\n    ');
  return `${sides}

    <h2>Which openings change with the clock?</h2>
    <div id="speed-changes">${changesHtml(data, ALL)}</div>
    <p>If you compare this many openings, one or two will look different by luck alone. So before I call a change real, it has to be about ${timesUsual.toFixed(1)} times as wide as the usual margin of error. With a bar that high, luck gets one opening past it in about one table out of 20.</p>
    <p>The change is in points, from the fastest speed with enough games to the slowest. If White as a whole scores more in rapid than in bullet, that says nothing about your opening, so I take that part out first.</p>

    <h2>The best opening at every rating and speed</h2>
    <h3>For White</h3>
    ${bestTableHtml(speeds, 'white')}
    <h3>For Black</h3>
    ${bestTableHtml(speeds, 'black')}

    <h2>Every opening at all three speeds, <span class="speed-at">${data.views[ALL].at}</span></h2>
    <p>The score is for the side that plays the opening. A dash means there weren&rsquo;t enough games.</p>
    <section class="table-scroll" id="speed-every" tabindex="0" aria-label="Every opening at all three speeds">${everyHtml(data, ALL)}</section>

    ${ADVICE_HTML}

    <h2>How I counted</h2>
    <p>Score is wins plus half the draws. I count every game that reaches the opening&rsquo;s position, and a rating needs ${LEAST_GAMES.toLocaleString('en-US')} games of it at that speed before I show a number. Lichess decides what counts as bullet, blitz or rapid, and classical games are in with the rapid ones. The rating is the average of the two players.</p>
    <p>The lists leave out openings that hardly anyone plays at that speed, because those can look great by luck. You&rsquo;ll find them in the full table. The blitz numbers are the same ones you&rsquo;ll find on <a href="openings.html">the main ranking</a>, and there&rsquo;s more about the counting on the <a href="methodology.html">methodology page</a>.</p>`;
}

/** @param {Array|null} opts.speeds buildSpeedRates() output; without it the page is only the advice. */
function renderSpeedsPage({ speeds, nav, legalLinks, dataDate }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Openings', href: nav.openings }, { label: 'By speed', href: SPEEDS_FILE }];
  const data = speeds ? speedPageData(speeds) : null;
  const buttons = VIEWS.map((v) => `<button type="button" data-band="${escapeHtml(v)}" aria-pressed="${v === ALL}">${escapeHtml(v === ALL ? 'All ratings' : bandLabel(v).replace('-', ' to '))}</button>`).join('');
  const head = data
    ? `<p class="speed-answer" id="speed-answer">${data.views[ALL].answer}</p>
      <div class="speed-tools"><div class="switch switch--ratings switch--all" role="group" aria-label="Your rating">${buttons}</div></div>`
    : '<p class="subtitle">There are no counted games in this build, so this is only the advice.</p>';
  const scripts = data
    ? `<script type="application/json" id="speed-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  <script src="speeds.js" defer></script>`
    : '<!-- nothing to rank in this build -->';
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: TITLE,
    description: descriptionFor(speeds),
    canonical: absoluteUrl(SPEEDS_FILE),
    jsonLd: breadcrumbJsonLd(crumbs),
    extraCss: SPEEDS_CSS,
  })}
<body>
<div class="page">
  ${renderHeader(nav, 'openings', { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      ${renderBreadcrumb(crumbs)}
      <h1 class="page-title">Best openings for bullet, blitz and rapid</h1>
      ${head}
    </section>
    ${data ? numbersHtml(speeds, data) : ADVICE_HTML}
    <div class="action-row"><a class="action-link action-link--primary" href="chess-opening-tier-list.html">See the tier list</a><a class="action-link" href="openings.html">See the full ranking</a><a class="action-link" href="opening-report.html">Check your own openings</a></div>
  </main>
  ${renderFooter(dataSourceHtml(dataDate), legalLinks)}
  ${scripts}
</div>
</body>
</html>
`;
}

/** How the guides page lists it. */
const SPEEDS_GUIDE = {
  slug: SPEEDS_SLUG,
  title: 'Best openings for bullet, blitz and rapid',
  description: 'Which openings score best at each speed and rating, and which ones really change with the clock.',
};

module.exports = { SPEEDS_FILE, SPEEDS_GUIDE, SPEED_LABELS, SPEEDS, speedPageData, renderSpeedsPage };
