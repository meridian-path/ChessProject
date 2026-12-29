'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');

/**
 * Editorial guide answering "which opening fits my playing style?" -- the
 * aggressive/tactical vs. solid/positional framing players already use to
 * pick a repertoire. Two kinds of claim are kept strictly separate, same
 * discipline as opening-strategy-by-time-control.js: the STYLE label on
 * each tracked opening is conventional chess reputation (stated as such,
 * cited nowhere on this site as a measurement), while the draw-rate
 * numbers are 100% real, computed from ctx.entries the same as every
 * other guide. Draw rate is used as an honest, imperfect, already-measured
 * proxy for "how forcing/decisive" a line tends to be -- never presented
 * as a definitive verdict on any opening's style.
 */

const SLUG = 'aggressive-vs-positional-openings';

const meta = {
  slug: SLUG,
  title: 'Aggressive vs. positional openings',
  description: 'Which chess openings are attacking and which are slower, what each one is like to play, and how often each one ends in a draw.',
  targetQuery: 'aggressive chess openings by rating',
  related: ['sicilian-defense', 'caro-kann-defense', 'kings-indian-defense'],
};

// Conventional chess-opening reputation, the same widely-cited
// classification found in any opening reference -- disclosed on the page
// itself as reputation, not a measurement this site makes. 'flexible'
// covers an opening whose own reputation genuinely spans both (e.g. the
// Italian Game supports both the sharp Fried Liver Attack and quiet
// development), rather than forcing a binary that misrepresents it.
const STYLE = {
  'italian-game': { label: 'flexible', blurb: 'you can go for the Fried Liver or play a slow game with d3. Black gets a say too' },
  'ruy-lopez': { label: 'flexible', blurb: 'mostly slow maneuvering, until someone plays a Marshall' },
  'scotch-game': { label: 'aggressive', blurb: 'the center opens on move three and the pieces come out fast' },
  'sicilian-defense': { label: 'aggressive', blurb: 'the two sides usually attack on different wings, and it’s often a race' },
  'french-defense': { label: 'positional', blurb: 'the center gets locked, and you spend the game working against White’s d4 pawn' },
  'caro-kann-defense': { label: 'positional', blurb: 'few weaknesses, and a lot of endgames' },
  'scandinavian-defense': { label: 'flexible', blurb: 'easy development, with your queen out early enough to get chased around a bit' },
  'queens-gambit': { label: 'positional', blurb: 'White gets more space and tries to make something of it' },
  'london-system': { label: 'positional', blurb: 'the same setup every game, and an attack on the king if Black plays passively' },
  'kings-indian-defense': { label: 'aggressive', blurb: 'Black gives White the center and then goes for the king' },
  'nimzo-indian-defense': { label: 'positional', blurb: 'Black damages White’s pawns and then plays against them' },
  'slav-defense': { label: 'positional', blurb: 'sturdy, and the bishop on c8 isn’t shut in. There are wild lines, but you can skip them' },
  'english-opening': { label: 'positional', blurb: 'White holds back in the center and plays on the queenside' },
  'vienna-game': { label: 'aggressive', blurb: 'f4 is coming sooner or later, though you can play it like a slow Italian if you want' },
  'kings-gambit': { label: 'aggressive', blurb: 'White gives up a pawn on move two and goes for the king' },
};

const STYLE_LABELS = { aggressive: 'Aggressive', positional: 'Positional', flexible: 'Flexible' };

function render(ctx) {
  const { entries, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable } = ctx;
  const defaultBand = entries[0] ? entries[0].model.defaultBand : '1600-1800';

  const rows = entries
    .map(({ openingConfig, model }) => {
      const style = STYLE[openingConfig.slug];
      if (!style) return null;
      const b = (model.bands || []).find((x) => x.band === defaultBand);
      // Never silently drop a tracked opening for insufficient band data --
      // same "still show a row, honest n/a" convention as
      // bestOpeningsByRatingBand.js's `unranked` handling and
      // the ranking page's own list of unranked openings.
      const enoughData = Boolean(b && b.enoughData);
      return {
        slug: openingConfig.slug,
        name: model.name,
        side: model.side,
        style: style.label,
        blurb: style.blurb,
        games: b ? b.games : 0,
        drawPct: enoughData ? b.drawPct : null,
        scoreForSide: enoughData ? b.scoreForSide : null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => (a.drawPct == null ? 1 : b.drawPct == null ? -1 : a.drawPct - b.drawPct));

  const tableRows = rows
    .map(
      (r) => `<tr><td><a href="${escapeHtml(r.slug)}.html">${displayName(r.name)}</a></td><td>${sideName(r.side)}</td><td>${STYLE_LABELS[r.style]}</td><td>${formatGamesAbbrev(r.games)}</td><td>${r.drawPct != null ? `${formatPct(r.drawPct)}%` : 'n/a'}</td><td>${r.scoreForSide != null ? `${formatPct(r.scoreForSide)}%` : 'n/a'}</td></tr>`
    )
    .join('');

  // Real check of the reputational labels against this build's own draw
  // rate: weighted average draw% for the aggressive-labeled group versus
  // the positional-labeled group (flexible excluded, since it isn't a
  // claim either way). Reports whatever the real numbers show, including
  // if it doesn't confirm the reputation -- same honesty discipline as
  // every other guide in this directory.
  const withDraw = rows.filter((r) => r.drawPct != null && r.games > 0);
  const groupAvg = (label) => {
    const g = withDraw.filter((r) => r.style === label);
    if (!g.length) return null;
    const totalGames = g.reduce((s, r) => s + r.games, 0);
    return { avg: Number((g.reduce((s, r) => s + r.drawPct * r.games, 0) / totalGames).toFixed(1)), count: g.length };
  };
  const aggAvg = groupAvg('aggressive');
  const posAvg = groupAvg('positional');

  const aggressiveList = rows.filter((r) => r.style === 'aggressive');
  const positionalList = rows.filter((r) => r.style === 'positional');
  const flexibleList = rows.filter((r) => r.style === 'flexible');

  const listLinks = (list) => list.map((r) => `<a href="${escapeHtml(r.slug)}.html">${displayName(r.name)}</a>`).join(', ');

  return `
    <p>Most openings have a reputation as either attacking or slow, and it&rsquo;s a fair guide to what your games will look like. This is how the ${entries.length} main ones are usually sorted.</p>

    ${aggressiveList.length ? `<p><strong>Attacking:</strong> ${listLinks(aggressiveList)}.</p>` : ''}
    ${positionalList.length ? `<p><strong>Slower:</strong> ${listLinks(positionalList)}.</p>` : ''}
    ${flexibleList.length ? `<p><strong>Could go either way:</strong> ${listLinks(flexibleList)}.</p>` : ''}

    <h2>What each one is like to play</h2>
    <ul>
      ${Object.entries(STYLE).map(([slug, s]) => {
        const entry = entries.find((e) => e.openingConfig.slug === slug);
        const name = entry ? entry.model.name : slug;
        return `<li><strong>${displayName(name)}</strong> (${STYLE_LABELS[s.label]}): ${escapeHtml(s.blurb)}.</li>`;
      }).join('')}
    </ul>

    <h2>Do attacking openings draw less?</h2>
    <p>${aggAvg && posAvg
      ? `${Math.abs(aggAvg.avg - posAvg.avg) < 1 ? 'Hardly' : (aggAvg.avg < posAvg.avg ? 'Yes' : 'No')}. ${escapeHtml(atBand(defaultBand, true))}, attacking openings end in a draw ${formatPct(aggAvg.avg)}% of the time and the slower ones ${formatPct(posAvg.avg)}%.${Math.abs(aggAvg.avg - posAvg.avg) < 1 ? ' Draws are rare in club blitz whatever you play.' : ''}`
      : 'There are not enough games to compare the two groups yet.'} The table goes from fewest draws to most.</p>
    ${tableRows ? wrapTable(`<table><caption class="sr-only">Tracked openings by style reputation and draw rate ${escapeHtml(atBand(defaultBand))}</caption><thead><tr><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Style</th><th scope="col">Games</th><th scope="col">Draw rate</th><th scope="col">Score</th></tr></thead><tbody>${tableRows}</tbody></table>`, `Tracked openings by style and real draw rate ${atBand(defaultBand)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}
    <p>The style labels are opinion. The draw rates and scores are counted from games.</p>
    <p>If you don&rsquo;t know which kind you prefer, try one of each on the <a href="drill.html">practice board</a>, then read <a href="how-to-build-your-opening-repertoire.html">how to build a repertoire</a> around it.</p>
  `;
}

module.exports = { meta, render, STYLE };
