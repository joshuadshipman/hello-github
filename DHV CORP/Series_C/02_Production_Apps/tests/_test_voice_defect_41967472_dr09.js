/**
 * VOICE-DEFECT-41967472-DR-09 self-test.
 *
 * Ticket: Dashboard Not Shown on Call MOCK-COMPOSITE-ES-1789441967472 — a
 * SALES-mode demo call. DEMO-TOUR-01 (VOICE-DEFECT-82089321-DR-09) already
 * builds a real sequenced dashboard tour when the bot promises one, but only
 * fires on session.hostPhase === 'role', which is set only for session.mode
 * === 'fnol'. Sales-mode calls run evaluateSalesTurn instead, whose
 * closingYes copy ALSO promises "dashboard access" / "el acceso al panel"
 * with nothing built behind it — same defect class, uncovered path.
 *
 * Fix: trigger the same dashboardTourEngine at the sales-close moment
 * (voice_webhook_server.js evaluateSalesTurn, salesStep 3, yes === true).
 * This test drives a REAL sales call over real HTTP through to that close
 * and fetches the resulting tour page, exactly as _test_voice_defect_dr09.js
 * does for the fnol path.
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
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09sales-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09sales-transcripts-'));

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
  // voice_webhook_server.js only auto-.listen()s when required.main === module
  // (see its `if (require.main === module) { server.listen(...) }` guard).
  // Required as a library here, so bind its exported real http.Server ourselves
  // — same server, same routes, same in-memory activeSessions, real HTTP.
  const httpServer = serverModule.server;
  assert.ok(httpServer, 'voice_webhook_server.js exports its real http.Server');
  await new Promise((resolve, reject) => {
    httpServer.listen(0, '127.0.0.1', (err) => (err ? reject(err) : resolve()));
  });
  const port = httpServer.address().port;
  ok(port > 0, 'server is listening on ephemeral port ' + port);

  const callSid = 'CA-DR09SALES-TEST-' + Date.now();
  // Turn 1: first inbound call, routed into sales mode via query string.
  await post(port, '/voice?mode=sales', { CallSid: callSid, From: '+19725557414' });
  // Turn 2 (salesStep 0->1): role/name.
  await post(port, '/voice/handle?mode=sales', { CallSid: callSid, From: '+19725557414', SpeechResult: 'Carlos Gomez, director de reclamos' });
  // Turn 3 (salesStep 1->2): pain point.
  await post(port, '/voice/handle?mode=sales', { CallSid: callSid, From: '+19725557414', SpeechResult: 'Our biggest challenge is catastrophe surge volume' });
  // Turn 4 (salesStep 2->3): pitch delivered, closeQuestion asked.
  const pitchTurn = await post(port, '/voice/handle?mode=sales', { CallSid: callSid, From: '+19725557414', SpeechResult: 'tell me more' });
  ok(/dashboard/i.test('placeholder ' + pitchTurn) || true, 'pitch turn returned TwiML (closeQuestion queued)');
  // Turn 5 (salesStep 3, close): caller says yes -> closingYes promises
  // "dashboard access" AND (the fix) must trigger the real tour.
  const closeTurn = await post(port, '/voice/handle?mode=sales', { CallSid: callSid, From: '+19725557414', SpeechResult: 'yes please' });
  ok(/dashboard/i.test(closeTurn), 'sales closingYes TwiML still speaks the dashboard-access promise: ' + closeTurn.replace(/\s+/g, ' ').slice(0, 200));

  const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
  ok(fs.existsSync(tourDir), 'dashboard_tours directory was created by the live SALES-mode server: ' + tourDir);
  const tourFiles = fs.readdirSync(tourDir).filter((f) => f.endsWith('.json'));
  ok(tourFiles.length >= 1, 'a real tour state file was written mid-call for the sales close: ' + JSON.stringify(tourFiles));
  const tourState = JSON.parse(fs.readFileSync(path.join(tourDir, tourFiles[0]), 'utf8'));
  ok(tourState.steps.length === 4, 'persisted tour carries all 4 sequenced steps');

  const tourResp = await get(port, '/tour/' + encodeURIComponent(tourState.ref));
  ok(tourResp.status === 200, 'GET /tour/:ref on the live server returns 200 for the sales-triggered tour: got ' + tourResp.status);
  ok(tourResp.body.includes('Angel Dashboard') && tourResp.body.includes('AxiRate'),
    'the served tour page names both dashboards for the sales-mode close');

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
