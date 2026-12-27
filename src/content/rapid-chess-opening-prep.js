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
  description: 'How much opening prep do you need for rapid chess? About 5 to 8 moves and one plan. A 20-minute routine, and the openings you will meet most often.',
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
    <p><strong>Learn the first 5 to 8 moves and one plan for the middlegame.</strong> Anything beyond that rarely comes up in a rapid game, and you&rsquo;d get more from an hour of tactics.</p>

    <h2>Why 5 to 8 moves?</h2>
    <p>With ten or fifteen minutes on the clock your opponent has time to notice a bad plan, so you can&rsquo;t get away with as much as in blitz. But club games leave the book early, and the player who knows move 15 of a long line usually never gets to show it. What preparation does give you is time. If the first eight moves take you half a minute, you have the rest of the clock for the part that&rsquo;s hard.</p>

    <h2>Start with what you&rsquo;ll meet</h2>
    <p>These come up most often ${escapeHtml(atBand(defaultBand))}, so work on them gets used.</p>
    ${sampleRows ? wrapTable(`<table><caption class="sr-only">Openings ranked by sample size ${escapeHtml(atBand(defaultBand))}</caption><thead><tr><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${sampleRows}</tbody></table>`, `Openings ranked by sample size ${atBand(defaultBand)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

    <p class="confound-note">These numbers come from ${escapeHtml(disclosure)}. In rapid the mix will be a little different.</p>

    <h2>A 20-minute routine</h2>
    <ol>
      <li>Pick one opening for White and an answer to 1.e4 and to 1.d4.${topPick ? ` If you want the one you&rsquo;ll reach most often, that&rsquo;s the <a href="${escapeHtml(topPick.slug)}.html">${displayName(topPick.name)}</a> as ${escapeHtml(topPickSideLabel)}.` : ''}</li>
      <li><a href="drill.html">Play the moves on the practice board</a> until you stop hesitating. Reading a list of moves doesn&rsquo;t stick nearly as well.</li>
      <li>Write down what each side wants, in a sentence each. If you can&rsquo;t, look at a couple of master games on the opening&rsquo;s page.</li>
      <li>After each rapid game, find the move where you ran out of preparation and learn what you should have played there.</li>
    </ol>

    <p>The <a href="opening-report.html">opening report</a> will do that last step for your recent games. If you also play other speeds, there&rsquo;s a guide to <a href="opening-strategy-by-time-control.html">blitz and classical openings</a>.</p>
  `;
}

module.exports = { meta, render };
