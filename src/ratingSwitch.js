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
/* Six ratings: three to a row, or one row where there is room. The lines
   between them are the gaps, so they stay even however the row breaks. */
.switch--ratings { display: inline-grid; grid-template-columns: repeat(3, auto); gap: 1.5px; background: var(--on-sheet); }
.switch--ratings button { border: 0; background: var(--sheet); padding-inline: var(--space-2); }
@media (max-width: 480px) {
  .switch--ratings { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .switch--ratings button { padding-inline: 2px; white-space: normal; }
}
@media (max-width: 359px) { .switch--ratings { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1000px) { .switch--wide { grid-template-columns: repeat(6, auto); } }`;

module.exports = { SWITCH_CSS };
