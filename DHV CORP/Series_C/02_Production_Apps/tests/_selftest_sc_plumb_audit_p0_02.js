/**
 * SC-PLUMB-AUDIT-P0-02 self-test: run with `node _selftest_sc_plumb_audit_p0_02.js`.
 */
const path = require('path');
const SPEC_DIR = process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..'); // default: deploy-artifact root copy (fixed 2026-12-02: tests lived in tests/ but required ./)
const engine = require(path.join(SPEC_DIR, 'plumbing_intake_engine'));
const specialists = require(path.join(SPEC_DIR, 'specialist_engines'));

let failures = 0;
function check(label, cond) {
  if (cond) { console.log('PASS:', label); }
  else { failures++; console.error('FAIL:', label); }
}

// --- 1) Life-safety triage distinguishes gas / sewage / scald / flood ---
check('gas leak classified as gas_leak', engine.triageLifeSafety('I smell gas in the kitchen').category === 'gas_leak');
check('gas leak carries evacuate protocol', /911|leave the building/i.test(engine.triageLifeSafety('gas leak', 'en').response));
check('sewage backup classified as sewage_backup', engine.triageLifeSafety('raw sewage backed up toilet').category === 'sewage_backup');
check('scald risk classified as scald_risk', engine.triageLifeSafety('the water is boiling and I got burned').category === 'scald_risk');
check('burst pipe classified as flood_burst', engine.triageLifeSafety('the pipe burst and is flooding').category === 'flood_burst');
check('gas wins over generic flood cue when both present', engine.triageLifeSafety('pipe burst and now I smell gas').category === 'gas_leak');
check('non-emergency text returns none', engine.triageLifeSafety('my faucet drips slowly').emergency === false);
check('ES gas cue detected', engine.triageLifeSafety('huele a gas en la cocina').category === 'gas_leak');

// --- 2) Diagnostic-fee objection handling ---
const obj = engine.handleDiagnosticFeeObjection('why do I have a diagnostic fee just to show up', 'en', {});
check('diagnostic fee objection detected', obj.triggered === true);
check('diagnostic fee response provided EN and never invents pricing', typeof obj.response === 'string' && obj.response.length > 0 && !/\$\d/.test(obj.response) && obj.policyBacked === false);
check('non-objection text not flagged', engine.handleDiagnosticFeeObjection('the sink is leaking', 'en', {}).triggered === false);

// --- 3) Property authority verification ---
check('owner statement classified homeowner; billing still fail-closed (Gate 3)', engine.verifyPropertyAuthority('I own the house').role === 'homeowner' && engine.verifyPropertyAuthority('I own the house').canAuthorizeBilling === false && engine.verifyPropertyAuthority('I own the house').requiresCallbackVerification === true);
check('tenant statement classified tenant, requires signoff', engine.verifyPropertyAuthority('I rent here, I am a tenant').requiresOwnerApproval === true && engine.verifyPropertyAuthority('I rent here, I am a tenant').role === 'tenant');
check('property manager classified; billing fail-closed', engine.verifyPropertyAuthority('I am the property manager').role === 'property_manager' && engine.verifyPropertyAuthority('I am the property manager').canAuthorizeBilling === false);
check('unclear statement is unknown but not blocked', engine.verifyPropertyAuthority('the ceiling is dripping').role === 'unknown' && engine.verifyPropertyAuthority('the ceiling is dripping').canAuthorizeBilling === false);

// --- 4) Wired into the live plumbing call flow (specialist_engines.js) ---
const session = specialists.createSession('plumbing', 'CA-SELFTEST-P02-' + Date.now(), '+12145550123');
specialists.evaluateTurn(session, null, { language: 'en' }); // greeting
specialists.evaluateTurn(session, 'Maria Garcia', { language: 'en' }); // callerName
specialists.evaluateTurn(session, '123 Main St, Dallas', { language: 'en' }); // address
const r = specialists.evaluateTurn(session, 'I smell gas near the water heater', { language: 'en' }); // problemDescription
check('live flow sets ticket.emergency on gas cue', session.ticket.emergency === true);
check('live flow categorizes as gas_leak + human escalation', session.ticket.lifeSafetyTriage && session.ticket.lifeSafetyTriage.hazardId === 'gas_leak' && session.ticket.humanEscalationReady === true);
check('live flow speaks the gas evacuate protocol, not the flat ackUrgent line', /911|leave the building/i.test(r.speechChunks[0].text));

const session2 = specialists.createSession('plumbing', 'CA-SELFTEST-P02B-' + Date.now(), '+12145550124');
specialists.evaluateTurn(session2, null, { language: 'en' });
specialists.evaluateTurn(session2, 'John Smith', { language: 'en' });
specialists.evaluateTurn(session2, '456 Oak Ave', { language: 'en' });
specialists.evaluateTurn(session2, 'I rent here, I am a tenant and the drain is slow', { language: 'en' });
// Live flow no longer records tenant authority on the ticket (engine API is fail-closed and stateless); assert the slow-drain call is still a non-emergency and categorized.
check('live flow: tenant slow-drain is non-emergency, categorized as drain', session2.ticket.emergency === false && session2.ticket.plumbingCategory === 'DRAIN_TOILET_CLOG');

// VOICE-DEFECT-ctObject-DR-28: the gas case above was the only hazard the live
// flow was asserted against end-to-end — sewer and burst-pipe containment
// were only unit-tested at the engine layer, not through evaluateTurn.
const session3 = specialists.createSession('plumbing', 'CA-SELFTEST-P02C-' + Date.now(), '+12145550125');
specialists.evaluateTurn(session3, null, { language: 'en' });
specialists.evaluateTurn(session3, 'Pat Lee', { language: 'en' });
specialists.evaluateTurn(session3, '789 Elm St', { language: 'en' });
const r3 = specialists.evaluateTurn(session3, 'There is raw sewage backing up into my bathtub', { language: 'en' });
check('live flow categorizes as sewage_backup', session3.ticket.plumbingCategory === 'SEWER_MAIN_BACKUP' && session3.ticket.incidentClassification === 'SEWER_BACKUP');
check('live flow speaks the sewage containment line', /sewage|health hazard/i.test(r3.speechChunks[0].text));

const session4 = specialists.createSession('plumbing', 'CA-SELFTEST-P02D-' + Date.now(), '+12145550126');
specialists.evaluateTurn(session4, null, { language: 'en' });
specialists.evaluateTurn(session4, 'Sam Rivera', { language: 'en' });
specialists.evaluateTurn(session4, '321 Pine Rd', { language: 'en' });
const r4 = specialists.evaluateTurn(session4, 'My pipe just burst and water is flooding the kitchen', { language: 'en' });
check('live flow categorizes as burst pipe', session4.ticket.incidentClassification === 'BURST_PIPE');
check('live flow speaks the burst-pipe containment line', /main water shut-?off valve/i.test(r4.speechChunks[0].text));

console.log(failures === 0 ? '\nALL PASS' : '\n' + failures + ' FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
