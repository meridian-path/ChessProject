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
      'In both, Black spends the first move getting ready for ...d5. What separates them is the bishop on c8. The Caro-Kann puts the pawn on c6 so the bishop can come out before Black plays ...e6. In the French the pawn is already on e6, and the bishop can be stuck behind it until the endgame.',
      'The French gets its counterplay going sooner, because the c-pawn hasn’t moved yet and ...c5 comes in one go. Caro-Kann players have to spend a second move on it. The endgames tend to be comfortable, though.',
    ],
    pickA: 'you hate having a bad bishop and don’t mind a bit less space.',
    pickB: 'you like knowing what your plan is and can live with a bad bishop.',
  },
  {
    a: 'caro-kann-defense', b: 'sicilian-defense', slug: 'caro-kann-vs-sicilian-defense', short: ['Caro-Kann', 'Sicilian'],
    text: [
      'The Caro-Kann puts a pawn on d5 and tries to get a sound position out of the opening. The Sicilian lets White have more of the center and goes for the queenside, and White often goes for the king while that’s happening.',
      'You’ll have to learn a lot more for the Sicilian. Besides the main lines with 2. Nf3 and 3. d4 there’s the Alapin, the Closed, the Smith-Morra, and at club level a lot of 2. Bc4. The Caro-Kann has maybe four variations you need, and if you forget one you’re usually just a bit worse.',
    ],
    pickA: 'you don’t have much time to study and want a playable position every game.',
    pickB: 'you want to win with Black and you’ll enjoy learning the lines.',
  },
  {
    a: 'french-defense', b: 'sicilian-defense', slug: 'french-defense-vs-sicilian-defense', short: ['French', 'Sicilian'],
    text: [
      'After 1. e4 e6 2. d4 d5 the pawns in the middle often lock. White then plays on the kingside and Black on the queenside, and that stays true for most of the game. In the Sicilian Black swaps the c-pawn for White’s d-pawn, Black gets the half-open c-file, and what you do next depends a lot on which variation it is.',
      'You can get by in the French by understanding the plans. The Sicilian is less forgiving. If White is attacking your king and you don’t know the moves, understanding the position won’t always save you.',
    ],
    pickA: 'you’d like to learn one kind of position well.',
    pickB: 'you like open positions where both kings can get attacked.',
  },
  {
    a: 'caro-kann-defense', b: 'scandinavian-defense', slug: 'caro-kann-vs-scandinavian-defense', short: ['Caro-Kann', 'Scandinavian'],
    text: [
      'Both openings go after e4 with ...d5. The Scandinavian plays it on move one, and then after 2. exd5 Qxd5 White gains time by attacking the queen. The Caro-Kann plays ...c6 first so that a pawn can recapture on d5.',
      'The good thing about the Scandinavian is that you nearly always get it. White has very little choice after 1...d5. Black normally ends up with pawns on c6 and e6, which is a Caro-Kann structure, so if you start with the Scandinavian you can switch later without learning everything again.',
    ],
    pickA: 'you’re willing to learn a few more lines and keep your queen at home.',
    pickB: 'you want something against 1. e4 that you can learn this week.',
  },
  {
    a: 'scandinavian-defense', b: 'sicilian-defense', slug: 'scandinavian-defense-vs-sicilian-defense', short: ['Scandinavian', 'Sicilian'],
    text: [
      'The Scandinavian is about the least work you can do against 1. e4, and the Sicilian is about the most. In one White has two or three sensible replies. In the other White has a dozen setups to pick from, and whole books get written about single variations.',
      'If you do the work, you get complicated positions where Black can play for a win. Scandinavian positions are safer and a little cramped. White is slightly ahead in development, so you have to be careful for the first ten moves or so.',
    ],
    pickA: 'you’d rather study something other than openings.',
    pickB: 'you have time to study and want winning chances with Black.',
  },
  {
    a: 'italian-game', b: 'ruy-lopez', slug: 'italian-game-vs-ruy-lopez', short: ['Italian', 'Ruy Lopez'],
    text: [
      'The only difference is where the bishop goes on move three. On c4 it attacks f7, which is Black’s weak spot before castling. On b5 it bothers the knight that defends e5.',
      'In the Italian you can win quickly if Black isn’t careful, since there’s a target from the start. The Ruy Lopez takes longer to do anything. White builds up slowly and there’s a lot more to know, partly because Black can choose between so many systems, such as the Berlin with 3...Nf6.',
    ],
    pickA: 'you want to attack something early.',
    pickB: 'you like long games and don’t mind reading a book about it.',
  },
  {
    a: 'italian-game', b: 'scotch-game', slug: 'italian-game-vs-scotch-game', short: ['Italian', 'Scotch'],
    text: [
      'Both start 1. e4 e5 2. Nf3 Nc6. The Italian brings out the bishop and leaves the center alone for now, sometimes for the whole game. The Scotch plays 3. d4 right away, and after 3...exd4 4. Nxd4 there’s a white knight in the middle of the board.',
      'You’ll get your preparation on the board more often with the Scotch, because the trade on d4 doesn’t leave Black many options. In the Italian Black chooses between 3...Bc5 and 3...Nf6. They lead to very different games and you need to be ready for both.',
    ],
    pickA: 'you like to castle first and start something later.',
    pickB: 'you want the center open and less to prepare.',
  },
  {
    a: 'ruy-lopez', b: 'scotch-game', slug: 'ruy-lopez-vs-scotch-game', short: ['Ruy Lopez', 'Scotch'],
    text: [
      'They’re the same until move three. In the Ruy Lopez Black’s e5 pawn stays under pressure for a long time and the center may not open until move fifteen. In the Scotch it opens right away and you can see what kind of game it will be by move five.',
      'The Scotch is much less to learn. If you play the Ruy Lopez you have to be ready for the Berlin, the Closed lines, the Marshall and a few others, and knowing one of them doesn’t help you much with the next.',
    ],
    pickA: 'you like slow games and have time to learn a big opening.',
    pickB: 'you want something active that takes a few evenings to learn.',
  },
  {
    a: 'london-system', b: 'queens-gambit', slug: 'london-system-vs-queens-gambit', short: ['London', 'Queen’s Gambit'],
    text: [
      'Both begin with 1. d4. The Queen’s Gambit then plays c4 and tries to get Black’s d-pawn out of the way. The London brings the bishop to f4, puts pawns on e3 and c3, and does much the same whatever Black plays.',
      'You can learn the London in a day. After a hundred games with it some people get bored, and Black is under less pressure than after 2. c4. With the Queen’s Gambit you need to know something about ...dxc4, ...e6 and ...c6, which are three different openings for Black, and in return you get more space.',
    ],
    pickA: 'you want the same setup every game.',
    pickB: 'you want more out of the white pieces and have some time to put in.',
  },
  {
    a: 'italian-game', b: 'london-system', slug: 'italian-game-vs-london-system', short: ['Italian', 'London'],
    text: [
      'The first question is whether you want to play 1. e4 or 1. d4. You only get an Italian if Black answers 1...e5, so you’ll need something against the Sicilian, the French and the Caro-Kann as well. With the London you know your setup before the game starts.',
      'Coaches often tell beginners to play 1. e4 because the open games are good practice for tactics. The London’s case is that you save all that time. The games are quieter and you won’t get surprised as often.',
    ],
    pickA: 'you want the tactics practice and can put up with learning a few defenses.',
    pickB: 'you want one plan for nearly everything.',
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
