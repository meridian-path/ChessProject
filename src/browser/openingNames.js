'use strict';

/** What a line is called. The table of names is big, so it's fetched the first time a name is asked for. */

const TABLE_URL = 'eco-reverse-lookup.json';

let table = null;

function loadTable() {
  if (!table) {
    table = fetch(TABLE_URL)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((rows) => {
        if (!Array.isArray(rows)) table = null; // try again next time
        return rows || [];
      });
  }
  return table;
}

/** Rows are [position, eco, name], sorted by position. */
function find(rows, key) {
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid][0] === key) return rows[mid];
    if (rows[mid][0] < key) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

/**
 * @param {string[]} fens every position of the line, in order
 * @returns {Promise<string|null>} the name of the last one that has a name
 */
async function nameOfLine(fens) {
  const rows = await loadTable();
  for (let i = fens.length - 1; i >= 0; i -= 1) {
    const row = find(rows, fens[i].split(' ').slice(0, 4).join(' '));
    if (row) return row[2];
  }
  return null;
}

module.exports = { nameOfLine };
