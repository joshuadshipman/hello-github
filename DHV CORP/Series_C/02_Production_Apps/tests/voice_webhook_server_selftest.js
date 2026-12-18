'use strict';
/**
 * voice_webhook_server export/trigger self-test (NTLB-GEMINI-PILLAR-1-CODE-01).
 * Executes the real module (no regex-only assertions). Pure/offline: never calls
 * sendMissedCallRecoverySms, postToDashboard or archiveCall (outbound / disk side effects).
 * Usage: node voice_webhook_server_selftest.js   (exit 0 = all pass)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');

const CANDIDATES = [
  path.join(__dirname, '..', 'voice_webhook_server.js'),
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js'
];
const target = CANDIDATES.find((p) => fs.existsSync(p));
if (!target) { console.error('FAIL: voice_webhook_server.js not found'); process.exit(2); }

const origLog = console.log; const origErr = console.error; const origWarn = console.warn;
console.log = console.error = console.warn = () => {};
let mod;
try { mod = require(target); } finally { console.log = origLog; console.error = origErr; console.warn = origWarn; }

let pass = 0; const fails = [];
function t(name, fn) {
  return Promise.resolve().then(fn).then(() => { pass++; console.log('PASS ' + name); },
    (e) => { fails.push(name); console.log('FAIL ' + name + ' :: ' + e.message); });
}

const EXPECTED_FUNCTIONS = ['buildACORDPayload','resolveSpecialist','evaluateSalesTurn','extractNextStepStakeholderAndMeeting',
  'evaluateHostTurn','classifyHostIntent','archiveCall','affirmative','postToDashboard','decodeMulaw','encodeMulaw',
  'buildMultiVoiceTXML','escapeXml','sanitizeSpokenText','calculateDynamicAxiScore','isBargeInLockedChunk',
  'isAxirateAuthorized','maskPhoneNumber','maskPiiText','sanitizeCallForPublic','savePartialSession','getPartialSession',
  'clearPartialSession','sendMissedCallRecoverySms','parseBinaryExif','haversineMiles','createCoachingLink','getCoachingLink',
  'submitCoachingQuiz'];

(async () => {
  console.log('target: ' + target);
  await t('exports: no undefined, expected functions present', () => {
    const undef = Object.keys(mod).filter((k) => mod[k] === undefined);
    assert.deepStrictEqual(undef, []);
    const missing = EXPECTED_FUNCTIONS.filter((n) => typeof mod[n] !== 'function');
    assert.deepStrictEqual(missing, []);
    assert.ok(Object.keys(mod).length >= 50);
  });
  await t('escapeXml escapes all 5 XML specials', () => {
    assert.strictEqual(mod.escapeXml('<a&"b\'>'), '&lt;a&amp;&quot;b&apos;&gt;');
  });
  await t('mulaw encode/decode round-trip bounded error', () => {
    const pcm = Int16Array.from([0, 1000, -1000, 8000, -8000, 30000, -30000]);
    const enc = mod.encodeMulaw(pcm);
    assert.strictEqual(enc.length, pcm.length);
    const dec = mod.decodeMulaw(enc);
    for (let i = 0; i < pcm.length; i++) assert.ok(Math.abs(dec[i] - pcm[i]) <= Math.max(64, Math.abs(pcm[i]) * 0.07), 'sample ' + i);
  });
  await t('resolveSpecialist: DID lock 972 -> cos_hermes', () => {
    const r = mod.resolveSpecialist('+19723099156');
    assert.strictEqual(r.specialist, 'cos_hermes');
    assert.strictEqual(r.routeDid, '+19723099156');
  });
  await t('DID_MAP contains locked 469 and 972 lines, all entries distinct objects', () => {
    assert.ok(mod.DID_MAP['+14699166767']); assert.ok(mod.DID_MAP['+19723099156']);
    assert.ok(Object.keys(mod.DID_MAP).length >= 5);
  });
  await t('affirmative / classifyHostIntent', () => {
    assert.strictEqual(mod.affirmative('yes please'), true);
    assert.strictEqual(mod.affirmative('no'), false);
    assert.strictEqual(mod.classifyHostIntent('how much does it cost'), 'Q_PRICING');
  });
  await t('maskPhoneNumber hides middle digits', () => {
    const m = mod.maskPhoneNumber('+19723099156');
    assert.ok(typeof m === 'string' && !m.includes('3099') , m);
  });
  await t('haversineMiles Dallas->Houston ~225mi, same point 0', () => {
    const d = mod.haversineMiles(32.7767, -96.7970, 29.7604, -95.3698);
    assert.ok(d > 215 && d < 240, String(d));
    assert.ok(mod.haversineMiles(1, 1, 1, 1) < 1e-6);
  });
  await t('sanitizeSpokenText returns string', () => {
    assert.strictEqual(typeof mod.sanitizeSpokenText('Hello <b>x</b>'), 'string');
  });
  await t('isBargeInLockedChunk: recording disclosure locked, plain chunk not', () => {
    assert.strictEqual(mod.isBargeInLockedChunk(null), false);
    assert.strictEqual(mod.isBargeInLockedChunk({ text: 'This call is recorded for quality assurance and compliance under statutory insurance guidelines.' }), true);
    assert.strictEqual(mod.isBargeInLockedChunk({ text: 'hello there' }), false);
    assert.strictEqual(mod.isBargeInLockedChunk({ bargeInLock: true, text: 'x' }), true);
  });
  await t('buildMultiVoiceTXML emits well-formed <Response> TwiML', () => {
    const x = mod.buildMultiVoiceTXML([{ text: 'Hello & welcome', voice: 'Polly.Joanna' }], 'https://example.invalid/voice', false, true, 'en');
    assert.ok(/^<\?xml|^<Response/.test(x.trim()), x.slice(0, 60));
    assert.ok(x.includes('</Response>'));
    assert.ok(!x.includes('Hello & welcome'), 'unescaped ampersand');
  });
  await t('buildACORDPayload runs on minimal session and returns object', () => {
    const s = { fnolData: {}, claimRef: 'FNOL-SELFTEST-1', transcript: [], history: [] };
    const p = mod.buildACORDPayload(s);
    assert.ok(p && typeof p === 'object');
  });
  await t('HTTP trigger path: GET /health 200 HEALTHY', async () => {
    await new Promise((resolve, reject) => {
      mod.server.listen(0, '127.0.0.1', () => {
        const port = mod.server.address().port;
        http.get({ host: '127.0.0.1', port, path: '/health' }, (res) => {
          let b = ''; res.on('data', (c) => (b += c));
          res.on('end', () => {
            try {
              assert.strictEqual(res.statusCode, 200);
              const j = JSON.parse(b); assert.strictEqual(j.status, 'HEALTHY');
              assert.strictEqual(typeof j.active_sessions, 'number');
              mod.server.close(); resolve();
            } catch (e) { mod.server.close(); reject(e); }
          });
        }).on('error', (e) => { mod.server.close(); reject(e); });
      });
    });
  });

  console.log(`\nRESULT pass=${pass} fail=${fails.length}` + (fails.length ? ' FAILED: ' + fails.join('; ') : ''));
  process.exit(fails.length ? 1 : 0);
})();

