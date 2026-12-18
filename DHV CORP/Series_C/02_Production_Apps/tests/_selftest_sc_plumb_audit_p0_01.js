/**
 * SC-PLUMB-AUDIT-P0-01 self-test: run with `node _selftest_sc_plumb_audit_p0_01.js`.
 * Never sets TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN, so smsOutboundSender stays
 * in its dry-run (no-network) path for this whole run.
 */
process.env.TWILIO_PLUMBING_NUMBER = '+15551234567';
const assert = require('assert');
const path = require('path');
const SPEC_DIR = process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..'); // default: deploy-artifact root copy (fixed 2026-12-02: tests lived in tests/ but required ./)
const srv = require(path.join(SPEC_DIR, 'voice_webhook_server.js'));

let failures = 0;
function check(label, cond) {
  if (cond) { console.log('PASS:', label); }
  else { failures++; console.error('FAIL:', label); }
}

// (1) Frozen line isolation: 469 ALWAYS resolves claims, even if a caller
// somehow sends ?mode=plumbing on that exact DID.
const frozen1 = srv.resolveSpecialist('+14699166767', {});
const frozen2 = srv.resolveSpecialist('+14699166767', { mode: 'plumbing' });
const frozen3 = srv.resolveSpecialist('+14699166767', { specialist: 'plumbing' });
check('469 with no query resolves claims', frozen1.specialist === 'claims');
check('469 with mode=plumbing still resolves claims (frozen)', frozen2.specialist === 'claims');
check('469 with specialist=plumbing still resolves claims (frozen)', frozen3.specialist === 'claims');

// (2) Dedicated Plumbing DID (hardcoded) routes directly to plumbing, zero menu.
const plumbingByDid = srv.resolveSpecialist('+17543342877', {});
check('hardcoded plumbing DID resolves plumbing', plumbingByDid.specialist === 'plumbing');

// (3) TWILIO_PLUMBING_NUMBER env var is honored as an additional/override DID.
// (stale expectation fixed 2026-12-02: the env DID is resolved dynamically inside resolveSpecialist, it is not stored in DID_MAP)
const plumbingByEnvDid = srv.resolveSpecialist('+15551234567', {});
check('env-configured plumbing DID resolves plumbing', plumbingByEnvDid.specialist === 'plumbing');

// (4) One-number-per-specialist: an UNMAPPED number fails closed even with ?mode=plumbing (VOICE-SPECROUTE-01; the old alias fallback was removed).
const plumbingByMode = srv.resolveSpecialist('+19995550000', { mode: 'plumbing' });
check('unmapped number with ?mode=plumbing fails closed (no hijack)', /^unknown_did:/.test(plumbingByMode.defect || '') && !plumbingByMode.specialist);

// (5) Missed-call recovery text (replaced fireMissedCallTextBack): consent-gated, TCPA opt-out, plumbing-specific. Never sends without affirmative consent.
(async () => {
  const result = srv.sendMissedCallRecoverySms({ fromNumber: '+12145550123', specialist: 'plumbing', callSid: 'CA-SELFTEST-' + Date.now(), smsConsent: false, ticket: {} });
  check('missed-call text suppressed without affirmative consent', !!result && result.sent === false && result.status === 'SUPPRESSED_NO_AFFIRMATIVE_CONSENT');
  check('missed-call text body carries TCPA opt-out', /reply stop/i.test(result.body || ''));
  check('missed-call text body is plumbing-specific', /plumbing/i.test(result.body || ''));

  console.log(failures === 0 ? '\nALL PASS' : '\n' + failures + ' FAILURE(S)');
  process.exit(failures === 0 ? 0 : 1);
})();
