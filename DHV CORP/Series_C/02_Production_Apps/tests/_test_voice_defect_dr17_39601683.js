// VOICE-DEFECT-39601683-DR-17 self-test: SMS-pivot circuit breakers must
// recite the facts-of-loss summary before the terminal close, same as the
// normal summaryConfirm slot does. Covers all 3 bypass points that used to
// call triggerSms/isFinal without ever building the summary.
const engine = require('./claims_intake_engine.js');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.log('FAIL: ' + msg); } else { console.log('PASS: ' + msg); } }

function freshSession() {
  return {
    fnolData: { lossType: 'collision', policyNumber: 'POL-88392', locationOfLoss: 'Main St & Elm Ave', vehicleInfo: '2024 Ford F150' },
    lossType: 'collision', language: 'en', hasGreeted: true, turnCount: 3,
    askedSlots: ['narrative', 'losstype', 'vehicle', 'location'], flaggedSlots: [],
    transcript: '', consecutiveReasks: 0
  };
}

// 1) Low-confidence circuit breaker (2 consecutive low-confidence turns)
let s1 = freshSession();
engine.evaluateTurn(s1, 'mumble', { language: 'en', isLowConfidence: true });
let r1 = engine.evaluateTurn(s1, 'mumble again', { language: 'en', isLowConfidence: true });
const text1 = r1.speechChunks.map(c => c.text).join(' ');
assert(r1.isFinal === true && r1.triggerSms === true, 'low-confidence breaker still triggers SMS pivot');
assert(/facts|hechos|POL-88392|Ford F150/i.test(text1), 'low-confidence breaker recites facts summary: ' + text1);

// 2) Explicit "text me" intent pivot
let s2 = freshSession();
let r2 = engine.evaluateTurn(s2, 'just text me a link', { language: 'en' });
const text2 = r2.speechChunks.map(c => c.text).join(' ');
assert(r2.isFinal === true && r2.triggerSms === true, 'explicit text-me pivot still triggers SMS');
assert(/POL-88392|Ford F150/i.test(text2), 'explicit text-me pivot recites facts summary: ' + text2);

// 3) Mandatory-fields-incomplete gate (callerEnded with blank mandatory fields)
let s3 = freshSession();
s3.fnolData = { lossType: 'collision' }; // mandatory fields blank
s3.turnCount = 2;
let r3 = engine.evaluateTurn(s3, 'that is all, goodbye', { language: 'en' });
const text3 = r3.speechChunks.map(c => c.text).join(' ');
assert(r3.isFinal === true && r3.triggerSms === true, 'mandatory-incomplete gate still triggers SMS');
assert(/facts|Let me make sure/i.test(text3), 'mandatory-incomplete gate recites facts summary: ' + text3);

console.log(failures === 0 ? 'ALL_PASS' : (failures + '_FAILURES'));
process.exit(failures === 0 ? 0 : 1);
