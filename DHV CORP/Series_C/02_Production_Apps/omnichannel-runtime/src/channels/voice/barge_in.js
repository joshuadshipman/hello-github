'use strict';

// windowsHide: true
// Barge-in controller: when the caller starts speaking while the bot is
// playing audio, stop playback, send the Twilio clear, invalidate the
// current turn, and record a speech.barge_in event with measured latency.
// Timing comes from the injected `now()` or `clock` only (no wall-clock or timer calls)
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

function recordMetric(metrics, name, val) {
  if (!metrics || typeof val !== 'number' || Number.isNaN(val)) return;
  if (metrics[name] && typeof metrics[name].observe === 'function') {
    metrics[name].observe(val);
  } else if (typeof metrics.observe === 'function') {
    metrics.observe(name, val);
  } else if (typeof metrics.record === 'function') {
    metrics.record(name, val);
  } else if (typeof metrics.histogram === 'function') {
    const h = metrics.histogram(name);
    if (h && typeof h.observe === 'function') h.observe(val);
  } else if (metrics[name] && typeof metrics[name] === 'object') {
    metrics[name].count = (metrics[name].count || 0) + 1;
    metrics[name].sum = (metrics[name].sum || 0) + val;
  }
}

function createBargeIn({ session, pump, events, now, clock, metrics, turnGuard = createTurnGuard() }) {
  const getNow = typeof now === 'function'
    ? now
    : (typeof clock === 'function'
      ? clock
      : (clock && typeof clock.now === 'function'
        ? () => {
          const res = clock.now();
          return typeof res === 'number' ? res : res.getTime();
        }
        : () => 0));

  function onSpeechStart() {
    if (!pump.isPlaying()) return null;

    const speechStartAt = getNow();
    pump.cancel();
    session.clear();
    const clearSentAt = getNow();
    turnGuard.bump();

    const latency_ms = clearSentAt - speechStartAt;
    if (events && typeof events.append === 'function') {
      events.append({ type: 'speech.barge_in', payload: { latency_ms } });
    }
    if (metrics) {
      recordMetric(metrics, 'barge_in_latency_ms', latency_ms);
    }
    return { latency_ms };
  }

  return { onSpeechStart, turnGuard };
}

module.exports = { createBargeIn, createTurnGuard, recordMetric };
