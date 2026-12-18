'use strict';
// G.711 mu-law helpers for Twilio Media Streams.
// Twilio: 8000 Hz, mono, mu-law, 160 bytes per 20 ms frame.

const FRAME_BYTES = 160;         // 20 ms @ 8 kHz mu-law
const FRAME_MS = 20;
const SILENCE_BYTE = 0xff;       // mu-law digital silence

function makeSilence(ms) {
  const frames = Math.max(1, Math.round(ms / FRAME_MS));
  return Buffer.alloc(frames * FRAME_BYTES, SILENCE_BYTE);
}

// Split an arbitrary mu-law buffer into 160-byte frames (last frame padded with silence).
function toFrames(buf) {
  if (!buf || buf.length === 0) return [];
  const frames = [];
  for (let i = 0; i < buf.length; i += FRAME_BYTES) {
    let f = buf.subarray(i, i + FRAME_BYTES);
    if (f.length < FRAME_BYTES) {
      const padded = Buffer.alloc(FRAME_BYTES, SILENCE_BYTE);
      f.copy(padded);
      f = padded;
    }
    frames.push(f);
  }
  return frames;
}

// A frame counts as "voiced" if a meaningful share of its bytes are not digital silence.
function isVoiced(buf) {
  if (!buf || buf.length === 0) return false;
  let nonSilent = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] !== SILENCE_BYTE && buf[i] !== 0x7f) nonSilent++;
  }
  return nonSilent > buf.length * 0.2;
}

module.exports = { FRAME_BYTES, FRAME_MS, SILENCE_BYTE, makeSilence, toFrames, isVoiced };
