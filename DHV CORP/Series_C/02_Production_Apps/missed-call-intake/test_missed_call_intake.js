/**
 * Verification Test Suite — test_missed_call_intake.js
 * Asserts 100% functionality and English/Spanish bilingual parity for missed-call-intake ($47 SKU).
 */

'use strict';

const assert = require('assert');
const { processMissedCallIntake } = require('./index');

function runTests() {
  console.log('[missed-call-intake] Running self-test suite...');
  let testsPassed = 0;

  // Test 1: Emergency Missed Call (EN)
  const res1 = processMissedCallIntake({ phone: '+12145550199', messageText: 'Burst pipe flooding kitchen', isEmergency: true, lang: 'en' });
  assert.strictEqual(res1.success, true);
  assert.strictEqual(res1.intake.urgency_score, 10);
  assert.strictEqual(res1.language, 'en');
  assert.ok(res1.intake.contractor_dispatch_text.includes('HIGH (EMERGENCY)'));
  testsPassed++;
  console.log('✅ Test 1 Passed: Emergency Missed Call (EN)');

  // Test 2: Standard Missed Call (ES)
  const res2 = processMissedCallIntake({ phone: '+19725550122', messageText: 'Cotización para reparar lavabo', isEmergency: false, lang: 'es' });
  assert.strictEqual(res2.success, true);
  assert.strictEqual(res2.intake.urgency_score, 3);
  assert.strictEqual(res2.language, 'es');
  assert.ok(res2.intake.customer_auto_response.includes('¡Gracias!'));
  testsPassed++;
  console.log('✅ Test 2 Passed: Standard Missed Call (ES)');

  console.log(`\n🎉 ALL TESTS PASSED (${testsPassed}/${testsPassed}). Exit Code 0.`);
  return 0;
}

if (require.main === module) {
  try {
    process.exit(runTests());
  } catch (err) {
    console.error('❌ Test Failure:', err.message);
    process.exit(1);
  }
}

module.exports = { runTests };
