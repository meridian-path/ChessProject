'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { Walker } = require('./fastWalk');
const { visitsOfBatch } = require('./visits');
const { countVisits } = require('./countVisits');

/** What a worker can be asked to do. */
function createJobs({ maxPlies }) {
  const walker = new Walker({ maxPlies });
  return { walk: (batch) => visitsOfBatch(walker, batch), count: countVisits };
}

if (parentPort && workerData && workerData.maxPlies !== undefined) {
  const jobs = createJobs(workerData);
  parentPort.on('message', ({ id, job, input }) => {
    const result = jobs[job](input);
    // The visits are handed over, not copied: they are most of what passes between the threads.
    parentPort.postMessage({ id, result }, result.words ? [result.words.buffer, result.starts.buffer] : []);
  });
}

module.exports = { createJobs };
