'use strict';
// Item 5 (JD call CA712d52: 657 s call, only a 229 s transcript): the segment after the transfer back to the demo host was not captured,
// and the review ran on the partial transcript. The record AND the review must cover the whole call. Local only: all outputs go to a
// scratch dir, no SMS (smsConsent=false), no network, no queue rows.
const assert = require('assert'), os = require('os');
const E = require('./_plumb_env');
const scratch = E.fs.mkdtempSync(E.path.join(os.tmpdir(), 'capgap-'));
delete process.env.UAT_SIDE_EFFECTS; delete process.env.SKIP_ARCHIVE_DISK_IO;
process.env.GROQ_API_KEY = ''; process.env.CALL_REVIEW_OUT_DIR = E.path.join(scratch, 'reviews');
process.env.LEADS_STORE_PATH = E.path.join(scratch, 'outreach_queue', 'leads.json');
process.env.LIVE_CALLS_STORE_PATH = E.path.join(scratch, 'live_calls_store.json');
process.env.DURABLE_LOCAL_DIR = E.path.join(scratch, 'durable');
const { ck, done } = E.runner('capture_gap');
const queueUntouched = E.guardQueue();
const m = E.engines();
const web = E.fs.readFileSync(E.path.join(E.APP_DIR, 'voice_webhook_server.js'), 'utf8');
const flat = web.replace(/\s+/g, ' ');

const PRE = 'Demo Host: What is your name and your plumbing company?\nCaller: JD. Shipman\'s Plumbing.\nAgent Angel Plumbing Specialist: May I start with your first and last name?\nCaller: JD Shipman\nAgent Angel Plumbing Specialist: What is the service address?\nCaller: 42 Oak Lane, Plano\nAgent Angel Plumbing Specialist: Your ticket is created.';
const POST = '\nDemo Host: Welcome back. What did you think of the intake?\nCaller: The name handling was wrong, you heard Jie.\nDemo Host: Understood, I will note that.\nCaller: And the thank you was repeated every turn.\nDemo Host: Noted.';
const mkSession = (transcript, extra) => Object.assign({ callSid: 'CA_GAP_' + Math.random().toString(36).slice(2, 8), fromNumber: '+15005550006', specialist: 'plumbing', claimRef: 'SVC-PLB-GAP' + Math.floor(Math.random() * 1e4), language: 'en', step: 9, isComplete: true, salesPivoted: true,
  fnolData: { callerName: 'JD Shipman' }, ticket: { specialist: 'plumbing', callerName: 'JD Shipman', serviceAddress: '42 Oak Lane, Plano', problemDescription: 'water heater leak', smsConsent: false, urgency: 'Standard', preferredWindow: 'Today at 10 a.m.' }, transcript }, extra || {});
const logs = []; const origLog = console.log; const cap = fn => { console.log = (...a) => { logs.push(a.join(' ')); }; try { fn(); } finally { console.log = origLog; } };
const ticketOf = s => JSON.parse(E.fs.readFileSync(E.path.join(scratch, 'Specialist-' + s.claimRef + '_Ticket.json'), 'utf8'));

ck('record duration is the real call duration (657 s from Twilio), not the partial transcript span', () => {
  const s = mkSession(PRE + POST, { callDuration: '657', startTimestamp: Date.now() - 229000 });
  cap(() => m.archiveCall(s, scratch));
  assert.strictEqual(ticketOf(s).durationSec, 657, 'durationSec=' + ticketOf(s).durationSec);
});
ck('record proves the post-handoff host segment was captured and counts turns', () => {
  const s = mkSession(PRE + POST, { callDuration: '657', callEnded: true });
  cap(() => m.archiveCall(s, scratch));
  const t = ticketOf(s);
  assert.strictEqual(t.callEnded, true); assert.strictEqual(t.hostSegmentCaptured, true);
  assert.ok(t.transcriptTurns >= 5, 'transcriptTurns=' + t.transcriptTurns);
  const txt = E.fs.readFileSync(E.path.join(scratch, 'Specialist-' + s.claimRef + '_Transcript.txt'), 'utf8');
  assert.ok(/thank you was repeated/.test(txt), 'post-handoff caller turn missing from the stored transcript');
});
ck('mid-call archive after the handoff does NOT spawn a partial review; end-of-call archive does (once per transcript length)', () => {
  const mid = mkSession(PRE + POST, { callDuration: '300' });
  cap(() => m.archiveCall(mid, scratch));
  assert.ok(!logs.some(l => /POST-CALL AUDIT TRIGGERED[^\n]*/.test(l) && l.includes(mid.callSid)), 'partial mid-call review was spawned');
  const end = mkSession(PRE + POST, { callDuration: '657', callEnded: true });
  cap(() => m.archiveCall(end, scratch));
  assert.ok(logs.some(l => /POST-CALL AUDIT TRIGGERED/.test(l) && l.includes(end.callSid)), 'end-of-call review was not spawned');
  logs.length = 0; cap(() => m.archiveCall(end, scratch));
  assert.ok(!logs.some(l => /POST-CALL AUDIT TRIGGERED/.test(l) && l.includes(end.callSid)), 'same transcript reviewed twice');
});
ck('server: status callback marks the call ended and archives the whole transcript', () => {
  assert.ok(/session\.callEnded = true/.test(web), 'callEnded never set');
  assert.ok(/pathname === '\/voice\/status-callback'/.test(web));
  assert.ok(/if \(data\.CallDuration\) session\.callDuration = data\.CallDuration/.test(web), 'Twilio CallDuration not captured');
});
ck('server: every post-handoff host turn re-archives the full transcript (not only the pre-handoff segment)', () => {
  assert.ok(/else if \(isNonClaims && session\.salesPivoted && !isFinal\)/.test(flat), 'post-handoff re-archive branch missing');
  assert.ok(/if \(session\.salesPivoted\) session\.callEnded = true/.test(flat), 'final post-handoff turn does not mark the call ended');
});
ck('review record carries whole-call coverage evidence', () => {
  const src = E.fs.readFileSync(E.path.join(E.APP_DIR, 'call_review_agent.js'), 'utf8');
  assert.ok(/host_segment_after_handoff/.test(src) && /transcript_chars/.test(src) && /duration_sec/.test(src), 'coverage block missing');
});
ck('audit daemon flags a record that covers <75% of the real call', () => {
  const src = E.fs.readFileSync(process.env.DAEMON_FILE || 'C:/Users/17549/antigravity/scripts/call_ingest_and_audit_daemon.js', 'utf8');
  assert.ok(/TRANSCRIPT_COVERAGE_GAP/.test(src), 'no coverage-gap flag');
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
