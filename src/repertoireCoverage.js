'use strict';

/**
 * How many of someone's games a repertoire is ready for. You always play your
 * own moves; the other side's come up as often as people at the rating play
 * them. Pure, browser safe: the counts are handed in.
 */

/**
 * @param {object} root the repertoire's tree
 * @param {'white'|'black'} side
 * @param {(path:string[]) => Promise<{moves:Array<{uci:string, share:number}>|null}>} repliesAt
 *   what the other side plays in a position, null moves when it isn't counted
 * @returns {Promise<{ready:number[], unsure:number[], gaps:Array<{path:string[], reach:number}>}>}
 *   `ready[n]` is the share of games in which you have a move saved for each of
 *   your first n moves. `unsure[n]` is how much higher it could be, where your
 *   lines go on past what was counted. `gaps` are the positions where it's your
 *   move and you have none, the likeliest first.
 */
async function coverage(root, side, repliesAt) {
  const ready = [];
  const unsure = [];
  const gaps = [];
  const add = (list, n, reach) => { list[n] = (list[n] || 0) + reach; };

  function countUnsure(node, path, reach) {
    const mine = isMine(path, side);
    if (mine && node.children.length > 0) add(unsure, moveNumber(path), reach);
    // Not known how often each comes up, so the deepest line stands for all of it.
    const deepest = node.children.reduce((a, b) => (b && (!a || depth(b) > depth(a)) ? b : a), null);
    if (deepest) countUnsure(deepest, [...path, deepest.uci], reach);
  }

  async function walk(node, path, reach) {
    if (isMine(path, side)) {
      if (node.children.length === 0) {
        gaps.push({ path, reach });
        return;
      }
      add(ready, moveNumber(path), reach);
      const [mine] = node.children; // an imported repertoire can hold a second choice
      await walk(mine, [...path, mine.uci], reach);
      return;
    }
    const { moves } = await repliesAt(path);
    if (!moves) {
      countUnsure(node, path, reach);
      return;
    }
    for (const { uci, share } of moves) {
      const child = node.children.find((c) => c.uci === uci);
      if (child) await walk(child, [...path, uci], reach * share);
      else gaps.push({ path: [...path, uci], reach: reach * share });
    }
  }

  await walk(root, [], 1);
  gaps.sort((a, b) => b.reach - a.reach);
  return { ready, unsure, gaps };
}

function isMine(path, side) {
  return (path.length % 2 === 0) === (side === 'white');
}

function moveNumber(path) {
  return Math.floor(path.length / 2) + 1;
}

function depth(node) {
  return 1 + Math.max(0, ...node.children.map(depth));
}

/** A share of games in words, out of 100: "36", "under 1", never a rounded-up 100. */
function outOf100(share) {
  if (share > 0 && share < 0.005) return 'under 1';
  return String(share < 1 ? Math.min(99, Math.round(share * 100)) : 100);
}

/**
 * The deepest move at least half the games get to with a move of yours ready,
 * and the one after it, which is the next thing to work on.
 * @returns {{upTo:number, share:number, atLeast:boolean, next:number}|null}
 *   null until there's an answer to something the other side played
 */
function progress({ ready, unsure }, side) {
  const first = side === 'white' ? 2 : 1; // White's first move is ready every time
  if (!ready[first]) return null;
  let upTo = first;
  while (ready[upTo + 1] >= 0.5) upTo += 1;
  return { upTo, share: ready[upTo], atLeast: (unsure[upTo] || 0) >= 0.005, next: ready[upTo + 1] || 0 };
}

module.exports = { coverage, progress, outOf100, isMine };
