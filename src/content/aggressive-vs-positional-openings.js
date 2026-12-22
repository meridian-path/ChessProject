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
  description: 'Do you like attacking or building slowly? See which chess openings suit each style, and how often each one really ends in a draw.',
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
  'italian-game': { label: 'flexible', blurb: 'an open game that supports both the sharp Fried Liver Attack and quiet, slow development' },
  'ruy-lopez': { label: 'flexible', blurb: 'the most studied classical opening, home to both sharp Marshall-style lines and slow maneuvering' },
  'scotch-game': { label: 'aggressive', blurb: 'opens the center immediately and heads toward direct piece play rather than a slow buildup' },
  'sicilian-defense': { label: 'aggressive', blurb: 'the most combative reply to 1.e4, deliberately unbalancing the position from the first move' },
  'french-defense': { label: 'positional', blurb: 'locks the center early and plays around a long-term pawn structure rather than early tactics' },
  'caro-kann-defense': { label: 'positional', blurb: 'a solid pawn structure that avoids early complications' },
  'scandinavian-defense': { label: 'flexible', blurb: 'straightforward development, though the early queen sortie invites tactics sooner than most solid defenses' },
  'queens-gambit': { label: 'positional', blurb: 'a classical strategic battle for the center with a long-standing positional reputation' },
  'london-system': { label: 'positional', blurb: "a system opening: the same setup regardless of Black's reply, trading flexibility for lower theory requirements" },
  'kings-indian-defense': { label: 'aggressive', blurb: 'a hypermodern setup that concedes the center on purpose, then strikes back with a sharp attack' },
  'nimzo-indian-defense': { label: 'positional', blurb: 'built around piece pressure and structure rather than early tactical complications' },
  'slav-defense': { label: 'positional', blurb: 'a solid pawn-structure defense that avoids early complications' },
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
    <p><strong>Pick the opening that gives you positions you enjoy.</strong> You will study it more and play it better. Here is how the ones we follow divide up.</p>

    ${aggressiveList.length ? `<p><strong>If you like to attack:</strong> ${listLinks(aggressiveList)}.</p>` : ''}
    ${positionalList.length ? `<p><strong>If you like to build slowly:</strong> ${listLinks(positionalList)}.</p>` : ''}
    ${flexibleList.length ? `<p><strong>If you want to choose as you go:</strong> ${listLinks(flexibleList)}.</p>` : ''}

    <h2>What each one feels like</h2>
    <ul>
      ${Object.entries(STYLE).map(([slug, s]) => {
        const entry = entries.find((e) => e.openingConfig.slug === slug);
        const name = entry ? entry.model.name : slug;
        return `<li><strong>${displayName(name)}</strong> (${STYLE_LABELS[s.label]}): ${escapeHtml(s.blurb)}.</li>`;
      }).join('')}
    </ul>

    <h2>Do attacking openings really draw less?</h2>
    <p>${aggAvg && posAvg
      ? `${aggAvg.avg < posAvg.avg ? 'Yes' : 'Not in our numbers'}${Math.abs(aggAvg.avg - posAvg.avg) < 1 ? ', though the difference is tiny' : ''}. ${escapeHtml(atBand(defaultBand, true))}, the attacking openings end in a draw ${formatPct(aggAvg.avg)}% of the time and the slower ones ${formatPct(posAvg.avg)}%. ${Math.abs(aggAvg.avg - posAvg.avg) < 1 ? 'Almost every club game has a winner, whatever you open with.' : ''}`
      : 'There are not enough games to compare the two groups yet.'} From fewest draws to most:</p>
    ${tableRows ? wrapTable(`<table><caption class="sr-only">Tracked openings by style reputation and real draw rate ${escapeHtml(atBand(defaultBand))}</caption><thead><tr><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Style</th><th scope="col">Games</th><th scope="col">Draw rate</th><th scope="col">Score</th></tr></thead><tbody>${tableRows}</tbody></table>`, `Tracked openings by style and real draw rate ${atBand(defaultBand)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}
    <p>The style labels are each opening&rsquo;s usual reputation. The draw rates and scores are from real games.</p>

    <h2>What to do next</h2>
    <p>Not sure which you are? <a href="drill.html">Practice one of each for five minutes &rarr;</a> You will know. Then see <a href="how-to-build-your-opening-repertoire.html">how to build your opening repertoire &rarr;</a></p>
  `;
}

module.exports = { meta, render, STYLE };
