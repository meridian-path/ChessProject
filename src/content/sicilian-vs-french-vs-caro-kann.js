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
    ? `<strong>They score almost the same.</strong> ${escapeHtml(atBand(mainBand, true))}, the best of the three gets ${formatPct(mainScores[0].score)}% for Black and the lowest ${formatPct(mainScores[2].score)}%, so you may as well play the one you like.`
    : 'All three are sound answers to 1.e4, so you may as well play the one you like.'}</p>

    <h2>Which one suits you?</h2>
    <ul>
      <li><strong><a href="sicilian-defense.html">Sicilian (1...c5)</a>:</strong> the sharpest of the three, and the one where Black wins and loses fastest. You&rsquo;ll have to learn more, because White has so many ways to meet it.</li>
      <li><strong><a href="french-defense.html">French (1...e6)</a>:</strong> you attack White&rsquo;s center with ...c5 in nearly every line, so you always have something to do. The price is a light-squared bishop that can sit behind its own pawns for twenty moves.</li>
      <li><strong><a href="caro-kann-defense.html">Caro-Kann (1...c6)</a>:</strong> a bit like the French with that bishop let out. It has the least to memorize and it&rsquo;s hard to knock over.</li>
    </ul>

    <h2>Score for Black, by rating</h2>
    ${wrapTable(`<table><caption class="sr-only">Sicilian vs French vs Caro-Kann score by rating</caption><thead><tr><th scope="col">Rating</th>${headerCells}</tr></thead><tbody>${rows}</tbody></table>`, 'Sicilian vs French vs Caro-Kann score by rating band')}

    <p>If you can&rsquo;t tell from a description, play through each for five minutes on the practice board: <a href="drill.html#opening=sicilian-defense">Sicilian</a>, <a href="drill.html#opening=french-defense">French</a>, <a href="drill.html#opening=caro-kann-defense">Caro-Kann</a>. There are also pages that compare two at a time: <a href="caro-kann-vs-french-defense.html">Caro-Kann or French</a>, <a href="caro-kann-vs-sicilian-defense.html">Caro-Kann or Sicilian</a>, <a href="french-defense-vs-sicilian-defense.html">French or Sicilian</a>.</p>
  `;
}

module.exports = { meta, render };
