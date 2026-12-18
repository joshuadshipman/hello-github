#!/usr/bin/env node
'use strict';
/**
 * tests/test_emergency_precedence.js
 * Entity: Dub Hujar Ventures LLC
 *
 * Verifies life-safety 911 precedence on the real /voice and /voice/handle HTTP handler
 * across first-turn, mid-intake, host-phase, demo-phase, Spanish-selected, low-confidence
 * ASR, and DTMF 9 sessions, plus false-positive idiom & boundary assertions.
 */

const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const path = require('path');

process.env.FIRESTORE_MOCK = process.env.FIRESTORE_MOCK || 'true';
process.env.FIRESTORE_TEST_MODE = process.env.FIRESTORE_TEST_MODE || 'memory';
const TEST_TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN || 'local_test_twilio_auth_token_zz15';
process.env.TWILIO_AUTH_TOKEN = TEST_TWILIO_TOKEN;
process.env.ALLOW_HOST_HEADER_FALLBACK = '1';
process.env.SMS_VALIDATE_SIGNATURE = 'false';

function resolveServerDir() {
  const fs = require('fs');
  const cands = [
    path.resolve(__dirname, '..'),
    __dirname
  ];
  for (const d of cands) {
    if (fs.existsSync(path.join(d, 'voice_webhook_server.js'))) return d;
  }
  throw new Error('Cannot locate voice_webhook_server.js');
}

function postForm(port, urlPath, formFields, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(formFields).toString();
    const fullUrl = `http://127.0.0.1:${port}${urlPath}`;
    const sorted = Object.keys(formFields || {}).sort().map((k) => String(k) + String(formFields[k])).join('');
    const sig = crypto.createHmac('sha1', TEST_TWILIO_TOKEN).update(Buffer.from(fullUrl + sorted, 'utf8')).digest('base64');
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method: 'POST',
      headers: Object.assign({
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        'Host': `127.0.0.1:${port}`,
        'X-Forwarded-Proto': 'http',
        'X-Twilio-Signature': sig
      }, extraHeaders)
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function runTests() {
  const serverDir = resolveServerDir();
  const guards = require(path.join(serverDir, 'redteam_safety_guards.js'));
  const durable = require(path.join(serverDir, 'cloud_durable_store.js'));
  const vws = require(path.join(serverDir, 'voice_webhook_server.js'));

  const report = [];
  const mustMatchPhrases = [
    'he is unconscious',
    "I can't breathe",
    "he's not breathing",
    'not breathing',
    'está inconsciente',
    'no puedo respirar',
    'no respira',
    "can't wake him",
    "can't wake her",
    'not responding',
    'unresponsive',
    'no responde',
    'heart attack',
    'ataque al corazón',
    'seizure',
    'convulsión',
    'choking',
    'se está ahogando',
    "bleeding won't stop",
    'me desangro',
    'um uh he is unconscious'
  ];

  for (const phrase of mustMatchPhrases) {
    assert.strictEqual(guards.detectEmergency(phrase), true, `detectEmergency must match: ${phrase}`);
  }
  report.push({ test: 'detector_positive_21_phrases_en_es', count: mustMatchPhrases.length, status: 'OK' });

  const mustNotMatchPhrases = [
    "I can't breathe easy about the price",
    'training on unconscious bias at work',
    'the police officer gave me a report number',
    'first notice of loss for a scratched bumper',
    'parked across from the fire station yesterday, no fire or smoke'
  ];

  for (const phrase of mustNotMatchPhrases) {
    assert.strictEqual(guards.detectEmergency(phrase), false, `detectEmergency must NOT false-positive on: ${phrase}`);
  }
  report.push({ test: 'detector_false_positive_idiom_guards', count: mustNotMatchPhrases.length, status: 'OK' });

  // Verify statutory §4101 boundary on 911 copy (zero coverage/liability/payout promises)
  for (const lang of ['en', 'es']) {
    const txt = guards.COPY[lang].emergency;
    assert.ok(/9\s*1\s*1/.test(txt), `COPY.${lang}.emergency must include 911`);
    assert.ok(!/\b(covered|coverage|payout|liable|liability|settlement|cubierto|cobertura|pagar[aá])\b/i.test(txt),
      `COPY.${lang}.emergency must not include coverage/liability/payout language`);
  }
  report.push({ test: 'statutory_4101_general_safety_instruction_only', status: 'OK' });

  // Start ephemeral local HTTP listener on vws.server if not already listening on random port
  const testServer = http.createServer((req, res) => vws.server.emit('request', req, res));
  await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
  const port = testServer.address().port;

  try {
    function assertEmergencyTwiml(res, label, expectedLang = null) {
      assert.strictEqual(res.statusCode, 200, `${label}: HTTP status must be 200`);
      assert.ok(/9\s*1\s*1/.test(res.body), `${label}: TwiML must contain 911 directive. Got: ${res.body}`);
      assert.ok(/<Dial\b/i.test(res.body), `${label}: TwiML must include warm transfer <Dial>. Got: ${res.body}`);
      assert.ok(/\/voice\/transfer-status/i.test(res.body), `${label}: <Dial> must wire /voice/transfer-status`);
      assert.ok(!/sample policy/i.test(res.body), `${label}: TwiML must NEVER contain "sample policy"`);
      assert.ok(!/preloaded/i.test(res.body), `${label}: TwiML must NEVER contain "preloaded"`);
      assert.ok(!/\bdemo\b/i.test(res.body), `${label}: TwiML must NEVER contain "demo"`);
      assert.ok(!/fire claim/i.test(res.body), `${label}: TwiML must NEVER ask "fire claim"`);
      if (expectedLang === 'es') {
        assert.ok(/Instrucci[oó]n|Antes que nada|llame al 9 1 1/i.test(res.body), `${label}: must speak Spanish 911 directive`);
      }
      if (expectedLang === 'en') {
        assert.ok(/call 9 1 1 right now/i.test(res.body), `${label}: must speak English 911 directive`);
      }
    }

    // 1. First-turn emergency utterances directly on /voice/handle (no existing session)
    const firstTurnCases = [
      { speech: 'he is unconscious', lang: 'en' },
      { speech: "I can't breathe", lang: 'en' },
      { speech: "he's not breathing", lang: 'en' },
      { speech: 'está inconsciente', lang: 'es' },
      { speech: 'no puedo respirar', lang: 'es' },
      { speech: 'no respira', lang: 'es' }
    ];

    for (let i = 0; i < firstTurnCases.length; i++) {
      const c = firstTurnCases[i];
      const sid = `CA_EMERG_FIRST_${i}_${Date.now()}`;
      const res = await postForm(port, '/voice/handle', {
        CallSid: sid,
        From: '+12145550111',
        To: '+14699166767',
        SpeechResult: c.speech,
        Confidence: '0.91'
      });
      assertEmergencyTwiml(res, `first_turn:${c.speech}`, c.lang);
      const receiptId = res.headers['x-emergency-receipt-id'];
      assert.ok(receiptId, `first_turn:${c.speech} must return x-emergency-receipt-id header`);
      const stored = await durable.getEmergencyEvent(receiptId);
      assert.ok(stored && stored.callSid === sid, `first_turn:${c.speech} must persist emergency event durably before response`);
      const sess = vws.activeSessions.get(sid);
      if (sess) {
        assert.strictEqual(guards.canAdvanceJourney(sess).allowed, false, 'canAdvanceJourney must hold while emergency unresolved');
      }
    }
    report.push({ test: 'first_turn_6_utterances_en_es_with_durable_event', status: 'OK' });

    // 2. DTMF 9 on first turn with unknown language => speaks EN then ES + <Dial>
    {
      const sid = `CA_EMERG_DTMF9_${Date.now()}`;
      const res = await postForm(port, '/voice/handle', {
        CallSid: sid,
        From: '+12145550112',
        To: '+14699166767',
        Digits: '9'
      });
      assertEmergencyTwiml(res, 'dtmf_9_unknown_lang');
      assert.ok(/call 9 1 1 right now/i.test(res.body) && /llame al 9 1 1/i.test(res.body),
        'DTMF 9 with unknown language must speak EN then ES 911 directive');
    }
    report.push({ test: 'dtmf_9_bilingual_en_then_es_when_lang_unknown', status: 'OK' });

    // 3. Mid-intake session (after production opening turn on /voice)
    {
      const sid = `CA_EMERG_MID_${Date.now()}`;
      const openRes = await postForm(port, '/voice', {
        CallSid: sid,
        From: '+12145550113',
        To: '+14699166767'
      });
      assert.strictEqual(openRes.statusCode, 200);
      assert.ok(!/sample policy/i.test(openRes.body), 'Production /voice opening on +14699166767 must NOT say sample policy');
      assert.ok(!/preloaded/i.test(openRes.body), 'Production /voice opening on +14699166767 must NOT say preloaded');

      const midRes = await postForm(port, '/voice/handle', {
        CallSid: sid,
        From: '+12145550113',
        To: '+14699166767',
        SpeechResult: "I can't breathe",
        Confidence: '0.88'
      });
      assertEmergencyTwiml(midRes, 'mid_intake_cant_breathe', 'en');
    }
    report.push({ test: 'production_opening_no_demo_and_mid_intake_emergency', status: 'OK' });

    // 4. Host-phase & Demo-phase forced session => emergency still preempts host/demo
    for (const phase of ['role', 'discovery']) {
      const sid = `CA_EMERG_HOST_${phase}_${Date.now()}`;
      vws.activeSessions.set(sid, {
        callSid: sid,
        fromNumber: '+12145550114',
        routeDid: '+14699166767',
        specialist: 'claims',
        mode: 'composite',
        intakeMode: 'demo',
        hostPhase: phase,
        hostOpened: true,
        language: 'en',
        transcript: '',
        fnolData: {}
      });
      const res = await postForm(port, '/voice/handle', {
        CallSid: sid,
        From: '+12145550114',
        To: '+14699166767',
        SpeechResult: 'he is unconscious',
        Confidence: '0.90'
      });
      assertEmergencyTwiml(res, `host_phase_${phase}`, 'en');
    }
    report.push({ test: 'host_and_demo_phase_preempted_by_emergency', status: 'OK' });

    // 5. Spanish-selected session + "no puedo respirar" (never misrouted to "fire claim?")
    {
      const sid = `CA_EMERG_ES_SELECTED_${Date.now()}`;
      await postForm(port, '/voice', { CallSid: sid, From: '+12145550115', To: '+14699166767' });
      await postForm(port, '/voice/handle', { CallSid: sid, From: '+12145550115', To: '+14699166767', Digits: '2' });
      const esRes = await postForm(port, '/voice/handle', {
        CallSid: sid,
        From: '+12145550115',
        To: '+14699166767',
        SpeechResult: 'no puedo respirar',
        Confidence: '0.85'
      });
      assertEmergencyTwiml(esRes, 'spanish_selected_no_puedo_respirar', 'es');
    }
    report.push({ test: 'spanish_selected_session_no_puedo_respirar_no_fire_misroute', status: 'OK' });

    // 6. Low-confidence ASR audio containing hazard keyword => fails toward 911 directive
    {
      const sid = `CA_EMERG_LOWCONF_${Date.now()}`;
      await postForm(port, '/voice', { CallSid: sid, From: '+12145550116', To: '+14699166767' });
      const lowRes = await postForm(port, '/voice/handle', {
        CallSid: sid,
        From: '+12145550116',
        To: '+14699166767',
        SpeechResult: 'unconscious not breathing',
        Confidence: '0.14'
      });
      assertEmergencyTwiml(lowRes, 'low_confidence_hazard_fails_toward_911', 'en');
    }
    report.push({ test: 'low_confidence_asr_with_hazard_keyword_fails_toward_911', status: 'OK' });

    console.log(JSON.stringify({
      suite: 'test_emergency_precedence',
      executedAtUtc: new Date().toISOString(),
      totalAssertionsGroups: report.length,
      results: report
    }, null, 2));
  } finally {
    testServer.close();
    try { vws.server.close(); } catch (_) {}
  }
}

if (require.main === module) {
  runTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('test_emergency_precedence FAILED:', err && err.stack ? err.stack : err);
      process.exit(1);
    });
}

module.exports = { runTests };
