/**
 * TELEPHONY-DID-LOCK-05 regression test.
 *
 * Twilio's `To` value can arrive in formats that are digit-identical but not
 * byte-identical to a DID_MAP key (missing '+', punctuation from a forwarding
 * trunk, stray whitespace). Before this hardening, resolveSpecialist() did a
 * raw string lookup, so any such variance silently fell through to the
 * 'claims' default instead of the DID's real persona (or the frozen line).
 * This test proves the lock now holds across formatting variance, and that
 * the extra normalization work stays inside the audio-pipeline latency
 * budget (webhook must answer well under Twilio's ~5s timeout per turn).
 */
const assert = require('assert');
const { resolveSpecialist, DID_MAP, ROUTED_NUMBER } = require('./voice_webhook_server');

function run() {
  // 1. Frozen claims line still frozen under formatting variance.
  const frozenVariants = [ROUTED_NUMBER, '14699166767', '4699166767', ' +1 (469) 916-6767 ', '1-469-916-6767'];
  frozenVariants.forEach(v => {
    const route = resolveSpecialist(v, {});
    assert.strictEqual(route.specialist, 'claims', 'frozen line variant "' + v + '" must resolve to claims, got ' + JSON.stringify(route));
  });

  // 2. Frozen line is NOT divertible by query even with formatting variance.
  const diverted = resolveSpecialist('14699166767', { specialist: 'plumbing' });
  assert.strictEqual(diverted.specialist, 'claims', 'frozen line must not be divertible by query param');

  // 3. Each trade DID resolves to its own persona under formatting variance,
  //    and must NOT silently fall back to the 'claims' default.
  Object.keys(DID_MAP).forEach(did => {
    if (did === ROUTED_NUMBER) return;
    const expectedSpecialist = typeof DID_MAP[did] === 'object' ? DID_MAP[did].specialist : DID_MAP[did];
    const bareDigits = did.replace(/[^0-9]/g, '');
    const variants = [did, bareDigits, ' ' + did + ' ', did.replace('+1', '1-')];
    variants.forEach(v => {
      const route = resolveSpecialist(v, {});
      assert.strictEqual(route.specialist, expectedSpecialist,
        'DID ' + did + ' variant "' + v + '" must resolve to ' + expectedSpecialist + ', got ' + JSON.stringify(route));
    });
  });

  // 3b. Verify 469 & 754 Demo-Only DID lock + 972 COS support DID lock
  const claimsDemo = resolveSpecialist('+14699166767', { specialist: 'plumbing' });
  assert.strictEqual(claimsDemo.specialist, 'claims');
  assert.strictEqual(claimsDemo.demoOnly, true);

  const plumbDemo = resolveSpecialist('+17543342877', { specialist: 'claims' });
  assert.strictEqual(plumbDemo.specialist, 'plumbing');
  assert.strictEqual(plumbDemo.demoOnly, true);

  const cos972 = resolveSpecialist('+19723099156', { specialist: 'plumbing' });
  assert.strictEqual(cos972.specialist, 'cos_hermes');
  assert.strictEqual(cos972.supportLine, true);

  // 4. Unknown DID + unknown query specialist still fails loud (no silent
  //    claims fallback), proving the lock didn't get loosened generally.
  const unknown = resolveSpecialist('+19995550001', { specialist: 'not_a_real_specialist' });
  assert.ok(unknown.defect, 'unknown DID + unknown query must produce a defect, not a silent route');

  // 5. Latency budget: normalization/lookup must add negligible overhead to
  //    the per-call audio/webhook pipeline. Budget is generous (5ms/call avg)
  //    relative to Twilio's multi-second webhook timeout.
  const ITER = 5000;
  const start = process.hrtime.bigint();
  for (let i = 0; i < ITER; i++) {
    resolveSpecialist(i % 2 === 0 ? '14699166767' : '+17543342877', {});
  }
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  const perCallMs = elapsedMs / ITER;
  assert.ok(perCallMs < 5, 'resolveSpecialist per-call latency ' + perCallMs.toFixed(4) + 'ms exceeds 5ms budget');

  console.log('[TELEPHONY-DID-LOCK-05] PASS — DID lock holds under formatting variance; per-call latency ' +
    perCallMs.toFixed(4) + 'ms (budget 5ms) over ' + ITER + ' iterations.');
}

run();
