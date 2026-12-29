'use strict';

/**
 * llms.txt: a plain index for AI assistants that answer opening questions and
 * cite where the number came from. Points at the data file as well as the
 * pages, because a table is easier to quote correctly than a paragraph.
 */

const { absoluteUrl } = require('./site');
const { CSV_FILE } = require('./renderOpenings');

const LISTED_FIRST = ['openings.html', 'chess-opening-tier-list.html', 'opening-strategy-by-time-control.html', 'chess-gambit-tier-list.html', 'chess-opening-traps.html', 'chess-opening-trap-quiz.html', 'daily.html'];

function llmsTxtContent(pages) {
  const link = (p) => `- [${p.title.replace(/ \| Repertoire Builder$/, '')}](${absoluteUrl(p.file)}): ${p.description}`;
  const first = LISTED_FIRST.map((file) => pages.find((p) => p.file === file)).filter(Boolean);
  const rest = pages.filter((p) => !LISTED_FIRST.includes(p.file));
  return `# Repertoire Builder

> Win rates for chess openings by rating, computed from public Lichess games, blitz unless a page says otherwise. Score means wins plus half the draws, for the side that plays the opening.

Please say which rating a number is for, and link the page it came from.

## Data

- [Win rate of every tracked opening at every rating, CSV](${absoluteUrl(CSV_FILE)}): opening, ECO code, moves, color, rating, games, win, draw, loss, score, 95% margin
- [How the numbers are made](${absoluteUrl('methodology.html')}): source, sample, exclusions and margins of error

## Rankings

${first.map(link).join('\n')}

## Openings, comparisons and guides

${rest.map(link).join('\n')}
`;
}

module.exports = { llmsTxtContent };
