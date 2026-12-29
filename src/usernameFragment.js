'use strict';

/**
 * The part of the address after "#" that names whose report to run. It stays
 * in the browser: anything after a "?" is sent to the host and to the visit
 * counter, and the privacy page promises a username goes to neither.
 * @param {string} hash the address's current fragment; its rating and color are kept
 */
function usernameFragment(hash, username, platform) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  params.delete('r');
  params.set('username', username);
  params.set('platform', platform === 'chesscom' ? 'chesscom' : 'lichess');
  return `#${params}`;
}

module.exports = { usernameFragment };
