'use strict';

/** Two White openings and three Black ones, one of them short of games. */

const { OPENINGS } = require('../../src/openings');

const BANDS = ['1400-1600', '1600-1800', '1800-2000', '2000+'];
const SCORES = {
  'italian-game': [51, 4000],
  'scotch-game': [55, 2000],
  'caro-kann-defense': [49.5, 5000],
  'french-defense': [46, 6000],
  'kings-indian-defense': [null, 518],
};

function sampleEntries(scores = SCORES) {
  return Object.entries(scores).map(([slug, [score, games]]) => {
    const openingConfig = OPENINGS.find((o) => o.slug === slug);
    const enoughData = score != null;
    const own = enoughData ? score - 2 : null;
    const other = enoughData ? 98 - score : null;
    const white = openingConfig.side === 'white';
    return {
      openingConfig,
      model: {
        name: openingConfig.name,
        eco: openingConfig.ecoHint,
        side: openingConfig.side,
        opponentColor: white ? 'black' : 'white',
        defaultBand: '1600-1800',
        topReplies: [],
        bands: BANDS.map((band) => ({
          band, games, enoughData, scoreForSide: score, whitePct: white ? own : other, drawPct: enoughData ? 4 : null, blackPct: white ? other : own,
        })),
      },
    };
  });
}

module.exports = { BANDS, sampleEntries };
