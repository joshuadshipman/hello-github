'use strict';
/**
 * GL-AIQ-09 regression test — SMS send-to-delivered latency proof (<= 5000 ms).
 * Executes the real module (no regex-only assertions). Zero spend: network
 * modules and global fetch are trapped for the entire run.
 * Run: node "DHV CORP/Series_C/02_Production_Apps/tests/test_gl_aiq_09_sms_delivery_latency.js"
 */
const assert = require('assert');
const path = require('path');
const crypto = require('crypto');
const Module = require('module');

// ---- ZERO-SPEND TRAP: any network module load or fetch call fails the test ----
const BANNED = new Set(['http', 'https', 'http2', 'net', 'tls', 'dgram', 'node:http', 'node:https', 'node:net', 'node:tls', 'twilio', 'axios', 'node-fetch', 'undici']);
const networkAttempts = [];
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (BANNED.has(request)) { networkAttempts.push(request); throw new Error('ZERO-SPEND VIOLATION: require(' + request + ')'); }
  return origLoad.apply(this, arguments);
};
global.fetch = () => { networkAttempts.push('fetch'); throw new Error('ZERO-SPEND VIOLATION: fetch'); };

const MOD = path.join(__dirname, '..', 'sms_delivery_latency_guard.js');
delete require.cache[require.resolve(MOD)];
const { SmsDeliveryLatencyTracker, computeTwilioSignature, validateTwilioSignature, DEFAULT_BUDGET_MS } = require(MOD);

const sid = (n) => 'SM' + crypto.createHash('md5').update('sid' + n).digest('hex');
let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }
}

console.log('GL-AIQ-09 SMS send->delivered latency regression');

t('budget default is 5000 ms', () => assert.strictEqual(DEFAULT_BUDGET_MS, 5000));

t('happy path: 20 messages delivered 800-4900 ms => PASS, p95 <= 5000', () => {
  const tr = new SmsDeliveryLatencyTracker();
  for (let i = 0; i < 20; i++) {
    tr.recordSend(sid(i), 1000);
    tr.handleStatusCallback({ MessageSid: sid(i), MessageStatus: 'queued' }, { receivedAtMs: 1100 });
    tr.handleStatusCallback({ MessageSid: sid(i), MessageStatus: 'sent' }, { receivedAtMs: 1400 });
    tr.handleStatusCallback({ MessageSid: sid(i), MessageStatus: 'delivered' }, { receivedAtMs: 1000 + 800 + i * 215 });
  }
  const r = tr.report();
  assert.strictEqual(r.total, 20);
  assert.strictEqual(r.inBudget, 20);
  assert.strictEqual(r.verdict, 'PASS');
  assert.ok(r.p95Ms <= 5000, 'p95 ' + r.p95Ms);
  assert.strictEqual(r.maxMs, 800 + 19 * 215);
});

t('exactly 5000 ms is in budget; 5001 ms fails the proof', () => {
  const tr = new SmsDeliveryLatencyTracker();
  tr.recordSend(sid('a'), 0);
  tr.handleStatusCallback({ MessageSid: sid('a'), MessageStatus: 'delivered' }, { receivedAtMs: 5000 });
  assert.strictEqual(tr.report().verdict, 'PASS');
  tr.recordSend(sid('b'), 0);
  tr.handleStatusCallback({ MessageSid: sid('b'), MessageStatus: 'delivered' }, { receivedAtMs: 5001 });
  const r = tr.report();
  assert.strictEqual(r.overBudget, 1);
  assert.strictEqual(r.verdict, 'FAIL');
});

t('out-of-order: late "sent" after "delivered" never regresses or re-times', () => {
  const tr = new SmsDeliveryLatencyTracker();
  tr.recordSend(sid('o'), 0);
  tr.handleStatusCallback({ MessageSid: sid('o'), MessageStatus: 'sending' }, { receivedAtMs: 100 });
  tr.handleStatusCallback({ MessageSid: sid('o'), MessageStatus: 'queued' }, { receivedAtMs: 150 });
  tr.handleStatusCallback({ MessageSid: sid('o'), MessageStatus: 'delivered' }, { receivedAtMs: 2000 });
  const late = tr.handleStatusCallback({ MessageSid: sid('o'), MessageStatus: 'sent' }, { receivedAtMs: 9000 });
  assert.strictEqual(late.reason, 'already_terminal');
  const r = tr.report();
  assert.strictEqual(r.total, 1);
  assert.strictEqual(r.maxMs, 2000);
  assert.strictEqual(r.stats.outOfOrder, 1);
});

t('duplicate callbacks (Twilio retries) counted once', () => {
  const tr = new SmsDeliveryLatencyTracker();
  tr.recordSend(sid('d'), 0);
  tr.handleStatusCallback({ MessageSid: sid('d'), MessageStatus: 'sent' }, { receivedAtMs: 10 });
  tr.handleStatusCallback({ MessageSid: sid('d'), MessageStatus: 'sent' }, { receivedAtMs: 11 });
  tr.handleStatusCallback({ MessageSid: sid('d'), MessageStatus: 'delivered' }, { receivedAtMs: 900 });
  tr.handleStatusCallback({ MessageSid: sid('d'), MessageStatus: 'delivered' }, { receivedAtMs: 950 });
  const r = tr.report();
  assert.strictEqual(r.total, 1);
  assert.strictEqual(r.maxMs, 900);
  assert.strictEqual(r.stats.duplicates, 2);
  assert.strictEqual(tr.recordSend(sid('d'), 0).reason, 'duplicate_send');
});

t('undelivered 30034 (A2P unregistered) is captured as FAILED with code', () => {
  const tr = new SmsDeliveryLatencyTracker();
  tr.recordSend(sid('u'), 0);
  tr.handleStatusCallback({ MessageSid: sid('u'), MessageStatus: 'undelivered', ErrorCode: '30034' }, { receivedAtMs: 1200 });
  const r = tr.report();
  assert.strictEqual(r.failed, 1);
  assert.deepStrictEqual(r.failureCodes, [30034]);
  assert.strictEqual(r.verdict, 'FAIL');
});

t('timeout sweep: no terminal callback => TIMEOUT => FAIL', () => {
  const tr = new SmsDeliveryLatencyTracker({ timeoutMs: 60000 });
  tr.recordSend(sid('t'), 0);
  tr.handleStatusCallback({ MessageSid: sid('t'), MessageStatus: 'sent' }, { receivedAtMs: 500 });
  assert.strictEqual(tr.sweep(30000), 0);
  assert.strictEqual(tr.sweep(60001), 1);
  const r = tr.report();
  assert.strictEqual(r.timeouts, 1);
  assert.strictEqual(r.pending, 0);
  assert.strictEqual(r.verdict, 'FAIL');
});

t('bounded memory: maxInflight evicts oldest as visible TIMEOUT', () => {
  const tr = new SmsDeliveryLatencyTracker({ maxInflight: 3 });
  for (let i = 0; i < 5; i++) tr.recordSend(sid('m' + i), i);
  const r = tr.report();
  assert.strictEqual(r.pending, 3);
  assert.strictEqual(r.timeouts, 2);
  assert.strictEqual(r.stats.evicted, 2);
});

t('invalid payloads rejected 400; unknown sid acked 200 (no retry storm)', () => {
  const tr = new SmsDeliveryLatencyTracker();
  assert.strictEqual(tr.handleStatusCallback({ MessageSid: 'bogus', MessageStatus: 'delivered' }).httpStatus, 400);
  assert.strictEqual(tr.handleStatusCallback({ MessageSid: sid('x'), MessageStatus: 'teleported' }).httpStatus, 400);
  const u = tr.handleStatusCallback({ MessageSid: sid('never'), MessageStatus: 'delivered' });
  assert.strictEqual(u.httpStatus, 200);
  assert.strictEqual(u.reason, 'unknown_sid');
  assert.strictEqual(tr.recordSend('not-a-sid').ok, false);
  assert.strictEqual(tr.report().verdict, 'NO_DATA');
});

t('signature: algorithm matches independent HMAC-SHA1(url + sorted k+v)', () => {
  const url = 'https://voice.example.test/sms/status';
  const params = { MessageStatus: 'delivered', MessageSid: sid('s'), AccountSid: 'AC' + '0'.repeat(32) };
  const manual = crypto.createHmac('sha1', 'tok').update(url + 'AccountSid' + params.AccountSid + 'MessageSid' + params.MessageSid + 'MessageStatus' + 'delivered').digest('base64');
  assert.strictEqual(computeTwilioSignature('tok', url, params), manual);
  assert.strictEqual(validateTwilioSignature('tok', url, params, manual), true);
  assert.strictEqual(validateTwilioSignature('tok', url, params, manual.slice(0, -2) + 'AA'), false);
  assert.strictEqual(validateTwilioSignature('tok', url, params, undefined), false);
  assert.strictEqual(validateTwilioSignature('wrong', url, params, manual), false);
});

t('forged "delivered" callback rejected 403 when authToken set; signed one accepted', () => {
  const url = 'https://voice.example.test/sms/status';
  const tr = new SmsDeliveryLatencyTracker({ authToken: 'secret-test-token' });
  tr.recordSend(sid('f'), 0);
  const body = { MessageSid: sid('f'), MessageStatus: 'delivered' };
  const forged = tr.handleStatusCallback(body, { url, signature: 'AAAAAAAAAAAAAAAAAAAAAAAAAAA=', receivedAtMs: 100 });
  assert.strictEqual(forged.httpStatus, 403);
  assert.strictEqual(tr.report().total, 0, 'forged callback must not create proof');
  const sig = computeTwilioSignature('secret-test-token', url, body);
  assert.strictEqual(tr.handleStatusCallback(body, { url, signature: sig, receivedAtMs: 1500 }).httpStatus, 200);
  const r = tr.report();
  assert.strictEqual(r.verdict, 'PASS');
  assert.strictEqual(r.stats.rejectedSignature, 1);
});

t('throughput: 10,000 callbacks processed in < 1000 ms (no hot-path regressions)', () => {
  const tr = new SmsDeliveryLatencyTracker({ maxInflight: 20000 });
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 5000; i++) {
    tr.recordSend(sid('p' + i), 0);
    tr.handleStatusCallback({ MessageSid: sid('p' + i), MessageStatus: 'delivered' }, { receivedAtMs: 1000 + (i % 3000) });
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const r = tr.report();
  assert.strictEqual(r.total, 5000);
  assert.strictEqual(r.verdict, 'PASS');
  assert.ok(ms < 1000, 'took ' + ms + ' ms');
});

t('ZERO SPEND: no network module loaded, no fetch called', () => {
  assert.deepStrictEqual(networkAttempts, []);
});

Module._load = origLoad;
console.log((process.exitCode ? 'FAILED' : 'PASSED') + ' ' + passed + ' tests; zero_spend_network_attempts=' + networkAttempts.length);
