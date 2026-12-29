'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');

const { weakestRepliesHtml } = require('./weakestReplies');

/**
 * Factory for the 3 "most common opening mistakes at [band]" guides that
 * parallel the original most-common-opening-mistakes-1600-1800.js (kept as
 * its own file, unchanged, since it predates this factory and nothing about
 * its own behavior needs to change). Same reasoning as
 * bestOpeningsByRatingBand.js's own header comment: one factory rather than
 * 3 near-duplicate files, every number pulled from ctx.entries the same way.
 *
 * Why this didn't ship earlier: findCommonMistakes() (src/processOpenings.js)
 * used to only ever run against the DEFAULT_BAND response inside
 * buildOpeningModel. That was mistaken for a real data limitation in an
 * earlier pass (recentGames genuinely is default-band-only, since the dump
 * aggregate carries no per-game records at any band -- but the SEPARATE
 * `.balanced`/`resultingBalanced` fields findCommonMistakes() actually needs
 * are attached identically for every band by aggregateSource.js's
 * explorerShapedResponse(), since they're a property of the position lookup
 * itself, not of which call site asks for it). buildOpeningModel now exposes
 * `mistakesByBand` (every already-fetched band, zero extra Explorer calls)
 * alongside the original `mistakes` field, which these pages read via
 * processOpenings.js's aggregateMistakesAcrossOpenings(entries, band).
 *
 * Scope note carried over from the parent task: unlike the 1600-1800 page,
 * these 3 pages never show a "most common answer" punishing-reply detail --
 * that needs one more conditional Explorer fetch per band (only made today
 * for the default band's top mistake) and is left as a disclosed future
 * enhancement. aggregateMistakesAcrossOpenings() already returns
 * `punishingReply: null` in that case, and the shared render() below treats
 * it as optional, same as the original page already does when a mistake
 * happens to have none.
 */

const { BANDS, bandSlug } = require('./bestOpeningsByRatingBand');
const { OPENINGS } = require('../openings');

const ORIGINAL_BAND = '1600-1800';
const OTHER_BANDS = BANDS.filter((b) => b !== ORIGINAL_BAND);

function mistakesPageSlug(band) {
  return `most-common-opening-mistakes-${bandSlug(band)}`;
}

function bandNavLinks(band, escapeHtml) {
  const bandIndex = BANDS.indexOf(band);
  const prevBand = bandIndex > 0 ? BANDS[bandIndex - 1] : null;
  const nextBand = bandIndex < BANDS.length - 1 ? BANDS[bandIndex + 1] : null;
  return [
    prevBand ? `<a href="${mistakesPageSlug(prevBand)}.html">&larr; Mistakes ${escapeHtml(atBand(prevBand))}</a>` : null,
    nextBand ? `<a href="${mistakesPageSlug(nextBand)}.html">Mistakes ${escapeHtml(atBand(nextBand))} &rarr;</a>` : null,
  ].filter(Boolean).join(' &middot; ');
}

function createPage(band) {
  const slug = mistakesPageSlug(band);

  const meta = {
    slug,
    title: `The most common opening mistakes ${atBand(band)}`,
    description: `The popular opening moves that score worst ${atBand(band)}, counted from Lichess games in ${OPENINGS.length} openings.`,
    targetQuery: `most common opening mistakes ${atBand(band)}`,
    related: [],
  };

  // Site-audit fix ("index reads templated"): see bestOpeningsByRatingBand.js's
  // own describeResult() comment for the full reasoning -- same fix, this
  // factory's own worst-scoring mistake in place of a top-ranked opening.
  function describeResult(ctx) {
    const { entries, aggregateMistakesAcrossOpenings, formatPct } = ctx;
    const worst = aggregateMistakesAcrossOpenings(entries, band)[0];
    if (!worst) return meta.description;
    const rich = `${atBand(band, true)}, ${worst.san} in the ${worst.name} is played ${formatPct(worst.playedPct)}% of the time but scores only ${formatPct(worst.score)}% for the side playing it.`;
    return rich.length <= 160 ? rich : meta.description;
  }

  function render(ctx) {
    const { entries, aggregateMistakesAcrossOpenings, escapeHtml, displayName, formatPct } = ctx;
    const all = aggregateMistakesAcrossOpenings(entries, band);

    const items = all
      .slice(0, 10)
      .map((m) => {
        const follow = m.punishingReply
          ? ` The most common answer, <strong>${escapeHtml(m.punishingReply.san)}</strong>, scores ${
              m.punishingReply.winPct != null ? formatPct(m.punishingReply.winPct + m.punishingReply.drawPct / 2) : '?'
            }%.`
          : '';
        return `<li class="callout">In the <a href="${escapeHtml(m.slug)}.html">${displayName(m.name)}</a>, <strong>${escapeHtml(m.san)}</strong> is played in ${formatPct(m.playedPct)}% of games ${escapeHtml(atBand(m.band))} but scores only ${formatPct(m.score)}% for ${sideName(m.opponentColor)}.${follow}</li>`;
      })
      .join('');

    return `
      <p>${all.length === 0
        ? 'Some popular opening moves do worse than others ' + escapeHtml(atBand(band)) + '. The list is based on who won, so an engine might disagree with some of it.'
        : 'A move is on this list if plenty of people play it ' + escapeHtml(atBand(band)) + ' and it scores clearly worse than the other moves. The list is based on who won, so an engine might disagree with some of it.'}</p>

      ${all.length === 0
        ? weakestRepliesHtml(ctx, band)
        : `<h2>Worst-scoring first</h2><ul class="callout-list">${items}</ul>`}

      <p>A win counts as 1 and a draw as half. A move that scores 45% doesn&rsquo;t lose by force, so keep playing it if you know what you&rsquo;re doing. If you&rsquo;ve been playing one of these out of habit, you can <a href="drill.html">learn a better reply on the practice board</a>.</p>
      <p>Other ratings: ${bandNavLinks(band, escapeHtml)}.</p>
    `;
  }

  return { meta, render, describeResult };
}

function createOpeningMistakesByBandPages() {
  return OTHER_BANDS.map((band) => createPage(band));
}

module.exports = { createOpeningMistakesByBandPages, OTHER_BANDS, mistakesPageSlug };
