'use strict';

const { RATING_BAND_KEYS, atBand, bandLabel } = require('../ratingBands');
const SLUG = 'sicilian-vs-french-vs-caro-kann';

const meta = {
  slug: SLUG,
  title: 'Sicilian vs. French vs. Caro-Kann, compared',
  description: 'Sicilian, French or Caro-Kann? How each one scores for Black at your rating, and which suits the way you like to play against 1.e4.',
  targetQuery: 'sicilian vs french vs caro-kann',
  related: ['sicilian-defense', 'french-defense', 'caro-kann-defense'],
};

const SLUGS = ['sicilian-defense', 'french-defense', 'caro-kann-defense'];
const BANDS = RATING_BAND_KEYS;

function render(ctx) {
  const { entries, escapeHtml, displayName, formatPct, wrapTable, formatGamesAbbrev } = ctx;
  const picked = SLUGS.map((slug) => entries.find((e) => e.openingConfig.slug === slug)).filter(Boolean);
  if (picked.length < 3) {
    return '<p class="empty-note">Not all three openings were available in this build.</p>';
  }

  const headerCells = picked.map((e) => `<th scope="col">${displayName(e.model.name)}</th>`).join('');
  const rows = BANDS.map((band) => {
    const cells = picked
      .map((e) => {
        const b = e.model.bands.find((x) => x.band === band);
        return `<td>${b && b.enoughData ? `${formatPct(b.scoreForSide)}% <span class="rep-pct">(${formatGamesAbbrev(b.games)} games)</span>` : 'not enough games'}</td>`;
      })
      .join('');
    return `<tr><td>${escapeHtml(bandLabel(band))}</td>${cells}</tr>`;
  }).join('');

  const mainBand = '1600-1800';
  const mainScores = picked
    .map((e) => {
      const b = e.model.bands.find((x) => x.band === mainBand);
      return { name: e.model.name, score: b && b.enoughData ? b.scoreForSide : null, games: b ? b.games : 0 };
    })
    .filter((s) => s.score != null)
    .sort((a, b) => b.score - a.score);

  return `
    <p>${mainScores.length === 3
    ? `<strong>By results, there is almost nothing between them.</strong> ${escapeHtml(atBand(mainBand, true))}, the best of the three scores ${formatPct(mainScores[0].score)}% for Black and the lowest ${formatPct(mainScores[2].score)}%. So choose by the kind of game you want.`
    : 'All three are sound answers to 1.e4, so choose by the kind of game you want.'}</p>

    <h2>Which one suits you?</h2>
    <ul>
      <li><strong><a href="sicilian-defense.html">Sicilian (1...c5)</a>:</strong> sharp and unbalanced, with real winning chances. It also has the most theory to learn.</li>
      <li><strong><a href="french-defense.html">French (1...e6)</a>:</strong> solid, with a clear plan of attacking White&rsquo;s center. Your light-squared bishop can get stuck behind your pawns.</li>
      <li><strong><a href="caro-kann-defense.html">Caro-Kann (1...c6)</a>:</strong> solid like the French, but the bishop gets out. It asks for the least memorizing of the three.</li>
    </ul>

    <h2>Score for Black, by rating band</h2>
    ${wrapTable(`<table><caption class="sr-only">Sicilian vs French vs Caro-Kann score by rating band</caption><thead><tr><th scope="col">Rating band</th>${headerCells}</tr></thead><tbody>${rows}</tbody></table>`, 'Sicilian vs French vs Caro-Kann score by rating band')}

    <p>The scores come from real games. The style notes are common chess knowledge, not something we measured.</p>

    <h2>What to do next</h2>
    <p>Try one from the board for a few minutes and see which feels natural: <a href="drill.html#opening=sicilian-defense">Sicilian &rarr;</a> <a href="drill.html#opening=french-defense">French &rarr;</a> <a href="drill.html#opening=caro-kann-defense">Caro-Kann &rarr;</a></p>
    <p>Down to two? Compare them one against the other: <a href="caro-kann-vs-french-defense.html">Caro-Kann or French</a>, <a href="caro-kann-vs-sicilian-defense.html">Caro-Kann or Sicilian</a>, <a href="french-defense-vs-sicilian-defense.html">French or Sicilian</a>.</p>
  `;
}

module.exports = { meta, render };
