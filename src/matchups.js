'use strict';

/**
 * The openings people actually hesitate between. Each pair gets a page with
 * both openings' numbers at every rating and a written answer to the real
 * question, which is what kind of game each one leads to. Hand-picked and
 * hand-written: a pair is only here if both sides have enough games to
 * compare and there is something to say about the choice.
 */

const MATCHUPS = [
  {
    a: 'caro-kann-defense', b: 'french-defense', slug: 'caro-kann-vs-french-defense', short: ['Caro-Kann', 'French'],
    text: [
      'Both answer 1. e4 by preparing ...d5, so Black gets a pawn in the center without allowing open, tactical play. The difference is one bishop. In the Caro-Kann the pawn goes to c6, which leaves the c8 bishop free to come out before Black plays ...e6. In the French the pawn goes to e6 and that bishop often stays shut in for the whole middlegame.',
      'In return the French hits back sooner. Black attacks the base of White’s center with ...c5 right away, and wins a lot of games on the queenside. The Caro-Kann is slower and sturdier, and its endgames tend to be comfortable.',
    ],
    pickA: 'you want a solid structure with no problem piece, and you don’t mind having less space.',
    pickB: 'you like closed positions with a clear plan, and can live with a passive bishop for a while.',
  },
  {
    a: 'caro-kann-defense', b: 'sicilian-defense', slug: 'caro-kann-vs-sicilian-defense', short: ['Caro-Kann', 'Sicilian'],
    text: [
      'This is a choice between two temperaments. The Caro-Kann meets 1. e4 head on with ...d5 and aims for a sound position. The Sicilian lets White have the center and more space, and fights for the initiative on the other side of the board.',
      'The amount to learn is very different too. White has many serious tries against the Sicilian, from the main lines after 2. Nf3 and 3. d4 to the Alapin, the Closed Sicilian and the Smith-Morra Gambit, and each asks for its own answer. The Caro-Kann has fewer branches, and a mistake in one usually costs less.',
    ],
    pickA: 'you have limited time to study and want to reach a playable middlegame every time.',
    pickB: 'you want to play for a win with Black and enjoy sharp positions enough to learn them.',
  },
  {
    a: 'french-defense', b: 'sicilian-defense', slug: 'french-defense-vs-sicilian-defense', short: ['French', 'Sicilian'],
    text: [
      'The French closes the position and the Sicilian opens it. After 1. e4 e6 2. d4 d5 the pawns usually lock, and both players know where they are supposed to attack: Black on the queenside, White on the kingside. After 1. e4 c5 Black trades a side pawn for a center pawn, files open, and the plans depend much more on the exact variation.',
      'That makes the French easier to play from understanding alone. In the Sicilian, knowing the moves matters more, because the attacks come quickly for both sides.',
    ],
    pickA: 'you would rather understand one pawn structure deeply than memorize many lines.',
    pickB: 'you like open files, races and unbalanced positions.',
  },
  {
    a: 'caro-kann-defense', b: 'scandinavian-defense', slug: 'caro-kann-vs-scandinavian-defense', short: ['Caro-Kann', 'Scandinavian'],
    text: [
      'Both challenge the e4 pawn with ...d5. The Scandinavian does it on move one, the Caro-Kann prepares it with ...c6 first. That single move is most of the difference: after 1. e4 d5 2. exd5 Qxd5 the black queen is out early and White gains time by attacking it.',
      'The Scandinavian repays that with simplicity. Black decides the opening on move one, so White’s pet lines never appear. The pawn structure that follows often looks like a Caro-Kann anyway, with pawns on c6 and e6, so moving from one to the other later is easy.',
    ],
    pickA: 'you want the sturdier version of the same structure and will learn a few more lines for it.',
    pickB: 'you want one opening you can learn this week and play against every 1. e4.',
  },
  {
    a: 'scandinavian-defense', b: 'sicilian-defense', slug: 'scandinavian-defense-vs-sicilian-defense', short: ['Scandinavian', 'Sicilian'],
    text: [
      'These two sit at opposite ends of the work scale. The Scandinavian forces matters on move one and needs a handful of lines. The Sicilian is the most studied defense there is, and White can choose between a dozen setups.',
      'What the extra work buys is imbalance. The Sicilian gives Black real winning chances in complicated positions. The Scandinavian gives Black a safe, slightly cramped game where White’s small lead in development has to be respected.',
    ],
    pickA: 'you would rather spend your study time on tactics and endgames than on openings.',
    pickB: 'openings are the part of the game you enjoy studying.',
  },
  {
    a: 'italian-game', b: 'ruy-lopez', slug: 'italian-game-vs-ruy-lopez', short: ['Italian', 'Ruy Lopez'],
    text: [
      'The first five moves are the same except for where the bishop lands. In the Italian it goes to c4 and looks straight at f7, the weakest square near Black’s king. In the Ruy Lopez it goes to b5 and leans on the knight that defends e5.',
      'The Italian’s ideas show up faster: quick castling, a direct target and tactics that punish careless replies. The Ruy Lopez builds pressure over many moves, and its main lines run deep. Black also has more ways to change the subject, such as the Berlin with 3...Nf6.',
    ],
    pickA: 'you want natural development with a clear target from move three.',
    pickB: 'you like long maneuvering games and an opening you can keep growing into.',
  },
  {
    a: 'italian-game', b: 'scotch-game', slug: 'italian-game-vs-scotch-game', short: ['Italian', 'Scotch'],
    text: [
      'After 1. e4 e5 2. Nf3 Nc6 the Italian develops first and opens the center later, or never. The Scotch opens it at once with 3. d4, and after 3...exd4 4. Nxd4 White has a knight in the middle of the board by move four.',
      'The Scotch gives you the kind of position you prepared more often, because the early trade removes most of Black’s choices. In the Italian Black can pick between the solid 3...Bc5 and the sharp 3...Nf6, so White needs an answer to both.',
    ],
    pickA: 'you prefer to keep the tension and castle before anything happens.',
    pickB: 'you want open lines quickly and fewer side lines to prepare for.',
  },
  {
    a: 'ruy-lopez', b: 'scotch-game', slug: 'ruy-lopez-vs-scotch-game', short: ['Ruy Lopez', 'Scotch'],
    text: [
      'Both start 1. e4 e5 2. Nf3 Nc6 and then disagree about hurry. The Ruy Lopez keeps the center closed and asks Black to defend e5 for a long time. The Scotch trades in the center on move three and settles the structure immediately.',
      'For study time the Scotch is the cheaper choice. The Ruy Lopez has several complete systems for Black, among them the Berlin, the Closed lines and the Marshall Attack, and each needs its own preparation.',
    ],
    pickA: 'you are happy to learn a large opening slowly and play long strategic games.',
    pickB: 'you want an active opening you can prepare in a few evenings.',
  },
  {
    a: 'london-system', b: 'queens-gambit', slug: 'london-system-vs-queens-gambit', short: ['London', 'Queen’s Gambit'],
    text: [
      'Both begin 1. d4, but only one of them starts a fight. The Queen’s Gambit offers the c-pawn on move two to pull Black away from the center. The London puts the bishop on f4, builds a small pyramid of pawns with e3 and c3, and plays nearly the same setup whatever Black does.',
      'That is the London’s appeal and its limit. You can learn it in a day, and you will know the plans every game. The Queen’s Gambit takes more space and asks harder questions, but you need separate answers for ...dxc4, ...e6 and ...c6.',
    ],
    pickA: 'you want the same comfortable setup in every game.',
    pickB: 'you want more space and pressure, and will learn three replies to get it.',
  },
  {
    a: 'italian-game', b: 'london-system', slug: 'italian-game-vs-london-system', short: ['Italian', 'London'],
    text: [
      'This is really a choice between 1. e4 and 1. d4. The London lets you decide your setup before the game starts. The Italian needs Black’s cooperation: it only appears after 1. e4 e5 2. Nf3 Nc6, so you also need something ready for the Sicilian, the French and the Caro-Kann.',
      'The Italian teaches more, because its games are open and tactical and mistakes get punished in the open. The London is a time saver: one system, quiet middlegames, few surprises.',
    ],
    pickA: 'you want to get better at tactics and are willing to meet several defenses.',
    pickB: 'you want one plan against almost everything and to spend your time elsewhere.',
  },
];

function matchupFile(m) {
  return `${m.slug}.html`;
}

/** Every page that has the given opening on one side of it. */
function matchupsFor(slug) {
  return MATCHUPS.filter((m) => m.a === slug || m.b === slug).map((m) => ({
    file: matchupFile(m),
    label: `${m.short[0]} vs ${m.short[1]}`,
  }));
}

module.exports = { MATCHUPS, matchupFile, matchupsFor };
