'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');

/**
 * Editorial guide. Every number in `render()` is computed at build time from
 * `ctx.entries` -- the same already-fetched opening models the opening pages
 * themselves use -- so this file has no hand-typed statistics to go stale or
 * be wrong. The worked examples (which opening has the biggest/smallest
 * sample, which position's most-played reply underperforms its best-scoring
 * one) are SELECTED from the data at build time too, so a re-fetch can
 * legitimately change which openings this article uses as examples. To
 * regenerate, re-run `npm run build:static`; a human should spot-check the
 * rendered output before it ships publicly.
 */

const SLUG = 'how-to-build-your-opening-repertoire';

const meta = {
  slug: SLUG,
  title: 'How to build your opening repertoire',
  description: 'Build a chess opening repertoire in five steps: pick four openings, check they win at your rating, practice them, and fix what goes wrong.',
  targetQuery: 'how to build an opening repertoire',
  related: ['italian-game', 'caro-kann-defense'],
};

const MIN_REPLY_GAMES = 1000;

/** Standard chess score (win=1, draw=0.5) for a reply row, or null when either rate is suppressed. */
function replyScore(m) {
  return m.winPct == null || m.drawPct == null ? null : Number((m.winPct + m.drawPct / 2).toFixed(1));
}

function render(ctx) {
  const { entries, escapeHtml, displayName, formatPct, formatGamesAbbrev, formatSanLine, wrapTable } = ctx;

  // Step 1's shortlist: every tracked opening with usable default-band data,
  // White choices first, best score first within each side.
  const shortlist = entries
    .map(({ openingConfig, model }) => {
      const band = model.bands.find((b) => b.band === model.defaultBand);
      return band && band.enoughData
        ? { slug: openingConfig.slug, name: model.name, side: model.side, line: openingConfig.line, band }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.side === b.side ? b.band.scoreForSide - a.band.scoreForSide : a.side === 'white' ? -1 : 1));

  const shortlistRows = shortlist
    .map(
      (e) => `<tr><td>${sideName(e.side)}</td><td><a href="${escapeHtml(e.slug)}.html">${displayName(e.name)}</a></td><td>${escapeHtml(formatSanLine(e.line))}</td><td>${formatPct(e.band.scoreForSide)}%</td><td>${formatGamesAbbrev(e.band.games)}</td></tr>`
    )
    .join('');

  // Step 2's worked example: within one tracked position, the most-played
  // candidate reply against the least-played one -- the sample-size cliff a
  // reader actually falls off when they follow a rarer move, shown from this
  // build's own numbers. Picks the position with the steepest cliff (largest
  // games ratio) so the contrast is as real as the data allows.
  let cliff = null;
  for (const { model } of entries) {
    const replies = (model.topReplies || []).filter((m) => m.games > 0 && m.winPct != null && m.winCI != null);
    if (replies.length < 2) continue;
    const most = [...replies].sort((a, b) => b.games - a.games)[0];
    const least = [...replies].sort((a, b) => a.games - b.games)[0];
    if (most.games <= least.games) continue;
    const ratio = most.games / least.games;
    if (cliff == null || ratio > cliff.ratio) {
      cliff = { openingSlug: model.slug, openingName: model.name, band: model.defaultBand, side: model.opponentColor, most, least, ratio };
    }
  }
  // Never print a bare "+/-0.0" -- an interval that rounds to zero reads as
  // "zero uncertainty", which is the one thing an interval must never claim.
  const ciText = (ci) => (ci < 0.05 ? 'under 0.1' : formatPct(ci));
  const sampleExampleHtml = cliff
    ? `<p>Here is one real position. In the <a href="${escapeHtml(cliff.openingSlug)}.html">${escapeHtml(cliff.openingName)}</a> position ${escapeHtml(atBand(cliff.band))}, the most-played reply, <strong>${escapeHtml(cliff.most.san)}</strong>, has ${cliff.most.games.toLocaleString()} games behind its ${formatPct(cliff.most.winPct)}% win rate. The least-played reply we list, <strong>${escapeHtml(cliff.least.san)}</strong>, has ${cliff.least.games.toLocaleString()}, about ${Math.round(cliff.ratio).toLocaleString()}&times; fewer. That is a margin of ${ciText(cliff.most.winCI)} points against ${ciText(cliff.least.winCI)}. The second number is close to a guess.</p>`
    : '<p class="empty-note">This build did not have a position with enough distinct replies to show a sample-size comparison.</p>';

  // Step 3's worked example: a tracked position where the most-played reply
  // is NOT the best-scoring reply (among replies with a real sample) -- the
  // popularity trap, shown from this site's own data rather than asserted.
  // Picks the example with the largest score gap so the contrast is real
  // rather than within-noise.
  let trap = null;
  for (const { openingConfig, model } of entries) {
    const replies = (model.topReplies || [])
      .filter((m) => m.games >= MIN_REPLY_GAMES)
      .map((m) => ({ ...m, score: replyScore(m), scoreCIApprox: m.winCI != null && m.drawCI != null ? m.winCI + m.drawCI / 2 : null }))
      .filter((m) => m.score != null && m.scoreCIApprox != null);
    if (replies.length < 2) continue;
    const mostPlayed = [...replies].sort((a, b) => b.games - a.games)[0];
    const bestScoring = [...replies].sort((a, b) => b.score - a.score)[0];
    if (mostPlayed.san === bestScoring.san) continue;
    const gap = bestScoring.score - mostPlayed.score;
    // Only present a gap the data can actually distinguish: it must clear
    // both replies' (conservatively combined) score uncertainty -- the same
    // don't-read-noise-as-signal rule step 2 just taught.
    if (gap <= mostPlayed.scoreCIApprox + bestScoring.scoreCIApprox) continue;
    if (trap == null || gap > trap.gap) {
      trap = { openingSlug: openingConfig.slug, openingName: model.name, band: model.defaultBand, side: model.opponentColor, mostPlayed, bestScoring, gap };
    }
  }
  const trapHtml = trap
    ? `<p>For example, in the <a href="${escapeHtml(trap.openingSlug)}.html">${escapeHtml(trap.openingName)}</a> position ${escapeHtml(atBand(trap.band))}, the most-played reply is <strong>${escapeHtml(trap.mostPlayed.san)}</strong> (${formatGamesAbbrev(trap.mostPlayed.games)} games), scoring ${formatPct(trap.mostPlayed.score)}% for ${sideName(trap.side)}. But <strong>${escapeHtml(trap.bestScoring.san)}</strong> (${formatGamesAbbrev(trap.bestScoring.games)} games) scores ${formatPct(trap.bestScoring.score)}%, a ${formatPct(trap.gap)}-point difference that comfortably clears both moves&rsquo; &plusmn; ranges.</p>`
    : '<p>Right now, none of the openings here has a popular reply that is clearly worse than its best one. That changes as you go deeper, so keep checking.</p>';

  // Step 4's count: how many tracked positions have at least one common move
  // that measurably underperforms (the same CI-gated test the opening pages
  // use) -- evidence that "just play the common moves" fails somewhere
  // specific, not a vague claim that club players make mistakes.
  const mistakeCount = entries.filter((e) => (e.model.mistakes || []).length > 0).length;

  return `
    <p><strong>You need about four openings:</strong> one or two for White, one answer to 1.e4 and one answer to 1.d4. That is enough to start every game in a position you know. Here is how to choose them and make them stick.</p>

    <h2>Step 1: pick from a short list</h2>
    <p>${shortlist.length ? `These ${shortlist.length} openings are all sound and common enough that you will get to play them.` : 'Start with sound, common openings, so you get to play them.'} Choose by the positions you like. Use the score to settle a tie.</p>
    ${shortlistRows ? wrapTable(`<table><caption class="sr-only">Tracked openings with score and sample size at 1600-1800</caption><thead><tr><th scope="col">You play</th><th scope="col">Opening</th><th scope="col">Line</th><th scope="col">Score</th><th scope="col">Games</th></tr></thead><tbody>${shortlistRows}</tbody></table>`, 'Tracked openings with score and sample size at 1600-1800') : '<p class="empty-note">Opening data was not available in this build.</p>'}
    <p>A two-point edge will not save you in a position you hate playing.</p>

    <h2>Step 2: check how many games are behind a number</h2>
    <p>A win rate from 100 games can be off by 10 points. From 5,000 games it is off by one or two. That is what the &plusmn; next to our numbers means. The further you go into an opening, the fewer games there are, but the percentages look just as sure of themselves.</p>
    ${sampleExampleHtml}
    <p>If two moves are closer together than their &plusmn;, treat them as equal.</p>

    <h2>Step 3: don&rsquo;t confuse popular with good</h2>
    <p>The most-played move is often just the most familiar one. Look at the score next to it before you copy it.</p>
    ${trapHtml}

    <h2>Step 4: prepare for what people really play</h2>
    <p>${mistakeCount > 0
      ? `In ${mistakeCount} of the ${entries.length} openings here, at least one common reply at 1600-1800 clearly scores worse than the rest.`
      : 'Your opponents will not play the main line from the book.'} Learn answers to the replies you will meet most, and leave the rare ones for later. Each opening page lists them, and the <a href="most-common-opening-mistakes-1600-1800.html">weakest popular replies at 1600-1800 &rarr;</a> shows where the easy points are.</p>

    <h2>Step 5: practice, play, fix</h2>
    <p><a href="drill.html">Practice your openings from the board &rarr;</a> until the first few moves are automatic. Then play. When a game goes wrong early, look that position up before you blame the opening.</p>
    <p>Ready to write yours down? <a href="repertoire-builder.html">Build it move by move &rarr;</a> Prefer it done for you? The <a href="repertoire-packs.html">repertoire packs &rarr;</a> cover one color at one rating.</p>
  `;
}

module.exports = { meta, render };
