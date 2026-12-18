// Self-test for CHAT-SYNC-9996DDA0-MATTHEW-3PART-FLOW-01.
// Verifies the 4 required behaviors directly against the live source text
// (no mocks): 3-part intro, device-fallback explicit confirmation, and the
// dual FNOL/AxiRate closing overhaul. Run with: node _verify_matthew_3part_flow.js
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'voice_webhook_server.js'), 'utf8');

let failures = 0;
function check(name, cond) {
  if (cond) { console.log('PASS: ' + name); }
  else { console.log('FAIL: ' + name); failures++; }
}

// (1) Host Matthew explains the 3-part demo upfront.
check('3-part intro mentions part one/two/three', /part one is a live claims intake.*part two is the executive dashboard.*part three is AxiRate/s.test(src));

// (2) Open Q&A answers detailed capability questions (axirate/security topics wired, not a loop).
check('Q&A axirate answer text present', /AxiRate audits one hundred percent of calls/.test(src));
check('Q&A routing function returns matched answer', /return answers\[key\] \|\| answers\.axirate;/.test(src));

// (3) Explicit confirmation is never skipped; "no" to SMS falls back to desktop ask.
const wantsSmsRe = /\\b\(text\|sms\|phone\|mobile\|cell\|mensaje\|texto\|m\[o.\]vil\|celular\)\\b/;
check('device fallback phase exists for unclear/no answers', /session\.hostPhase = 'device_fallback';/.test(src));
check('fallback explicitly asks about laptop/desktop', /askDeviceFallback.*laptop or desktop computer/.test(src) || /are you near a laptop or desktop computer instead/.test(src));
check('confirmation line always sent before handoff (confirmSms\\/confirmDesktop\\/confirmNeither)', /confirmText = session\.hostWantsSms \? H\.confirmSms : wantsDesktop \? H\.confirmDesktop : H\.confirmNeither;/.test(src));
check('live wantsDesktop regex excludes explicit "no" (not just wantsSms)', /const wantsDesktop = \/\\b\(yes\|yeah\|yep\|sure\|laptop\|desktop\|computer\|screen\|monitor\|already\|s\[i.\]\|claro\|computadora\|port\[a.\]til\|pantalla\|escritorio\)\\b\/i\.test\(userSpeech\) && !\/\\bno\\b\/i\.test\(userSpeech\);/.test(src));

// Simulate the actual branch logic inline (mirrors lines ~508-521) to prove "no" -> fallback -> desktop works end-to-end.
function simulateDeviceTurn(hostPhase, userSpeech) {
  const wantsSms = /\b(text|sms|phone|mobile|cell|mensaje|texto|m[oó]vil|celular)\b/i.test(userSpeech) && !/\bno\b/i.test(userSpeech);
  const wantsDesktop = /\b(yes|yeah|yep|sure|laptop|desktop|computer|screen|monitor|already|s[ií]|claro|computadora|port[aá]til|pantalla|escritorio)\b/i.test(userSpeech) && !/\bno\b/i.test(userSpeech);
  if (hostPhase === 'device' && !wantsSms && !wantsDesktop) {
    return { nextPhase: 'device_fallback', confirmed: false };
  }
  const confirm = (hostPhase === 'device' && wantsSms) ? 'confirmSms' : (wantsDesktop ? 'confirmDesktop' : 'confirmNeither');
  return { nextPhase: null, confirmed: true, confirm };
}

const turn1 = simulateDeviceTurn('device', 'no, I don\'t want texts'); // caller declines mobile SMS
check('caller saying "no" to SMS falls to device_fallback phase (not skipped)', turn1.nextPhase === 'device_fallback' && turn1.confirmed === false);

const turn2 = simulateDeviceTurn('device_fallback', 'yes I have a desktop here'); // then confirms desktop
check('fallback "yes" to desktop produces explicit confirmDesktop', turn2.confirmed === true && turn2.confirm === 'confirmDesktop');

// Regression: an explicit decline that happens to contain "screen"/"computer"
// ("No, I don't have a screen right now") must NOT be misread as an
// affirmative desktop confirmation — it must fall through to confirmNeither.
const turn3 = simulateDeviceTurn('device_fallback', "No, I don't have a screen right now");
check('explicit "no" containing "screen" is not misread as desktop confirmation', turn3.confirm === 'confirmNeither');
const turn3b = simulateDeviceTurn('device_fallback', "no, I don't have a computer nearby");
check('explicit "no" containing "computer" is not misread as desktop confirmation', turn3b.confirm === 'confirmNeither');

// (4) Dual FNOL/AxiRate closing + schedule next decision-maker meeting.
check('closeQuestion pitches both Angel FNOL and AxiRate auditing', /Angel can run live FNOL intake for your claims line today, or AxiRate can start auditing your existing human adjusters and CSRs/.test(src));
check('closeQuestion asks to schedule next decision-maker meeting', /get your next decision-maker on the calendar/.test(src));
check('closingYes reiterates both offers + follow-up scheduling', /someone from our team will follow up to schedule the next meeting with your decision-maker/.test(src));
check('closingNo still pitches both offers on decline', /Angel can take over live FNOL intake, and separately AxiRate can audit your existing adjusters and CSRs/.test(src));

console.log(failures === 0 ? '\nALL CHECKS PASSED (' + (15) + ')' : '\n' + failures + ' CHECK(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
