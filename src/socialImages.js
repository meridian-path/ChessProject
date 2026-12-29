'use strict';

/**
 * Which pages have a share picture of their own. The files are drawn by
 * scripts/build-og-image.js and committed under assets/social/. They show
 * the opening and never a number, so a data refresh cannot make one wrong.
 */

const { OPENINGS } = require('./openings');
const { MATCHUPS } = require('./matchups');
const { absoluteUrl } = require('./site');

const SOCIAL_IMAGE_SLUGS = [
  ...OPENINGS.map((o) => o.slug),
  ...MATCHUPS.map((m) => m.slug),
  'chess-opening-tier-list',
  'chess-opening-tier-list-maker',
  'chess-gambit-tier-list',
  'daily',
  'chess-opening-traps',
  'chess-opening-trap-quiz',
  'openings',
];

function socialImageFile(slug) {
  return `social/${slug}.png`;
}

/** Undefined for a page without one, which leaves the site's default in place. */
function socialImageUrl(slug) {
  return SOCIAL_IMAGE_SLUGS.includes(slug) ? absoluteUrl(socialImageFile(slug)) : undefined;
}

module.exports = { SOCIAL_IMAGE_SLUGS, socialImageFile, socialImageUrl };
