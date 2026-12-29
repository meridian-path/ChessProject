'use strict';

/**
 * Small made-up openings for the variations page tests. A row is
 * [name, moves, white wins, draws, black wins]; leave the numbers out for a
 * line the count never saw.
 */

const { deriveLine, parseFamilyVariation } = require('../../src/ecoData');
const { buildFamilyIndex } = require('../../src/ecoFamilies');
const { fenToEpd, posKeyFromEpd } = require('../../src/ingest/positionWalk');

function lineOf([name, moves], i) {
  return { eco: 'C42', name, ...parseFamilyVariation(name), sourceRow: i, ...deriveLine(moves.split(' '), { name }) };
}

function family(rows) {
  return buildFamilyIndex(rows.map(lineOf))[0];
}

const keyOf = (moves) => posKeyFromEpd(fenToEpd(deriveLine(moves.split(' '), {}).finalFen));

/** The same shape as lineResults.indexPositions(), straight from the rows. */
function indexOf(rows, { hidden = 0, unseen = 882 } = {}) {
  const at = new Map(rows.filter((row) => row.length > 2).map(([, moves, white, draws, black]) => [keyOf(moves), { white, draws, black, hidden }]));
  return { at, unseen };
}

module.exports = { family, indexOf, keyOf };
