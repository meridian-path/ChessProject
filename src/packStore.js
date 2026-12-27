'use strict';

// Store links for the retired repertoire packs. The site no longer builds the
// pack pages, so nothing published reads this file. It sits apart from
// render.js because render.js is bundled into the browser scripts.
const STORE = {
  vendor: 'gumroad', // or 'ko-fi' -- see the monetization spec's section 1.4/2.5
  packs: {
    'white-1400-1600': 'https://repertoirebuilder.gumroad.com/l/blzarx',
    'black-vs-e4-1400-1600': 'https://repertoirebuilder.gumroad.com/l/lyjgj',
  },
};

/** @param {string} url a STORE.packs[...] value. */
function isPlaceholderStoreUrl(url) {
  return typeof url !== 'string' || url.includes('PLACEHOLDER');
}

module.exports = { STORE, isPlaceholderStoreUrl };
