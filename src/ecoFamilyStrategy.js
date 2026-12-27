'use strict';

/**
 * Real, hand-written strategic commentary for the T1 ECO family hub pages
 * and T2 ECO volume index pages (src/renderEcoPages.js) -- the AdSense
 * content-depth fix's part 2 (part 1: src/openings.js's `strategy` field on
 * the 12 T0 opening pages).
 *
 * A T1 family hub covers an entire family's variation tree (up to 391 named
 * lines for the Sicilian Defense), not one specific line the way a T0
 * opening page does -- so this commentary describes what differentiates the
 * FAMILY's own major branches from each other, not a single game plan. For
 * the 10 families that share a name with an existing T0 opening (e.g.
 * Sicilian Defense, Ruy Lopez), this is deliberately DIFFERENT content from
 * that T0 page's own `strategy` text: the T0 page argues for one specific
 * line's own idea, this page surveys how the family's several major named
 * branches actually differ from each other.
 *
 * FAMILY_STRATEGY is keyed by src/ecoFamilies.js's own slugifyFamilyName()
 * output, one entry per current T1 family (64, per that module's own
 * MIN_T1_LINES measurement against the real vendored dataset --
 * assertFamilyStrategyComplete() below fails loudly if that count ever changes without this file being
 * updated to match, the same floor openings.js's own
 * assertOpeningsWellFormed() applies to `strategy`).
 *
 * VOLUME_STRATEGY is keyed by ECO volume letter (A-E, src/renderEcoPages.js's
 * VOLUME_LABELS) -- 5 entries, not 7: the ECO classification itself has only
 * ever had 5 volumes (A-E), confirmed against VOLUME_LABELS' own key list
 * before writing this file, not assumed from an earlier task description
 * that guessed 7.
 */

const FAMILY_STRATEGY = {
  'alekhine-defense':
    "Black attacks the e4 pawn with a knight and hopes White will chase it. After 2.e5 Nd5 3.d4 d6 4.c4 Nb6 White has a big row of pawns in the middle, and Black's whole game is about showing that they need too much looking after. White can go all in with the Four Pawns Attack (5.f4). Strong players usually prefer 4.Nf3, the Modern Variation, where Black gets less to shoot at.",

  'benko-gambit':
    "Black gives up the b-pawn for good. Once it's gone, the rooks go to a8 and b8, the bishop goes to g7, and all three lean on White's a- and b-pawns. What makes the Benko odd is that Black is often happy to trade queens, because the pressure is still there in the endgame and White is still tied down.",

  'benko-gambit-accepted':
    "White has taken on b5 and Black offers another pawn with 4...a6. If White takes that one too, the bishop recaptures on a6 and Black's rooks get the a- and b-files to work on. White can also push 5.b6, which hands a pawn back and keeps the queenside closed. That's a common choice for people who don't want to spend the evening defending a2 and b2.",

  'benoni-defense':
    "With 2...c5 Black asks White to push d5, and White nearly always does. In the Modern Benoni Black follows with ...e6 and trades on d5. White then has an extra pawn in the center, Black has an extra pawn on the queenside, and the e-file is half open for Black's rook. White usually wants to push e5. Black wants ...b5. If White gets there first it can end quickly.",

  'bird-opening':
    "1.f4 is a Dutch Defense with colors reversed and a move extra. White controls e5 and usually develops with Nf3, e3 and Be2, often with b3 and Bb2 as well. The king is a little loose with the f-pawn gone from f2. Know what to do about 1...e5, From's Gambit, before you play this, because careless play there gets you mated in under ten moves.",

  'bishops-opening':
    "The bishop comes out before the knight, so the f-pawn can still move. White can go into an Italian with Nf3, a Vienna with Nc3, or something close to a King's Gambit with f4. Plenty of players use 2.Bc4 for a practical reason: it avoids Petrov's Defense, which Black can only play after 2.Nf3.",

  'blackmar-diemer-gambit':
    "White gives up a pawn on move two and follows it with Nc3 and f3 to get the pieces out fast. Then it's bishop to d3, queen to h4 by way of e1, castle, and go for the king. Engines don't believe in it and you won't see it in top tournaments. In blitz the person defending has all the hard moves to find.",

  'blackmar-diemer-gambit-accepted':
    "Black has taken twice and is a pawn up. White recaptures on f3, with the knight or, in the Ryder Gambit, with the queen at the cost of a second pawn. White has the half-open f-file and more pieces out. If Black survives to move twenty, the extra pawn starts to count, so White can't take it slowly.",

  'blackmar-diemer-gambit-declined':
    "Here Black ignores the f3 pawn and attacks d4 with 4...c5. White has to decide what to do about it right away, which takes some of the fun out of the gambit. There are other ways to say no, such as 4...e3 and 4...c6, but this one leads to the most open play.",

  'bogo-indian-defense':
    "White played 3.Nf3 to avoid the Nimzo-Indian, and Black gives the check anyway. White answers with 4.Bd2 or 4.Nbd2, a few pieces come off, and the game settles down. It suits players who like the Nimzo but don't want to learn the Queen's Indian for the days when White dodges it.",

  'caro-kann-defense':
    "Black plays 2...d5 next, and the variations are named for what White does about it. Pushing to e5 is the Advance, and Black goes after that pawn chain with ...c5. Trading on d5 is the Exchange, which is quieter, unless White adds c4 and it becomes the Panov, with an isolated queen's pawn and open lines. If White defends e4 with a knight, Black takes it and gets the Classical (4...Bf5) or one of its cousins.",

  'catalan-opening':
    "It's a Queen's Gambit with the bishop on g2. From there it looks down the long light-squared diagonal at Black's queenside, and that pressure can last thirty moves. Black often takes on c4. White usually gets the pawn back, though it can take a while, so you have to be patient about being a pawn down.",

  'center-game':
    "White opens the center at once, but after 2...exd4 3.Qxd4 Nc6 the queen has to move again. She normally drops back to e3, and White castles queenside. The Scotch Game gets the same pawn trade with a knight on d4 and no lost move, which is the reason you see it much more often.",

  'dutch-defense':
    "Black stops e4 from the first move and plans to attack on the kingside. There are three main setups. The Leningrad puts the bishop on g7, the Stonewall puts pawns on d5, e6 and f5, and the Classical develops with ...e6 and ...Be7. Moving the f-pawn does open the diagonal to the king, so check for Qh5+ tricks in the first few moves.",

  'english-opening':
    "White starts from the side with the c-pawn. If Black answers 1...e5 it's a Sicilian with colors reversed, and White is a move up. If Black answers 1...Nf6 or 1...e6 the game can turn into a Queen's Gambit or an Indian Defense as soon as White plays d4. That makes the English handy if you know those openings already and hard work if you don't.",

  'englund-gambit':
    "Black gives up a pawn on move one and hopes you haven't seen the trap. In the main line, 2.dxe5 Nc6 3.Nf3 Qe7 4.Bf4 Qb4+, White has to be careful with b2 and the back rank. White is simply better after correct play, and every opening book will tell you so. In club blitz it still scores close to even.",

  'four-knights-game':
    "All four knights are out by move three and the position is symmetrical. White picks the character from here. The Spanish (4.Bb5) and the Italian (4.Bc4) keep things calm, and 4.d4 gives the Scotch Four Knights. Then there's the Halloween Gambit, 4.Nxe5, where White gives up a whole knight for a pawn. It's unsound but it turns up in blitz.",

  'french-defense':
    "After 2.d4 d5 White has to do something about the e4 pawn, and that choice names the variation. The Advance is 3.e5. The Tarrasch is 3.Nd2, which avoids the pin. The Exchange, 3.exd5, frees Black's bad bishop and is usually the easiest for Black to meet. After 3.Nc3 Black can pin with 3...Bb4, the Winawer, or develop with 3...Nf6, the Classical.",

  'grob-opening':
    "White pushes the g-pawn two squares and puts a bishop on g2. If Black takes on g4 without thinking, c4 and Qb3 can win back more than a pawn. If Black just plays ...d5 and ...e5, White has weakened the kingside and has little to show. It usually comes last when engines rank White's first moves.",

  'grunfeld-defense':
    "Black lets White have the big center and starts attacking it on move three. The main line is 4.cxd5 Nxd5 5.e4 Nxc3 6.bxc3 Bg7, followed by ...c5. Every black piece then points at d4. White gets the space and has to prove the pawns are strong. There's a lot of theory here, and both sides need to know it.",

  'hungarian-opening':
    "White gets the bishop to g2 and waits to see what Black does. With a later c4 it's an English, with Nf3 and d3 it's a King's Indian Attack, and with d4 it can be a Catalan. You rarely get punished for 1.g3, and you don't put Black under any pressure with it either.",

  'indian-defense':
    "Black develops the knight and hasn't said yet where the pawns are going. After 2.c4, playing ...g6 gives a King's Indian or a Grünfeld, and playing ...e6 gives a Nimzo-Indian or a Queen's Indian. White has ways to avoid all of them. The London (2.Bf4) and the Trompowsky (2.Bg5) are two common ones.",

  'italian-game':
    "Black has two main answers. 3...Bc5 is the Giuoco Piano, and White can either go slowly with c3 and d3 or push d4 at once. 3...Nf6 is the Two Knights, where 4.Ng5 attacks f7 and Black usually gives up a pawn to get the pieces moving. The Evans Gambit (3...Bc5 4.b4) and the Fried Liver both live in this family.",

  'kadas-opening':
    "White moves the h-pawn two squares, which does nothing for the center or for castling. Some players follow with h5 and a rook lift to h3. Others play it as a joke. Put two pawns in the center and develop, and you'll be fine as Black.",

  'kings-gambit-accepted':
    "Black has the pawn and White has the open f-file, if White can ever get the f4 pawn off it. The usual move is 3.Nf3, which stops ...Qh4+. Black can hang on to the pawn with ...g5 and expect to be attacked, or give it back with ...d5 and get the pieces out. People have been arguing about which is right since the 1500s.",

  'kings-gambit-declined':
    "Black leaves the pawn alone and puts a bishop on c5, where it stops White from castling kingside for a while. There's also a trap: if White takes on e5, 3...Qh4+ wins at least a rook. White normally plays 3.Nf3, then c3 and d4 to push the bishop away.",

  'kings-indian-attack':
    "White plays Nf3, g3, Bg2, d3, castles, and only then looks at what Black has done. The follow-up is usually e4, and against ...e6 setups White often pushes to e5 and attacks the king. Fischer used it early in his career. Against the French you can get there from 1.e4 e6 2.d3, and a lot of people do that to skip the main lines.",

  'kings-indian-defense':
    "Black castles behind the g7 bishop and then plays ...e5. In the Classical (Nf3 and Be2) White attacks on the queenside, Black throws the f- and g-pawns at the king, and it comes down to who's faster. The Sämisch (f3) props up e4 and lets White castle the other way. The Four Pawns Attack takes as much space as the rules allow.",

  'kings-pawn-game':
    "This is the drawer for games that start 1.e4 and then don't fit a named opening. The Sicilian, the French and the Caro-Kann are filed under their own names, and so are the main 1...e5 openings. What's left is mostly odd second moves for White and early experiments by Black.",

  'latvian-gambit':
    "It's the King's Gambit played by Black, a move behind. Black attacks e4 on move two and opens the f-file toward White's king. White is better after 3.Nxe5, and it isn't very close if White knows the lines. Correspondence players have spent decades trying to make it work anyway.",

  'latvian-gambit-accepted':
    "White takes the pawn and Black pushes 3...e4 to kick the knight. After 4.Ne5 Black has to worry about Qh5+, since f7 is empty. Black gets quick development for the pawn if nothing goes wrong. Many White players choose 3.Nxe5 here because it asks more of Black.",

  'modern-defense':
    "Black puts the bishop on g7 before anything else and lets White take the center. Leaving the knight at home means White can't gain time by pushing e5 at it, which is the difference from the Pirc. Black will answer with ...c5, ...e5 or a queenside pawn push with ...a6 and ...b5. White gets a free hand for several moves, so it takes some nerve.",

  'neo-grunfeld-defense':
    "White's 3.f3 gets ready for e4, and Black plays ...d5 anyway. After 4.cxd5 Nxd5 5.e4 the knight goes back to b6, where in the normal Grünfeld it would trade itself on c3. White keeps a wide center and often castles queenside. The same name covers the lines where White plays g3 and Bg2.",

  'nimzo-indian-defense':
    "Black pins the knight and is ready to give a bishop for it. White's fourth move sets the tone. 4.Qc2 recaptures with the queen, so the pawns stay healthy, but it takes time. 4.e3 just develops. 4.a3 makes Black take right away, and White gets two bishops and a strong center with doubled c-pawns stuck in the middle of it.",

  'nimzo-larsen-attack':
    "The queen's bishop goes to b2 and controls e5. White wants Black to build a center there and then plans to pick at it with Nf3, e3 and Bb5. Bent Larsen played it against world-class opponents, and he lost a famous 17-move game to Spassky with it in 1970. You need to be comfortable giving Black the first word in the center.",

  'nimzowitsch-defense':
    "Black brings a knight out on move one and waits. If White plays 2.d4, Black answers 2...d5 or 2...e5 and the game leaves the usual openings early. If White plays 2.Nf3, Black can go back to normal chess with 2...e5. The c-pawn is stuck behind the knight, so Black's usual ...c5 break isn't available.",

  'old-indian-defense':
    "This is the King's Indian's quieter relative. Black plays ...d6, ...Nf6 and ...e5, but the dark-squared bishop goes to e7 and there's no fianchetto. Black gets a sturdy position without much room. You can learn it in an afternoon, and you'll need patience to win with it.",

  'owen-defense':
    "The bishop goes to b7 and attacks e4. White gets both center pawns for free, and Black hopes to make them awkward to defend with ...e6, ...Bb4 and ...c5. White has to keep e4 protected while developing. Grandmasters rarely play it, and club players often have no idea what to do against it.",

  'petrovs-defense':
    "Instead of defending e5, Black attacks e4. The main line goes 3.Nxe5 d6 4.Nf3 Nxe4. Don't skip 3...d6. If Black takes on e4 at once, White plays 4.Qe2, and moving the knight back to f6 loses the queen to 5.Nc6+. The positions are often symmetrical and hard to win, which is why it gets played in world championship matches.",

  'philidor-defense':
    "Black holds e5 with the d-pawn. It's a sturdy way to play, but the bishop on f8 is now stuck behind that pawn and White has more room. White plays 3.d4 and Black either takes or keeps the point with ...Nf6 and ...Nbd7. Paul Morphy's Opera Game, played in a box at the Paris opera in 1858, was a Philidor.",

  'pirc-defense':
    "Black plays ...d6, ...Nf6 and ...g6 and lets White fill the center. White can be modest with Nf3 and Be2, or go for the king with f4 (the Austrian Attack) or with Be3, Qd2 and Bh6. Black's counterplay comes from ...e5 or ...c5, and it has to come on time.",

  'polish-opening':
    "1.b4 grabs space on the queenside and clears b2 for the bishop. After 1...e5 2.Bb2 Black can take the b-pawn, and White takes on e5 in return. Tartakower called it the Orangutan in 1924, after a visit to the Bronx Zoo. It's perfectly playable and your opponent won't have prepared for it.",

  'ponziani-opening':
    "White plays c3 to get ready for d4. The trouble is that c3 is where the knight wanted to go, and Black has time for 3...d5 or 3...Nf6. It was taken seriously in the 1800s. These days it turns up mostly at club level, where knowing the first eight moves better than Black is worth something.",

  'pterodactyl-defense':
    "Black mixes a Sicilian ...c5 with a bishop on g7 and then brings the queen to a5. The queen and the bishop both put pressure on c3, and d4 needs looking after as well. It's rare enough that you can go years without facing it. White does fine by developing and not grabbing pawns.",

  'queens-gambit-accepted':
    "Black takes the pawn, and trying to keep it is a mistake. After 3.e3 b5 4.a4 Black's queenside falls apart. Good players take it to win time, then hit the center with ...c5 or ...e5 while White is getting the pawn back. White has a bit more space, and Black has no bad bishop to worry about.",

  'queens-gambit-declined':
    "Black props up d5 with the e-pawn. The bishop on c8 is shut in, and a lot of the variations are different answers to that problem. The Tartakower puts it on b7. Lasker's Defense swaps pieces to make room. White can take the question away with cxd5, the Exchange, and then push the b-pawn at Black's queenside.",

  'queens-indian-defense':
    "White has avoided the Nimzo-Indian by playing 3.Nf3, so Black puts a bishop on b7 to watch e4. White often answers with g3 and Bg2, and the two bishops face each other on the long diagonal. Black sometimes goes to a6 first to bother c4. It's hard to beat and also hard to win with.",

  'queens-indian-defense-with-e3':
    "White plays the modest 4.e3 and Black adds ...d5 to the usual ...b6 and ...Bb7. Both sides develop, castle, and then fight over whether someone's center pawn ends up isolated or hanging. Nothing happens by force here. Knowing where the pieces belong will help you more than knowing moves.",

  'queens-pawn-game':
    "These are the 1.d4 games where White leaves out c4. The London, the Colle and the Stonewall Attack are here, next to a good number of rare gambits. White gets a sound position that's easy to learn, and Black gets to equalize without much trouble if they know how to put a pawn on c5.",

  'rat-defense':
    "Black starts 1...d6 and White takes extra space with 2.f4. It often ends up as a Pirc or a Modern where White has gone for the Austrian Attack. Black can also answer 2...e5 or 2...d5 before White's center is ready. The name covers a mixed bag of lines that begin with ...d6.",

  'reti-opening':
    "White attacks d5 from the side with the c-pawn. Black can take it, push past with ...d4, or hold with ...e6 or ...c6. White usually follows with g3 and Bg2. Richard Réti beat Capablanca with 1.Nf3 in New York in 1924, which was Capablanca's first loss in eight years.",

  'richter-veresov-attack':
    "White puts the knight on c3, in front of the c-pawn, and pins on f6. The idea is to push e4 quickly, sometimes with f3 to help. If White gets e4 in, the attack can be fast. If Black stops it, the c-pawn is stuck behind the knight and White doesn't have much else to do.",

  'ruy-lopez':
    "Most games start 3...a6 4.Ba4 Nf6 5.O-O. If Black continues with ...Be7 and ...b5 it's the Closed Ruy Lopez, where both sides shuffle pieces for a long time before anything opens. The Marshall gives up a pawn for an attack. The Berlin, 3...Nf6, often trades queens by move eight. White can cut all of it short with 4.Bxc6, the Exchange.",

  'scandinavian-defense':
    "After 2.exd5 Black can take with the queen or wait. If 2...Qxd5 3.Nc3, the queen goes to a5, d6 or back to d8, and each has its fans. Or Black plays 2...Nf6 and takes with the knight later, which keeps the queen at home. White can try to hold the d5 pawn with c4, and then Black gets a gambit with ...e6 or ...c6.",

  'scotch-game':
    "After 3...exd4 4.Nxd4 Black usually picks 4...Nf6 or 4...Bc5. The first leads to the Mieses line, 5.Nxc6 bxc6 6.e5, which Kasparov brought back in 1990. The second attacks d4 right away. White can also leave the pawn alone and play 4.Bc4 or 4.c3, the Scotch Gambit and the Göring Gambit.",

  'semi-slav-defense':
    "Black has pawns on both c6 and e6, so d5 isn't going anywhere, but the light-squared bishop is locked in behind them. The fix is to take on c4 and push ...b5, and that's the Meran. If White pins with 5.Bg5, Black can take the pawn and hang on to it. That's the Botvinnik, and it gets wild enough that people memorize it past move twenty.",

  'sicilian-defense':
    "In the Open Sicilian White plays Nf3 and d4, and Black chooses a setup: the Najdorf, the Dragon, the Sveshnikov and several more. That's where most of the theory is. White can avoid it. The Alapin is 2.c3, the Closed is 2.Nc3 with g3, the Smith-Morra gives up a pawn, and the Rossolimo puts a bishop on b5. At club level you'll face those at least as often.",

  'slav-defense':
    "Black holds d5 with the c-pawn, and the bishop on c8 can still get out. In the main line Black takes on c4 and plays ...Bf5 after White's a4. The Chebanenko plays a quiet ...a6 first. The Exchange (3.cxd5) is symmetrical and has a drawish name, although a player who knows it can still press for a long time.",

  'tarrasch-defense':
    "Black pushes ...c5 and accepts an isolated d-pawn. In return the bishops come out easily and the rooks get the c- and e-files. White usually puts a bishop on g2 to aim at the d-pawn. Siegbert Tarrasch thought this was the only correct answer to the Queen's Gambit. Hardly anyone agrees with him now, and it's still a decent choice.",

  'trompowsky-attack':
    "White goes for the knight on move two, so Black never gets to play the Indian Defense they prepared. Black can let White double the pawns, jump to e4, or protect with ...e6. If you play 1.d4 and are tired of King's Indians, it saves a lot of study. Black does get a comfortable game with good moves.",

  'van-geet-opening':
    "The knight comes out to c3, where it covers d5. If Black answers 1...e5 it can become a Vienna, and 1...d5 2.e4 is a strange kind of open game. The knight blocks the c-pawn, so you don't get a normal queen's pawn opening out of it. It's also called the Dunst, among several other names.",

  'vienna-gambit-with-max-lange-defense':
    "Black has brought out the queen's knight and White plays f4. If Black takes, it's a King's Gambit where both sides already have a knight out. White usually continues 4.Nf3, and Black can defend the pawn with ...g5. Some very old and very silly gambits grow out of this position, and the Steinitz, 4.d4, lets Black give a check on h4.",

  'vienna-game':
    "White develops the queen's knight and keeps the f-pawn free. After 2...Nf6 White can play 3.f4 for a better version of the King's Gambit, or 3.Bc4 for something closer to an Italian. Black's best answer to 3.f4 is 3...d5. Plenty of people don't know that, and taking on f4 lets White push e5 and send the knight home.",

  'zukertort-opening':
    "1.Nf3 stops 1...e5 and gives nothing away. White can follow with d4, c4 or g3 and end up in almost any queen's pawn opening, and people often use the move order to dodge something they don't like. If you only play 1.e4 it won't help you much, except that 1...c5 2.e4 is a normal Sicilian.",
};

const VOLUME_STRATEGY = {
  A: "Volume A collects what doesn't fit elsewhere. It starts with the flank openings, where White begins 1.c4, 1.Nf3, 1.b3 or something stranger. The second half is 1.d4 with an unusual answer, so the Dutch, the Benoni, the Benko and the Old Indian are all here. The Trompowsky is in this volume as well.",
  B: "Volume B is 1.e4 met by anything except 1...e5 and the French. The Sicilian takes up most of it, from B20 to B99. The Caro-Kann has B10 to B19, and the Scandinavian, the Alekhine, the Pirc and the Modern share the codes before that.",
  C: "Volume C starts with the French Defense, which has the first twenty codes. Everything after that is 1.e4 e5. The Ruy Lopez alone runs from C60 to C99, and the Italian, the Scotch, Petrov's Defense and the King's Gambit fill the codes in between.",
  D: "Volume D is mostly 1.d4 d5. The Queen's Gambit and its relatives make up the bulk of it, including the Slav, the Semi-Slav and the Tarrasch. The Grünfeld is filed at the end, from D70 on. Most people would call it an Indian Defense, but Black does play ...d5.",
  E: "Volume E covers 1.d4 Nf6 2.c4 when Black continues with ...e6 or ...g6. The Catalan comes first, then the Bogo-Indian, the Queen's Indian and the Nimzo-Indian. The King's Indian has everything from E60 to the end.",
};

/**
 * Build-time floor (same reasoning as src/openings.js's own
 * assertOpeningsWellFormed -- catches an empty/missing/truncated entry, not
 * "is this good commentary," which is a human/review judgment): throws if
 * any T1 family slug or VOLUME_LABELS key is missing a real entry, or if the
 * real T1 family count has drifted from what this file was written against
 * (64) without a matching update here.
 *
 * @param {string[]} t1Slugs every current T1 family's slug (ecoFamilies.t1Families().map(f => f.slug))
 * @param {string[]} volumeKeys every current ECO volume letter (Object.keys(VOLUME_LABELS))
 */
function assertFamilyStrategyComplete(t1Slugs, volumeKeys) {
  if (t1Slugs.length !== 64) {
    throw new Error(`ecoFamilyStrategy: expected exactly 64 T1 families (this file's own measured baseline), found ${t1Slugs.length} -- add/remove FAMILY_STRATEGY entries to match before building.`);
  }
  for (const slug of t1Slugs) {
    const text = FAMILY_STRATEGY[slug];
    if (typeof text !== 'string' || text.trim().length < 120) {
      throw new Error(`ecoFamilyStrategy: T1 family "${slug}" is missing real strategy commentary (or it's suspiciously short)`);
    }
  }
  for (const volume of volumeKeys) {
    const text = VOLUME_STRATEGY[volume];
    if (typeof text !== 'string' || text.trim().length < 120) {
      throw new Error(`ecoFamilyStrategy: ECO volume "${volume}" is missing real strategy commentary (or it's suspiciously short)`);
    }
  }
}

module.exports = {
  FAMILY_STRATEGY,
  VOLUME_STRATEGY,
  assertFamilyStrategyComplete,
};
