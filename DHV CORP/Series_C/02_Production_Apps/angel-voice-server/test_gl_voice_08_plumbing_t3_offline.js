#!/usr/bin/env node
'use strict';

/**
 * test_gl_voice_08_plumbing_t3_offline.js — GL-VOICE-08 ($0 Local/Offline T3 Verification)
 * Exercises the REAL angel-voice-server HTTP webhook surface (/voice?specialist=plumbing,
 * /voice/handle, and /voice/status) on an ephemeral localhost port with real HMAC-SHA1
 * X-Twilio-Signature headers for Plumbing DID +17543342877 (origin +14699166767):
 *   - DID_MAP routing lock & spoofed query rejection
 *   - EN & ES post-call brand isolation (zero claims bleed)
 *   - Unsigned webhook rejection (HTTP 403)
 *   - Full multi-turn EN emergency burst-pipe intake + shutoff + DR-17 summary + service-ticket archival
 *   - Full multi-turn ES switch (Digits=2) + Spanish emergency intake + service-ticket archival
 *   - Mid-call DID mutation rejection
 * Zero PSTN calls, zero outbound SMS, $0 spend.
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const TARGET_DID = '+17543342877';
const ORIGIN_DID = '+14699166767';
const TEST_TOKEN = 'gl_voice_08_local_test_auth_token';
const TMP_DIR = path.join(os.tmpdir(), `gl_voice_08_t3_${process.pid}_${Date.now()}`);
fs.mkdirSync(TMP_DIR, { recursive: true });

// Snapshot any local store files touched by voice_webhook_server so offline tests stay side-effect free
const SIDE_EFFECT_PATHS = [
  path.join(__dirname, 'live_calls_store.json'),
  path.join(os.homedir(), 'data', 'voice', 'live_calls_store.json'),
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
        if (/^CA_GLVOICE08_.*\.json$/i.test(f)) {
          fs.unlinkSync(path.join(liveOutDir, f));
        }
      }
    }
  } catch (_) {}
}

process.env.TWILIO_AUTH_TOKEN = TEST_TOKEN;
process.env.TWILIO_AUTH_TOKEN_972 = '';
process.env.PUBLIC_URL = '';
process.env.ALLOW_HOST_HEADER_FALLBACK = '1';
process.env.TRANSCRIPT_DIR = TMP_DIR;
process.env.POSTCALL_SMS_ENABLED = 'false';
process.env.UAT_SIDE_EFFECTS = 'off';
process.env.NODE_ENV = 'test';
process.env.PORT = '0';

const voiceServer = require('./voice_webhook_server');
const postCallLinkSender = require('./post_call_link_sender');
const callReviewAgent = require('./call_review_agent');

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
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method: 'POST', headers, timeout: 10000 }, (res) => {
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

function listArchivedFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  walk(dir);
  return out;
}

async function runSuite() {
  const results = [];
  const record = (id, pass, detail) => {
    results.push({ id, pass, detail });
    if (!pass) throw new Error(`[FAIL ${id}] ${detail}`);
  };

  // 1. DID_MAP & resolveSpecialist checks (including spoofed query rejection)
  const rDirect = voiceServer.resolveSpecialist(TARGET_DID, { specialist: 'plumbing' });
  record(
    'T3-DID-01',
    rDirect.specialist === 'plumbing' && rDirect.purpose === 'trade_intake' && rDirect.routeDid === TARGET_DID && rDirect.demoOnly === true,
    `direct resolve=${JSON.stringify(rDirect)}`
  );

  const rSpoof = voiceServer.resolveSpecialist('7543342877', { specialist: 'claims' });
  record(
    'T3-DID-02',
    rSpoof.specialist === 'plumbing' && rSpoof.routeDid === TARGET_DID,
    `spoofed query resolve=${JSON.stringify(rSpoof)}`
  );

  // 2. Post-call brand resolution for +17543342877 (EN + ES, zero claims bleed)
  const brandEn = postCallLinkSender.resolveSpecialistBrand({ to: TARGET_DID, language: 'en' });
  const brandEs = postCallLinkSender.resolveSpecialistBrand({ to: TARGET_DID, language: 'es' });
  record(
    'T3-BRAND-01',
    brandEn.specialist === 'plumbing' && brandEn.isClaims === false && /Plumbing/i.test(brandEn.brandLabel),
    `brandEn=${brandEn.brandLabel} isClaims=${brandEn.isClaims}`
  );
  record(
    'T3-BRAND-02',
    brandEs.specialist === 'plumbing' && brandEs.isClaims === false && /Plomer[ií]a/i.test(brandEs.brandLabel),
    `brandEs=${brandEs.brandLabel} isClaims=${brandEs.isClaims}`
  );

  // Start local ephemeral server
  await new Promise((resolve) => voiceServer.server.listen(0, '127.0.0.1', resolve));
  const port = voiceServer.server.address().port;

  try {
    // 3. Unsigned webhook rejection (HTTP 403)
    const unsignedRes = await postForm(port, '/voice?specialist=plumbing', {
      CallSid: 'CA_GLVOICE08_UNSIGNED',
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID
    }, { sign: false });
    record(
      'T3-SIG-01',
      unsignedRes.status === 403 && /Invalid Twilio signature/i.test(unsignedRes.body),
      `unsigned status=${unsignedRes.status} body=${unsignedRes.body.slice(0, 80)}`
    );

    // 4. Signed EN inbound T3 flow on +17543342877 from 469 account
    const enCallSid = 'CA_GLVOICE08_EN_' + Date.now();
    const t0 = await postForm(port, '/voice?specialist=plumbing', {
      CallSid: enCallSid,
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID
    });
    const hasPlumbingGreeting = /Plumbing|plumbing|water|leak|pipe|Angel/i.test(t0.body);
    const hasAiDisclosure = /recorded|AI assistant|AI/i.test(t0.body);
    const hasNoClaimsBleed = !/auto claims|licensed adjuster|4101|FNOL|policy number/i.test(t0.body);
    const recIdx = t0.body.indexOf('<Recording');
    const sayIdx = t0.body.indexOf('<Say');
    const disclosureBeforeRec = recIdx === -1 || (sayIdx !== -1 && sayIdx < recIdx);
    record(
      'T3-EN-TURN0',
      t0.status === 200 && hasPlumbingGreeting && hasAiDisclosure && hasNoClaimsBleed && disclosureBeforeRec,
      `status=${t0.status} greeting=${hasPlumbingGreeting} disclosure=${hasAiDisclosure} noClaimsBleed=${hasNoClaimsBleed} disclosureBeforeRec=${disclosureBeforeRec} snippet="${t0.body.replace(/\s+/g, ' ').slice(0, 180)}"`
    );

    const enUtterances = [
      'My name is Marcus Rivera, I have a burst pipe flooding my kitchen, and yes this is the best number to reach me.',
      '1201 Main Street, Fort Worth, Texas 76102.',
      'Water is actively spraying under the kitchen sink and about two inches deep on the floor.',
      'Right now as soon as possible works best.',
      'Yes, please text me the photo upload link.',
      'Yes, all of those details are accurate.'
    ];
    let enLastBody = t0.body;
    let enTurns = 0;
    let enSawShutoffOrEmergency = /shut|valve|emergency|priority/i.test(t0.body);
    let enSawRef = /SVC-PLB-|PLB-/i.test(t0.body);
    for (let i = 0; i < enUtterances.length; i++) {
      const resp = await postForm(port, '/voice/handle', {
        CallSid: enCallSid,
        From: ORIGIN_DID,
        To: TARGET_DID,
        Called: TARGET_DID,
        SpeechResult: enUtterances[i],
        Confidence: '0.96'
      });
      assert.strictEqual(resp.status, 200, `EN turn ${i + 1} HTTP status`);
      enTurns += 1;
      enLastBody = resp.body;
      if (/shut[\s-]?off|valve|emergency|priority|dispatch/i.test(enLastBody)) enSawShutoffOrEmergency = true;
      if (/SVC-PLB-|PLB-|SVC-/i.test(enLastBody)) enSawRef = true;
      if (/<Hangup/i.test(enLastBody)) break;
    }
    const enSession = voiceServer.activeSessions.get(enCallSid);
    const enSessionRef = enSession && (enSession.jobRef || enSession.ref || enSession.claimRef || (enSession.ticket && enSession.ticket.jobRef) || '');
    const enTranscript = String((enSession && enSession.transcript) || '');
    const enNoClaimsBleed = !/auto claims|licensed adjuster|4101|FNOL/i.test(enLastBody);
    record(
      'T3-EN-MULTITURN',
      enTurns >= 4 && enSawShutoffOrEmergency && (enSawRef || /^SVC-/i.test(String(enSessionRef))) && enNoClaimsBleed,
      `turns=${enTurns} sawShutoffOrEmergency=${enSawShutoffOrEmergency} sawRef=${enSawRef} sessionRef=${enSessionRef} completedFullIntake=${Boolean(enSession && enSession.completedFullIntake)} lastSnippet="${enLastBody.replace(/\s+/g, ' ').slice(0, 160)}"`
    );

    // DR-17 check on EN transcript
    const enDefects = callReviewAgent.runAudit(enTranscript, { ticket: (enSession && enSession.ticket) || {} });
    const enDr17 = enDefects.some((d) => d.defect_id === 'DR-17');
    record(
      'T3-EN-DR17',
      !enDr17 && Boolean(enSession && enSession.summaryPromptSpoken) && Boolean(enSession && enSession.ticket && enSession.ticket.summaryConfirmed),
      `dr17=${enDr17} summarySpoken=${Boolean(enSession && enSession.summaryPromptSpoken)} summaryConfirmed=${Boolean(enSession && enSession.ticket && enSession.ticket.summaryConfirmed)}`
    );

    // Status callback completion -> archive EN call & clean up activeSessions
    const enStatusRes = await postForm(port, '/voice/status', {
      CallSid: enCallSid,
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID,
      CallStatus: 'completed',
      CallDuration: '92'
    });
    const enArchivedFiles = listArchivedFiles(TMP_DIR).filter((f) => f.includes(enCallSid) || fs.readFileSync(f, 'utf8').includes(enCallSid));
    record(
      'T3-EN-ARCHIVE',
      enStatusRes.status === 200 && !voiceServer.activeSessions.has(enCallSid) && enArchivedFiles.length > 0,
      `statusRes=${enStatusRes.status} sessionCleared=${!voiceServer.activeSessions.has(enCallSid)} archivedCount=${enArchivedFiles.length}`
    );

    // 5. Signed ES inbound T3 flow on +17543342877 from 469 account (explicitly testing the ES path that errored 2026-08-20)
    const esCallSid = 'CA_GLVOICE08_ES_' + Date.now();
    const es0 = await postForm(port, '/voice?specialist=plumbing', {
      CallSid: esCallSid,
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID
    });
    assert.strictEqual(es0.status, 200, 'ES turn 0 HTTP 200');
    const es1 = await postForm(port, '/voice/handle', {
      CallSid: esCallSid,
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID,
      Digits: '2'
    });
    const esSwitched = es1.status === 200 && (/Plomer[ií]a|plomer[ií]a|español|Polly\.Lupe-Neural|es-US/i.test(es1.body)) && !/auto claims|4101|FNOL/i.test(es1.body);
    record(
      'T3-ES-SWITCH',
      esSwitched,
      `status=${es1.status} esSnippet="${es1.body.replace(/\s+/g, ' ').slice(0, 180)}"`
    );

    const esUtterances = [
      'Mi nombre es Carlos Mendez, tengo una tubería rota inundando mi cocina, y sí este es el mejor número para contactarme.',
      '1201 Main Street, Fort Worth, Texas 76102.',
      'Se reventó una tubería debajo del fregadero de la cocina y hay agua saliendo por todo el piso.',
      'Hoy por la tarde lo antes posible.',
      'Sí, por favor envíeme el enlace por mensaje de texto.',
      'Sí, todos los detalles son correctos.'
    ];
    let esLastBody = es1.body;
    let esTurns = 0;
    let esAllSpanishVoice = /Polly\.Lupe-Neural|Polly\.Miguel|es-US|es-MX/i.test(es1.body);
    let esSawEmergencyOrShutoff = /llave de paso|emergencia|prioridad|agua/i.test(es1.body);
    for (let i = 0; i < esUtterances.length; i++) {
      const resp = await postForm(port, '/voice/handle', {
        CallSid: esCallSid,
        From: ORIGIN_DID,
        To: TARGET_DID,
        Called: TARGET_DID,
        SpeechResult: esUtterances[i],
        Confidence: '0.94'
      });
      assert.strictEqual(resp.status, 200, `ES turn ${i + 1} HTTP status`);
      esTurns += 1;
      esLastBody = resp.body;
      if (!/Polly\.Lupe-Neural|Polly\.Miguel|es-US|es-MX/i.test(esLastBody)) esAllSpanishVoice = false;
      if (/llave de paso|emergencia|prioridad|despacho|cierre|válvula/i.test(esLastBody)) esSawEmergencyOrShutoff = true;
      if (/<Hangup/i.test(esLastBody)) break;
    }
    const esSession = voiceServer.activeSessions.get(esCallSid);
    const esSessionRef = esSession && (esSession.jobRef || esSession.ref || esSession.claimRef || (esSession.ticket && esSession.ticket.jobRef) || '');
    const esLangLocked = Boolean(esSession && esSession.language === 'es');
    const esNoClaimsBleed = !/auto claims|licensed adjuster|4101|FNOL|reclamo de auto/i.test(esLastBody);
    record(
      'T3-ES-MULTITURN',
      esTurns >= 4 && esAllSpanishVoice && esLangLocked && esSawEmergencyOrShutoff && esNoClaimsBleed,
      `turns=${esTurns} allSpanishVoice=${esAllSpanishVoice} langLocked=${esLangLocked} sawEmergency=${esSawEmergencyOrShutoff} sessionRef=${esSessionRef} completedFullIntake=${Boolean(esSession && esSession.completedFullIntake)} lastSnippet="${esLastBody.replace(/\s+/g, ' ').slice(0, 160)}"`
    );

    // Status callback completion -> archive ES call
    const esStatusRes = await postForm(port, '/voice/status', {
      CallSid: esCallSid,
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID,
      CallStatus: 'completed',
      CallDuration: '98'
    });
    const esArchivedFiles = listArchivedFiles(TMP_DIR).filter((f) => f.includes(esCallSid) || fs.readFileSync(f, 'utf8').includes(esCallSid));
    record(
      'T3-ES-ARCHIVE',
      esStatusRes.status === 200 && !voiceServer.activeSessions.has(esCallSid) && esArchivedFiles.length > 0,
      `statusRes=${esStatusRes.status} sessionCleared=${!voiceServer.activeSessions.has(esCallSid)} archivedCount=${esArchivedFiles.length}`
    );

    // 6. DID immutability rejection on mid-call continuation
    const mutCallSid = 'CA_GLVOICE08_MUT_' + Date.now();
    const mut0 = await postForm(port, '/voice?specialist=plumbing', {
      CallSid: mutCallSid,
      From: ORIGIN_DID,
      To: TARGET_DID,
      Called: TARGET_DID
    });
    assert.strictEqual(mut0.status, 200);
    const mutRes = await postForm(port, '/voice/handle', {
      CallSid: mutCallSid,
      From: ORIGIN_DID,
      To: ORIGIN_DID,
      Called: ORIGIN_DID,
      SpeechResult: 'Hello'
    });
    record(
      'T3-DID-IMMUTABLE',
      mutRes.status === 200 && /temporarily unavailable|<Hangup/i.test(mutRes.body),
      `mutationRejected status=${mutRes.status}`
    );

    return {
      suite: 'GL-VOICE-08_PLUMBING_T3_OFFLINE',
      target_did: TARGET_DID,
      origin_did: ORIGIN_DID,
      passed: results.filter((r) => r.pass).length,
      total: results.length,
      all_pass: results.every((r) => r.pass),
      checks: results
    };
  } finally {
    await new Promise((resolve) => voiceServer.server.close(resolve));
    restoreSnapshots();
    try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch (_) {}
  }
}

module.exports = { runSuite, TARGET_DID, ORIGIN_DID };

if (require.main === module) {
  runSuite()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('FAIL:', err && err.stack ? err.stack : String(err));
      process.exit(1);
    });
}
