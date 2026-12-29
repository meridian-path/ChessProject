'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { createJobs } = require('./walkWorker');

/**
 * Walks batches of games, and later counts the files of visits, on several
 * cores. Nothing starts until the first job arrives, and `size: 0` does the
 * work right here instead.
 */
class WalkPool {
  constructor({ size, maxPlies }) {
    this.size = size;
    this.maxPlies = maxPlies;
    this.workers = null;
    this.waiting = new Map();
    this.nextId = 0;
    this.failure = null;
  }

  _fail(err) {
    this.failure = this.failure || err;
    for (const { reject } of this.waiting.values()) reject(this.failure);
    this.waiting.clear();
  }

  _start() {
    this.workers = Array.from({ length: this.size }, () => {
      const worker = new Worker(path.join(__dirname, 'walkWorker.js'), { workerData: { maxPlies: this.maxPlies } });
      worker.on('message', ({ id, result }) => {
        const job = this.waiting.get(id);
        this.waiting.delete(id);
        if (job) job.resolve(result);
      });
      worker.on('error', (err) => this._fail(err));
      worker.on('exit', (code) => { if (code !== 0 && !this.closed) this._fail(new Error(`a counting worker stopped with code ${code}`)); });
      return worker;
    });
  }

  async _run(job, input) {
    if (this.failure) throw this.failure;
    if (this.size === 0) {
      this.local = this.local || createJobs({ maxPlies: this.maxPlies });
      return this.local[job](input);
    }
    if (!this.workers) this._start();
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.workers[id % this.size].postMessage({ id, job, input });
    });
  }

  /** @returns {Promise<object>} visitsOfBatch()'s result. */
  walk(batch) { return this._run('walk', batch); }

  /** @returns {Promise<object>} countVisits()'s result. */
  count(args) { return this._run('count', args); }

  async close() {
    this.closed = true;
    if (this.workers) await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

module.exports = { WalkPool };
