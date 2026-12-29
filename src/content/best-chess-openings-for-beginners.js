'use strict';

/**
 * The beginners' page: the openings that do best under 1200, each with its
 * board, what to aim for and a way to practice it. Which ones they are comes
 * from winRates.js's bestOpenings(), the same as openings.html.
 */

const { atBand } = require('../ratingBands');
const { escapeHtml, displayName, formatPct, sideName } = require('../render');
const { bestOpenings, sanText, withThe } = require('../winRates');
const { renderLineDiagram } = require('../lineDiagram');
const { openingAt } = require('../ratingFacts');
const { pageFile } = require('./bestOpeningsByRatingBand');
const { PICKS_CSS, linkTo, pickBoard, pickActions, playableRows, rankTable, listOf, capitalized } = require('./openingPicks');

const SLUG = 'best-chess-openings-for-beginners';
const BAND = 'u1200';
const SIDES = ['white', 'black'];
const LISTED = 6;

const CSS = `${PICKS_CSS}
.pick { display: grid; gap: var(--space-4) var(--space-7); margin: var(--space-6) 0 0; padding-top: var(--space-5); border-top: 2px solid var(--color-text); }
.pick > * { min-width: 0; }
.pick h3 { margin: 0; font: var(--type-section-lead); }
.pick .diagram { max-width: 340px; }
.pick p { margin: var(--space-3) 0 0; }
.pick-numbers { font-weight: var(--weight-bold); }
@media (min-width: 720px) { .pick { grid-template-columns: 340px minmax(0, 1fr); } }
`;

const meta = {
  slug: SLUG,
  title: 'Best chess openings for beginners',
  crumb: 'For beginners',
  seoTitle: 'Best Chess Openings for Beginners, by Win Rate Under 1200',
  description: 'Which chess openings win most for newer players? The best for White and Black under 1200 on Lichess, with boards, moves and practice.',
  targetQuery: 'best chess openings for beginners',
  related: [],
  hasBoard: true,
  wide: true,
  script: 'play.js',
  css: CSS,
};

// What a beginner needs to know to start playing it. No numbers in here: those
// come from the games. An opening without a line just goes without.
const IDEAS = {
  'queens-gambit': 'You offer the c-pawn to pull Black’s d-pawn out of the center. It’s hardly a sacrifice, because if Black takes it you play e3 and your bishop usually wins it back. Then knights to c3 and f3, and castle.',
  'london-system': 'The bishop goes to f4, then you play e3, Nf3 and Bd3 and castle. You can play those same moves against nearly everything, so there’s little to remember.',
  'scotch-game': 'You open the center on move three. When Black takes the pawn, your knight takes back and stands in the middle of the board, and both of your bishops can come out.',
  'italian-game': 'The bishop on c4 looks at f7, a square only Black’s king defends. Castle early, play c3 and d3, and bring the rest of your pieces over to that side.',
  'ruy-lopez': 'The bishop bothers the knight that defends e5. You castle and then build up in the center with c3 and d4.',
  'bishops-opening': 'The bishop comes out first and looks at f7. Follow with d3 and Nf3 and it’s often an Italian Game by another road.',
  'center-game': 'You trade center pawns on move two and get open lines at once. If your queen takes back on d4, expect a knight to chase her away.',
  'caro-kann-defense': 'You play ...d5 on the next move with a pawn already behind it, so if White trades, your c-pawn takes back. Get the light-squared bishop out before you play ...e6 and it won’t be stuck.',
  'sicilian-defense': 'You keep White from having two pawns side by side in the center. When White plays d4, trade your c-pawn for it, and later put a rook on the c-file. There’s more to learn here than in the others.',
  'french-defense': 'You play ...d5 next. If White pushes the pawn to e5, attack the pawns behind it with ...c5. Your light-squared bishop is stuck for a while, and that’s the price.',
  'scandinavian-defense': 'You attack the e4 pawn right away. White takes, your queen takes back, and when a knight chases her she goes to a5 or d6. White can’t avoid it, so you get to play it every time they start with 1. e4.',
};

function pc(n) {
  return `${formatPct(n)}%`;
}

/** The best one for a color, then what's right behind it. */
function picksFor(winRates, side) {
  const { best, close } = bestOpenings(winRates, BAND, side);
  return best ? [best, ...close.slice(0, 1)] : [];
}

function replyLine(ctx, row) {
  if (!ctx.look) return '';
  const play = row.line.map((p) => p.uci);
  const [first] = ctx.look(BAND, play).moves;
  if (!first || first.games < 100) return '';
  const named = openingAt(ctx.winRates, [...play, first.uci]);
  const them = row.side === 'white' ? 'Black' : 'White';
  const line = sanText([...row.line, { san: first.san }]).split(' ');
  const move = play.length % 2 === 0 ? line.slice(-2).join(' ') : `${Math.floor(play.length / 2) + 1}...${first.san}`;
  return `<p>What you’ll see most from ${them} is ${escapeHtml(move)}${named ? `, ${linkTo(named)}` : ''}, in ${pc(first.playedPct * 100)} of games.</p>`.replace('’', '&rsquo;');
}

function pickHtml(ctx, row) {
  const c = row.bands[BAND];
  const idea = IDEAS[row.slug];
  const parts = [
    `<h3>${displayName(row.name)}</h3>`,
    `<p class="pick-numbers">Wins ${pc(c.win)} and scores ${pc(c.score)} for ${sideName(row.side)}, from ${c.games.toLocaleString('en-US')} games</p>`,
    idea ? `<p>${displayName(idea)}</p>` : '',
    replyLine(ctx, row),
    pickActions(row, BAND, ctx.drillPages || {}),
  ].filter(Boolean).join('\n          ');
  return `<div class="pick">
        ${pickBoard(row)}
        <div>
          ${parts}
        </div>
      </div>`;
}

function renderHead(ctx) {
  const h1 = `<h1 class="page-title">${meta.title}</h1>`;
  const [white, black] = ctx.winRates ? SIDES.map((side) => bestOpenings(ctx.winRates, BAND, side).best) : [];
  if (!white || !black) return h1;
  const first = (row) => escapeHtml(sanText(row.line.slice(0, 1)));
  const boards = [white, black].map((r) => `<a href="${escapeHtml(r.href)}">${renderLineDiagram(r.line, { flip: r.side === 'black', label: `${r.name}: ${sanText(r.line)}` })}<b>${displayName(r.name)}</b>For ${sideName(r.side)}, wins ${pc(r.bands[BAND].win)}</a>`).join('');
  return `<div class="rank-top">
        <div>
          ${h1}
          <p class="rank-answer">Start with <strong>${linkTo(white)}</strong> as White and <strong>${linkTo(black)}</strong> as Black when White plays ${first(black)}. They do best ${escapeHtml(atBand(BAND))} in blitz games on Lichess. A few others are close, so if one of those looks like more fun you won&rsquo;t lose much by playing it.</p>
        </div>
        <div class="rank-boards">${boards}</div>
      </div>`;
}

/** Black's pick only answers one first move. This is about the other one. */
function otherFirstMoveHtml(ctx) {
  const { best } = bestOpenings(ctx.winRates, BAND, 'black');
  if (!best || !ctx.look || best.line[0].uci !== 'e2e4') return '';
  const { moves } = ctx.look(BAND, []);
  const d4 = moves.find((m) => m.uci === 'd2d4');
  const [usual] = ctx.look(BAND, ['d2d4']).moves;
  if (!d4 || !usual || usual.san !== 'd5') return '';
  return `<h2>And when White starts with 1. d4</h2>
      <p>That&rsquo;s ${pc(d4.playedPct * 100)} of games ${escapeHtml(atBand(BAND))}, so it can wait a week or two. Until then play 1...d5, which is the usual answer, bring your knights and bishops out and castle. The page for <a href="${pageFile('black', BAND)}">Black ${escapeHtml(atBand(BAND))}</a> shows how the answers compare.</p>`;
}

function render(ctx) {
  const { winRates = null, drillPages = {} } = ctx;
  const picks = winRates ? SIDES.map((side) => ({ side, rows: picksFor(winRates, side) })).filter((p) => p.rows.length > 0) : [];
  if (picks.length === 0) return `<p class="empty-note">There are not enough games ${escapeHtml(atBand(BAND))} in this build to rank any openings.</p>`;
  const sections = picks.map(({ side, rows }) => `<h2>For ${sideName(side)}: ${listOf(rows.map((r) => displayName(withThe(r.name))))}</h2>
      ${rows.map((r) => pickHtml(ctx, r)).join('\n      ')}`);
  const lists = picks.map(({ side }) => {
    const total = playableRows(winRates, BAND, side).length;
    const rest = total > LISTED ? `<a href="${pageFile(side, BAND)}">All ${total} for ${sideName(side)}</a>` : `<a href="${pageFile(side, BAND)}">More about playing ${sideName(side)} ${escapeHtml(atBand(BAND))}</a>`;
    return `<h3>${sideName(side)}</h3>
      ${rankTable({ winRates, band: BAND, side, drillPages, limit: LISTED })}
      <p>${rest}</p>`;
  });
  return [
    ...sections,
    otherFirstMoveHtml(ctx),
    `<h2>The best scores ${escapeHtml(atBand(BAND))}</h2>
      <p>Score is wins plus half the draws, for the side that plays the opening. The &plusmn; is how far off it could be by luck alone.</p>
      ${lists.join('\n      ')}`,
    `<h2>Learning your first two</h2>
      <p>Play through the first moves on the <a href="drill.html">practice board</a> a few times before you try them in a game. You&rsquo;ll still get surprised most of the time. When that happens, look up what you should have played and stick with the same opening, since switching after every loss means starting over.</p>
      <p>Lichess ratings usually run higher than Chess.com&rsquo;s for the same player. If you&rsquo;re past 1200 there, use the lists for <a href="${pageFile('white', '1200-1400')}">White</a> and <a href="${pageFile('black', '1200-1400')}">Black</a> at 1200-1400.</p>`,
  ].filter(Boolean).join('\n\n      ');
}

module.exports = { meta, render, renderHead, IDEAS };
