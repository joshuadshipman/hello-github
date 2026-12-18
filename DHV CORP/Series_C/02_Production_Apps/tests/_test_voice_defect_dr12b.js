/**
 * VOICE-DEFECT-38689758-DR-12 self-test.
 *
 * Ticket: No Lead / Follow-Up Record Generated on Call
 * MOCK-COMPOSITE-EN-1789438689758 — mode sales, call ended mid sales-pitch
 * (right after "what is your biggest operational bottleneck?") without ever
 * reaching a scripted isFinal turn. Root cause: postToDashboard() had a
 * blanket `_leadPosted` guard that fired once at the intake->sales pivot
 * (writing a PLACEHOLDER lead: default painPoints/company) and then refused
 * to run again — so the hangup-driven /voice/status finalize path (added by
 * VOICE-DEFECT-38690130-DR-12) skipped re-posting entirely, and the real
 * caller-captured data was never reflected in outreach_queue/leads.json.
 * Fix: postToDashboard now upserts the lead by claimRef; the live-call-store
 * UI write stays single-shot, but the leads.json write always runs and the
 * hangup status-callback no longer gates on !_leadPosted.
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
const STUB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr12b-stubs-'));
const TRANSCRIPT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr12b-transcripts-'));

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
require('./voice_webhook_server.js');
Module._resolveFilename = origResolve;

function post(port, pathName, formBody) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(formBody).toString();
    const req = http.request({
      host: '127.0.0.1', port, path: pathName, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => { let data = ''; res.on('data', c => data += c); res.on('end', () => resolve(data)); });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const net = require('net');
  await new Promise(r => setTimeout(r, 200));
  const servers = process._getActiveHandles().filter(h => h instanceof net.Server || (h.constructor && h.constructor.name === 'Server'));
  const httpServer = servers.find(s => typeof s.address === 'function' && s.address());
  assert.ok(httpServer, 'voice_webhook_server.js bound a real HTTP listener');
  const port = httpServer.address().port;

  const callSid = 'MOCK-COMPOSITE-EN-' + Date.now();
  const from = '+19725558960';

  // Drive intake to completion (minimal claims fields) so it pivots to sales
  // and postToDashboard fires ONCE at the pivot with placeholder pain points.
  await post(port, '/voice', { CallSid: callSid, From: from });
  const answers = [
    'Joshua Shipman, VP of Claims at Grace Insurance',
    'Yes that is fine to text me',
    'Everyone is safe, no one is injured',
    'It happened today at Main Street and Elm Avenue, single vehicle collision, 35 miles per hour on dry roads, personal use only, no police called',
    '2024 Ford F150',
    'No traffic lights or stop signs',
    'My policy number is POL 88392',
    'No photos right now, text message preferred',
    'No other details, that is everything',
  ];
  let closeTurn = '';
  let pivoted = false;
  for (const speech of answers) {
    closeTurn = await post(port, '/voice/handle', { CallSid: callSid, From: from, SpeechResult: speech });
    if (/bottleneck/i.test(closeTurn)) { pivoted = true; break; }
  }
  ok(pivoted, 'call pivoted into the sales conversation (bottleneck question asked): ' + closeTurn.replace(/\s+/g, ' ').slice(0, 200));

  const leadsPath = path.join(APP_DIR, 'outreach_queue', 'leads.json');
  ok(fs.existsSync(leadsPath), 'leads.json exists after the pivot (first postToDashboard call)');
  let leads = JSON.parse(fs.readFileSync(leadsPath, 'utf8'));
  const claimRef = 'FNOL-DEMO-' + (leads.find(l => l.phoneNumber === from) || {}).claimRef;
  let mine = leads.find(l => l.phoneNumber === from);
  ok(!!mine, 'a lead record exists for this caller after the pivot');
  const leadIdAfterPivot = mine.leadId;

  // Caller hangs up mid sales-pitch (exactly like the MOCK-COMPOSITE
  // transcript: call ends right after "what is your biggest operational
  // bottleneck?" with no closing turn) -> Twilio fires the terminal
  // StatusCallback, never a scripted isFinal turn.
  await post(port, '/voice/status', { CallSid: callSid, CallStatus: 'completed' });

  leads = JSON.parse(fs.readFileSync(leadsPath, 'utf8'));
  const dupes = leads.filter(l => l.phoneNumber === from);
  ok(dupes.length === 1, 'hangup upserts the SAME lead record instead of leaving the old one behind / never posting a second one: found ' + dupes.length);
  ok(dupes[0].leadId === leadIdAfterPivot, 'upsert preserves the original leadId (finalizes, does not duplicate)');
  ok(Array.isArray(dupes[0].campaignSchedule) && dupes[0].campaignSchedule.some(c => c.day === 7),
    'the finalized lead still carries the 7-day follow-up campaign schedule');

  httpServer.close();
  console.log('\n' + pass + ' assertions passed. exit=0');
  process.exit(0);
}

main().catch(e => { console.error('FAIL:', e.message); console.error(e.stack); process.exit(1); });
