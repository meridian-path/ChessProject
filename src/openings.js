'use strict';

/**
 * The set of opening pages this build produces. Started as a fixed set of
 * 10 (spec section 1.2) -- deliberately fixed at the time, see spec section
 * 3.4 ("why templated per-opening pages are not scaled-content abuse
 * here"): no programmatic expansion, no "one page per ECO code". Since
 * then this list has grown one hand-vetted, demand-checked opening at a
 * time -- each addition still goes through the same manual editorial
 * process spec 3.4 describes, just no longer capped at exactly 10. `line`
 * is the defining move sequence from the start position; `ecoHint`/
 * API-returned `opening.eco` are cross-checked at build time
 * (src/buildContent.js), never assumed equal. `strategy` is a real,
 * hand-written paragraph of opening-specific chess commentary (typical
 * plans, structures, key ideas) rendered on that opening's own page
 * alongside the live Explorer data -- added to raise these pages' prose/
 * data ratio; every entry must carry one. `related` names the openings to
 * link at the foot of the page; without it the page gets three others for the
 * same color.
 *
 * New openings go at the end: the share pictures and the pages' own
 * suggestions count from the start of the list.
 *
 * Pure data + pure helpers only -- no I/O, unit-testable in isolation.
 */

const OPENINGS = [
  {
    slug: 'italian-game',
    name: 'Italian Game',
    ecoHint: 'C50',
    side: 'white',
    strategy: "The bishop on c4 looks at f7, which only Black's king defends. White castles early and then has a choice. The slow way is c3 and d3, keeping everything protected and moving pieces toward the king. The fast way is c3 and d4. If Black plays 3...Nf6, White can also jump in with Ng5 on move four, and plenty of club games are decided right there.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e5', san: 'e5' },
      { uci: 'g1f3', san: 'Nf3' },
      { uci: 'b8c6', san: 'Nc6' },
      { uci: 'f1c4', san: 'Bc4' },
    ],
  },
  {
    slug: 'ruy-lopez',
    name: 'Ruy Lopez',
    ecoHint: 'C60',
    side: 'white',
    strategy: "The bishop puts pressure on the knight that guards e5. It doesn't win the pawn yet: if White trades on c6 and takes on e5, Black gets it back with ...Qd4. Black usually plays 3...a6, and White either backs up to a4 or takes on c6. After that White tends to build with c3 and d4 while Black gains space on the queenside, and the games are often long.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e5', san: 'e5' },
      { uci: 'g1f3', san: 'Nf3' },
      { uci: 'b8c6', san: 'Nc6' },
      { uci: 'f1b5', san: 'Bb5' },
    ],
  },
  {
    slug: 'scotch-game',
    name: 'Scotch Game',
    ecoHint: 'C44',
    side: 'white',
    strategy: "White trades center pawns on move three. After 3...exd4 4.Nxd4 there's a white knight in the middle of the board and open lines for both bishops, so you're out of the opening quickly. Black gets easy development too, and usually goes after the e4 pawn with ...Nf6 or the knight with ...Bc5. You need to know what to do against those two moves, and that covers most games.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e5', san: 'e5' },
      { uci: 'g1f3', san: 'Nf3' },
      { uci: 'b8c6', san: 'Nc6' },
      { uci: 'd2d4', san: 'd4' },
    ],
  },
  {
    slug: 'sicilian-defense',
    name: 'Sicilian Defense',
    ecoHint: 'B20',
    side: 'black',
    strategy: "Black stops White from having both center pawns. When White plays d4, Black takes it with the c-pawn, so a wing pawn has gone for a center pawn and Black has the half-open c-file. White gets faster development and usually attacks the king. Black plays on the queenside. The opening has more theory than any other, although at club level White often skips the main lines with 2.Bc4 or 2.Nc3.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'c7c5', san: 'c5' },
    ],
  },
  {
    slug: 'french-defense',
    name: 'French Defense',
    ecoHint: 'C00',
    side: 'black',
    strategy: "Black gets ready to play ...d5 and accepts that the bishop on c8 will be stuck behind the e6 pawn for a while. If White pushes to e5, Black attacks the pawns with ...c5 and later ...f6. White has more room on the kingside and will usually attack there. Black's plan hardly changes from game to game, which makes the French easy to get used to.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e6', san: 'e6' },
    ],
  },
  {
    slug: 'caro-kann-defense',
    name: 'Caro-Kann Defense',
    ecoHint: 'B10',
    side: 'black',
    strategy: "Black wants to play ...d5 and supports it with the c-pawn, so the bishop on c8 isn't blocked. In a lot of lines it comes out to f5 or g4 before Black plays ...e6. The c-pawn has moved one square, so if Black wants ...c5 later it costs a move. You get a sound position with few weak points, and it's White who has to come up with something.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'c7c6', san: 'c6' },
    ],
  },
  {
    slug: 'scandinavian-defense',
    name: 'Scandinavian Defense',
    ecoHint: 'B01',
    side: 'black',
    strategy: "Black hits e4 at once. After 2.exd5 Qxd5 3.Nc3 the queen has to move again, usually to a5 or d6, and White gains a little time. From there Black's setup is nearly the same every game: ...c6, ...Nf6, bishop to f5 or g4, ...e6, castle. You can start playing it after an evening of study.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'd7d5', san: 'd5' },
    ],
  },
  {
    slug: 'queens-gambit',
    name: "Queen's Gambit",
    ecoHint: 'D06',
    side: 'white',
    strategy: "White offers the c-pawn to pull Black's d-pawn out of the center. Black can take it, but holding on to it goes badly, and White normally wins it back within a few moves. That leaves two main ways to decline. With 2...e6 Black is solid and the c8 bishop is shut in. With 2...c6, the Slav, that bishop can still get out.",
    line: [
      { uci: 'd2d4', san: 'd4' },
      { uci: 'd7d5', san: 'd5' },
      { uci: 'c2c4', san: 'c4' },
    ],
  },
  {
    slug: 'london-system',
    name: 'London System',
    ecoHint: 'D00',
    side: 'white',
    strategy: "White puts the bishop on f4 and then plays e3, Nf3, Bd3, c3 and Nbd2, almost whatever Black does. The bishop has to come out before e3 or it gets stuck. Once everything is in place White often plays Ne5 and attacks on the kingside. The most annoying thing Black can do is play an early ...c5 and ...Qb6, going for the b2 pawn.",
    line: [
      { uci: 'd2d4', san: 'd4' },
      { uci: 'd7d5', san: 'd5' },
      { uci: 'c1f4', san: 'Bf4' },
    ],
  },
  {
    slug: 'kings-indian-defense',
    name: "King's Indian Defense",
    ecoHint: 'E60',
    side: 'black',
    strategy: "Black lets White take the center and castles behind the bishop on g7. Then comes ...e5. If White closes the position with d5, the two sides attack on different wings: White pushes the c-pawn on the queenside, and Black sends the f- and g-pawns at the white king. It's one for people who don't mind being worse on one side of the board while they attack on the other.",
    line: [
      { uci: 'd2d4', san: 'd4' },
      { uci: 'g8f6', san: 'Nf6' },
      { uci: 'c2c4', san: 'c4' },
      { uci: 'g7g6', san: 'g6' },
    ],
  },
  {
    slug: 'nimzo-indian-defense',
    name: 'Nimzo-Indian Defense',
    ecoHint: 'E20',
    side: 'black',
    strategy: "The bishop pins the knight on c3, which stops White from playing e4. Black is usually willing to trade it for that knight. White then has the two bishops and often doubled c-pawns, and Black tries to block the position and go after the pawn on c4. White can avoid the whole thing with 3.Nf3, so you'll need a second opening to go with it.",
    line: [
      { uci: 'd2d4', san: 'd4' },
      { uci: 'g8f6', san: 'Nf6' },
      { uci: 'c2c4', san: 'c4' },
      { uci: 'e7e6', san: 'e6' },
      { uci: 'b1c3', san: 'Nc3' },
      { uci: 'f8b4', san: 'Bb4' },
    ],
  },
  {
    slug: 'slav-defense',
    name: 'Slav Defense',
    ecoHint: 'D10',
    side: 'black',
    strategy: "Black defends d5 with the c-pawn, and the bishop on c8 stays free. The usual plan is ...Nf6, ...dxc4 at the right moment, and the bishop to f5. If you play the Caro-Kann against 1.e4 the pawn structures will look familiar. Watch out for Qb3, which attacks b7 as soon as that bishop has left home.",
    line: [
      { uci: 'd2d4', san: 'd4' },
      { uci: 'd7d5', san: 'd5' },
      { uci: 'c2c4', san: 'c4' },
      { uci: 'c7c6', san: 'c6' },
    ],
  },
  {
    slug: 'english-opening',
    name: 'English Opening',
    ecoHint: 'A10',
    side: 'white',
    related: ['queens-gambit', 'sicilian-defense', 'kings-indian-defense'],
    strategy: "The c-pawn guards d5, and White's own center pawns stay home for now. Nc3, g3 and Bg2 usually come next, so a knight and a bishop are looking at d5 as well. Against 1...e5 White tends to play on the queenside with Rb1 and b4, while Black looks for something on the kingside. It starts slowly. Your opponents will have something ready for 1.e4 and something else for 1.d4, and this is neither, so you may both be thinking by move three.",
    line: [
      { uci: 'c2c4', san: 'c4' },
    ],
  },
  {
    slug: 'vienna-game',
    name: 'Vienna Game',
    ecoHint: 'C25',
    side: 'white',
    related: ['kings-gambit', 'italian-game', 'scotch-game'],
    strategy: "The knight guards e4 and stays out of the f-pawn's way. White would like to play f4 next, and that works best after 2...Nf6, because the e-pawn can then run at Black's knight. After 2...Nc6 you can also go 3.Bc4 and d3 and keep f4 for later. If you play 3.Bc4 against 2...Nf6, know what to do about 3...Nxe4. Take the knight and ...d5 forks your knight and your bishop.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e5', san: 'e5' },
      { uci: 'b1c3', san: 'Nc3' },
    ],
  },
  {
    slug: 'kings-gambit',
    name: "King's Gambit",
    ecoHint: 'C30',
    side: 'white',
    related: ['vienna-game', 'italian-game', 'scotch-game'],
    strategy: "White offers a pawn to get Black's e-pawn out of the center. If Black takes it, White plays Nf3, Bc4 and d4, castles, and goes after f7. The cost is your own king, since the f-pawn was covering it. That's why 3.Nf3 nearly always comes first: it stops the queen check on h4. You're a pawn down with a drafty king, so the attack had better work. Black doesn't have to take, either. 2...d5 hits back in the center, and 2...Bc5 stops White from castling for a while.",
    line: [
      { uci: 'e2e4', san: 'e4' },
      { uci: 'e7e5', san: 'e5' },
      { uci: 'f2f4', san: 'f4' },
    ],
  },
];

// Static filenames this build already writes outside of openings.js's own
// slugs (existing tool pages + hub pages), used by the collision check
// below. Guide/article slugs (src/content/*.js) aren't individually listed
// here -- buildStatic.js's own assertFilenamesUnique() checks the full,
// final file list (repertoire + opening + guide + hub + compliance pages)
// after every page is actually written, which is the authoritative check.
const RESERVED_STATIC_FILENAMES = [
  'index.html',
  'player.html',
  'player-lookup.js',
  'openings.html',
  'guides.html',
  'chess-opening-faq.html',
  'italian-game-drill.html',
];

function getOpening(slug) {
  return OPENINGS.find((o) => o.slug === slug) || null;
}

function slugToFilename(slug) {
  return `${slug}.html`;
}

function assertOpeningsWellFormed() {
  const seenSlugs = new Set();
  for (const o of OPENINGS) {
    if (!/^[a-z0-9-]+$/.test(o.slug)) {
      throw new Error(`openings.js: slug "${o.slug}" is not URL-safe`);
    }
    if (seenSlugs.has(o.slug)) {
      throw new Error(`openings.js: duplicate slug "${o.slug}"`);
    }
    seenSlugs.add(o.slug);
    if (RESERVED_STATIC_FILENAMES.includes(slugToFilename(o.slug))) {
      throw new Error(`openings.js: slug "${o.slug}" collides with a reserved static filename`);
    }
    if (o.side !== 'white' && o.side !== 'black') {
      throw new Error(`openings.js: "${o.slug}" has invalid side "${o.side}"`);
    }
    if (!Array.isArray(o.line) || o.line.length === 0) {
      throw new Error(`openings.js: "${o.slug}" has an empty line`);
    }
    // Floor, not a quality check -- catches an empty/placeholder/truncated
    // entry, not "is this actually good commentary" (that's a human/review
    // judgment, not something a length check can validate).
    if (typeof o.strategy !== 'string' || o.strategy.trim().length < 120) {
      throw new Error(`openings.js: "${o.slug}" is missing real strategy commentary (or it's suspiciously short)`);
    }
    for (const slug of o.related || []) {
      if (slug === o.slug || !getOpening(slug)) {
        throw new Error(`openings.js: "${o.slug}" names "${slug}" as related, which is not another opening here`);
      }
    }
    for (const ply of o.line) {
      if (!ply.uci || !ply.san) {
        throw new Error(`openings.js: "${o.slug}" has a ply missing uci/san`);
      }
    }
  }
  return true;
}

module.exports = {
  OPENINGS,
  RESERVED_STATIC_FILENAMES,
  getOpening,
  slugToFilename,
  assertOpeningsWellFormed,
};
