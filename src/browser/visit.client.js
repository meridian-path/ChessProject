'use strict';

/** On every page: counts first visits and returns (src/visits.js). */

const { visit } = require('../visits');
const { count } = require('./count');

const STORE = 'rb.visits.v1';

try {
  const { record, events } = visit(JSON.parse(localStorage.getItem(STORE)), new Date());
  localStorage.setItem(STORE, JSON.stringify(record));
  events.forEach(count);
} catch (err) { /* no storage, so nothing is counted */ }
