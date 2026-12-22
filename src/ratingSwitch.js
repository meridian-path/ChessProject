'use strict';

/** The joined row of buttons that picks a rating or a color, and its styles. */

const SWITCH_CSS = `.switch { display: inline-flex; border: 1.5px solid currentColor; }
.switch button { min-height: 44px; padding: 0 var(--space-3); border: 0; border-left: 1.5px solid; background: none; color: inherit; font: var(--weight-medium) var(--text-sm)/1 var(--font-sans); cursor: pointer; white-space: nowrap; }
.switch button:first-child { border-left: 0; }
.switch button:hover { text-decoration: underline; text-underline-offset: 0.3em; }
.switch button[aria-pressed="true"] { background: var(--on-sheet); color: var(--sheet); text-decoration: none; }
@media (max-width: 480px) {
  .switch { width: 100%; }
  .switch button { flex: 1; padding: 0 var(--space-1); }
}
/* Four ratings don't fit across the smallest phones: two rows of two. */
@media (max-width: 359px) {
  .switch--ratings { flex-wrap: wrap; }
  .switch--ratings button { flex: 1 0 50%; border-left: 0; }
}`;

module.exports = { SWITCH_CSS };
