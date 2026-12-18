'use strict';

// windowsHide: true

/**
 * Standard abbreviation list to prevent splitting mid-sentence.
 */
const ABBREVIATIONS = new Set([
  'dr', 'mr', 'mrs', 'ms', 'prof', 'sr', 'jr',
  'vs', 'etc', 'eg', 'e.g', 'ie', 'i.e',
  'st', 'ave', 'rd', 'blvd', 'dept', 'apt', 'no',
  'am', 'pm', 'a.m', 'p.m'
]);

/**
 * Checks if a candidate sentence fragment ends with a recognized abbreviation.
 *
 * @param {string} candidate
 * @returns {boolean}
 */
function isAbbreviation(candidate) {
  const match = candidate.match(/(?:^|\s)([a-zA-Z]+|\b[a-zA-Z]\.[a-zA-Z])\.$/);
  if (!match) return false;
  const token = match[1].toLowerCase();
  if (token.length === 1) return true;
  return ABBREVIATIONS.has(token);
}

const PUNCT_REGEX = /([.?!]+['"”’\)]*)(?:\s+|$)/g;

/**
 * Splits streaming or finalized text on sentence boundaries.
 *
 * Boundary rules:
 * - Punctuation: [.?!] optionally followed by closing quotes/parentheses, then space or end-of-string.
 * - Minimum 12 characters per candidate sentence (shorter fragments buffer until >= 12 chars or final: true).
 * - Recognized abbreviations (e.g. Dr., Mr., etc.) are not split.
 *
 * @param {string} text
 * @param {{ final?: boolean }} [options]
 * @returns {{ sentences: string[], rest: string }}
 */
function splitSentences(text, { final = false } = {}) {
  if (typeof text !== 'string' || text.length === 0) {
    return { sentences: [], rest: '' };
  }

  const sentences = [];
  let remaining = text;

  while (remaining.length > 0) {
    PUNCT_REGEX.lastIndex = 0;
    let match;
    let splitIndex = -1;
    let matchedSentence = '';
    let nextStart = -1;

    while ((match = PUNCT_REGEX.exec(remaining)) !== null) {
      const boundaryEnd = match.index + match[1].length;
      const candidate = remaining.slice(0, boundaryEnd).trim();

      if (isAbbreviation(candidate)) {
        continue;
      }

      if (candidate.length < 12) {
        continue;
      }

      splitIndex = match.index;
      matchedSentence = candidate;
      nextStart = match.index + match[0].length;
      break;
    }

    if (splitIndex !== -1) {
      sentences.push(matchedSentence);
      remaining = remaining.slice(nextStart).trimStart();
    } else {
      break;
    }
  }

  let rest = remaining;
  if (final && rest.trim().length > 0) {
    sentences.push(rest.trim());
    rest = '';
  }

  return { sentences, rest };
}

/**
 * Signal helper for waking async worker loops without timers.
 */
function createSignal() {
  let notifyFn;
  const promise = new Promise((resolve) => {
    notifyFn = resolve;
  });
  return { promise, notify: notifyFn };
}

/**
 * Streams sentences from an LLM deltas stream into TTS synthesis and frame pump playback.
 * Synthesizes sentence N+1 while N plays (max 1 look-ahead).
 * Stops immediately when turnGuard.isStale(turnId).
 * Falls back to non-streaming generate when llm.stream is absent.
 * Supports turnTimeline instrumentation for voice latency telemetry.
 *
 * @param {Object} params
 * @param {AsyncIterable<Object|string>|Object} [params.llmStream]
 * @param {Object} [params.llm]
 * @param {Object} [params.req]
 * @param {{ synthesize: (text: string, options?: { signal?: AbortSignal }) => Promise<Buffer> }} params.tts
 * @param {{ play: (buf: Buffer) => Promise<{ completed: boolean }>, cancel?: () => void }} params.pump
 * @param {{ isStale: (id: unknown) => boolean, bump?: Function }} [params.turnGuard]
 * @param {unknown} [params.turnId]
 * @param {{ mark: Function, finish?: Function, abort?: Function }} [params.timeline]
 * @returns {Promise<{ completed: boolean, sentences: string[] }>}
 */
async function speakStream({
  llmStream,
  llm,
  req,
  tts,
  pump,
  turnGuard,
  turnId,
  timeline
} = {}) {
  if (!tts || typeof tts.synthesize !== 'function') {
    throw new TypeError('tts must implement synthesize(text, options)');
  }
  if (!pump || typeof pump.play !== 'function') {
    throw new TypeError('pump must implement play(buffer)');
  }

  let stopped = false;

  function isTurnStale() {
    if (stopped) return true;
    if (turnGuard && typeof turnGuard.isStale === 'function') {
      if (turnGuard.isStale(turnId)) {
        return true;
      }
    }
    return false;
  }

  if (isTurnStale()) {
    if (timeline && typeof timeline.abort === 'function') {
      timeline.abort();
    }
    return { completed: false, sentences: [] };
  }

  const turnAbortController = new AbortController();
  let wakeSignal = createSignal();

  function notify() {
    const current = wakeSignal;
    wakeSignal = createSignal();
    current.notify();
  }

  function abortTurn() {
    stopped = true;
    if (timeline && typeof timeline.abort === 'function') {
      timeline.abort();
    }
    if (!turnAbortController.signal.aborted) {
      turnAbortController.abort();
    }
    if (typeof pump.cancel === 'function') {
      pump.cancel();
    }
    notify();
  }

  let originalBump = null;
  if (turnGuard && typeof turnGuard.bump === 'function') {
    originalBump = turnGuard.bump.bind(turnGuard);
    turnGuard.bump = function(...args) {
      const res = originalBump(...args);
      abortTurn();
      return res;
    };
  }

  const textQueue = [];
  const audioQueue = [];
  let inFlightSynthesis = false;
  let streamDone = false;
  let streamError = null;
  const playedSentences = [];

  async function ingest() {
    try {
      if (timeline && typeof timeline.mark === 'function') {
        timeline.mark('llm_start');
      }

      let sourceStream = llmStream;
      const llmCandidate = llm || (
        llmStream &&
        (typeof llmStream.generate === 'function' || typeof llmStream.stream === 'function') &&
        !llmStream[Symbol.asyncIterator] &&
        !llmStream[Symbol.iterator]
          ? llmStream
          : null
      );

      if (!sourceStream && !llmCandidate) {
        // Neither a stream nor an llm handle was wired up: this is a caller
        // misconfiguration (e.g. the ACORD/dispatch handoff forgot to attach
        // the LLM to this turn), not "nothing to say". Failing loudly here
        // keeps the call from going silent instead of surfacing the defect.
        throw new TypeError('speakStream requires params.llm or params.llmStream');
      }

      if (!sourceStream && llmCandidate) {
        if (typeof llmCandidate.stream === 'function') {
          sourceStream = llmCandidate.stream(req || {});
        } else if (typeof llmCandidate.generate === 'function') {
          if (isTurnStale()) return;
          const res = await llmCandidate.generate(req || {});
          if (isTurnStale()) return;
          if (timeline && typeof timeline.mark === 'function') {
            timeline.mark('llm_first_token');
          }
          const text = typeof res === 'string' ? res : (res && res.text) || '';
          const { sentences } = splitSentences(text, { final: true });
          for (const s of sentences) {
            textQueue.push(s);
          }
          streamDone = true;
          notify();
          return;
        }
      }

      if (!sourceStream) {
        streamDone = true;
        notify();
        return;
      }

      let buffer = '';
      for await (const chunk of sourceStream) {
        if (isTurnStale() || turnAbortController.signal.aborted) return;

        const delta = chunk && typeof chunk === 'object' && 'delta' in chunk
          ? chunk.delta
          : (chunk !== null && chunk !== undefined ? String(chunk) : '');

        if (!delta) continue;
        if (timeline && typeof timeline.mark === 'function') {
          timeline.mark('llm_first_token');
        }
        buffer += delta;

        const { sentences, rest } = splitSentences(buffer, { final: false });
        buffer = rest;
        if (sentences.length > 0) {
          for (const s of sentences) {
            textQueue.push(s);
          }
          notify();
        }
      }

      if (isTurnStale() || turnAbortController.signal.aborted) return;

      if (buffer.length > 0) {
        const { sentences } = splitSentences(buffer, { final: true });
        for (const s of sentences) {
          textQueue.push(s);
        }
      }
    } catch (err) {
      if (!isTurnStale() && !turnAbortController.signal.aborted) {
        streamError = err;
      }
    } finally {
      streamDone = true;
      notify();
    }
  }

  async function synthesizeLoop() {
    while (true) {
      if (isTurnStale() || turnAbortController.signal.aborted) break;

      if (!inFlightSynthesis && textQueue.length > 0 && audioQueue.length === 0) {
        const text = textQueue.shift();
        inFlightSynthesis = true;
        try {
          if (isTurnStale() || turnAbortController.signal.aborted) break;
          if (timeline && typeof timeline.mark === 'function') {
            timeline.mark('tts_start');
          }
          const audio = await tts.synthesize(text, { signal: turnAbortController.signal });
          if (isTurnStale() || turnAbortController.signal.aborted) break;
          if (timeline && typeof timeline.mark === 'function') {
            timeline.mark('tts_first_byte');
          }
          audioQueue.push({ audio, text });
        } catch (err) {
          if (isTurnStale() || turnAbortController.signal.aborted) {
            break;
          }
          throw err;
        } finally {
          inFlightSynthesis = false;
          notify();
        }
        continue;
      }

      if (streamDone && textQueue.length === 0 && !inFlightSynthesis) {
        break;
      }

      await wakeSignal.promise;
    }
  }

  async function playerLoop() {
    while (true) {
      if (isTurnStale() || turnAbortController.signal.aborted) break;

      if (audioQueue.length > 0) {
        const item = audioQueue.shift();
        notify();

        if (isTurnStale() || turnAbortController.signal.aborted) break;

        try {
          if (timeline && typeof timeline.mark === 'function') {
            timeline.mark('first_frame_sent');
          }
          const res = await pump.play(item.audio);
          playedSentences.push(item.text);
          if (isTurnStale() || turnAbortController.signal.aborted) break;
          if (res && res.completed === false) {
            break;
          }
        } finally {
          notify();
        }
        continue;
      }

      if (streamDone && textQueue.length === 0 && !inFlightSynthesis && audioQueue.length === 0) {
        break;
      }

      await wakeSignal.promise;
    }
  }

  try {
    await Promise.all([ingest(), synthesizeLoop(), playerLoop()]);
    if (streamError && !isTurnStale() && !turnAbortController.signal.aborted) {
      throw streamError;
    }
    const completed = !isTurnStale() && !turnAbortController.signal.aborted;
    if (completed && timeline && typeof timeline.finish === 'function') {
      timeline.finish();
    }
    return {
      completed,
      sentences: playedSentences
    };
  } finally {
    if (originalBump) {
      turnGuard.bump = originalBump;
    }
  }
}

module.exports = {
  speakStream,
  splitSentences,
  ABBREVIATIONS
};