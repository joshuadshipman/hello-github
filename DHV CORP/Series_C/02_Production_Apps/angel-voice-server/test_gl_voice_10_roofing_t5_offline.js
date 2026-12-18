#!/usr/bin/env node
'use strict';

/**
 * test_gl_voice_10_roofing_t5_offline.js — GL-VOICE-10 ($0 Local/Offline T5 Verification)
 * Exercises the REAL angel-voice-server HTTP webhook surface (/voice?specialist=roofing
 * and /voice/handle) on an ephemeral localhost port with real HMAC-SHA1 X-Twilio-Signature
 * headers for Roofing Toll-Free DID +18444166167 (EN emergency intake + ES switch + DID lock
 * + brand isolation). Zero PSTN calls, zero outbound SMS, $0 spend.
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const TEST_TOKEN = 'gl_voice_10_local_test_auth_token';
const TMP_DIR = path.join(os.tmpdir(), `gl_voice_10_t5_${process.pid}_${Date.now()}`);
fs.mkdirSync(TMP_DIR, { recursive: true });

// Snapshot any local repo store files touched by voice_webhook_server so offline tests stay 100% side-effect free
const SIDE_EFFECT_PATHS = [
  path.join(__dirname, 'live_calls_store.json'),
  path.join(__dirname, 'data', 'partial_sessions_store.json'),
  path.resolve(__dirname, '..', '..', '..', 'data', 'second_brain', 'CLIENTS', 'Client_001_Template', 'live_outputs', 'call_summaries.md')
];
const SNAPSHOTS = SIDE_EFFECT_PATHS.map((p) => ({
  path: p,
  existed: fs.existsSync(p),
  content: fs.existsSync(p) ? fs.readFileSync(p) : null
}));
function restoreSnapshots() {
  for (const s of SNAPSHOTS) {
    try {
      if (s.existed) fs.writeFileSync(s.path, s.content);
      else if (fs.existsSync(s.path)) fs.unlinkSync(s.path);
    } catch (_) {}
  }
  const liveOutDir = path.resolve(__dirname, '..', '..', '..', 'data', 'second_brain', 'CLIENTS', 'Client_001_Template', 'live_outputs');
  try {
    if (fs.existsSync(liveOutDir)) {
      for (const f of fs.readdirSync(liveOutDir)) {
        if (/^CA_GLVOICE10_.*\.json$/i.test(f)) {
          fs.unlinkSync(path.join(liveOutDir, f));
        }
      }
    }
  } catch (_) {}
}

process.env.TWILIO_AUTH_TOKEN = TEST_TOKEN;
process.env.TWILIO_AUTH_TOKEN_972 = '';
process.env.PUBLIC_URL = '';
process.env.TRANSCRIPT_DIR = TMP_DIR;
process.env.POSTCALL_SMS_ENABLED = 'false';
process.env.PORT = '0';

const voiceServer = require('./voice_webhook_server');
const postCallLinkSender = require('./post_call_link_sender');

function signTwilio(fullUrl, params, authToken) {
  let payload = fullUrl;
  for (const key of Object.keys(params).sort()) {
    payload += key + String(params[key] == null ? '' : params[key]);
  }
  return crypto.createHmac('sha1', authToken).update(Buffer.from(payload, 'utf8')).digest('base64');
}

function postForm(port, reqPath, params, opts = {}) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(params).toString();
    const host = `127.0.0.1:${port}`;
    const fullUrl = `https://${host}${reqPath}`;
    const headers = {
      Host: host,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(body)
    };
    if (opts.sign !== false) {
      headers['X-Twilio-Signature'] = signTwilio(fullUrl, params, TEST_TOKEN);
    }
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method: 'POST', headers, timeout: 8000 }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('HTTP timeout')); });
    req.write(body);
    req.end();
  });
}

async function run() {
  const results = [];
  const record = (id, pass, detail) => {
    results.push({ id, pass, detail });
    if (!pass) throw new Error(`[FAIL ${id}] ${detail}`);
  };

  // 1. DID_MAP & resolveSpecialist checks (including spoofed query rejection)
  const rDirect = voiceServer.resolveSpecialist('+18444166167', { specialist: 'roofing' });
  record('T5-DID-01', rDirect.specialist === 'roofing' && rDirect.purpose === 'trade_intake' && rDirect.routeDid === '+18444166167',
    `direct resolve=${JSON.stringify(rDirect)}`);

  const rSpoof = voiceServer.resolveSpecialist('8444166167', { specialist: 'claims' });
  record('T5-DID-02', rSpoof.specialist === 'roofing' && rSpoof.routeDid === '+18444166167',
    `spoofed query resolve=${JSON.stringify(rSpoof)}`);

  // 2. Post-call brand resolution for +18444166167 (EN + ES, zero claims bleed)
  const brandEn = postCallLinkSender.resolveSpecialistBrand({ to: '+18444166167', language: 'en' });
  const brandEs = postCallLinkSender.resolveSpecialistBrand({ to: '+18444166167', language: 'es' });
  record('T5-BRAND-01', brandEn.specialist === 'roofing' && brandEn.isClaims === false && /Roofing/i.test(brandEn.brandLabel),
    `brandEn=${brandEn.brandLabel} isClaims=${brandEn.isClaims}`);
  record('T5-BRAND-02', brandEs.specialist === 'roofing' && brandEs.isClaims === false && /Techos/i.test(brandEs.brandLabel),
    `brandEs=${brandEs.brandLabel} isClaims=${brandEs.isClaims}`);

  // Start local ephemeral server
  await new Promise((resolve) => voiceServer.server.listen(0, '127.0.0.1', resolve));
  const port = voiceServer.server.address().port;

  try {
    // 3. Unsigned webhook rejection (HTTP 403)
    const unsignedRes = await postForm(port, '/voice?specialist=roofing', {
      CallSid: 'CA_GLVOICE10_UNSIGNED',
      From: '+14699166767',
      To: '+18444166167',
      Called: '+18444166167'
    }, { sign: false });
    record('T5-SIG-01', unsignedRes.status === 403 && /Invalid Twilio signature/i.test(unsignedRes.body),
      `unsigned status=${unsignedRes.status} body=${unsignedRes.body.slice(0, 80)}`);

    // 4. Signed EN inbound T5 flow on +18444166167
    const enCallSid = 'CA_GLVOICE10_EN_' + Date.now();
    const t0 = await postForm(port, '/voice?specialist=roofing', {
      CallSid: enCallSid,
      From: '+14699166767',
      To: '+18444166167',
      Called: '+18444166167'
    });
    const hasRoofingGreeting = /Roofing Specialist/i.test(t0.body);
    const hasAiDisclosure = /recorded|AI assistant/i.test(t0.body);
    const hasNoClaimsBleed = !/auto claims|licensed adjuster|4101|FNOL/i.test(t0.body);
    const recIdx = t0.body.indexOf('<Recording');
    const sayIdx = t0.body.indexOf('<Say');
    const disclosureBeforeRec = recIdx === -1 || (sayIdx !== -1 && sayIdx < recIdx);
    record('T5-EN-TURN0', t0.status === 200 && hasRoofingGreeting && hasAiDisclosure && hasNoClaimsBleed && disclosureBeforeRec,
      `status=${t0.status} greeting=${hasRoofingGreeting} disclosure=${hasAiDisclosure} noClaimsBleed=${hasNoClaimsBleed} disclosureBeforeRec=${disclosureBeforeRec}`);

    // Multi-turn EN active roof leak emergency
    const enUtterances = [
      'My name is Marcus Rivera, yes this is an active roof leak emergency, and yes this is the best number to reach me.',
      '412 Oak Ridge Drive, Tyler, Texas.',
      'Hail tore shingles off the back slope and water is actively dripping through the kitchen ceiling.',
      'This afternoon between 2 and 4 PM works best.',
      'Yes, please text me the photo link.',
      'Yes, all of those details are accurate.'
    ];
    let lastBody = t0.body;
    let sawRef = false;
    let sawContainmentOrPriority = false;
    for (let i = 0; i < enUtterances.length; i++) {
      const resp = await postForm(port, '/voice/handle', {
        CallSid: enCallSid,
        From: '+14699166767',
        To: '+18444166167',
        Called: '+18444166167',
        SpeechResult: enUtterances[i],
        Confidence: '0.96'
      });
      assert.strictEqual(resp.status, 200, `EN turn ${i + 1} HTTP status`);
      lastBody = resp.body;
      if (/SVC-ROF-/i.test(lastBody)) sawRef = true;
      if (/priority dispatch|container underneath|emergency/i.test(lastBody)) sawContainmentOrPriority = true;
      if (/<Hangup/i.test(lastBody)) break;
    }
    const enSession = voiceServer.activeSessions.get(enCallSid);
    const sessionRef = enSession && (enSession.jobRef || enSession.ref || enSession.claimRef || '');
    const refOk = sawRef || /^SVC-ROF-/i.test(String(sessionRef));
    record('T5-EN-MULTITURN', sawContainmentOrPriority && refOk && !/auto claims|4101|licensed adjuster/i.test(lastBody),
      `sawPriority=${sawContainmentOrPriority} sawRef=${sawRef} sessionRef=${sessionRef} lastSnippet="${lastBody.replace(/\s+/g, ' ').slice(0, 140)}"`);

    // 5. Signed ES switch flow on +18444166167
    const esCallSid = 'CA_GLVOICE10_ES_' + Date.now();
    const es0 = await postForm(port, '/voice?specialist=roofing', {
      CallSid: esCallSid,
      From: '+14699166767',
      To: '+18444166167',
      Called: '+18444166167'
    });
    assert.strictEqual(es0.status, 200);
    const es1 = await postForm(port, '/voice/handle', {
      CallSid: esCallSid,
      From: '+14699166767',
      To: '+18444166167',
      Called: '+18444166167',
      Digits: '2'
    });
    const esSwitched = es1.status === 200 && (/Especialista de Techos|español|Polly\.Lupe-Neural|es-US/i.test(es1.body));
    record('T5-ES-SWITCH', esSwitched,
      `status=${es1.status} esSnippet="${es1.body.replace(/\s+/g, ' ').slice(0, 160)}"`);

    // 6. DID mutation rejection on mid-call continuation
    const mutRes = await postForm(port, '/voice/handle', {
      CallSid: esCallSid,
      From: '+14699166767',
      To: '+14699166767',
      Called: '+14699166767',
      SpeechResult: 'Hello'
    });
    record('T5-DID-IMMUTABLE', mutRes.status === 200 && /temporarily unavailable|<Hangup/i.test(mutRes.body),
      `mutationRejected status=${mutRes.status}`);

    console.log(JSON.stringify({
      suite: 'GL-VOICE-10_ROOFING_T5_OFFLINE',
      target_did: '+18444166167',
      passed: results.filter((r) => r.pass).length,
      total: results.length,
      all_pass: results.every((r) => r.pass),
      checks: results
    }, null, 2));
  } finally {
    await new Promise((resolve) => voiceServer.server.close(resolve));
    restoreSnapshots();
    try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch (_) {}
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('FAIL:', err && err.stack ? err.stack : String(err));
    process.exit(1);
  });
