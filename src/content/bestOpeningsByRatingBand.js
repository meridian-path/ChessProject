'use strict';

/**
 * "Best openings for White/Black at <rating>": one page per color and rating,
 * twelve in all, from one factory.
 *
 * The answer and the ranking are openings.html's own (src/winRates.js). The
 * rest of a page is whatever src/ratingFacts.js finds to be true at that
 * rating: which replies you meet, how often you get your opening at all, what
 * the crowd plays and how it does. A section with nothing to say is left out,
 * so the pages differ because the ratings do.
 */

const { RATING_BAND_KEYS, atBand, bandLabel, bandSlug } = require('../ratingBands');
const { escapeHtml, displayName, formatPct, sideName } = require('../render');
const { longDate } = require('../site');
const { POPULAR_GAMES, bestOpenings, withThe } = require('../winRates');
const facts = require('../ratingFacts');
const {
  PICKS_CSS, linkTo, pickBoard, pickActions, playableRows, rankTable, listOf, capitalized,
} = require('./openingPicks');

const BANDS = RATING_BAND_KEYS;
const SIDES = ['white', 'black'];

// The number people type for each rating, and the range it stands for.
const ELO = {
  u1200: ['1000', 'under 1200'],
  '1200-1400': ['1200', '1200 to 1400'],
  '1400-1600': ['1500', '1400 to 1600'],
  '1600-1800': ['1600', '1600 to 1800'],
  '1800-2000': ['1800', '1800 to 2000'],
  '2000+': ['2000', '2000 and up'],
};

const CSS = `${PICKS_CSS}
.rating-top { display: grid; gap: var(--space-5) var(--space-8); align-items: start; }
.rating-top > * { min-width: 0; }
.rating-answer { margin: var(--space-4) 0 0; font-size: var(--text-md); line-height: 1.5; max-width: 40rem; }
.rating-note { margin: var(--space-4) 0 0; font-size: var(--text-sm); max-width: 40rem; }
.rating-top .action-row { margin-top: 0; }
@media (max-width: 899px) { .rating-top .pick-board .diagram { max-width: 340px; } }
@media (min-width: 900px) {
  .rating-top { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); grid-template-rows: auto 1fr; }
  .rating-top .pick-board { grid-column: 2; grid-row: 1 / 3; }
}
.reply-table td, .reply-table th { padding-block: var(--space-2); }
.reply-table th:first-child { padding-left: 0; }
.reply-table .ci { white-space: nowrap; }
.reply-table td > a { display: block; font-size: var(--text-sm); }
@media (max-width: 480px) { .reply-table { min-width: 0; } .reply-table td, .reply-table thead th { padding-inline: var(--space-1); white-space: normal; } }
`;

function other(side) {
  return side === 'white' ? 'black' : 'white';
}

function pageFile(side, band) {
  return `best-${side}-openings-${bandSlug(band)}.html`;
}

function the(row) {
  return displayName(withThe(row.name));
}

function pc(n) {
  return `${formatPct(n)}%`;
}

function count(n) {
  return n.toLocaleString('en-US');
}

function at(band, startsSentence = false) {
  return escapeHtml(atBand(band, startsSentence));
}

/** What every part of a page works from. Null when nothing can be ranked. */
function factsFor(ctx, side, band) {
  const { winRates = null, look = null, drillPages = {} } = ctx;
  if (!winRates) return null;
  const { best, close, rarer } = bestOpenings(winRates, band, side);
  if (!best) return null;
  return { winRates, look, drillPages, side, band, best, close, rarer, cell: best.bands[band], play: best.line.map((p) => p.uci) };
}

// The first screen

function answerHtml({ side, band, best, close, rarer, cell }) {
  const above = rarer.slice(0, 2);
  const behind = close.length > 0 ? `, with ${listOf(close.slice(0, 2).map(the))} close behind` : '';
  return `${at(band, true)} the best opening for ${sideName(side)} is <strong>${linkTo(best)}</strong>. It wins ${pc(cell.win)} of its games and scores ${pc(cell.score)}${behind}.${above.length > 0 ? ` ${capitalized(listOf(above.map(the)))} ${above.length > 1 ? 'score' : 'scores'} higher, from only ${listOf(above.map((r) => count(r.bands[band].games)))} games.` : ''}`;
}

/** Who the page is for. Said here and nowhere else on it. */
function ratingNoteHtml({ side, band }) {
  const next = BANDS[BANDS.indexOf(band) + 1];
  const wide = band === 'u1200' ? ' Everyone under 1200 is counted together, 600 and 800 included.' : '';
  const chessCom = next
    ? `so if yours is from there, try <a href="${pageFile(side, next)}">${sideName(side)} ${at(next)}</a> too.`
    : 'so somebody a bit under 2000 there belongs here too.';
  return `Score counts a draw as half a win. These are Lichess ratings. Chess.com&rsquo;s usually run lower for the same player, ${chessCom}${wide}`;
}

function headHtml(f, title) {
  const h1 = `<h1 class="page-title">${escapeHtml(title).replace(' Elo', '&nbsp;Elo')}</h1>`;
  if (!f) return h1;
  return `<div class="rating-top">
        <div>
          ${h1}
          <p class="rating-answer">${answerHtml(f)}</p>
        </div>
        ${pickBoard(f.best)}
        <div>
          ${pickActions(f.best, f.band, f.drillPages)}
          <p class="rating-note">${ratingNoteHtml(f)}</p>
        </div>
      </div>`;
}

// The ranking

function howCloseHtml(f, total) {
  const tied = facts.levelWithBest(f.winRates, f.band, f.side);
  const names = listOf(tied.map(the));
  const others = total - 1;
  if (others === 0) return '';
  if (tied.length === 0) return `Nothing else comes within the margin of error of ${the(f.best)}.`;
  if (tied.length > others / 2) return `It&rsquo;s a tight race. ${tied.length} of the other ${others} are within the margin of error of ${the(f.best)}, so use this list to rule out the bottom and pick from the rest by taste.`;
  const above = f.rarer.some((r) => !tied.includes(r));
  if (tied.length <= 3 && !above) return `Only ${names} ${tied.length > 1 ? 'are' : 'is'} close enough to call it a tie. The rest are behind by more than the margin of error.`;
  return `${capitalized(names)} are too close to it to call, so choose between those by taste.`;
}

function rankingHtml(f, { entries = [], dataDate }) {
  const { winRates, side, band, drillPages } = f;
  const total = playableRows(winRates, band, side).length;
  const short = winRates.rows.filter((r) => r.full && r.side === side && r.bands[band].score == null);
  const games = winRates.games[band];
  const source = games > 0 ? `From ${count(games)} blitz games ${at(band)}${dataDate ? `, counted ${longDate(dataDate)}` : ''}. ` : '';
  const missing = entries.length > 0 && short.length > 0 ? ` Not enough yet for ${listOf(short.map((r) => linkTo(r)))}.` : '';
  const black = side === 'black' ? ' White moves first, so anything near 50% is a good result here.' : '';
  return `<h2>${total === 1 ? 'The one opening' : `All ${total} openings`} for ${sideName(side)} ${at(band)}, by score</h2>
      <p>${howCloseHtml(f, total)}${black}</p>
      ${rankTable({ winRates, band, side, drillPages })}
      <p class="footnote">${source}An opening needs 1,000 of them to be ranked.${missing}</p>`;
}

/** The opening most people play, next to the one that does best. */
function crowdHtml({ winRates, side, band, best, cell }) {
  const crowd = facts.crowdFavorite(winRates, band, side);
  if (!crowd || crowd.row.bands[band].games < POPULAR_GAMES) return '';
  const { row, place, of } = crowd;
  const c = row.bands[band];
  if (row === best) {
    return `<h2>It&rsquo;s also what most people play</h2>
      <p>${sideName(side)} goes for ${the(best)} in ${count(c.games)} of these games, more than for any other opening on the list. So it isn&rsquo;t winning by surprise. Your opponents see it all the time and it still comes out on top.</p>`;
  }
  const gap = formatPct(cell.score - c.score);
  if (facts.farApart(cell, c)) {
    return `<h2>${capitalized(the(row))} is more popular and does worse</h2>
      <p>No other opening on the list gets played as much by ${sideName(side)} ${at(band)}. It has ${count(c.games)} games and comes in at number ${place} of ${of} with ${pc(c.score)}. That&rsquo;s ${gap} points behind ${the(best)}, too many to be luck. It&rsquo;s also only about ${Math.round(cell.score - c.score)} extra points in a hundred games, so if you enjoy ${linkTo(row)}, keep it.</p>`;
  }
  if (facts.level(cell, c)) {
    return `<h2>Already playing ${the(row)}?</h2>
      <p>Then keep it. Nothing on the list is played more by ${sideName(side)} here (${count(c.games)} games), and its ${pc(c.score)} is too close to the top to call.</p>`;
  }
  return '';
}

// What comes back

function scoreCell(m) {
  return `${pc(m.score)} <span class="ci">&plusmn;${formatPct(m.half)}</span>`;
}

function replyTable({ winRates, play, replies, them, us, label, answers = true }) {
  const withAnswers = answers && replies.some((r) => r.answer);
  const name = (r) => {
    const row = facts.openingAt(winRates, [...play, r.uci]);
    return row ? ` ${linkTo(row, row.name)}` : '';
  };
  const rows = replies.map((r) => `<tr><td><b>${escapeHtml(r.label)}</b>${name(r)}</td><td class="num">${pc(r.share)}</td><td class="num">${scoreCell(r)}</td>${withAnswers ? `<td>${r.answer ? `<b>${escapeHtml(r.answer.label)}</b> ${pc(r.answer.score)}` : 'Too few games'}</td>` : ''}</tr>`).join('');
  return `<section class="table-scroll" tabindex="0" aria-label="${escapeHtml(label)}"><table class="reply-table"><caption class="sr-only">${escapeHtml(label)}</caption><thead><tr><th scope="col">${them} plays</th><th scope="col" class="num">How often</th><th scope="col" class="num">${us} scores</th>${withAnswers ? '<th scope="col">Best common move</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></section>`;
}

/** What you meet more and less of than one rating down, when that's beyond luck. */
function shiftHtml({ look, band, best }) {
  const than = BANDS[BANDS.indexOf(band) - 1];
  if (!than) return '';
  const shifts = facts.replyShifts({ look, row: best, band, than });
  const say = (s) => `${escapeHtml(s.label)} (${pc(s.share)}, ${s.share > s.was ? 'up' : 'down'} from ${pc(s.was)})`;
  const [more, less] = [shifts.filter((s) => s.share > s.was), shifts.filter((s) => s.share < s.was)].map((l) => l.slice(0, 2).map(say));
  const parts = [more.length > 0 ? `more of ${listOf(more)}` : '', less.length > 0 ? `less of ${listOf(less)}` : ''].filter(Boolean);
  return parts.length > 0 ? ` Coming from ${escapeHtml(bandLabel(than).replace(/^Under/, 'under'))}, you&rsquo;ll see ${parts.join(' and ')}.` : '';
}

/** Which reply to get ready for, and where on the rating ladder that changes. */
function usualReplyHtml({ look, band, best }, replies) {
  const [first, second, third] = replies;
  const here = BANDS.indexOf(band);
  const above = facts.usualReplies({ look, row: best }).find((u) => BANDS.indexOf(u.band) > here && u.uci !== first.uci);
  const move = escapeHtml(first.label);
  const shift = `${shiftHtml({ look, band, best })}${above ? ` From ${escapeHtml(bandLabel(above.band))} on, ${escapeHtml(above.label)} is the main one.` : ''}`;
  if (third && first.share - third.share < 6) {
    return `${move}, ${escapeHtml(second.label)} and ${escapeHtml(third.label)} are about equally common, so you need something against all three.${shift}`;
  }
  if (first.share >= 60) return `Nearly everybody plays ${move}, so learn that one first and most of your games are covered.${shift}`;
  if (second && first.share - second.share < 6) return `It&rsquo;s ${move} or ${escapeHtml(second.label)}, and you&rsquo;ll see one about as much as the other.${shift}`;
  return `Get ready for ${move} first. It&rsquo;s the answer in ${pc(first.share)} of games.${shift}`;
}

/** A reply that costs `side` clearly more than another one does. */
function hardReplyHtml({ side }, replies) {
  const byScore = [...replies].sort((a, b) => a.score - b.score);
  const [worst, bestFor] = [byScore[0], byScore[byScore.length - 1]];
  if (!worst || worst === bestFor || !facts.farApart(worst, bestFor)) return '';
  return `<p>${escapeHtml(worst.label)} is the one to study. ${sideName(side)} scores ${pc(worst.score)} against it and ${pc(bestFor.score)} against ${escapeHtml(bestFor.label)}.</p>`;
}

/** Where most people pick a move that does clearly worse than another. */
function habitHtml(replies) {
  return replies.filter((r) => r.answer && r.popular && r.answer.uci !== r.popular.uci && r.answer.score > r.popular.score && facts.farApart(r.answer, r.popular))
    .map((r) => `<p><strong>One habit to change:</strong> the usual move after ${escapeHtml(r.label)} is ${escapeHtml(r.popular.label)}, which scores ${pc(r.popular.score)}. ${escapeHtml(r.answer.label)} gets ${pc(r.answer.score)}, and that gap is too wide to be luck.</p>`).join('\n      ');
}

function repliesHtml(f) {
  const { winRates, look, side, band, best, play } = f;
  if (!look) return '';
  const replies = facts.repliesAt({ look, band, play });
  if (replies.length === 0) return '';
  const [us, them] = [sideName(side), sideName(other(side))];
  const answers = new Set(replies.map((r) => (r.answer ? r.answer.uci : null)));
  const same = replies.length > 1 && answers.size === 1 && !answers.has(null);
  const extra = [
    same ? `<p>Your next move is the same against all of them: ${escapeHtml(replies[0].answer.label)}.</p>` : '',
    hardReplyHtml(f, replies),
    habitHtml(replies),
  ].filter(Boolean).map((p) => `\n      ${p}`).join('');
  return `<h2>What ${them} plays against ${the(best)}</h2>
      <p>${usualReplyHtml(f, replies)}</p>
      ${replyTable({ winRates, play, replies, them, us, label: `${them}’s replies to ${withThe(best.name)}, ${atBand(band)}`, answers: !same })}${extra}`;
}

// The games where you don't get your opening

function whiteElseHtml(f) {
  const { winRates, look, band, best } = f;
  const reach = facts.reachOf({ look, band, row: best });
  const [step] = reach.steps;
  if (!step || step.share === 0) return '';
  const rest = facts.repliesAt({ look, band, play: step.play, except: step.uci });
  if (rest.length === 0) return '';
  const start = escapeHtml(facts.moveLabel(0, best.line[0].san));
  const twice = reach.steps.length > 1;
  const how = twice
    ? `Black has to play along ${reach.steps.length === 2 ? 'twice' : `${reach.steps.length} times`}, with ${listOf(reach.steps.map((s) => `${escapeHtml(s.label)} (${pc(s.share)})`))}, so ${start} turns into ${the(best)} in ${pc(reach.share)} of games.`
    : `${capitalized(the(best))} needs ${escapeHtml(step.label)} from Black, and after ${start} you get that in ${pc(reach.share)} of games.`;
  const more = step.usual && step.usual.uci !== step.uci
    ? ` ${escapeHtml(step.usual.label)} is more common, at ${pc(step.usual.share)}, so you&rsquo;ll spend more time against that than in your own opening.`
    : '';
  return `<h2>When Black plays something else</h2>
      <p>${how}${more}</p>
      ${replyTable({ winRates, play: step.play, replies: rest, them: 'Black', us: 'White', label: `Black’s other answers to ${facts.moveLabel(0, best.line[0].san)}, ${atBand(band)}` })}`;
}

// What an answer to 1. d4 leads to, for the ones worth a sentence.
const AFTER_D4 = {
  g8f6: () => ' It&rsquo;s how <a href="kings-indian-defense.html">the King&rsquo;s Indian</a> and <a href="nimzo-indian-defense.html">the Nimzo-Indian</a> begin.',
  e7e5: () => ' It gives a pawn away, though, and White comes out better if they know the moves.',
};

function blackElseHtml(f) {
  const { winRates, look, band, best } = f;
  const first = look(band, []).moves;
  const mine = first.find((m) => m.uci === best.line[0].uci);
  const rest = first.find((m) => m.uci !== best.line[0].uci);
  if (!mine || !rest) return '';
  const choices = look(band, [rest.uci]).moves.filter((m) => m.playedPct >= 0.05 && m.games >= 1000)
    .map((m) => ({ uci: m.uci, label: facts.moveLabel(1, m.san), share: m.playedPct * 100, score: m.score * 100, half: m.half * 100, low: m.scoreLo }));
  if (choices.length < 2) return '';
  const [mineLabel, restLabel] = [mine, rest].map((m) => escapeHtml(facts.moveLabel(0, m.san)));
  const [usual] = choices;
  const top = choices.reduce((a, b) => (b.low > a.low ? b : a));
  const topRow = facts.openingAt(winRates, [rest.uci, top.uci]);
  const topName = `${escapeHtml(top.label)}${topRow ? `, ${linkTo(topRow)},` : ''}`;
  let verdict = `The usual answer is ${escapeHtml(usual.label)}, and nothing else does clearly better.`;
  if (top === usual) verdict = `${escapeHtml(usual.label)} is the usual answer and nothing beats it, so that&rsquo;s an easy choice.`;
  else if (facts.farApart(top, usual)) verdict = `The usual answer is ${escapeHtml(usual.label)}, which scores ${pc(usual.score)}. ${topName} gets ${pc(top.score)}, and that gap is more than luck.${AFTER_D4[top.uci] && rest.uci === 'd2d4' ? AFTER_D4[top.uci]() : ''}`;
  return `<h2>You need something against ${restLabel} too</h2>
      <p>${capitalized(the(best))} only helps when White starts with ${mineLabel}, which is ${pc(mine.playedPct * 100)} of games ${at(band)}. Another ${pc(rest.playedPct * 100)} start with ${restLabel}. ${verdict}</p>
      ${replyTable({ winRates, play: [rest.uci], replies: choices, them: 'Black', us: 'Black', label: `Black’s answers to ${facts.moveLabel(0, rest.san)}, ${atBand(band)}`, answers: false })}`;
}

// What is different here, and next door

function unlikeHtml({ winRates, side, band }) {
  const found = facts.unlikeElsewhere(winRates, band, side).slice(0, 3);
  if (found.length === 0) return '';
  const say = (d) => `${the(d.row)} (${pc(d.here.score)} here, ${pc(d.other.score)} elsewhere)`;
  const [up, down] = [found.filter((d) => d.gap > 0), found.filter((d) => d.gap < 0)];
  const line = (list, word) => (list.length === 1
    ? `${capitalized(linkTo(list[0].row))} scores ${pc(list[0].here.score)} here and ${pc(list[0].other.score)} at the other ratings put together.`
    : `${capitalized(listOf(list.map(say)))} ${list.length === 2 ? 'both' : 'all'} do ${word} here than at the other ratings put together.`);
  const heading = down.length === 0 ? 'Better here than anywhere else' : up.length === 0 ? 'Worse here than at other ratings' : 'Different at this rating';
  const parts = [up.length > 0 ? line(up, 'better') : '', down.length > 0 ? line(down, 'worse') : ''].filter(Boolean);
  return `<h2>${heading}</h2>
      <p>${parts.join(' ')} Smaller gaps than that could be luck, so I left those out.</p>`;
}

function neighborsHtml(f) {
  const { winRates, side, band, best } = f;
  const here = BANDS.indexOf(band);
  const led = facts.ratingsLedBy(winRates, best, side);
  const next = [[BANDS[here - 1], 'down'], [BANDS[here + 1], 'up']]
    .map(([b, way]) => ({ b, way, top: b ? bestOpenings(winRates, b, side).best : null }))
    .filter((n) => n.top);
  const page = (b) => `<a href="${pageFile(side, b)}">${at(b)}</a>`;
  const score = (n) => pc(n.top.bands[n.b].score);
  const [same, changed] = [next.filter((n) => n.top === best), next.filter((n) => n.top !== best)];
  const name = capitalized(the(best));
  const parts = [];
  if (led.length === 1 && BANDS.length > 1) parts.push(`This is the only rating where ${the(best)} comes first.`);
  if (same.length > 0) parts.push(`${name} is still first ${listOf(same.map((n) => `${page(n.b)} (${score(n)})`))}.`);
  if (changed.length === 2 && changed[0].top === changed[1].top) parts.push(`${capitalized(the(changed[0].top))} leads on both sides of it, ${listOf(changed.map((n) => `${page(n.b)} (${score(n)})`))}.`);
  else parts.push(...changed.map((n) => `One step ${n.way}, ${page(n.b)}, it&rsquo;s ${the(n.top)} with ${score(n)}.`));
  if (changed.length > 0) parts.push('That&rsquo;s <a href="upgrade-your-repertoire-as-you-improve.html">no reason to switch</a>, since the ones at the top are so close.');
  const { best: theirs } = bestOpenings(winRates, band, other(side));
  const flip = theirs ? ` ${sideName(other(side))}&rsquo;s best ${at(band)} is <a href="${pageFile(other(side), band)}">${the(theirs)}</a>.` : '';
  return `<h2>${next.length === 2 ? 'One rating up or down' : `One rating ${next.length > 0 ? next[0].way : 'up or down'}`}</h2>
      <p>${parts.join(' ')}</p>
      <p>Every rating is in <a href="openings.html">the full win rate table</a>.${flip}</p>`;
}

function createPage(side, band) {
  const color = sideName(side);
  const [elo, range] = ELO[band];
  const heading = (words, tail) => `${words} for ${color} at ${elo} Elo (${tail})`;
  const headline = heading('Best chess openings', range);
  const meta = {
    slug: `best-${side}-openings-${bandSlug(band)}`,
    title: headline,
    seoTitle: heading('Best Chess Openings', range.replace(/^under/, 'Under').replace('and up', 'and Up')),
    crumb: `${color} ${atBand(band)}`,
    description: `Chess openings for ${color} ${atBand(band)}, ranked by how they score in Lichess games, with the moves and the replies you'll meet.`,
    targetQuery: `best chess opening for ${side} ${elo} elo`,
    related: [],
    hasBoard: true,
    sheet: side === 'white' ? 'canary' : 'pink',
    wide: true,
    script: 'play.js',
    css: CSS,
  };

  /** Names the answer, so the search result already has it. */
  function describeResult(ctx) {
    const f = factsFor(ctx, side, band);
    if (!f) return meta.description;
    const total = playableRows(f.winRates, band, side).length;
    const answer = `${withThe(f.best.name).replace(/^the/, 'The')} is best for ${color} ${atBand(band)}: it wins ${formatPct(f.cell.win)}% and scores ${formatPct(f.cell.score)}%.`;
    const rest = ` ${total} openings ranked, with moves and the replies you'll meet.`;
    return `${answer}${rest}`.length <= 160 ? `${answer}${rest}` : answer;
  }

  function renderHead(ctx) {
    return headHtml(factsFor(ctx, side, band), headline);
  }

  function render(ctx) {
    const f = factsFor(ctx, side, band);
    if (!f) return `<p class="empty-note">There are not enough games ${at(band)} in this build to rank ${color}&rsquo;s openings.</p>`;
    return [
      rankingHtml(f, ctx),
      crowdHtml(f),
      repliesHtml(f),
      f.look ? (side === 'white' ? whiteElseHtml(f) : blackElseHtml(f)) : '',
      unlikeHtml(f),
      neighborsHtml(f),
    ].filter(Boolean).join('\n\n      ');
  }

  return { meta, render, renderHead, describeResult };
}

function createBestOpeningsByRatingBandPages() {
  return SIDES.flatMap((side) => BANDS.map((band) => createPage(side, band)));
}

module.exports = { createBestOpeningsByRatingBandPages, BANDS, SIDES, bandSlug, pageFile };
