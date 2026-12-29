'use strict';

/**
 * Gives every page in dist/sitemap.xml the day its words last changed
 * (src/pageDates.js), and leaves dist/page-dates.json behind: the next build
 * compares itself with that file on the live site, and scripts/indexNowPing.js
 * reads from it which pages to announce. Runs after the build in
 * deploy-pages.yml. If the live file can't be read, every page gets the date
 * in src/site.js and nothing fails.
 *
 * Usage: node scripts/pageDates.js [distDir]   (default: dist)
 */

const fs = require('fs');
const path = require('path');
const { absoluteUrl, lastChanged } = require('../src/site');
const { datePages, dateSitemap } = require('../src/pageDates');

const FILE = 'page-dates.json';

async function livePageDates() {
  try {
    const response = await fetch(absoluteUrl(FILE), { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (err) {
    console.warn(`pageDates: no ${FILE} from the live site (${err.message}), so every page gets the same date this time.`);
    return null;
  }
}

async function main() {
  const dist = process.argv[2] || 'dist';
  const sitemap = path.join(dist, 'sitemap.xml');
  const xml = fs.readFileSync(sitemap, 'utf8');
  const root = absoluteUrl('');
  const fileOf = (url) => url.slice(root.length) || 'index.html';
  const files = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => fileOf(m[1]));
  const pages = files.map((file) => ({ file, html: fs.readFileSync(path.join(dist, file), 'utf8') }));
  const dates = datePages(pages, await livePageDates(), { today: new Date().toISOString().slice(0, 10), fallback: lastChanged(null) });
  fs.writeFileSync(path.join(dist, FILE), JSON.stringify(dates));
  fs.writeFileSync(sitemap, dateSitemap(xml, dates, fileOf));
  console.log(`pageDates: ${dates.changed.length} of ${files.length} pages changed.`);
}

main().catch((err) => {
  console.error('pageDates failed:', err);
  process.exitCode = 1;
});
