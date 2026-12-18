'use strict';

// Barge-in controller: when the caller starts speaking while the bot is
// playing audio, stop playback, send the Twilio clear, invalidate the
// current turn, and record a speech.barge_in event with measured latency.
// Timing comes from the injected `now()` only (no wall-clock or timer calls)
// so the behaviour is deterministic under test.

function createTurnGuard() {
  let turnId = 0;
  return {
    current() {
      return turnId;
    },
    isStale(id) {
      return id !== turnId;
    },
    bump() {
      turnId += 1;
      return turnId;
    },
  };
}

function createBargeIn({ session, pump, events, now, turnGuard = createTurnGuard() }) {
  function onSpeechStart() {
    if (!pump.isPlaying()) return null;

    const speechStartAt = now();
    pump.cancel();
    session.clear();
    const clearSentAt = now();
    turnGuard.bump();

    const latency_ms = clearSentAt - speechStartAt;
    events.append({ type: 'speech.barge_in', payload: { latency_ms } });
    return { latency_ms };
  }

  return { onSpeechStart, turnGuard };
}

module.exports = { createBargeIn, createTurnGuard };
