'use strict';
/**
 * server.js - angel-voice-server engine API + AxiRate™ Claims Portal Backend entry
 * Dependency-free Node http server that mounts engine_routes.js and axirate_portal_backend.js.
 *
 *   node server.js                 -> listen on PORT (default 8788)
 *   node server.js --self-test     -> spin up on an ephemeral port, hit all engine + AxiRate™ routes, exit 0/1
 */
const http = require('http');
const crypto = require('crypto');
const { createEngineRouter, buildSignature, ROUTE_LIST } = require('./engine_routes');
const { createAxiratePortalRouter, AXIRATE_ROUTE_LIST } = require('./axirate_portal_backend');
const { createSafeLogger } = require('./pii-log-scrubber');

function createServer(opts = {}) {
  const engineRouter = createEngineRouter(opts);
  const axirateRouter = createAxiratePortalRouter(opts);
  const server = http.createServer(async (req, res) => {
    try {
      if (await axirateRouter(req, res)) return;
      if (await engineRouter(req, res)) return;
      if (req.method === 'GET' && (req.url === '/health' || req.url === '/healthz')) {
        const body = JSON.stringify({
          ok: true,
          service: 'angel-voice-server',
          routes: ROUTE_LIST,
          axirateRoutes: AXIRATE_ROUTE_LIST
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(body);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'ERR_NOT_FOUND' }));
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
      }
      res.end(JSON.stringify({ ok: false, error: 'ERR_INTERNAL' }));
    }
  });
  return server;
}

// ---------------------------------------------------------------------------
async function selfTest() {
  const assert = require('assert');
  const exifEngine = require('./exif_haversine_and_pii_engine');
  const dispatchEngine = require('./dispatch_sms_checkin_and_coaching_engine');
  const secrets = {
    carrier_0005: crypto.randomBytes(16).toString('hex'),
    painter_0012: crypto.randomBytes(16).toString('hex'),
    platform: crypto.randomBytes(16).toString('hex')
  };
  const server = createServer({ tenantSecrets: secrets });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  let passed = 0;

  function call(method, reqPath, { tenant, body, headers } = {}) {
    const bodyBuf = body === undefined ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const h = Object.assign({ 'Content-Type': 'application/json', 'Content-Length': bodyBuf.length }, headers || {});
    if (tenant) {
      const ts = String(Date.now());
      h['x-tenant-id'] = tenant;
      h['x-timestamp'] = ts;
      h['x-signature'] = buildSignature(secrets[tenant], tenant, ts, method, reqPath.split('?')[0], bodyBuf);
    }
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: reqPath, headers: h }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch (_) { /* raw */ }
          resolve({ status: res.statusCode, json, text, headers: res.headers });
        });
      });
      req.on('error', reject);
      req.end(bodyBuf);
    });
  }
  function ok(name, cond) { assert.ok(cond, name); passed += 1; console.log(`  PASS ${name}`); }

  // 1. /api/claims/photo-audit (EXIF + haversine)
  const jpeg = exifEngine.buildSyntheticExifJpegBuffer({ GPSLatitude: 32.8205, GPSLongitude: -96.8352, DateTimeOriginal: '2026:10:20 14:30:00' });
  const pa = await call('POST', '/api/claims/photo-audit', { tenant: 'carrier_0005', body: { claimId: 'CLM-1', photoBase64: jpeg.toString('base64'), claimContext: { reportedLat: 32.8210, reportedLon: -96.8355, reportedLossIso: '2026-10-20T14:00:00Z' } } });
  ok('photo-audit 200 + sha256 + EXIF Make', pa.status === 200 && pa.json.audit.sha256.length === 64 && pa.json.audit.exif.Make === 'Apple' && pa.json.audit.imageFormat === 'JPEG');
  const paNoAuth = await call('POST', '/api/claims/photo-audit', { body: { photoBase64: 'AA==' } });
  ok('photo-audit rejects missing HMAC (401)', paNoAuth.status === 401 && paNoAuth.json.error === 'ERR_HMAC_HEADERS_MISSING');
  const paBadSig = await call('POST', '/api/claims/photo-audit', { body: { photoBase64: 'AA==' }, headers: { 'x-tenant-id': 'carrier_0005', 'x-timestamp': String(Date.now()), 'x-signature': 'ab'.repeat(32) } });
  ok('photo-audit rejects bad signature (401)', paBadSig.status === 401 && paNoAuth.json && paBadSig.json.error === 'ERR_HMAC_SIGNATURE_INVALID');
  const paStale = await call('POST', '/api/claims/photo-audit', { body: {}, headers: { 'x-tenant-id': 'carrier_0005', 'x-timestamp': String(Date.now() - 10 * 60 * 1000), 'x-signature': 'ab'.repeat(32) } });
  ok('photo-audit rejects stale timestamp (401)', paStale.status === 401 && paStale.json.error === 'ERR_HMAC_TIMESTAMP_WINDOW');
  const paMismatch = await call('POST', '/api/claims/photo-audit', { tenant: 'carrier_0005', body: { tenantId: 'lawfirm_0001', photoBase64: 'AA==' } });
  ok('photo-audit rejects body tenant mismatch (403)', paMismatch.status === 403 && paMismatch.json.error === 'ERR_TENANT_MISMATCH');

  // 2. /api/dispatch/1025-checkin (create + reply + cross-tenant IDOR)
  const ck = await call('POST', '/api/dispatch/1025-checkin', { tenant: 'painter_0012', body: { action: 'create', session: { lang: 'en', techName: 'Carlos M.' } } });
  ok('1025-checkin create 201 + sessionId', ck.status === 201 && typeof ck.json.session.sessionId === 'string' && ck.json.session.tenantId === 'painter_0012');
  const rp = await call('POST', '/api/dispatch/1025-checkin', { tenant: 'painter_0012', body: { action: 'reply', sessionId: ck.json.session.sessionId, replyText: '1' } });
  ok('1025-checkin reply 200', rp.status === 200 && rp.json.result && rp.json.ok === true);
  const idor = await call('POST', '/api/dispatch/1025-checkin', { tenant: 'carrier_0005', body: { action: 'reply', sessionId: ck.json.session.sessionId, replyText: '1' } });
  ok('1025-checkin cross-tenant reply blocked (403)', idor.status === 403 && idor.json.error === 'ERR_SECURITY_CROSS_TENANT_IDOR_BLOCKED');

  // 3. /coaching/:token (GET quiz, POST grade)
  const coach = dispatchEngine.createCoachingToken({ tenantId: 'carrier_0005', callSid: 'CA1122334455', repId: 'REP-42' });
  const cg = await call('GET', `/coaching/${coach.token}`);
  ok('coaching GET 200 + questions without answers', cg.status === 200 && Array.isArray(cg.json.session.questions) && cg.json.session.questions.length > 0 && cg.json.session.questions.every((q) => q.correctIndex === undefined && q.answer === undefined));
  const cp = await call('POST', `/coaching/${coach.token}`, { body: { answers: [1, 1, 1, 0, 1] } });
  ok('coaching POST graded 200 + passed + supervisor receipt', cp.status === 200 && cp.json.result.passed === true && cp.json.result.supervisorReceipt && cp.json.result.supervisorReceipt.sha256Signature.length === 64);
  const c404 = await call('GET', '/coaching/COACH-DOES-NOT-EXIST');
  ok('coaching unknown token 404', c404.status === 404);

  // 4. /api/claims/export-acord140 (XML + JSON)
  const claim = { callSid: 'CA9988776655', policyNumber: 'POL-TX-884920', lossDate: '2026-10-20', lossTime: '14:15:00', perilCode: 'COLL', insuredName: 'Maria Gonzalez & Sons', callerPhone: '+12145550199', vehicleVin: '1HGCM82633A004352', lossLocation: 'I-35 & Mockingbird Ln', city: 'Dallas', state: 'TX', postalCode: '75235', policeReportNumber: 'DPD-2026-99102' };
  const ax = await call('POST', '/api/claims/export-acord140', { tenant: 'carrier_0005', body: { claim } });
  ok('export-acord140 XML 200 + ACORD root + VIN + 4101', ax.status === 200 && /application\/xml/.test(ax.headers['content-type']) && ax.text.includes('<ACORD xmlns="http://www.acord.org/schema/PC/xml/2">') && ax.text.includes('1HGCM82633A004352') && ax.text.includes('4101'));
  const aj = await call('POST', '/api/claims/export-acord140', { tenant: 'carrier_0005', body: { claim, format: 'json' } });
  ok('export-acord140 JSON envelope + sha256', aj.status === 200 && aj.json.acord140Xml.includes('<PolicyNumber>POL-TX-884920</PolicyNumber>') && aj.json.sha256.length === 64);

  // 5. /api/fleet/health (platform sees all; tenant only itself)
  const fleet = [
    { id: 'painter_0012', vertical: 'painting' },
    { id: 'carrier_0005', vertical: 'carrier_tpa' }
  ];
  const fh = await call('POST', '/api/fleet/health', { tenant: 'platform', body: { tenants: fleet } });
  ok('fleet/health platform 200 + report + stress', fh.status === 200 && fh.json.report && typeof fh.json.report === 'object' && fh.json.stress);
  const fhSelf = await call('POST', '/api/fleet/health', { tenant: 'painter_0012', body: { tenants: fleet } });
  const fhStr = JSON.stringify(fhSelf.json);
  ok('fleet/health tenant scoped to self (no carrier data leaks)', fhSelf.status === 200 && fhStr.includes('painter_0012') && !fhStr.includes('carrier_0005'));
  const fhIdor = await call('POST', '/api/fleet/health', { tenant: 'painter_0012', body: { tenants: [fleet[1]] } });
  ok('fleet/health cross-tenant only -> 403', fhIdor.status === 403 && fhIdor.json.error === 'ERR_SECURITY_CROSS_TENANT_IDOR_BLOCKED');

  // 6. /api/owner/sms-command (authorized owner cell mutates config; stranger rejected)
  const tenantObj = { id: 'painter_0012', name: 'Prestige Exterior Painting LLC', vertical: 'painting', ownerPhones: ['+19724009912'] };
  const oc = await call('POST', '/api/owner/sms-command', { tenant: 'painter_0012', body: { fromE164: '+19724009912', bodyText: 'CREW 4', tenant: tenantObj } });
  ok('owner/sms-command CREW authorized + mutated', oc.status === 200 && oc.json.result.ok === true);
  const ocStranger = await call('POST', '/api/owner/sms-command', { tenant: 'painter_0012', body: { fromE164: '+15550000000', bodyText: 'CREW 4', tenant: tenantObj } });
  ok('owner/sms-command stranger cell rejected (403)', ocStranger.status === 403 && ocStranger.json.result.ok === false);
  const ocIdor = await call('POST', '/api/owner/sms-command', { tenant: 'carrier_0005', body: { fromE164: '+19724009912', bodyText: 'STATUS', tenant: tenantObj } });
  ok('owner/sms-command cross-tenant delta blocked (403)', ocIdor.status === 403);

  // 7. AxiRate™ & 300-Call Claims Portal Backend Routes (/api/axirate/*)
  const hz = await call('GET', '/health');
  ok('/health lists engine routes + 14 axirateRoutes', hz.status === 200 && Array.isArray(hz.json.routes) && hz.json.routes.length >= 7 && Array.isArray(hz.json.axirateRoutes) && hz.json.axirateRoutes.length === 14);

  const axSpoof = await call('GET', '/api/axirate/team-triage', { headers: { 'x-portal-role': 'team', 'x-portal-user': 'rep-andrew' } });
  ok('Anti-Spoofing: rep-andrew attempting X-Portal-Role=team is blocked (403 ERR_RBAC_ROLE_USER_MISMATCH)', axSpoof.status === 403 && axSpoof.json.error === 'ERR_RBAC_ROLE_USER_MISMATCH');

  const axStorageAudit = await call('GET', '/api/axirate/calls/FNOL-SYNTH-001/storage-audit', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('GET /api/axirate/calls/:id/storage-audit returns WORM vault & Cloud SQL audit receipt (200)', axStorageAudit.status === 200 && axStorageAudit.json.wormVaultVerified === true);

  const axAcord140 = await call('GET', '/api/axirate/calls/FNOL-SYNTH-001/acord140', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('GET /api/axirate/calls/:id/acord140 returns TX §4101 Preliminary ACORD payload + sha256 (200)', axAcord140.status === 200 && axAcord140.json.sha256Signature.length === 64 && axAcord140.json.acord140.recordType.includes('4101'));

  const axAcordVerify = await call('GET', '/api/axirate/calls/FNOL-SYNTH-001/acord140/verify', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('GET /api/axirate/calls/:id/acord140/verify detached hash check returns verified=true (Red-Team F-3.1)', axAcordVerify.status === 200 && axAcordVerify.json.verified === true && axAcordVerify.json.hash === axAcord140.json.sha256Signature);

  const idemKey = 'idem-test-' + Date.now();
  const axIdem1 = await call('POST', '/api/axirate/calls/FNOL-SYNTH-001/sms-reply', {
    headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew', 'x-idempotency-key': idemKey },
    body: { text: 'Idempotent SMS test message.', channel: 'SMS (Twilio A2P 10DLC)' }
  });
  const axIdem2 = await call('POST', '/api/axirate/calls/FNOL-SYNTH-001/sms-reply', {
    headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew', 'x-idempotency-key': idemKey },
    body: { text: 'Idempotent SMS test message.', channel: 'SMS (Twilio A2P 10DLC)' }
  });
  ok('POST /api/axirate/calls/:id/sms-reply enforces X-Idempotency-Key deduplication (Red-Team F-1.1)', axIdem1.status === 201 && axIdem2.status === 201 && axIdem2.json.idempotentReplay === true && axIdem1.json.message.id === axIdem2.json.message.id);

  const axHealth = await call('GET', '/api/axirate/health', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('/api/axirate/health 200 + 300 calls connected', axHealth.status === 200 && axHealth.json.ok === true && axHealth.json.totalCallsConnected === 300);

  const axCallsRep = await call('GET', '/api/axirate/calls?scope=ALL&pageSize=10', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('/api/axirate/calls returns 300 total matching calls', axCallsRep.status === 200 && axCallsRep.json.totalMatchingCalls === 300 && axCallsRep.json.calls.length === 10);
  const myCallInList = axCallsRep.json.calls.find((c) => c.repId === 'rep-andrew');
  const coworkerCallInList = axCallsRep.json.calls.find((c) => c.repId !== 'rep-andrew' && c.repId !== 'rep-angel');
  ok('Server-Side RBAC: Level 1 Rep sees own QA score but Co-Worker QA score is NULL/REDACTED on server',
    myCallInList && typeof myCallInList.qaScore === 'number' &&
    coworkerCallInList && coworkerCallInList.qaScore === null && coworkerCallInList.qaRedacted === true && coworkerCallInList.coachingNote === null);

  const axCallCoworkerRep = await call('GET', `/api/axirate/calls/${coworkerCallInList.callId}`, { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('GET /api/axirate/calls/:id redacts Co-Worker QA & Coaching for Level 1 Rep while keeping summaryABCD & smsThread',
    axCallCoworkerRep.status === 200 && axCallCoworkerRep.json.call.qaScore === null && axCallCoworkerRep.json.call.qaRedacted === true && axCallCoworkerRep.json.call.summaryABCD && Array.isArray(axCallCoworkerRep.json.call.smsThread));

  const axCallCoworkerTeam = await call('GET', `/api/axirate/calls/${coworkerCallInList.callId}`, { headers: { 'x-portal-role': 'team', 'x-portal-user': 'supv-sarah' } });
  ok('GET /api/axirate/calls/:id unlocks Co-Worker QA & Coaching for Level 2 Team Leader',
    axCallCoworkerTeam.status === 200 && typeof axCallCoworkerTeam.json.call.qaScore === 'number' && axCallCoworkerTeam.json.call.qaRedacted === false);

  const axTeamForbidden = await call('GET', '/api/axirate/team-triage', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('GET /api/axirate/team-triage blocks Level 1 Rep (403)', axTeamForbidden.status === 403 && axTeamForbidden.json.error === 'ERR_RBAC_SUPERVISOR_REQUIRED');

  const axTeamOk = await call('GET', '/api/axirate/team-triage', { headers: { 'x-portal-role': 'team', 'x-portal-user': 'supv-sarah' } });
  ok('GET /api/axirate/team-triage allows Level 2 Team Leader (200)', axTeamOk.status === 200 && axTeamOk.json.totalBookCalls === 300 && Array.isArray(axTeamOk.json.repRollup));

  const axExecOk = await call('GET', '/api/axirate/executive-rollup', { headers: { 'x-portal-role': 'manager', 'x-portal-user': 'mgr-shipman' } });
  ok('GET /api/axirate/executive-rollup allows Level 3 Manager (200)', axExecOk.status === 200 && axExecOk.json.totalCallsAudited === 300 && typeof axExecOk.json.perilGroupBreakdown === 'object');

  const axRepWs = await call('GET', '/api/axirate/rep-workspace', { headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' } });
  ok('GET /api/axirate/rep-workspace returns Rep personal scores & redacted co-worker assist queue (200)', axRepWs.status === 200 && axRepWs.json.ok === true && Array.isArray(axRepWs.json.unreadCoworkerCallbacks));

  const axSmsReply = await call('POST', '/api/axirate/calls/FNOL-SYNTH-001/sms-reply', {
    headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' },
    body: { text: 'Confirming 5 EXIF crash photos received and tow truck dispatched.', channel: 'SMS (Twilio A2P 10DLC)' }
  });
  ok('POST /api/axirate/calls/:id/sms-reply persists outbound SMS + storageReceipt',
    axSmsReply.status === 201 && axSmsReply.json.ok === true && axSmsReply.json.storageReceipt.table === 'claim_communications_log');

  const axCoachingSave = await call('POST', '/api/axirate/calls/FNOL-SYNTH-001/coaching', {
    headers: { 'x-portal-role': 'team', 'x-portal-user': 'supv-sarah' },
    body: { coachingNote: 'Calibrated by Team Leader Sarah Jenkins: 5/5 EXIF photos verified on first call.' }
  });
  ok('POST /api/axirate/calls/:id/coaching persists Supervisor QA calibration',
    axCoachingSave.status === 200 && axCoachingSave.json.ok === true && axCoachingSave.json.calibration.sha256Receipt.length === 64);

  const axEscalate = await call('POST', '/api/axirate/calls/FNOL-SYNTH-001/escalate', {
    headers: { 'x-portal-role': 'rep', 'x-portal-user': 'rep-andrew' },
    body: { targetQueue: 'TX_4101_LICENSED_BI_TOTAL_LOSS_ADJUSTER' }
  });
  ok('POST /api/axirate/calls/:id/escalate persists TX §4101 Preliminary escalation',
    axEscalate.status === 201 && axEscalate.json.ok === true && axEscalate.json.escalation.recordType.includes('4101'));

  const axRbacGet = await call('GET', '/api/axirate/rbac-policy', { headers: { 'x-portal-role': 'admin', 'x-portal-user': 'admin-carrier' } });
  ok('GET /api/axirate/rbac-policy returns RBAC matrix (200)', axRbacGet.status === 200 && axRbacGet.json.rbacPolicy.peerQaScorePrivacy === 'HARD_LOCKED_SELF_AND_SUPERVISORS_ONLY');

  const axRbacImmutable = await call('POST', '/api/axirate/rbac-policy', {
    headers: { 'x-portal-role': 'admin', 'x-portal-user': 'admin-carrier' },
    body: { peerQaScorePrivacy: 'UNLOCK_FOR_ALL_PEERS' }
  });
  ok('POST /api/axirate/rbac-policy blocks unlocking Peer QA scores to peers (400 HR/QA Law)',
    axRbacImmutable.status === 400 && axRbacImmutable.json.error === 'ERR_HR_QA_LAW_PEER_SCORES_IMMUTABLE');

  const nf = await call('GET', '/nope');
  ok('unknown route 404', nf.status === 404);

  await new Promise((r) => server.close(r));
  console.log(`SELF-TEST PASS: ${passed}/${passed} assertions, 9 engine routes + 11 AxiRate portal backend routes verified over HTTP on 127.0.0.1:${port}`);
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    selfTest().then(() => process.exit(0)).catch((err) => { console.error('SELF-TEST FAIL:', err && err.stack || err); process.exit(1); });
  } else {
    const port = Number(process.env.PORT || 8788);
    const rawLog = (ev, data) => console.log(JSON.stringify({ ts: new Date().toISOString(), ev, ...data }));
    const server = createServer({ log: createSafeLogger(rawLog) });
    server.listen(port, () => console.log(`angel-voice-server + axirate-portal-backend listening on :${port}`));
  }
}

module.exports = { createServer, selfTest };
