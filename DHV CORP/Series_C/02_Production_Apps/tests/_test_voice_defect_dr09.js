/**
 * VOICE-DEFECT-82089321-DR-09 self-test.
 *
 * Ticket: Dashboard Not Shown on Call CA-DUMMY-1789282089321 — the demo host
 * script promises a dashboard walk-through ("afterward we'll walk through
 * the Angel dashboard and AxiRate...") but no tour is ever built or shown.
 * Fix (DEMO-TOUR-01): dashboard_tour_engine.js builds a real sequenced tour
 * the moment the bot makes that promise, servable at GET /tour/:ref.
 *
 * Part 1 unit-tests dashboard_tour_engine.js directly (trigger, idempotency,
 * persistence, sequenced rendering).
 * Part 2 boots the REAL voice_webhook_server.js over real HTTP (same stub
 * technique as _test_voice_defect_dr04.js — three sibling modules are not
 * committed in this directory; see that file's header for why) and drives
 * the exact reachable path: a real call reaching the demo-host role phase,
 * then fetches the tour page the bot's own flow triggered, over real HTTP.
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

// ---------- Part 1: dashboard_tour_engine.js, direct unit test ----------
console.log('[Part 1] dashboard_tour_engine.triggerTour / loadTourState / renderTourPage');
const dashboardTourEngine = require('./dashboard_tour_engine');

const UNIT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-unit-'));

{
  const session = { claimRef: 'FNOL-DEMO-11111', callSid: 'CA-UNIT-1', language: 'en' };
  const state = dashboardTourEngine.triggerTour(session, { transcriptDir: UNIT_DIR });
  ok(session.dashboardTourTriggered === true, 'triggerTour marks the session as triggered');
  ok(Array.isArray(state.steps) && state.steps.length === dashboardTourEngine.TOUR_STEPS.length,
    'tour state carries the full sequenced step list: ' + state.steps.length + ' steps');
  ok(state.steps[0].order === 1 && state.steps[0].id === 'angel_dashboard',
    'step 1 is the Angel dashboard, matching HOST_COPY.onboard1 order: ' + state.steps[0].id);
  ok(state.steps[1].id === 'axirate_audit', 'step 2 is the AxiRate audit dashboard: ' + state.steps[1].id);
  ok(/one hundred twenty-two/.test(state.steps[1].narration), 'AxiRate step narration matches the actual spoken 122-item claim');

  const filePath = path.join(UNIT_DIR, 'dashboard_tours', 'FNOL-DEMO-11111.json');
  ok(fs.existsSync(filePath), 'tour state was persisted to disk at ' + filePath);
  const onDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  ok(onDisk.ref === 'FNOL-DEMO-11111', 'persisted file keyed by claimRef matches session');

  // Idempotency: a second trigger on the same session must not re-run or reorder.
  const before = session.dashboardTourState.triggeredAt;
  const state2 = dashboardTourEngine.triggerTour(session, { transcriptDir: UNIT_DIR });
  ok(state2.triggeredAt === before, 'second triggerTour call on the same session is a no-op (idempotent)');

  const loaded = dashboardTourEngine.loadTourState('FNOL-DEMO-11111', UNIT_DIR);
  ok(loaded && loaded.steps.length === state.steps.length, 'loadTourState reads back the persisted sequence');

  const html = dashboardTourEngine.renderTourPage(state, 'en');
  ok(html.includes('Angel Dashboard') && html.includes('AxiRate'), 'rendered tour page names both promised dashboards');
  const idxAngel = html.indexOf('angel_dashboard') === -1 ? html.indexOf(state.steps[0].title) : html.indexOf('angel_dashboard');
  const posAngelTitle = html.indexOf(state.steps[0].title);
  const posAxirateTitle = html.indexOf(state.steps[1].title);
  ok(posAngelTitle !== -1 && posAxirateTitle !== -1 && posAngelTitle < posAxirateTitle,
    'Angel dashboard step appears before the AxiRate step in the rendered sequence (JSON step order preserved)');
  ok(!/<script src=/.test(html) && !html.includes('fonts.googleapis'), 'no remote script/font origin — inline only, brand law');
}
{
  // Spanish parity — a Spanish-language call must get a Spanish tour, not
  // an English one silently substituted.
  const session = { claimRef: 'FNOL-DEMO-22222', callSid: 'CA-UNIT-2', language: 'es' };
  const state = dashboardTourEngine.triggerTour(session, { transcriptDir: UNIT_DIR });
  ok(state.language === 'es', 'Spanish-language session gets a Spanish tour state');
  ok(/panel de Angel/i.test(state.steps[0].title), 'step titles are actually translated: ' + state.steps[0].title);
  const html = dashboardTourEngine.renderTourPage(state, 'es');
  ok(html.includes('Recorrido del panel'), 'rendered ES page uses the Spanish page title');
}

// ---------- Part 2: real HTTP server, bot-triggered tour end to end ----------
console.log('[Part 2] voice_webhook_server.js live over HTTP — demo host promise triggers a real, fetchable tour');

const APP_DIR = __dirname;
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-transcripts-'));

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
delete require.cache[require.resolve('./dashboard_tour_engine.js')];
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
  // require() sets require.main !== module, so voice_webhook_server.js's own
  // `if (require.main === module) server.listen(...)` guard never fires here
  // (it only auto-starts when run directly, e.g. `node voice_webhook_server.js`).
  // Start it explicitly on the exported server instance instead.
  const httpServer = serverModule.server;
  await new Promise((resolve, reject) => {
    httpServer.listen(0, '127.0.0.1', resolve);
    httpServer.on('error', reject);
  });
  assert.ok(typeof httpServer.address === 'function' && httpServer.address(), 'voice_webhook_server.js bound a real HTTP listener');
  const port = httpServer.address().port;
  ok(port > 0, 'server is listening on ephemeral port ' + port);

  const callSid = 'CA-DR09-TEST-' + Date.now();
  // Turn 1: first inbound call -> demo host intro (isFirst), fnol mode default.
  await post(port, '/voice', { CallSid: callSid, From: '+15551234567' });
  // Turn 2: caller answers the role/company/name question -> hostPhase 'role'
  // branch runs, which is where the bot promises the dashboard walk-through
  // AND (the fix) triggers the real tour.
  const roleTurn = await post(port, '/voice/handle', {
    CallSid: callSid, From: '+15551234567',
    SpeechResult: 'This is Pat Rivera, VP of Claims at Meridian Mutual',
  });
  ok(/dashboard/i.test(roleTurn), 'the demo host TwiML still speaks the dashboard promise: ' + roleTurn.replace(/\s+/g, ' ').slice(0, 200));

  // The fix must have written a tour state file under TRANSCRIPT_DIR before
  // the call ever ends — the trigger point is the promise itself, not a
  // later, possibly-skipped step.
  const tourDir = path.join(TRANSCRIPT_DIR, 'dashboard_tours');
  ok(fs.existsSync(tourDir), 'dashboard_tours directory was created by the live server: ' + tourDir);
  const tourFiles = fs.readdirSync(tourDir).filter((f) => f.endsWith('.json'));
  ok(tourFiles.length >= 1, 'a real tour state file was written mid-call: ' + JSON.stringify(tourFiles));
  const tourState = JSON.parse(fs.readFileSync(path.join(tourDir, tourFiles[0]), 'utf8'));
  ok(tourState.steps.length === 4, 'persisted tour carries all 4 sequenced steps');

  // Fetch the tour page over REAL HTTP through the server's own route,
  // exactly as a prospect's browser would from the link.
  const tourResp = await get(port, '/tour/' + encodeURIComponent(tourState.ref));
  ok(tourResp.status === 200, 'GET /tour/:ref on the live server returns 200: got ' + tourResp.status);
  ok(tourResp.body.includes('Angel Dashboard') && tourResp.body.includes('AxiRate'),
    'the served tour page names both dashboards the bot promised');

  // Unknown ref must 404, not leak whether a call exists.
  const missing = await get(port, '/tour/NO-SUCH-REF-EXISTS');
  ok(missing.status === 404, 'unknown tour ref 404s rather than erroring: got ' + missing.status);

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch((e) => {
  console.error('FAIL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
