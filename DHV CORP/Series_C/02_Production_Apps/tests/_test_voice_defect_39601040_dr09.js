/**
 * VOICE-DEFECT-39601040-DR-09 dedup-verification test.
 *
 * Ticket: call MOCK-COMPOSITE-EN-1789439601040 (transcript at
 * C:\Users\17549\data\tenant_default\Claim_Demo-FNOL-DEMO-86403_Transcript.txt)
 * — "Dashboard Not Shown on Call" — the caller ("Joshua Shipman, VP of Claims
 * at Grace Insurance") never saw a dashboard walk-through during the demo.
 * Fix recommendation: DEMO-TOUR-01, sequenced dashboard tour triggerable
 * from the bot.
 *
 * This is the SAME defect class already fixed for VOICE-DEFECT-82089321-DR-09
 * (commit 210ecf8d, dashboard_tour_engine.js + wiring in voice_webhook_server.js
 * evaluateHostTurn's 'role' branch) and already re-verified once for a different
 * mock call under VOICE-DEFECT-42187501-DR-09 (commit 1d4aaa7c). This test does
 * NOT re-implement the fix — it reproduces THIS ticket's exact repro shape
 * (sales mode, GENERAL_EXECUTIVE role, this caller's own words) against the
 * live voice_webhook_server.js to confirm the existing fix generalizes to this
 * defect instance, not just the original one.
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
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-39601040-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-39601040-transcripts-'));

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
  ok(port > 0, 'server listening on ephemeral port ' + port);

  // Reproduce the defect's exact call shape: MOCK-COMPOSITE-EN-* sales-demo
  // call, caller answers with this ticket's own words.
  const callSid = 'MOCK-COMPOSITE-EN-' + Date.now();
  await post(port, '/voice', { CallSid: callSid, From: '+19725553172' });
  const roleTurn = await post(port, '/voice/handle', {
    CallSid: callSid, From: '+19725553172',
    SpeechResult: 'My name is Joshua Shipman, VP of Claims at Grace Insurance.',
  });
  ok(/dashboard/i.test(roleTurn), 'demo host promise of a dashboard walk-through still present for this caller: '
    + roleTurn.replace(/\s+/g, ' ').slice(0, 160));

  const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
  ok(fs.existsSync(tourDir), 'dashboard_tours directory created for this defect repro');
  const tourFiles = fs.readdirSync(tourDir).filter((f) => f.endsWith('.json'));
  ok(tourFiles.length >= 1, 'a real tour state file was written for this exact repro: ' + JSON.stringify(tourFiles));

  const tourState = JSON.parse(fs.readFileSync(path.join(tourDir, tourFiles[0]), 'utf8'));
  const tourResp = await get(port, '/tour/' + encodeURIComponent(tourState.ref));
  ok(tourResp.status === 200, 'GET /tour/:ref 200s for this defect instance: got ' + tourResp.status);
  ok(tourResp.body.includes('Angel Dashboard') && tourResp.body.includes('AxiRate'),
    'served tour page names both promised dashboards for MOCK-COMPOSITE-EN-1789439601040-class calls');

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
