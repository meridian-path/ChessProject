'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { renderOpeningReportPage } = require('../src/renderOpeningReport');

const NAV = { home: '/', builder: 'repertoire-builder.html' };

// Site-audit fix (item 7c): thinned the report intro subtitle's doubled-up
// "actually" ("...actually play... your rating band actually plays...")
// and the December 2026 copy pass dropped the last one.
test('renderOpeningReportPage subtitle has no "actually" in it', () => {
  const html = renderOpeningReportPage({ nav: NAV });
  const subtitleMatch = html.match(/<p class="subtitle">([\s\S]*?)<\/p>/);
  assert.ok(subtitleMatch, 'expected the page-head subtitle paragraph');
  const occurrences = (subtitleMatch[1].match(/actually/g) || []).length;
  assert.equal(occurrences, 0);
});
