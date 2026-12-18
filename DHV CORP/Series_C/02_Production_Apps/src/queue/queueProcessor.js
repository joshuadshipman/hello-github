'use strict';

const { validateResolution, ResolutionError } = require('../imageGate/validateResolution');

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 20;

// Jobs currently being validated, keyed by absolute image path. Guards against
// two workers picking up the same job concurrently (see brief risk #3).
const inProgress = new Set();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs the resolution gate for one image, retrying on ResolutionError with
 * exponential back-off up to MAX_ATTEMPTS before marking the job permanently
 * failed. Non-resolution errors (corrupt files, unreadable formats) are
 * treated as retryable too, per brief risk #1.
 */
async function processImage(imagePath) {
  if (inProgress.has(imagePath)) {
    console.log(`Queue: skipped ${imagePath} - already in-progress`);
    return { status: 'skipped', imagePath };
  }
  inProgress.add(imagePath);

  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const { width, height } = validateResolution(imagePath);
        console.log(`Queue: processed ${basename(imagePath)} successfully (${width}x${height})`);
        return { status: 'processed', imagePath, width, height };
      } catch (err) {
        const reason = err instanceof ResolutionError ? err.message : `error: ${err.message}`;
        if (attempt < MAX_ATTEMPTS) {
          console.log(`Queue: failed ${basename(imagePath)} - retry ${attempt}/${MAX_ATTEMPTS} (${reason})`);
          await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1));
        } else {
          console.log(`Queue: permanently failed ${basename(imagePath)} after ${MAX_ATTEMPTS} attempts (${reason})`);
          return { status: 'failed', imagePath, reason };
        }
      }
    }
  } finally {
    inProgress.delete(imagePath);
  }
}

function basename(p) {
  return p.split(/[\\/]/).pop();
}

async function main() {
  const args = process.argv.slice(2);
  const imageIdx = args.indexOf('--image');
  if (imageIdx === -1 || !args[imageIdx + 1]) {
    console.error('Usage: node queueProcessor.js --image <path>');
    process.exit(2);
  }
  const result = await processImage(args[imageIdx + 1]);
  process.exit(result.status === 'processed' ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = { processImage };
