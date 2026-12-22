'use strict';

const { atBand, bandLabel } = require('../ratingBands');
const SLUG = 'scandinavian-defense-at-club-level';

const meta = {
  slug: SLUG,
  title: 'The Scandinavian Defense at club level',
  description: 'Is the Scandinavian Defense any good at club level? See how 1...d5 really scores for Black from under 1200 to 2000+, and what White plays.',
  targetQuery: 'scandinavian defense at club level',
  related: ['scandinavian-defense', 'caro-kann-defense', 'french-defense'],
};

function render(ctx) {
  const { entries, rankOpeningsByScore, escapeHtml, formatPct, wrapTable } = ctx;
  const entry = entries.find((e) => e.openingConfig.slug === 'scandinavian-defense');
  if (!entry) {
    return '<p class="empty-note">Scandinavian Defense data was not available in this build.</p>';
  }
  const { model } = entry;

  const bandRows = model.bands
    .map((b) =>
      b.enoughData
        ? `<tr><td>${escapeHtml(bandLabel(b.band))}</td><td>${b.games.toLocaleString()}</td><td>${formatPct(b.scoreForSide)}%</td></tr>`
        : `<tr><td>${escapeHtml(bandLabel(b.band))}</td><td>${b.games.toLocaleString()}</td><td colspan="1">not enough games</td></tr>`
    )
    .join('');

  const rankedAtMain = rankOpeningsByScore(
    entries.filter((e) => e.model.side === 'black'),
    model.defaultBand
  );
  const position = rankedAtMain.findIndex((r) => r.slug === 'scandinavian-defense');

  const mainBand = model.bands.find((b) => b.band === model.defaultBand);
  const topTries = (model.topReplies || []).slice(0, 5);
  const tryRows = topTries
    .map((m) => `<tr><td><a href="https://lichess.org/analysis/pgn/${encodeURIComponent(`1. e4 d5 2. ${m.san}`)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.san)}</a></td><td>${m.games.toLocaleString()}</td><td>${formatPct(m.playedPct)}%</td></tr>`)
    .join('');

  return `
    <p>People love to call 1...d5 a beginner&rsquo;s mistake: it gives up the center, the queen moves twice. ${mainBand && mainBand.enoughData ? `<strong>In real games it scores ${formatPct(mainBand.scoreForSide)}% for Black ${escapeHtml(atBand(model.defaultBand))}</strong>, where 50% is breaking even.` : 'Here is how it does in real games.'}</p>

    <h2>How it scores at each rating</h2>
    ${wrapTable(`<table><caption class="sr-only">Scandinavian Defense score for Black by rating band</caption><thead><tr><th scope="col">Rating band</th><th scope="col">Games</th><th scope="col">Score for Black</th></tr></thead><tbody>${bandRows}</tbody></table>`, 'Scandinavian Defense score for Black by rating band')}

    ${position >= 0
      ? `<p>That puts it <strong>#${position + 1} of ${rankedAtMain.length}</strong> among the Black openings we follow ${escapeHtml(atBand(model.defaultBand))}. The gaps are small. <a href="openings.html">Compare them all &rarr;</a></p>`
      : ''}

    <h2>What White tries most often</h2>
    <p>Almost everything you will face starts with one of these. Know your answer to the first two and you are ready to play it.</p>
    ${tryRows ? wrapTable(`<table><caption class="sr-only">Most common White replies against the Scandinavian Defense</caption><thead><tr><th scope="col">Move</th><th scope="col">Games</th><th scope="col">Played</th></tr></thead><tbody>${tryRows}</tbody></table>`, 'Most common White replies against the Scandinavian Defense') : '<p class="empty-note">No reply data was available for this build.</p>'}

    <h2>So is it any good?</h2>
    <p>For club play, yes. Top players rarely choose it because White keeps a small, lasting edge, and few games at your rating are decided by an edge that small. What you get in return is an opening White cannot avoid after 1.e4, with fewer lines to learn than the Sicilian.</p>

    <h2>What to do next</h2>
    <p>See the <a href="scandinavian-defense.html">Scandinavian Defense page &rarr;</a> for the replies in detail and games by strong players, or <a href="drill.html#opening=scandinavian-defense">practice it from the board &rarr;</a></p>
  `;
}

module.exports = { meta, render };
