'use strict';

const { atBand, bandLabel } = require('../ratingBands');
const { bestOpenings, withThe } = require('../winRates');
const { level } = require('../ratingFacts');
const SLUG = 'scandinavian-defense-at-club-level';

const meta = {
  slug: SLUG,
  title: 'The Scandinavian Defense at club level',
  description: 'Is the Scandinavian Defense any good at club level? How 1...d5 scores for Black from under 1200 to 2000+, and what White usually plays against it.',
  targetQuery: 'scandinavian defense at club level',
  related: ['scandinavian-defense', 'caro-kann-defense', 'french-defense'],
};

function render(ctx) {
  const { entries, winRates = null, escapeHtml, displayName, formatPct, wrapTable } = ctx;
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

  // Next to the best opening for Black at that rating, as openings.html has it.
  const comparedHtml = () => {
    const own = winRates && winRates.rows.find((r) => r.slug === 'scandinavian-defense');
    const best = winRates && bestOpenings(winRates, model.defaultBand, 'black').best;
    if (!own || !best || own.bands[model.defaultBand].score == null) return '';
    const when = escapeHtml(atBand(model.defaultBand, true));
    if (own === best) return `\n\n    <p>${when} no other opening people play a lot does better for Black.</p>`;
    const [mine, top] = [own, best].map((r) => r.bands[model.defaultBand]);
    return `\n\n    <p>${when} the best opening for Black is <a href="${escapeHtml(best.href)}">${displayName(withThe(best.name))}</a>, and this one is ${formatPct(top.score - mine.score)} points behind it.${level(mine, top) ? ' That&rsquo;s too close to call.' : ''}</p>`;
  };

  const mainBand = model.bands.find((b) => b.band === model.defaultBand);
  const topTries = (model.topReplies || []).slice(0, 5);
  const tryRows = topTries
    .map((m) => `<tr><td><a href="https://lichess.org/analysis/pgn/${encodeURIComponent(`1. e4 d5 2. ${m.san}`)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.san)}</a></td><td>${m.games.toLocaleString()}</td><td>${formatPct(m.playedPct)}%</td></tr>`)
    .join('');

  return `
    <p>1...d5 has a bad name because the queen comes out on move two and has to run from a knight on move three. ${mainBand && mainBand.enoughData ? `<strong>It still scores ${formatPct(mainBand.scoreForSide)}% for Black ${escapeHtml(atBand(model.defaultBand))}</strong>, and 50% would be breaking even.` : 'The table shows how it does at each rating.'}</p>

    <h2>How it scores at each rating</h2>
    ${wrapTable(`<table><caption class="sr-only">Scandinavian Defense score for Black by rating</caption><thead><tr><th scope="col">Rating</th><th scope="col">Games</th><th scope="col">Score for Black</th></tr></thead><tbody>${bandRows}</tbody></table>`, 'Scandinavian Defense score for Black by rating band')}${comparedHtml()}

    <h2>What White plays against it</h2>
    <p>Learn an answer to the first two and you can start playing it. The others come up now and then.</p>
    ${tryRows ? wrapTable(`<table><caption class="sr-only">Most common White replies against the Scandinavian Defense</caption><thead><tr><th scope="col">Move</th><th scope="col">Games</th><th scope="col">Played</th></tr></thead><tbody>${tryRows}</tbody></table>`, 'Most common White replies against the Scandinavian Defense') : '<p class="empty-note">No reply data was available for this build.</p>'}

    <h2>So is it any good?</h2>
    <p>For club play, yes. Grandmasters mostly avoid it because White keeps a small edge for a long time, but club games are seldom decided by a small edge. The practical side is good: once White plays 1.e4 they can&rsquo;t stop you from getting it, and there&rsquo;s far less to learn than in the Sicilian.</p>
    <p>The <a href="scandinavian-defense.html">Scandinavian page</a> goes through the replies and has some master games. You can also <a href="drill.html#opening=scandinavian-defense">practice it on the board</a>.</p>
  `;
}

module.exports = { meta, render };
