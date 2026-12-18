/**
 * VOICE-DEFECT-d21076be-DR-09 self-test (sales-mode DEMO-TOUR-01 coverage).
 * Call CA336d3d34b9b7d1e8faf13d3fd21076be: sales-mode close promises
 * "dashboard access for delivery" but no sequenced tour was ever triggered —
 * DEMO-TOUR-01 (210ecf8d) only wired triggerTour() into evaluateHostTurn's
 * fnol role branch, never into evaluateSalesTurn's close. This drives a real
 * sales-mode call over real HTTP through the live server and proves the fix.
 */
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const Module = require('module');

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; console.log('  PASS: ' + msg); }

const APP_DIR = __dirname;
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09b-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09b-transcripts-'));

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
  if (parent && parent.filename === path.join(APP_DIR, 'voice_webhook_server.js') && stubPaths[request]) return stubPaths[request];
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
    const req = http.request({ host: '127.0.0.1', port, path: pathName, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } },
      (res) => { let data = ''; res.on('data', c => data += c); res.on('end', () => resolve(data)); });
    req.on('error', reject); req.write(body); req.end();
  });
}
function get(port, pathName) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pathName }, (res) => {
      let data = ''; res.on('data', c => data += c); res.on('end', () => resolve({ status: res.statusCode, body: data }));
    }).on('error', reject);
  });
}

async function main() {
  const httpServer = serverModule.server;
  await new Promise((resolve, reject) => { httpServer.listen(0, '127.0.0.1', resolve); httpServer.on('error', reject); });
  const port = httpServer.address().port;
  ok(port > 0, 'server listening on ephemeral port ' + port);

  const callSid = 'CA-DR09B-TEST-' + Date.now();
  // Reproduce the ticket call: sales mode, walk the scripted steps to the close.
  await post(port, '/voice?mode=sales', { CallSid: callSid, From: '+17549990710' });
  await post(port, '/voice/handle', { CallSid: callSid, From: '+17549990710', SpeechResult: 'VP of Claims at GraceInsurance' });
  await post(port, '/voice/handle', { CallSid: callSid, From: '+17549990710', SpeechResult: 'catastrophe surge backlog' });
  const closeTurn = await post(port, '/voice/handle', { CallSid: callSid, From: '+17549990710', SpeechResult: 'Yes, please' });
  ok(/dashboard/i.test(closeTurn), 'sales close TwiML still speaks the dashboard-access promise: ' + closeTurn.replace(/\s+/g, ' ').slice(0, 160));

  const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
  ok(fs.existsSync(tourDir), 'dashboard_tours directory created for a SALES-mode call: ' + tourDir);
  const files = fs.readdirSync(tourDir).filter(f => f.endsWith('.json'));
  ok(files.length >= 1, 'a real tour state file was written for the sales close: ' + JSON.stringify(files));
  const state = JSON.parse(fs.readFileSync(path.join(tourDir, files[0]), 'utf8'));
  ok(state.steps.length === 4, 'persisted sales-mode tour carries all 4 sequenced steps');

  const resp = await get(port, '/tour/' + encodeURIComponent(state.ref));
  ok(resp.status === 200, 'GET /tour/:ref for the sales-mode tour returns 200: got ' + resp.status);
  ok(resp.body.includes('Angel Dashboard') && resp.body.includes('AxiRate'), 'served tour page names both dashboards for the sales-mode call');

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}
main().catch((e) => { console.error('FAIL:', e.message); console.error(e.stack); process.exit(1); });
