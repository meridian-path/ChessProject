'use strict';

/**
 * How the import counted until December 2026: every position of every game in
 * one big Map, straight from chess.js. Too much memory for more than two
 * million games, but short and easy to check, so test/countVisits.test.js
 * holds the present import (src/ingest/) against it. Not used by the site.
 */

const { walkPositions } = require('../../src/ingest/positionWalk');

const RESULT_LETTERS = ['w', 'd', 'l'];
const UNCLASSIFIED_FAMILY_SLUG = 'unclassified';
const ROOT_MAX_PLY = 3;

function emptyPositionRecord() {
  return {
    w: 0, d: 0, l: 0, bw: 0, bd: 0, bl: 0,
    moves: new Map(),
  };
}

function emptyMoveRecord() {
  return {
    w: 0, d: 0, l: 0, bw: 0, bd: 0, bl: 0,
    ratingSum: 0, ratingCount: 0,
  };
}

class AggregateBuilder {
  constructor() {
    // Map<band, Map<pool, Map<posKey, record>>>
    this.counts = new Map();
    // Map<posKey, {minPly: number, familyVotes: Map<slug, count>}>
    this.posMeta = new Map();
    // Map<path (comma-joined uci list), posKey> -- ply 1..ROOT_MAX_PLY only.
    this.pathIndex = new Map();
  }

  _bucket(band, pool) {
    if (!this.counts.has(band)) this.counts.set(band, new Map());
    const byPool = this.counts.get(band);
    if (!byPool.has(pool)) byPool.set(pool, new Map());
    return byPool.get(pool);
  }

  _record(bucket, posKey) {
    if (!bucket.has(posKey)) bucket.set(posKey, emptyPositionRecord());
    return bucket.get(posKey);
  }

  _touchMeta(posKey, ply, familySlug) {
    if (!this.posMeta.has(posKey)) {
      this.posMeta.set(posKey, { minPly: ply, familyVotes: new Map() });
    }
    const meta = this.posMeta.get(posKey);
    if (ply < meta.minPly) meta.minPly = ply;
    if (familySlug) {
      meta.familyVotes.set(familySlug, (meta.familyVotes.get(familySlug) || 0) + 1);
    }
  }

  addGame({ band, pool, balanced, avgElo, resultLetter, nodes, familySlug }) {
    if (!RESULT_LETTERS.includes(resultLetter)) {
      throw new Error(`AggregateBuilder.addGame: invalid resultLetter "${resultLetter}"`);
    }
    const bucket = this._bucket(band, pool);

    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const record = this._record(bucket, node.posKey);
      record[resultLetter] += 1;
      if (balanced) record[`b${resultLetter}`] += 1;
      this._touchMeta(node.posKey, node.ply, familySlug);

      if (i > 0) {
        const prev = nodes[i - 1];
        const prevRecord = this._record(bucket, prev.posKey);
        if (!prevRecord.moves.has(node.move.uci)) {
          prevRecord.moves.set(node.move.uci, emptyMoveRecord());
        }
        const moveRecord = prevRecord.moves.get(node.move.uci);
        moveRecord[resultLetter] += 1;
        if (balanced) moveRecord[`b${resultLetter}`] += 1;
        if (Number.isFinite(avgElo)) {
          moveRecord.ratingSum += avgElo;
          moveRecord.ratingCount += 1;
        }
      }

      if (node.ply >= 1 && node.ply <= ROOT_MAX_PLY) {
        const path = nodes.slice(1, i + 1).map((n) => n.move.uci).join(',');
        this.pathIndex.set(path, node.posKey);
      }
    }
  }

  /** Plurality-vote family slug for a posKey, tie-broken alphabetically. */
  _familyForPosKey(posKey) {
    const meta = this.posMeta.get(posKey);
    if (!meta || meta.familyVotes.size === 0) return UNCLASSIFIED_FAMILY_SLUG;
    let best = null;
    let bestCount = -1;
    for (const [slug, count] of [...meta.familyVotes.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (count > bestCount) {
        best = slug;
        bestCount = count;
      }
    }
    return best;
  }

  _shardForPosKey(posKey) {
    const meta = this.posMeta.get(posKey);
    if (meta && meta.minPly <= ROOT_MAX_PLY) return { shard: 'root' };
    return { shard: 'family', slug: this._familyForPosKey(posKey) };
  }

  _toJsonRecord(record) {
    const moves = {};
    for (const [uci, m] of record.moves.entries()) {
      moves[uci] = [m.w, m.d, m.l, m.bw, m.bd, m.bl, m.ratingSum, m.ratingCount];
    }
    return [record.w, record.d, record.l, record.bw, record.bd, record.bl, moves];
  }

  finalize({ minGames = 50 } = {}) {
    const root = { positions: {}, pathIndex: Object.fromEntries(this.pathIndex) };
    const families = new Map();
    let positionCount = 0;
    let filteredCount = 0;

    for (const [band, byPool] of this.counts.entries()) {
      for (const [pool, byPosKey] of byPool.entries()) {
        for (const [posKey, record] of byPosKey.entries()) {
          const total = record.w + record.d + record.l;
          if (total < minGames) {
            filteredCount += 1;
            continue;
          }
          positionCount += 1;

          const target = this._shardForPosKey(posKey);
          let destination;
          if (target.shard === 'root') {
            destination = root.positions;
          } else {
            if (!families.has(target.slug)) families.set(target.slug, { positions: {} });
            destination = families.get(target.slug).positions;
          }
          if (!destination[band]) destination[band] = {};
          if (!destination[band][pool]) destination[band][pool] = {};
          destination[band][pool][posKey] = this._toJsonRecord(record);
        }
      }
    }

    return { root, families, positionCount, filteredCount };
  }
}

/** @param {Array<object>} games addGame()'s fields with `moves` (SAN) instead of `nodes`. */
function countPlainly(games, { minGames, maxPlies }) {
  const builder = new AggregateBuilder();
  for (const { moves, ...game } of games) builder.addGame({ ...game, nodes: walkPositions(moves, { maxPlies }) });
  return builder.finalize({ minGames });
}

module.exports = { countPlainly };
