'use strict';

// windowsHide: true (circuit breaker tests are pure in-process function calls, not child_process)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { STATES, createBreaker } = require('../../src/observability/circuit_breaker');
const { fixedClock } = require('../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('circuit_breaker: Initial state is CLOSED and successful executions return value', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ failureThreshold: 3, coolDownMs: 30000, clock });

  assert.equal(breaker.state(), STATES.CLOSED);
  assert.equal(breaker.getFailures(), 0);

  const res = await breaker.exec(async () => 'success_result');
  assert.equal(res, 'success_result');
  assert.equal(breaker.state(), STATES.CLOSED);
  assert.equal(breaker.getFailures(), 0);
});

test('circuit_breaker: DoD assertion - After 3 consecutive failures the 4th exec rejects with PROVIDER_UNAVAILABLE and wrapped function call count stays at 3', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ failureThreshold: 3, coolDownMs: 30000, clock });

  let callCount = 0;
  const failingFn = async () => {
    callCount += 1;
    throw new Error(`failure_${callCount}`);
  };

  // 1st failure: CLOSED
  await assert.rejects(async () => {
    await breaker.exec(failingFn);
  }, /failure_1/);
  assert.equal(callCount, 1);
  assert.equal(breaker.state(), STATES.CLOSED);
  assert.equal(breaker.getFailures(), 1);

  // 2nd failure: CLOSED
  await assert.rejects(async () => {
    await breaker.exec(failingFn);
  }, /failure_2/);
  assert.equal(callCount, 2);
  assert.equal(breaker.state(), STATES.CLOSED);
  assert.equal(breaker.getFailures(), 2);

  // 3rd failure: transitions to OPEN
  await assert.rejects(async () => {
    await breaker.exec(failingFn);
  }, /failure_3/);
  assert.equal(callCount, 3);
  assert.equal(breaker.state(), STATES.OPEN);
  assert.equal(breaker.getFailures(), 3);

  // 4th call: breaker is OPEN -> fast rejects with PROVIDER_UNAVAILABLE, wrapped function is NOT called
  await assert.rejects(
    async () => {
      await breaker.exec(failingFn);
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, ERROR_CODES.PROVIDER_UNAVAILABLE);
      return true;
    }
  );

  // DoD check: wrapped function call count MUST stay at 3
  assert.equal(callCount, 3, 'Wrapped function must not be called when circuit breaker is OPEN');
  assert.equal(breaker.state(), STATES.OPEN);
});

test('circuit_breaker: DoD assertion - Advancing fixed clock by 29999 ms keeps OPEN; advancing by 30000 ms reports HALF_OPEN', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ failureThreshold: 3, coolDownMs: 30000, clock });

  // Trip to OPEN
  for (let i = 0; i < 3; i++) {
    await assert.rejects(async () => {
      await breaker.exec(async () => { throw new Error('err'); });
    });
  }
  assert.equal(breaker.state(), STATES.OPEN);

  // Advance by 29,999 ms: must remain OPEN
  clock.advance(29999);
  assert.equal(breaker.state(), STATES.OPEN, 'At 29999 ms cooldown has not elapsed, state must be OPEN');

  // Advance by 1 more ms (total 30,000 ms elapsed): must report HALF_OPEN
  clock.advance(1);
  assert.equal(breaker.state(), STATES.HALF_OPEN, 'At 30000 ms cooldown has elapsed, state must report HALF_OPEN');
});

test('circuit_breaker: HALF_OPEN probe success transitions to CLOSED and resets failures', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ failureThreshold: 3, coolDownMs: 30000, clock });

  // Trip to OPEN
  for (let i = 0; i < 3; i++) {
    await assert.rejects(async () => {
      await breaker.exec(async () => { throw new Error('err'); });
    });
  }
  assert.equal(breaker.state(), STATES.OPEN);

  // Advance clock to HALF_OPEN
  clock.advance(30000);
  assert.equal(breaker.state(), STATES.HALF_OPEN);

  // Probe execution succeeds
  const probeResult = await breaker.exec(async () => 'recovered_data');
  assert.equal(probeResult, 'recovered_data');

  // Must now be CLOSED with 0 failures
  assert.equal(breaker.state(), STATES.CLOSED);
  assert.equal(breaker.getFailures(), 0);

  // Subsequent calls execute normally
  const nextResult = await breaker.exec(async () => 'subsequent_call');
  assert.equal(nextResult, 'subsequent_call');
});

test('circuit_breaker: HALF_OPEN probe failure transitions back to OPEN with fresh cooldown', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ failureThreshold: 3, coolDownMs: 30000, clock });

  // Trip to OPEN
  for (let i = 0; i < 3; i++) {
    await assert.rejects(async () => {
      await breaker.exec(async () => { throw new Error('err'); });
    });
  }

  // Advance to HALF_OPEN
  clock.advance(30000);
  assert.equal(breaker.state(), STATES.HALF_OPEN);

  // Probe execution fails
  await assert.rejects(async () => {
    await breaker.exec(async () => { throw new Error('probe_failed'); });
  }, /probe_failed/);

  // Breaker must trip back to OPEN
  assert.equal(breaker.state(), STATES.OPEN);

  // Fast rejects again at 15000 ms
  clock.advance(15000);
  assert.equal(breaker.state(), STATES.OPEN);
  await assert.rejects(
    async () => {
      await breaker.exec(async () => 'should_not_run');
    },
    (err) => err instanceof OmniError && err.code === ERROR_CODES.PROVIDER_UNAVAILABLE
  );

  // After another 15000 ms (total 30000 ms since probe failure), back to HALF_OPEN
  clock.advance(15000);
  assert.equal(breaker.state(), STATES.HALF_OPEN);
});

test('circuit_breaker: Success in CLOSED state resets consecutive failure count', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ failureThreshold: 3, coolDownMs: 30000, clock });

  // 2 failures (below threshold of 3)
  await assert.rejects(async () => { await breaker.exec(async () => { throw new Error('e1'); }); });
  await assert.rejects(async () => { await breaker.exec(async () => { throw new Error('e2'); }); });
  assert.equal(breaker.getFailures(), 2);
  assert.equal(breaker.state(), STATES.CLOSED);

  // Success intervenes
  await breaker.exec(async () => 'healthy');
  assert.equal(breaker.getFailures(), 0);
  assert.equal(breaker.state(), STATES.CLOSED);

  // Another 2 failures do not trip because counter was reset
  await assert.rejects(async () => { await breaker.exec(async () => { throw new Error('e3'); }); });
  await assert.rejects(async () => { await breaker.exec(async () => { throw new Error('e4'); }); });
  assert.equal(breaker.getFailures(), 2);
  assert.equal(breaker.state(), STATES.CLOSED);
});

test('circuit_breaker: input validation and manual reset', async () => {
  assert.throws(() => {
    createBreaker({});
  }, (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);

  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker = createBreaker({ clock });

  await assert.rejects(async () => {
    await breaker.exec(null);
  }, (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);

  // Manual reset
  for (let i = 0; i < 3; i++) {
    await assert.rejects(async () => { await breaker.exec(async () => { throw new Error('err'); }); });
  }
  assert.equal(breaker.state(), STATES.OPEN);
  breaker.reset();
  assert.equal(breaker.state(), STATES.CLOSED);
  assert.equal(breaker.getFailures(), 0);
});

test('circuit_breaker: DoD constraint - grep -c "require(" on circuit_breaker.js returns 1', () => {
  const sourcePath = path.resolve(__dirname, '../../src/observability/circuit_breaker.js');
  const content = fs.readFileSync(sourcePath, 'utf8');

  const matches = content.match(/require\(/g) || [];
  assert.equal(matches.length, 1, `Expected exactly 1 require( call, got ${matches.length}`);
});

test('circuit_breaker: DoD constraint - grep -c "Date.now|setTimeout" on circuit_breaker.js returns 0', () => {
  const sourcePath = path.resolve(__dirname, '../../src/observability/circuit_breaker.js');
  const content = fs.readFileSync(sourcePath, 'utf8');

  const matches = content.match(/Date\.now|setTimeout/g) || [];
  assert.equal(matches.length, 0, `Expected 0 matches for Date.now|setTimeout, got ${matches.length}`);
});

test('circuit_breaker.js: clean room invariants - zero process.env and zero console.*', () => {
  const sourcePath = path.resolve(__dirname, '../../src/observability/circuit_breaker.js');
  const content = fs.readFileSync(sourcePath, 'utf8');

  assert.equal(content.includes('process.env'), false, 'circuit_breaker.js must not reference process.env');
  assert.equal(/console\.(log|warn|error|info|debug)/.test(content), false, 'circuit_breaker.js must not contain console.*');
});
