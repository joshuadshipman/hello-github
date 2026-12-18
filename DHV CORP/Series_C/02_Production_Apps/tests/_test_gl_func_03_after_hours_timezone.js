/**
 * GL-FUNC-03 self-test: After-Hours & Timezone Routing (Central Time).
 *
 * Hardening: trade_after_hours_intake_engine.js previously had no real
 * business-hours gate — every session was treated as after-hours regardless
 * of wall-clock time. isAfterHoursCentral() now resolves America/Chicago
 * local time via Intl (DST-correct, no fixed UTC-offset bug) and
 * createAfterHoursSession() routes the opening greeting accordingly.
 *
 * This suite verifies:
 *   1. Correct after-hours / business-hours classification across the
 *      CST <-> CDT daylight-saving transition and across a weekend.
 *   2. Session factory + turn evaluator route the greeting based on the
 *      real Central-Time business-hours state (not a hardcoded assumption).
 *   3. Audio-latency regression: the gate runs well within the voice-turn
 *      latency budget (checked every turn, so it must stay cheap).
 */
'use strict';

const assert = require('assert');
const path = require('path');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== GL-FUNC-03: After-Hours & Timezone Routing (Central Time) Test Suite ===\n');

const enginePath = path.join(__dirname, '..', 'trade_after_hours_intake_engine.js');
const engine = require(enginePath);

// --- 1. DST-correct business-hours classification ---------------------------
console.log('[Test 1] isAfterHoursCentral correctly resolves CST/CDT via IANA zone');

// 2026-01-15 is a Thursday. 15:00 UTC = 09:00 CST (UTC-6, winter, no DST).
ok(
  engine.isAfterHoursCentral(new Date('2026-01-15T15:00:00Z')) === false,
  'CST winter 09:00 local (15:00Z) on a weekday is within business hours'
);
// 13:00 UTC = 07:00 CST -> before 08:00 open -> after-hours.
ok(
  engine.isAfterHoursCentral(new Date('2026-01-15T13:00:00Z')) === true,
  'CST winter 07:00 local (13:00Z) on a weekday is after-hours'
);

// 2026-07-15 is a Wednesday. 14:00 UTC = 09:00 CDT (UTC-5, summer DST).
ok(
  engine.isAfterHoursCentral(new Date('2026-07-15T14:00:00Z')) === false,
  'CDT summer 09:00 local (14:00Z) on a weekday is within business hours'
);
// Same 14:00 UTC instant interpreted with the WINTER offset would wrongly
// read as 08:00 local -- still in-hours by coincidence, so use a probe that
// actually diverges between the two offsets: 23:30 UTC.
// CDT: 23:30Z -> 18:30 local -> after-hours (>= 18:00 close).
// CST: 23:30Z -> 17:30 local -> still open.
ok(
  engine.isAfterHoursCentral(new Date('2026-07-15T23:30:00Z')) === true,
  'DST-aware gate correctly flags 18:30 CDT local as after-hours (a fixed -6 UTC offset would wrongly say 17:30 and in-hours)'
);
ok(
  engine.isAfterHoursCentral(new Date('2026-01-15T23:30:00Z')) === false,
  'DST-aware gate correctly keeps 17:30 CST local as in-hours (a fixed -5 UTC offset would wrongly say 18:30 and after-hours)'
);

// --- 2. Weekend routing -------------------------------------------------------
console.log('\n[Test 2] Weekends are always after-hours regardless of local clock hour');
// 2026-01-17 is a Saturday. 16:00 UTC = 10:00 CST, a weekday-business-hour time.
ok(
  engine.isAfterHoursCentral(new Date('2026-01-17T16:00:00Z')) === true,
  'Saturday 10:00 CST local is after-hours (weekend override)'
);

// --- 3. Session factory routes greeting off the real gate ---------------------
console.log('\n[Test 3] createAfterHoursSession + evaluateAfterHoursTurn route greeting by real Central Time state');

const businessHoursSession = engine.createAfterHoursSession({
  trade: 'plumbing',
  company: 'Test Co',
  now: new Date('2026-01-15T15:00:00Z') // 09:00 CST weekday
});
ok(businessHoursSession.isAfterHours === false, 'Session created during CST business hours is flagged isAfterHours=false');

const businessHoursTurn = engine.evaluateAfterHoursTurn(businessHoursSession, '', new engine.DeterministicFactService());
ok(/regular business hours/.test(businessHoursTurn.speech), 'Business-hours greeting text references regular hours, not the after-hours emergency script');
ok(businessHoursTurn.isAfterHours === false, 'Turn result echoes isAfterHours=false for business-hours session');

const afterHoursSession = engine.createAfterHoursSession({
  trade: 'plumbing',
  company: 'Test Co',
  now: new Date('2026-01-15T13:00:00Z') // 07:00 CST weekday
});
ok(afterHoursSession.isAfterHours === true, 'Session created before 08:00 CST is flagged isAfterHours=true');

const afterHoursTurn = engine.evaluateAfterHoursTurn(afterHoursSession, '', new engine.DeterministicFactService());
ok(/AI after-hours assistant/.test(afterHoursTurn.speech), 'After-hours greeting text uses the emergency after-hours script');
ok(afterHoursTurn.isAfterHours === true, 'Turn result echoes isAfterHours=true for after-hours session');

// Explicit override still respected (e.g. a forced-emergency test harness).
const overriddenSession = engine.createAfterHoursSession({
  trade: 'plumbing',
  isAfterHours: true,
  now: new Date('2026-01-15T15:00:00Z')
});
ok(overriddenSession.isAfterHours === true, 'Explicit opts.isAfterHours override takes precedence over the computed gate');

// --- 4. Audio-latency regression ----------------------------------------------
console.log('\n[Test 4] Latency regression: the gate must stay cheap enough for per-turn voice evaluation');
const ITERATIONS = 5000;
const start = process.hrtime.bigint();
for (let i = 0; i < ITERATIONS; i++) {
  engine.isAfterHoursCentral(new Date());
}
const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
const perCallMs = elapsedMs / ITERATIONS;
console.log(`  (${ITERATIONS} calls in ${elapsedMs.toFixed(2)}ms, ${perCallMs.toFixed(4)}ms/call)`);
ok(perCallMs < 1, `per-call latency (${perCallMs.toFixed(4)}ms) stays under the 1ms audio-turn budget so the gate cannot add perceptible voice latency`);

console.log(`\n=== ${pass} PASS / 0 FAIL ===`);
