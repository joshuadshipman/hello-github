'use strict';
// End-of-call persistence: the status-callback handler calls specialistEngines.archiveCall(session, TRANSCRIPT_DIR) for every non-claims DID.
// This test runs exactly that call with the review hook ENABLED (UAT_SIDE_EFFECTS unset) but every output redirected to a scratch dir:
//   REVIEW-<CallSid>.json (spawned reviewer), live_calls_store entry, durable lead record. No queue rows, no SMS (smsConsent=false), no network.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'eoc-'));
delete process.env.UAT_SIDE_EFFECTS; delete process.env.SKIP_ARCHIVE_DISK_IO;
process.env.CALL_REVIEW_OUT_DIR = path.join(scratch, 'reviews');
process.env.LEADS_STORE_PATH = path.join(scratch, 'outreach_queue', 'leads.json');
process.env.LIVE_CALLS_STORE_PATH = path.join(scratch, 'live_calls_store.json');
const m = require(path.join(__dirname, '..', 'specialist_engines'));
const web = fs.readFileSync(path.join(__dirname, '..', 'voice_webhook_server.js'), 'utf8');
const queue = 'C:/Users/17549/antigravity/AI_FIX_QUEUE.md'; const qBefore = fs.statSync(queue).mtimeMs;
let n = 0; const ck = (name, fn) => { try { fn(); n++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ' :: ' + e.message); process.exitCode = 1; } };

ck('status-callback handler archives every non-claims specialist (all DIDs)', () => {
  assert.ok(/pathname === '\/voice\/status-callback'/.test(web));
  assert.ok(/session\.specialist && session\.specialist !== 'claims'\)\s*\{\s*specialistEngines\.archiveCall\(session, TRANSCRIPT_DIR\)/.test(web.replace(/\s+/g, ' ').replace(/\{ /g, '{ ')) || /specialist !== 'claims'\) \{ specialistEngines\.archiveCall\(session, TRANSCRIPT_DIR\)/.test(web.replace(/\s+/g, ' ')));
});
const sid = 'CA_EOC_' + Date.now();
const session = {
  callSid: sid, fromNumber: '+15005550006', specialist: 'plumbing', claimRef: 'SVC-PLB-EOC01', language: 'en', step: 9, isComplete: true,
  fnolData: { callerName: 'Dana Whitfield' },
  ticket: { specialist: 'plumbing', callerName: 'Dana Whitfield', serviceAddress: '42 Oak Lane, Plano', problemDescription: 'water heater is not heating', plumbingCategory: 'WATER_HEATER_REPAIR_REPLACE', smsConsent: false, urgency: 'Standard', preferredWindow: 'tomorrow morning' },
  transcript: 'Agent Angel Plumbing Specialist: Thank you for calling the Agent Angel Plumbing Specialist demo line. This call is recorded and you are speaking with an AI assistant.\nCaller: Dana Whitfield\nAgent Angel Plumbing Specialist: Thank you, Dana. What is the service address, including the city?\nCaller: 42 Oak Lane, Plano\nAgent Angel Plumbing Specialist: Thank you. What plumbing issue can we help you with today?\nCaller: my water heater is not heating',
};
m.archiveCall(session, scratch);
ck('durable lead record written + flagged on ticket', () => {
  const leads = JSON.parse(fs.readFileSync(process.env.LEADS_STORE_PATH, 'utf8'));
  assert.ok(leads.some(l => l.callSid === sid && l.callerName === 'Dana Whitfield' && l.followUpDate), 'lead missing');
});
ck('live_calls_store entry written', () => {
  const store = JSON.parse(fs.readFileSync(process.env.LIVE_CALLS_STORE_PATH, 'utf8'));
  assert.ok(store['SVC-PLB-EOC01'] && store['SVC-PLB-EOC01'].callSid === sid);
});
ck('transcript + ticket archived', () => { assert.ok(fs.existsSync(path.join(scratch, 'Specialist-SVC-PLB-EOC01_Transcript.txt'))); assert.ok(JSON.parse(fs.readFileSync(path.join(scratch, 'Specialist-SVC-PLB-EOC01_Ticket.json'), 'utf8')).leadRecorded === true); });
const f = path.join(process.env.CALL_REVIEW_OUT_DIR, 'REVIEW-' + sid + '.json');
const t0 = Date.now();
(function poll() {
  if (fs.existsSync(f) && fs.statSync(f).size > 0) {
    ck('REVIEW-<CallSid>.json produced by the spawned reviewer', () => { const r = JSON.parse(fs.readFileSync(f, 'utf8')); assert.strictEqual(r.call_sid, sid); assert.notStrictEqual(r.overallScore, 40); });
    ck('no queue rows written by the test run', () => assert.strictEqual(fs.statSync(queue).mtimeMs, qBefore));
    console.log('\n' + n + ' checks passed'); return;
  }
  if (Date.now() - t0 > 30000) { console.log('FAIL REVIEW file never appeared: ' + f); process.exitCode = 1; return; }
  setTimeout(poll, 500);
})();
