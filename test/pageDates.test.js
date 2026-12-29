'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pageText, datePages, dateSitemap } = require('../src/pageDates');
const { urlsToSubmit } = require('../scripts/indexNowPing');

const page = (words, extra = '') => `<html><head><title>T</title><style>${extra}</style></head><body><nav>${extra}</nav><main id="x" class="${extra}"><h1>${words}</h1><script>${extra}</script></main></body></html>`;
const DAYS = { today: '2027-02-01', fallback: '2026-12-29' };

test('a page keeps its date until its words change; a new style or script isn’t a change', () => {
  const first = datePages([{ file: 'a.html', html: page('One') }, { file: 'b.html', html: page('Two') }], null, DAYS);
  assert.deepEqual(Object.values(first.pages).map((p) => p[1]), ['2026-12-29', '2026-12-29']);
  const next = datePages([{ file: 'a.html', html: page('One', 'new look') }, { file: 'b.html', html: page('Two and a half') }, { file: 'c.html', html: page('New') }], first, DAYS);
  assert.deepEqual(Object.entries(next.pages).map(([f, p]) => [f, p[1]]), [['a.html', '2026-12-29'], ['b.html', '2027-02-01'], ['c.html', '2027-02-01']]);
  assert.deepEqual(next.changed, ['b.html', 'c.html']);
  assert.equal(pageText(page('One', 'zzz')), 'T One');
});

test('the sitemap gets each page’s own date, and only changed pages are announced', () => {
  const xml = '<url>\n<loc>https://x.test/</loc>\n    <lastmod>2026-01-01</lastmod></url><url>\n<loc>https://x.test/b.html</loc>\n    <lastmod>2026-01-01</lastmod></url>';
  const dates = { pages: { 'index.html': ['h', '2026-12-29'], 'b.html': ['h', '2027-02-01'] }, changed: ['b.html'] };
  const out = dateSitemap(xml, dates, (u) => u.slice('https://x.test/'.length) || 'index.html');
  assert.deepEqual([...out.matchAll(/<lastmod>([^<]*)/g)].map((m) => m[1]), ['2026-12-29', '2027-02-01']);
  const all = ['https://repertoire-builder.com/', 'https://repertoire-builder.com/b.html'];
  assert.deepEqual(urlsToSubmit(all, dates), ['https://repertoire-builder.com/b.html']);
  assert.deepEqual(urlsToSubmit(all, null), all, 'without the file, all of them');
});
