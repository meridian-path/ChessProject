'use strict';

/**
 * The daily five: five "which scores higher?" questions, the same for
 * everyone on a given day. The build works out which pairs are safe to ask
 * (the gap is larger than chance explains) and the browser picks five from
 * that list by the date, so a static site needs nothing running to have a new
 * puzzle every morning. Pure functions, shared by both.
 */

const DAY_ONE = Date.UTC(2026, 11, 22);
const QUESTIONS_PER_DAY = 5;
// Three questions about openings and two about single moves.
const PATTERN = ['opening', 'move', 'opening', 'move', 'opening'];

/** 1 on the first day, in the visitor's own calendar. */
function dayNumber(date) {
  return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - DAY_ONE) / 86400000) + 1;
}

/** A fixed shuffle: the same list in gives the same order out, every build. */
function shuffled(list, seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** True when two scores differ by more than their joint margin of error. */
function clearlyDifferent(a, b) {
  return Math.abs(a.score - b.score) > Math.sqrt(a.half ** 2 + b.half ** 2);
}

/**
 * @param {object} opts
 * @param {Array} opts.openings rows from winRates.js, first moves removed
 * @param {string[]} opts.bands
 * @param {Array<{name, href, line, side, band, replies: Array<{uci, san, score, half, games}>}>} opts.positions
 */
function buildDailyPool({ openings, bands, positions }) {
  const sides = openings.map((r) => ({
    name: r.name,
    href: r.href,
    side: r.side,
    line: r.line.map((p) => p.uci),
    san: r.line.map((p) => p.san),
    bands: Object.fromEntries(bands.filter((b) => r.bands[b].score != null).map((b) => [b, [r.bands[b].score, r.bands[b].games]])),
  }));
  const openingPairs = [];
  for (const band of bands) {
    for (let i = 0; i < openings.length; i += 1) {
      for (let j = i + 1; j < openings.length; j += 1) {
        const a = openings[i];
        const b = openings[j];
        if (a.side !== b.side || a.bands[band].score == null || b.bands[band].score == null) continue;
        if (clearlyDifferent(a.bands[band], b.bands[band])) openingPairs.push([band, i, j]);
      }
    }
  }
  const movePairs = [];
  positions.forEach((p, k) => {
    for (let i = 0; i < p.replies.length; i += 1) {
      for (let j = i + 1; j < p.replies.length; j += 1) {
        if (clearlyDifferent(p.replies[i], p.replies[j])) movePairs.push([k, i, j]);
      }
    }
  });
  return {
    openings: sides,
    positions: positions.map((p) => ({ ...p, replies: p.replies.map((r) => [r.uci, r.san, r.score, r.games]) })),
    openingPairs: shuffled(openingPairs, 64),
    movePairs: shuffled(movePairs, 65),
  };
}

function openingQuestion(pool, [band, i, j], swap) {
  const pick = (index) => {
    const o = pool.openings[index];
    return { name: o.name, href: o.href, line: o.line, san: o.san, score: o.bands[band][0], games: o.bands[band][1] };
  };
  const options = swap ? [pick(j), pick(i)] : [pick(i), pick(j)];
  return { kind: 'opening', band, side: pool.openings[i].side, options };
}

function moveQuestion(pool, [k, i, j], swap) {
  const p = pool.positions[k];
  const pick = (index) => {
    const [uci, san, score, games] = p.replies[index];
    return { name: san, href: p.href, line: [...p.line, uci], san: [...p.san, san], score, games };
  };
  const options = swap ? [pick(j), pick(i)] : [pick(i), pick(j)];
  return { kind: 'move', band: p.band, side: p.side, opening: p.name, options };
}

/** The day's questions. Never repeats an opening within the day if it can help it. */
function dailyQuestions(pool, day) {
  const used = new Set();
  const cursor = { opening: (day - 1) * 3, move: (day - 1) * 2 };
  const lists = { opening: pool.openingPairs, move: pool.movePairs };
  const keysOf = (kind, entry) => (kind === 'opening' ? [`o${entry[1]}`, `o${entry[2]}`] : [`p${entry[0]}`]);
  const questions = [];
  PATTERN.forEach((wanted, n) => {
    const kind = lists[wanted].length > 0 ? wanted : (wanted === 'opening' ? 'move' : 'opening');
    const list = lists[kind];
    if (list.length === 0) return;
    let entry = null;
    for (let step = 0; step < list.length; step += 1) {
      const at = (((cursor[kind] + step) % list.length) + list.length) % list.length;
      if (keysOf(kind, list[at]).every((key) => !used.has(key))) {
        entry = list[at];
        cursor[kind] += step + 1;
        break;
      }
    }
    if (!entry) entry = list[(((cursor[kind]) % list.length) + list.length) % list.length];
    keysOf(kind, entry).forEach((key) => used.add(key));
    const swap = (day + n * 3 + entry[1]) % 2 === 1;
    questions.push(kind === 'opening' ? openingQuestion(pool, entry, swap) : moveQuestion(pool, entry, swap));
  });
  return questions;
}

/** What gets pasted into a chat: the score, never the answers. */
function shareText(day, results) {
  const right = results.filter(Boolean).length;
  return `Chess openings, the daily five No. ${day}: ${right}/${results.length}\n${results.map((r) => (r ? '■' : '□')).join('')}\nhttps://repertoire-builder.com/daily.html`;
}

/** The streak after finishing `day`, given what was saved before it. */
function nextRecord(saved, day, results) {
  const old = saved && typeof saved === 'object' ? saved : {};
  const days = { ...(old.days || {}) };
  const isNew = !days[day];
  if (isNew) days[day] = results.map((r) => (r ? 1 : 0));
  const kept = Object.keys(days).map(Number).sort((a, b) => b - a).slice(0, 90);
  let streak = 0;
  for (let d = day; days[d]; d -= 1) streak += 1;
  return { days: Object.fromEntries(kept.map((d) => [d, days[d]])), streak, best: Math.max(old.best || 0, streak) };
}

module.exports = { DAY_ONE, QUESTIONS_PER_DAY, dayNumber, shuffled, clearlyDifferent, buildDailyPool, dailyQuestions, shareText, nextRecord };
