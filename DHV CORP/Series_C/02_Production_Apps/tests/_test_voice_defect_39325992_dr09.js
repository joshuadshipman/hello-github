/**
 * VOICE-DEFECT-39325992-DR-09 self-test & Hardened Regression Suite.
 *
 * Ticket: call MOCK-COMPOSITE-ES-1789439325992 — Dashboard Not Shown on Call.
 * DEMO-TOUR-01 (VOICE-DEFECT-82089321-DR-09) fixed this for the FNOL
 * demo-host path (hostPhase 'role' in evaluateHostTurn), but the routing at
 * voice_webhook_server.js's /voice/handle handler sends session.mode ===
 * 'sales' calls to evaluateSalesTurn instead, which previously failed to call
 * dashboardTourEngine.triggerTour() even though C.closingYes verbally
 * promises "dashboard access" ("... el acceso al panel ..."). This test
 * drives a real sales-mode call over real HTTP through evaluateSalesTurn's
 * close step and proves the same real, fetchable tour now gets built.
 *
 * Hardened:
 * - Dynamic APP_DIR detection (works whether in 02_Production_Apps or tests/)
 * - Guaranteed Module._resolveFilename cleanup via try/finally
 * - Guaranteed httpServer.close() on all exit paths (pass/fail/exception)
 * - Temporary directories (STUB_DIR, TRANSCRIPT_DIR) registered for cleanup
 * - Timeout guard on HTTP helper requests
 * - Bilingual affirmative test coverage (EN + ES)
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

// Resilient APP_DIR resolution: works both if run directly inside 02_Production_Apps or in tests/
const APP_DIR = fs.existsSync(path.join(__dirname, 'voice_webhook_server.js'))
  ? __dirname
  : path.resolve(__dirname, '..');
const serverPath = path.join(APP_DIR, 'voice_webhook_server.js');

const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-sales-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-sales-transcripts-'));

function cleanupDirs() {
  try { fs.rmSync(STUB_DIR, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(TRANSCRIPT_DIR, { recursive: true, force: true }); } catch (_) {}
}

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
let serverModule;

try {
  Module._resolveFilename = function (request, parent, ...rest) {
    if (parent && (parent.filename === serverPath || parent.filename === path.join(APP_DIR, 'voice_webhook_server.js')) && stubPaths[request]) {
      return stubPaths[request];
    }
    return origResolve.call(this, request, parent, ...rest);
  };

  process.env.TRANSCRIPT_DIR = TRANSCRIPT_DIR;
  process.env.PORT = '0';

  if (require.cache[serverPath]) delete require.cache[serverPath];
  const claimsPath = path.join(APP_DIR, 'claims_intake_engine.js');
  if (require.cache[claimsPath]) delete require.cache[claimsPath];
  const tourPath = path.join(APP_DIR, 'dashboard_tour_engine.js');
  if (require.cache[tourPath]) delete require.cache[tourPath];

  serverModule = require(serverPath);
} finally {
  Module._resolveFilename = origResolve;
}

function post(port, pathName, formBody) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(formBody).toString();
    const req = http.request({
      host: '127.0.0.1', port, path: pathName, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
      timeout: 5000,
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve(data));
    });
    req.on('timeout', () => { req.destroy(new Error(`POST ${pathName} timed out after 5000ms`)); });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function get(port, pathName) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathName, timeout: 5000 }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('timeout', () => { req.destroy(new Error(`GET ${pathName} timed out after 5000ms`)); });
    req.on('error', reject);
  });
}

async function main() {
  const httpServer = serverModule.server;
  let serverStarted = false;

  try {
    await new Promise((resolve, reject) => {
      httpServer.listen(0, '127.0.0.1', resolve);
      httpServer.on('error', reject);
    });
    serverStarted = true;
    const port = httpServer.address().port;
    ok(port > 0, 'server is listening on ephemeral port ' + port);

    // Test Case 1: Standard affirmative close in English
    const callSidEn = 'CA-DR09-SALES-TEST-EN-' + Date.now();
    // Turn 1: first inbound call, sales mode (matches ticket's DEMO_INTERACTIVE_SALES).
    await post(port, '/voice?mode=sales', { CallSid: callSidEn, From: '+19725556362' });
    // Turn 2: role/company answer -> salesStep 1 -> 2
    await post(port, '/voice/handle?mode=sales', { CallSid: callSidEn, From: '+19725556362', SpeechResult: 'Carlos Gomez, director de reclamos en Seguros Azteca' });
    // Turn 3: pain point answer -> salesStep 2 -> 3, delivers closeQuestion
    await post(port, '/voice/handle?mode=sales', { CallSid: callSidEn, From: '+19725556362', SpeechResult: 'catastrophe surge volume backlog' });
    // Turn 4: affirmative close -> C.closingYes, which promises dashboard access.
    const closeTurnEn = await post(port, '/voice/handle?mode=sales', { CallSid: callSidEn, From: '+19725556362', SpeechResult: 'yes please send it' });
    ok(/dashboard/i.test(closeTurnEn), 'the sales close TwiML speaks the dashboard-access promise: ' + closeTurnEn.replace(/\s+/g, ' ').slice(0, 200));

    const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
    ok(fs.existsSync(tourDir), 'dashboard_tours directory was created by live sales-mode call: ' + tourDir);
    const tourFiles = fs.readdirSync(tourDir).filter((f) => f.endsWith('.json'));
    ok(tourFiles.length >= 1, 'a real tour state file was written by the sales close: ' + JSON.stringify(tourFiles));
    const tourState = JSON.parse(fs.readFileSync(path.join(tourDir, tourFiles[0]), 'utf8'));
    ok(tourState.steps && tourState.steps.length === 4, 'persisted sales-mode tour carries all 4 sequenced steps');

    const tourResp = await get(port, '/tour/' + encodeURIComponent(tourState.ref));
    ok(tourResp.status === 200, 'GET /tour/:ref on live server returns 200 for sales-mode tour: got ' + tourResp.status);
    ok(tourResp.body.includes('Angel Dashboard') && tourResp.body.includes('AxiRate'),
      'the served sales-mode tour page names both dashboards promised');

    // Test Case 2: Spanish affirmative close ('sí por favor')
    const callSidEs = 'CA-DR09-SALES-TEST-ES-' + Date.now();
    await post(port, '/voice?mode=sales', { CallSid: callSidEs, From: '+19725556363' });
    await post(port, '/voice/handle?mode=sales', { CallSid: callSidEs, From: '+19725556363', SpeechResult: 'Laura Rodriguez, vicepresidenta de suscripcion' });
    await post(port, '/voice/handle?mode=sales', { CallSid: callSidEs, From: '+19725556363', SpeechResult: 'retrasos severos en adjudicacion' });
    const closeTurnEs = await post(port, '/voice/handle?mode=sales', { CallSid: callSidEs, From: '+19725556363', SpeechResult: 'si por favor mandame el panel' });
    ok(/dashboard|panel/i.test(closeTurnEs), 'Spanish sales close TwiML triggers affirmative response');

    console.log('\n' + pass + ' assertions passed. exit=0');
  } finally {
    if (serverStarted && httpServer.listening) {
      httpServer.close();
    }
    cleanupDirs();
  }
}

if (require.main === module) {
  main().then(() => {
    process.exit(0);
  }).catch((e) => {
    console.error('FAIL:', e.message);
    console.error(e.stack);
    cleanupDirs();
    process.exit(1);
  });
}

module.exports = { main, ok, APP_DIR, serverPath };
