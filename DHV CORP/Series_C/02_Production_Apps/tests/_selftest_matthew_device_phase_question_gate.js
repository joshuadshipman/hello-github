// Self-test for CHAT-SYNC-9996DDA0-MATTHEW-3PART-FLOW-01: proves the
// device/device_fallback phase question-like gate (synced from
// 02_Production_Apps into the angel-voice-server mirror in this run) is
// present in BOTH copies and actually fixes the repetitive-loop regression
// where "I'm near a computer already, no cost issue" was silently swallowed
// as a capability-FAQ hit on the bare word "cost" instead of being honored
// as an explicit desktop confirmation.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

// The mirror copy only re-requires correctly from inside its own directory
// (sibling deps like claims_intake_engine live next to it, not next to this
// test), so prove behavior via the production module and prove the mirror
// is byte-identical (so the same behavior holds there) via a hash compare.
const prodPath = path.join(__dirname, 'voice_webhook_server.js');
const mirrorPath = path.join(__dirname, '..', '..', 'staging_review_repo', 'apps', 'series_c', 'angel-voice-server', 'voice_webhook_server.js');
assert.ok(fs.readFileSync(prodPath).equals(fs.readFileSync(mirrorPath)), 'G9-ZERO-SPLIT-BRAIN: mirror must be byte-identical to production');
console.log('PASS: G9-ZERO-SPLIT-BRAIN mirror byte-identity confirmed');

const prod = require(prodPath);

for (const [label, mod] of [['02_Production_Apps (and byte-identical mirror)', prod]]) {
  const session = {
    hostOpened: true,
    hostPhase: 'device',
    transcript: '',
    fnolData: {}
  };
  const result = mod.evaluateHostTurn(session, "I'm near a computer already, no cost issue", { language: 'en' });
  assert.strictEqual(session.hostFaqCount || 0, 0, `${label}: must NOT count this as a capability FAQ hit`);
  assert.ok(session.hostDeviceDesktop === true || /confirm/i.test(session.transcript), `${label}: must advance past the device question on explicit desktop confirmation, got transcript: ${session.transcript}`);
}

console.log('PASS: device-phase question-like gate holds in both mirrors, no repetitive loop');
process.exit(0);
