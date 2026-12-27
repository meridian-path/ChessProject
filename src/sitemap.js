'use strict';

/**
 * sitemap.xml / robots.txt generation. Generated from the actual list of
 * .html filenames a build wrote, never hand-maintained, so it cannot drift
 * from what's really on disk. Pure functions, no I/O -- the caller
 * (src/buildStatic.js) is responsible for actually writing the returned
 * strings to disk.
 */

const { absoluteUrl, lastChanged } = require('./site');
const { escapeHtml } = require('./render');

/**
 * Home page canonicalizes to the site root (https://.../) rather than
 * /index.html, matching the canonical URL every other page already
 * declares for itself -- this is the one place that distinction is
 * applied for the sitemap.
 */
function sitemapUrlFor(file) {
  return file === 'index.html' ? absoluteUrl('') : absoluteUrl(file);
}

/**
 * The 8 old repertoire-<band>-<color>.html filenames, now redirect stubs
 * pointing at the collapsed repertoire.html (spec WS-3.2 section 2.2). A
 * redirect source must never appear in a sitemap -- mirrors how 404.html is
 * already filtered out below, rather than inventing a second mechanism.
 *
 * Computed here from OLD_REPERTOIRE_BANDS x ['white','black'] using the SAME
 * filename rule src/buildStatic.js's repertoireFileName() applies (strip
 * anything but word chars/hyphens from the band, "repertoire-<band>-<color>.html"),
 * rather than importing it from buildStatic.js -- that module already
 * requires this one (renderSitemapXml/robotsTxtContent), so importing back
 * would be circular. This is the same "small, duplicated helper" convention
 * src/buildContent.js's own repertoireFileName() copy already established.
 */
function redirectStubFileName(band, color) {
  const safeBand = band.replace(/[^\w-]/g, '');
  return `repertoire-${safeBand}-${color}.html`;
}

// The ratings the site had when those pages existed. A rating added since
// never had such a page, so it needs no redirect.
const OLD_REPERTOIRE_BANDS = ['1400-1600', '1600-1800', '1800-2000', '2000+'];

const REDIRECT_STUBS = new Set([
  ...OLD_REPERTOIRE_BANDS.flatMap((band) => ['white', 'black'].map((color) => redirectStubFileName(band, color))),
  // WS-1 (the WS-1 spec sections 3.2/3.3): player.html
  // now redirects to opening-report.html, italian-game-drill.html now
  // redirects to drill.html -- same "a redirect source must never appear
  // in a sitemap" rule as the repertoire stubs above, added by hand here
  // rather than computed (there are only two, and they aren't a
  // band x color product like the repertoire stubs).
  'player.html',
  'italian-game-drill.html',
  // Page 2 of the opening family index, folded into eco-openings.html.
  'eco-openings-2.html',
  // The retired paid packs, which lead to the free builder.
  'repertoire-packs.html',
  'repertoire-packs/white-1400-1600.html',
  'repertoire-packs/black-vs-e4-1400-1600.html',
]);

/**
 * @param {string[]} files flat filenames as written to dist/ (any
 *   non-`.html` entries -- player-lookup.js, ads.txt, CNAME -- are filtered
 *   out; they aren't pages). 404.html is also filtered out here -- it is the
 *   static-hosting error page (noindex, see src/renderCompliance.js), never
 *   a real destination, so it must never appear in the sitemap. Likewise
 *   every filename in REDIRECT_STUBS (the 8 old repertoire-<band>-<color>.html
 *   redirect stubs) -- a redirect source must never appear in a sitemap.
 * @returns {Array<{file:string, loc:string, lastmod:string}>} sorted by
 *   filename, for deterministic output.
 */
function buildSitemapEntries(files, dataDate = null) {
  return files
    .filter((f) => f.endsWith('.html') && f !== '404.html' && !REDIRECT_STUBS.has(f))
    .slice()
    .sort()
    .map((f) => ({ file: f, loc: sitemapUrlFor(f), lastmod: lastChanged(dataDate) }));
}

/**
 * @param {string[]} files see buildSitemapEntries
 * @returns {string} a complete sitemap.xml document (sitemaps.org 0.9
 *   schema). No priority/changefreq -- Google ignores both, so omitting
 *   them avoids shipping meaningless noise.
 */
function renderSitemapXml(files, dataDate = null) {
  const entries = buildSitemapEntries(files, dataDate);
  const urls = entries
    .map((e) => `  <url>\n    <loc>${escapeHtml(e.loc)}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/**
 * @returns {string} robots.txt content: allow-all, pointing at the
 *   generated sitemap.xml. NOTE: on a github.io subdomain this file is NOT
 *   host-authoritative -- GitHub controls the domain-root robots.txt. It
 *   becomes authoritative the moment a custom domain is attached (see the
 *   CNAME file src/buildStatic.js already writes).
 */
function robotsTxtContent() {
  return `User-agent: *\nAllow: /\nSitemap: ${absoluteUrl('sitemap.xml')}\n`;
}

module.exports = {
  sitemapUrlFor,
  buildSitemapEntries,
  renderSitemapXml,
  robotsTxtContent,
  REDIRECT_STUBS,
  OLD_REPERTOIRE_BANDS,
};
