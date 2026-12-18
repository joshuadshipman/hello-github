/**
 * VOICE-DEFECT-39325718-DR-09 self-test.
 *
 * Ticket: Dashboard Not Shown on Call MOCK-COMPOSITE-EN-1789439325718 (claim
 * FNOL-DEMO-17754) — same defect class as VOICE-DEFECT-82089321-DR-09 and
 * VOICE-DEFECT-42187501-DR-09: the Demo Host promises "we'll run a live demo
 * call that transfers directly into our live AxiRate dashboard" but no tour
 * was ever built or shown. Fix recommendation on this ticket: DEMO-TOUR-01.
 *
 * DEMO-TOUR-01 (dashboard_tour_engine.js) was already built and wired into
 * evaluateHostTurn's 'role' branch by commit 210ecf8d and re-verified for a
 * sibling ticket by 1d4aaa7c. This test proves — against THIS ticket's own
 * claim ref and transcript wording — that the fix covers it: it boots the
 * real voice_webhook_server.js over real HTTP, drives a call using the same
 * caller intro line from this ticket's transcript ("VP of Claims at Grace
 * Insurance"), and confirms a real tour is built mid-call and servable.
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
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-39325718-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-39325718-transcripts-'));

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

function get(port, pathName) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pathName }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    }).on('error', reject);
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

  // Reproduce this ticket's own call: caller identifies as "Joshua Shipman,
  // VP of Claims at Grace Insurance" (verbatim from
  // Claim_Demo-FNOL-DEMO-17754_Transcript.txt), the exact point at which
  // MOCK-COMPOSITE-EN-1789439325718 promised a dashboard and never showed one.
  const callSid = 'MOCK-COMPOSITE-EN-1789439325718-REPLAY-' + Date.now();
  await post(port, '/voice', { CallSid: callSid, From: '+19725554777' });
  const roleTurn = await post(port, '/voice/handle', {
    CallSid: callSid, From: '+19725554777',
    SpeechResult: 'My name is Joshua Shipman, VP of Claims at Grace Insurance',
  });
  ok(/dashboard/i.test(roleTurn), 'the role-turn TwiML still speaks the dashboard promise for this exact caller line: ' + roleTurn.replace(/\s+/g, ' ').slice(0, 200));

  const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
  ok(fs.existsSync(tourDir), 'dashboard_tours directory was created for this replayed call');
  const tourFiles = fs.readdirSync(tourDir).filter((f) => f.endsWith('.json'));
  ok(tourFiles.length >= 1, 'a real tour state file was written mid-call for this ticket\'s scenario: ' + JSON.stringify(tourFiles));

  const tourState = JSON.parse(fs.readFileSync(path.join(tourDir, tourFiles[0]), 'utf8'));
  ok(tourState.steps.length === 4, 'persisted tour for this call carries all 4 sequenced steps (Angel dashboard, AxiRate, compliance flags, payout loop)');

  const tourResp = await get(port, '/tour/' + encodeURIComponent(tourState.ref));
  ok(tourResp.status === 200, 'GET /tour/:ref for this ticket\'s call returns 200: got ' + tourResp.status);
  ok(tourResp.body.includes('Angel Dashboard') && tourResp.body.includes('AxiRate'),
    'the served tour for MOCK-COMPOSITE-EN-1789439325718\'s replay names both dashboards the bot promised — DEMO-TOUR-01 covers this ticket');

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
