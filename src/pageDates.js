'use strict';

/**
 * When each page last really changed, for sitemap.xml and IndexNow. Every
 * build rewrites every file, so the files can't say. This compares the words
 * on a page with the ones that are live now, and keeps the old date where they
 * are the same. A search engine stops believing a "last changed" date that
 * moves on every page at once.
 */

const { createHash } = require('node:crypto');

/** What a reader gets from a page: its title, its description and the words in <main>. */
function pageText(html) {
  const main = /<main[^>]*>([\s\S]*?)<\/main>/.exec(html);
  const title = /<title>([\s\S]*?)<\/title>/.exec(html);
  const description = /<meta name="description" content="([^"]*)"/.exec(html);
  const words = (main ? main[1] : html)
    .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return [title && title[1], description && description[1], words].join(' ').replace(/\s+/g, ' ').trim();
}

function hashOf(html) {
  return createHash('sha1').update(pageText(html)).digest('hex').slice(0, 12);
}

/**
 * @param {Array<{file:string, html:string}>} pages
 * @param {{pages:Object<string,[string,string]>}|null} previous the live site's
 *   page-dates.json, null when there is none yet
 * @param {{today:string, fallback:string}} days ISO days; `fallback` dates
 *   everything on the very first run
 * @returns {{pages:Object<string,[string,string]>, changed:string[]}}
 */
function datePages(pages, previous, { today, fallback }) {
  const changed = [];
  const dated = {};
  for (const { file, html } of pages) {
    const hash = hashOf(html);
    const before = previous && previous.pages && previous.pages[file];
    const same = before && before[0] === hash && /^\d{4}-\d\d-\d\d$/.test(before[1]);
    if (!same) changed.push(file);
    dated[file] = [hash, same ? before[1] : previous ? today : fallback];
  }
  return { pages: dated, changed };
}

/** The sitemap with each page's own date in it. */
function dateSitemap(xml, dates, fileOf) {
  return xml.replace(/<loc>([^<]+)<\/loc>(\s*)<lastmod>[^<]*<\/lastmod>/g, (all, loc, gap) => {
    const entry = dates.pages[fileOf(loc)];
    return entry ? `<loc>${loc}</loc>${gap}<lastmod>${entry[1]}</lastmod>` : all;
  });
}

module.exports = { pageText, datePages, dateSitemap };
