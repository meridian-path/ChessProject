'use strict';

/**
 * Picks the positions for the daily five from the Lichess puzzle database
 * (https://database.lichess.org/#puzzles, CC0) and writes them, in the order
 * they will be asked, to data/puzzles/daily.csv. Run by hand, only when the
 * list needs replacing or extending: the picked list is committed, so a
 * normal build never needs the full file.
 *
 *   node scripts/pickDailyPuzzles.js <lichess_db_puzzle.csv.zst> <openings.json>
 *
 * openings.json is a list of [name, href] for every opening with a page.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');
const { Readable } = require('stream');
const { Chess } = require('chess.js');
const { sha1Hex } = require('../src/sha1');
const { IDEAS, SLOTS } = require('../src/daily');

const DAYS = 730;
const OUT = path.join(__dirname, '..', 'data', 'puzzles', 'daily.csv');
// Well tested and well liked, so a broken or dull one is unlikely.
const MIN_PLAYS = 1000;
const MIN_POPULARITY = 90;
const MAX_DEVIATION = 90;
const LAST_MOVE_NUMBER = 14;

function tagFor(name) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/'/g, '').replace(/ /g, '_');
}

/** The first idea in IDEAS the puzzle is tagged with, so a mate is called a mate. */
function ideaOf(themes) {
  return Object.keys(IDEAS).find((theme) => themes.includes(theme)) || '';
}

/** False when a move is illegal, when any reply is a promotion, or when the answer isn't in the list. */
function playable(fen, moves) {
  const chess = new Chess(fen);
  try {
    for (let i = 0; i < moves.length; i += 1) {
      if (i === 1 && chess.moves({ verbose: true }).some((m) => m.promotion)) return false;
      chess.move({ from: moves[i].slice(0, 2), to: moves[i].slice(2, 4), promotion: moves[i][4] });
    }
  } catch (err) { return false; }
  return true;
}

/**
 * The file is many zstd frames in a row, each with a small header frame that
 * gives its size. Node's decompressor stops at the first header, so this
 * unpacks one frame at a time.
 */
function* unpacked(file) {
  const fd = fs.openSync(file, 'r');
  const { size } = fs.fstatSync(fd);
  const read = (at, length) => { const out = Buffer.alloc(length); fs.readSync(fd, out, 0, length, at); return out; };
  for (let at = 0; at < size;) {
    const header = read(at, 12);
    if (header.readUInt32LE(0) !== 0x184d2a50 || header.readUInt32LE(4) !== 4) throw new Error(`unexpected data at byte ${at} of ${file}`);
    const length = header.readUInt32LE(8);
    yield zlib.zstdDecompressSync(read(at + 12, length));
    at += 12 + length;
  }
  fs.closeSync(fd);
}

async function candidates(file, byTag) {
  const slots = SLOTS.map(() => []);
  const input = Readable.from(unpacked(file));
  let read = 0;
  for await (const line of readline.createInterface({ input })) {
    read += 1;
    if (!line.includes('opening')) continue;
    const [id, fen, moves, rating, deviation, popularity, plays, themes, , tags] = line.split(',');
    if (!tags || Number(plays) < MIN_PLAYS || Number(popularity) < MIN_POPULARITY || Number(deviation) > MAX_DEVIATION) continue;
    const slot = SLOTS.findIndex(([from, to]) => Number(rating) >= from && Number(rating) < to);
    const tagged = themes.split(' ');
    const name = byTag.get(tags.split(' ')[0]);
    if (slot === -1 || !name || !tagged.includes('opening') || Number(fen.split(' ')[5]) > LAST_MOVE_NUMBER) continue;
    if (slot > 0 && tagged.includes('mateIn1')) continue;
    slots[slot].push({ id, fen, moves, rating: Number(rating), idea: ideaOf(tagged), name, side: fen.split(' ')[1] === 'w' ? 'black' : 'white', order: sha1Hex(id) });
  }
  slots.forEach((list) => list.sort((a, b) => (a.order < b.order ? -1 : 1)));
  return { slots, read };
}

/** Spreads openings, ideas and colors out: popular openings come up more, but never crowd out the rest. */
function arrange(slots) {
  const stock = new Map();
  slots.flat().forEach((p) => stock.set(p.name, (stock.get(p.name) || 0) + 1));
  const used = new Map();
  const taken = new Set();
  const lastSeen = new Map();
  const days = [];
  for (let day = 0; day < DAYS; day += 1) {
    const today = [];
    slots.forEach((list) => {
      let best = null;
      let bestCost = Infinity;
      let looked = 0;
      for (const p of list) {
        if (taken.has(p.id)) continue;
        looked += 1;
        if (looked > 400) break;
        let cost = (used.get(p.name) || 0) / Math.sqrt(stock.get(p.name));
        if (today.some((q) => q.name === p.name)) cost += 100;
        if (lastSeen.has(p.name) && day - lastSeen.get(p.name) < 3) cost += 5;
        if (p.idea && today.some((q) => q.idea === p.idea)) cost += 3;
        if (!p.idea) cost += 2;
        if (today.filter((q) => q.side === p.side).length >= 3) cost += 20;
        if (cost < bestCost && playable(p.fen, p.moves.split(' '))) { best = p; bestCost = cost; }
      }
      if (!best) throw new Error(`not enough positions for day ${day + 1}`);
      taken.add(best.id);
      used.set(best.name, (used.get(best.name) || 0) + 1);
      lastSeen.set(best.name, day);
      today.push(best);
    });
    days.push(today);
  }
  return days;
}

async function main([file, openingsFile]) {
  const openings = JSON.parse(fs.readFileSync(openingsFile, 'utf8'));
  const byTag = new Map(openings.map(([name]) => [tagFor(name), name]));
  const { slots, read } = await candidates(file, byTag);
  console.log(`${read} puzzles read, usable per slot: ${slots.map((s) => s.length).join(', ')}`);
  const days = arrange(slots);
  fs.writeFileSync(OUT, `id,fen,moves,rating,idea,opening\n${days.flat().map((p) => [p.id, p.fen, p.moves, p.rating, p.idea, p.name].join(',')).join('\n')}\n`, 'utf8');
  console.log(`${days.length} days written to ${path.relative(process.cwd(), OUT)}`);
}

if (require.main === module) main(process.argv.slice(2)).catch((err) => { console.error(err); process.exit(1); });

module.exports = { tagFor, ideaOf, playable, arrange };
