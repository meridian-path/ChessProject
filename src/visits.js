'use strict';

/**
 * How many people come back, counted without knowing who anyone is. The
 * browser keeps the date of its first visit. It reports two things, once
 * each: that somebody new came in a given week, and that somebody from that
 * week was back on another day within seven days.
 */

const DAY_MS = 86400000;

/** The visitor's own calendar day, as a number. */
function dayOf(date) {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

/** "2026w53": the ISO week a day falls in, which belongs to the year of its Thursday. */
function weekOf(day) {
  const thursday = new Date((day - ((day + 3) % 7) + 3) * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
  return `${year}w${String(week).padStart(2, '0')}`;
}

/** @returns {{record: object, events: string[]}} what to keep, and what to count */
function visit(saved, date) {
  const today = dayOf(date);
  if (!saved || !Number.isInteger(saved.first)) return { record: { first: today }, events: [`new-${weekOf(today)}`] };
  const since = today - saved.first;
  if (saved.back || since < 1 || since > 7) return { record: saved, events: [] };
  return { record: { ...saved, back: 1 }, events: [`back-${weekOf(saved.first)}`] };
}

module.exports = { dayOf, weekOf, visit };
