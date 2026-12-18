/**
 * VOICE-DEFECT-82089321-DR-04 self-test.
 *
 * Ticket: Early Hangup — Missing Mandatory Fields (name/loss type/location).
 * Fix: a completeness gate before FNOL close that offers the SMS link
 * whenever >=1 mandatory field is missing, instead of a bare hangup.
 *
 * Part 1 unit-tests claims_intake_engine.js's gate directly.
 * Part 2 boots the REAL voice_webhook_server.js over real HTTP and drives
 * the exact reachable path from the ticket's dummy transcript: a caller who
 * never speaks (3x silence) during the demo-host intro, before the FNOL
 * flow's own field-collection has even started. That path lives in
 * voice_webhook_server.js's webhook loop and does not call
 * claims_intake_engine.evaluateTurn at all, so it needs its own live check.
 * voice_webhook_server.js requires 3 sibling modules
 * (sms_inbound_engine / post_call_dashboard / post_call_link_sender) that do
 * not exist in this directory as committed (pre-existing, unrelated to this
 * ticket — confirmed via `git log` that another lane, VOICE-DEFECT-82089321-
 * DR-12, is adding them). Module._resolveFilename is patched to point those
 * three requires at local no-op stubs so the REAL server file can be booted
 * and driven with real HTTP requests; no production file is touched.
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

// ---------- Part 1: claims_intake_engine.js gate, direct unit test ----------
console.log('[Part 1] claims_intake_engine.checkMandatoryFields + evaluateTurn gate');
const claimsIntakeEngine = require('./claims_intake_engine');

{
  const s = claimsIntakeEngine.createSession('CA-TEST-1', '+15550001111');
  const gate = claimsIntakeEngine.checkMandatoryFields(s);
  ok(gate.complete === false, 'fresh session reports incomplete');
  ok(gate.missing.includes('name') && gate.missing.includes('loss_type') && gate.missing.includes('location'),
    'fresh session flags all 3 mandatory fields missing: ' + JSON.stringify(gate.missing));
}
{
  const s = claimsIntakeEngine.createSession('CA-TEST-2', '+15550001111');
  s.fnolData.callerName = 'Jane Doe';
  s.lossType = 'collision';
  s.fnolData.locationOfLoss = 'Main St & 5th Ave';
  const gate = claimsIntakeEngine.checkMandatoryFields(s);
  ok(gate.complete === true, 'session with all 3 fields captured reports complete');
}
{
  // Simulate an explicit "goodbye" end-of-call with mandatory fields still
  // blank (the exact CA-DUMMY-1789282089321 shape: caller ends before name/
  // loss-type/location were ever captured). Force the flow-complete branch
  // via an explicit end phrase.
  const s = claimsIntakeEngine.createSession('CA-TEST-3', '+15550001111');
  s.hasGreeted = true;
  s.turnCount = 2;
  s.narrativeHeard = true; // pretend the flow thinks it's done
  const result = claimsIntakeEngine.evaluateTurn(s, 'Goodbye', { language: 'en', isSilenceTimeout: false, isLowConfidence: false });
  ok(result.triggerSms === true, 'explicit end with missing fields triggers SMS pivot, not a silent close');
  ok(result.isFinal === true, 'gated turn still ends the call (does not loop)');
  ok(/text/i.test(result.speechChunks[0].text), 'spoken text offers the SMS/text completion link: "' + result.speechChunks[0].text + '"');
  ok(s.isComplete !== true, 'session is NOT marked isComplete — the fabricated "done" summary never ran');
}
{
  // Regression guard: the gate must NOT hijack the designed happy path. A
  // call that finishes its flow naturally (nextSlot === null, no explicit
  // "goodbye") still closes normally into the full FNOL summary + sales
  // pivot (DEMO-DOD-07), even though callerName is never a tracked flow slot
  // and is still blank here. Only the early-hangup (callerEnded) branch is
  // gated — see the narrowing comment in claims_intake_engine.js.
  const s = claimsIntakeEngine.createSession('CA-TEST-4', '+15550001111');
  s.hasGreeted = true;
  s.turnCount = 2;
  s.narrativeHeard = true;
  s.lossType = 'hail'; // hail flow's slots below are all pre-filled
  s.fnolData.vehicleInfo = '2022 Sedan';
  s.fnolData.locationOfLoss = '123 Main St';
  s.fnolData.timeOfLoss = 'this morning';
  s.fnolData.lossTypeDetail = 'golf-ball sized hail';
  s.fnolData.vehicleCurrentLocation = 'my driveway';
  s.fnolData.photoStatus = 'Caller indicated photos available';
  s.summaryConfirmed = true; // VOICE-DEFECT-82089321-DR-17: summary confirmed
  // callerName intentionally left blank — matches real production behavior.
  const result = claimsIntakeEngine.evaluateTurn(s, 'that covers it', { language: 'en', isSilenceTimeout: false, isLowConfidence: false });
  ok(result.triggerSms !== true, 'natural flow completion is NOT diverted into the SMS gate just because name was never a flow slot');
  ok(s.isComplete === true, 'natural flow completion still reaches the normal FNOL close');
}

// ---------- Part 2: real HTTP server, real silent-hangup path ----------
console.log('[Part 2] voice_webhook_server.js live over HTTP — 3x silence during host intro');

const APP_DIR = __dirname;
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr04-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr04-transcripts-'));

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
process.env.PORT = '0'; // ephemeral

delete require.cache[require.resolve('./voice_webhook_server.js')];
delete require.cache[require.resolve('./claims_intake_engine.js')];
const serverModule = require('./voice_webhook_server.js');
Module._resolveFilename = origResolve; // restore immediately after load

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
  // The server calls server.listen(PORT, cb) at module load; find the actual
  // listening instance via Node's server tracking is awkward, so instead we
  // read the assigned ephemeral port off the process' active handles.
  const net = require('net');
  await new Promise((r) => setTimeout(r, 200)); // let .listen() bind
  const servers = process._getActiveHandles().filter((h) => h instanceof net.Server || (h.constructor && h.constructor.name === 'Server'));
  const httpServer = servers.find((s) => typeof s.address === 'function' && s.address());
  assert.ok(httpServer, 'voice_webhook_server.js bound a real HTTP listener');
  const port = httpServer.address().port;
  ok(port > 0, 'server is listening on ephemeral port ' + port);

  const callSid = 'CA-DR04-TEST-' + Date.now();
  // Turn 1: first inbound call -> demo host intro (isFirst)
  await post(port, '/voice', { CallSid: callSid, From: '+15551234567' });
  // Turns 2-4: caller says nothing 3x in a row -> webhook-level silence hangup
  let last;
  for (let i = 0; i < 3; i++) {
    last = await post(port, '/voice/handle', { CallSid: callSid, From: '+15551234567', SpeechResult: '' });
  }

  ok(/<Hangup\s*\/>/i.test(last), 'call actually ends (Hangup present) on the 3rd silence');
  ok(!/haven'?t heard a response.*goodbye/i.test(last), 'plain "silenceClosing" goodbye is NOT what the caller hears (fields were never captured)');
  ok(/text|link/i.test(last), 'caller is offered the SMS/text completion link instead of a bare goodbye: ' + last.replace(/\s+/g, ' ').slice(0, 300));

  const files = fs.readdirSync(TRANSCRIPT_DIR).filter((f) => f.includes(callSid.replace(/[^A-Za-z0-9-]/g, '')) === false); // claimRef-based names
  const txtFiles = fs.readdirSync(TRANSCRIPT_DIR).filter((f) => f.endsWith('_Transcript.txt'));
  ok(txtFiles.length >= 1, 'a transcript file was archived: ' + JSON.stringify(txtFiles));
  const transcriptBody = fs.readFileSync(path.join(TRANSCRIPT_DIR, txtFiles[txtFiles.length - 1]), 'utf8');
  ok(/Mandatory Fields Complete: NO — missing: name, loss_type, location/.test(transcriptBody),
    'archived transcript honestly records the incomplete state, not a fake 100%: found header line = ' +
    (transcriptBody.match(/Mandatory Fields Complete:.*/) || ['<missing>'])[0]);

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
