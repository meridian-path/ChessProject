'use strict';

/**
 * Editorial guide answering "how many openings do I actually need?" -- a
 * real, distinct query (verified via web search, 2026-08-25) that this
 * site's existing guides touch only in passing: how-to-build-your-opening-
 * repertoire.js's Step 5 has one sentence on it ("Four openings, understood,
 * beat twelve memorized," now linking here) inside a step about
 * post-selection maintenance, not a dedicated treatment;
 * upgrade-your-repertoire-as-you-improve.js covers WHEN to deepen an
 * existing opening as rating rises (not the starting breadth question);
 * should-you-study-openings-under-1500.js covers whether opening study is
 * worth the TIME at all (not how many openings to split that time across).
 * None of the three answers "how many" as its own question -- same "one
 * broad guide touches it lightly, a dedicated guide goes deep" pattern
 * already established by opening-strategy-by-time-control.js vs.
 * rapid-chess-opening-prep.js (see that file's own header comment).
 *
 * Query-demand evidence (cited by real URL, not just "multiple sites"):
 * chess.com/blog/paulchuxin/crafting-your-ultimate-
 * opening-repertoire-a-guide-for-club-players, chess.com/blog/matbobula/
 * how-to-build-an-opening-repertoire-that-works, chessatlas.net/blog/
 * opening-repertoire-building/how-to-build-a-chess-opening-repertoire-that-
 * actually-sticks-2026-guide, exeterchessclub.org.uk/content/choosing-
 * opening-repertoire, cipherchess.com/blog/how-to-build-a-chess-opening-
 * repertoire, mychessplan.com/how-to-build-chess-opening-repertoire-rating-
 * based-blueprint -- all independently converge on the same narrow "2-4
 * openings, depth over breadth" answer paraphrased below.
 *
 * Same two-claims-kept-separate discipline as every other guide in this
 * directory (see rapid-chess-opening-prep.js's own header comment for the
 * fullest statement of it): the breadth-vs-depth advice below is standard,
 * widely-agreed chess pedagogy, stated as such, never as something this
 * site measured. The only site-own claim is a plain count of what this
 * build itself tracks (ctx.entries.length, split by side) -- not a ranking,
 * not a score, just an honest number, and NOT presented as evidence for the
 * 2-4 recommendation above (this site's own 12-opening build is bigger than
 * that number, not a confirmation of it -- an earlier draft of the
 * paragraph below made exactly that mistake, caught in review).
 *
 * `related: []` deliberately, not the two guide slugs this page actually
 * cross-links inline in its own "Go deeper" section -- buildContentPages()
 * (src/buildContent.js) only ever resolves meta.related against OPENING
 * slugs (entries.find on openingConfig.slug), never guide slugs, so a
 * `related` array naming another guide silently no-ops (caught in review on
 * this page). Checked every other guide's `related` array against the real
 * opening-slug set when this was found: none of them make the same
 * mistake -- this was an isolated error on this one new page, not a
 * systemic gap in the resolver's callers.
 */

const SLUG = 'how-many-chess-openings-should-you-learn';

const meta = {
  slug: SLUG,
  title: 'How many chess openings should you learn?',
  description: "More openings won't make you better. Three or four openings is plenty. Here is which ones you need and when to add another.",
  targetQuery: 'how many chess openings should you learn',
  related: [],
};

function render(ctx) {
  const { entries } = ctx;

  const whiteCount = entries.filter((e) => e.openingConfig.side === 'white').length;
  const blackCount = entries.filter((e) => e.openingConfig.side === 'black').length;

  return `
    <p><strong>Three or four is plenty:</strong> one opening as White, one answer to 1.e4, one answer to 1.d4, and maybe a second choice as White. Learn those well before you add another.</p>

    <h2>Why fewer works better</h2>
    <p>Your study time is fixed, so every new opening makes you worse at the others. Two openings you understand, including the plans that follow them, will win you more games than ten you know for four moves. The test is simple: can you play the first six or seven moves with little time on the clock and still know what you are aiming for?</p>

    <h2>Which ones to pick</h2>
    <p>This site follows ${entries.length} openings, ${whiteCount} for White and ${blackCount} for Black. Take one for each color that you enjoy playing. If you want help choosing, start with what scores well at your rating: <a href="best-white-openings-1600-1800.html">best White openings at 1600-1800 &rarr;</a> or <a href="best-black-openings-1600-1800.html">best Black openings at 1600-1800 &rarr;</a> Both pages link to the other ratings.</p>

    <h2>When to add another</h2>
    <p>Add one when your opponents make you. As Black you need separate answers to 1.e4 and 1.d4, because they lead to different games. Two answers to the same first move, just for variety, usually leaves you half-knowing both.</p>

    <h2>What to do next</h2>
    <p><a href="drill.html">Practice your first opening from the board &rarr;</a> Still choosing? Here is <a href="how-to-build-your-opening-repertoire.html">how to build your opening repertoire &rarr;</a></p>
  `;
}

module.exports = { meta, render };
