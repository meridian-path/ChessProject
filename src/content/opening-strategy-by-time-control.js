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
  description: 'Should you play different openings in blitz and classical? Mostly no. What changes is how you prepare. Here is what to do for each time control.',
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
    <p><strong>You can play the same openings at every speed.</strong> What should change is how you prepare them.</p>

    <h2>What to do at each speed</h2>
    <ul>
      <li><strong>Bullet and blitz:</strong> play what you know by heart. An easy position is worth more than a slightly better one, because your opponent has no time to find the best answer. Setups you can play against almost anything, like the <a href="london-system.html">London System</a>, do well here.</li>
      <li><strong>Rapid:</strong> know the first 5 to 8 moves and the plan that follows. See <a href="rapid-chess-opening-prep.html">how to prepare for rapid &rarr;</a></li>
      <li><strong>Classical:</strong> your opponent has time to punish a weak line, so soundness matters. Spend your study time on the middlegames your opening leads to.</li>
    </ul>
    <p>This is common coaching advice, not something we measured.</p>

    <h2>Safe choices at any speed</h2>
    <p>These are the openings we follow that come up most ${escapeHtml(atBand(defaultBand))}, with how they score. Common openings are well tested, and you will get plenty of practice in them.</p>
    ${sampleRows ? wrapTable(`<table><caption class="sr-only">Openings ranked by sample size ${escapeHtml(atBand(defaultBand))}</caption><thead><tr><th scope="col">Opening</th><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th></tr></thead><tbody>${sampleRows}</tbody></table>`, `Openings ranked by sample size ${atBand(defaultBand)}`) : '<p class="empty-note">Band data was not available for this build.</p>'}

    <p class="confound-note">These numbers come from ${escapeHtml(disclosure)}. We do not have separate numbers for each speed.</p>
    ${topWhite && topBlack ? `<p>By score alone, the leaders ${escapeHtml(atBand(defaultBand))} are the <a href="${escapeHtml(topWhite.slug)}.html">${displayName(topWhite.name)}</a> for White and the <a href="${escapeHtml(topBlack.slug)}.html">${displayName(topBlack.name)}</a> for Black.</p>` : ''}

    <h2>What to do next</h2>
    <p><a href="drill.html">Practice an opening until it is automatic &rarr;</a> That helps at every speed, and most of all in blitz.</p>
  `;
}

module.exports = { meta, render };
