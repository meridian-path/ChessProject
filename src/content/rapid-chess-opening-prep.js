'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');

/**
 * Editorial guide answering "how should I prepare openings differently for
 * rapid than for blitz or classical?" -- distinct from
 * opening-strategy-by-time-control.js's own broader "does my opening need
 * to change across time controls" survey (which explicitly limits itself to
 * a light "practical way to use this" note on rapid, not a dedicated
 * prep-depth guide). This page answers a narrower, more actionable
 * question: how MUCH opening prep actually pays off at rapid time
 * controls, and which of this build's own tracked openings fit that prep
 * budget.
 *
 * Same two-claims-kept-separate discipline as every other guide in this
 * directory: general, well-established chess advice about time pressure
 * and prep depth (stated as such, not as this site's own finding), and
 * this build's own measured numbers (computed from ctx.entries, with the
 * same honest pool disclosure opening-strategy-by-time-control.js already
 * uses). This build only ever fetches one speed pool (blitz, in the
 * normal aggregate-backed build -- src/explorerSource.js's
 * actualPoolSpeeds()), so this page uses that blitz data as a stated
 * proxy for rapid rather than claiming rapid-specific numbers it doesn't
 * have: blitz and rapid both reward prep that survives time pressure, in
 * a way classical (deep calculation available) and bullet (no real prep
 * pays off at all) don't -- a defensible analogy, disclosed as one,
 * never presented as a rapid measurement.
 */

const SLUG = 'rapid-chess-opening-prep';

const meta = {
  slug: SLUG,
  title: 'Rapid chess opening prep',
  description: 'How much opening prep do you need for rapid chess? The first 5 to 8 moves and one plan. Here is a simple routine and good openings to use it on.',
  targetQuery: 'opening preparation for rapid chess',
  related: ['london-system', 'italian-game', 'caro-kann-defense'],
};

function render(ctx) {
  const { entries, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable, poolSpeeds, poolDisclosure } = ctx;

  const defaultBand = entries[0] ? entries[0].model.defaultBand : '1600-1800';

  const bySample = [...entries]
    .map(({ openingConfig, model }) => {
      const b = (model.bands || []).find((x) => x.band === defaultBand);
      return b && b.enoughData ? { slug: openingConfig.slug, name: model.name, side: model.side, games: b.games, score: b.scoreForSide } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.games - a.games)
    .slice(0, 8);

  const sampleRows = bySample
    .map((e) => `<tr><td><a href="${escapeHtml(e.slug)}.html">${displayName(e.name)}</a></td><td>${sideName(e.side)}</td><td>${formatGamesAbbrev(e.games)}</td><td>${formatPct(e.score)}%</td></tr>`)
    .join('');

  const disclosure = poolSpeeds && poolDisclosure ? poolDisclosure(poolSpeeds) : 'blitz games only';
  const topPick = bySample[0] || null;
  const topPickSideLabel = topPick ? (topPick.side === 'white' ? 'White' : 'Black') : null;

  return `
    <p><strong>Learn the first 5 to 8 moves and one plan for the middlegame. Then stop.</strong> That is all the opening work rapid rewards.</p>

    <h2>Why that much and no more</h2>
    <p>In blitz, nobody has time to punish a small mistake, so deep preparation rarely matters. In classical, both players can think for ten minutes, so it does. Rapid is in between. A bad plan will be punished, but games leave known theory early and are decided later. Knowing your setup saves you time on the clock, and that is worth more than move 15 of a long line.</p>

    <h2>Openings you will meet all the time</h2>
    <p>These are the openings we follow that come up most ${escapeHtml(atBand(defaultBand))}. The more often you reach an opening, the more your preparation pays off.</p>
    ${sampleRows ? wrapTable(`<table><caption class="sr-only">Openings ranked by sample size ${escapeHtml(atBand(defaultBand))}</caption><thead><tr><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${sampleRows}</tbody></table>`, `Openings ranked by sample size ${atBand(defaultBand)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

    <p class="confound-note">These numbers come from ${escapeHtml(disclosure)}. Your rapid opponents will not play exactly the same mix.</p>

    <h2>A 20-minute routine</h2>
    <ol>
      <li><strong>Pick one opening for each color.</strong> ${topPick ? `The <a href="${escapeHtml(topPick.slug)}.html">${displayName(topPick.name)}</a> as ${escapeHtml(topPickSideLabel)} is the one you will reach most often.` : 'Choose ones you will reach often.'}</li>
      <li><strong>Play it from the board, not from a list.</strong> <a href="drill.html">Practice the moves &rarr;</a> until you stop hesitating.</li>
      <li><strong>Write one sentence for each side:</strong> what is White trying to do, and what is Black trying to do?</li>
      <li><strong>After each rapid game, find where you left your preparation.</strong> Learn one more move there. Nothing else.</li>
    </ol>

    <h2>What to do next</h2>
    <p>Play other speeds too? See <a href="opening-strategy-by-time-control.html">blitz vs. classical opening strategy &rarr;</a> You can also <a href="opening-report.html">see which openings cost you points in your own games &rarr;</a></p>
  `;
}

module.exports = { meta, render };
