'use strict';

/** Styles for the board you move pieces on (src/browser/moveBoard.js). */
const MOVE_BOARD_CSS = `.move-board { position: relative; }
.move-squares { position: absolute; inset: calc(100% * 1.5 / 323); }
.move-squares button { position: absolute; width: 12.5%; height: 12.5%; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: none; cursor: pointer; }
.move-from { touch-action: none; }
.move-squares .move-from:hover { box-shadow: inset 0 0 0 2px var(--diagram-ink); }
.move-squares .move-from[aria-pressed="true"] { box-shadow: inset 0 0 0 4px var(--color-accent-5); }
.move-squares .move-from.is-held { cursor: grabbing; }
.move-squares .move-from.is-hint { box-shadow: inset 0 0 0 5px var(--color-accent-5); animation: move-hint 700ms ease-in-out 2; }
@keyframes move-hint { 50% { box-shadow: inset 0 0 0 1px var(--color-accent-5); } }
@media (prefers-reduced-motion: reduce) { .move-squares .move-from.is-hint { animation: none; } }
.move-to::before { content: ""; position: absolute; inset: 34%; border-radius: 50%; background: var(--color-accent-5); }
.move-to.is-capture::before { inset: 4%; background: none; border: 4px solid var(--color-accent-5); }
.move-squares .move-to:hover { box-shadow: inset 0 0 0 4px var(--color-accent-5); }
`;

module.exports = { MOVE_BOARD_CSS };
