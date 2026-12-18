// RT/src/observability/voice_instruments.js
//
// Voice latency instruments for the omnichannel runtime.
//
// This module registers Prometheus-style histograms and provides a
// `turnTimeline` helper that captures marks during a single voice turn and
// derives the latency metrics on `finish()`.
//
// Metric definitions
// ------------------
// time_to_first_transcript_ms:
//   Time from `speech_start` to `transcript_final`. Measures how long it takes
//   for the ASR pipeline to produce a final transcript after the user begins
//   speaking.
//
// endpointing_delay_ms:
//   Time from `speech_start` to `llm_start`. Measures the delay introduced by
//   endpointing (detecting that the user has stopped speaking) before the LLM
//   turn is started.
//
// llm_first_token_ms:
//   Time from `llm_start` to `llm_first_token`. Measures LLM time-to-first-token.
//
// tts_first_byte_ms:
//   Time from `tts_start` to `tts_first_byte`. Measures TTS time-to-first-byte.
//
// first_audio_ms:
//   Time from `speech_start` to `first_frame_sent`. Measures the end-to-end
//   latency from the user starting to speak until the first audio frame is sent
//   back to the user.
//
// barge_in_latency_ms:
//   Time from `speech_start` to `first_frame_sent` when the turn is a barge-in
//   (i.e. the user interrupted the assistant). Measures how quickly the system
//   responds to a barge-in.
//
// All histograms use buckets from 50ms to 5000ms.

'use strict';

const DEFAULT_BUCKETS_MS = [
  50,
  75,
  100,
  150,
  200,
  250,
  300,
  400,
  500,
  750,
  1000,
  1500,
  2000,
  3000,
  4000,
  5000,
];

const METRIC_NAMES = [
  'time_to_first_transcript_ms',
  'endpointing_delay_ms',
  'llm_first_token_ms',
  'tts_first_byte_ms',
  'first_audio_ms',
  'barge_in_latency_ms',
];

const MARK_NAMES = [
  'speech_start',
  'transcript_final',
  'llm_start',
  'llm_first_token',
  'tts_start',
  'tts_first_byte',
  'first_frame_sent',
];

function createHistogram(metrics, name, buckets) {
  if (!metrics || typeof metrics.histogram !== 'function') {
    throw new TypeError('metrics.histogram must be a function');
  }
  return metrics.histogram(name, {
    buckets,
    help: `Voice latency metric ${name} in milliseconds`,
  });
}

function registerVoiceInstruments(metrics, options) {
  const opts = options || {};
  const buckets = opts.buckets || DEFAULT_BUCKETS_MS;
  const histograms = {};
  for (const name of METRIC_NAMES) {
    histograms[name] = createHistogram(metrics, name, buckets);
  }
  return histograms;
}

function assertClock(clock) {
  if (!clock || typeof clock.now !== 'function') {
    throw new TypeError('clock.now must be a function');
  }
}

function assertMetrics(metrics) {
  if (!metrics || typeof metrics.observe !== 'function') {
    throw new TypeError('metrics.observe must be a function');
  }
}

function turnTimeline(config) {
  const cfg = config || {};
  const clock = cfg.clock;
  const metrics = cfg.metrics;
  assertClock(clock);
  assertMetrics(metrics);

  const marks = Object.create(null);
  let finished = false;

  function mark(name) {
    if (finished) {
      throw new Error('turnTimeline already finished');
    }
    if (MARK_NAMES.indexOf(name) === -1) {
      throw new Error(`Unknown mark: ${name}`);
    }
    if (marks[name] !== undefined) {
      throw new Error(`Mark already recorded: ${name}`);
    }
    marks[name] = clock.now();
  }

  function elapsed(from, to) {
    const start = marks[from];
    const end = marks[to];
    if (start === undefined || end === undefined) {
      return undefined;
    }
    return end - start;
  }

  function observe(name, value) {
    if (value === undefined) {
      return;
    }
    metrics.observe(name, value);
  }

  function finish() {
    if (finished) {
      throw new Error('turnTimeline already finished');
    }
    finished = true;

    const derived = {
      time_to_first_transcript_ms: elapsed('speech_start', 'transcript_final'),
      endpointing_delay_ms: elapsed('speech_start', 'llm_start'),
      llm_first_token_ms: elapsed('llm_start', 'llm_first_token'),
      tts_first_byte_ms: elapsed('tts_start', 'tts_first_byte'),
      first_audio_ms: elapsed('speech_start', 'first_frame_sent'),
      barge_in_latency_ms: cfg.bargeIn
        ? elapsed('speech_start', 'first_frame_sent')
        : undefined,
    };

    for (const name of METRIC_NAMES) {
      observe(name, derived[name]);
    }

    return derived;
  }

  return {
    mark,
    finish,
    marks,
  };
}

module.exports = {
  DEFAULT_BUCKETS_MS,
  METRIC_NAMES,
  MARK_NAMES,
  registerVoiceInstruments,
  turnTimeline,
};