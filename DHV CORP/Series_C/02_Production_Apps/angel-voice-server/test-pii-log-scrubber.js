'use strict';
/**
 * Regression suite for GL-SEC-04 (PII Scrubbing Proof Receipt, Voice Server Logs).
 * Proves: (1) raw caller PII never reaches the log sink, nested fields included;
 * (2) the scrub wrapper is cheap enough to not add material audio-path latency.
 */
const assert = require('assert');
const { scrubObjectPii, createSafeLogger } = require('./pii-log-scrubber');

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed += 1; console.log(`  PASS ${name}`); }

// 1. Deep scrub of a realistic call-telemetry payload
const callPayload = {
  callSid: 'CA1234567890abcdef',
  caller: {
    phone: '+14699166767',
    email: 'caller@example.com',
    notes: 'SSN on file: 987-65-4321, card ending paid via 4111-2222-3333-4444'
  },
  transcriptLines: ['Hi, my number is 469-916-6767', 'My email is jane.doe@acme.org']
};
const scrubbed = scrubObjectPii(callPayload);
const serialized = JSON.stringify(scrubbed);

ok('scrubObjectPii removes raw phone number from nested caller object',
  !serialized.includes('14699166767') && scrubbed.caller.phone.includes('[REDACTED_PHONE]'));
ok('scrubObjectPii removes raw email from nested caller object',
  !serialized.includes('caller@example.com') && scrubbed.caller.email.includes('[REDACTED_EMAIL]'));
ok('scrubObjectPii removes raw SSN and card number from free-text notes field',
  !serialized.includes('987-65-4321') && !serialized.includes('4111-2222-3333-4444'));
ok('scrubObjectPii scrubs PII inside array fields (transcript lines)',
  !serialized.includes('469-916-6767') && !serialized.includes('jane.doe@acme.org'));
ok('scrubObjectPii preserves non-PII structural fields untouched',
  scrubbed.callSid === 'CA1234567890abcdef');

// 2. Circular reference safety (must not throw / hang)
const circular = { callSid: 'CA2' };
circular.self = circular;
let circularOk = true;
try {
  JSON.stringify(scrubObjectPii(circular));
} catch (err) {
  circularOk = false;
}
ok('scrubObjectPii handles circular references without throwing', circularOk);

// 3. createSafeLogger wraps a raw sink so no raw PII reaches it
const captured = [];
const rawSink = (ev, data) => captured.push(JSON.stringify({ ev, ...data }));
const safeLog = createSafeLogger(rawSink);
safeLog('call.completed', { callSid: 'CA3', caller: { phone: '+14699166767' } });
ok('createSafeLogger prevents raw phone number from reaching the underlying log sink',
  !captured[0].includes('14699166767') && captured[0].includes('[REDACTED_PHONE]'));

// 4. Latency regression guard: scrubbing must stay cheap relative to a voice turn budget.
// A single audio turn budget is ~300ms end-to-end; the log scrub must consume a
// negligible fraction (<5ms average) so it cannot become an audio-latency regression.
const ITERATIONS = 2000;
const perfPayload = {
  callSid: 'CA_PERF',
  caller: { phone: '+14699166767', email: 'perf@example.com' },
  transcriptLines: ['line one 469-916-6767', 'line two test@example.com', 'line three no pii here']
};
const startedAt = process.hrtime.bigint();
for (let i = 0; i < ITERATIONS; i++) {
  scrubObjectPii(perfPayload);
}
const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
const avgMs = elapsedMs / ITERATIONS;
ok(`scrubObjectPii averages < 5ms per call over ${ITERATIONS} iterations (measured ${avgMs.toFixed(4)}ms) -- no audio-latency regression`,
  avgMs < 5);

console.log(`\nSELF-TEST PASS: ${passed}/${passed} assertions (PII scrub correctness + log-sink proof + latency regression guard)`);
process.exit(0);
