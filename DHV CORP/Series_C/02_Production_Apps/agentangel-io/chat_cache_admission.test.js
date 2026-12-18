'use strict';

/**
 * chat_cache_admission.test.js — Table-driven unit test for AC-6 (CHATTRUST-01)
 */

const { admit } = require('./chat_cache_admission');

const cases = [
  {
    name: 'Clean answer passes admission',
    input: { persona: 'claims', message: 'how do I report a hit and run', history: [], response: 'You can report a hit and run by gathering the time, location, and photos of damage before calling our claims team.', provider: 'gemini' },
    expectedAdmit: true,
    expectedReason: null
  },
  {
    name: 'Client history present rejects admission',
    input: { persona: 'claims', message: 'is my bumper covered', history: [{ role: 'user', content: 'hi' }], response: 'Coverage is subject to policy terms and inspection.', provider: 'gemini' },
    expectedAdmit: false,
    expectedReason: 'client_history_present'
  },
  {
    name: 'Response containing phone PII rejects admission',
    input: { persona: 'plumbing', message: 'what is your phone number', history: [], response: 'Please call us directly at 555-0199 for emergency plumbing dispatches.', provider: 'gemini' },
    expectedAdmit: false,
    expectedReason: 'pii_in_response'
  },
  {
    name: 'Over-promise language rejects admission',
    input: { persona: 'claims', message: 'will I get paid', history: [], response: 'Don’t worry, your claim is fully approved for the maximum amount.', provider: 'gemini' },
    expectedAdmit: false,
    expectedReason: 'overpromise'
  },
  {
    name: 'Fallback handler response rejects admission',
    input: { persona: 'roofing', message: 'hail damage', history: [], response: 'An internal error occurred. Please try again.', provider: 'fallback_handler' },
    expectedAdmit: false,
    expectedReason: 'error_response'
  },
  {
    name: 'Short response rejects admission',
    input: { persona: 'general', message: 'hello', history: [], response: 'Hello there!', provider: 'gemini' },
    expectedAdmit: false,
    expectedReason: 'too_short'
  }
];

let passed = 0;
let total = cases.length;

console.log(`Running ${total} chat cache admission test cases...`);

for (const c of cases) {
  const result = admit(c.input);
  const admitMatch = result.admit === c.expectedAdmit;
  const reasonMatch = c.expectedReason === null ? result.reasons.length === 0 : result.reasons.includes(c.expectedReason);

  if (admitMatch && reasonMatch) {
    passed++;
    console.log(`  ✅ [PASS] ${c.name}`);
  } else {
    console.error(`  ❌ [FAIL] ${c.name}`);
    console.error(`     Expected admit: ${c.expectedAdmit}, Got: ${result.admit}`);
    console.error(`     Expected reason: ${c.expectedReason}, Got: ${result.reasons.join(', ')}`);
  }
}

console.log(`\nResults: PASS ${passed}/${total}`);
if (passed !== total) {
  process.exit(1);
} else {
  console.log(`PASS ${passed}/${total}`);
  process.exit(0);
}
