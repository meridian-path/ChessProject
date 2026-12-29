'use strict';

/**
 * One video lesson per opening on the tier list, with its creator. Titles,
 * names, lengths and channel links are YouTube's own, read on December 27,
 * 2026, and every creator here allows embedding. The King's Gambit one was
 * read on December 29, and whether it plays embedded wasn't checked. To swap
 * one, change its line; an opening without a line shows no video.
 */

const OPENING_VIDEOS = {
  'queens-gambit': { id: 'EWHYgn9fR10', minutes: 20, title: "Chess Openings: Learn to Play the Queen's Gambit!", channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'scotch-game': { id: 'wOmVdolCRGU', minutes: 32, title: 'Chess Openings: Learn to Play the Scotch Game!', channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'ruy-lopez': { id: 'xD0iTgHMQVQ', minutes: 14, title: 'Ruy Lopez Chess Opening Explained in 10 Minutes [TRAPS Included]', channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'london-system': { id: 'dMNnjwT0RPE', minutes: 21, title: 'London System Every Single Line Explained [Opening Crash Course]', channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'bishops-opening': { id: 'CmZKgWY--L8', minutes: 16, title: "Bishop's Opening Explained in 15 Minutes [Crash Course]", channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'center-game': { id: 'Zj8VqUXVmVw', minutes: 5, title: 'Chess Openings: A Quick Introduction to the Center Game!', channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'italian-game': { id: '0g0mrGTGe-E', minutes: 15, title: 'The Italian Game - Key Ideas, Concepts,  Main Lines (15-Minute Chess Opening Series)', channel: 'Chess Vibes', channelUrl: 'https://www.youtube.com/@ChessVibesOfficial' },
  'english-opening': { id: '3aedSwUI9UU', minutes: 38, title: 'Introduction to the English Opening', channel: 'Hanging Pawns', channelUrl: 'https://www.youtube.com/@HangingPawns' },
  'vienna-game': { id: 'x7NhxHm5qoI', minutes: 18, title: 'Win With 1.e4, Aggressive Chess Opening | Vienna Gambit', channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'zukertort-opening': { id: 'TGiv_JQtrHQ', minutes: 10, title: 'Learn the Reti Opening in 10 minutes | Easy Chess', channel: 'Arturs Neiksans', channelUrl: 'https://www.youtube.com/@GMNeiksans' },
  'bird-opening': { id: 'wtTk2pd1xlk', minutes: 41, title: 'Bird Opening: Ideas, Structures, Principles, Theory, Transpositions · Chess Openings', channel: 'Hanging Pawns', channelUrl: 'https://www.youtube.com/@HangingPawns' },
  'hungarian-opening': { id: 'GCUNGn4C754', minutes: 8, title: 'Chess Openings: Learn to Play the Hungarian Opening / King’s Fianchetto Opening!', channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'nimzo-larsen-attack': { id: 'vSs_aJO5RfY', minutes: 19, title: 'Learn the Larsen Opening (1.b3)', channel: 'ChessGeek', channelUrl: 'https://www.youtube.com/@ChessGeek1' },
  'caro-kann-defense': { id: 'HvER2idtW6M', minutes: 17, title: 'Learn the Caro-Kann in 15 Minutes [Chess Openings Crash Course]', channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'sicilian-defense': { id: 'qzydxPgPKzs', minutes: 6, title: 'Chess Openings: Sicilian Defense', channel: 'thechesswebsite', channelUrl: 'https://www.youtube.com/@chesswebsite' },
  'modern-defense': { id: 'duSooCtAfEs', minutes: 24, title: 'Chess Openings: Learn to Play the Modern Defense!', channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'owen-defense': { id: '2xRYNckGDig', minutes: 17, title: "SHOCK your opponents with 1...b6 | Chess Openings for Black | Owen's Defense", channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'englund-gambit': { id: 'TVZoDTVjg8Q', minutes: 31, title: 'Englund Gambit · Theory, Traps, Ideas, And How To Counter It', channel: 'Hanging Pawns', channelUrl: 'https://www.youtube.com/@HangingPawns' },
  'french-defense': { id: 'lQ6ZvyuNCJk', minutes: 13, title: 'Get started with the FRENCH DEFENCE | Chess Openings', channel: 'PowerPlayChess', channelUrl: 'https://www.youtube.com/@PowerPlayChess' },
  'pirc-defense': { id: 'tX6Ym8AFplU', minutes: 30, title: 'Chess Openings: Learn to Play the Pirc Defense!', channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'philidor-defense': { id: 'bZl0phd70l4', minutes: 11, title: 'How to Play the Philidor Defense || Lion Defense Structures || Chess Openings for Black', channel: 'NM Sean Lei', channelUrl: 'https://www.youtube.com/@NMSeanLei' },
  'scandinavian-defense': { id: 'sKoBj-kL0hg', minutes: 17, title: 'Learn the Scandinavian Defense in 15 Minutes [Chess Opening Crash Course]', channel: 'Remote Chess Academy', channelUrl: 'https://www.youtube.com/@GMIgorSmirnov' },
  'nimzowitsch-defense': { id: 'AcWPOrHLmu4', minutes: 31, title: 'Chess Openings: Learn to Play the Nimzowitsch Defense!', channel: 'The Chess Giant', channelUrl: 'https://www.youtube.com/@TheChessGiant' },
  'petrovs-defense': { id: 'x5W_KiH7quw', minutes: 10, title: 'The Petroff | Chess Opening Tutorial', channel: 'GM Huschenbeth', channelUrl: 'https://www.youtube.com/@GMHuschenbeth' },
  'alekhine-defense': { id: 'IFBT9I9JhUs', minutes: 11, title: 'The Alekhine Defense | Chess Opening Tutorial', channel: 'GM Huschenbeth', channelUrl: 'https://www.youtube.com/@GMHuschenbeth' },
  'queens-gambit-accepted': { id: '-FvJC_j5ZTY', minutes: 5, title: "Chess Openings: How to Play the Queen's Gambit Accepted", channel: 'Chess.com', channelUrl: 'https://www.youtube.com/@chess' },
  'queens-gambit-declined': { id: 'Vs78ZWvoB2U', minutes: 38, title: "Queen's Gambit Declined Repertoire for Black", channel: 'Hanging Pawns', channelUrl: 'https://www.youtube.com/@HangingPawns' },
  'slav-defense': { id: 'OnK3kuFs5Oc', minutes: 12, title: 'Chess Openings - How to Play the Slav Defense', channel: 'Chess.com', channelUrl: 'https://www.youtube.com/@chess' },
  'kings-gambit': { id: '92XYzS-vUOc', minutes: 10, title: "King's Gambit: Chess Opening Strategy, Moves & Ideas to WIN More Games | Accepted Variation", channel: 'Chess Talk', channelUrl: 'https://www.youtube.com/channel/UC6HDXr-sNPnWLF_Q-y3KduA' },
  'kings-gambit-accepted': { id: 'viCjnlf6ots', minutes: 10, title: "The King's Gambit Accepted explained by GM Ian", channel: 'Chessable', channelUrl: 'https://www.youtube.com/@Chessable' },
  'dutch-defense': { id: 'hVNzZi0EBfo', minutes: 18, title: 'Introduction to the Dutch Defense · Chess Openings', channel: 'Hanging Pawns', channelUrl: 'https://www.youtube.com/@HangingPawns' },
  'nimzo-indian-defense': { id: 'ZHzl8RpUyRo', minutes: 22, title: 'How to Play The Nimzo Indian | Step by Step!!', channel: 'Miodrag Perunovic', channelUrl: 'https://www.youtube.com/@MiodragPerunovicOfficial' },
  'kings-indian-defense': { id: 'bCmsHfrcBBc', minutes: 33, title: 'The King’s Indian Defense: Step by Step | Chess Lesson # 85', channel: 'NM Robert Ramirez', channelUrl: 'https://www.youtube.com/@NMRobertRamirez' },
};

module.exports = { OPENING_VIDEOS };
