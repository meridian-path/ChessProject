'use strict';

/**
 * The counting rules of the position/move aggregate dataset: what one game
 * adds to a position, and which shard a position goes to (see
 * src/ingest/writeShards.js for the on-disk shape).
 *
 * Everything added here stays in memory. A real count therefore only passes in
 * the positions that make the cut: src/ingest/countVisits.js finds those
 * first, one part of the data at a time, and gives each part its own builder.
 * assembleShards() puts the parts together.
 *
 * A class with mutating methods, not a pure reducer over an immutable map --
 * disclosed deliberately (the rest of this project's process*.js modules are
 * pure). At dump scale (millions of games, each visiting up to 17 positions)
 * an immutable-update-per-game shape would mean millions of small
 * allocations for no benefit; nothing here is observable from outside a
 * single ingest run, and every method is still plain, synchronous, and I/O
 * free -- callers own reading the source and writing the output.
 *
 * Shard assignment (see src/ingest/familyLookup.js's header comment for how
 * a family slug is derived): a position goes to root.json if the
 * SHALLOWEST ply any game in this run reached it at is <= ROOT_MAX_PLY
 * (root.json's own definition: "every position at ply <= ROOT_MAX_PLY"),
 * else to whichever ECO family contributed the most games reaching it (a
 * plurality vote, tie-broken by slug for determinism). Because transposition
 * merging means the same position can legitimately be reached at different
 * plies by different games, "shallowest ply observed in this run" is the
 * only well-defined single answer available -- it is a build-time bucketing
 * choice, not a statistical one: the counts stored are correct regardless
 * of which file they end up in.
 *
 * ROOT_MAX_PLY was 6 through the 2026-08-15 smoke-test run (games=500000),
 * which produced a root.json of 10,999,304 bytes against
 * src/ingest/writeShards.js's 5 MB MAX_SHARD_BYTES budget -- root.json's
 * size is driven by tree depth (positions with minPly <= ROOT_MAX_PLY,
 * replicated across all 6 rating bands x 3 speed pools), not by
 * positionWalk.js's own `maxPlies` (the per-game walk depth, default 16):
 * root.json's population is unaffected by `maxPlies` as long as `maxPlies
 * >= ROOT_MAX_PLY`, so `maxPlies` only trades off family-shard depth/size,
 * never root.json's. ROOT_MAX_PLY=3 was chosen from the local fixture's
 * observed per-ply shrink ratio (root.json shrank to roughly 0.62-0.70x its
 * size for each ply removed, measured with `--min-games 1` against
 * test/fixtures/ingest/sample.pgn) applied to the real 500k-game baseline
 * above, landing at a projected ~3.0-3.8 MB (60-73% of budget) --
 * comfortable margin given the fixture-derived ratio is an estimate, not
 * measured at real scale. Reconfirm with a fresh smoke-test run before the
 * full games=8000000 run; if still over budget at real scale, reduce
 * further (each additional ply removed should track roughly the same
 * shrink ratio).
 */

const RESULT_LETTERS = ['w', 'd', 'l'];
const UNCLASSIFIED_FAMILY_SLUG = 'unclassified';
const ROOT_MAX_PLY = 3;

function emptyPositionRecord(order) {
  return {
    order,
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
    this.visits = 0;
  }

  _bucket(band, pool) {
    if (!this.counts.has(band)) this.counts.set(band, new Map());
    const byPool = this.counts.get(band);
    if (!byPool.has(pool)) byPool.set(pool, new Map());
    return byPool.get(pool);
  }

  _touchMeta(posKey, ply, familySlug) {
    let meta = this.posMeta.get(posKey);
    if (!meta) {
      meta = { minPly: ply, familyVotes: new Map() };
      this.posMeta.set(posKey, meta);
    }
    if (ply < meta.minPly) meta.minPly = ply;
    if (familySlug) {
      meta.familyVotes.set(familySlug, (meta.familyVotes.get(familySlug) || 0) + 1);
    }
  }

  /**
   * Records one game passing through one position: the position gets a
   * "reached" count, and the move played there (if any) its own count.
   *
   * @param {{band: string, pool: string, balanced: boolean, avgElo: number,
   *   resultLetter: 'w'|'d'|'l', posKey: string, ply: number,
   *   uci: string|null, familySlug: string|null, order: number}} visit
   *   `order` grows from visit to visit through the whole count. Shards list
   *   positions in the order they were first seen, and this is how that order
   *   survives counting the parts separately.
   */
  addVisit({ band, pool, balanced, avgElo, resultLetter, posKey, ply, uci, familySlug, order }) {
    if (!RESULT_LETTERS.includes(resultLetter)) {
      throw new Error(`AggregateBuilder.addVisit: invalid resultLetter "${resultLetter}"`);
    }
    const bucket = this._bucket(band, pool);
    let record = bucket.get(posKey);
    if (!record) {
      record = emptyPositionRecord(order);
      bucket.set(posKey, record);
    }
    record[resultLetter] += 1;
    if (balanced) record[`b${resultLetter}`] += 1;
    this._touchMeta(posKey, ply, familySlug);
    if (!uci) return;

    let move = record.moves.get(uci);
    if (!move) {
      move = emptyMoveRecord();
      record.moves.set(uci, move);
    }
    move[resultLetter] += 1;
    if (balanced) move[`b${resultLetter}`] += 1;
    if (Number.isFinite(avgElo)) {
      move.ratingSum += avgElo;
      move.ratingCount += 1;
    }
  }

  /**
   * Records one game's full walked path.
   * @param {object} game addVisit()'s fields for the whole game, plus `nodes`:
   *   src/ingest/positionWalk.js's walkPositions() output.
   */
  addGame({ nodes, ...game }) {
    nodes.forEach(({ posKey, ply }, i) => {
      this.addVisit({ ...game, posKey, ply, uci: i + 1 < nodes.length ? nodes[i + 1].move.uci : null, order: this.visits });
      this.visits += 1;
      if (ply >= 1 && ply <= ROOT_MAX_PLY) {
        this.pathIndex.set(nodes.slice(1, i + 1).map((n) => n.move.uci).join(','), posKey);
      }
    });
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

  /**
   * Converts one in-memory position record into the JSON-shaped tuple
   * `[w, d, l, bw, bd, bl, movesObj]`. `movesObj` values extend the
   * 6-integer w/d/l/bw/bd/bl move tuple with two trailing integers
   * (`ratingSum`, `ratingCount`) -- a disclosed, necessary extension: the
   * adapter in src/aggregateSource.js needs to report `averageRating` on
   * every move (matching the live Opening Explorer API's own response
   * shape), which is only derivable if the raw sum and count are stored;
   * storing only the 6-integer tuple would make that unsatisfiable.
   * Position-level tuples are left at exactly 6 integers, since nothing
   * downstream needs a position-level average rating.
   */
  _toJsonRecord(record) {
    const moves = {};
    for (const [uci, m] of record.moves.entries()) {
      moves[uci] = [m.w, m.d, m.l, m.bw, m.bd, m.bl, m.ratingSum, m.ratingCount];
    }
    return [record.w, record.d, record.l, record.bw, record.bd, record.bl, moves];
  }

  /**
   * The positions with at least `minGames` games in their band and pool.
   * @returns {Array<{band: string, pool: string, posKey: string, order: number,
   *   shard: 'root'|'family', slug?: string, record: Array}>}
   */
  kept({ minGames }) {
    const kept = [];
    for (const [band, byPool] of this.counts.entries()) {
      for (const [pool, byPosKey] of byPool.entries()) {
        for (const [posKey, record] of byPosKey.entries()) {
          if (record.w + record.d + record.l < minGames) continue;
          kept.push({ band, pool, posKey, order: record.order, ...this._shardForPosKey(posKey), record: this._toJsonRecord(record) });
        }
      }
    }
    return kept;
  }

  /**
   * @param {{minGames?: number}} [opts]
   * @returns {object} assembleShards()'s result plus filteredCount, the number of positions left out.
   */
  finalize({ minGames = 50 } = {}) {
    const kept = this.kept({ minGames });
    let positions = 0;
    const cells = [];
    for (const [band, byPool] of this.counts.entries()) {
      for (const [pool, byPosKey] of byPool.entries()) {
        cells.push({ band, pool });
        positions += byPosKey.size;
      }
    }
    return { ...assembleShards({ kept, cells, pathIndex: this.pathIndex }), filteredCount: positions - kept.length };
  }
}

/**
 * @param {{kept: Array<object>, cells: Array<{band: string, pool: string}>, pathIndex: Map<string, string>}} args
 *   `kept`: AggregateBuilder.kept() of every part together, in any order.
 *   `cells`: every band and pool in the order the shards should list them.
 * @returns {{root: {positions: object, pathIndex: object},
 *   families: Map<string, {positions: object}>, positionCount: number}}
 */
function assembleShards({ kept, cells, pathIndex }) {
  const root = { positions: {}, pathIndex: Object.fromEntries(pathIndex) };
  const families = new Map();
  const rank = new Map(cells.map(({ band, pool }, i) => [`${band}|${pool}`, i]));
  const ranked = kept.map((position) => ({ position, cell: rank.get(`${position.band}|${position.pool}`) }));
  ranked.sort((a, b) => a.cell - b.cell || a.position.order - b.position.order);

  for (const { position: { band, pool, posKey, shard, slug, record } } of ranked) {
    let destination = root.positions;
    if (shard === 'family') {
      if (!families.has(slug)) families.set(slug, { positions: {} });
      destination = families.get(slug).positions;
    }
    if (!destination[band]) destination[band] = {};
    if (!destination[band][pool]) destination[band][pool] = {};
    destination[band][pool][posKey] = record;
  }
  return { root, families, positionCount: kept.length };
}

module.exports = {
  AggregateBuilder,
  assembleShards,
  ROOT_MAX_PLY,
  UNCLASSIFIED_FAMILY_SLUG,
};
