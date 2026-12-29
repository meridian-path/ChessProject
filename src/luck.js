'use strict';

/**
 * How big a gap has to be before a page may call it real. The usual 95% margin
 * is right about one gap nineteen times in twenty, so a table that tests thirty
 * of them is wrong about one or two. These helpers raise the bar with the
 * number of things tested (Bonferroni), so that luck produces even one false
 * "real" in the whole table about once in twenty tables.
 */

const { Z_95, scoreInterval } = require('./stats');

const CHANCE = 0.05;

/** How often pure luck lands at least `z` standard errors away, either side (Abramowitz and Stegun 7.1.26). */
function chanceBeyond(z) {
  const x = z / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  return t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
}

/** Standard errors a gap needs when `tests` of them are looked at together. */
function strictZ(tests) {
  let [low, high] = [0, 10];
  for (let i = 0; i < 50; i += 1) {
    const mid = (low + high) / 2;
    if (chanceBeyond(mid) > CHANCE / Math.max(tests, 1)) low = mid; else high = mid;
  }
  return high;
}

/** A side's average result, 0 to 100, and its variance, from {white, draws, black}. */
function scoreOf(counts, side) {
  const [won, lost] = side === 'white' ? [counts.white, counts.black] : [counts.black, counts.white];
  const { score, half } = scoreInterval(won, counts.draws, lost);
  return { score: 100 * score, half: 100 * half, variance: ((100 * half) / Z_95) ** 2 };
}

module.exports = { Z_95, chanceBeyond, strictZ, scoreOf };
