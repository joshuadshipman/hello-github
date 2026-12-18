'use strict';

const OVERLOAD_THRESHOLD = 5;
const MAX_RETRIES = 5;
const BACKOFF_BASE_MS = 1000;
const HALF_OPEN_COOLDOWN_MS = 30000;

const STATE = { CLOSED: 'CLOSED', TRIPPED: 'TRIPPED', HALF_OPEN: 'HALF_OPEN' };

function logTelemetry(state, extra) {
  const ts = new Date().toISOString();
  const line = `[${ts}] INFO  breaker_state: ${state}${extra ? ' ' + extra : ''}`;
  console.log(line);
  return line;
}

class CircuitBreaker {
  constructor(opts = {}) {
    this.overloadThreshold = opts.overloadThreshold || OVERLOAD_THRESHOLD;
    this.maxRetries = opts.maxRetries || MAX_RETRIES;
    this.backoffBaseMs = opts.backoffBaseMs || BACKOFF_BASE_MS;
    this.state = STATE.CLOSED;
    this.consecutiveOverloads = 0;
    this.retryCount = 0;
    this.trippedAt = null;
  }

  // transient errors (connection refused, timeout) don't count toward the trip
  // threshold; they're retried with exponential back-off while staying CLOSED.
  recordTransientFailure() {
    if (this.state === STATE.TRIPPED) return this._blocked();
    this.retryCount = Math.min(this.retryCount + 1, this.maxRetries);
    const backoffMs = this.backoffBaseMs * Math.pow(2, this.retryCount - 1);
    return {
      state: this.state,
      message: `Breaker state: ${this.state} – transient error ignored, retry ${this.retryCount}/${this.maxRetries}`,
      backoffMs,
    };
  }

  // overload errors (genuine capacity failures) count toward the trip threshold.
  recordOverload() {
    if (this.state === STATE.TRIPPED) return this._blocked();
    this.consecutiveOverloads += 1;
    if (this.consecutiveOverloads >= this.overloadThreshold) {
      this.state = STATE.TRIPPED;
      this.trippedAt = Date.now();
      logTelemetry(this.state, `overload threshold reached (${this.consecutiveOverloads} consecutive failures)`);
      return {
        state: this.state,
        message: `Breaker state: ${this.state} – overload threshold reached (${this.consecutiveOverloads} consecutive failures)`,
      };
    }
    return {
      state: this.state,
      message: `Breaker state: ${this.state} – overload ${this.consecutiveOverloads}/${this.overloadThreshold}`,
    };
  }

  recordSuccess() {
    const wasTripped = this.state !== STATE.CLOSED;
    this.state = STATE.CLOSED;
    this.consecutiveOverloads = 0;
    this.retryCount = 0;
    this.trippedAt = null;
    if (wasTripped) logTelemetry(this.state);
    return { state: this.state, message: `Breaker state: ${this.state}` };
  }

  // half-open recovery: after the cooldown window, allow one probe through.
  canAttempt() {
    if (this.state !== STATE.TRIPPED) return true;
    if (this.trippedAt && Date.now() - this.trippedAt >= HALF_OPEN_COOLDOWN_MS) {
      this.state = STATE.HALF_OPEN;
      logTelemetry(this.state);
      return true;
    }
    return false;
  }

  _blocked() {
    return { state: this.state, message: `Breaker state: ${this.state} – blocked, cooling down` };
  }
}

function main() {
  const args = process.argv.slice(2);
  const failureArg = args.find((a) => a.startsWith('--simulate-failure='));
  const countArg = args.find((a) => a.startsWith('--count='));
  if (!failureArg) return;

  const failureType = failureArg.split('=')[1];
  const count = countArg ? parseInt(countArg.split('=')[1], 10) : 1;
  const breaker = new CircuitBreaker();

  let result;
  if (failureType === 'transient') {
    result = breaker.recordTransientFailure();
  } else if (failureType === 'overload') {
    for (let i = 0; i < count; i++) {
      result = breaker.recordOverload();
    }
  } else {
    console.error(`Unknown failure type: ${failureType}`);
    process.exit(1);
  }
  console.log(result.message);
}

if (require.main === module) {
  main();
}

module.exports = { CircuitBreaker, STATE, logTelemetry };
