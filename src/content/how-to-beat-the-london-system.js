'use strict';

/**
 * Editorial guide. Every number in `render()` is pulled from `ctx.entries`
 * at build time -- the same already-fetched opening models the opening
 * pages themselves use -- so this file has no hand-typed statistics to go
 * stale or be wrong. To regenerate it, re-run `npm run build:static`, which
 * re-fetches the underlying opening data and re-renders this page from it;
 * a human should spot-check the rendered output before it ships publicly.
 */

const { atBand } = require('../ratingBands');

const SLUG = 'how-to-beat-the-london-system';

const meta = {
  slug: SLUG,
  title: 'How to beat the London System',
  description: "How to beat the London System as Black: the replies to 1.d4 d5 2.Bf4 that score best in real club games, with the position to aim for.",
  targetQuery: 'how to beat the london system',
  related: ['london-system', 'queens-gambit'],
  hasBoard: true,
};

function render(ctx) {
  const { entries, escapeHtml, formatPct, wrapTable, spriteDefsHtml, renderBoardDiagram, START_BOARD, applyUciMoves } = ctx;
  const entry = entries.find((e) => e.openingConfig.slug === 'london-system');
  if (!entry) {
    return '<p class="empty-note">London System data was not available in this build.</p>';
  }
  const { model, openingConfig } = entry;
  const mainBand = model.bands.find((b) => b.band === model.defaultBand) || model.bands[0];
  const lineUcis = openingConfig.line.map((p) => p.uci);
  const londonBoard = applyUciMoves(START_BOARD, lineUcis);

  const withScore = (model.topReplies || []).map((m) => ({
    ...m,
    blackScore: m.winPct == null || m.drawPct == null ? null : Number((m.winPct + m.drawPct / 2).toFixed(1)),
  }));
  const byScore = [...withScore].filter((m) => m.blackScore != null).sort((a, b) => b.blackScore - a.blackScore);
  const byPopularity = [...withScore].sort((a, b) => b.games - a.games);

  const bestRows = byScore
    .slice(0, 3)
    .map(
      (m) => `<tr><td><a href="https://lichess.org/analysis/pgn/${encodeURIComponent(`1. d4 d5 2. Bf4 ${m.san}`)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.san)}</a></td><td>${m.games.toLocaleString()}</td><td>${formatPct(m.playedPct)}%</td><td>${formatPct(m.blackScore)}%</td></tr>`
    )
    .join('');

  const mostCommon = byPopularity[0];
  const topScoring = byScore[0];

  // Site-audit fix ("articles that admit they can't deliver their
  // headline"): a "no trap found" result is real and worth stating
  // honestly, but shipping only the generator's own empty-state sentence
  // under a heading that promises a mistake is exactly the thin-content
  // shape the audit flagged. When there genuinely is no flagged mistake,
  // retitle the section honestly and replace it with real content this
  // exact position's own data already supports: a board of the
  // top-scoring reply, with the real numbers behind why it works.
  const hasMistakes = (model.mistakes || []).length > 0;
  const mistakesHeading = hasMistakes ? 'A mistake the data flags' : 'What it looks like';
  const mistakesIntro = hasMistakes
    ? 'Independent of any specific &ldquo;trap,&rdquo; the numbers on this exact position highlight moves that are common but underperform:'
    : (topScoring && topScoring.san === 'c5'
      ? 'There is no trap that wins on the spot. Hit White&rsquo;s center early, before the setup is finished.'
      : 'There is no trap that wins on the spot. This is the position to aim for.');
  const mistakesHtml = hasMistakes
    ? `<ul>${model.mistakes
        .map(
          (m) => `<li class="callout"><strong>${escapeHtml(m.san)}</strong> is played in ${formatPct(m.playedPct)}% of games in this exact position, but scores only ${formatPct(m.score)}% for Black ${escapeHtml(atBand(model.defaultBand))}${
            m.punishingReply
              ? ` - White&rsquo;s most common answer, <strong>${escapeHtml(m.punishingReply.san)}</strong>, scores ${formatPct(m.punishingReply.winPct + m.punishingReply.drawPct / 2)}% for White.`
              : '.'
          }</li>`
        )
        .join('')}</ul>`
    : topScoring
      ? `<figure class="board-figure">
      ${renderBoardDiagram(applyUciMoves(londonBoard, [topScoring.uci]), { label: `Position after 1.d4 d5 2.Bf4 ${topScoring.san}` })}
      <figcaption>After 2...${escapeHtml(topScoring.san)}.</figcaption>
    </figure>
    <p>${formatPct(topScoring.playedPct)}% of players choose it ${escapeHtml(atBand(model.defaultBand))}.${mostCommon && topScoring.san !== mostCommon.san ? ' Learn the next few moves and you will often know the position better than your opponent.' : ''}</p>`
      : '<p class="empty-note">Not enough reply data was available in this build to identify a top-scoring line.</p>';

  return `
    <p>${topScoring ? `<strong>Try 2...${escapeHtml(topScoring.san)}.</strong> Of Black&rsquo;s common replies to the London (1.d4 d5 2.Bf4), it scores best ${escapeHtml(atBand(model.defaultBand))}: ${formatPct(topScoring.blackScore)}% for Black over ${topScoring.games.toLocaleString()} games.${topScoring.games < 1000 ? ' That is a small sample, so call it a good bet, not a proof.' : ''}` : 'The London (1.d4 d5 2.Bf4) is easy for White to play and hard to punish.'}${mainBand.scoreForSide != null ? ` Against everything together, White scores ${formatPct(mainBand.scoreForSide)}%.` : ''}</p>

    ${spriteDefsHtml()}
    <figure class="board-figure">
      ${renderBoardDiagram(londonBoard, { label: 'Position after 1.d4 d5 2.Bf4, the London System setup' })}
      <figcaption>The London System after 1.d4 d5 2.Bf4.</figcaption>
    </figure>

    <h2>Black&rsquo;s best replies</h2>
    <p>The three common replies that score highest for Black:</p>
    ${bestRows ? wrapTable(`<table><caption class="sr-only">Best-scoring replies for Black against the London System</caption><thead><tr><th scope="col">Move</th><th scope="col">Games</th><th scope="col">Played</th><th scope="col">Score for Black</th></tr></thead><tbody>${bestRows}</tbody></table>`, 'Best-scoring replies for Black against the London System') : '<p class="empty-note">Not enough reply data was available for this build.</p>'}
    ${mostCommon && topScoring && mostCommon.san !== topScoring.san ? `<p>Most players choose <strong>${escapeHtml(mostCommon.san)}</strong> instead (${mostCommon.games.toLocaleString()} games). It scores ${formatPct(mostCommon.blackScore)}% for Black.</p>` : ''}

    <h2>${escapeHtml(mistakesHeading)}</h2>
    <p>${mistakesIntro}</p>
    ${mistakesHtml}

    <h2>What to do next</h2>
    <p>The <a href="london-system.html">London System page &rarr;</a> shows how it scores at every rating. Want to try it from White&rsquo;s side? <a href="drill.html#opening=london-system">Practice the London &rarr;</a></p>
  `;
}

module.exports = { meta, render };
