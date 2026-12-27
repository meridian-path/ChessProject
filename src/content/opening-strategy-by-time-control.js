'use strict';

const { atBand } = require('../ratingBands');
const { sideName } = require('../render');

/**
 * Editorial guide answering "does my opening choice need to change for
 * blitz vs. rapid vs. classical?" Two kinds of claim are kept strictly
 * separate here, on purpose: general, well-established chess principles
 * about time pressure (stated as such, not as this site's own finding),
 * and this build's own measured numbers (computed from ctx.entries, same
 * as every other guide in this directory). This site's own aggregate
 * pipeline only ever displays ONE speed pool per build (see
 * src/explorerSource.js's DEFAULT_POOL/actualPoolSpeeds doc) -- so this
 * page never fabricates a blitz-vs-rapid-vs-classical score comparison
 * the data doesn't back. It discloses that limitation directly, using the
 * same poolDisclosure() sentence the Repertoire Packs product already
 * uses, rather than staying silent about it.
 */

const SLUG = 'opening-strategy-by-time-control';

const meta = {
  slug: SLUG,
  title: 'Blitz vs. classical opening strategy',
  description: 'Should you play different openings in blitz and classical? Mostly no, but longer games ask more of you. Advice for each speed.',
  targetQuery: 'blitz chess openings vs classical strategy',
  related: ['london-system', 'scandinavian-defense', 'caro-kann-defense'],
};

function render(ctx) {
  const { entries, rankOpeningsByScore, escapeHtml, displayName, formatPct, formatGamesAbbrev, wrapTable, poolSpeeds, poolDisclosure } = ctx;

  const defaultBand = entries[0] ? entries[0].model.defaultBand : '1600-1800';

  const whiteEntries = entries.filter((e) => e.openingConfig.side === 'white');
  const blackEntries = entries.filter((e) => e.openingConfig.side === 'black');
  const topWhite = rankOpeningsByScore(whiteEntries, defaultBand)[0] || null;
  const topBlack = rankOpeningsByScore(blackEntries, defaultBand)[0] || null;

  const bySample = [...entries]
    .map(({ openingConfig, model }) => {
      const b = (model.bands || []).find((x) => x.band === defaultBand);
      return b && b.enoughData ? { slug: openingConfig.slug, name: model.name, side: model.side, games: b.games, score: b.scoreForSide } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.games - a.games)
    .slice(0, 8);

  const sampleRows = bySample
    .map(
      (e) => `<tr><td><a href="${escapeHtml(e.slug)}.html">${displayName(e.name)}</a></td><td>${sideName(e.side)}</td><td>${formatGamesAbbrev(e.games)}</td><td>${formatPct(e.score)}%</td></tr>`
    )
    .join('');

  const disclosure = poolSpeeds && poolDisclosure ? poolDisclosure(poolSpeeds) : 'blitz games only';

  return `
    <p><strong>You can play the same openings at every speed.</strong> The difference is in how much you need to know about them.</p>

    <h2>What to do at each speed</h2>
    <ul>
      <li><strong>Bullet and blitz:</strong> speed matters more than being exactly right. If you can play your first eight moves in five seconds you&rsquo;ve gained time, and your opponent probably won&rsquo;t find the best reply anyway. This is where setups like the <a href="london-system.html">London System</a> are handy, since you play them the same way against almost anything.</li>
      <li><strong>Rapid:</strong> five to eight moves and a plan for afterward will get you through most games. There&rsquo;s <a href="rapid-chess-opening-prep.html">a separate guide to preparing for rapid</a>.</li>
      <li><strong>Classical:</strong> your opponent can sit there for ten minutes and work out what&rsquo;s wrong with your gambit. Play something sound, and spend your study time on the middlegames it leads to.</li>
    </ul>
    <p>That&rsquo;s the usual coaching advice, and I haven&rsquo;t measured it.</p>

    <h2>The openings you&rsquo;ll get to play most</h2>
    <p>These come up most often ${escapeHtml(atBand(defaultBand))}. A common opening gives you more practice, whatever the clock says.</p>
    ${sampleRows ? wrapTable(`<table><caption class="sr-only">Openings ranked by sample size ${escapeHtml(atBand(defaultBand))}</caption><thead><tr><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${sampleRows}</tbody></table>`, `Openings ranked by sample size ${atBand(defaultBand)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

    <p class="confound-note">These numbers come from ${escapeHtml(disclosure)}, so I can&rsquo;t show you how the openings do at each speed.</p>
    ${topWhite && topBlack ? `<p>In games between evenly matched players, the best scores ${escapeHtml(atBand(defaultBand))} belong to the <a href="${escapeHtml(topWhite.slug)}.html">${displayName(topWhite.name)}</a> for White and the <a href="${escapeHtml(topBlack.slug)}.html">${displayName(topBlack.name)}</a> for Black.</p>` : ''}

    <p>If you mainly play blitz, the <a href="drill.html">practice board</a> is probably the best use of ten minutes, because it drills the moves until you stop thinking about them.</p>
  `;
}

module.exports = { meta, render };
