'use strict';

/**
 * System clock providing current real-time Date and ISO-8601 string representations.
 * elapsedMs/withinWindow back revenue dispatch retry & idempotency windows
 * (Stripe/Gumroad/Twilio) without exposing mutable internal state.
 */
const systemClock = Object.freeze({
  now() {
    return new Date();
  },
  iso() {
    return new Date().toISOString();
  },
  elapsedMs(sinceIsoString) {
    const sinceMs = new Date(sinceIsoString).getTime();
    if (Number.isNaN(sinceMs)) {
      throw new Error(`Invalid ISO date string: "${sinceIsoString}"`);
    }
    return Date.now() - sinceMs;
  },
  withinWindow(sinceIsoString, windowMs) {
    if (typeof windowMs !== 'number' || Number.isNaN(windowMs)) {
      throw new Error(`withinWindow(windowMs) requires a valid numeric window, got: ${windowMs}`);
    }
    const elapsed = systemClock.elapsedMs(sinceIsoString);
    return elapsed >= 0 && elapsed <= windowMs;
  }
});

/**
 * Creates a deterministic clock anchored at a fixed ISO timestamp with step advancement.
 * @param {string} isoString
 * @returns {{ now: () => Date, iso: () => string, advance: (ms: number) => string, elapsedMs: (since: string) => number, withinWindow: (since: string, windowMs: number) => boolean }}
 */
function fixedClock(isoString) {
  let currentMs = new Date(isoString).getTime();
  if (Number.isNaN(currentMs)) {
    throw new Error(`Invalid ISO date string: "${isoString}"`);
  }

  const clock = {
    now() {
      return new Date(currentMs);
    },
    iso() {
      return new Date(currentMs).toISOString();
    },
    advance(ms) {
      if (typeof ms !== 'number' || Number.isNaN(ms)) {
        throw new Error(`advance(ms) requires a valid numeric increment, got: ${ms}`);
      }
      currentMs += ms;
      return new Date(currentMs).toISOString();
    },
    elapsedMs(sinceIsoString) {
      const sinceMs = new Date(sinceIsoString).getTime();
      if (Number.isNaN(sinceMs)) {
        throw new Error(`Invalid ISO date string: "${sinceIsoString}"`);
      }
      return currentMs - sinceMs;
    },
    withinWindow(sinceIsoString, windowMs) {
      if (typeof windowMs !== 'number' || Number.isNaN(windowMs)) {
        throw new Error(`withinWindow(windowMs) requires a valid numeric window, got: ${windowMs}`);
      }
      const elapsed = clock.elapsedMs(sinceIsoString);
      return elapsed >= 0 && elapsed <= windowMs;
    }
  };

  return Object.freeze(clock);
}

module.exports = {
  systemClock,
  fixedClock
};
