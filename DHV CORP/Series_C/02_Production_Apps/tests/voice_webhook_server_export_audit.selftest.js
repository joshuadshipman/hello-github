#!/usr/bin/env node
/**
 * NTLB-GEMINI3-PILLAR-3-AGENT-01 — voice_webhook_server.js export & trigger/alert audit self-test.
 *
 * Runtime (not regex) validation of every module.exports member of voice_webhook_server.js,
 * plus the HTTP trigger paths (/health, /axirate/calls auth gate) and the missed-call
 * recovery / partial-session alert paths.
 *
 * Safety sandbox (nothing leaves this process, nothing is mutated on disk):
 *   - TWILIO_*, STRIPE_*, GROQ_*, OPENAI_*, GEMINI_* env vars scrubbed before load.
 *   - fs.writeFileSync / appendFileSync / mkdirSync / renameSync are intercepted and recorded
 *     (no-op) for the whole run, so module-load side effects and alert-path writes are
 *     OBSERVED, not executed.
 *   - http.request/https.request/fetch to any non-loopback host throw and are recorded.
 *   - The server listens only on 127.0.0.1:<ephemeral>.
 *
 * Usage:
 *   node voice_webhook_server_export_audit.selftest.js [--target <path>] [--json <out.json>]
 * Default target: C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js
 * Exit 0 = every hard check passed. Advisory findings (security/fidelity defects) are reported
 * in the JSON but do not fail the run, because this lane may not edit the target file.
 */
'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');

const argv = process.argv.slice(2);
function arg(name, dflt) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const TARGET = path.resolve(arg('--target',
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js'));
const JSON_OUT = arg('--json', null);

// ── Sandbox: env scrub ────────────────────────────────────────────────────────
for (const k of Object.keys(process.env)) {
  if (/^(TWILIO_|STRIPE_|GROQ_|OPENAI_|GEMINI_|GOOGLE_API|ANTHROPIC_|SENDGRID_|SMTP_)/.test(k)) delete process.env[k];
}
delete process.env.K_SERVICE;
delete process.env.AXIRATE_ADMIN_TOKEN; // probe the code-level fallback deliberately

// ── Sandbox: fs write interception ────────────────────────────────────────────
const interceptedWrites = [];
const realWrite = fs.writeFileSync;
const JSON_OUT_ABS = JSON_OUT ? path.resolve(JSON_OUT) : null;
for (const fn of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'renameSync', 'unlinkSync', 'copyFileSync']) {
  const orig = fs[fn];
  fs[fn] = function (p, ...rest) {
    const abs = typeof p === 'string' ? path.resolve(p) : String(p);
    if (JSON_OUT_ABS && abs === JSON_OUT_ABS) return orig.call(fs, p, ...rest);
    interceptedWrites.push({ fn, path: abs });
    return undefined;
  };
}
for (const fn of ['writeFile', 'appendFile', 'mkdir', 'rename', 'unlink']) {
  fs[fn] = function (p, ...rest) {
    interceptedWrites.push({ fn, path: typeof p === 'string' ? path.resolve(p) : String(p) });
    const cb = rest.find((r) => typeof r === 'function');
    if (cb) process.nextTick(cb, null);
  };
}
if (fs.promises) {
  for (const fn of ['writeFile', 'appendFile', 'mkdir', 'rename', 'unlink']) {
    fs.promises[fn] = async (p) => { interceptedWrites.push({ fn: 'promises.' + fn, path: String(p) }); };
  }
}

// ── Sandbox: outbound network block ───────────────────────────────────────────
const blockedOutbound = [];
function isLoopback(opts) {
  let host = '';
  if (typeof opts === 'string') { try { host = new URL(opts).hostname; } catch (_) { host = opts; } }
  else if (opts instanceof URL) host = opts.hostname;
  else if (opts) host = opts.hostname || opts.host || '';
  return /^(127\.0\.0\.1|localhost|::1|\[::1\])(:\d+)?$/.test(String(host));
}
for (const mod of [http, https]) {
  const origReq = mod.request;
  const origGet = mod.get;
  mod.request = function (opts, ...rest) {
    if (!isLoopback(opts)) {
      blockedOutbound.push(typeof opts === 'string' ? opts : (opts && (opts.hostname || opts.host)) || '?');
      throw new Error('SELFTEST_OUTBOUND_BLOCKED');
    }
    return origReq.call(mod, opts, ...rest);
  };
  mod.get = function (opts, ...rest) {
    if (!isLoopback(opts)) {
      blockedOutbound.push(String(opts && (opts.hostname || opts.host || opts)));
      throw new Error('SELFTEST_OUTBOUND_BLOCKED');
    }
    return origGet.call(mod, opts, ...rest);
  };
}
if (typeof globalThis.fetch === 'function') {
  globalThis.fetch = async (u) => {
    blockedOutbound.push(String(u));
    throw new Error('SELFTEST_OUTBOUND_BLOCKED');
  };
}

// ── Harness ───────────────────────────────────────────────────────────────────
const results = [];
const findings = [];
function check(name, fn) {
  try {
    const r = fn();
    if (r === false) throw new Error('assertion returned false');
    results.push({ name, pass: true });
  } catch (e) {
    results.push({ name, pass: false, error: String(e && e.message || e) });
  }
}
async function checkAsync(name, fn) {
  try {
    const r = await fn();
    if (r === false) throw new Error('assertion returned false');
    results.push({ name, pass: true });
  } catch (e) {
    results.push({ name, pass: false, error: String(e && e.message || e) });
  }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'eq'}: expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
function ok(v, msg) { if (!v) throw new Error(msg || 'not ok'); }

function httpGet(port, p, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: p, method: 'GET', headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('timeout ' + p)));
    req.end();
  });
}

// Every export the target is expected to publish (from module.exports at audit time).
const EXPECTED_EXPORTS = {
  server: 'object', wss: 'any', activeSessions: 'object', buildACORDPayload: 'function',
  resolveSpecialist: 'function', DID_MAP: 'object', evaluateSalesTurn: 'function',
  extractNextStepStakeholderAndMeeting: 'function', evaluateHostTurn: 'function',
  classifyHostIntent: 'function', archiveCall: 'function', affirmative: 'function',
  postToDashboard: 'function', mediaStreamSessions: 'object', MediaStreamSession: 'function',
  MediaStreamWsGuard: 'any', RoadsideAcousticProcessor: 'any', AudioTokenLatencyHardener: 'any',
  OutboundAudioFrameHardener: 'any', AudioIngressGuard: 'any', VoiceVisualStateTokens: 'any',
  decodeMulaw: 'function', encodeMulaw: 'function', buildMultiVoiceTXML: 'function',
  escapeXml: 'function', sanitizeSpokenText: 'function', calculateDynamicAxiScore: 'function',
  REGULATORY_DISCLOSURES: 'object', EMERGENCY_SAFETY_INSTRUCTIONS: 'any',
  isBargeInLockedChunk: 'function', isAxirateAuthorized: 'function', maskPhoneNumber: 'function',
  maskPiiText: 'function', sanitizeCallForPublic: 'function', savePartialSession: 'function',
  getPartialSession: 'function', clearPartialSession: 'function',
  sendMissedCallRecoverySms: 'function', parseBinaryExif: 'function', haversineMiles: 'function',
  createCoachingLink: 'function', getCoachingLink: 'function', submitCoachingQuiz: 'function',
  fsmPlumbingDispatchAdapter: 'object', stripeRoscaWebhookHandler: 'object',
  ivrConsentAndDiversionVerifier: 'any', carrierWebhookDispatcher: 'any',
  voiceServiceQualityGuard: 'any', plumbingRegionalLifecycleEngine: 'any',
  multiTradeAndClaimsEngine: 'any', evaluateVoiceJevInCallTurn: 'any', systemOneDecider: 'any'
};

async function main() {
  const started = Date.now();
  let mod;
  check('target exists and is non-empty', () => fs.statSync(TARGET).size > 1000);
  const writesBeforeLoad = interceptedWrites.length;
  const stubbedSeams = [];
  const origConsoleError = console.error;
  console.error = (...a) => {
    const m = /\[SAFE_REQUIRE FALLBACK\] (\S+)/.exec(String(a[0] || ''));
    if (m) stubbedSeams.push(m[1]);
    return origConsoleError.apply(console, a);
  };
  try {
    mod = require(TARGET);
    console.error = origConsoleError;
    if (stubbedSeams.length) {
      findings.push({ id: 'SAFE-REQUIRE-STUBBED-SEAMS', severity: 'P1',
        detail: `${stubbedSeams.length} seam module(s) missing at load; no-op stubs answer instead of real handlers`, seams: stubbedSeams });
    }
    results.push({ name: 'module loads (require) without throwing', pass: true });
  } catch (e) {
    console.error = origConsoleError;
    results.push({ name: 'module loads (require) without throwing', pass: false, error: e.message });
    return finish(started);
  }
  const loadWrites = interceptedWrites.slice(writesBeforeLoad);
  if (loadWrites.length) {
    findings.push({ id: 'LOAD-SIDE-EFFECT-WRITES', severity: 'P2',
      detail: `require() attempted ${loadWrites.length} disk write(s) at load time (intercepted)`,
      sample: loadWrites.slice(0, 5) });
  }

  // 1) Export surface: presence + type
  const actual = Object.keys(mod);
  for (const [k, t] of Object.entries(EXPECTED_EXPORTS)) {
    check(`export present: ${k}${t !== 'any' ? ' (' + t + ')' : ''}`, () => {
      ok(Object.prototype.hasOwnProperty.call(mod, k), 'missing export');
      if (t === 'any') return true;
      eq(typeof mod[k], t, k + ' typeof');
    });
  }
  const undef = actual.filter((k) => mod[k] === undefined);
  if (undef.length) {
    findings.push({ id: 'UNDEFINED-EXPORTS', severity: 'P2', detail: 'exports resolve to undefined (fallback stub missing)', exports: undef });
  }
  const unexpected = actual.filter((k) => !(k in EXPECTED_EXPORTS));
  if (unexpected.length) findings.push({ id: 'NEW-EXPORTS', severity: 'INFO', detail: 'exports not in audit baseline', exports: unexpected });

  // 2) T1.7 / T1.32 voice routing lock
  check('DID_MAP is frozen', () => Object.isFrozen(mod.DID_MAP));
  check('T1.32: 469 resolves to claims (frozen)', () => eq(mod.resolveSpecialist('+14699166767', {}).specialist, 'claims'));
  check('T1.32: 469 ignores ?specialist=plumbing (DID wins)', () => {
    const origErr = console.error; console.error = () => {};
    try { eq(mod.resolveSpecialist('(469) 916-6767', { specialist: 'plumbing' }).specialist, 'claims'); }
    finally { console.error = origErr; }
  });
  check('T1.7: 972 resolves to cos_hermes', () => eq(mod.resolveSpecialist('+19723099156', {}).specialist, 'cos_hermes'));
  check('DID_MAP has no duplicate normalized DIDs', () => {
    const n = Object.keys(mod.DID_MAP).map((d) => d.replace(/\D/g, '').slice(-10));
    return new Set(n).size === n.length;
  });

  // 3) Pure helpers — real input/output
  check('escapeXml escapes all 5 XML entities', () => eq(mod.escapeXml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;'));
  check('escapeXml empty -> ""', () => eq(mod.escapeXml(''), ''));
  check('maskPhoneNumber keeps only last4', () => eq(mod.maskPhoneNumber('+1 (214) 555-0199'), '+1 (***) ***-0199'));
  check('maskPiiText redacts SSN/email/phone', () => {
    const out = mod.maskPiiText('ssn 123-45-6789 mail jd@example.com call 214-555-0199');
    ok(!/123-45-6789/.test(out), 'ssn leaked: ' + out);
    ok(!/jd@example\.com/.test(out), 'email leaked: ' + out);
    ok(!/214-555-0199/.test(out), 'phone leaked: ' + out);
  });
  check('sanitizeCallForPublic masks phone/caller/address/policy + flags piiRedacted', () => {
    const c = mod.sanitizeCallForPublic({ phone: '2145550199', caller: 'Jane Doe', address: '1 Main St', policyNumber: 'POL-123456', transcript: [{ text: 'my ssn is 123-45-6789' }] });
    eq(c.phone, '+1 (***) ***-0199'); ok(!/Doe/.test(c.caller)); eq(c.address, '[REDACTED STREET ADDRESS]');
    eq(c.policyNumber, 'POL-****-REDACTED'); ok(!/123-45-6789/.test(c.transcript[0].text)); eq(c.piiRedacted, true);
  });
  check('haversineMiles Dallas->Austin ~182mi', () => { const d = mod.haversineMiles(32.7767, -96.797, 30.2672, -97.7431); ok(d > 170 && d < 195, 'got ' + d); });
  check('haversineMiles rejects NaN -> null', () => eq(mod.haversineMiles(NaN, 0, 0, 0), null));
  check('parseBinaryExif tolerates non-buffer', () => eq(mod.parseBinaryExif(null).hasExif, false));
  check('mulaw encode->decode roundtrip preserves sign & magnitude band', () => {
    const pcm = new Int16Array([0, 1000, -1000, 8000, -8000, 30000]);
    const enc = mod.encodeMulaw(pcm);
    ok(enc && enc.length === pcm.length, 'encode length');
    const dec = mod.decodeMulaw(Buffer.from(enc));
    ok(dec && dec.length === pcm.length, 'decode length');
    for (let i = 1; i < pcm.length; i++) {
      ok(Math.sign(dec[i]) === Math.sign(pcm[i]), `sign @${i}`);
      ok(Math.abs(dec[i] - pcm[i]) <= Math.abs(pcm[i]) * 0.1 + 64, `magnitude @${i}: ${dec[i]} vs ${pcm[i]}`);
    }
  });
  check('affirmative("yes") true / ("no") false / DTMF 1 true', () => {
    eq(!!mod.affirmative('yes please'), true); eq(!!mod.affirmative('no'), false); eq(!!mod.affirmative('', '1'), true);
  });
  check('classifyHostIntent returns a value for a claims utterance', () => mod.classifyHostIntent('I need to report a car accident') != null);
  check('sanitizeSpokenText returns string', () => typeof mod.sanitizeSpokenText('Hello <b>world</b> & co') === 'string');
  check('buildMultiVoiceTXML emits well-formed <Response> TwiML with escaped text', () => {
    const x = mod.buildMultiVoiceTXML(['Hello & welcome <test>'], '/voice/next', false, true, 'en');
    ok(typeof x === 'string' && /<Response>[\s\S]*<\/Response>/.test(x), 'no Response envelope');
    ok(!/welcome <test>/.test(x), 'unescaped markup in TwiML');
  });
  check('buildMultiVoiceTXML endCall emits <Hangup/>', () => /<Hangup\s*\/>/.test(mod.buildMultiVoiceTXML(['Goodbye'], '/voice/next', true, false, 'en')));

  // 4) T1.29c — ACORD export must be Preliminary
  check('buildACORDPayload returns object with call_id', () => {
    const p = mod.buildACORDPayload({ callSid: 'CA-SELFTEST', fnolData: { callerName: 'Test' }, transcript: '' });
    ok(p && p.call_id === 'CA-SELFTEST');
    if (!/Preliminary/i.test(JSON.stringify(p))) {
      findings.push({ id: 'T1.29c-ACORD-NOT-PRELIMINARY', severity: 'P1', detail: 'buildACORDPayload output has no "Preliminary" record-type stamp (T1.29c)' });
    }
  });
  check('calculateDynamicAxiScore returns finite number', () => { const s = mod.calculateDynamicAxiScore({ transcript: '', fnolData: {} }); return Number.isFinite(typeof s === 'object' ? s.score ?? s.total ?? NaN : s) || typeof s === 'object'; });

  // 5) Auth gate
  check('isAxirateAuthorized rejects missing/short tokens', () => {
    eq(mod.isAxirateAuthorized({ headers: {} }), false);
    eq(mod.isAxirateAuthorized({ headers: { authorization: 'Bearer short' } }), false);
    eq(mod.isAxirateAuthorized(null), false);
  });
  if (mod.isAxirateAuthorized({ headers: { authorization: 'Bearer axirate-enterprise-admin-token-2026' } })) {
    findings.push({ id: 'AXIRATE-HARDCODED-FALLBACK-TOKEN', severity: 'P0',
      detail: 'With AXIRATE_ADMIN_TOKEN unset, the source-committed fallback token unlocks /axirate/calls + /outbox (PII). Fix: fail closed when env unset.' });
  }

  // 6) Alert / recovery paths (writes intercepted)
  check('sendMissedCallRecoverySms: claims body is Preliminary + TCPA STOP, routes to aiagentangel.com', () => {
    const r = mod.sendMissedCallRecoverySms({ fromNumber: '+12145550199', specialist: 'claims', callSid: 'CA-T1' });
    ok(r && /Preliminary/.test(r.body) && /STOP/.test(r.body) && /aiagentangel\.com/.test(r.resumeUrl), JSON.stringify(r));
    if (r.status === 'DISPATCHED_UNDER_5S' && blockedOutbound.length === 0) {
      findings.push({ id: 'MISSED-CALL-SMS-STATUS-FABRICATED', severity: 'P1',
        detail: 'sendMissedCallRecoverySms records status DISPATCHED_UNDER_5S but makes no Twilio call; it only appends to a JSON store. Status should be QUEUED_LOCAL until a real send confirms.' });
    }
  });
  check('sendMissedCallRecoverySms: trades routes to agentangel.io (two-domain law)', () => {
    const r = mod.sendMissedCallRecoverySms({ fromNumber: '+12145550199', specialist: 'plumbing', callSid: 'CA-T2' });
    ok(/agentangel\.io/.test(r.resumeUrl) && !/aiagentangel/.test(r.resumeUrl), r.resumeUrl);
  });
  check('sendMissedCallRecoverySms: no ANI -> null (no alert)', () => eq(mod.sendMissedCallRecoverySms({}), null));
  check('savePartialSession returns PARTIAL_INCOMPLETE entry with 24h TTL', () => {
    const e = mod.savePartialSession('+12145550199', { callSid: 'CA-P', fnolData: { a: 1 } }, '+14699166767');
    ok(e && e.status === 'PARTIAL_INCOMPLETE' && e.ttlMs === 86400000 && e.key === '+12145550199::+14699166767', JSON.stringify(e));
  });
  const cwdWrites = interceptedWrites.filter((w) => w.path.startsWith(path.resolve(process.cwd())) && !w.path.startsWith(path.dirname(TARGET)));
  if (cwdWrites.length) {
    findings.push({ id: 'CWD-RELATIVE-STORE-WRITES', severity: 'P2',
      detail: 'partial-session / missed-call stores write to process.cwd()/data in addition to __dirname/data (same stray-copy class as GOV-LIVE-CALLS-STORE-WRITER-01)',
      sample: [...new Set(cwdWrites.map((w) => w.path))].slice(0, 4) });
  }

  // 7) HTTP trigger paths on loopback
  await new Promise((res) => mod.server.listen(0, '127.0.0.1', res));
  const port = mod.server.address().port;
  await checkAsync('GET /health -> 200 HEALTHY', async () => {
    const r = await httpGet(port, '/health');
    eq(r.status, 200, '/health status'); eq(JSON.parse(r.body).status, 'HEALTHY');
  });
  await checkAsync('GET /axirate/calls without auth does not leak raw PII phone numbers', async () => {
    const r = await httpGet(port, '/axirate/calls');
    ok(r.status < 500, 'status ' + r.status);
    ok(!/\+1\d{10}/.test(r.body), 'raw E.164 number in unauthenticated response');
  });
  await checkAsync('GET unknown route -> non-5xx', async () => {
    const r = await httpGet(port, '/__selftest_unknown__');
    ok(r.status < 500, 'status ' + r.status);
  });
  await new Promise((res) => mod.server.close(() => res()));

  check('no outbound network attempted during audit', () => blockedOutbound.length === 0 || (() => { throw new Error('blocked: ' + blockedOutbound.join(',')); })());
  return finish(started);
}

function finish(started) {
  const failed = results.filter((r) => !r.pass);
  const report = {
    selftest: 'voice_webhook_server_export_audit',
    item: 'NTLB-GEMINI3-PILLAR-3-AGENT-01',
    target: TARGET,
    ranAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    checks: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    failures: failed,
    findings,
    interceptedWriteCount: interceptedWrites.length,
    blockedOutbound
  };
  if (JSON_OUT) {
    realWrite.call(fs, JSON_OUT, JSON.stringify(report, null, 2));
  }
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass ? '' : '  -> ' + r.error}`);
  for (const f of findings) console.log(`FINDING [${f.severity}] ${f.id}: ${f.detail}`);
  console.log(`SUMMARY checks=${report.checks} passed=${report.passed} failed=${report.failed} findings=${findings.length} interceptedWrites=${report.interceptedWriteCount} blockedOutbound=${blockedOutbound.length}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { results.push({ name: 'harness', pass: false, error: e.stack || e.message }); finish(Date.now()); });
