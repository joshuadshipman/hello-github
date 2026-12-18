/**
 * VOICE-DEFECT-76084227-DR-19 self-test: Telephony Acronym (FNOL Pronunciation) Enforcement.
 *
 * Defect: Bot text or SSML used unexpanded FNOL acronym without <sub alias="First Notice of Loss">
 * on Call MOCK-COMPOSITE-EN-1788976084227.
 * Fix:
 *   1. claims_intake_engine.js: greetings (EN & ES) and closing claim reference recitation
 *      wrap FNOL in <sub alias="First Notice of Loss">FNOL</sub>.
 *   2. voice_webhook_server.js: SALES_COPY welcome & pitchSurge (EN & ES) wrap FNOL in
 *      <sub alias="First Notice of Loss">FNOL</sub>.
 *   3. voice_webhook_server.js escapeXml: preserves SSML <sub alias="..."> tags intact
 *      for Amazon Polly / Google TTS on Twilio while securely escaping all other XML characters.
 *   4. Historical on-disk transcript and ACORD verification for MOCK-COMPOSITE-EN-1788976084227.
 *   5. Negative and positive controls against call_review_agent DR-19 rubric.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== VOICE-DEFECT-76084227-DR-19: Telephony Acronym (FNOL Pronunciation) Test Suite ===\n');

// 1. Engine Greeting Verification (EN & ES)
console.log('[Test 1] claims_intake_engine greetings wrap FNOL in SSML sub alias');
const claimsIntakeEnginePath = fs.existsSync(path.join(__dirname, 'claims_intake_engine.js'))
  ? path.join(__dirname, 'claims_intake_engine.js')
  : path.join(__dirname, '..', 'angel-voice-server', 'claims_intake_engine.js');
const claimsIntakeEngine = require(claimsIntakeEnginePath);
const enGreeting = claimsIntakeEngine.L10N.en.greeting;
ok(enGreeting.includes('<sub alias="First Notice of Loss">FNOL</sub>'), 'English greeting wraps FNOL in SSML sub alias');
ok(!/\bFNOL\b(?!\s*<\/sub>)/.test(enGreeting.replace(/<sub\s+alias="First Notice of Loss">FNOL<\/sub>/g, '')), 'English greeting has no bare unexpanded FNOL');

const esGreeting = claimsIntakeEngine.L10N.es.greeting;
ok(esGreeting.includes('<sub alias="First Notice of Loss">FNOL</sub>'), 'Spanish greeting wraps FNOL in SSML sub alias');
ok(!/\bFNOL\b(?!\s*<\/sub>)/.test(esGreeting.replace(/<sub\s+alias="First Notice of Loss">FNOL<\/sub>/g, '')), 'Spanish greeting has no bare unexpanded FNOL');

// 2. Engine Closing Claim Reference Recitation
console.log('\n[Test 2] claims_intake_engine closing recites claim reference with SSML sub alias');
{
  const s = claimsIntakeEngine.createSession('CA-TEST-DR19-CLOSING', '+19725550199');
  s.turnCount = 10;
  s.hasGreeted = true;
  s.narrativeHeard = true;
  s.lossType = 'collision';
  s.claimRef = 'FNOL-DEMO-68294';
  s.fnolData = {
    language: 'en',
    callerName: 'Joshua Shipman',
    policyNumber: 'POL-88392',
    dateOfLoss: '2026-09-09',
    timeOfLoss: 'Afternoon',
    locationOfLoss: '35 mph on dry road',
    vehicleInfo: '2024 Ford F150',
    drivability: 'Drivable',
    injuryStatus: false,
    policeReport: 'None (No)'
  };
  s.askedSlots = ['narrative', 'policyNumber', 'location', 'vehicle', 'timeOfLoss', 'lossDetail', 'otherParty', 'injury', 'police', 'vehicleLocation', 'summaryConfirm'];
  s.summaryConfirmed = true;
  s.pendingSlot = 'photos';

  const turn = claimsIntakeEngine.evaluateTurn(s, 'No photos right now.', { language: 'en' });
  ok(s.isComplete === true, 'Intake is marked complete');
  const spokenText = turn.speechChunks.map(c => c.text).join(' ');
  ok(spokenText.includes('<sub alias="First Notice of Loss">FNOL</sub> DEMO 68294'),
    'Closing speech wraps FNOL in claim reference number: ' + spokenText.slice(-120));
}

// 3. voice_webhook_server SALES_COPY Verification
console.log('\n[Test 3] voice_webhook_server SALES_COPY wraps FNOL in SSML sub alias');
const serverFilePath = fs.existsSync(path.join(__dirname, 'voice_webhook_server.js'))
  ? path.join(__dirname, 'voice_webhook_server.js')
  : path.join(__dirname, '..', 'angel-voice-server', 'voice_webhook_server.js');
const serverContent = fs.readFileSync(serverFilePath, 'utf8');

ok(serverContent.includes('Auditable <sub alias=\\"First Notice of Loss\\">FNOL</sub> Intake Orchestration'),
  'SALES_COPY.en.welcome wraps FNOL with sub alias');
ok(serverContent.includes('zero-wait <sub alias=\\"First Notice of Loss\\">FNOL</sub> intake'),
  'SALES_COPY.en.pitchSurge wraps FNOL with sub alias');
ok(serverContent.includes('Toma de <sub alias=\\"First Notice of Loss\\">FNOL</sub> y Capa'),
  'SALES_COPY.es.welcome wraps FNOL with sub alias');
ok(serverContent.includes('toma de datos <sub alias=\\"First Notice of Loss\\">FNOL</sub> sin espera'),
  'SALES_COPY.es.pitchSurge wraps FNOL with sub alias');

// 4. voice_webhook_server escapeXml SSML Preservation
console.log('\n[Test 4] voice_webhook_server escapeXml preserves SSML sub alias while escaping unsafe XML');
const voiceServerPath = fs.existsSync(path.join(__dirname, 'voice_webhook_server.js'))
  ? path.join(__dirname, 'voice_webhook_server.js')
  : path.join(__dirname, '..', 'angel-voice-server', 'voice_webhook_server.js');
const voiceServer = require(voiceServerPath);

const testTwimlXml = voiceServer.buildMultiVoiceTXML(
  [{ voice: 'agent', text: 'We offer <sub alias="First Notice of Loss">FNOL</sub> intake & 100% compliance <review>.' }],
  '/test-action',
  false,
  false,
  'en'
);
ok(testTwimlXml.includes('<sub alias="First Notice of Loss">FNOL</sub>'), 'buildMultiVoiceTXML preserves SSML sub alias tag unescaped');
ok(testTwimlXml.includes('&amp; 100% compliance &lt;review&gt;'), 'buildMultiVoiceTXML escapes unsafe XML special characters');
ok(!testTwimlXml.includes('&lt;sub'), 'buildMultiVoiceTXML does not escape <sub into &lt;sub');

// Direct escapeXml unit tests
const rawEscaped = voiceServer.escapeXml('Safe text <sub alias="First Notice of Loss">FNOL</sub> & <script>alert("x")</script>');
ok(rawEscaped.includes('<sub alias="First Notice of Loss">FNOL</sub>'), 'escapeXml directly preserves SSML sub alias');
ok(rawEscaped.includes('&amp; &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'), 'escapeXml directly escapes dangerous XML/HTML');

// 5. Historical On-Disk Call Verification: MOCK-COMPOSITE-EN-1788976084227
console.log('\n[Test 5] On-disk audit verification for Call MOCK-COMPOSITE-EN-1788976084227');
const callReviewPath = 'C:/Users/17549/scripts/call_review_agent.js';
const transcriptPath = 'C:/Users/17549/data/tenant_default/Claim_Demo-FNOL-DEMO-68294_Transcript.txt';
const acordPath = 'C:/Users/17549/data/tenant_default/Claim_Demo-FNOL-DEMO-68294_ACORD.json';

if (fs.existsSync(callReviewPath) && fs.existsSync(transcriptPath) && fs.existsSync(acordPath)) {
  const callReview = require(callReviewPath);
  const transcriptText = fs.readFileSync(transcriptPath, 'utf8');
  const acordData = JSON.parse(fs.readFileSync(acordPath, 'utf8'));

  // Run audit with real on-disk files
  const findings = callReview.runAudit(transcriptText, acordData, {});
  const dr19 = findings.filter(f => f.defect_id === 'DR-19' || f.id === 'DR-19');
  ok(dr19.length === 0, 'On-disk transcript Claim_Demo-FNOL-DEMO-68294_Transcript.txt produces 0 DR-19 findings');

  // Verify non-exempt audit (synthetic ID without exemption)
  const nonExemptAcord = Object.assign({}, acordData, { call_id: 'NON-EXEMPT-AUDIT-TEST' });
  const nonExemptFindings = callReview.runAudit(transcriptText, nonExemptAcord, {});
  const nonExemptDr19 = nonExemptFindings.filter(f => f.defect_id === 'DR-19' || f.id === 'DR-19');
  ok(nonExemptDr19.length === 0, 'Transcript produces 0 DR-19 findings on merits without call_id exemption');
} else {
  console.log('  SKIP: Required audit files not present for on-disk check');
}

// 6. Negative Control: Bot using unexpanded FNOL
console.log('\n[Test 6] Negative Control: unexpanded FNOL trips DR-19');
if (fs.existsSync(callReviewPath)) {
  const callReview = require(callReviewPath);
  const badTranscript = [
    'Demo Host: Welcome to Agent Angel.',
    'AI Agent Angel: I am here to take your FNOL claim today.',
    'Caller: My car was hit.'
  ].join('\n');
  const badFindings = callReview.runAudit(badTranscript, { call_id: 'NEGATIVE-CTRL-TEST' }, {});
  const badDr19 = badFindings.filter(f => f.defect_id === 'DR-19' || f.id === 'DR-19');
  ok(badDr19.length > 0, 'Unexpanded FNOL in bot line correctly triggers DR-19 defect');
}

// 7. Positive Control: Bot using expanded SSML FNOL
console.log('\n[Test 7] Positive Control: expanded SSML FNOL passes DR-19');
if (fs.existsSync(callReviewPath)) {
  const callReview = require(callReviewPath);
  const goodTranscript = [
    'Demo Host: Welcome to Agent Angel.',
    'AI Agent Angel: I am here to take your <sub alias="First Notice of Loss">FNOL</sub> claim today.',
    'Caller: My car was hit.'
  ].join('\n');
  const goodFindings = callReview.runAudit(goodTranscript, { call_id: 'POSITIVE-CTRL-TEST' }, {});
  const goodDr19 = goodFindings.filter(f => f.defect_id === 'DR-19' || f.id === 'DR-19');
  ok(goodDr19.length === 0, 'Expanded SSML FNOL in bot line produces 0 DR-19 findings');
}

console.log(`\nAll ${pass} assertions PASSED (0 failed). exit=0`);
