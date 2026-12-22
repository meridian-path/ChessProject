'use strict';

/**
 * Rendering layer: a pure function that turns already-processed data into an
 * HTML string. No framework, no templating engine -- just template
 * literals. Kept separate from build.js/server.js so it can be reused by
 * both the static generator and the local dev server.
 *
 * This file is also require()'d (transitively, via
 * src/browser/playerLookup.client.js) into the client-side bundle that runs
 * directly in a visitor's browser for the static player-lookup page --
 * bundled with esbuild (see buildStatic.js's bundleBrowserEntry()) into one
 * self-contained IIFE, so ordinary CommonJS module.exports here is exactly
 * what that bundler expects. The shared design system below (SITE_CSS)
 * is defined as plain constants right here, not pulled
 * in from a separate module, so render.js stays the single source of truth
 * for markup AND styling that both server.js and buildStatic.js import
 * from, with nothing to drift.
 */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes only what's structurally required inside an HTML *text node*
 * (& and < -- > is escaped too, defense-in-depth, though not strictly
 * required outside of closing a comment/CDATA section). Quotes need no
 * escaping there, unlike escapeHtml() above, which also escapes them
 * because most of its call sites interpolate into either a text node or an
 * attribute value and it's simplest to always be safe for both.
 *
 * Used specifically for <title> content: escapeHtml()'s attribute-safe
 * quote-escaping was turning every apostrophe into the 5-character
 * "&#39;" -- inflating an opening/family name's *rendered source* length
 * well past html-validate's long-title 70-char budget (that rule reads
 * node.textContent, i.e. the raw, still-encoded source text, not the
 * decoded string a browser or search result actually shows) even though
 * the real, decoded title text was comfortably under it.
 */
function escapeHtmlText(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** 'white' -> 'White'. The colors are proper names in chess writing. */
function sideName(side) {
  return side ? side[0].toUpperCase() + side.slice(1) : '';
}

/**
 * Typographic-apostrophe normalization for opening/family DISPLAY NAMES
 * rendered into visible prose -- craft-audit instance 8's fix for the
 * sitewide straight-vs-curly apostrophe mix (433 straight/71 pages).
 *
 * Deliberately NOT a change to escapeHtml() itself: that function's output
 * also feeds attribute values, SVG <title> text, and (via
 * structuredData.js's own decode step) JSON-LD, all of which must keep the
 * plain ASCII apostrophe -- see that file's own comment. Converts an
 * apostrophe immediately preceded by a word character (Queen's, King's,
 * Bird's -- and also a bare trailing possessive like Reynolds', Adams',
 * where nothing follows the apostrophe but a word boundary) from
 * escapeHtml()'s &#39; to the typographic &rsquo; design-standards.md's
 * craft floor requires in prose -- the right single quote glyph is the
 * correct typographic form for both shapes. Call sites for attributes, SVG
 * title text, or non-display-name data keep plain escapeHtml().
 */
function displayName(str) {
  return escapeHtml(str).replace(/(\w)&#39;/g, '$1&rsquo;');
}

/**
 * Same normalization as displayName() above, for the one call site
 * (renderDocumentHead's <title>) that uses escapeHtmlText() instead of
 * escapeHtml() -- escapeHtmlText() never escapes a quote at all (see its
 * own comment), so a straight apostrophe reaches <title> as a literal
 * ASCII character rather than an &#39; entity, and needs the literal-
 * character form of this same swap.
 */
function displayNameText(str) {
  return escapeHtmlText(str).replace(/(\w)'/g, '$1’');
}

/**
 * Render-time formatter for a win/draw/loss (or any other) percentage
 * value. The data layer (src/process.js, src/processOpenings.js,
 * src/processRepertoire.js) stores Number(x.toFixed(1)) so values stay
 * numeric for sorting/comparison -- but that Number() wrapper silently
 * drops a trailing zero (the number 4 prints as "4", not "4.0"), which is
 * why percentages were dropping trailing zeros site-wide. Re-applying
 * toFixed(1) here, once, at the point every percentage is actually printed,
 * is what keeps one consistent decimal precision everywhere without
 * touching how the data layer stores or sorts these values.
 */
function formatPct(n) {
  return typeof n === 'number' ? n.toFixed(1) : '-';
}

/**
 * Single source of truth for every color, size, and spacing value on the
 * site. Nothing below this block may introduce a new hex or raw px value
 * (test/designTokens.test.js enforces this for hex; see that file for the
 * exact allowlist). Kept as a plain JS object (not a CSS string) so it
 * stays independently greppable/inspectable, then interpolated into
 * SITE_CSS's :root block below via designTokensCss(). This can't live in
 * its own module -- render.js is concatenated verbatim into the browser
 * bundle (see this file's header comment) and has no CommonJS loader in
 * that context -- so it stays a same-file constant, same reasoning as
 * SITE_CSS already being defined directly here rather than required() from
 * elsewhere.
 *
 * This is the VALUE layer only -- ramps of perceptual lightness steps, plus
 * every non-color scale (type, space, radius, shadow, motion, grid, focus).
 * The color ROLE layer (which ramp index means "body text" vs "muted", and
 * how that differs light vs dark) is THEME_ROLES below, not here -- same
 * two-layer split lol-practice-system/src/web/tokens.css already uses
 * ("existing semantic names are kept and now assigned FROM the ramps
 * below"), same ladder construction, different hue seeds (this asset takes
 * its colors from a tournament scoresheet; see docs/DESIGN_PLAYBOOK.md Part 3
 * Step 4 -- "all three assets run the same generator with different seeds").
 */
const DESIGN_TOKENS = {
  '--font-sans': '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  // Headings, figures and the wordmark. A condensed DIN: the lettering of
  // tournament clocks, printed scoresheets and demonstration boards. Every
  // name here already ships with an operating system (Bahnschrift on Windows,
  // DIN Condensed on Apple, Roboto Condensed on Android), so the site's most
  // visible type costs no download and never swaps in late. Text, tables and
  // controls stay on --font-sans.
  '--font-display': 'Bahnschrift, "DIN Condensed", "Roboto Condensed", sans-serif-condensed, "Arial Narrow", "Liberation Sans Narrow", sans-serif',

  // ---------------------------------------------------------------------
  // Color ramps -- one shared luminance ladder (relative-luminance Y
  // geometric in Y+0.05, ratio 1.365), six hues: printed black, ballpoint
  // blue for anything you can press, a second blue for gains, grey for draws,
  // red pen for losses and carbon-copy pink for what is due. Index is the only thing that matters for
  // contrast: any two indices >=5 apart clear 4.74:1, >=4 apart clear
  // 3.47:1, guaranteed across every ramp because they all share one
  // ladder (see test/designTokens.test.js assertion iv, which checks this
  // by construction rather than by eyeballing each pair). oklch() is the
  // source of truth; the hex comment is what a browser actually paints it
  // as (belt-and-braces reference only, not a CSS fallback chain -- same
  // convention as the sibling asset's tokens.css). Where a value is
  // gamut-clamped at a given lightness the requested chroma was reduced;
  // the luminance the contrast guarantee rests on is exact regardless.
  // ---------------------------------------------------------------------
  '--color-ink-0': 'oklch(95.8% 0.004 95)', // #F2F1EE
  '--color-ink-1': 'oklch(85.8% 0.004 95)', // #D1D0CD
  '--color-ink-2': 'oklch(76.6% 0.005 95)', // #B4B3AF
  '--color-ink-3': 'oklch(68.1% 0.006 95)', // #999894
  '--color-ink-4': 'oklch(60.2% 0.006 95)', // #82817D
  '--color-ink-5': 'oklch(52.7% 0.006 95)', // #6C6B67
  '--color-ink-6': 'oklch(45.4% 0.006 95)', // #575653
  '--color-ink-7': 'oklch(38.1% 0.006 95)', // #44433F
  '--color-ink-8': 'oklch(30.1% 0.006 95)', // #2F2E2B
  '--color-ink-9': 'oklch(18.7% 0.006 95)', // #141310
  '--color-paper-white': '#FFFFFF', // one off-ramp value, strictly lighter
  // than ink-0, so every contrast guarantee holds in the safe direction
  // (documented exemption, same as the sibling's --color-bg-white).
  '--color-ink-black': '#000000', // the paper-white exemption's opposite
  // number: one off-ramp value, strictly darker than ink-9, for the one
  // case (.board-coord below) that needs more margin than the ramp floor
  // gives. ink-9 alone clears every board-square/theme combination except
  // dark theme's darkest square (#8A7B54, ~4.46:1 -- just under the 4.5:1
  // floor); pure black clears all four with real margin (5.04:1 worst
  // case). Not theme-dependent -- like paper-white, emitted once in
  // DESIGN_TOKENS rather than duplicated per THEME_ROLES entry.

  '--color-accent-0': 'oklch(95.9% 0.018 267)', // #ECF1FE
  '--color-accent-1': 'oklch(85.9% 0.067 267)', // #BDD0FE
  '--color-accent-2': 'oklch(76.9% 0.115 267)', // #93B1FE
  '--color-accent-3': 'oklch(68.6% 0.150 267)', // #7095F7
  '--color-accent-4': 'oklch(61.0% 0.180 267)', // #537AEE
  '--color-accent-5': 'oklch(54.0% 0.210 267)', // #385EE6
  '--color-accent-6': 'oklch(47.0% 0.215 267)', // #2746D1
  '--color-accent-7': 'oklch(39.6% 0.190 267)', // #1B33AA
  '--color-accent-8': 'oklch(30.9% 0.130 267)', // #132670
  '--color-accent-9': 'oklch(19.1% 0.060 267)', // #08112E

  '--color-win-0': 'oklch(95.8% 0.020 255)', // #E8F2FF
  '--color-win-1': 'oklch(85.7% 0.070 255)', // #B2D3FE
  '--color-win-2': 'oklch(76.5% 0.105 255)', // #85B6F5
  '--color-win-3': 'oklch(68.1% 0.135 255)', // #5C9BEA
  '--color-win-4': 'oklch(60.3% 0.150 255)', // #3B82D8
  '--color-win-5': 'oklch(53.0% 0.160 255)', // #186AC5
  '--color-win-6': 'oklch(45.8% 0.150 255)', // #0155A8
  '--color-win-7': 'oklch(38.4% 0.126 255)', // #004284
  '--color-win-8': 'oklch(30.2% 0.090 255)', // #072E5A
  '--color-win-9': 'oklch(18.8% 0.045 255)', // #051427

  '--color-draw-0': 'oklch(95.8% 0.006 100)', // #F2F1ED
  '--color-draw-1': 'oklch(85.8% 0.008 100)', // #D1D0CB
  '--color-draw-2': 'oklch(76.6% 0.009 100)', // #B4B3AD
  '--color-draw-3': 'oklch(68.1% 0.010 100)', // #9A9992
  '--color-draw-4': 'oklch(60.2% 0.010 100)', // #82817A
  '--color-draw-5': 'oklch(52.7% 0.010 100)', // #6C6B65
  '--color-draw-6': 'oklch(45.4% 0.010 100)', // #575750
  '--color-draw-7': 'oklch(38.1% 0.010 100)', // #44433D
  '--color-draw-8': 'oklch(30.0% 0.009 100)', // #2F2E29
  '--color-draw-9': 'oklch(18.7% 0.008 100)', // #14130F

  '--color-loss-0': 'oklch(96.0% 0.019 29)', // #FFEEEB
  '--color-loss-1': 'oklch(86.6% 0.071 29)', // #FEC2B8
  '--color-loss-2': 'oklch(77.9% 0.120 29)', // #FA998A
  '--color-loss-3': 'oklch(69.9% 0.160 29)', // #F17262
  '--color-loss-4': 'oklch(62.4% 0.190 29)', // #E34C3D
  '--color-loss-5': 'oklch(55.2% 0.210 29)', // #D12018
  '--color-loss-6': 'oklch(47.7% 0.190 29)', // #AF0C09
  '--color-loss-7': 'oklch(39.9% 0.150 29)', // #86120D
  '--color-loss-8': 'oklch(31.2% 0.100 29)', // #591510
  '--color-loss-9': 'oklch(19.3% 0.050 29)', // #270A07

  '--color-focus-0': 'oklch(96.1% 0.020 4)', // #FFEDF0
  '--color-focus-1': 'oklch(86.7% 0.074 4)', // #FEC0CE
  '--color-focus-2': 'oklch(78.3% 0.130 4)', // #FD93AE
  '--color-focus-3': 'oklch(70.4% 0.180 4)', // #F76793
  '--color-focus-4': 'oklch(63.1% 0.220 4)', // #EC367A
  '--color-focus-5': 'oklch(55.6% 0.220 4)', // #D10A64
  '--color-focus-6': 'oklch(47.9% 0.190 4)', // #AB0651
  '--color-focus-7': 'oklch(40.1% 0.150 4)', // #830F3E
  '--color-focus-8': 'oklch(31.4% 0.100 4)', // #57142B
  '--color-focus-9': 'oklch(19.4% 0.050 4)', // #260912

  '--text-xs': '0.8125rem',
  '--text-sm': '0.9375rem',
  '--text-base': '1.0625rem',
  '--text-md': '1.1875rem',
  '--text-lg': '1.625rem',
  '--text-xl': 'clamp(1.875rem, 1.6rem + 1.1vw, 2.5rem)',
  '--text-2xl': 'clamp(2.5rem, 1.75rem + 3.2vw, 4.25rem)',

  '--text-3xl': 'clamp(2.875rem, 1.7rem + 5vw, 6rem)', // the homepage headline

  '--leading-display': '0.98',
  '--leading-tight': '1.15',
  '--leading-snug': '1.3',
  '--leading-normal': '1.6',
  '--leading-relaxed': '1.75',

  '--weight-regular': '400',
  '--weight-medium': '600',
  '--weight-bold': '700',

  // Paired type-role tokens (design-standards.md: "each step defining
  // size + line-height + weight + letter-spacing together"). Each is a
  // `font:` CSS shorthand (style variant weight size/line-height family)
  // plus a matching -tracking sibling, built from the SAME --text-*/
  // --leading-*/--weight-* scale above (not new numbers) -- this changes
  // how those values are CONSUMED at a handful of central call sites
  // (body, headings, labels, metadata; see SITE_CSS below), not the scale
  // itself. font: shorthand resets font-variant, so any element that also
  // needs tabular-nums re-declares it explicitly after the shorthand --
  // see th.num/td.num in SITE_CSS, which already do, and
  // test/designTokens.test.js's tabular-nums regression check.
  '--type-display': `${'var(--weight-bold)'} condensed ${'var(--text-2xl)'}/${'var(--leading-display)'} var(--font-display)`,
  '--type-display-tracking': '-0.005em',
  '--type-page-title': `${'var(--weight-bold)'} condensed ${'var(--text-2xl)'}/${'var(--leading-display)'} var(--font-display)`,
  '--type-page-title-tracking': '-0.005em',
  '--type-section': `${'var(--weight-bold)'} condensed ${'var(--text-lg)'}/${'var(--leading-tight)'} var(--font-display)`,
  '--type-section-tracking': '0em',
  // A second, larger h2 tier for the 2-3 sections per page that carry that
  // page's actual job, using the --text-xl step that previously had no
  // non-mobile consumer. Same weight/family/leading as --type-section --
  // only the size step changes -- so it reads as "the same kind of
  // heading, emphasized" rather than a new heading style.
  '--type-section-lead': `${'var(--weight-bold)'} condensed ${'var(--text-xl)'}/${'var(--leading-tight)'} var(--font-display)`,
  '--type-section-lead-tracking': '0em',
  '--type-subsection': `${'var(--weight-bold)'} condensed 1.375rem/${'var(--leading-tight)'} var(--font-display)`,
  '--type-subsection-tracking': '0em',
  '--type-lede': `${'var(--weight-regular)'} ${'var(--text-md)'}/${'var(--leading-relaxed)'} var(--font-sans)`,
  '--type-lede-tracking': '0em',
  '--type-body': `${'var(--weight-regular)'} ${'var(--text-base)'}/${'var(--leading-normal)'} var(--font-sans)`,
  '--type-body-tracking': '0em',
  '--type-compact': `${'var(--weight-regular)'} ${'var(--text-sm)'}/${'var(--leading-normal)'} var(--font-sans)`,
  '--type-compact-tracking': '0em',
  '--type-label': `${'var(--weight-medium)'} ${'var(--text-sm)'}/${'var(--leading-snug)'} var(--font-sans)`,
  '--type-label-tracking': '0',
  '--type-metadata': `${'var(--weight-regular)'} ${'var(--text-xs)'}/${'var(--leading-snug)'} var(--font-sans)`,
  '--type-metadata-tracking': '0',

  '--measure': '66ch',
  '--gutter': 'clamp(1.125rem, 4vw, 2.5rem)',
  '--width-page': '1080px',
  '--width-wide': '1240px',

  '--space-1': '0.25rem',
  '--space-2': '0.5rem',
  '--space-3': '0.75rem',
  '--space-4': '1rem',
  '--space-5': '1.5rem',
  '--space-6': '2rem',
  '--space-7': '3rem',
  '--space-8': '4rem',

  // --radius-lg dropped (design-standards.md: max 3 radii) -- grepped
  // repo-wide for this task, it had zero consumers outside its own
  // definition. sm/md/pill remain.
  '--radius-sm': '2px',
  '--radius-md': '3px',
  '--radius-pill': '999px',

  '--border-hairline': '1px',
  '--border-control': '2px',

  // Data-visualization sub-scale: every value below reuses an existing ramp
  // index or space/color role, per design-standards.md ("a new token
  // duplicating an existing value under a different name is itself a QA
  // failure") -- these are new ROLES (chart heights, chart-specific color
  // assignments), not new underlying values.
  '--chart-h-spark': '24px',
  '--chart-h-inline': '96px',
  '--chart-h-hero': '220px',
  '--chart-grid': 'var(--color-ink-2)',
  // --chart-band moved to THEME_ROLES below (site-audit fix): it is a
  // theme-invariant ink-1 here, one ramp step off the light theme's own
  // --color-bg (ink-0) -- indistinguishable in light mode, which is exactly
  // why the homepage data-strip bars' unfilled "track" (data-strip-bar-track,
  // this token's one real consumer) visibly lost its loss-segment there.
  // Dark mode never showed the bug (ink-1 sits near-white against ink-9).
  '--chart-mark': 'var(--color-accent-5)',
  '--chart-mark-muted': 'var(--color-ink-3)',
  '--chart-domain-lo': '45',
  '--chart-domain-hi': '57',

  // Focus geometry: the portfolio's one shared interaction signature
  // (design-standards.md). --focus-ring-color aliases the theme-role
  // --color-focus (THEME_ROLES below) rather than repeating a ramp index
  // literal here, so it stays correct across both themes automatically.
  '--focus-ring-width': '3px',
  '--focus-ring-offset': '2px',
  '--focus-ring-color': 'var(--color-focus)',

  // Grid. --grid-max aliases --width-wide (same 1120px value) rather than
  // repeating the literal, so test/designTokens.test.js's "no two tokens
  // share a value under different names" check has nothing to catch here.
  // Column classes are declared for B2/B5 to apply to the two-panel pages
  // (explorer, drill, search, player) -- not retrofit onto every page
  // (design-standards.md: "do not retrofit a grid onto pages that do not
  // need one").
  '--grid-max': 'var(--width-wide)',
  '--grid-gutter': '24px',
  '--grid-gutter-md': '20px',
  '--grid-gutter-sm': '16px',

  // The Explorer synced board panel's tablet/mobile sticky-height clamp
  // (src/renderRepertoireExplorer.js) -- board-above-list stacks below
  // 1024px, and this caps how much of the viewport the sticky board holds
  // onto while the move tree scrolls underneath it, so the tree stays
  // reachable on a short viewport instead of the board eating the screen.
  '--board-sticky-max': '38vh',

  // Motion (design-standards.md: "all durations from motion tokens, none
  // over 400ms"). -fast/-piece predate this task (Phase 7c's piece-move
  // animation); -standard/-entering/-exiting and the ease-* set are new,
  // replacing the never-consumed --motion-easing-standard this task found
  // (only its own definition referenced it -- grepped repo-wide).
  '--motion-duration-fast': '150ms',
  '--motion-duration-standard': '300ms',
  '--motion-duration-entering': '225ms',
  '--motion-duration-exiting': '195ms',
  '--motion-duration-piece': '200ms',
  '--motion-ease-standard': 'cubic-bezier(0.4, 0, 0.2, 1)',
  '--motion-ease-decelerate': 'cubic-bezier(0, 0, 0.2, 1)',
  '--motion-ease-accelerate': 'cubic-bezier(0.4, 0, 1, 1)',
  '--motion-ease-sharp': 'cubic-bezier(0.4, 0, 0.6, 1)',
};

/**
 * Role assignment for every color that differs light vs dark -- kept as one
 * JS object, {light:{...}, dark:{...}}, so the dark role map is written
 * exactly once and interpolated into both the [data-theme="dark"] selector
 * and the prefers-color-scheme media block below (test/designTokens.test.js
 * asserts those two emitted blocks are byte-identical). Every value here is
 * a var() reference into the ramps above (or, for the board/row-tint/hover
 * values the spec hand-tunes per theme rather than deriving from the
 * ladder, a literal already documented as an exemption) -- never a new raw
 * hex. light and dark must define the identical key set (assertion iii).
 */
const THEME_ROLES = {
  light: {
    '--color-bg': 'var(--color-paper-white)',
    '--color-surface': 'var(--color-paper-white)',
    '--color-surface-alt': 'var(--color-ink-0)',
    '--color-text': 'var(--color-ink-9)',
    '--color-muted': 'var(--color-ink-6)',
    '--color-border': 'var(--color-ink-1)',
    '--color-border-strong': 'var(--color-ink-5)',
    '--chart-band': 'var(--color-border-strong)',
    '--color-accent': 'var(--color-accent-5)',
    '--color-accent-dark': 'var(--color-accent-6)',
    '--color-accent-contrast': 'var(--color-paper-white)',
    '--color-focus': 'var(--color-focus-5)',
    // Result bars read like a printed crosstable: solid for points won, grey
    // for draws, empty for points lost. Gains and losses in text use the
    // blue and red pens (-text) instead.
    '--color-win': 'var(--color-ink-9)',
    '--color-win-text': 'var(--color-win-6)',
    '--color-win-bg': 'var(--color-win-0)',
    '--color-draw': 'var(--color-ink-3)',
    '--color-draw-text': 'var(--color-draw-6)',
    '--color-draw-bg': 'var(--color-draw-0)',
    '--color-loss': 'var(--color-paper-white)',
    '--color-loss-text': 'var(--color-loss-6)',
    '--color-loss-bg': 'var(--color-loss-0)',
    '--color-due': 'var(--color-focus-4)',
    '--color-due-text': 'var(--color-focus-6)',
    '--color-due-bg': 'var(--color-focus-0)',
    // The carbon copies. Canary is the side with the white pieces, pink the
    // side with the black ones, everywhere on the site.
    '--sheet-canary': '#FFE04D',
    '--on-canary': 'var(--color-ink-9)',
    '--sheet-pink': '#FFB6C4',
    '--on-pink': 'var(--color-ink-9)',
    '--mark-core': 'var(--color-paper-white)',
    // The two hexes are the flat fallback for a board square. What shows is
    // --hatch: dark squares ruled with diagonal lines, as in a printed book.
    '--color-board-light': '#FFFFFF',
    '--color-board-dark': '#C9C8C3',
    '--diagram-ink': 'var(--color-ink-9)',
    '--hatch': "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Cpath d='M-2 2L2-2M0 8L8 0M6 10L10 6' stroke='%23141310' stroke-width='1.5'/%3E%3C/svg%3E\")",
    '--color-row-tint': 'transparent',
    '--color-hover': 'color-mix(in oklch, var(--sheet-canary) 38%, transparent)',
    '--color-selected-bg': 'color-mix(in oklch, var(--sheet-canary) 72%, transparent)',
    '--shadow-sm': 'none',
    '--shadow-md': '0 10px 30px rgba(20, 19, 16, 0.14)',
  },
  dark: {
    '--color-bg': 'var(--color-ink-9)',
    '--color-surface': 'var(--color-ink-9)',
    '--color-surface-alt': 'var(--color-ink-8)',
    '--color-text': 'var(--color-ink-0)',
    '--color-muted': 'var(--color-ink-3)',
    '--color-border': 'var(--color-ink-7)',
    '--color-border-strong': 'var(--color-ink-4)',
    '--chart-band': 'var(--color-border-strong)',
    '--color-accent': 'var(--color-accent-4)',
    '--color-accent-dark': 'var(--color-accent-3)',
    '--color-accent-contrast': 'var(--color-ink-9)',
    '--color-focus': 'var(--color-focus-3)',
    '--color-win': 'var(--color-ink-0)',
    '--color-win-text': 'var(--color-win-3)',
    '--color-win-bg': 'var(--color-win-8)',
    '--color-draw': 'var(--color-ink-5)',
    '--color-draw-text': 'var(--color-draw-3)',
    '--color-draw-bg': 'var(--color-draw-8)',
    '--color-loss': 'var(--color-ink-9)',
    '--color-loss-text': 'var(--color-loss-3)',
    '--color-loss-bg': 'var(--color-loss-8)',
    '--color-due': 'var(--color-focus-3)',
    '--color-due-text': 'var(--color-focus-1)',
    '--color-due-bg': 'var(--color-focus-8)',
    '--sheet-canary': '#3B340F',
    '--on-canary': '#FFE98F',
    '--sheet-pink': '#45212C',
    '--on-pink': '#FFCBD5',
    '--mark-core': 'var(--color-ink-9)',
    '--color-board-light': '#D9D7D0',
    '--color-board-dark': '#A8A6A0',
    '--diagram-ink': 'var(--color-ink-9)',
    '--hatch': "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Cpath d='M-2 2L2-2M0 8L8 0M6 10L10 6' stroke='%23141310' stroke-width='1.5'/%3E%3C/svg%3E\")",
    '--color-row-tint': 'transparent',
    '--color-hover': 'color-mix(in oklch, var(--on-canary) 14%, transparent)',
    '--color-selected-bg': 'color-mix(in oklch, var(--on-canary) 24%, transparent)',
    '--shadow-sm': 'none',
    '--shadow-md': '0 10px 30px rgba(0, 0, 0, 0.6)',
  },
};

/**
 * @param {Record<string,string>} tokens
 * @returns {string} one `    --name: value;` line per token, for
 *   interpolation into a `:root { ... }` block.
 */
function designTokensCss(tokens) {
  return Object.entries(tokens)
    .map(([name, value]) => `    ${name}: ${value};`)
    .join('\n');
}

/**
 * Shared design tokens + component styles, used identically by every page
 * across both the local dev server (src/server.js) and the static build
 * (dist/*.html via src/buildStatic.js). Light is the default theme, honoring
 * the OS preference, with an explicit toggle (see renderHeader() /
 * THEME_TOGGLE_SCRIPT below) that overrides it. Light-by-default is the
 * deliberate choice here (a sibling project in this portfolio defaults
 * dark): this reader is scanning comparative prose and tables for several
 * minutes at a stretch, the case where light-mode legibility matters most.
 */
const SITE_CSS = `
  :root {
    color-scheme: light;
${designTokensCss(DESIGN_TOKENS)}
${designTokensCss(THEME_ROLES.light)}
  }

  /* Explicit override via the toggle (THEME_TOGGLE_SCRIPT persists this to
     localStorage; THEME_PREPAINT_SCRIPT applies it before first paint). */
  :root[data-theme="dark"] {
    color-scheme: dark;
${designTokensCss(THEME_ROLES.dark)}
  }

  /* OS preference, only when the visitor has never overridden it via the
     toggle (:not([data-theme="light"]) -- an explicit light choice always
     wins over the OS, same as an explicit dark choice above). This block
     and the [data-theme="dark"] block above emit THEME_ROLES.dark through
     the exact same designTokensCss() call, so they are byte-identical by
     construction -- test/designTokens.test.js checks this stays true. */
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      color-scheme: dark;
${designTokensCss(THEME_ROLES.dark)}
    }
  }

  * { box-sizing: border-box; }

  .sr-only {
    position: absolute;
    width: 1px; height: 1px;
    padding: 0; margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* Craft-audit item 4: WCAG 2.2 SC 2.4.1 (Bypass Blocks) -- every one of
     this site's 125+ pages shares the same 9-item main nav (renderHeader()
     below), so a keyboard-only or screen-reader visitor previously had to
     tab through all 9 links on every single page before reaching content.
     Same .sr-only clip technique above for the hidden state, restored to a
     normal visible, positioned control on :focus-visible -- the shared
     :focus-visible rule further down still supplies the outline, so this
     uses the site's one focus language rather than inventing a second. */
  .skip-link {
    position: absolute;
    width: 1px; height: 1px;
    padding: 0; margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  .skip-link:focus-visible {
    position: fixed;
    top: var(--space-3);
    left: var(--space-3);
    z-index: 100;
    width: auto; height: auto;
    padding: var(--space-2) var(--space-4);
    margin: 0;
    overflow: visible;
    clip: auto;
    white-space: normal;
    background: var(--color-surface);
    color: var(--color-text);
    border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md);
  }

  /* boardSvg.js's spriteDefsHtml() wrapper: a fixed, non-dynamic hiding
     style (never varies per-instance), so it's a plain class rather than
     the inline style="..." html-validate's no-inline-style rule flags. */
  .sprite-defs-hidden {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
  }

  /* overflow-x: clip on the ROOT (not on .page -- a clip on a 880px-wide
     ancestor would cut off .zone-full-bleed's escape at that same 880px,
     defeating the whole point). 100vw is very slightly wider than the
     actual viewport in browsers that reserve room for a scrollbar, which
     without this would add a page-level horizontal scrollbar; clipping at
     the root only trims that few-px overshoot, it does not constrain
     .zone-full-bleed's intentional bleed to the real viewport edge. */
  html { background: var(--color-bg); overflow-x: clip; }

  body {
    margin: 0;
    font: var(--type-body);
    letter-spacing: var(--type-body-tracking);
    background: var(--color-bg);
    color: var(--color-text);
    -webkit-text-size-adjust: 100%;
  }

  /* A full-width field of color. Content inside keeps the page's own edges. */
  .sheet {
    --sheet: var(--color-surface-alt);
    --on-sheet: var(--color-text);
    margin-inline: calc(50% - 50vw);
    padding: clamp(2rem, 1.4rem + 3vw, 4.5rem) calc(50vw - 50%);
    background: var(--sheet);
    color: var(--on-sheet);
  }
  .sheet--canary { --sheet: var(--sheet-canary); --on-sheet: var(--on-canary); }
  .sheet--pink { --sheet: var(--sheet-pink); --on-sheet: var(--on-pink); }
  /* What follows a page's opening sheet starts a clear step below it. */
  main > .sheet:first-child + :not(.sheet):not(h2), main > .sheet:first-child + noscript + * { margin-top: var(--space-6); }
  main > .sheet:first-child + .prose > :first-child { margin-top: 0; }
  .sheet .article-meta, .sheet label, .sheet .breadcrumb { color: inherit; }
  .sheet a:not([class]) { color: inherit; }
  .sheet > :first-child { margin-top: 0; }
  .sheet > :last-child { margin-bottom: 0; }
  main > .sheet:first-child { padding-top: var(--space-5); }

  /* The width cap lives on this inner wrapper, not on body itself, so a
     .zone-full-bleed descendant of .page can escape to the true viewport
     edge (100vw / calc(50% - 50vw), see below) instead of only recovering
     body's own horizontal padding. */
  .page {
    max-width: calc(var(--width-page) + 2 * var(--gutter));
    margin: 0 auto;
    padding: 0 var(--gutter);
  }

  /* Opt-in wide container for the three data-dense page types (repertoire
     band pages, the drill, player lookup) - added at those specific call
     sites only, never as the default. See design-standards.md 4.5. */
  .page--wide { max-width: calc(var(--width-wide) + 2 * var(--gutter)); }


  /* Prose measure (design-standards.md 4.5 / P3): caps reading-line length
     to var(--measure) for running text inside main. Tables, boards, and
     .table-scroll are exempt by not matching this selector at all. The
     repertoire tree's <li> rows are data rows (move chips, WDL bars), not
     prose sentences, so they're excluded explicitly below - constraining
     them would fight the wide layout those pages just opted into. */
  main p, main li, main .subtitle, main blockquote {
    max-width: var(--measure);
  }
  main .repertoire-tree li { max-width: none; }

  main { display: block; padding-bottom: var(--space-8); }

  a { color: var(--color-accent-dark); text-underline-offset: 0.18em; text-decoration-thickness: 1px; }
  a:hover { color: var(--color-accent); text-decoration-thickness: 2px; }

  :focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: var(--focus-ring-offset);
    border-radius: var(--radius-sm);
  }

  /* One row on a desk, two on a phone. The header takes the color of the
     sheet below it, so the first screen is a single field. */
  .site-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-5);
    margin-inline: calc(50% - 50vw);
    padding: var(--space-3) calc(50vw - 50%);
  }
  .site-header--canary { background: var(--sheet-canary); color: var(--on-canary); }
  .site-header--pink { background: var(--sheet-pink); color: var(--on-pink); }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    font: var(--weight-bold) condensed 1.625rem/1 var(--font-display);
    color: inherit;
    text-decoration: none;
    white-space: nowrap;
  }
  .brand:hover { color: inherit; }
  .brand-mark { width: 34px; height: 34px; flex: none; }
  .header-tools { display: flex; align-items: center; gap: var(--space-2); }

  /* Theme toggle: display:none until .js proves it can work (set by
     THEME_PREPAINT_SCRIPT before first paint), so a no-JS visitor never
     sees a button that does nothing. 44x44 WCAG 2.5.8 tap target. */
  .theme-toggle {
    display: none;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: var(--text-md);
    cursor: pointer;
  }
  .js .theme-toggle { display: inline-flex; }
  .theme-toggle:hover { box-shadow: inset 0 0 0 1.5px currentColor; }

  /* Site-wide band-persistence control (WS-1 spec 3.4, task W4). Same
     visual weight/proportions as .theme-toggle (44px tap target, hairline
     border, transparent surface) so it reads as header chrome, not a form
     -- deliberately NOT styled with --color-accent (design-standards.md:
     exactly one accent-filled action per view, and this is a utility
     control, not that page's action). */
  .band-header-control { display: inline-flex; align-items: center; }
  .band-header-select {
    min-height: 44px;
    font: inherit;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    padding: var(--space-2) var(--space-3);
    border: 1.5px solid currentColor;
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .band-header-select:hover { border-color: var(--color-accent); }

  .site-nav { display: flex; gap: 0 var(--space-5); flex-wrap: wrap; margin-left: auto; }

  .site-nav a {
    color: inherit;
    text-decoration: none;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    padding: 0.7rem 0;
    box-shadow: inset 0 0 0 0 currentColor;
  }

  .site-nav a:hover { color: inherit; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 0.35em; }
  .site-nav a[aria-current="page"] { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.35em; }

  /* overflow-wrap: a device without the condensed face gets a wider one, and
     a long name must then break rather than push the page sideways. */
  h1, h2, h3 { font-family: var(--font-display); color: inherit; line-height: var(--leading-tight); text-wrap: balance; overflow-wrap: break-word; }
  h1.page-title { font: var(--type-page-title); letter-spacing: var(--type-page-title-tracking); margin: 0; }
  h2 { font: var(--type-section); letter-spacing: var(--type-section-tracking); margin: var(--space-7) 0 var(--space-3); }
  h3 { font: var(--type-subsection); letter-spacing: var(--type-subsection-tracking); margin: var(--space-5) 0 var(--space-2); }

  /* A second h2 tier for the 2-3 sections per page that
     carry that page's actual job -- applied deliberately per page (never
     automatically) by adding class="section-lead" to that h2. Larger size
     (--type-section-lead, the previously-unused --text-xl step) plus a
     structurally different opener: a full-content-width hairline rule with
     more space before it than a plain h2 gets, so the "gap between sections
     >= 2x the largest gap inside either section" rule
     (docs/DESIGN_PLAYBOOK.md) is visible, not nominal. */
  h2.section-lead {
    font: var(--type-section-lead);
    letter-spacing: var(--type-section-lead-tracking);
    margin-top: var(--space-8);
  }

  /* Vertical rhythm (design-standards.md 4.5): section spacing opens up at
     tablet width and above; stays tighter on mobile (the --space-6 default
     set on h2 just above). */
  @media (min-width: 768px) {
    h2 { margin-top: var(--space-8); }
    h2.section-lead { margin-top: 5.5rem; }
  }

  /* Progressive enhancement, zero cost where unsupported: avoids
     single-word orphan lines in body copy. */
  p { text-wrap: pretty; }

  main h1.page-title + * { margin-top: var(--space-4); }
  .subtitle { color: inherit; margin: var(--space-4) 0 0; font: var(--type-lede); line-height: var(--leading-normal); }

  /* Links that act as a page's next step. */
  .action-row { display: flex; flex-wrap: wrap; gap: var(--space-3); margin: var(--space-5) 0 0; padding: 0; }
  .action-link {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding: var(--space-2) var(--space-5);
    border: 1.5px solid currentColor;
    border-radius: var(--radius-sm);
    background: none;
    font: var(--weight-medium) var(--text-base)/1.2 var(--font-sans);
    text-decoration: none;
    color: inherit;
    cursor: pointer;
  }
  .action-link:hover { color: inherit; box-shadow: inset 0 0 0 1.5px currentColor; }
  .action-link--primary { background: var(--color-text); border-color: var(--color-text); color: var(--color-bg); }
  .action-link--primary:hover { background: var(--color-accent-dark); border-color: var(--color-accent-dark); color: var(--color-accent-contrast); box-shadow: none; }

  .callout > h2:first-child { margin-top: 0; }
  .opening-verdict { font-weight: var(--weight-bold); }

  /* Two short sections side by side, where one alone leaves half the page
     empty. */
  .two-up { display: grid; gap: 0 var(--space-8); }
  .two-up > * { min-width: 0; }
  @media (min-width: 800px) { .two-up { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

  /* A list of links, ruled like a scoresheet. */
  .link-list { list-style: none; margin: var(--space-3) 0 0; padding: 0; border-top: 2px solid var(--color-text); }
  main .link-list li { max-width: none; margin: 0; border-bottom: 1px solid var(--color-border); }
  .link-list a { display: block; padding: 10px 0; }
  @media (min-width: 720px) { .link-list--columns { columns: 2; column-gap: var(--space-8); } }
  .link-list--columns li { break-inside: avoid; }
  .work-list { list-style: none; margin: var(--space-4) 0 0; padding: 0; border-top: 2px solid var(--color-text); }
  main .work-list li { max-width: none; margin: 0; }
  .work-list a { display: grid; gap: 0 var(--space-6); padding: var(--space-4) 0; border-bottom: 1px solid var(--color-border-strong); color: inherit; text-decoration: none; }
  .work-list b { font: var(--weight-bold) condensed 1.75rem/1.1 var(--font-display); }
  .work-list a:hover b { text-decoration: underline; text-decoration-thickness: 2px; }
  @media (min-width: 720px) { .work-list a { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); align-items: baseline; } }

  /* One column per rating. */
  .rating-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--space-5); margin-top: var(--space-5); }
  .rating-grid > div { border-top: 2px solid currentColor; padding-top: var(--space-3); }
  .rating-grid h3 { font-size: 2rem; margin: 0 0 var(--space-3); }
  .rating-grid p { margin: 0 0 var(--space-3); }
  .rating-grid b { display: block; }
  .home-return { margin: var(--space-4) 0 0; font-weight: var(--weight-medium); }

  .empty-note { color: var(--color-muted); background: var(--color-surface-alt); padding: var(--space-4); }

  .table-hint {
    display: none;
    font-size: var(--text-xs);
    color: var(--color-muted);
    margin: 0 0 var(--space-2);
  }

  .table-scroll {
    /* position: relative so the .sr-only spans inside numeric cells are
       clipped here too. Without it they escape this scroller and give the
       whole page a sideways scrollbar on a phone. */
    position: relative;
    overflow-x: auto;
    border-top: 2px solid var(--color-text);
    border-bottom: 2px solid var(--color-text);
    margin: var(--space-3) 0 var(--space-6);
  }

  table {
    width: 100%;
    min-width: 480px;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  thead th {
    text-align: left;
    vertical-align: bottom;
    padding: var(--space-3) var(--space-3);
    font: var(--type-label);
    white-space: nowrap;
    border-bottom: 1px solid var(--color-text);
  }

  tbody td {
    padding: var(--space-3) var(--space-3);
    border-bottom: var(--border-hairline) solid var(--color-border);
  }
  tbody th { padding: var(--space-3) var(--space-3) var(--space-3) 0; border-bottom: var(--border-hairline) solid var(--color-border); text-align: left; font-weight: var(--weight-bold); white-space: nowrap; }
  thead th:first-child, tbody td:first-child { padding-left: 0; }
  thead th:last-child, tbody td:last-child { padding-right: 0; }

  tbody tr:last-child td, tbody tr:last-child th { border-bottom: none; }
  tbody tr:hover td { background: var(--color-hover); }

  /* Right-aligned numeric columns: tabular-nums keeps digits stacked
     instead of jittering column width row to row. Opt-in via class (not
     nth-child) since column layouts differ per table. */
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }

  tr.result-win td:first-child { box-shadow: inset 3px 0 0 var(--color-win-text); padding-left: var(--space-3); }
  tr.result-loss td:first-child { box-shadow: inset 3px 0 0 var(--color-loss-text); padding-left: var(--space-3); }
  tr.result-draw td:first-child { box-shadow: inset 3px 0 0 var(--color-draw); padding-left: var(--space-3); }

  .delta { font-weight: var(--weight-bold); }
  .delta--pos { color: var(--color-win-text); }
  .delta--neg { color: var(--color-loss-text); }
  .delta--zero { color: var(--color-muted); }

  .badge {
    display: inline-block;
    padding: 0.1em 0.5em;
    border-radius: var(--radius-sm);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
  }
  .badge--win { background: var(--color-win-bg); color: var(--color-win-text); }
  .badge--loss { background: var(--color-loss-bg); color: var(--color-loss-text); }
  .badge--draw { background: var(--color-draw-bg); color: var(--color-draw-text); }

  .summary-line {
    color: var(--color-muted);
    margin: var(--space-2) 0 var(--space-4);
  }

  .lookup-form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: var(--space-4) 0 var(--space-6);
  }

  .lookup-form label {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    font-size: var(--text-sm);
    color: var(--color-muted);
  }

  .lookup-form input,
  .lookup-form select {
    flex: 1 1 240px;
    min-height: 44px;
    font: inherit;
    font-size: var(--text-base);
    padding: var(--space-3) var(--space-4);
    border: var(--border-control) solid var(--color-border-strong);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    transition: border-color var(--motion-duration-fast) var(--motion-ease-standard), box-shadow var(--motion-duration-fast) var(--motion-ease-standard);
  }

  .lookup-form input:hover,
  .lookup-form select:hover { border-color: var(--color-accent); }
  .lookup-form input:focus-visible,
  .lookup-form select:focus-visible {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 var(--focus-ring-width) var(--focus-ring-color);
    outline: none;
  }

  /* Compare Openings tool (site-audit item 11) -- same field shape as
     .lookup-form above (shared select-styling tokens), a 2-up layout since
     this is always exactly two pickers, never a variable-length form. */
  .compare-picker {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: var(--space-4) 0 var(--space-6);
  }
  .compare-picker-field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    font-size: var(--text-sm);
    color: var(--color-muted);
    flex: 1 1 260px;
  }
  .compare-picker-field select {
    min-height: 44px;
    font: inherit;
    font-size: var(--text-base);
    padding: var(--space-3) var(--space-4);
    border: var(--border-control) solid var(--color-border-strong);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    transition: border-color var(--motion-duration-fast) var(--motion-ease-standard), box-shadow var(--motion-duration-fast) var(--motion-ease-standard);
  }
  .compare-picker-field select:hover { border-color: var(--color-accent); }
  .compare-picker-field select:focus-visible {
    border-color: var(--color-accent);
    box-shadow: 0 0 0 var(--focus-ring-width) var(--focus-ring-color);
    outline: none;
  }
  .compare-picker-field select:disabled { opacity: 0.6; cursor: not-allowed; }
  /* Craft-audit item 1: same visual language as .explorer-error below
     (color-loss-text, same size/spacing) -- a real, visible failure state
     for compare-openings.client.js's three previously-silent early-exit
     paths, rather than a dead pair of selects with no feedback. */
  .compare-error { color: var(--color-loss-text); font-size: var(--text-sm); margin: var(--space-2) 0 0; }

  .lookup-form button {
    align-self: flex-end;
    min-height: 48px;
    font: var(--weight-medium) var(--text-base)/1.2 var(--font-sans);
    padding: var(--space-2) var(--space-5);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--color-text);
    color: var(--color-bg);
    cursor: pointer;
  }

  .lookup-form button:hover { background: var(--color-accent-dark); color: var(--color-accent-contrast); }
  .lookup-form button:active { transform: translateY(1px); }

  .status-message {
    border-radius: var(--radius-md);
    padding: var(--space-4) var(--space-5);
    margin: var(--space-3) 0 var(--space-6);
    font-size: var(--text-base);
  }

  .status-message--loading {
    background: var(--color-surface-alt);
    color: var(--color-muted);
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .status-message--loading::before {
    content: "";
    width: 1.1em;
    height: 1.1em;
    border-radius: var(--radius-pill);
    border: var(--border-control) solid var(--color-border);
    border-top-color: var(--color-accent);
    animation: spin 800ms linear infinite;
  }

  .status-message--error {
    background: var(--color-loss-bg);
    color: var(--color-loss-text);
    border: 1px solid var(--color-loss-text);
    font-weight: 600;
  }

  @keyframes spin { to { transform: rotate(360deg); } }

  .move-chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.1em 0.6em;
    border-radius: var(--radius-sm);
    font-family: var(--font-sans);
    font-weight: var(--weight-bold);
    font-size: var(--text-sm);
  }

  .move-chip--white {
    background: var(--color-surface);
    border: 1.5px solid var(--color-text);
    color: var(--color-text);
  }

  .move-chip--black {
    background: var(--color-text);
    border: 1.5px solid var(--color-text);
    color: var(--color-bg);
  }

  /* Rendered as an <svg> with <rect> segments, not a flex row of styled
     spans -- each segment's width is a per-row data value (a live win/draw/
     loss percentage), and html-validate's no-inline-style rule flags any
     style="..." attribute outright. SVG x/width are geometry attributes,
     not the flagged style attribute, so the same visual (a stacked
     percentage bar) is achievable with zero inline styles; see
     src/renderContent.js's wdlBar(). */
  .wdl-bar {
    display: inline-block;
    width: 110px;
    height: 12px;
    border: 1.5px solid var(--color-text);
    background: var(--color-loss);
    vertical-align: middle;
  }

  .wdl-seg--win { fill: var(--color-win); }
  .wdl-seg--draw { fill: var(--color-draw); }
  .wdl-seg--loss { fill: var(--color-loss); }

  /* Widened WDL bar for the one hero table per opening page
     (renderBandsTable's "How it scores at your rating"). Percentages stay
     visible alongside it (.wdl-label below), so color is never the sole
     encoding. */
  .wdl-bar--lg { width: 100%; min-width: 160px; height: 18px; }

  .wdl-label { font-size: var(--text-xs); color: var(--color-muted); }

  /* Confidence-interval disclosure (spec WS-3.3 section 3.2): a point value's
     sibling ± half-width, and the visible "wide interval" note for a row
     whose half-width is large enough to change the reading. Zero new
     tokens -- .ci intentionally reuses --color-muted/--text-xs (the exact
     same role .wdl-label already uses for the same kind of secondary,
     de-emphasized number), since a --color-interval token would only
     duplicate --color-muted under a different name (design-standards.md:
     that's a QA failure, not a style choice). */
  .ci { font-size: var(--text-xs); color: var(--color-muted); }
  .wide-interval-note {
    display: block;
    font-size: var(--text-xs);
    color: var(--color-muted);
    margin-top: var(--space-1);
  }

  .repertoire-intro { color: var(--color-muted); margin: 0 0 var(--space-5); }

  /* Explorer synced board panel (src/renderRepertoireExplorer.js) -- board
     column first / above in source order (mobile-first: this is what a
     360px visitor sees without scrolling past the tree), tree column
     second. Same named-two-column-grid technique as .pack-detail (see that
     rule's own comment) rather than a second, differently-shaped grid
     system -- board spans columns 1-5, tree spans columns 7-12, column 6
     stays empty as the deliberate gutter turn spec'd for this panel (wider
     than the standard --grid-gutter alone). Single column below 1024px,
     same convention as .explorer-layout/.pack-detail. */
  .repertoire-explorer-layout { margin: var(--space-4) 0 var(--space-6); }
  .repertoire-board-col { margin: 0 0 var(--space-5); }
  @media (min-width: 1024px) {
    .repertoire-explorer-layout {
      display: grid;
      grid-template-columns: repeat(12, 1fr);
      gap: var(--grid-gutter);
      align-items: start;
    }
    .repertoire-board-col { grid-column: 1 / 6; margin: 0; }
    .repertoire-tree-col { grid-column: 7 / 13; }
  }
  main .repertoire-explorer-layout { max-width: none; }

  .repertoire-board-panel { position: sticky; top: var(--space-5); }
  /* aspect-ratio reserves the board's box in the server-rendered HTML so
     mounting it causes zero layout shift (CLS <= 0.1) -- the board itself
     never carries a size token of its own (design-standards.md: no new
     board-size token authorised), it is simply a grid child at 100% width. */
  .repertoire-board-mount { width: 100%; aspect-ratio: 1; }
  .repertoire-board-hint { color: var(--color-muted); font-size: var(--text-sm); margin: var(--space-2) 0 0; min-height: 1.2em; }
  /* Below 1024px the board sits above a scrolling tree rather than beside
     it (category convention -- see this file's design-review notes on why
     board-above-list, not a squeezed side-by-side pair, is the right call
     at tablet/phone widths). cm-chessboard sizes itself from its mount's
     own clientWidth, and the board is always square (aspect-ratio: 1), so
     capping WIDTH to --board-sticky-max (a vh value) is what actually caps
     the rendered board's height to that fraction of the viewport -- the
     min() falls back to the column's own width whenever that is already
     narrower, so a short column never gets artificially widened. This is
     what keeps the tree reachable under a sticky board on a short viewport
     (design-standards.md's "primary value object fully visible without
     scrolling at 360x800"). */
  @media (max-width: 1023px) {
    .repertoire-board-mount { width: min(100%, var(--board-sticky-max)); margin: 0 auto; }
  }

  ul.repertoire-tree, ul.repertoire-tree ul {
    list-style: none;
    margin: 0;
    padding-left: var(--space-5);
    border-left: 2px solid var(--color-border);
  }
  ul.repertoire-tree { padding-left: 0; border-left: none; }

  .repertoire-tree li { margin: 0; }

  /* A real <button> (see renderRepertoireNode's own comment) styled to look
     exactly like the div it replaces -- these four declarations are the
     whole cost of that swap; everything below was already true of the div. */
  .rep-node-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    background: none;
    border: 0;
    border-bottom: 1px solid var(--color-border);
    padding: var(--space-3) var(--space-3);
    font: inherit;
    color: inherit;
    text-align: left;
    width: 100%;
    cursor: pointer;
  }
  .rep-node-row:hover { background: var(--color-hover); }
  /* Explorer synced board panel (src/renderRepertoireExplorer.js): selection
     is never carried by color alone (WCAG 1.4.1) -- aria-pressed, this fill,
     AND the 3px accent rule below all co-signal it, plus the board itself. */
  .rep-node-row[aria-pressed="true"] {
    background: var(--color-selected-bg);
    box-shadow: inset 3px 0 0 var(--color-text);
  }
  /* Every ancestor row of the current selection, so the selected line reads
     as a path through the tree rather than one isolated highlighted row. */
  .rep-node-row.rep-node-row--ancestor { background: var(--color-hover); }

  .rep-node-label {
    font-weight: var(--weight-bold);
    color: var(--color-text);
    min-width: 0;
    overflow-wrap: break-word;
  }

  .rep-games { font-size: var(--text-sm); color: var(--color-text); }
  .rep-pct { color: var(--color-muted); }
  .rep-rating { color: var(--color-muted); font-size: var(--text-xs); }

  /* ECO family/volume index pages (Phase 7d). An ECO code is metadata, not
     a call to action -- bordered, not accent-filled (design-standards.md:
     accent is reserved for the one primary action per view). */
  .eco-chip {
    display: inline-block;
    font-size: var(--text-xs);
    font-weight: var(--weight-medium);
    color: inherit;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-sm);
    padding: 1px var(--space-2);
    margin-right: var(--space-2);
    white-space: nowrap;
  }
  .variation-group-label {
    font-weight: var(--weight-bold);
    color: var(--color-text);
    margin: var(--space-3) 0 var(--space-1);
  }
  .eco-index-table td.eco-names span + span::before { content: ", "; }

  .pagination {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    margin: var(--space-6) 0;
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
  }
  .pagination a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    text-decoration: none;
    font-weight: var(--weight-bold);
  }
  .pagination a:hover { background: var(--color-hover); }
  .pagination .pagination-status { color: var(--color-muted); font-size: var(--text-sm); align-self: center; }

  /* The site's own diagrams (src/boardSvg.js) and marks (src/openingMark.js). */
  .opening-mark { display: block; width: 100%; height: auto; overflow: visible; }
  .mk path, .mk circle { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .mk-field { stroke: currentColor; stroke-width: 1.2; stroke-linecap: round; opacity: 0.4; }
  .mk .mk-case { stroke: currentColor; stroke-width: 5.6; }
  .mk circle.mk-case { stroke-width: 2.8; fill: currentColor; }
  .mk .mk-core { stroke: var(--mark-core); stroke-width: 2.8; }
  .mk .mk-line { stroke: currentColor; stroke-width: 4.4; }
  .mk .mk-dot { fill: currentColor; stroke: none; }
  .mk-w .mk-dot { fill: var(--mark-core); }
  .mk--new .mk-case, .mk--new .mk-line { stroke: var(--color-accent-6); }
  .mk--new circle.mk-case, .mk-b.mk--new .mk-dot { fill: var(--color-accent-6); }

  .diagram { display: block; width: 100%; height: auto; }
  .diagram-paper { fill: var(--color-board-light); }
  .diagram-dark { fill: url(#hatch) var(--color-board-dark); }
  .diagram-frame { fill: none; stroke: var(--diagram-ink); stroke-width: 2.5; }
  .diagram-lines path { fill: none; stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; }
  .diagram-lines .mk-w path { stroke: var(--color-accent-5); }
  .diagram-lines .mk-b path { stroke: var(--color-loss-5); }
  .hatch-line { stroke: var(--diagram-ink); stroke-width: 1.6; }

  /* The back cover: everything on the site, one click from any page. */
  .site-footer {
    margin-inline: calc(50% - 50vw);
    padding: var(--space-7) calc(50vw - 50%) var(--space-6);
    background: var(--color-ink-9);
    color: var(--color-ink-0);
    font-size: var(--text-sm);
  }
  .site-footer a { color: inherit; }
  .site-footer a:hover { color: var(--color-paper-white); }
  .site-footer p { max-width: var(--measure); margin: var(--space-3) 0 0; }
  .footer-map { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-6) var(--space-5); margin: 0 0 var(--space-7); }
  .footer-map h2 { font: var(--type-subsection); margin: 0 0 var(--space-2); }
  .footer-map ul { list-style: none; margin: 0; padding: 0; }
  .footer-map a { display: inline-block; padding: 0.3rem 0; text-decoration: none; }
  .footer-map a:hover { text-decoration: underline; }
  .footer-map .footer-map-wide { grid-column: span 2; }
  .footer-map .footer-map-wide ul { columns: 2; column-gap: var(--space-5); }
  .footer-small { color: var(--color-ink-2); font-size: var(--text-xs); }
  .newsletter-signup { margin: 0 0 var(--space-6); border-top: 1px solid var(--color-ink-6); border-bottom: 1px solid var(--color-ink-6); }
  .newsletter-signup summary { cursor: pointer; padding: var(--space-3) 0; min-height: 44px; }
  .newsletter-signup[open] { padding-bottom: var(--space-4); }

  .newsletter-heading { display: inline; font: var(--weight-medium) var(--text-sm)/1.4 var(--font-sans); margin: 0; }
  .site-footer .newsletter-description { margin: 0 0 var(--space-3); }
  .newsletter-embed { display: block; width: 100%; max-width: 480px; height: 320px; border: 0; background: var(--color-paper-white); color: var(--color-ink-6); }
  /* Loading-state only -- dropped automatically once loadEmbed() below
     replaces this element with a plain <iframe class="newsletter-embed">,
     which never carries this second class, so none of this leaks into the
     real widget's own box (no inset padding around the loaded content). */
  .newsletter-embed--loading {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-sm);
    text-align: center;
    padding: var(--space-4);
  }

  .support-links { margin-top: var(--space-3); }

  .disclosure-note { font-size: var(--text-xs); margin: var(--space-3) 0 0; }

  /* Muted-note treatment for an in-<main> aside, sized to match its sibling
     paragraphs' width exactly -- unlike .disclosure-note above (the
     footer's Ko-fi/affiliate disclosure, deliberately narrower/smaller
     print), which was wrongly reused here originally.
     Confound notes (selectionEffectNote() below and
     best-chess-openings-for-beginners.js) render *inside* <main>, right
     next to sibling paragraphs (.subtitle, .repertoire-intro, plain <p>)
     that all get their box width from the "main p" rule below:
     max-width: var(--measure) (68ch). The first attempt at this fix just
     dropped .disclosure-note's own max-width: 60ch and left that "main p"
     rule to size the note instead -- but that still rendered narrower than
     its siblings, because the ch unit is relative to the CURRENT element's
     own font-size, not a shared page-wide value: var(--measure) resolves to a
     real pixel width computed against whatever font-size is in effect on
     the element it's applied to, and this class was still shrinking that
     to --text-xs. Two paragraphs both honoring the identical "68ch" rule
     end up different pixel widths whenever they resolve it at different
     font sizes (confirmed by measurement: 12px text-xs -> 439.875px vs.
     16px body text -> 586.5px on the real rendered openings hub page,
     nowhere near matching). Dropping font-size here too -- keeping ONLY
     the muted color as this note's visual distinction -- makes it resolve
     "main p"'s var(--measure) at the exact same font-size its siblings
     use, which is what actually makes the two widths come out identical
     rather than merely closer. */
  .confound-note {
    color: var(--color-muted);
    margin: var(--space-3) 0 0;
  }

  .legal-links { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); margin: 0 0 var(--space-4); }

  .footer-social {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  .footer-social svg { display: block; }

  .prose { max-width: var(--measure); }
  .prose p { margin: 0 0 var(--space-4); line-height: var(--leading-relaxed); }
  .prose h2 { margin-top: var(--space-6); }
  .prose ul, .prose ol { padding-left: var(--space-5); line-height: var(--leading-relaxed); }
  .prose blockquote {
    border-left: 4px solid var(--color-text);
    padding-left: var(--space-4);
    font-family: var(--font-sans);
    margin: var(--space-5) 0;
  }

  .breadcrumb { font-size: var(--text-sm); color: inherit; margin: var(--space-3) 0 var(--space-4); }
  .breadcrumb a { color: inherit; }
  .breadcrumb ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .breadcrumb li { display: inline; }
  .breadcrumb .breadcrumb-sep { opacity: 0.5; }

  .article-meta {
    font-size: var(--text-sm);
    color: var(--color-muted);
    margin: var(--space-3) 0 var(--space-6);
  }

  .toc {
    border-top: 2px solid var(--color-text);
    border-bottom: 1px solid var(--color-text);
    padding: var(--space-3) 0;
    margin: 0 0 var(--space-6);
    font-size: var(--text-sm);
  }

  .card-grid {
    display: grid;
    gap: var(--space-5);
    margin: var(--space-4) 0 var(--space-6);
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  }

  /* A single-card section (e.g. one CTA card with nothing to sit beside it)
     stays a single explicit column spanning the full content width, instead
     of rendering at auto-fill's ~264px minimum with a large empty track
     beside it in a wide viewport. */
  .card-grid--single { grid-template-columns: 1fr; }
  .card-grid--single .card { max-width: var(--measure); }

  .card {
    position: relative;
    border-top: 2px solid var(--color-text);
    padding: var(--space-3) 0 var(--space-4);
  }
  .card:hover { box-shadow: 0 -2px 0 var(--color-text); }
  .card h3 { margin: 0 0 var(--space-1); }
  .card p { margin: 0; font-size: var(--text-sm); color: var(--color-muted); }
  .card a { text-decoration: none; color: inherit; }
  .card:hover h3 a { text-decoration: underline; }
  .card a::after { content: ""; position: absolute; inset: 0; }
  .card--nav p { margin: 0; }


  /* The four rating-band pickers as one role=group control with 44px
     pill links, replacing four floating cards that carried the same visual
     weight as unrelated nav cards elsewhere on the page. */
  .band-picker {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: var(--space-4) 0 var(--space-6);
  }
  .band-pill {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1.5px solid var(--color-text);
    border-radius: var(--radius-sm);
    color: var(--color-text);
    text-decoration: none;
    font-weight: var(--weight-medium);
    font-size: var(--text-sm);
  }
  .band-pill:hover { background: var(--color-hover); color: var(--color-text); }
  .band-pill-color { font-weight: var(--weight-regular); }
  /* The rating and color showing now on repertoire.html, set by
     repertoire.client.js. */
  .band-pill[aria-current="true"] { background: var(--color-text); color: var(--color-bg); }

  .callout {
    background: var(--color-surface-alt);
    padding: var(--space-4) var(--space-5);
    margin: var(--space-5) 0;
  }

  /* Plain <li class="callout"> list with the browser's default list
     chrome (bullet, indent) stripped -- a static, non-dynamic style, so a
     class rather than the style="..." attribute no-inline-style flags. */
  .callout-list { list-style: none; padding: 0; margin: 0; }

  .stat-row { display: flex; flex-wrap: wrap; gap: var(--space-4); margin: var(--space-4) 0 var(--space-6); }
  .stat { flex: 1 1 140px; border-top: 2px solid var(--color-text); padding: var(--space-3) 0; }
  .stat-value { font-family: var(--font-sans); font-size: var(--text-xl); font-weight: var(--weight-bold); line-height: 1.1; }
  .stat-label { font-size: var(--text-xs); color: var(--color-muted); }

  .source-list { font-size: var(--text-sm); color: var(--color-muted); }

  .board {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(8, 1fr);
    width: min(100%, 420px);
    aspect-ratio: 1 / 1;
    border: 2px solid var(--diagram-ink);
    background: var(--color-board-light);
    overflow: hidden;
    margin: 0;
  }
  .board-sq {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: clamp(18px, 5.2vw, 30px);
    line-height: 1;
    font-family: "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", sans-serif;
    position: relative;
  }
  .board-sq--light { background: var(--color-board-light); }
  .board-sq--dark { background: var(--hatch) var(--color-board-light); }
  /* Rank/file coordinate labels (src/boardSvg.js's renderBoardDiagram) --
     Lichess's own corner-label convention (docs/design/REFERENCE_LIBRARY.md
     entry 3), positioned with no background box needed, same placement the
     interactive board's own cm-chessboard coordinates use (this file's own
     "Coordinate-overprint fix" comment below, ~line 1470). Originally
     colored from the OPPOSITE board-color token (Lichess's own technique),
     but this site's board palette has much lower light/dark square
     separation than Lichess's (~1.7-1.9:1, see --color-board-light/-dark
     above), so that swap put the label at the SAME low ratio against its
     own square -- a real WCAG AA contrast failure against this site's own
     4.5:1 text floor. Fixed with one fixed color (--color-ink-black,
     defined above) instead of the swap -- clears all four
     board-square/theme combinations with real margin (5.04:1 worst case;
     see the design-token test coverage). */
  .board-coord {
    position: absolute;
    font-family: var(--font-sans);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    line-height: 1;
    color: var(--color-ink-black);
    pointer-events: none;
    user-select: none;
  }
  .board-coord--file { left: var(--space-1); bottom: var(--space-1); }
  .board-coord--rank { left: var(--space-1); top: var(--space-1); }
  /* Phase 7c: real Cburnett SVG piece artwork (src/boardSvg.js), replacing
     the old .board-pc--w/--b Unicode-glyph technique everywhere -- the
     drill session board (its last consumer) was migrated too, so those
     two classes are gone from here too; grep found no remaining reference. */
  .board-piece { width: 92%; height: 92%; display: block; }
  figure.board-figure { margin: var(--space-4) 0 var(--space-6); }
  figcaption { font-size: var(--text-sm); color: var(--color-muted); margin-top: var(--space-2); }

  /* Interactive board component (src/boardWidget.js, Phase 7c) -- a
     tokenised theme for cm-chessboard, replacing its own shipped ".default"
     palette entirely (design-standards.md: "do not ship its palette").
     cm-chessboard has no CSS custom properties of its own (verified by
     reading node_modules/cm-chessboard/assets/chessboard.css -- every rule
     is a hardcoded hex scoped by a .default/.green/etc. theme class), so
     this defines a same-shaped theme class of our own, .repertoire-theme,
     wired to our tokens instead. boardWidget.js sets style.cssClass to
     "repertoire-theme" and never loads cm-chessboard's own chessboard.css. */
  .cm-chessboard.repertoire-theme .board .square.white { fill: var(--color-board-light); }
  .cm-chessboard.repertoire-theme .board .square.black { fill: url(#hatch) var(--color-board-dark); }
  /* Coordinate-overprint fix: boardWidget.js used to
     mount with borderType: 'none', which draws the a-h/1-8 coordinate
     labels INSIDE the outer-rank/file squares (cm-chessboard's own inline
     layout, see node_modules/cm-chessboard/src/view/ChessboardView.js
     drawCoordinates()) -- visibly colliding with the pieces standing on
     those squares (confirmed in visual-qa-output/eco-explorer-1440x900.png,
     e.g. the "8"/"1" labels over the corner rooks). borderType: 'frame'
     (now set in boardWidget.js) reserves a dedicated border band OUTSIDE
     the 8x8 grid and draws coordinates there instead -- this is a real
     positioning fix, not a z-order/opacity hack, so it holds regardless of
     which piece occupies the square. In frame mode cm-chessboard emits only
     the base .coordinate class (no .black/.white modifier -- those were an
     inline-mode-only distinction), so a single fill replaces the old
     per-square-color pair. */
  .cm-chessboard.repertoire-theme.border-type-frame .board .border { fill: var(--color-bg); stroke: none; }
  .cm-chessboard.repertoire-theme.border-type-frame .board .border-inner { fill: var(--color-board-light); stroke: var(--color-text); stroke-width: 0.7%; }
  .cm-chessboard.repertoire-theme .coordinates .coordinate { font-size: 7px; cursor: default; fill: var(--color-muted); }
  .cm-chessboard .board.input-enabled .square { cursor: pointer; }
  .cm-chessboard .coordinates, .cm-chessboard .markers-layer, .cm-chessboard .pieces-layer, .cm-chessboard .markers-top-layer { pointer-events: none; }
  /* Mobile drag-vs-scroll fix (2026-08-25 site-audit pass): neither
     cm-chessboard's own VisualMoveInput (node_modules/cm-chessboard/src/
     view/VisualMoveInput.js, real touchstart/touchmove/touchend handlers)
     nor its shipped stylesheet sets touch-action anywhere, so a touch-drag
     starting on the board can be intercepted by the browser's native
     touch-scroll on any page the board sits on that also scrolls (every
     page it appears on does). touch-action:none on the SVG root this class
     lives on (ChessboardView.js's createSvgAndGroups()) disables that
     native gesture recognition inside the board's own bounding box only --
     it cannot affect scrolling anywhere else on the page. Applied
     preventively (this session's tooling has no real touch-device access
     to confirm the drag conflict actually reproduces) since the fix itself
     carries zero downside either way. */
  .cm-chessboard { touch-action: none; }
  /* Shared focus-ring language (:focus-visible above), not cm-chessboard's
     own hardcoded #0066cc default. These two rects (drawn by the
     Accessibility extension's keyboardMoveInput -- see
     node_modules/cm-chessboard/src/extensions/accessibility/Accessibility.js's
     showFocusIndicator()) ship with NO fill/stroke of their own, so leaving
     them unstyled renders as a solid black square (found during Phase 7c's
     own visual QA, not a cosmetic nicety -- an unstyled .keyboard-focus
     rect fully occludes the piece under it). */
  .cm-chessboard-widget:focus-within { outline: var(--border-control) solid var(--color-focus); outline-offset: var(--focus-ring-offset); border-radius: var(--radius-sm); }
  .cm-chessboard .keyboard-focus-indicator .keyboard-focus { fill: none; stroke: var(--color-focus); stroke-width: 3px; pointer-events: none; }
  .cm-chessboard .keyboard-focus-indicator .keyboard-from-square { fill: var(--color-hover); stroke: var(--color-focus); stroke-width: 2px; pointer-events: none; }
  /* Site-audit fix: a plain mouse click/drag move gives the SVG real DOM
     focus as a side effect (tabindex="0" above), which fires the extension's
     own "focus" listener and draws this indicator at its still-default a1
     square (untouched by a click/drag move -- only arrow-key navigation
     ever updates it) rather than wherever the piece actually landed. Rather
     than patch the vendored library's internal focus-tracking state, hide
     the indicator group unless the SVG's own focus is keyboard-triggered
     (:focus-visible is false for a mouse-caused focus in every browser this
     site supports) -- real keyboard users still get the full indicator,
     unchanged, for the whole time they keep focus. */
  .cm-chessboard .keyboard-focus-indicator { visibility: hidden; }
  .cm-chessboard:focus-visible .keyboard-focus-indicator { visibility: visible; }
  .cm-chessboard-accessibility.visually-hidden {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
  }
  .cm-chessboard-accessibility button:disabled,
  .cm-chessboard-accessibility button:disabled:hover { opacity: 0.5; cursor: not-allowed; pointer-events: none; }
  .board-replay-controls { display: flex; gap: var(--space-2); margin: var(--space-3) 0 0; }
  .board-replay-controls button {
    min-height: 44px; min-width: 44px; font: inherit; font-weight: var(--weight-bold);
    padding: var(--space-2) var(--space-3); border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md); background: var(--color-surface); cursor: pointer;
  }
  .board-replay-controls button:hover:not(:disabled) { background: var(--color-hover); }
  .board-replay-controls button:disabled { opacity: 0.45; cursor: not-allowed; }

  /* T3: the interactive ECO explorer (Phase 7e). Board + paste tools in a
     fixed-max-width left column, the search/results panel filling the
     remainder -- same two-column pattern as the drill page's
     .drill-layout, reused rather than inventing a second one
     (design-standards.md: conform at the interaction layer). Single
     column below 1024px. */
  .explorer-layout { margin: var(--space-4) 0 var(--space-6); }
  @media (min-width: 1024px) {
    .explorer-layout {
      display: grid;
      grid-template-columns: minmax(0, 420px) 1fr;
      gap: var(--space-6);
      align-items: start;
    }
  }
  main .explorer-layout, main .explorer-top-families { max-width: none; }

  .explorer-board-mount { min-height: 320px; }
  .explorer-current-line { font-weight: var(--weight-bold); margin: var(--space-3) 0 0; min-height: 1.4em; }
  .explorer-identify-status { color: var(--color-muted); font-size: var(--text-sm); margin: var(--space-1) 0 var(--space-3); min-height: 1.2em; }

  .explorer-paste { border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); margin-top: var(--space-3); }
  .explorer-paste summary { cursor: pointer; font-weight: var(--weight-bold); min-height: 24px; }
  .explorer-paste-inputs { display: flex; flex-direction: column; gap: var(--space-2); margin-top: var(--space-3); }
  .explorer-paste-inputs label { font-size: var(--text-sm); font-weight: var(--weight-bold); }
  .explorer-paste-row { display: flex; gap: var(--space-2); }
  .explorer-paste-inputs input,
  .explorer-paste-inputs textarea {
    font: inherit; padding: var(--space-2) var(--space-3); border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); width: 100%;
  }
  .explorer-paste-inputs input:focus-visible,
  .explorer-paste-inputs textarea:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: var(--focus-ring-offset); }
  .explorer-paste-inputs textarea { resize: vertical; font-size: var(--text-sm); }
  .explorer-paste-row button,
  .explorer-paste-inputs > button {
    min-height: 44px; font: inherit; font-weight: var(--weight-bold); white-space: nowrap;
    padding: var(--space-2) var(--space-4); border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md); background: var(--color-surface); cursor: pointer;
  }
  .explorer-paste-row button:hover,
  .explorer-paste-inputs > button:hover { background: var(--color-hover); }
  .explorer-error { color: var(--color-loss-text); font-size: var(--text-sm); min-height: 1.2em; margin: var(--space-2) 0 0; }

  .explorer-search-panel .lookup-form { margin-bottom: var(--space-2); }
  .explorer-result-count { color: var(--color-muted); font-size: var(--text-sm); min-height: 1.2em; margin: 0 0 var(--space-2); }
  .explorer-result-name {
    font: inherit; font-weight: var(--weight-bold); color: var(--color-accent-dark); background: none;
    border: none; padding: 0; min-height: 24px; cursor: pointer; text-decoration: underline;
  }
  .explorer-result-name:hover { color: var(--color-accent); }
  .explorer-moves-cell { font-size: var(--text-sm); color: var(--color-muted); }
  .explorer-top-families { list-style: none; padding: 0; display: grid; gap: var(--space-2); grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
  .explorer-top-families li { border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-3); }
  .explorer-family-meta { display: block; color: var(--color-muted); font-size: var(--text-xs); margin-top: var(--space-1); }
  .explorer-noscript { border: 1px solid var(--color-border-strong); border-radius: var(--radius-md); padding: var(--space-4); }

  @media (max-width: 640px) {
    .site-header { gap: 0 var(--space-2); padding-top: var(--space-2); }
    .brand { gap: 6px; font-size: 1.1875rem; margin-right: auto; }
    .header-tools { gap: 0; margin-right: -12px; }
    .brand-mark { width: 28px; height: 28px; }
    .site-nav { order: 3; flex-wrap: nowrap; width: auto; min-width: 100%; max-width: 100vw; margin: 0 calc(-1 * var(--gutter)); padding: 0 var(--gutter); gap: 0 var(--space-4); overflow-x: auto; white-space: nowrap; scrollbar-width: none; }
    .site-nav::-webkit-scrollbar { display: none; }
    .band-header-select { padding-inline: 2px; }
    .action-row .action-link { flex: 1 1 auto; justify-content: center; }
    .footer-map .footer-map-wide { grid-column: 1 / -1; }
    .lookup-row input { margin-bottom: var(--space-2); }
    .table-hint:not([hidden]) { display: block; }
    /* These two fit a phone once the margins of error move out of the bar's
       own column, so nobody has to scroll a table sideways to read it. */
    .table-fits .table-hint { display: none; }
    .table-fits table { min-width: 0; }
    .table-fits .wdl-label { display: block; }
    .table-fits .wdl-label .ci { display: none; }
    .table-fits td, .table-fits th { padding-inline: 6px; }
    .table-fits tbody td:first-child { white-space: nowrap; }
    .prose table { min-width: 0; }
    .prose td, .prose th { padding-inline: 6px; }
    .compare-fits table { min-width: 0; }
    .compare-fits .table-hint { display: none; }
    .compare-fits thead th { white-space: normal; }
    .compare-fits thead th + th { text-align: right; }
    .compare-fits .rep-pct { display: block; }
    .wdl-bar { width: 72px; }
    /* Keep the hero table's widened bar filling its cell even on mobile,
       rather than shrinking to the compact 72px default above; same
       specificity, so declaration order (this rule after .wdl-bar) decides. */
    .wdl-bar--lg { width: 100%; min-width: 0; }
    .rep-node-row { padding: var(--space-2) var(--space-3); }
    .lookup-form { flex-direction: column; align-items: stretch; }
    .lookup-form input, .lookup-form select { flex: 1 1 auto; width: 100%; }
    .lookup-form button { align-self: stretch; }
    .lookup-form label { width: 100%; }
    .card-grid { grid-template-columns: 1fr; }
    /* An explicit 2-up grid instead of flex-wrap, so the pill count (8: 4
       bands x 2 colors) ends in one full final row instead of a ragged
       six-full-rows-then-two-then-one shape -- design-standards.md forbids
       a ragged final row in a card/grid layout. */
    .band-picker { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-2); }
    .band-pill { justify-content: center; }
  }

  /* Grid zone classes (design-standards.md: 12/6/4 column grid at
     >=1024/768-1023/<768). Declared here for B2/B5 to apply to the
     two-panel page types (explorer, drill, search, player) -- not
     retrofit onto every page, per that same rule ("do not retrofit a grid
     onto pages that do not need one"). .zone-measure is usable today: a
     drop-in alternative to the ad hoc "main p, main li, ..." selector
     above for any block that needs the reading measure outside <main>. */
  .zone-measure { max-width: var(--measure); }
  .zone-content { max-width: var(--grid-max); margin: 0 auto; }

  /* True viewport-edge bleed, not just a recovery of .page's own padding.
     100vw/calc(50% - 50vw) is measured from the viewport regardless of
     .page's max-width, so this now actually reaches the screen edge
     instead of stopping at .page's own inner padding. html's
     overflow-x: clip (above) contains this element's sub-pixel
     overshoot without constraining the bleed itself. */
  .zone-full-bleed {
    max-width: none;
    width: 100vw;
    margin-left: calc(50% - 50vw);
    margin-right: calc(50% - 50vw);
  }

  /* AdSense in dark mode: this site runs Google
     Auto Ads (renderDocumentHead's adsbygoogle.js script tag, no manually
     placed <ins> units), which inject their own wrapper elements at
     runtime and render their own light-background creative regardless of
     page theme -- ".adsbygoogle" and Google's own ".google-auto-placed"
     wrapper are the two selectors its generated markup uses. On the dark
     ink-9 ground an unstyled ad reads as a broken white rectangle rather
     than a designed panel, so it gets an explicit light well -- literally
     ramp index 1 (var(--color-ink-1)), not the theme's --color-surface-alt
     role (which in dark mode is still dark, ink-7, and would defeat the
     point).

     Craft-audit item 8 verification (real live site, real Chromium, three
     separate pages, 2026-08-27): this rule DOES apply correctly on the real
     deployed site -- toggling dark mode and reading the live ins.
     adsbygoogle element's computed style confirmed background/border-
     radius/padding all match this rule's declared values, exactly as
     intended. What could NOT be confirmed: every real ins.adsbygoogle
     checked across the homepage, opening-report.html, guides.html, and
     italian-game-variations.html carried data-ad-status="unfilled" (0x0,
     no creative) -- Auto Ads is not currently filling any slot on this
     site for this check to see a real rendered creative against. Real
     measured Cumulative Layout Shift on the homepage was 0 in this same
     check, which is the direct, honest consequence of nothing rendering
     yet, not evidence the eventual real creative will be shift-free. No
     space-reservation CSS was added for this reason: there is no observed
     shift to fix, and reserving space for an ad slot that may render at
     an unknown future size risks its own, different layout problem
     (a permanent gap when no ad fills) without a real creative to size it
     against. Re-run this same check once Auto Ads is confirmed filling on
     this site (.adsbygoogle[data-ad-status] will read "filled") --
     re-measure CLS at that point and add reservation then if it is real. */
  [data-theme="dark"] .adsbygoogle,
  [data-theme="dark"] .google-auto-placed {
    background: var(--color-ink-1);
    border-radius: var(--radius-md);
    padding: var(--space-2);
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) .adsbygoogle,
    :root:not([data-theme="light"]) .google-auto-placed {
      background: var(--color-ink-1);
      border-radius: var(--radius-md);
      padding: var(--space-2);
    }
  }

  /* ---------------------------------------------------------------------
     Repertoire Pack sales pages (monetization-layer spec, section 1.6/1.8).
     Every value below is an existing token -- no new custom property is
     introduced (spec 1.8: "NO NEW TOKENS unless a genuinely new role
     appears"). The layout is a data-table-first sales page (spec 2.8), not
     the centered-hero-plus-feature-cards template design-standards.md bans,
     so it gets its own small block here rather than reusing .card-grid. */

  /* Detail page: mobile-first single column (board/price/CTA sidebar shown
     first, per spec 1.6.2's "board first" mobile rule), two 12-col-grid
     panels (content 1-7, sidebar 8-12, sticky) from 1024px up. Achieved with
     named grid areas rather than DOM reordering, so the substantive
     contents table stays first in source/reading order for assistive tech
     and crawlers while sighted mobile users still see the board/CTA first. */
  .pack-detail {
    display: grid;
    gap: var(--space-4);
    grid-template-areas: "sidebar" "content";
    margin: var(--space-3) 0 var(--space-6);
  }
  .pack-detail-content { grid-area: content; }
  .pack-detail-sidebar {
    grid-area: sidebar;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--space-4);
    box-shadow: var(--shadow-sm);
  }
  @media (min-width: 1024px) {
    .pack-detail {
      grid-template-columns: repeat(12, 1fr);
      grid-template-areas: "content content content content content content content sidebar sidebar sidebar sidebar sidebar";
      gap: var(--grid-gutter);
      align-items: start;
      margin-top: var(--space-5);
    }
    .pack-detail-sidebar { position: sticky; top: var(--space-4); padding: var(--space-5); }
  }

  .pack-sidebar-board { margin: 0 auto var(--space-3); }
  /* Below 1024px the board is a supporting identity image, not the reading
     surface the repertoire explorer's own board is -- capped narrower so
     it (spec 1.6.2's "primary value object") actually clears the fold at
     360x800 alongside the header nav above it, instead of the 352px
     default (sized for the explorer's move-by-move board) pushing it
     ~95px past a 360x800 viewport's own bottom edge. */
  @media (max-width: 1023px) {
    .pack-sidebar-board .board, .pack-feature-board .board { width: 190px; }
  }
  /* The letters and numbers around a board this small land on the pieces. */
  .pack-sidebar-board .board-coord, .pack-feature-board .board-coord { display: none; }
  .pack-price {
    font-family: var(--font-display);
    font-weight: var(--weight-bold);
    font-size: var(--text-xl);
    color: var(--color-text);
    margin: 0 0 var(--space-2);
  }
  .pack-line-count { color: var(--color-muted); font-size: var(--text-sm); margin: 0 0 var(--space-4); }

  /* The one accent-filled action on this page (design-standards.md
     hierarchy rule) -- same visual recipe as .lookup-form button's primary
     submit above, reused rather than re-invented. */
  .pack-feature .pack-cta { max-width: 320px; }
  .pack-cta {
    display: inline-flex;
    width: 100%;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: var(--space-3) var(--space-5);
    border: none;
    border-radius: var(--radius-md);
    background: var(--color-text);
    color: var(--color-bg);
    font: inherit;
    font-weight: var(--weight-bold);
    font-size: var(--text-base);
    text-decoration: none;
    text-align: center;
    cursor: pointer;
    transition: background-color 120ms ease, transform 120ms ease;
  }
  .pack-cta:hover { background: var(--color-accent-dark); color: var(--color-accent-contrast); }
  .pack-cta:active { transform: translateY(1px); }

  /* Not listed for sale yet (STORE still carries a sentinel not-yet-real
     url) -- an honest inert state, never a broken link and never
     accent-filled (an inert control must not borrow the one accent
     action's own visual weight). See render.js's isPlaceholderStoreUrl(). */
  .pack-cta--pending {
    display: block;
    width: 100%;
    background: none;
    border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    padding: var(--space-3) var(--space-5);
    color: var(--color-muted);
    font-size: var(--text-sm);
    text-align: center;
  }

  .pack-file-list { list-style: none; padding: 0; margin: var(--space-4) 0; font-size: var(--text-sm); }
  .pack-file-list li { padding: var(--space-1) 0; border-bottom: 1px solid var(--color-border); }
  .pack-file-list li:last-child { border-bottom: none; }
  .pack-file-name { font-weight: var(--weight-bold); color: var(--color-text); }
  .pack-file-desc { color: var(--color-muted); display: block; }
  .pack-sample-link { display: inline-block; margin-top: var(--space-3); font-size: var(--text-sm); }
  .pack-meta-note { color: var(--color-muted); font-size: var(--text-xs); margin-top: var(--space-4); }

  /* Contents table rows -- native <details>/<summary> disclosure (same
     progressive-enhancement element already used by the ECO explorer's
     "Identify a position" panel), never a second bespoke JS interaction.
     No transition/animation on open -- the simplest way to genuinely honor
     prefers-reduced-motion (spec 1.8/WCAG 2.2 SC 2.3.3) is to have no
     motion to disable. */
  .pack-contents-table { list-style: none; padding: 0; margin: var(--space-4) 0; }
  .pack-row {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    margin-bottom: var(--space-2);
    background: var(--color-surface);
  }
  .pack-row-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    cursor: pointer;
    list-style: none;
  }
  .pack-row-summary::-webkit-details-marker { display: none; }
  .pack-row-summary:hover { background: var(--color-hover); }
  .pack-row-summary:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: var(--focus-ring-offset);
  }
  .pack-row-arrow { color: var(--color-muted); }
  .pack-row[open] .pack-row-arrow { transform: rotate(90deg); }
  .pack-row-freq { color: var(--color-muted); font-size: var(--text-xs); }
  .pack-row-score { color: var(--color-accent-dark); font-weight: var(--weight-bold); font-size: var(--text-sm); }
  .pack-row-ci { color: var(--color-muted); font-size: var(--text-xs); }
  .pack-row-transposition-note { display: block; color: var(--color-muted); font-size: var(--text-xs); font-style: italic; }
  .pack-row-distribution {
    padding: var(--space-3) var(--space-4) var(--space-4);
    border-top: 1px solid var(--color-border);
  }
  .pack-row-distribution table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  .pack-row-distribution th, .pack-row-distribution td { text-align: left; padding: var(--space-1) var(--space-2); }
  .pack-row-distribution td.num, .pack-row-distribution th.num { text-align: right; }
  .pack-show-all {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1.5px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    font-weight: var(--weight-bold);
    background: none;
    cursor: pointer;
    color: var(--color-text);
    font: inherit;
  }
  .pack-show-all:hover { background: var(--color-hover); }

  /* Free guarantee / non-influence statements (spec 1.6.1/1.6.6) -- a
     hairline separator, never a card or filled background (spec: "no card,
     no background fill"). */
  .pack-statement {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-4);
    margin: var(--space-6) 0;
  }
  .pack-statement h2 { margin-top: 0; }
  .pack-statement p { max-width: var(--measure); }
  .pack-statement a { color: var(--color-accent-dark); font-weight: var(--weight-bold); }

  /* The before/after pitch statement sits directly under the page subtitle,
     not after a pack list like the other two -- no hairline needed there,
     it would just double up against the subtitle's own visual break. */
  .pack-statement--pitch { border-top: none; padding-top: 0; margin-top: 0; }

  /* Leak-report upsell block (spec 1.6.1) -- shares the .pack-statement
     hairline treatment; the CTA here is a plain accent-colored text link,
     never accent-filled (the page's one accent-filled action stays the
     leak report's own "Drill your leaks"). */
  .pack-upsell a.pack-upsell-link { color: var(--color-accent-dark); font-weight: var(--weight-bold); }

  /* Packs index page: asymmetric by construction (spec 1.6.4) -- the
     feature pack is a full-width block with its own accent CTA, the other
     pack(s) are a plain hairline-bordered row with a text link. Never two
     identical cards. */
  .pack-feature {
    display: grid;
    gap: var(--space-5);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--space-5);
    margin: var(--space-4) 0 var(--space-5);
    box-shadow: var(--shadow-sm);
  }
  @media (min-width: 768px) {
    .pack-feature { grid-template-columns: minmax(0, 240px) 1fr; align-items: center; }
  }
  .pack-feature-board { margin: 0 auto; }
  .pack-feature h2 { margin-top: 0; }

  /* Real on-page preview (packs index) -- same chip/score visual language
     as .pack-row-summary on the detail page (src/renderPackPages.js's
     previewRowHtml()), so a visitor who clicks through recognizes it as the
     same real data rather than a different invented component. */
  .pack-preview { margin: var(--space-4) 0; }
  .pack-preview-label { color: var(--color-muted); font-size: var(--text-xs); margin: 0 0 var(--space-2); }
  .pack-preview-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  .pack-preview-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }

  .pack-quiet-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    border-top: 1px solid var(--color-border);
    padding: var(--space-4) 0;
  }
  .pack-quiet-row a { font-weight: var(--weight-bold); }
  .pack-quiet-main { display: flex; flex-direction: column; gap: var(--space-2); }
  .pack-quiet-title { font-weight: var(--weight-bold); }
  .pack-quiet-main .pack-preview { margin: 0; }
  .pack-quiet-main .pack-preview-label { display: none; }
  .pack-sample-link--compact { margin-top: 0; }
  /* A quiet row's own direct buy link (packCtaHtml(pack, true) in
     src/renderPackPages.js) -- sits next to "See what's in it", same
     never-accent-filled text-link treatment renderLeakReportUpsell()
     already uses for its own secondary CTA, so the page still has exactly
     one accent-FILLED action (spec 1.6.4) even once more than one pack
     has a real store url. */
  .pack-quiet-actions { display: flex; align-items: center; gap: var(--space-4); }
  .pack-cta--compact {
    display: inline;
    width: auto;
    min-height: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    background: none;
    color: var(--color-accent-dark);
  }
  .pack-cta--compact:hover { background: none; color: var(--color-accent); }
  .pack-cta--compact:active { transform: none; }

  /* Global honor of the OS-level reduced-motion preference (WCAG 2.2 SC
     2.3.3), site-wide -- this was the one real gap this file's
     component-level transitions left open (theme toggle, nav links, form
     inputs/buttons, band-header-select, pack rows, etc. each declare their
     own hover/focus transition above, but none of them checked the media
     feature). The cm-chessboard piece-movement case is NOT covered here on
     purpose: it's not a CSS transition at all, and is already gated at the
     JS level in src/boardWidget.js's prefersReducedMotion() (sets
     animationDuration to 0, calls board.setPosition() with animate=false)
     -- duplicating that control here would do nothing. renderDrill.js's
     .drill-feedback already had its own scoped override; this block
     subsumes it going forward but that file's own rule is left alone
     (redundant, not wrong). !important is deliberate: every rule above
     this point declares transition/animation directly on its own selector
     (higher specificity than the universal selector below), and per-page
     extraCss blocks (e.g. renderOpeningReport.js's .fetch-cancel) load
     after SITE_CSS in the cascade -- without !important those would win
     over a plain override here. Near-zero duration rather than the literal
     'none' value so any future transitionend-driven behavior degrades
     gracefully instead of silently never firing (no code currently
     listens for it). */
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      transition-duration: 0.01ms !important;
      transition-delay: 0ms !important;
      animation-duration: 0.01ms !important;
      animation-delay: 0ms !important;
      animation-iteration-count: 1 !important;
      scroll-behavior: auto !important;
    }
  }
`;

/**
 * Strips CSS block comments from a CSS string. SITE_CSS's own comments
 * above explain non-obvious token/layout decisions for a future builder
 * reading SOURCE -- real engineering value that has nothing to do with a
 * site visitor, and no reason to pay bytes on every one of 125 pages (or,
 * worse, put engineering shorthand meant for internal readers straight into
 * View Source). Deliberately a plain global block-comment strip, not a real
 * CSS parser: checked by hand that SITE_CSS contains no content:/url()
 * value with a literal comment-delimiter sequence inside it, and no
 * comment a rule depends on being present -- safe for this specific input,
 * not a general-purpose CSS minifier.
 * @param {string} css
 * @returns {string}
 */
function stripCssComments(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // A removed comment that occupied one or more whole lines leaves behind
    // a now-empty (or whitespace-only) line where it used to be -- drop
    // those rather than shipping them: harmless for CSS itself, but this
    // project's own whole-page whitespace-hygiene check (see
    // test/renderPackPages.test.js's NO_BLANK_LINE) flags two consecutive
    // blank/whitespace-only lines anywhere in a rendered page, and the
    // <style> block is part of that same page.
    .split('\n')
    .filter((line) => line.trim() !== '')
    .join('\n');
}

// The SHIPPED value -- comment-free -- used everywhere SITE_CSS actually
// reaches a visitor: written once to dist/site.css (src/buildStatic.js) and
// linked by every page's <link rel="stylesheet"> in renderDocumentHead()
// below, plus served at the same path by the local dev server
// (src/server.js's own /site.css route), AND (via bundleBrowserEntry()'s
// own post-bundle strip in src/buildStatic.js) every client-side JS bundle
// that require()s this whole module. The raw, commented SITE_CSS binding
// above stays SOURCE-only and is never itself exported or referenced past
// this line, so there is exactly one place the comment text can leak from
// (a bundler copying this module's source wholesale), not two.
//
// Craft-audit item 6 (external stylesheet, not inlined per page): SITE_CSS
// used to ship as an 86,266-byte <style> block duplicated byte-for-byte
// inside all 125 pages (~10.5 MB of duplicated payload site-wide, none of
// it cacheable across a navigation since a <style> block lives inside its
// own document). It is now written ONCE to dist/site.css and every page
// merely links it, so a repeat visitor's second, third, ... page view pays
// zero bytes for it (a normal browser HTTP cache on a static asset), at the
// real cost of one extra render-blocking request on a page's FIRST load
// this build does not currently mitigate with a critical-CSS inline subset
// (a legitimate, disclosed follow-up, not attempted here -- see this
// change's own commit message for the measured trade-off).
//
// This deliberately does NOT preserve the site's file:// invariant for
// VISUAL STYLING specifically: `/site.css` is a root-relative href (same
// convention already used two lines above by /favicon.svg,
// and /apple-touch-icon.png -- both already failed to resolve under a raw file:// open before this change,
// for the same reason), which does not resolve when a built page is opened
// directly as a file:// URL rather than served from the site root -- a
// visitor opening dist/index.html locally (see README's own file://
// walkthrough) would see the page unstyled. The file:// invariant this
// project's tests actually enforce (test/buildStatic.test.js, "runs with no
// global require/module/exports") is about the JS bundles staying
// self-contained with zero runtime fetch() calls -- that invariant is
// untouched by this change, since a <link rel="stylesheet"> is a normal
// browser-resolved asset reference, not a script-driven fetch.
const SITE_CSS_FILE = 'site.css';
const SITE_CSS_SHIPPED = stripCssComments(SITE_CSS);

// Default social-share image (1200x630, per Open Graph's recommended size).
// Generated locally by scripts/build-og-image.js and committed to
// assets/og-default.png / copied into dist/ -- a separate build step, not
// this file's job. Hardcoded as an absolute URL here rather than built from
// site.js's SITE_ORIGIN because render.js has no CommonJS module loading
// available to it at all (see this file's header comment); same reasoning as
// the KOFI_URL constant below already being a hardcoded absolute URL.
const OG_DEFAULT_IMAGE = 'https://repertoire-builder.com/og-default.png';

// Copied by value from DESIGN_TOKENS/THEME_ROLES' light/dark --color-bg
// (ink-0 / ink-9) -- a <meta name="theme-color"> can't reference a CSS
// custom property, same reasoning /favicon.svg's own colors below are
// hardcoded rather than themed.
const THEME_COLOR_LIGHT = '#FFE04D';
const THEME_COLOR_DARK = '#141310';

// Pre-paint script: applies a stored theme choice, and marks the document
// as JS-capable, before the <style> block below is parsed -- so there is no
// flash of the wrong theme, and the theme toggle (display:none by default;
// see .js .theme-toggle in SITE_CSS) only ever appears once JS has actually
// run. Wrapped in try/catch for private-mode storage failures. Same
// localStorage key/values/attribute/hook as lol-practice-system's shell.js
// (design-standards.md: conform at the interaction layer) -- the one
// deliberate difference is this asset defaults LIGHT (no stored value AND
// no OS dark preference leaves <html> with no data-theme attribute, which
// is what SITE_CSS's plain :root values -- already the light role
// assignment -- fall through to; see SITE_CSS's own comment above for why).
const THEME_PREPAINT_SCRIPT = `<script>
(function () {
  try {
    var stored = localStorage.getItem('theme');
    if (stored === 'light' || stored === 'dark') {
      document.documentElement.setAttribute('data-theme', stored);
    }
    document.documentElement.classList.add('js');
  } catch (e) {}
})();
</script>`;

// Theme toggle behavior: reads the EFFECTIVE theme (an explicit
// data-theme attribute, else the OS preference) rather than assuming light,
// since this asset's default honors prefers-color-scheme -- a dark-OS
// visitor's first click must go to light, not dark again. Persists the
// explicit choice, which then always wins over the OS (see SITE_CSS's
// :not([data-theme="light"]) media-query guard). Inline, appended once by
// renderFooter() below (every page calls it), so a single script node
// exists no matter how many boards/other scripts a given page also loads.
const THEME_TOGGLE_SCRIPT = `<script>
(function () {
  // On a phone the menu is one row that scrolls: start it at the current page.
  var here = document.querySelector('.site-nav [aria-current]');
  if (here) here.parentNode.scrollLeft = here.offsetLeft - here.parentNode.offsetLeft - 48;
  // "Scroll to see more" only where there is more.
  document.querySelectorAll('.table-hint').forEach(function (hint) {
    var box = hint.nextElementSibling;
    if (box && box.clientWidth > 0 && box.scrollWidth <= box.clientWidth + 1) hint.hidden = true;
  });
  var btn = document.querySelector('[data-theme-toggle]');
  if (!btn) return;
  function effectiveTheme() {
    return document.documentElement.dataset.theme
      || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
  function label(theme) {
    btn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  }
  label(effectiveTheme());
  btn.addEventListener('click', function () {
    var next = effectiveTheme() === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
    label(next);
  });
})();
</script>`;

/**
 * @param {string|{title:string, description?:string, canonical?:string,
 *   ogType?:'website'|'article', jsonLd?:string, noindex?:boolean,
 *   extraCss?:string, ogImage?:string}} arg
 *   Back-compat: a plain string is treated exactly as before (just a
 *   <title>). An object form additionally emits a meta description and a
 *   canonical link when given. OpenGraph/Twitter tags are ALWAYS emitted
 *   (title/type/site_name/image unconditionally; description/url only when
 *   given) -- every page gets a usable social-share card, even ones with no
 *   canonical or description yet. `jsonLd` (a pre-serialized <script type=
 *   "application/ld+json"> block or blocks) is phase-3 scope; content pages
 *   in this build pass no jsonLd, so nothing changes for them yet. `extraCss`
 *   emits a page-specific <style> block after the shared SITE_CSS
 *   `<link rel="stylesheet">` (see SITE_CSS_FILE's own comment above for why
 *   that shared CSS is now a link, not an inline block) -- only the drill
 *   page (src/renderDrill.js) passes it, so every other page's output is
 *   unaffected. `ogImage` overrides the sitewide
 *   OG_DEFAULT_IMAGE with a page-specific absolute image URL (only the
 *   Repertoire Pack pages pass this today -- src/renderPackPages.js -- every
 *   other page keeps the shared default unchanged).
 * @returns {string} a full <head>...</head> block shared by every page.
 */
function renderDocumentHead(arg) {
  const opts = typeof arg === 'string' ? { title: arg } : (arg || {});
  const { title, description, canonical, ogType = 'website', jsonLd, noindex, extraCss, feedUrl, ogImage } = opts;

  const metaDescription = description
    ? `\n  <meta name="description" content="${escapeHtml(description)}">`
    : '';
  const canonicalLink = canonical
    ? `\n  <link rel="canonical" href="${escapeHtml(canonical)}">`
    : '';
  const robotsMeta = noindex ? '\n  <meta name="robots" content="noindex">' : '\n  <meta name="robots" content="max-image-preview:large">';
  const og = `\n  <meta property="og:title" content="${escapeHtml(title)}">` +
    (description ? `\n  <meta property="og:description" content="${escapeHtml(description)}">` : '') +
    (canonical ? `\n  <meta property="og:url" content="${escapeHtml(canonical)}">` : '') +
    `\n  <meta property="og:type" content="${escapeHtml(ogType)}">` +
    `\n  <meta property="og:site_name" content="Repertoire Builder">` +
    `\n  <meta property="og:image" content="${escapeHtml(ogImage || OG_DEFAULT_IMAGE)}">` +
    `\n  <meta property="og:image:width" content="1200">` +
    `\n  <meta property="og:image:height" content="630">` +
    `\n  <meta name="twitter:card" content="summary_large_image">`;
  const jsonLdBlock = jsonLd ? `\n  ${jsonLd}` : '';
  const extraStyleBlock = extraCss ? `\n  <style>${extraCss}</style>` : '';
  // RSS discovery link: only emitted on pages that pass feedUrl explicitly
  // (the home page -- see buildStatic.js) rather than every single page,
  // since every page already links "RSS feed" visibly in the shared footer
  // below.
  const feedLink = feedUrl
    ? `\n  <link rel="alternate" type="application/rss+xml" title="Repertoire Builder: new opening guides and articles" href="${escapeHtml(feedUrl)}">`
    : '';

  return `<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'none'">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="${THEME_COLOR_LIGHT}" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="${THEME_COLOR_DARK}" media="(prefers-color-scheme: dark)">
  <title>${displayNameText(title)}</title>${metaDescription}${canonicalLink}${robotsMeta}${og}${feedLink}
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  ${THEME_PREPAINT_SCRIPT}
  <link rel="stylesheet" href="/${SITE_CSS_FILE}">${extraStyleBlock}${jsonLdBlock}
  <script data-goatcounter="https://dylangerrrr.goatcounter.com/count" data-goatcounter-settings='{"allow_query":["utm_source","utm_medium","utm_campaign","utm_content","utm_term","ref"]}' async src="https://gc.zgo.at/count.js"></script>
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9767914878112531" crossorigin="anonymous"></script>
</head>`;
}

// The wordmark's sign: a knight's move, drawn the way every opening mark on
// the site is drawn. assets/favicon.svg is the same path.
const BRAND_MARK_SVG = '<svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 0h40v40H0z"/><path d="M13 31V16q0-5 5-5h9" fill="none" stroke="var(--sheet-canary)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="28" cy="11" r="5" fill="var(--sheet-canary)"/></svg>';


// Fixed nav order for every page that has more than the original two links.
// renderHeader() below renders only the keys actually PRESENT in the `nav`
// object it's given, in this order -- so server.js's existing 2-key nav
// (player/openings) renders identically to before, while the static build
// can pass additional keys as those pages come online without editing
// server.js at all.
//
// Site-audit backlog item 1 (2026-08-26): collapsed
// from 9 top-level items (Repertoire builder, Repertoire explorer, Packs,
// Openings, ECO index, Opening drill, Guides, FAQ, Opening report) down to
// these 5. 'openings' (labeled "Openings") absorbs Repertoire explorer,
// ECO index, and Compare Openings (PR #82, which shipped after the
// original 9-item nav and was deliberately left out of it pending this
// restructure) -- all three are real content-browsing surfaces, not
// separate destinations, so they're one nav item that lands on the
// openings.html hub, which itself now links out to each (see
// src/renderOpenings.js).
// 'player' keeps its own key (unchanged from before) but is now labeled
// "My games" for top billing, per the task's own wording -- it is the
// site's single most useful personalized surface, not an equal peer of
// the ECO index it used to sit next to.
//
// 'builder' and 'faq' are deliberately NOT in this list -- dropping them
// from NAV_ORDER would silently orphan their pages (repertoire-builder.html
// had no OTHER inbound link anywhere on the site), so this task also adds a
// homepage CTA for the builder tool (buildStatic.js's indexPage(), "Build
// your own repertoire" card) and moves the FAQ link into the footer's
// legal-links row (renderFooter() below), the same "reachable from every
// page, just not the top nav" treatment this site already gives Privacy/
// About/Contact/Methodology.
const NAV_ORDER = ['openings', 'tiers', 'daily', 'drill', 'player', 'guides', 'packs'];
const NAV_LABELS = {
  // Kept (unused by NAV_ORDER above, but still real page destinations other
  // code links to directly): builder, repertoire, eco, faq. Not deleted --
  // see the site-audit item 1 comment above for where each is still reachable.
  builder: 'Repertoire builder',
  repertoire: 'Repertoire explorer',
  packs: 'Packs',
  openings: 'Openings',
  tiers: 'Tier list',
  daily: 'Daily five',
  eco: 'Chess Opening Encyclopedia',
  // Relabeled from "Italian Game Drill" -- WS-1's Drill Engine v2 (spec
  // section 3.3) generalizes this from one hardcoded opening to any
  // opening in the band data, so the nav label no longer needs the
  // "rename back once it generalizes" caveat this used to carry.
  drill: 'Practice',
  guides: 'Guides',
  faq: 'FAQ',
  // Relabeled "Opening report" -> "My report" per site-audit item 1: top
  // billing now that it shares the nav with only 4 siblings instead of 8.
  player: 'My games',
};

// WS-1 spec section 3.4 (task W4, band persistence). The four rating bands
// this SITE-WIDE header control offers -- MUST match processRepertoire.js's
// RATING_BANDS keys (the bands the site's data actually covers) and
// src/browser/bandState.client.js's BANDS enum minus its 'u1200'/
// '1200-1400' entries. Duplicated here as a plain literal, not a require(),
// because render.js is deliberately a leaf module with zero requires (see
// this file's own top-of-file comment -- it's bundled into the browser via
// playerLookup.client.js, so pulling in a Node module here would break that
// bundle); test/render.test.js asserts this list stays in sync with both of
// those other two sources so drift is still caught by CI.
//
// Scope boundary (spec 3.4, stated plainly there): the WS-1 directive also
// asks for a below-1400 band. That is NOT buildable yet -- the Opening
// Explorer API has no sub-1400 ratings bucket to crawl, and
// processRepertoire.js's RATING_BANDS has no such keys either (only
// src/ingest/gameFilter.js's dump-pipeline BANDS does, and that pipeline
// hasn't produced a dataset). Note this reads as a mild disagreement with
// bandState.client.js's own header comment, which describes a *future*
// header control exposing the full 6-band enum -- that comment predates
// this spec's explicit scope boundary and is superseded by it here, per
// Non-Negotiable 4 ("locked content that pretends to exist" is forbidden:
// shipping an empty sub-1400 option would be exactly that).
const HEADER_BAND_OPTIONS = ['1400-1600', '1600-1800', '1800-2000', '2000+'];

// Matches src/browser/bandState.client.js's DEFAULT_STATE.band -- the
// option this control pre-selects server-side (a static build has no way
// to know a returning visitor's saved band before their own JS runs;
// src/browser/bandHeaderControl.client.js re-syncs the <select> to their
// actual saved state on load, same "server default, client corrects"
// pattern src/browser/repertoire.client.js already uses).
const HEADER_BAND_DEFAULT = '1600-1800';

// Which `active` pages get the band control: every page WS-1 (or its
// WS-3.2 predecessor) shows band-dependent numbers on. 'builder'/'player'/
// 'drill' are currently placeholders (W1a/W2/W3, not yet real) but already
// pass these exact `active` values (see src/renderRepertoireBuilder.js,
// src/renderOpeningReport.js, src/renderDrillHub.js/renderDrill.js) --
// this set doesn't need to change again when those land for real, keeping
// W4 file-disjoint from that follow-on work. 'repertoire' is the existing
// WS-3.2 page, which already has its own richer in-page band+color picker
// (buildStatic.js's renderBandPicker) -- this header control is an
// additional, smaller, always-visible affordance, not a replacement; both
// read/write the same src/browser/bandState.client.js state and stay in
// sync via its onBandStateChange() subscription. 'home' added by the
// craft-audit fix (item 2): the homepage's ranked opening cards and hero
// demo both show band-dependent numbers (previously hardcoded to
// 1600-1800 with no control at all, a real gap against this set's own
// stated criterion) -- src/browser/homeDemo.client.js reads/writes the
// same shared band state as every other page here.
// The homepage, the ranking and the tier list have their own rating switch.
const BAND_CONTROL_PAGES = new Set(['builder', 'player', 'drill', 'repertoire', 'compare']);

// Site-audit item 1's nav collapse (2026-08-26) folded
// 'repertoire'/'eco'/'compare' into the single 'openings' ("Explore") nav
// item, but those three pages' OWN `active` value must stay unaliased for
// BAND_CONTROL_PAGES above -- 'compare'/'repertoire' show the band control,
// 'eco' deliberately never has (ECO browsing isn't band-filtered), and
// aliasing at the BAND_CONTROL_PAGES check too would silently turn the band
// control on for eco-openings.html/eco-explorer.html, which never had it.
// This map exists ONLY for nav-highlighting (which link gets aria-current),
// applied below, never for the band-control check above.
const NAV_HIGHLIGHT_ALIAS = { repertoire: 'openings', eco: 'openings', compare: 'openings' };

/**
 * The <select> markup for the site-wide band-persistence control (WS-1
 * spec 3.4). Server-rendered with HEADER_BAND_DEFAULT selected;
 * src/browser/bandHeaderControl.client.js re-syncs it to the visitor's
 * actual saved band (fragment > localStorage > default) once its bundle
 * loads. Band-only (not pool/color) -- see that file's own header comment
 * for why.
 */
function renderBandHeaderControl() {
  const options = HEADER_BAND_OPTIONS
    .map((band) => `<option value="${escapeHtml(band)}"${band === HEADER_BAND_DEFAULT ? ' selected' : ''}>${escapeHtml(band)}</option>`)
    .join('');
  // Leading "\n      " is deliberate: the caller (renderHeader() below)
  // concatenates this directly onto the end of the brand <a>'s line rather
  // than giving it its own template-literal line, so an ABSENT control (the
  // empty string this function's caller substitutes when
  // BAND_CONTROL_PAGES doesn't include the current page) leaves no
  // whitespace-only line behind -- same "no blank line for an omitted
  // optional field" technique renderFooter()'s legalRow already uses (see
  // that function's own comment for the html-validate rule this avoids).
  return `
      <div class="band-header-control">
        <label class="sr-only" for="site-band-select">Rating band</label>
        <select id="site-band-select" class="band-header-select" data-band-header-control aria-label="Rating band, remembered for your next visit">${options}</select>
      </div>`;
}

/**
 * Normalizes an internal href to a root-relative absolute path (leading
 * '/') at the point it's actually rendered into an <a href>. Every nav/
 * legal-link filename constant this site builds (STATIC_NAV/LEGAL_LINKS in
 * buildStatic.js, and their per-page-type siblings CONTENT_LEGAL_LINKS/
 * ECO_LEGAL_LINKS/ECO_EXPLORER_LEGAL_LINKS) is a bare, page-relative
 * filename with no leading slash, e.g. 'eco-openings.html' -- correct only
 * for a page living at the site root. That was every page until the
 * Repertoire Pack detail pages (src/renderPackPages.js) shipped as the
 * first pages nested one directory deep (/repertoire-packs/<id>.html),
 * where every one of those bare filenames resolved to a doubled,
 * nonexistent path instead. Several of those same constants are ALSO used
 * as fs.writeFileSync() output paths elsewhere in the build (path.join
 * tolerates a leading slash fine, but there's no reason to touch working
 * file-path code) -- so this normalization happens only here, at
 * href-render time, never to the constants themselves.
 *
 * Left unchanged (safe no-op) for: an already root-relative path ('/',
 * '/repertoire' -- e.g. src/server.js's SERVER_NAV, which already uses real
 * absolute dev-server routes), a full http(s)/protocol-relative URL, a
 * fragment-only link (#foo), and an empty/falsy value. This is what keeps
 * call sites that already manually prepend '/' (e.g. buildStatic.js's
 * redirect-stub targetPath values) from ever seeing this function and
 * risking a double slash -- they don't go through renderHeader()/
 * renderFooter() at all.
 *
 * @param {string} href
 * @returns {string}
 */
function siteRelativeHref(href) {
  if (!href) return href;
  if (/^(https?:)?\/\//.test(href) || href.startsWith('/') || href.startsWith('#')) return href;
  return `/${href}`;
}

/**
 * @param {{builder?: string, player?: string, repertoire?: string, packs?: string,
 *   openings?: string, eco?: string, drill?: string, guides?: string, faq?: string}} nav
 *   link targets for whichever pages currently exist -- either the dynamic
 *   dev-server routes (server.js's default, 2 keys) or flat static
 *   filenames (buildStatic.js, up to 9 keys). Only keys present in this
 *   object are rendered.
 * @param {'builder'|'player'|'repertoire'|'packs'|'openings'|'eco'|'drill'|'guides'|'faq'|'compare'|null} [active]
 *   which nav link, if any, represents the current page. 'repertoire'/'eco'/
 *   'compare' have no `nav` key of their own in NAV_ORDER any more (site-
 *   audit item 1's nav collapse folded them into 'openings'/"Explore") --
 *   NAV_HIGHLIGHT_ALIAS above maps them to 'openings' for the purpose of
 *   which link gets aria-current, while `active` itself stays unaliased for
 *   the BAND_CONTROL_PAGES check below.
 * @param {{sheet?: 'canary'|'pink'|null}} [opts] the color of the sheet the page
 *   opens with, so header and first section read as one field.
 * @returns {string} the shared header/nav markup used on every page.
 */
function renderHeader(nav, active = null, { sheet = null } = {}) {
  const highlightKey = NAV_HIGHLIGHT_ALIAS[active] || active;
  const links = NAV_ORDER.filter((key) => nav[key] != null)
    .map((key) => `<a href="${escapeHtml(siteRelativeHref(nav[key]))}"${highlightKey === key ? ' aria-current="page"' : ''}>${escapeHtml(NAV_LABELS[key])}</a>`)
    .join('\n      ');

  const showBandControl = BAND_CONTROL_PAGES.has(active);
  const bandControl = showBandControl ? renderBandHeaderControl() : '';
  // Loaded only on the pages that actually render the control -- see
  // src/buildStatic.js's buildBandHeaderControlBundle() for how
  // dist/band-header.js is produced (same esbuild pipeline as every other
  // browser entry point here). `defer` so it never blocks first paint;
  // the <select> works as an inert, server-rendered default with no JS at
  // all, same progressive-enhancement shape as every other control on
  // this site.
  const bandControlScript = showBandControl ? '<script src="band-header.js" defer></script>' : '';

  // Brand + theme toggle share one row (.brand-row) so the toggle never
  // adds a fourth wrapped nav row on narrow viewports -- same fix the
  // sibling asset already made for the same header shape (see SITE_CSS's
  // .brand-row comment). The button's server-rendered label always assumes
  // light (this asset's default); THEME_TOGGLE_SCRIPT re-syncs it to
  // whatever theme is actually in effect on load. The band control (when
  // present) sits between them -- same row, wraps onto its own line first
  // on narrow viewports since it's the widest of the three (.brand-row's
  // flex-wrap, see SITE_CSS).
  const sheetClass = sheet ? ` site-header--${sheet}` : '';
  return `<a class="skip-link" href="#main-content">Skip to main content</a>
  <header class="site-header${sheetClass}">
    <a class="brand" href="${escapeHtml(siteRelativeHref(nav.home || nav.openings || nav.repertoire || '/'))}">${BRAND_MARK_SVG}Repertoire Builder</a>
    <nav class="site-nav" aria-label="Main">
      ${links}
    </nav>
    <div class="header-tools">${bandControl}
      <button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch to dark theme">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 2a8 8 0 0 1 0 16z" fill="currentColor"/></svg>
      </button>
    </div>
  </header>${bandControlScript}`;
}

// Support-link URL, added once here so every page picks it up from this
// single shared footer instead of being pasted into each render*.js call
// site. Real account created by the human -- do not modify this string.
// The disclosure copy required alongside this link lives in
// renderDisclosure() below; this constant is just the link/button itself.
//
// The site used to also link a Buy Me a Coffee account under a different
// handle ("dylanger254") than Ko-fi's ("flavaa") -- two donation
// identities under two different names reads as a trust seam (which one is
// the "real" one?), so Ko-fi is now the only linked donation platform.
// The Buy Me a Coffee account itself stays open and untouched -- this is a
// content-only change, the site simply stops linking it.
const KOFI_URL = 'https://ko-fi.com/flavaa';

// Repertoire Pack store links (monetization-layer spec 1.4). Swapping
// merchants is a one-line edit here -- everything downstream (the pack
// pages, Product JSON-LD, GoatCounter click paths) reads through this one
// constant and never assembles a store URL any other way. These are now the
// real, human-approved Gumroad listing URLs --
// isPlaceholderStoreUrl() returns false for both, so the pack pages render
// live CTAs, real Product JSON-LD Offers, and are no longer noindexed. Every
// caller still MUST check isPlaceholderStoreUrl() before rendering a URL
// here as an actual <a href> or emitting it into Product JSON-LD -- see
// renderPackPages.js's renderPackCta()/renderPackDetailPage() for the one
// place that check happens, so a future placeholder swap (a new pack, a
// merchant change) stays covered by the same honest fallback. A literal
// "PLACEHOLDER" string must never reach rendered HTML
// (test/buildStatic.test.js's assertNoPlaceholderLeak checks this against
// the real built dist/ output).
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

/**
 * Shared social-link mark (a ring, a jagged upward line, a dot at the tip)
 * recreated as inline SVG from the operator's own profile picture. Colors
 * are the artist's fixed brand colors, not derived from this site's own
 * token ramp, so the mark stays recognizable and identical across every
 * property and the social profile itself -- same self-contained-asset
 * exemption from the tokens-only rule /favicon.svg's own colors carry,
 * hardcoded for the same reason (a favicon/shared mark is its own
 * standalone resource, not themed per-site).
 */
const SOCIAL_ICON_SVG = '<svg width="18" height="18" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><circle cx="50" cy="50" r="47" fill="#0f2233"/><circle cx="50" cy="50" r="35" fill="none" stroke="#6f95a1" stroke-width="3"/><path d="M16 74 L38 58 L50 66 L83 27" fill="none" stroke="#c99a44" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="83" cy="27" r="9" fill="#f2e0a8"/></svg>';

/**
 * Portfolio-wide footer credit line -- identical wording/type role on all
 * three properties, naming the operator and linking to the other two. See
 * docs/DESIGN_PLAYBOOK.md's "What stays shared across the portfolio".
 */
function renderFooterCredit() {
  return `<p class="footer-credit">Built by Dylan, who also makes <a href="https://usefiletools.com" rel="noopener noreferrer">filetools</a> and <a href="https://lol-practice-system.com" rel="noopener noreferrer">Solo Queue Practice</a>. <a class="footer-social" href="https://x.com/builtittheycome" rel="noopener noreferrer">${SOCIAL_ICON_SVG}Follow @builtittheycome</a></p>`;
}

// Newsletter signup: wired to the project's Substack publication
// (builtittheycome.substack.com -- the same portfolio-wide publication
// filetools and lol-practice-system already wired, per Substack's own
// "embed a subscribe widget" panel for that publication). This constant is
// the ONE place that switches capture on/off: left null it renders an
// honest "not live yet" placeholder; set to the embed URL it renders the
// real widget. Defined as a literal constant here (not pulled in from
// site.js) for the same reason KOFI_URL above is: this file is
// concatenated verbatim into the browser bundle (see this file's header
// comment) and cannot use CommonJS module loading at module scope.
const NEWSLETTER_FORM_ACTION = 'https://builtittheycome.substack.com/embed';
const SUBSTACK_PUBLICATION_URL = 'https://builtittheycome.substack.com';

/**
 * Sitewide newsletter signup, rendered inside the shared footer so it
 * appears on every page. See NEWSLETTER_FORM_ACTION's comment above for how
 * this switches from the placeholder state to the real embed.
 *
 * Renders an iframe embed (Substack has no plain-HTML form-post endpoint --
 * a <form action> posting to the /embed URL, which is what this function
 * did before this content was real, does not actually subscribe anyone).
 * The iframe itself is only created client-side once its footer slot nears
 * the viewport (see the inline script below), not unconditionally on every
 * page load -- an eagerly-loaded third-party iframe in a sitewide footer
 * cost the whole Lighthouse Performance budget on this same Substack
 * publication's other two embeds (filetools, lol-practice-system); this
 * keeps the signup box fully functional while keeping it off the
 * initial-load critical path. Kept as one small inline script (rather than
 * a separate src/browser/*.client.js file copied by build.js/buildStatic.js
 * and referenced from every render*.js page template) so this remains the
 * one place in the codebase that needs to change to wire this up, matching
 * every other page template's existing renderFooter() call unchanged.
 */
function renderNewsletterSignup() {
  if (!NEWSLETTER_FORM_ACTION) {
    return `<div class="newsletter-signup newsletter-signup--pending">
    <h2 class="newsletter-heading">Get new openings and guides by email</h2>
    <p class="newsletter-description">Email sign-up isn&rsquo;t live yet. Until then, follow the <a href="feed.xml">RSS feed</a> in the meantime.</p>
  </div>`;
  }
  return `<details class="newsletter-signup">
    <summary><h2 class="newsletter-heading">Get new openings and guides by email</h2></summary>
    <p class="newsletter-description">One email when a new opening page or guide ships. No spam, unsubscribe anytime. Sent through our newsletter, published on Substack as &ldquo;I like to Build&rdquo; alongside filetools and Solo Queue Practice.</p>
    <div class="newsletter-embed newsletter-embed--loading" data-newsletter-slot data-newsletter-src="${escapeHtml(NEWSLETTER_FORM_ACTION)}" data-newsletter-title="Email signup for Repertoire Builder updates">Loading sign-up form&hellip;</div>
    <noscript><p class="newsletter-description"><a href="${escapeHtml(SUBSTACK_PUBLICATION_URL)}" target="_blank" rel="noopener noreferrer">Subscribe on Substack</a></p></noscript>
    <script>(function(){var slots=document.querySelectorAll('[data-newsletter-slot]');if(!slots.length)return;function loadEmbed(slot){var src=slot.getAttribute('data-newsletter-src');var title=slot.getAttribute('data-newsletter-title')||'Email signup form';if(!src||!/^https:\\/\\//.test(src))return;var iframe=document.createElement('iframe');iframe.src=src;iframe.width='480';iframe.height='320';iframe.loading='lazy';iframe.title=title;iframe.className='newsletter-embed';iframe.setAttribute('frameborder','0');iframe.setAttribute('scrolling','no');slot.replaceWith(iframe);}if(!('IntersectionObserver' in window)){slots.forEach(loadEmbed);return;}var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){observer.unobserve(entry.target);loadEmbed(entry.target);}});},{rootMargin:'200px 0px'});slots.forEach(function(slot){observer.observe(slot);});})();</script>
  </details>`;
}

/**
 * Affiliate/support-link disclosure. Exported as its own function -- not
 * just inlined into renderFooter() below -- so it's a genuine standalone
 * snippet/component, reusable on any future page that carries affiliate or
 * support links even outside the shared footer (e.g. a future dedicated
 * review/comparison page). renderFooter() also calls this unconditionally
 * (see below) because every page's footer already renders the Ko-fi
 * support link (KOFI_URL above) -- the disclosure that covers it has to
 * appear everywhere it does.
 */
function renderDisclosure() {
  return `<p class="disclosure-note">Disclosure: this site includes a voluntary support link (Ko-fi) and may in the future include affiliate links that earn a small commission on qualifying purchases at no extra cost to you. Support and affiliate links never influence the win-rate data, rankings, or analysis shown on this site. All of that comes directly from Lichess&rsquo;s public API and Opening Explorer, unaffected by any link on this page.</p>`;
}

/**
 * Every main page, linked from every page: visitors get a way on from the
 * bottom of anything they read, and crawlers a short path to all of it. The
 * openings are listed here by hand because this file is also bundled for the
 * browser and cannot require openings.js; test/render.test.js checks the two
 * lists agree.
 */
const FOOTER_OPENINGS = [
  ['italian-game', 'Italian Game'], ['ruy-lopez', 'Ruy Lopez'], ['scotch-game', 'Scotch Game'],
  ['queens-gambit', "Queen's Gambit"], ['london-system', 'London System'], ['sicilian-defense', 'Sicilian Defense'],
  ['french-defense', 'French Defense'], ['caro-kann-defense', 'Caro-Kann Defense'], ['scandinavian-defense', 'Scandinavian Defense'],
  ['kings-indian-defense', "King's Indian Defense"], ['nimzo-indian-defense', 'Nimzo-Indian Defense'], ['slav-defense', 'Slav Defense'],
];
const FOOTER_TOOLS = [
  ['openings', 'Opening win rates'], ['chess-opening-tier-list', 'Opening tier list'], ['compare-openings', 'Compare two openings'],
  ['daily', 'The daily five'], ['drill', 'Practice'], ['opening-report', 'Report on your games'],
  ['repertoire-builder', 'Repertoire builder'], ['repertoire', 'Moves by rating'],
];
const FOOTER_READ = [
  ['guides', 'All guides'], ['best-chess-openings-for-beginners', 'Best openings for beginners'],
  ['sicilian-vs-french-vs-caro-kann', 'Sicilian, French or Caro-Kann?'], ['how-to-beat-the-london-system', 'Beating the London'],
  ['eco-openings', 'Opening encyclopedia'], ['repertoire-packs', 'Printable packs'],
];

function renderFooterMap() {
  const list = (items) => `<ul>${items.map(([file, label]) => `<li><a href="/${file}.html">${displayName(label)}</a></li>`).join('')}</ul>`;
  return `
  <div class="footer-map">
    <div class="footer-map-wide"><h2>Openings</h2>${list(FOOTER_OPENINGS)}</div>
    <div><h2>Tools</h2>${list(FOOTER_TOOLS)}</div>
    <div><h2>Reading</h2>${list(FOOTER_READ)}</div>
  </div>`;
}

/**
 * @param {string} innerHtml page-specific footer copy (data-source credit,
 *   etc). Callers should NOT claim the site is only local/unpublished --
 *   this app is deployed to GitHub Pages.
 * @param {{privacy?: string, about?: string, contact?: string, methodology?: string, faq?: string}} [legalLinks]
 *   Optional footer link targets for the compliance pages implemented in
 *   src/renderCompliance.js, plus `methodology` (spec WS-3.3 section 3.5 --
 *   every page carrying an interval links to /methodology.html; the shared
 *   footer is the mechanism that makes that "every page" rather than a
 *   per-template link a future page can forget to add). Only callers that
 *   know those pages actually exist at those paths should pass this -- the
 *   local-only dev server (src/server.js) has no routes for them and
 *   deliberately omits it, so its footer renders with no legal-links row
 *   rather than a broken link. The disclosure paragraph above, by contrast,
 *   is unconditional (see renderDisclosure()'s own comment).
 */
function renderFooter(innerHtml, legalLinks) {
  // Built as a list of only the PRESENT links, joined -- same "no blank
  // line for an omitted optional field" technique as renderPageHead() above
  // (see that function's own doc comment for exactly which html-validate
  // rule a naive per-line ternary trips). `methodology` was the first key
  // here that isn't present on every legalLinks object a caller passes
  // (some ECO-page callers -- src/renderEcoPages.js's ECO_LEGAL_LINKS,
  // src/renderEcoExplorerPage.js's ECO_EXPLORER_LEGAL_LINKS -- don't carry
  // it), which is what exposed this: a fixed 4-line template with a falsy
  // 4th line leaves a whitespace-only text node exactly like the bug
  // renderPageHead already documents.
  let legalRow = '';
  if (legalLinks) {
    const links = [];
    if (legalLinks.privacy) links.push(`<a href="${escapeHtml(siteRelativeHref(legalLinks.privacy))}">Privacy policy</a>`);
    if (legalLinks.about) links.push(`<a href="${escapeHtml(siteRelativeHref(legalLinks.about))}">About</a>`);
    if (legalLinks.contact) links.push(`<a href="${escapeHtml(siteRelativeHref(legalLinks.contact))}">Contact</a>`);
    if (legalLinks.methodology) links.push(`<a href="${escapeHtml(siteRelativeHref(legalLinks.methodology))}">Methodology</a>`);
    // Site-audit item 1: FAQ dropped out of the top nav (see NAV_ORDER's own
    // comment above) but must stay reachable from every page -- same
    // footer-only treatment as the other four.
    if (legalLinks.faq) links.push(`<a href="${escapeHtml(siteRelativeHref(legalLinks.faq))}">FAQ</a>`);
    legalRow = `
  <nav class="legal-links" aria-label="Legal">
    ${links.join('\n    ')}
  </nav>`;
  }
  // THEME_TOGGLE_SCRIPT is appended here (not in the header, where the
  // toggle button itself lives) because renderFooter() is the one function
  // every page template already calls unconditionally -- it queries
  // [data-theme-toggle] globally, so its position in the DOM relative to
  // the button doesn't matter, only that it runs once per page.
  return `<footer class="site-footer">${legalLinks ? renderFooterMap() : ''}
  ${renderNewsletterSignup()}${legalRow}
  <div class="footer-small">
    <p>${innerHtml}</p>
    ${renderFooterCredit()}
    <p class="support-links"><a href="${KOFI_URL}" target="_blank" rel="noopener noreferrer">Support the site on Ko-fi</a></p>
    ${renderDisclosure()}
  </div></footer>
  ${THEME_TOGGLE_SCRIPT}`;
}

/**
 * @param {Array<{label:string, href?:string}>} items the last item should
 *   have no `href` (it's the current page). The same `items` array a caller
 *   also feeds to structuredData.js's breadcrumbJsonLd(), so the visible
 *   trail and the BreadcrumbList JSON-LD can never drift out of sync.
 */
function renderBreadcrumb(items) {
  const parts = items
    .map((item, i) => {
      const isLast = i === items.length - 1;
      return isLast || !item.href
        ? `<li aria-current="page">${displayName(item.label)}</li>`
        : `<li><a href="${escapeHtml(item.href)}">${displayName(item.label)}</a></li>`;
    })
    .join('<li class="breadcrumb-sep" aria-hidden="true">/</li>');
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${parts}</ol></nav>`;
}

/**
 * One shared page-head component used by every template that has a
 * breadcrumb/h1/subtitle -- so every page type (homepage, opening guide,
 * drill, repertoire) opens the same way instead of each hand-rolling its
 * own markup order. Deliberately dumb: `breadcrumb` is passed through
 * UNCHANGED (built by this module's own renderBreadcrumb()). `title`/
 * `subtitle`/`meta` are pre-built HTML/text fragments the caller is
 * responsible for escaping, same convention every other render*.js
 * function already uses for h1/subtitle content -- this function does not
 * call escapeHtml() itself, and never touches <head> at all.
 * @param {{breadcrumb?: string, title: string, subtitle?: string,
 *   meta?: string}} opts
 * @returns {string}
 */
function renderPageHead({ breadcrumb = '', title, subtitle = '', meta = '' }) {
  // Built as a list of only the PRESENT blocks, joined with '\n    ' --
  // never a leading or trailing newline, and never a blank/whitespace-only
  // line for an omitted optional field. The previous version always
  // emitted "    ${eyebrow ? ... : ''}" etc. as its own template line
  // (and, whenever `breadcrumb` was also falsy, started its whole return
  // value with a bare newline), so any omitted breadcrumb/subtitle/meta
  // left a line containing only the 4-space indent -- exactly what
  // html-validate's no-trailing-whitespace rule flags (a text node matching
  // /^[\t ]+\r?\n$/). `meta` in particular defaults to '' and most callers
  // never pass it, so this was the single largest source of that gate's
  // ~2270 total errors.
  const parts = [];
  if (breadcrumb) parts.push(breadcrumb);
  parts.push(`<h1 class="page-title">${title}</h1>`);
  if (subtitle) parts.push(`<p class="subtitle">${subtitle}</p>`);
  if (meta) parts.push(meta);
  return parts.join('\n    ');
}

/** renderPageHead() on the colored sheet the header runs into. */
function renderSheetHead(head) {
  return `<section class="sheet sheet--canary">
    ${renderPageHead(head)}
    </section>`;
}

/**
 * Wraps a `<table>...</table>` string in a horizontally-scrollable
 * container with a visible "there's more, scroll" affordance on narrow
 * viewports, instead of letting the table silently overflow the page.
 *
 * `label` is required (no default) and must be unique among any other
 * table-scroll regions on the SAME page -- a page with more than one
 * wrapped table needs a real per-table name (its own caption text is
 * always a good choice; see callers) or html-validate's unique-landmark
 * rule correctly flags the collision. Renders as a native <section> with
 * an accessible name rather than `<div role="region">` (prefer-native-element).
 */
function wrapTable(tableHtml, label) {
  return `<p class="table-hint">Scroll to see more &rarr;</p>
    <section class="table-scroll" tabindex="0" aria-label="${escapeHtml(label)}">${tableHtml}</section>`;
}

function deltaClassFor(change) {
  if (change == null) return 'delta--zero';
  if (change > 0) return 'delta--pos';
  if (change < 0) return 'delta--neg';
  return 'delta--zero';
}

function renderRatingTable(ratingRows) {
  if (ratingRows.length === 0) {
    return '<p class="empty-note">No rating history found.</p>';
  }
  const rows = ratingRows
    .map((row) => {
      const deltaText = row.change == null ? '-' : `${row.change >= 0 ? '+' : ''}${row.change}`;
      return `
      <tr>
        <td>${escapeHtml(row.variant)}</td>
        <td class="num">${row.current ?? '-'}</td>
        <td class="num">${row.peak ?? '-'}</td>
        <td class="num">${row.low ?? '-'}</td>
        <td class="delta num ${deltaClassFor(row.change)}">${deltaText}</td>
        <td class="num">${row.gamesRecorded}</td>
      </tr>`;
    })
    .join('');

  return wrapTable(`
    <table>
      <thead>
        <tr><th>Variant</th><th class="num">Current</th><th class="num">Peak</th><th class="num">Low</th><th class="num">Change</th><th class="num">Data points</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`, 'Ratings by variant');
}

function resultBadge(result) {
  const label = result === 'win' ? 'Win' : result === 'loss' ? 'Loss' : 'Draw';
  return `<span class="badge badge--${escapeHtml(result)}">${label}</span>`;
}

function renderGamesTable(gameSummary) {
  if (gameSummary.totalGames === 0) {
    return '<p class="empty-note">No recent games found.</p>';
  }
  const rows = gameSummary.results
    .map(
      (r) => `
      <tr class="result-${escapeHtml(r.result)}">
        <td>${escapeHtml(r.date || '-')}</td>
        <td>${escapeHtml(r.opponent)}</td>
        <td class="num">${escapeHtml(r.opponentRating ?? '-')}</td>
        <td>${escapeHtml(r.color)}</td>
        <td>${escapeHtml(r.variant)} / ${escapeHtml(r.speed)}</td>
        <td>${resultBadge(r.result)}</td>
      </tr>`
    )
    .join('');

  return `<p class="summary-line">${gameSummary.wins}W / ${gameSummary.losses}L / ${gameSummary.draws}D
       out of ${gameSummary.totalGames} games (win rate ${formatPct(gameSummary.winRate)}%,
       avg opponent rating ${gameSummary.avgOpponentRating ?? 'n/a'})</p>` +
    wrapTable(`
    <table>
      <thead>
        <tr><th>Date</th><th>Opponent</th><th class="num">Opp. rating</th><th>Color</th><th>Variant/Speed</th><th>Result</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`, 'Recent games');
}

/**
 * @param {{username: string, ratingRows: Array, gameSummary: object,
 *   nav?: {player: string, repertoire: string}}} data
 * @returns {string} a full standalone HTML document
 */
function renderPlayerPage({ username, ratingRows, gameSummary, nav = { player: '/', repertoire: '/repertoire' } }) {
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead(`${username} | Repertoire Builder`)}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'player')}
  <main id="main-content">
    <h1 class="page-title">${escapeHtml(username)}</h1>
    <p class="subtitle">Lichess rating history and recent games</p>

    <h2>Ratings by variant</h2>
    ${renderRatingTable(ratingRows)}

    <h2>Recent games</h2>
    ${renderGamesTable(gameSummary)}
  </main>
  ${renderFooter('Data source: <a href="https://lichess.org/api" rel="noopener noreferrer">lichess.org/api</a>.')}
</div>
</body>
</html>
`;
}

/**
 * @param {object} node a repertoire-tree node (uci/san/games/... -- see
 *   src/processRepertoire.js's own doc comment for the full shape).
 * @param {string[]} [path] UCI moves from the tree root down to (but not
 *   including) this node -- threaded through the recursion so every row can
 *   emit its own full `data-uci-path` (this node's move appended) without
 *   any caller needing to walk the DOM back up to reconstruct it. Added for
 *   the Explorer synced board panel (src/renderRepertoireExplorer.js): the
 *   panel replays `data-uci-path` through chessPosition.js's
 *   applyUciMoves()/fenFromBoard() to show the position after the selected
 *   line with no chess engine and no build-time FEN precomputation, since
 *   every node already carries the `uci` that reached it.
 */
function renderRepertoireNode(node, path = []) {
  const winPct = typeof node.winPct === 'number' ? node.winPct : null;
  const drawPct = typeof node.drawPct === 'number' ? node.drawPct : null;
  const lossPct = typeof node.lossPct === 'number' ? node.lossPct : null;
  const ratingNote = node.averageRating ? `<span class="rep-rating">avg rating ${node.averageRating}</span>` : '';
  const nodePath = [...path, node.uci];
  const children = node.children && node.children.length > 0
    ? `<ul>${node.children.map((child) => renderRepertoireNode(child, nodePath)).join('')}</ul>`
    : '';
  const wdlTitle = `${node.mover} win/draw/loss: ${formatPct(winPct)}% / ${formatPct(drawPct)}% / ${formatPct(lossPct)}%`;
  // Same SVG-rect technique as src/renderContent.js's wdlBar() -- see that
  // function's doc comment. Kept in sync here rather than shared because
  // this file may not require() renderContent.js (this file is also
  // concatenated verbatim into the browser bundle; see the header comment).
  const wdlBar = winPct == null
    ? ''
    : `<svg class="wdl-bar" viewBox="0 0 100 12" preserveAspectRatio="none" role="img"><title>${escapeHtml(wdlTitle)}</title><rect class="wdl-seg--win" x="0" y="0" width="${winPct}" height="12"></rect><rect class="wdl-seg--draw" x="${winPct}" y="0" width="${drawPct}" height="12"></rect><rect class="wdl-seg--loss" x="${winPct + drawPct}" y="0" width="${lossPct}" height="12"></rect></svg>
      <span class="wdl-label">${formatPct(winPct)}% / ${formatPct(drawPct)}% / ${formatPct(lossPct)}%</span>`;

  // Built the same "only the present blocks, joined" way as
  // src/render.js's renderPageHead (see that function's doc comment) --
  // `wdlBar`/`ratingNote`/`children` are all legitimately '' for a leaf
  // node/no-rating-data node, and interpolating any of them at their own
  // indented template line would leave a whitespace-only line for exactly
  // that (very common, one per leaf) case.
  const rowParts = [
    `<span class="move-chip move-chip--${escapeHtml(node.mover)}">${escapeHtml(node.san)}</span>`,
    `<span class="rep-games">${node.games.toLocaleString()} games <span class="rep-pct">(${formatPct(node.playedPct)}% of this position)</span></span>`,
  ];
  if (wdlBar) rowParts.push(wdlBar);
  if (ratingNote) rowParts.push(ratingNote);

  // A real <button>, not a div with a click handler (design-standards.md
  // WCAG 2.1.1/4.1.2 -- an unreachable-by-keyboard div fails both). Gets
  // Enter/Space/focus for free; the four extra style resets this costs live
  // in SITE_CSS's .rep-node-row rule. data-uci-path/data-san/data-ply feed
  // the Explorer synced board panel's selection handler
  // (src/browser/repertoire.client.js) -- data-uci-path is validated
  // against a strict UCI-shape regex there before ever being replayed
  // (security-standards.md's untrusted-DOM-readback rule), even though this
  // value only ever originates from this project's own build-time payload.
  const dataUciPath = escapeHtml(nodePath.join(' '));
  const liParts = [`<button type="button" class="rep-node-row" aria-pressed="false" data-uci-path="${dataUciPath}" data-san="${escapeHtml(node.san)}" data-ply="${node.ply}">\n        ${rowParts.join('\n        ')}\n      </button>`];
  if (children) liParts.push(children);

  return `
    <li>
      ${liParts.join('\n      ')}
    </li>`;
}

function renderRepertoireTree(tree) {
  if (!Array.isArray(tree) || tree.length === 0) {
    return '<p class="empty-note">No repertoire data found for this rating band and color.</p>';
  }
  return `<ul class="repertoire-tree">${tree.map((node) => renderRepertoireNode(node, [])).join('')}</ul>`;
}

/**
 * @param {{ratingBand: string, color: string, opening: {eco:string,name:string}|null,
 *   totals: {white:number,draws:number,black:number}|null, tree: Array,
 *   nav?: {player: string, repertoire: string},
 *   legalLinks?: {privacy?: string, about?: string, contact?: string},
 *   canonical?: string, description?: string}} data
 *   `nav` lets callers point the top-of-page links at either the dynamic
 *   dev-server routes (the default, used by server.js) or flat static
 *   filenames (used by the static build, e.g. {player: 'player.html',
 *   repertoire: '/'}). `legalLinks` is forwarded to renderFooter()
 *   -- see that function's own doc comment; only the static build passes it.
 *   `canonical`/`description` are optional and forwarded to
 *   renderDocumentHead -- only the static build (src/buildStatic.js) passes
 *   them, since only its output is a real, indexable URL; the dev server's
 *   per-request page has no stable canonical URL to declare.
 * @returns {string} a full standalone HTML document
 */
function renderRepertoirePage({ ratingBand, color, opening, totals, tree, nav = { player: '/', repertoire: '/repertoire' }, legalLinks, canonical, description }) {
  const totalGames = totals ? totals.white + totals.draws + totals.black : null;
  const openingNote = opening ? ` - starting from ${displayName(opening.name)} (${escapeHtml(opening.eco)})` : '';
  const totalsNote = totals
    ? `<p class="summary-line">${totalGames.toLocaleString()} games played from the starting position in this rating band
        (${totals.white.toLocaleString()}W / ${totals.draws.toLocaleString()}D / ${totals.black.toLocaleString()}L).</p>`
    : '';
  const title = `Opening repertoire explorer (${ratingBand}, ${color}) | Repertoire Builder`;

  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({ title, description, canonical })}
<body>
<div class="page page--wide">
  ${renderHeader(nav, 'repertoire')}
  <main id="main-content">
    ${renderPageHead({
      title: 'Opening repertoire explorer',
      subtitle: `Rating band ${escapeHtml(ratingBand)}, playing as ${escapeHtml(color)}${openingNote}`,
      meta: totalsNote,
    })}
    <p class="repertoire-intro">Most-played moves at each ply for players in this rating band, with win/draw/loss rates per move.
       Your color&rsquo;s plies show the top choices actually played at this rating; the opponent&rsquo;s replies show
       only their single most common response, to keep the tree readable.</p>
    ${renderRepertoireTree(tree)}
  </main>
  ${renderFooter('Data source: <a href="https://lichess.org/api#tag/Opening-Explorer" rel="noopener noreferrer">Lichess Opening Explorer API</a> (explorer.lichess.ovh, keyless, no account required).', legalLinks)}
</div>
</body>
</html>
`;
}

/**
 * A redirect stub for one of the 8 old repertoire-<band>-<color>.html URLs
 * (spec WS-3.2 section 2.2), now that their content lives at one collapsed
 * repertoire.html with band+color in the URL FRAGMENT. GitHub Pages cannot
 * emit a real HTTP 301 (no server config, _redirects/jekyll-redirect-from
 * both unavailable -- see that spec section for the full reasoning); an
 * instant meta refresh is the strongest signal actually available, and
 * Google's own redirect documentation says it interprets one as a
 * permanent redirect: https://developers.google.com/search/docs/crawling-indexing/301-redirects
 *
 * Deliberately NOT built from renderDocumentHead()/renderHeader()/
 * renderFooter() -- those pull in the full site stylesheet, GoatCounter,
 * and AdSense scripts, which would make an intended-to-be-instant,
 * ~1&nbsp;KB redirect page dozens of KB for no reader who is meant to see
 * it for more than an instant. Ships only the 5 things spec 2.2 calls for,
 * plus this site's baseline CSP/referrer meta (security-standards.md).
 *
 * @param {object} data
 * @param {string} data.band
 * @param {string} data.color 'white'|'black'
 * @param {string} data.targetPath site-relative path to redirect to, e.g.
 *   "/repertoire.html#band=1600-1800&color=white" (a root-relative path,
 *   not a query string -- band/color travel in the fragment, per spec 2.2).
 * @param {string} data.canonicalUrl absolute canonical URL, e.g.
 *   "https://repertoire-builder.com/repertoire.html".
 * @returns {string} a full, minimal standalone HTML document
 */
function renderRedirectStubPage({ band, color, targetPath, canonicalUrl }) {
  const colorLabel = color === 'white' ? 'White' : 'Black';
  const linkText = `Continue to the Repertoire explorer (${band}, ${colorLabel}) &rarr;`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="refresh" content="0; url=${escapeHtml(targetPath)}">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta name="robots" content="noindex, follow">
<title>Redirecting&hellip; | Repertoire Builder</title>
</head>
<body>
<p>This page has moved. <a href="${escapeHtml(targetPath)}">${linkText}</a></p>
<script>location.replace(${JSON.stringify(targetPath)});</script>
</body>
</html>
`;
}

/**
 * A generic version of renderRedirectStubPage above, for a redirect stub
 * whose target isn't a band/color repertoire URL -- WS-1's
 * player.html -> opening-report.html and italian-game-drill.html ->
 * drill.html stubs (the WS-1 spec sections 3.2/3.3)
 * use this one; the band/color-specific renderer above is unchanged and
 * still used for the 8 repertoire-<band>-<color>.html stubs. Same minimal
 * shape and same 5 spec-2.2 elements (instant meta refresh, canonical,
 * noindex/follow, a visible link, a location.replace fallback).
 *
 * @param {object} data
 * @param {string} data.linkText visible link text, e.g. "Continue to the
 *   opening report".
 * @param {string} data.targetPath site-relative path to redirect to.
 * @param {string} data.canonicalUrl absolute canonical URL of the target.
 * @returns {string} a full, minimal standalone HTML document
 */
function renderGenericRedirectStub({ linkText, targetPath, canonicalUrl }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="refresh" content="0; url=${escapeHtml(targetPath)}">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<meta name="robots" content="noindex, follow">
<title>Redirecting&hellip; | Repertoire Builder</title>
</head>
<body>
<p>This page has moved. <a href="${escapeHtml(targetPath)}">${escapeHtml(linkText)} &rarr;</a></p>
<script>location.replace(${JSON.stringify(targetPath)});</script>
</body>
</html>
`;
}

module.exports = {
  FOOTER_OPENINGS,
  FOOTER_TOOLS,
  FOOTER_READ,
  BRAND_MARK_SVG,
  renderPlayerPage,
  renderRepertoireTree,
  renderRepertoirePage,
  renderRedirectStubPage,
  renderGenericRedirectStub,
  renderGamesTable,
  renderRatingTable,
  escapeHtml,
  escapeHtmlText,
  sideName,
  displayName,
  displayNameText,
  formatPct,
  SITE_CSS,
  SITE_CSS_SHIPPED,
  SITE_CSS_FILE,
  stripCssComments,
  DESIGN_TOKENS,
  THEME_ROLES,
  designTokensCss,
  renderDocumentHead,
  renderHeader,
  renderFooter,
  siteRelativeHref,
  renderDisclosure,
  renderNewsletterSignup,
  renderPageHead,
  renderSheetHead,
  renderBreadcrumb,
  wrapTable,
  NAV_ORDER,
  NAV_LABELS,
  STORE,
  isPlaceholderStoreUrl,
  HEADER_BAND_OPTIONS,
  HEADER_BAND_DEFAULT,
  BAND_CONTROL_PAGES,
};
