'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { createWalker } = require('./fastWalk');

/**
 * Walks batches of games on several cores. Nothing starts until the first
 * batch arrives, and `size: 0` does the work right here instead.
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
      worker.on('message', ({ id, walked }) => {
        const job = this.waiting.get(id);
        this.waiting.delete(id);
        if (job) job.resolve(walked);
      });
      worker.on('error', (err) => this._fail(err));
      worker.on('exit', (code) => { if (code !== 0 && !this.closed) this._fail(new Error(`a counting worker stopped with code ${code}`)); });
      return worker;
    });
  }

  /** @param {string[][]} games each game's moves. @returns {Promise<string[][]>} */
  walk(games) {
    if (this.failure) return Promise.reject(this.failure);
    if (this.size === 0) {
      this.local = this.local || createWalker({ maxPlies: this.maxPlies });
      return Promise.resolve(games.map(this.local));
    }
    if (!this.workers) this._start();
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.workers[id % this.size].postMessage({ id, games });
    });
  }

  async close() {
    this.closed = true;
    if (this.workers) await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

module.exports = { WalkPool };
