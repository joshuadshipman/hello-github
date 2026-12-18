/**
 * Multi-Core Parallel Audio Processor & MP3 Encoder
 * Speeds up 300-call audio processing across available CPU cores
 */

'use strict';

const path = require('path');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

if (!isMainThread) {
  // Worker Thread Execution
  const { items, wavDir, mp3Dir } = workerData;
  const { degradeAcousticWav, encodeWavToMp3 } = require('./audio_processor');
  const fs = require('fs');
  const crypto = require('crypto');

  function sha256File(filePath) {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  }

  const results = [];
  for (const item of items) {
    const wavPath = path.join(wavDir, `${item.callId}.wav`);
    const mp3Path = path.join(mp3Dir, `${item.callId}.mp3`);

    if (item.scenarioGroup === 'adversarial_noisy_asr') {
      degradeAcousticWav(wavPath, item.callerProfile.acousticProfile);
    }

    encodeWavToMp3(wavPath, mp3Path, 32);

    const wavStat = fs.statSync(wavPath);
    const mp3Stat = fs.statSync(mp3Path);

    results.push({
      callId: item.callId,
      wavSizeBytes: wavStat.size,
      mp3SizeBytes: mp3Stat.size,
      wavSha256: sha256File(wavPath),
      mp3Sha256: sha256File(mp3Path)
    });
  }

  parentPort.postMessage({ status: 'done', results });
} else {
  // Main Thread Orchestrator
  async function runParallelProcessing(allCases, wavDir, mp3Dir, maxWorkers = 8) {
    const numWorkers = Math.min(maxWorkers, os.cpus().length || 4);
    const chunkSize = Math.ceil(allCases.length / numWorkers);

    const promises = [];
    for (let i = 0; i < numWorkers; i++) {
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, allCases.length);
      const items = allCases.slice(start, end);

      if (items.length === 0) continue;

      const p = new Promise((resolve, reject) => {
        const worker = new Worker(__filename, {
          workerData: { items, wavDir, mp3Dir }
        });
        worker.on('message', (msg) => {
          if (msg.status === 'done') resolve(msg.results);
          else reject(new Error('Unknown message from worker'));
        });
        worker.on('error', reject);
        worker.on('exit', (code) => {
          if (code !== 0) reject(new Error(`Worker stopped with exit code ${code}`));
        });
      });

      promises.push(p);
    }

    const workerResults = await Promise.all(promises);
    return workerResults.flat();
  }

  module.exports = { runParallelProcessing };
}
