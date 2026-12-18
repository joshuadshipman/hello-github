/**
 * Audio Processing, DSP Acoustic Hardening & MP3 Derivative Encoding Suite
 * Part of Synthetic Auto FNOL Voice Validation Pack v1 (FNOL-300-SYNTHETIC-PACK-P0-01)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Load LAME MP3 Encoder
let lamejs = null;
function getLameEncoder() {
  if (lamejs) return lamejs;
  const libPath = path.join(__dirname, 'lame.all.js');
  if (fs.existsSync(libPath)) {
    const ctx = {};
    vm.runInNewContext(fs.readFileSync(libPath, 'utf8'), ctx);
    lamejs = ctx.lamejs;
    return lamejs;
  }
  // Fallback to node_modules if present
  try {
    const modPath = require.resolve('lamejs/lame.all.js');
    const ctx = {};
    vm.runInNewContext(fs.readFileSync(modPath, 'utf8'), ctx);
    lamejs = ctx.lamejs;
    return lamejs;
  } catch (e) {
    throw new Error('LAME MP3 encoder library could not be loaded: ' + e.message);
  }
}

/**
 * Parses RIFF WAV file into header metadata and Int16Array PCM samples
 */
function readWav(wavPath) {
  const buf = fs.readFileSync(wavPath);
  if (buf.length < 44) throw new Error(`WAV file ${wavPath} is too short (${buf.length} bytes)`);

  const riff = buf.toString('ascii', 0, 4);
  const wave = buf.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error(`Invalid WAV header in ${wavPath}: RIFF=${riff}, WAVE=${wave}`);
  }

  // Parse fmt subchunk
  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataSize = buf.length - 44;

  while (offset < buf.length - 8) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    // RIFF subchunks are word-aligned: odd-sized chunks (e.g. truncated mid-capture
    // "interrupted speech" recordings, or injected LIST/INFO metadata) carry a 1-byte
    // pad before the next chunk header. Skipping the pad misaligns every chunk after it.
    const advance = chunkSize + (chunkSize % 2);
    if (chunkId === 'fmt ') {
      audioFormat = buf.readUInt16LE(offset + 8);
      numChannels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
      offset += 8 + advance;
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataSize = chunkSize;
      break;
    } else {
      offset += 8 + advance;
    }
  }

  // Interrupted/stress-cut calls can leave a 'data' chunk whose declared size exceeds
  // the bytes actually written to disk; clamp to what's really there instead of reading
  // out of bounds. Also drop any trailing odd byte so the sample buffer is always
  // memory-aligned for Int16Array, regardless of chunk padding upstream.
  const availableBytes = Math.max(0, buf.length - dataOffset);
  const safeDataSize = Math.max(0, Math.min(dataSize, availableBytes));
  const sampleCount = Math.floor(safeDataSize / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = buf.readInt16LE(dataOffset + i * 2);
  }

  return {
    numChannels,
    sampleRate,
    bitsPerSample,
    audioFormat,
    dataSize: safeDataSize,
    samples,
    durationSeconds: sampleRate > 0 ? samples.length / sampleRate : 0
  };
}

/**
 * Writes Int16Array PCM samples into standard 44-byte RIFF WAV file
 */
function writeWav(wavPath, samples, sampleRate = 16000) {
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);

  // RIFF header
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');

  // fmt subchunk
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  buf.writeUInt16LE(1, 20);  // AudioFormat (1 = PCM)
  buf.writeUInt16LE(1, 22);  // NumChannels (1 = Mono)
  buf.writeUInt32LE(sampleRate, 24); // SampleRate
  buf.writeUInt32LE(sampleRate * 2, 28); // ByteRate (SampleRate * NumChannels * BitsPerSample/8)
  buf.writeUInt16LE(2, 32);  // BlockAlign (NumChannels * BitsPerSample/8)
  buf.writeUInt16LE(16, 34); // BitsPerSample (16)

  // data subchunk
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  // Copy samples
  const pcmBytes = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  pcmBytes.copy(buf, 44);

  fs.writeFileSync(wavPath, buf);
  return buf.length;
}

/**
 * Applies acoustic noise and DSP degradation for adversarial / low-SNR scenarios
 */
function degradeAcousticWav(wavPath, noiseType = 'highway_rumble') {
  const wav = readWav(wavPath);
  const samples = wav.samples;
  const N = samples.length;
  const sr = wav.sampleRate;

  if (sr <= 0) {
    throw new Error(`Cannot degrade ${wavPath}: invalid sampleRate (${sr})`);
  }

  // Interrupted-speech / mid-correction hangups can leave a near-empty capture.
  // Nothing to degrade, but still produce a valid (silent) WAV rather than erroring.
  if (N === 0) {
    writeWav(wavPath, samples, sr);
    return { wavPath, noiseType, sampleRate: sr, samplesCount: 0 };
  }

  for (let i = 0; i < N; i++) {
    let noise = 0;
    const t = i / sr;

    switch (noiseType) {
      case 'highway_rumble': {
        // Highway tire cavity (55Hz), engine second harmonic (110Hz, 165Hz) + road friction
        const s55 = 1200 * Math.sin(2 * Math.PI * 55 * t);
        const s110 = 800 * Math.sin(2 * Math.PI * 110 * t);
        const s165 = 450 * Math.sin(2 * Math.PI * 165 * t);
        const friction = (Math.random() * 500) - 250;
        noise = s55 + s110 + s165 + friction;
        break;
      }
      case 'wind_buffet': {
        // Turbulent wind shear bursts (25Hz - 45Hz) with amplitude modulation
        const s25 = 2200 * Math.sin(2 * Math.PI * 25 * t);
        const s40 = 1200 * Math.sin(2 * Math.PI * 40 * t);
        const burst = (Math.sin(2 * Math.PI * 1.2 * t) > 0.2) ? 1.4 : 0.3;
        noise = (s25 + s40) * burst;
        break;
      }
      case 'siren_passing': {
        // Emergency vehicle siren passing (Doppler shift 700Hz to 1100Hz)
        const sirenFreq = 900 + 200 * Math.sin(2 * Math.PI * 0.8 * t);
        noise = 1400 * Math.sin(2 * Math.PI * sirenFreq * t);
        break;
      }
      case 'dtmf_keypad': {
        // DTMF touch-tone bursts (e.g. key '1': 697Hz + 1209Hz)
        if (t % 1.5 < 0.25) {
          noise = 1800 * (Math.sin(2 * Math.PI * 697 * t) + Math.sin(2 * Math.PI * 1209 * t));
        }
        break;
      }
      case 'low_snr_clipping':
      default: {
        // High gain clipping and quantization distortion
        noise = (Math.random() * 1200) - 600;
        break;
      }
    }

    // Mix signal with noise
    let val = samples[i] + noise;
    if (noiseType === 'low_snr_clipping') {
      val = val * 1.5;
      if (val > 22000) val = 22000;
      if (val < -22000) val = -22000;
    }

    samples[i] = Math.max(-32768, Math.min(32767, Math.round(val)));
  }

  writeWav(wavPath, samples, sr);
  return { wavPath, noiseType, sampleRate: sr, samplesCount: N };
}

/**
 * Encodes a WAV file to MP3 derivative using LAME MP3 Encoder at 32-64 kbps
 */
function encodeWavToMp3(wavPath, mp3Path, bitrateKbps = 32) {
  const wav = readWav(wavPath);

  if (wav.sampleRate <= 0 || wav.numChannels <= 0) {
    throw new Error(`Cannot encode ${wavPath} to MP3: invalid format (sampleRate=${wav.sampleRate}, numChannels=${wav.numChannels})`);
  }

  const samples = wav.samples;
  const encoder = getLameEncoder();

  // LAME encoder setup: channels, sampleRate, bitrate
  const mp3enc = new encoder.Mp3Encoder(wav.numChannels, wav.sampleRate, bitrateKbps);
  const chunks = [];

  // Interrupted-speech / digit-correction hangups can leave a zero-sample capture;
  // the LAME encoder does not need to see an empty buffer, flush() alone is sufficient.
  if (samples.length > 0) {
    let left = samples;
    let right;
    // Dual-channel adversarial captures (e.g. caller on left, buyer/agent on right in
    // Mirofish multi-turn persona simulations) arrive as one interleaved buffer, but
    // Mp3Encoder.encodeBuffer(left, right) requires de-interleaved per-channel arrays.
    // Passing the raw interleaved buffer as `left` silently produces garbled stereo
    // output instead of erroring, so split it before encoding.
    if (wav.numChannels === 2) {
      const frames = Math.floor(samples.length / 2);
      left = new Int16Array(frames);
      right = new Int16Array(frames);
      for (let i = 0; i < frames; i++) {
        left[i] = samples[i * 2];
        right[i] = samples[i * 2 + 1];
      }
    }
    const encBuf = right ? mp3enc.encodeBuffer(left, right) : mp3enc.encodeBuffer(left);
    if (encBuf && encBuf.length > 0) {
      chunks.push(Buffer.from(encBuf));
    }
  }

  const flushBuf = mp3enc.flush();
  if (flushBuf && flushBuf.length > 0) {
    chunks.push(Buffer.from(flushBuf));
  }

  const outBuf = Buffer.concat(chunks);
  fs.writeFileSync(mp3Path, outBuf);

  return {
    mp3Path,
    bytes: outBuf.length,
    sampleRate: wav.sampleRate,
    bitrateKbps,
    durationSeconds: wav.durationSeconds
  };
}

/**
 * Validates WAV audio structure and integrity
 */
function validateWavFile(wavPath) {
  if (!fs.existsSync(wavPath)) return { valid: false, error: 'File does not exist' };
  const stat = fs.statSync(wavPath);
  if (stat.size < 44) return { valid: false, error: `File too small (${stat.size} bytes)` };

  const buf = fs.readFileSync(wavPath, { flag: 'r' });
  const riff = buf.toString('ascii', 0, 4);
  const wave = buf.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || wave !== 'WAVE') return { valid: false, error: 'Missing RIFF/WAVE header' };

  const fmt = buf.toString('ascii', 12, 16);
  if (fmt !== 'fmt ') return { valid: false, error: 'Missing fmt subchunk' };

  const audioFormat = buf.readUInt16LE(20);
  const channels = buf.readUInt16LE(22);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);

  if (audioFormat !== 1) return { valid: false, error: `Non-PCM audio format: ${audioFormat}` };
  if (channels !== 1) return { valid: false, error: `Expected mono channel, found: ${channels}` };
  if (sampleRate !== 8000 && sampleRate !== 16000) {
    return { valid: false, error: `Expected 8kHz or 16kHz sample rate, found: ${sampleRate}` };
  }
  if (bitsPerSample !== 16) return { valid: false, error: `Expected 16-bit PCM, found: ${bitsPerSample}` };

  const duration = (stat.size - 44) / (sampleRate * 2);
  return {
    valid: true,
    channels,
    sampleRate,
    bitsPerSample,
    durationSeconds: duration,
    sizeBytes: stat.size
  };
}

/**
 * Validates MP3 audio structure and frame headers
 */
function validateMp3File(mp3Path) {
  if (!fs.existsSync(mp3Path)) return { valid: false, error: 'File does not exist' };
  const stat = fs.statSync(mp3Path);
  if (stat.size < 64) return { valid: false, error: `File too small (${stat.size} bytes)` };

  const buf = fs.readFileSync(mp3Path);
  // Find first sync frame (0xFF followed by high 3 bits set)
  let frameStart = -1;
  for (let i = 0; i < Math.min(buf.length - 4, 1024); i++) {
    if (buf[i] === 0xFF && (buf[i + 1] & 0xE0) === 0xE0) {
      frameStart = i;
      break;
    }
  }

  if (frameStart === -1) return { valid: false, error: 'No MP3 sync frame found' };

  const byte1 = buf[frameStart + 1];
  const byte2 = buf[frameStart + 2];

  const mpegVersionBits = (byte1 >> 3) & 0x03; // 0=2.5, 2=2, 3=1
  const layerBits = (byte1 >> 1) & 0x03;       // 1=Layer3, 2=Layer2, 3=Layer1

  if (layerBits !== 0x01) {
    return { valid: false, error: `Not Layer III: layerBits=${layerBits}` };
  }

  const bitrateIndex = (byte2 >> 4) & 0x0F;
  // Bitrate tables for Layer III
  let bitrate = 0;
  if (mpegVersionBits === 3) { // MPEG-1
    const mpeg1Bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
    bitrate = mpeg1Bitrates[bitrateIndex] || 0;
  } else { // MPEG-2 / 2.5
    const mpeg2Bitrates = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
    bitrate = mpeg2Bitrates[bitrateIndex] || 0;
  }

  return {
    valid: true,
    bitrateKbps: bitrate,
    sizeBytes: stat.size,
    frameOffset: frameStart
  };
}

module.exports = {
  readWav,
  writeWav,
  degradeAcousticWav,
  encodeWavToMp3,
  validateWavFile,
  validateMp3File
};
