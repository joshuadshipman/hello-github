/**
 * VOICE-DEFECT-GESCLOSE-DR-09 self-test (DEMO-TOUR-01, sales-mode close).
 *
 * Ticket: call DEBUG-ES-CLOSE (mode: sales) — the sales-close copy
 * (C.closingYes) promises "dashboard access" but evaluateSalesTurn never
 * triggered the real sequenced tour (dashboard_tour_engine.js). The fnol
 * path already triggers it at evaluateHostTurn's promise point; sales-mode
 * close did not. Drives a REAL sales-mode call over real HTTP through to
 * close and fetches the resulting /tour/:ref page, same technique as
 * _test_voice_defect_dr09.js.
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
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09gc-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09gc-transcripts-'));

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

  const callSid = 'CA-GESCLOSE-DR09-' + Date.now();
  // Turn 1: first inbound call, mode=sales -> evaluateSalesTurn welcome/askRole.
  await post(port, '/voice?mode=sales', { CallSid: callSid, From: '+15551234567' });
  // Turn 2: caller states role -> salesStep 2 (ackRole + askPain).
  await post(port, '/voice/handle', { CallSid: callSid, From: '+15551234567', SpeechResult: 'VP of Claims at Meridian Mutual' });
  // Turn 3: caller states a pain point -> salesStep 3 (pitch + closeQuestion).
  await post(port, '/voice/handle', { CallSid: callSid, From: '+15551234567', SpeechResult: 'we have a catastrophe surge backlog' });
  // Turn 4: caller says yes to follow-up -> the close that speaks "dashboard
  // access" (C.closingYes) and (the fix) triggers the real tour.
  const closeTurn = await post(port, '/voice/handle', { CallSid: callSid, From: '+15551234567', SpeechResult: 'yes please' });
  ok(/dashboard/i.test(closeTurn), 'sales-close TwiML still speaks the dashboard-access promise: ' + closeTurn.replace(/\s+/g, ' ').slice(0, 200));

  const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
  ok(fs.existsSync(tourDir), 'dashboard_tours directory was created by the live server for the sales close: ' + tourDir);
  const tourFiles = fs.readdirSync(tourDir).filter((f) => f.endsWith('.json'));
  ok(tourFiles.length >= 1, 'a real tour state file was written at the sales-mode close: ' + JSON.stringify(tourFiles));
  const tourState = JSON.parse(fs.readFileSync(path.join(tourDir, tourFiles[0]), 'utf8'));
  ok(tourState.steps.length === 4, 'persisted sales-close tour carries all 4 sequenced steps');

  const tourResp = await get(port, '/tour/' + encodeURIComponent(tourState.ref));
  ok(tourResp.status === 200, 'GET /tour/:ref on the live server returns 200 for the sales-close tour: got ' + tourResp.status);
  ok(tourResp.body.includes('Angel Dashboard') && tourResp.body.includes('AxiRate'),
    'the served sales-close tour page names both promised dashboards');

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
