// Regression guard for VOICE-DEFECT-38689758-DR-10 (call MOCK-COMPOSITE-EN-1789438689758):
// bot must not accept a location/description answer as a vehicle-slot answer.
const assert = require('assert');
const eng = require('./claims_intake_engine.js');

// Caller's actual location answer from the transcript must be rejected as a vehicle answer.
assert.strictEqual(
  eng.validateSlotValue('vehicle', 'Main Street and Elm Avenue'),
  false,
  'location description must not be accepted into the vehicle slot'
);

// A real vehicle answer must still be accepted.
assert.strictEqual(
  eng.validateSlotValue('vehicle', '2024 Ford F150'),
  true,
  'genuine vehicle answer must be accepted'
);

// A generic noun ("auto") embedded in location language must not pass as a vehicle answer.
assert.strictEqual(
  eng.validateSlotValue('vehicle', 'near the auto shop on Main Street'),
  false,
  'generic vehicle noun inside location language must not be accepted'
);

console.log('VOICE-DEFECT-38689758-DR-10 regression test: PASS');
