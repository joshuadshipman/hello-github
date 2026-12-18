#!/usr/bin/env node
/**
 * voice_webhook_server_runtime_audit.test.js
 * NTLB-GEMINI3-PILLAR-3-AGENT-01 -- runtime audit of voice_webhook_server.js
 *
 * Why this exists: voice_webhook_server.js (469 claims line, ~5.7k lines, 52 exports)
 * is NOT tracked in git and had no runtime harness, so "node --check" was the only gate.
 * A syntax check proves nothing about behaviour. This harness:
 *   1. runs `node --check` on the target (the row's DoD),
 *   2. require()s the module (no listen: guarded by require.main) and asserts the full
 *      52-name export contract with exact types,
 *   3. EXECUTES every pure exported function against real inputs (PII masking, XML escape,
 *      mu-law codec round trip, DID routing freeze, auth gate, TwiML builder, AxiScore),
 *   4. boots the real http.Server on an ephemeral 127.0.0.1 port and fires the live
 *      trigger paths (GET /health, GET /api/axirate/calls unauthenticated -> PII redacted),
 *   5. records advisory FINDINGS (security / truthfulness defects) without failing the run.
 *
 * Side-effect policy: NO outbound network, NO SMS, NO writes into the production tree.
 * Functions that write JSON stores beside the module (savePartialSession,
 * sendMissedCallRecoverySms, archiveCall, postToDashboard) are contract-checked only.
 *
 * Usage:
 *   node voice_webhook_server_runtime_audit.test.js [--target <path>] [--out <report.json>]
 *   env VOICE_WEBHOOK_SERVER_PATH overrides the default target.
 * Exit 0 = every hard assertion passed; exit 1 = at least one failed; exit 2 = target missing.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const CANONICAL_TARGET = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js';
const SIBLING_TARGET = path.join(__dirname, '..', 'voice_webhook_server.js');
const TARGET = argVal('--target') || process.env.VOICE_WEBHOOK_SERVER_PATH ||
  (fs.existsSync(SIBLING_TARGET) ? SIBLING_TARGET : CANONICAL_TARGET);
const OUT = argVal('--out');

// Exact export contract (name -> typeof). 52 names as of 2026-11-04.
const EXPORT_CONTRACT = {
  server: 'object', wss: 'object', activeSessions: 'object', buildACORDPayload: 'function',
  resolveSpecialist: 'function', DID_MAP: 'object', evaluateSalesTurn: 'function',
  extractNextStepStakeholderAndMeeting: 'function', evaluateHostTurn: 'function',
  classifyHostIntent: 'function', archiveCall: 'function', affirmative: 'function',
  postToDashboard: 'function', mediaStreamSessions: 'object', MediaStreamSession: 'function',
  MediaStreamWsGuard: 'function', RoadsideAcousticProcessor: 'function',
  AudioTokenLatencyHardener: 'function', OutboundAudioFrameHardener: 'function',
  AudioIngressGuard: 'function', VoiceVisualStateTokens: 'function', decodeMulaw: 'function',
  encodeMulaw: 'function', buildMultiVoiceTXML: 'function', escapeXml: 'function',
  sanitizeSpokenText: 'function', calculateDynamicAxiScore: 'function',
  REGULATORY_DISCLOSURES: 'object', EMERGENCY_SAFETY_INSTRUCTIONS: 'object',
  isBargeInLockedChunk: 'function', isAxirateAuthorized: 'function', maskPhoneNumber: 'function',
  maskPiiText: 'function', sanitizeCallForPublic: 'function', savePartialSession: 'function',
  getPartialSession: 'function', clearPartialSession: 'function',
  sendMissedCallRecoverySms: 'function', parseBinaryExif: 'function', haversineMiles: 'function',
  createCoachingLink: 'function', getCoachingLink: 'function', submitCoachingQuiz: 'function',
  fsmPlumbingDispatchAdapter: 'object', stripeRoscaWebhookHandler: 'object',
  ivrConsentAndDiversionVerifier: 'object', carrierWebhookDispatcher: 'object',
  voiceServiceQualityGuard: 'object', plumbingRegionalLifecycleEngine: 'object',
  multiTradeAndClaimsEngine: 'object', evaluateVoiceJevInCallTurn: 'function',
  systemOneDecider: 'object'
};

const results = [];
const findings = [];
function check(id, fn) {
  try {
    const detail = fn();
    if (detail === false) throw new Error('assertion returned false');
    results.push({ id, pass: true, detail: typeof detail === 'string' ? detail : undefined });
  } catch (e) {
    results.push({ id, pass: false, error: String(e && e.message || e) });
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function finding(id, severity, summary, evidence) { findings.push({ id, severity, summary, evidence }); }

function httpGet(port, p, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, headers: headers || {}, timeout: 5000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('timeout', () => { req.destroy(new Error('timeout ' + p)); });
    req.on('error', reject);
  });
}

async function main() {
  const startedAt = new Date().toISOString();
  if (!fs.existsSync(TARGET)) {
    console.error('[AUDIT] target missing: ' + TARGET);
    process.exit(2);
  }
  const src = fs.readFileSync(TARGET, 'utf8');

  // 1. DoD: node --check
  check('DOD-node-check', () => {
    const r = spawnSync(process.execPath, ['--check', TARGET], { encoding: 'utf8' });
    assert(r.status === 0, 'node --check exit=' + r.status + ' ' + (r.stderr || '').slice(0, 300));
    return 'exit=0';
  });

  // 2. require + capture loud safeRequire fallbacks
  const stubbed = [];
  const origErr = console.error;
  console.error = (...a) => {
    const line = a.join(' ');
    const m = /\[SAFE_REQUIRE FALLBACK\] (\S+) not found/.exec(line);
    if (m) stubbed.push(m[1]);
  };
  let mod = null;
  try {
    mod = require(TARGET);
  } catch (e) {
    console.error = origErr;
    results.push({ id: 'LOAD-require', pass: false, error: e.message });
  }
  console.error = origErr;
  if (!mod) return finish(startedAt, src);
  results.push({ id: 'LOAD-require', pass: true });
  if (stubbed.length) {
    finding('F-STUB-SEAMS', 'MEDIUM',
      'Module loads with ' + stubbed.length + ' safeRequire stub(s); those seams answer with no-op fallbacks instead of real engines.',
      stubbed);
  }

  // 3. export contract
  check('EXPORT-contract-52', () => {
    const missing = [];
    const wrongType = [];
    for (const [k, t] of Object.entries(EXPORT_CONTRACT)) {
      if (!(k in mod)) { missing.push(k); continue; }
      const actual = mod[k] === null ? 'null' : typeof mod[k];
      if (actual !== t) wrongType.push(k + ':' + actual + '!=' + t);
    }
    assert(!missing.length, 'missing exports: ' + missing.join(','));
    assert(!wrongType.length, 'wrong export types: ' + wrongType.join(','));
    const extra = Object.keys(mod).filter((k) => !(k in EXPORT_CONTRACT));
    return Object.keys(EXPORT_CONTRACT).length + ' exports OK' + (extra.length ? '; new: ' + extra.join(',') : '');
  });

  // 4. pure-function runtime behaviour
  check('FN-escapeXml', () => {
    const out = mod.escapeXml('<a & "b" \'c\'>');
    assert(!/[<>"]/.test(out.replace(/&(lt|gt|amp|quot|apos|#\d+);/g, '')), 'unescaped chars: ' + out);
    assert(out.includes('&amp;') && out.includes('&lt;'), 'missing entities: ' + out);
    return out;
  });
  check('FN-maskPhoneNumber', () => {
    assert(mod.maskPhoneNumber('+14695551234') === '+1 (***) ***-1234', 'bad mask');
    assert(mod.maskPhoneNumber('') === '+1 (***) ***-0000', 'empty mask');
    return 'ok';
  });
  check('FN-maskPiiText', () => {
    const raw = 'Call 469-555-1234, SSN 123-45-6789, mail jd@example.com, at 4508 Elm Street';
    const out = mod.maskPiiText(raw);
    assert(!out.includes('123-45-6789'), 'SSN leaked: ' + out);
    assert(!out.includes('jd@example.com'), 'email leaked: ' + out);
    assert(!out.includes('555-1234'), 'phone leaked: ' + out);
    assert(!/4508 Elm Street/.test(out), 'address leaked: ' + out);
    assert(mod.maskPiiText(null) === '', 'null not handled');
    return out;
  });
  check('FN-sanitizeCallForPublic', () => {
    const out = mod.sanitizeCallForPublic({ phone: '+14695551234', caller: 'Jane Doe', address: '1 Main St',
      policyNumber: 'POL-12345', transcript: [{ text: 'my ssn is 123-45-6789' }] });
    assert(out.piiRedacted === true, 'flag missing');
    assert(out.phone.endsWith('1234') && !out.phone.includes('555'), 'phone not masked');
    assert(!JSON.stringify(out).includes('123-45-6789'), 'transcript SSN leaked');
    assert(out.caller.startsWith('J***'), 'caller not masked');
    assert(JSON.stringify(mod.sanitizeCallForPublic(null)) === '{}', 'null not handled');
    return 'ok';
  });
  check('FN-haversineMiles', () => {
    const d = mod.haversineMiles(32.7767, -96.797, 30.2672, -97.7431); // Dallas -> Austin
    assert(d > 175 && d < 190, 'Dallas-Austin=' + d);
    assert(mod.haversineMiles('x', 1, 2, 3) === null, 'non-number must be null');
    return 'Dallas-Austin=' + d + 'mi';
  });
  check('FN-mulaw-roundtrip', () => {
    const pcm = new Int16Array([0, 1000, -1000, 8000, -8000, 30000, -30000]);
    const enc = mod.encodeMulaw(pcm);
    const dec = mod.decodeMulaw(Buffer.from(enc));
    assert(dec.length === pcm.length, 'length ' + dec.length + '!=' + pcm.length);
    for (let i = 0; i < pcm.length; i++) {
      const tol = Math.max(64, Math.abs(pcm[i]) * 0.07);
      assert(Math.abs(dec[i] - pcm[i]) <= tol, 'sample ' + i + ' ' + pcm[i] + '->' + dec[i]);
    }
    return 'max-err within mu-law tolerance over ' + pcm.length + ' samples';
  });
  check('FN-resolveSpecialist-469-frozen', () => {
    const r = mod.resolveSpecialist('+14699166767', { specialist: 'claims' });
    assert(r.specialist === 'claims' && r.routeDid === '+14699166767', JSON.stringify(r));
    return 'claims';
  });
  check('FN-resolveSpecialist-unknown-did-fails-closed', () => {
    const quiet = console.error; console.error = () => {};
    let r;
    try { r = mod.resolveSpecialist('+15005550199', {}); } finally { console.error = quiet; }
    assert(r && r.defect && !r.specialist, 'unknown DID did not fail closed: ' + JSON.stringify(r));
    return r.defect;
  });
  check('FN-isAxirateAuthorized-rejects', () => {
    assert(mod.isAxirateAuthorized(null) === false, 'null req');
    assert(mod.isAxirateAuthorized({ headers: {} }) === false, 'no headers');
    assert(mod.isAxirateAuthorized({ headers: { authorization: 'Bearer wrong-token-value-xx' } }) === false, 'wrong token');
    assert(mod.isAxirateAuthorized({ headers: { authorization: 'Bearer short' } }) === false, 'short token');
    return 'ok';
  });
  check('FN-buildMultiVoiceTXML', () => {
    const x = mod.buildMultiVoiceTXML([{ voice: 'agent', text: 'Hello & welcome <test>' }], '/voice/next', false, true, 'en');
    assert(typeof x === 'string' && /<Response>[\s\S]*<\/Response>/.test(x), 'no Response envelope');
    assert(!x.includes('<test>'), 'raw angle brackets leaked into TwiML');
    const end = mod.buildMultiVoiceTXML([{ voice: 'agent', text: 'Goodbye' }], '/voice/next', true, false, 'en');
    assert(/<Hangup\s*\/>/.test(end), 'endCall=true did not emit <Hangup/>');
    return 'len=' + x.length;
  });
  check('FN-sanitizeSpokenText', () => {
    const s = mod.sanitizeSpokenText('Visit AgentAngel.io now', 'en');
    assert(typeof s === 'string' && s.length > 0, 'empty');
    return s;
  });
  check('FN-affirmative-core', () => {
    assert(mod.affirmative('', '1') === true, 'digit 1');
    assert(mod.affirmative('', '2') === false, 'digit 2');
    assert(mod.affirmative('yes please', '') === true, 'yes please');
    assert(mod.affirmative('no thanks', '') === false, 'no thanks');
    assert(mod.affirmative('', '') === null, 'empty -> null');
    return 'ok';
  });
  check('FN-classifyHostIntent-silence', () => {
    assert(mod.classifyHostIntent('') === 'SILENCE', 'empty');
    assert(mod.classifyHostIntent(null) === 'SILENCE', 'null');
    const q = mod.classifyHostIntent('How much does AxiRate cost per month?');
    assert(typeof q === 'string' && q.length > 0 && q !== 'SILENCE', 'question classified as ' + q);
    return 'pricing question -> ' + q;
  });
  check('FN-calculateDynamicAxiScore-finite', () => {
    const vals = [{}, { transcript: '' }, { transcript: 'Agent: hello. Caller: my car was hit.' }]
      .map((s) => mod.calculateDynamicAxiScore(s));
    for (const v of vals) assert(Number.isFinite(v) && v >= 0 && v <= 100, 'non-finite/out-of-range ' + v);
    return vals.join(',');
  });
  check('FN-parseBinaryExif-guard', () => {
    const r = mod.parseBinaryExif(Buffer.alloc(2));
    assert(r.hasExif === false && r.gpsLat === null, JSON.stringify(r));
    return 'ok';
  });
  check('DATA-DID_MAP-469', () => {
    assert(mod.DID_MAP['+14699166767'] && mod.DID_MAP['+14699166767'].specialist === 'claims', '469 not claims');
    return Object.keys(mod.DID_MAP).length + ' DIDs';
  });
  check('DATA-disclosures', () => {
    assert(Object.keys(mod.REGULATORY_DISCLOSURES).length > 0, 'REGULATORY_DISCLOSURES empty');
    assert(Object.keys(mod.EMERGENCY_SAFETY_INSTRUCTIONS).length > 0, 'EMERGENCY_SAFETY_INSTRUCTIONS empty');
    return 'ok';
  });

  // 5. live HTTP trigger paths on an ephemeral loopback port (no external traffic)
  const server = mod.server;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  try {
    const h = await httpGet(port, '/health');
    check('HTTP-GET-/health', () => {
      assert(h.status === 200, 'status ' + h.status);
      const j = JSON.parse(h.body);
      assert(j.status === 'HEALTHY' && j.number === '+14699166767', h.body.slice(0, 200));
      if (!j.state_compliance_loaded) {
        finding('F-STATE-COMPLIANCE-UNLOADED', 'MEDIUM', 'STATE_COMPLIANCE matrix not loaded from any candidate path; state rule lookups return null.', j);
      }
      return 'HEALTHY v' + j.version;
    });
    const a = await httpGet(port, '/api/axirate/calls');
    check('HTTP-GET-/api/axirate/calls-unauth-redacted', () => {
      assert(a.status === 200, 'status ' + a.status);
      assert(a.headers['x-pii-redacted'] === 'true', 'X-PII-Redacted=' + a.headers['x-pii-redacted']);
      assert(!a.headers['access-control-allow-origin'], 'CORS * granted to unauthenticated caller');
      return 'redacted, ' + a.body.length + ' bytes';
    });
  } catch (e) {
    results.push({ id: 'HTTP-live-trigger', pass: false, error: e.message });
  } finally {
    await new Promise((r) => server.close(() => r()));
  }

  // 6. advisory findings (do not fail the run; feed the fix queue)
  const defaultToken = 'axirate-enterprise-admin-token-2026';
  if (!process.env.AXIRATE_ADMIN_TOKEN &&
      mod.isAxirateAuthorized({ headers: { authorization: 'Bearer ' + defaultToken } }) === true) {
    finding('F-SEC-DEFAULT-ADMIN-TOKEN', 'HIGH',
      'AXIRATE_ADMIN_TOKEN falls back to a hard-coded literal committed in source; with env unset, anyone reading the source can pull un-redacted PII from /api/axirate/calls. Should fail closed in production (NODE_ENV=production or K_SERVICE set) like isValidTwilioRequest does.',
      'isAxirateAuthorized(Bearer <source literal>) === true with AXIRATE_ADMIN_TOKEN unset');
  }
  if (/TENANT_HMAC_MASTER_SECRET\s*=\s*process\.env\.TENANT_HMAC_MASTER_SECRET\s*\|\|\s*'[^']+'/.test(src)) {
    finding('F-SEC-DEFAULT-HMAC-MASTER', 'HIGH',
      'TENANT_HMAC_MASTER_SECRET has a hard-coded literal fallback; every tenant secret is derivable from public source when env is unset.',
      'source literal fallback present');
  }
  if (/status:\s*'DISPATCHED_UNDER_5S'/.test(src) && !/sendMissedCallRecoverySms[\s\S]{0,2500}(twilio|messages\.create|sendSms)/i.test(src.slice(src.indexOf('function sendMissedCallRecoverySms'), src.indexOf('function sendMissedCallRecoverySms') + 2500))) {
    finding('F-TRUTH-SMS-DISPATCHED-LABEL', 'MEDIUM',
      'sendMissedCallRecoverySms() only appends a JSON record but stamps status DISPATCHED_UNDER_5S; no SMS transport is invoked inside it. Label should be QUEUED unless a downstream sender confirms delivery.',
      'no twilio/messages.create/sendSms call within function body');
  }
  const np = mod.affirmative('no problem, go ahead', '');
  if (np !== true) {
    finding('F-NLU-NO-PROBLEM-VETO', 'MEDIUM',
      'affirmative("no problem, go ahead") returns ' + np + ': the negative-veto regex /\\bno\\b/ fires before the compositional fallback that the inline comment says handles "no problem / why not".',
      { input: 'no problem, go ahead', output: np });
  }
  const wn = mod.affirmative('why not', '');
  if (wn !== true) {
    finding('F-NLU-WHY-NOT-VETO', 'MEDIUM', 'affirmative("why not") returns ' + wn + ' (veto on "not").', { input: 'why not', output: wn });
  }

  return finish(startedAt, src);
}

function finish(startedAt, src) {
  const failed = results.filter((r) => !r.pass);
  const report = {
    harness: 'voice_webhook_server_runtime_audit',
    item: 'NTLB-GEMINI3-PILLAR-3-AGENT-01',
    target: TARGET,
    target_bytes: Buffer.byteLength(src || ''),
    target_lines: (src || '').split('\n').length,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
    findings
  };
  if (OUT) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  }
  for (const r of results) {
    console.log((r.pass ? 'PASS ' : 'FAIL ') + r.id + (r.pass ? (r.detail ? '  ' + String(r.detail).slice(0, 120) : '') : '  -> ' + r.error));
  }
  for (const f of findings) console.log('FINDING [' + f.severity + '] ' + f.id + ': ' + f.summary.slice(0, 160));
  console.log('SUMMARY ' + report.passed + '/' + report.total + ' passed, ' + findings.length + ' findings');
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error('[AUDIT FATAL]', e && e.stack || e); process.exit(1); });
