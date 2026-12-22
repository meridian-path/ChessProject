'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { createWalker } = require('./fastWalk');

const walk = createWalker(workerData);
parentPort.on('message', ({ id, games }) => parentPort.postMessage({ id, walked: games.map(walk) }));
