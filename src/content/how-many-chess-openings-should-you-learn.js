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
 * None of the three answers "how many" as its own question.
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
 * 2-4 recommendation above (this site's own list of full pages is bigger than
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
  description: "Three is enough for most club players: one as White, one against 1.e4 and one against 1.d4. How to pick them, and when a fourth is worth the time.",
  targetQuery: 'how many chess openings should you learn',
  related: [],
};

function render(ctx) {
  const { entries } = ctx;

  const whiteCount = entries.filter((e) => e.openingConfig.side === 'white').length;
  const blackCount = entries.filter((e) => e.openingConfig.side === 'black').length;

  return `
    <p><strong>Three is enough for most people.</strong> You need something to play as White, something against 1.e4 and something against 1.d4. A fourth can wait until you&rsquo;re bored with the first.</p>

    <h2>Why not more?</h2>
    <p>Mostly because of time. If you study openings for an hour a week and split it five ways, you&rsquo;ll know four moves of everything and none of the plans that come afterward. A decent check is whether you can play your first six or seven moves in a blitz game without stopping to think, and then say what you&rsquo;re trying to do next. If you can&rsquo;t yet, a new opening won&rsquo;t help.</p>

    ${ctx.reachTable ? `<h2>How often will you get to play it?</h2>
    <p>The other side has a say. You can study the Ruy Lopez all month and still only get it when Black answers 1. e4 with 1...e5 and then plays 2...Nc6. I counted how many of your games with that color each opening would come up in, out of 100, if you aimed for it every time.</p>
    ${ctx.reachTable}
    <p>If you only have time for one, start with one near the top of these lists. As you improve, Black&rsquo;s answers get more varied and the numbers for White go down. The answers to 1. d4 go the other way, because stronger players open with it more often. You can look up <a href="opening-report.html">how often your own opponents would let you play one</a>.</p>` : ''}

    <h2>Which ones to pick</h2>
    <p>Whatever you like playing. There are ${entries.length} openings with full pages here, ${whiteCount} for White and ${blackCount} for Black, and any of them will do at club level. If you have no preference, look at the <a href="best-white-openings-1600-1800.html">best-scoring White openings</a> and the <a href="best-black-openings-1600-1800.html">best-scoring Black openings</a> for your rating. Those links open at 1600-1800 and you can move up or down from there.</p>

    <h2>When to add another</h2>
    <p>When people start preparing for you, which for most of us is a long way off. You might also add one if you&rsquo;ve played the same thing for years and it isn&rsquo;t fun anymore. Until then, spend the time <a href="drill.html">practicing the ones you have</a>. If you haven&rsquo;t picked any, <a href="how-to-build-your-opening-repertoire.html">this guide goes through it step by step</a>.</p>
  `;
}

module.exports = { meta, render };
