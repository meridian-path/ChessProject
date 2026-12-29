'use strict';

// "Opening principles" (develop your pieces, fight for the center, get your
// king safe) are standard beginner advice, stated as general wisdom rather
// than as a checkable claim. This page checks a version of it that this
// site's own data actually supports: does classifying a REAL, already-played
// reply move (from model.topReplies -- the same per-move data every opening
// page's "what people actually play next" section already uses) into one of
// the three classic categories correlate with how well that move scores?
//
// The categorization below is pure SAN-notation pattern matching, disclosed
// in full on the page itself -- no chess-engine evaluation and no hand-typed
// judgment about any specific position, same "arithmetic, not engine
// evaluation" discipline most-common-opening-mistakes-1600-1800.js already
// uses. It will under-classify (many real moves match none of the three
// patterns) rather than guess -- see classifyMove()'s doc.
const { OPENINGS } = require('../openings');

const SLUG = 'opening-principles-by-win-rate';

const meta = {
  slug: SLUG,
  title: 'Opening principles, by win rate',
  description: `Do developing moves and center pawn moves score better than the rest? The common replies to ${OPENINGS.length} openings, sorted by the opening rule they follow.`,
  targetQuery: 'opening principles win rate',
  related: [],
};

const CATEGORIES = [
  { key: 'king-safety', label: 'King safety', rule: 'castling, on either side' },
  { key: 'development', label: 'Development', rule: 'any knight or bishop move' },
  { key: 'center-control', label: 'Center control', rule: 'any pawn push on the c, d or e file, not counting captures' },
];

/**
 * Classifies one already-played SAN move into a principle category by
 * notation shape alone. Returns null (unclassified) for anything that
 * doesn't cleanly match one of the three rules stated in CATEGORIES above --
 * deliberately conservative rather than guessing at a move's intent.
 */
function classifyMove(sanRaw) {
  const san = String(sanRaw || '').replace(/[+#]$/, '');
  if (san === 'O-O' || san === 'O-O-O') return 'king-safety';
  if (/^[NB]/.test(san)) return 'development';
  if (/^[cde][1-8]$/.test(san)) return 'center-control';
  return null;
}

// Below this a single move's score is off by six points or more.
const MIN_LISTED_GAMES = 300;

/** Standard chess scoring (win=1, draw=0.5) for the side that played the move, from a topReplies row. */
function scoreOf(reply) {
  return reply.winPct != null && reply.drawPct != null ? Number((reply.winPct + reply.drawPct / 2).toFixed(1)) : null;
}

function render(ctx) {
  const { entries, escapeHtml, displayName, formatPct, wrapTable } = ctx;

  const classified = [];
  for (const { openingConfig, model } of entries) {
    for (const reply of model.topReplies || []) {
      const category = classifyMove(reply.san);
      if (!category) continue;
      const score = scoreOf(reply);
      if (score == null || !reply.games) continue;
      classified.push({
        slug: openingConfig.slug,
        name: model.name,
        category,
        san: reply.san,
        playedPct: reply.playedPct,
        games: reply.games,
        score,
      });
    }
  }

  const categoryStats = CATEGORIES.map((c) => {
    const rows = classified.filter((r) => r.category === c.key);
    const totalGames = rows.reduce((s, r) => s + r.games, 0);
    const avgScore = totalGames > 0 ? Number((rows.reduce((s, r) => s + r.score * r.games, 0) / totalGames).toFixed(1)) : null;
    return { ...c, moveCount: rows.length, totalGames, avgScore };
  });

  const categoryRows = categoryStats
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.label)}</td><td>${c.moveCount}</td><td>${c.totalGames.toLocaleString()}</td><td>${c.avgScore != null ? `${formatPct(c.avgScore)}%` : 'none of the common replies'}</td></tr>`
    )
    .join('');

  const sortedMoves = classified.filter((m) => m.games >= MIN_LISTED_GAMES).sort((a, b) => b.score - a.score);
  const sampleRows = sortedMoves
    .slice(0, 12)
    .map(
      (m) =>
        `<tr><td><a href="${escapeHtml(m.slug)}.html">${displayName(m.name)}</a></td><td>${escapeHtml(m.san)}</td><td>${CATEGORIES.find((c) => c.key === m.category).label}</td><td>${formatPct(m.playedPct)}%</td><td>${formatPct(m.score)}%</td></tr>`
    )
    .join('');

  // Only categories with real numbers can lead the page.
  const scored = categoryStats.filter((c) => c.avgScore != null).sort((a, b) => b.avgScore - a.avgScore);
  const bestCategory = scored[0] || null;
  const worstCategory = scored[scored.length - 1] || null;

  return `
    <p>${bestCategory && worstCategory && bestCategory !== worstCategory
      ? (bestCategory.avgScore - worstCategory.avgScore < 2
        ? `<strong>There isn&rsquo;t much between them.</strong> ${escapeHtml(bestCategory.label)} moves average ${formatPct(bestCategory.avgScore)}% and ${escapeHtml(worstCategory.label.toLowerCase())} moves ${formatPct(worstCategory.avgScore)}%.`
        : `<strong>${escapeHtml(bestCategory.label)} moves score best, at ${formatPct(bestCategory.avgScore)}%.</strong> ${escapeHtml(worstCategory.label)} moves come last at ${formatPct(worstCategory.avgScore)}%.`)
      : 'Beginners are told to develop, take the center and castle.'} To get those numbers I took the common replies to ${entries.length} openings at ${escapeHtml(entries[0] ? entries[0].model.defaultBand : '1600-1800')} and sorted them by the rule they follow.</p>

    <h2>How each kind of move scores</h2>
    ${categoryRows
      ? wrapTable(`<table><caption class="sr-only">Average score by opening-principle category</caption><thead><tr><th scope="col">Category</th><th scope="col">Moves matched</th><th scope="col">Games</th><th scope="col">Avg. score for the mover</th></tr></thead><tbody>${categoryRows}</tbody></table>`, 'Average score by opening-principle category')
      : '<p class="empty-note">No replies in this build matched any of the three patterns.</p>'}

    <ul>
      ${CATEGORIES.map((c) => `<li><strong>${escapeHtml(c.label)}</strong>: ${escapeHtml(c.rule)}.</li>`).join('')}
    </ul>
    <p>The score is for whoever made the move. I left out queen and rook moves, captures and wing pawn moves. It&rsquo;s a rough comparison, because the openings themselves differ by more than these averages do.</p>

    <h2>The best-scoring moves</h2>
    <p>Only moves with at least ${MIN_LISTED_GAMES} games are listed.</p>
    ${sampleRows
      ? wrapTable(`<table><caption class="sr-only">Individual classified moves, best-scoring first</caption><thead><tr><th scope="col">Opening</th><th scope="col">Move</th><th scope="col">Category</th><th scope="col">Played</th><th scope="col">Score</th></tr></thead><tbody>${sampleRows}</tbody></table>`, 'Individual classified moves, best-scoring first')
      : '<p class="empty-note">None of the common replies fit these rules this time.</p>'}

    <h2>How to use this</h2>
    <p>The rules are for positions you don&rsquo;t know. If you&rsquo;re on your own by move five, bringing out a piece or pushing a center pawn is rarely a disaster. If you do know the opening, play the move that belongs there, whatever the rule says.</p>
    <p>The <a href="most-common-opening-mistakes-1600-1800.html">popular moves that score worst</a> are on a separate page.</p>
  `;
}

module.exports = { meta, render, classifyMove };
