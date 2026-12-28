'use strict';

/** "the Italian Game", but "Queen's Gambit" and "Petrov's Defense" the way people say them. */
function withThe(name) {
  return /^(?!King|Queen|Bishop|Knight|Rook)[A-Z]\w*['’]s /.test(name) ? name : `the ${name}`;
}

module.exports = { withThe };
