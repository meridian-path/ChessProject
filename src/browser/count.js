'use strict';

/**
 * Counts that something happened ("a daily was finished"), with nothing about
 * who did it. Goes to the same cookieless counter that counts page views, and
 * does nothing when that is blocked or turned off.
 */
function count(name) {
  const send = () => {
    try { window.goatcounter.count({ path: name, title: name, event: true }); } catch (err) { /* blocked */ }
  };
  if (window.goatcounter && window.goatcounter.count) send();
  else if (document.readyState !== 'complete') window.addEventListener('load', send, { once: true });
}

module.exports = { count };
