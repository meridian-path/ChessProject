# data/rep/ -- WS-1 band-meta shard dataset

Written by `scripts/buildBandShards.js`, read at runtime by
`src/browser/bandData.client.js` (the repertoire builder, the report on your
games, and practice). Committed to git, unlike `data/aggregates/` (see the
repo root `.gitignore`'s own comment): it's small enough, about 2.3 MB for
every rating, and a deploy then never depends on this step having run.

Each rating has a `root.json` with the first two half-moves, and one file for
each pair of first moves (`e2e4-e7e5.json`) with everything after them, down
to 50 games or eight moves. The script's header says how positions that
several move orders reach are filed.

## Why it must come from data/aggregates/ -- 2026-08-16 incident

This directory once held real (if wrongly-scoped) crawl output that was
removed as part of fixing a
data-integrity bug: `repertoire.html` and `repertoire-builder.html` showed a
~6,900x-different games-count for the identical rating band and move. Both
numbers were genuinely real and correctly rating/pool-filtered -- the
mismatch was that they came from two INCOMPARABLE scopes:

- `repertoire.html` is built from `data/aggregates/`, this project's own
  one-month dump ingest (see that directory and `src/explorerSource.js`).
- The previously-committed `data/rep/` was crawled directly against the
  live Lichess Opening Explorer API, which reports Lichess's own **all-time
  cumulative** total for each rating bucket -- correct, but scoped over years
  of games rather than one month, and therefore not a number that can be
  compared position-for-position against the dump-derived pages.

`scripts/buildBandShards.js` can't use the live API at all now. It needs
`data/aggregates/` (or `--aggregates-dir`), so this dataset and
`repertoire.html`'s numbers always come from the same source.

## Regenerating this dataset

1. Get a real `data/aggregates/` on disk -- either run the ingest pipeline
   (`scripts/ingestDump.js`, needs a real Lichess database dump) or download
   and extract the current `data-<month>` GitHub Release asset the same way
   `.github/workflows/deploy-pages.yml`'s "Download aggregate data release"
   step does.
2. `node scripts/buildBandShards.js` (a few seconds). It replaces every
   rating's files, so openings that fell under 50 games don't linger.
3. `node scripts/verifyBandShards.js data/rep` to check the output.
4. Commit the resulting `data/rep/<band>/*.json` and `data/rep/manifest.json`.

Run this again whenever a new month of games is released, or the builder
will show older counts than the rest of the site. Without these files,
`repertoire-builder.html`'s table says the scores didn't load (see
`src/browser/bandData.client.js`'s `coverage: 'unavailable'` path) rather
than showing a number from the wrong scope.
