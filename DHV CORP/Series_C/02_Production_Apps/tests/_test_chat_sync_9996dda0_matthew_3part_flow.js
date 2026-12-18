/**
 * CHAT-SYNC-9996DDA0-MATTHEW-3PART-FLOW-01 self-test.
 *
 * Drives the real voice_webhook_server.js over real HTTP (same stub
 * technique as _test_voice_defect_dr09.js) through the Host Matthew demo
 * flow and asserts:
 *  1. The opening turn explicitly frames the three-part demo.
 *  2. A detailed capability question is answered, then the SAME pending
 *     question is re-asked (no repetitive loop, no silent misclassification).
 *  3. The SMS-vs-desktop question is never skipped: declining both triggers
 *     an explicit desktop fallback ask, each branch speaks an explicit
 *     confirmation line before handoff.
 *  4. The FNOL close pitches both live Angel intake AND AxiRate auditing of
 *     the prospect's EXISTING human adjusters/CSRs, plus a next-meeting ask.
 */
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const Module = require('module');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

const APP_DIR = __dirname;
const liveCallsStorePath = path.resolve(__dirname, '../../..', 'live_calls_store.json');
const leadsPath = path.join(__dirname, 'outreach_queue', 'leads.json');
const origLiveCalls = fs.existsSync(liveCallsStorePath) ? fs.readFileSync(liveCallsStorePath, 'utf8') : null;
const origLeads = fs.existsSync(leadsPath) ? fs.readFileSync(leadsPath, 'utf8') : null;
function restoreTestArtifacts() {
  if (origLiveCalls !== null) fs.writeFileSync(liveCallsStorePath, origLiveCalls, 'utf8');
  if (origLeads !== null) fs.writeFileSync(leadsPath, origLeads, 'utf8');
}
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'matthew3part-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'matthew3part-transcripts-'));

function writeStub(name, body) {
  const p = path.join(STUB_DIR, name + '.js');
  fs.writeFileSync(p, body, 'utf8');
  return p;
}
const stubPaths = {
  './sms_inbound_engine': writeStub('sms_inbound_engine', 'module.exports = { recordRecentCall: () => {}, handleInboundSms: async () => ({ status: 200, body: "<Response/>" }) };'),
  './post_call_dashboard': writeStub('post_call_dashboard', 'module.exports = { recordCallArtifacts: () => ({ record: { token: "t" }, link: "http://stub/link" }), handleDashboardRequest: () => false };'),
  './post_call_link_sender': writeStub('post_call_link_sender', 'module.exports = { sendPostCallLink: async () => {}, handleOutboxRequest: () => false };'),
};
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (parent && parent.filename === path.join(APP_DIR, 'voice_webhook_server.js') && stubPaths[request]) {
    return stubPaths[request];
  }
  return origResolve.call(this, request, parent, ...rest);
};
process.env.TRANSCRIPT_DIR = TRANSCRIPT_DIR;
process.env.PORT = '0';
delete require.cache[require.resolve('./voice_webhook_server.js')];
delete require.cache[require.resolve('./claims_intake_engine.js')];
delete require.cache[require.resolve('./dashboard_tour_engine.js')];
const serverModule = require('./voice_webhook_server.js');
Module._resolveFilename = origResolve;

function post(port, pathName, formBody) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(formBody).toString();
    const req = http.request({
      host: '127.0.0.1', port, path: pathName, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const httpServer = serverModule.server;
  await new Promise((resolve, reject) => {
    httpServer.listen(0, '127.0.0.1', resolve);
    httpServer.on('error', reject);
  });
  const port = httpServer.address().port;
  ok(port > 0, 'server is listening on ephemeral port ' + port);

  // --- Scenario A: 3-part intro + capability Q&A loop + SMS-decline->desktop-fallback ---
  const callA = 'CA-MATTHEW3PART-A-' + Date.now();
  const openTurn = await post(port, '/voice', { CallSid: callA, From: '+15551110001' });
  ok(/three parts/i.test(openTurn), 'Host Matthew explicitly frames the three-part demo upfront: ' + openTurn.replace(/\s+/g, ' ').slice(0, 220));
  ok(/part one/i.test(openTurn) && /part two/i.test(openTurn) && /part three/i.test(openTurn), 'all three parts are enumerated in the opening turn');

  // Caller answers the role question normally.
  await post(port, '/voice/handle', { CallSid: callA, From: '+15551110001', SpeechResult: 'Pat Rivera, VP of Claims at Meridian Mutual' });

  // Caller asks a detailed capability question instead of answering the device question.
  const faqTurn1 = await post(port, '/voice/handle', { CallSid: callA, From: '+15551110001', SpeechResult: 'Before that, how much does this cost?' });
  ok(/pric/i.test(faqTurn1), 'capability question about pricing is actually answered: ' + faqTurn1.replace(/\s+/g, ' ').slice(0, 220));
  ok(/laptop or desktop|near a laptop/i.test(faqTurn1) || /text a secure link/i.test(faqTurn1), 'after answering, Matthew re-asks the SAME pending device question rather than advancing blindly');

  // Caller asks a SECOND capability question — must still be answered, not looped forever.
  const faqTurn2 = await post(port, '/voice/handle', { CallSid: callA, From: '+15551110001', SpeechResult: 'And is it secure / HIPAA compliant?' });
  ok(/encrypt/i.test(faqTurn2), 'second capability question (security) is also answered: ' + faqTurn2.replace(/\s+/g, ' ').slice(0, 220));

  // Caller declines SMS ("no") -> explicit confirmation requires the desktop fallback ask, never skipped.
  const declineSms = await post(port, '/voice/handle', { CallSid: callA, From: '+15551110001', SpeechResult: 'no' });
  ok(/near a laptop or desktop computer instead/i.test(declineSms), 'declining the mobile SMS offer triggers the explicit desktop fallback ask: ' + declineSms.replace(/\s+/g, ' ').slice(0, 220));

  // Caller confirms desktop in the fallback turn -> explicit confirmation line spoken before handoff.
  const confirmDesktop = await post(port, '/voice/handle', { CallSid: callA, From: '+15551110001', SpeechResult: 'yes I am on my desktop' });
  ok(/all set on a computer/i.test(confirmDesktop), 'explicit confirmation line is spoken for the desktop branch, never skipped: ' + confirmDesktop.replace(/\s+/g, ' ').slice(0, 220));
  ok(/Connecting you now to Agent Angel/i.test(confirmDesktop), 'handoff to Agent Angel still happens after explicit confirmation');

  // --- Scenario B: caller takes the SMS branch -> explicit SMS confirmation line ---
  const callB = 'CA-MATTHEW3PART-B-' + Date.now();
  await post(port, '/voice', { CallSid: callB, From: '+15551110002' });
  await post(port, '/voice/handle', { CallSid: callB, From: '+15551110002', SpeechResult: 'Jordan Lee, Claims Director at Acme Insurance' });
  const smsTurn = await post(port, '/voice/handle', { CallSid: callB, From: '+15551110002', SpeechResult: 'please text my phone' });
  ok(/text that link to your phone/i.test(smsTurn), 'explicit SMS confirmation line is spoken for the SMS branch: ' + smsTurn.replace(/\s+/g, ' ').slice(0, 220));

  // --- Scenario C: closing overhaul — complete a minimal FNOL intake and check the dual pitch ---
  const callC = 'CA-MATTHEW3PART-C-' + Date.now();
  await post(port, '/voice', { CallSid: callC, From: '+15551110003' });
  await post(port, '/voice/handle', { CallSid: callC, From: '+15551110003', SpeechResult: 'Alex Kim, Ops Manager at Meridian Mutual' });
  await post(port, '/voice/handle', { CallSid: callC, From: '+15551110003', SpeechResult: 'yes I am on a desktop' });
  let turn = await post(port, '/voice/handle', { CallSid: callC, From: '+15551110003', SpeechResult: 'I was in a collision on Main Street' });
  let guard = 0;
  while (!/What you just experienced/i.test(turn) && guard < 15) {
    turn = await post(port, '/voice/handle', { CallSid: callC, From: '+15551110003', SpeechResult: 'yes that is correct, policy POL12345, 2024 Honda Civic, no injuries, no photos' });
    guard++;
  }
  ok(/What you just experienced/i.test(turn), 'closing reaches the overhauled dual pitch within a bounded number of turns (guard=' + guard + ')');
  ok(/live, zero-wait FNOL intake/i.test(turn), 'closing pitches Angel live FNOL intake: ' + turn.replace(/\s+/g, ' ').slice(0, 300));
  ok(/AxiRate/i.test(turn) && /EXISTING human adjusters/i.test(turn), 'closing pitches AxiRate auditing the prospect\'s EXISTING human adjusters/CSRs: ' + turn.replace(/\s+/g, ' ').slice(0, 400));
  ok(/schedule a brief meeting with your decision-makers/i.test(turn), 'closing asks to schedule the next decision-maker meeting: ' + turn.replace(/\s+/g, ' ').slice(0, 400));

  
  // --- Scenario D: Spanish parity — 3-part intro, desktop fallback in Spanish ---
  const callD = 'CA-MATTHEW3PART-D-' + Date.now();
  await post(port, '/voice', { CallSid: callD, From: '+15551110004' });
  const esIntro = await post(port, '/voice/handle', { CallSid: callD, From: '+15551110004', SpeechResult: 'Hola, hablo español, soy Carlos Rivera, director de operaciones' });
  ok(/tres partes/i.test(esIntro) || /español/i.test(esIntro) || /Angel/i.test(esIntro), 'Spanish language path active: ' + esIntro.replace(/\s+/g, ' ').slice(0, 220));
  const esFallback = await post(port, '/voice/handle', { CallSid: callD, From: '+15551110004', SpeechResult: 'no' });
  ok(/computadora|escritorio|pantalla/i.test(esFallback), 'Spanish desktop fallback prompt returned: ' + esFallback.replace(/\s+/g, ' ').slice(0, 220));
  const esConfirmDesktop = await post(port, '/voice/handle', { CallSid: callD, From: '+15551110004', SpeechResult: 'sí, estoy en la computadora de escritorio' });
  ok(/todo listo en su computadora|conectando ahora con Agent Angel/i.test(esConfirmDesktop), 'Spanish desktop confirmation and handoff spoken: ' + esConfirmDesktop.replace(/\s+/g, ' ').slice(0, 220));
  // --- Scenario E: 3+ capability questions asked BEFORE the role is ever given must never
  // corrupt name/company/role capture once the FAQ cap (2) is exhausted — the 3rd+ question
  // keeps re-asking the role question instead of silently storing the question as the role.
  const callE = 'CA-MATTHEW3PART-E-' + Date.now();
  await post(port, '/voice', { CallSid: callE, From: '+15551110005' });
  const faqRole1 = await post(port, '/voice/handle', { CallSid: callE, From: '+15551110005', SpeechResult: 'how much does this cost?' });
  ok(/pric/i.test(faqRole1), 'FAQ #1 in role phase is answered: ' + faqRole1.replace(/\s+/g, ' ').slice(0, 220));
  const faqRole2 = await post(port, '/voice/handle', { CallSid: callE, From: '+15551110005', SpeechResult: 'is it HIPAA compliant?' });
  ok(/encrypt/i.test(faqRole2), 'FAQ #2 in role phase is answered: ' + faqRole2.replace(/\s+/g, ' ').slice(0, 220));
  const faqRole3 = await post(port, '/voice/handle', { CallSid: callE, From: '+15551110005', SpeechResult: 'does it integrate with Guidewire?' });
  ok(/name, company, and role/i.test(faqRole3), 'FAQ #3 (cap exhausted) redirects back to the role question instead of swallowing it as the answer: ' + faqRole3.replace(/\s+/g, ' ').slice(0, 220));
  const realRole = await post(port, '/voice/handle', { CallSid: callE, From: '+15551110005', SpeechResult: 'Dana Osei, Claims Supervisor at Harbor Point Mutual' });
  ok(/four to six minutes/i.test(realRole) && /quick check/i.test(realRole), 'real role answer is finally accepted and the flow advances to the device question: ' + realRole.replace(/\s+/g, ' ').slice(0, 220));

  // --- Scenario F: caller declines BOTH SMS and desktop (double "no") — the one
  // explicit-confirmation branch (confirmNeither) not yet covered above. It must
  // still speak an explicit confirmation line and still hand off, never silently
  // skip confirmation just because neither offer was accepted.
  const callF = 'CA-MATTHEW3PART-F-' + Date.now();
  await post(port, '/voice', { CallSid: callF, From: '+15551110006' });
  await post(port, '/voice/handle', { CallSid: callF, From: '+15551110006', SpeechResult: 'Robin Chen, Claims Manager at Lakeside Mutual' });
  const declineSms2 = await post(port, '/voice/handle', { CallSid: callF, From: '+15551110006', SpeechResult: 'no' });
  ok(/near a laptop or desktop computer instead/i.test(declineSms2), 'scenario F: declining SMS triggers the explicit desktop fallback ask: ' + declineSms2.replace(/\s+/g, ' ').slice(0, 220));
  const declineBoth = await post(port, '/voice/handle', { CallSid: callF, From: '+15551110006', SpeechResult: 'no, neither works for me' });
  ok(/make sure a recap link is available/i.test(declineBoth), 'scenario F: declining both SMS and desktop still speaks the explicit confirmNeither confirmation line, never skipped: ' + declineBoth.replace(/\s+/g, ' ').slice(0, 220));
  ok(/Connecting you now to Agent Angel/i.test(declineBoth), 'scenario F: handoff to Agent Angel still happens after the confirmNeither confirmation');

  // --- Scenario G: Spanish closing dual-pitch — the closePitchBoth string exists in
  // claims_intake_engine.js (es) but was never independently driven end-to-end through
  // a real FNOL intake call before this test. Confirms the overhauled dual Angel/AxiRate
  // close plus decision-maker meeting ask also fires correctly on the Spanish language path.
  const callG = 'CA-MATTHEW3PART-G-' + Date.now();
  await post(port, '/voice', { CallSid: callG, From: '+15551110007' });
  await post(port, '/voice/handle', { CallSid: callG, From: '+15551110007', SpeechResult: 'Hola, hablo español, soy Maria Lopez, gerente de reclamos' });
  await post(port, '/voice/handle', { CallSid: callG, From: '+15551110007', SpeechResult: 'sí, estoy en la computadora' });
  let turnEs = await post(port, '/voice/handle', { CallSid: callG, From: '+15551110007', SpeechResult: 'tuve una colisión en la calle principal' });
  let guardEs = 0;
  while (!/acaba de experimentar/i.test(turnEs) && guardEs < 15) {
    turnEs = await post(port, '/voice/handle', { CallSid: callG, From: '+15551110007', SpeechResult: 'sí correcto, póliza POL98765, Honda Civic 2024, sin heridos, sin fotos' });
    guardEs++;
  }
  ok(/acaba de experimentar/i.test(turnEs), 'Spanish closing reaches the overhauled dual pitch within a bounded number of turns (guard=' + guardEs + ')');
  ok(/toma de datos FNOL en vivo/i.test(turnEs), 'Spanish closing pitches Angel live FNOL intake: ' + turnEs.replace(/\s+/g, ' ').slice(0, 300));
  ok(/AxiRate/i.test(turnEs) && /HUMANOS EXISTENTES/i.test(turnEs), 'Spanish closing pitches AxiRate auditing the prospect\'s EXISTING human adjusters/CSRs: ' + turnEs.replace(/\s+/g, ' ').slice(0, 400));
  ok(/reunión con sus responsables de decisión/i.test(turnEs), 'Spanish closing asks to schedule the next decision-maker meeting: ' + turnEs.replace(/\s+/g, ' ').slice(0, 400));

  // --- Scenario H: 3+ capability questions asked during the DEVICE phase (after the
  // role is already given) must get the same explicit redirect the role phase gives,
  // not fall through into the SMS/desktop regex and get misread as a "no" to the device
  // offer once the FAQ cap (2) is exhausted.
  const callH = 'CA-MATTHEW3PART-H-' + Date.now();
  await post(port, '/voice', { CallSid: callH, From: '+15551110008' });
  await post(port, '/voice/handle', { CallSid: callH, From: '+15551110008', SpeechResult: 'Taylor Nguyen, Claims VP at Pinecrest Mutual' });
  const faqDevice1 = await post(port, '/voice/handle', { CallSid: callH, From: '+15551110008', SpeechResult: 'how much does this cost?' });
  ok(/pric/i.test(faqDevice1), 'FAQ #1 in device phase is answered: ' + faqDevice1.replace(/\s+/g, ' ').slice(0, 220));
  const faqDevice2 = await post(port, '/voice/handle', { CallSid: callH, From: '+15551110008', SpeechResult: 'is it HIPAA compliant?' });
  ok(/encrypt/i.test(faqDevice2), 'FAQ #2 in device phase is answered: ' + faqDevice2.replace(/\s+/g, ' ').slice(0, 220));
  const faqDevice3 = await post(port, '/voice/handle', { CallSid: callH, From: '+15551110008', SpeechResult: 'does it integrate with Guidewire?' });
  ok(/follow-up call/i.test(faqDevice3) && /near a laptop or desktop already/i.test(faqDevice3), 'FAQ #3 in device phase (cap exhausted) redirects and re-asks the SAME device question instead of being misread as a device answer: ' + faqDevice3.replace(/\s+/g, ' ').slice(0, 220));
  const realDeviceAnswer = await post(port, '/voice/handle', { CallSid: callH, From: '+15551110008', SpeechResult: 'yes I am on a desktop' });
  ok(/all set on a computer|Connecting you now to Agent Angel/i.test(realDeviceAnswer), 'real device answer is finally accepted after the FAQ cap redirect: ' + realDeviceAnswer.replace(/\s+/g, ' ').slice(0, 220));

  restoreTestArtifacts();
  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
