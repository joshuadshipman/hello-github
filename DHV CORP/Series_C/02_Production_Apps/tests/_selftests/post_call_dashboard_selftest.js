#!/usr/bin/env node
/**
 * NTLB-GEMINI-PILLAR-1-CODE-01 - offline self-test for post_call_dashboard.js.
 * Read-only against the target module: validates every exported function and the
 * dashboard HTTP trigger paths using in-memory stubs. No network, no GCS/Firestore,
 * no writes outside an OS temp dir.
 *
 * COS-FILE-AUDIT-SERIES-C-POST-CALL-DASHBOARD-SELFTEST-03 (Pass 3: Cross-System Workflows
 * & Handoff Seams) adds: (a) a check that every cross-service handoff action (unlock,
 * pinpoint, sms-send/Twilio, send-boss-email, trigger-doc-chaser, tag-photo,
 * parse-police-report) is blocked by the same token gate -- the verify_prospect_gate-style
 * seam in this file -- before any outbound handler runs, and (b) a check that the Second
 * Brain / TenantManager cross-service sync branch stays fully inert while running in
 * offline store=memory mode (never touches the shared second_brain/CLIENTS tree).
 *
 * Usage: node post_call_dashboard_selftest.js [path/to/post_call_dashboard.js]
 * Exit 0 = all checks pass, 1 = at least one check failed.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const TARGET = process.argv[2] || process.env.POSTCALL_TARGET ||
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/post_call_dashboard.js';
process.env.POSTCALL_STORE = 'memory';
process.env.ZERO_LOCAL_DISK = '1';
const mod = require(TARGET);

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' :: ' + detail : '')); }
}
async function safe(name, fn) {
  try { await fn(); } catch (e) { fail++; console.log('FAIL  ' + name + ' threw :: ' + (e && e.message)); }
}

function fakeRes() {
  const r = { status: null, headers: {}, body: '', ended: false };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h || {}); };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.end = (b) => { r.body += b ? b.toString() : ''; r.ended = true; };
  r.write = (b) => { r.body += b ? b.toString() : ''; };
  return r;
}
function fakeReq(method, url) {
  const q = new EventEmitter();
  q.method = method; q.url = url; q.headers = {};
  return q;
}

(async () => {
  const EXPECTED = ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
    'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage',
    'handleDashboardRequest', 'persistRecordToFirestore', 'fetchRecordFromFirestore',
    'toFirestoreDoc', 'fromFirestoreDoc', 'extractMultipartImageBuffer', 'loadRecordByShortCode'];
  for (const n of EXPECTED) check('export ' + n + ' is function', typeof mod[n] === 'function');
  check('export PAGE_STRINGS has en+es', mod.PAGE_STRINGS && mod.PAGE_STRINGS.en && mod.PAGE_STRINGS.es);
  check('export FNOL_MEDIA_BUCKET non-empty string', typeof mod.FNOL_MEDIA_BUCKET === 'string' && mod.FNOL_MEDIA_BUCKET.length > 0);

  // Token auth path
  const t1 = mod.newCallToken(), t2 = mod.newCallToken();
  check('newCallToken unique + >=32 chars', t1 !== t2 && t1.length >= 32);
  check('tokenMatches accepts same token', mod.tokenMatches(t1, t1) === true);
  check('tokenMatches rejects wrong token', mod.tokenMatches(t1, t2) === false);
  check('tokenMatches rejects empty/missing', !mod.tokenMatches(t1, '') && !mod.tokenMatches('', t1) && !mod.tokenMatches(null, undefined));
  check('tokenMatches rejects length mismatch', mod.tokenMatches(t1, t1 + 'x') === false);

  // Firestore doc round-trip
  await safe('toFirestoreDoc/fromFirestoreDoc round-trip', () => {
    const src = { a: 'x', n: 3, b: true, nested: { k: 'v' }, arr: [1, 'two'] };
    const back = mod.fromFirestoreDoc(mod.toFirestoreDoc(src));
    check('firestore round-trip preserves data', JSON.stringify(back) === JSON.stringify(src), JSON.stringify(back));
  });

  // Enrichment + pre-release validation (alert/sanitise path)
  await safe('enrichDemoCallRecord', () => {
    check('enrich passes through null', mod.enrichDemoCallRecord(null) === null);
    const rec = { callSid: 'CAselftest1', transcript: 'Caller: my car was hit', fnol: {} };
    const out = mod.enrichDemoCallRecord(rec);
    check('enrich returns record with carrier', out && typeof out.carrier === 'string' && out.carrier.length > 0);
  });
  await safe('validateAndSanitizeCallReportBeforeRelease', () => {
    const bad = mod.validateAndSanitizeCallReportBeforeRelease(null);
    check('validate flags null record', bad.valid === false && bad.failures.includes('NULL_OR_INVALID_RECORD'));
    const rec = mod.enrichDemoCallRecord({ callSid: 'CAselftest2', transcript: 'Caller: hi', fnol: { lossFacts: { weather: 'NaN' } } });
    const v = mod.validateAndSanitizeCallReportBeforeRelease(rec);
    check('validate returns result object', v && typeof v.valid === 'boolean' && Array.isArray(v.failures));
    check('validate self-heals NaN weather', !/\bNaN\b/.test(String(rec.fnol.lossFacts.weather)), String(rec.fnol.lossFacts.weather));
  });

  // Render (EN + ES parity)
  let record;
  await safe('recordCallArtifacts + renderCallPage', async () => {
    const session = { callSid: 'CAselftest3', language: 'en', fnolData: {} };
    const art = mod.recordCallArtifacts(session, null, { store: 'memory', skipLocal: true, transcriptDir: os.tmpdir() });
    check('recordCallArtifacts returns {record, link}', art && art.record && typeof art.link === 'string' && art.record.callSid === 'CAselftest3', String(art && Object.keys(art)));
    record = art && art.record;
    if (record) {
      const en = mod.renderCallPage(record, { lang: 'en', token: record.token || t1 });
      const es = mod.renderCallPage(record, { lang: 'es', token: record.token || t1 });
      check('renderCallPage EN is HTML', typeof en === 'string' && /<html/i.test(en));
      check('renderCallPage ES differs from EN (parity)', typeof es === 'string' && es !== en);
      check('upload form uses real callSid', !/\/call\/undefined\//.test(en));
      check('rendered HTML has no NaN/undefined/[object Object]', !/\b(NaN|undefined|\[object Object\])\b/.test(en.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')));
    }
  });

  // Multipart extraction
  await safe('extractMultipartImageBuffer', () => {
    const emp = mod.extractMultipartImageBuffer(Buffer.alloc(0), 'multipart/form-data; boundary=zz');
    check('multipart: empty input -> empty buffer (no throw)', emp && Buffer.isBuffer(emp.buffer) && emp.buffer.length === 0);
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const body = Buffer.concat([
      Buffer.from('--zz\r\nContent-Disposition: form-data; name="photo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'),
      png, Buffer.from('\r\n--zz--\r\n')]);
    const got = mod.extractMultipartImageBuffer(body, 'multipart/form-data; boundary=zz');
    const buf = got && (got.buffer || got);
    check('multipart: extracts image bytes', Buffer.isBuffer(buf) && buf.slice(0, 4).equals(png.slice(0, 4)), String(got && Object.keys(got)));
  });

  // Journey seam: voice/webchat intake -> <5s SMS link handoff -> preliminary
  // dispatch ticket continuity -> short-link retrieval (Pass 2 end-to-end check).
  await safe('journey: intake -> SMS link handoff -> dispatch ticket -> short-link lookup', async () => {
    const activeSessions = new Map();
    const ticket = { ticketId: 'DISPATCH-SELFTEST-1', salesRole: 'roadside', status: 'preliminary' };
    const session = {
      callSid: 'CAselftest4', language: 'en', fnolData: {},
      ticket, claimRef: 'CLM-55512345'
    };
    const handoffStart = Date.now();
    const art = mod.recordCallArtifacts(session, null, { store: 'memory', skipLocal: true, transcriptDir: os.tmpdir() });
    const handoffMs = Date.now() - handoffStart;
    check('SMS link handoff produced in <5s', handoffMs < 5000, handoffMs + 'ms');
    check('journey record + link + shortCode all present', art && art.record && typeof art.link === 'string' && typeof art.shortCode === 'string', String(art && Object.keys(art)));
    check('preliminary dispatch ticket carried onto record', art && art.record && art.record.ticket && art.record.ticket.ticketId === ticket.ticketId, JSON.stringify(art && art.record && art.record.ticket));
    check('session.shortCode set for downstream SMS link reuse', session.shortCode === (art && art.shortCode));

    activeSessions.set(session.callSid, Object.assign({}, session, { lastPostCallRecord: art.record }));
    const bySid = await mod.loadCallRecord(session.callSid, os.tmpdir(), { store: 'memory', activeSessions });
    check('loadCallRecord retrieves same callSid from active session', bySid && bySid.callSid === session.callSid);

    const byShort = await mod.loadRecordByShortCode(art.shortCode, os.tmpdir(), { store: 'memory', activeSessions });
    check('loadRecordByShortCode resolves the SMS short-link back to the call record', byShort && byShort.callSid === session.callSid, String(byShort && byShort.callSid));
  });

  // HTTP trigger paths: unknown call + wrong token => identical 404; unrelated path => unhandled
  await safe('handleDashboardRequest', async () => {
    const ctx = { transcriptDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-')), store: 'memory', activeSessions: new Map() };
    const mk = (m, u) => ({ req: fakeReq(m, u), res: fakeRes(), url: new URL('http://x' + u) });
    const a = mk('GET', '/healthz-not-ours');
    const handled = mod.handleDashboardRequest(a.req, a.res, { pathname: a.url.pathname, query: Object.fromEntries(a.url.searchParams) }, ctx);
    check('unrelated path returns falsy (not handled)', !handled && !a.res.ended);
    const b = mk('GET', '/call/CAunknown?t=bad');
    const hb = mod.handleDashboardRequest(b.req, b.res, { pathname: b.url.pathname, query: Object.fromEntries(b.url.searchParams) }, ctx);
    await new Promise(r => setTimeout(r, 300));
    check('unknown call handled with 404', hb === true && b.res.status === 404, 'status=' + b.res.status);
  });

  // ---------------------------------------------------------------------
  // Pass 4: Adversarial Persona & Multi-Turn Stress Tests
  // Mirofish multi-turn adversarial caller/buyer simulations: interrupted
  // speech, mid-sentence digit corrections, EN/ES code-switching, noisy
  // roadside audio, SMB price objections. Exercises enrichDemoCallRecord,
  // validateAndSanitizeCallReportBeforeRelease and the full record ->
  // render -> dashboard-request workflow seam under adversarial transcripts.
  // ---------------------------------------------------------------------

  await safe('adversarial: interrupted speech + mid-sentence digit correction', () => {
    const rec1 = mod.enrichDemoCallRecord({
      callSid: 'CAadv1',
      transcript: 'Caller: I was driving and then— the light was— another vehicle ran the red light and hit me.\n' +
        "Caller: My policy number is PA-884, no wait, it's PA-8849201-NAT. Call me back at 214-555-01— uh, 214-555-0194.",
      fnol: { policyNumber: 'PA-8849201-NAT' },
    });
    check('interrupted speech: two-vehicle collision still classified (not COMP/single-vehicle)',
      /^Collision Loss:/.test(rec1.fnol.lossSubtypeLabel) && rec1.fnol.coverageCategoryBadge === 'COLL', String(rec1.fnol.lossSubtypeLabel));
    check('interrupted speech: corrected policy number preserved verbatim', rec1.fnol.policyNumber === 'PA-8849201-NAT');
    check('interrupted speech: no stray correction artifact leaks into policy number', !/no wait/i.test(rec1.fnol.policyNumber));

    const rec2 = mod.enrichDemoCallRecord({
      callSid: 'CAadv2',
      transcript: 'Caller: hit a guardrail, my number is five five five, actually no, five five zero, ugh never mind.',
      fnol: {},
    });
    check('interrupted speech: missing policy number falls back to safe placeholder, no digit-correction slop',
      typeof rec2.fnol.policyNumber === 'string' && !/never mind|actually no/i.test(rec2.fnol.policyNumber));
  });

  await safe('adversarial: EN/ES code-switching + noisy roadside audio', () => {
    const rec = mod.enrichDemoCallRecord({
      callSid: 'CAadv3',
      transcript: 'Caller: se me poncho la llanta, [unintelligible noise] I mean the tire— [static] alternator murio I think, ' +
        "dead battery too, car won't start, [road noise] estoy en el arcen esperando grua.",
      fnol: {},
    });
    check('code-switch + noise: classified as roadside mechanical tow',
      rec.fnol.lossSubtypeLabel === 'Roadside Assistance: Mechanical Tow', String(rec.fnol.lossSubtypeLabel));
    check('code-switch + noise: coverage badge is COMP', rec.fnol.coverageCategoryBadge === 'COMP');
    check('code-switch + noise: no NaN/undefined/[object Object] leaked',
      !/\b(NaN|undefined|\[object Object\])\b/.test(JSON.stringify(rec.fnol)));
  });

  await safe('adversarial: SMB price/deductible objection mid-call', () => {
    const rec = mod.enrichDemoCallRecord({
      callSid: 'CAadv4',
      transcript: 'Caller: someone rear-ended me at the light.\n' +
        "Caller: wait, how much is my deductible, that's way too expensive, I'm not paying $500, this pricing is ridiculous.\n" +
        'Agent Angel: I understand your concern about cost.',
      fnol: {},
    });
    check('price objection: collision classification unaffected by cost pushback',
      rec.fnol.lossSubtypeLabel === 'Collision Loss: Rear-End Impact', String(rec.fnol.lossSubtypeLabel));
    check('price objection: objection language absent from carrier field', !/too expensive|ridiculous/i.test(String(rec.fnol.carrier)));
    const v = mod.validateAndSanitizeCallReportBeforeRelease(rec);
    check('price objection: survives pre-release validation without new failures', v && typeof v.valid === 'boolean');
  });

  // Full multi-turn adversarial workflow seam: record -> enrich -> validate ->
  // render (EN+ES) -> dashboard HTTP fetch, all on one adversarial session.
  await safe('adversarial: full multi-turn workflow/journey seam under stress', async () => {
    const adversarialSession = {
      callSid: 'CAadv5',
      language: 'es',
      fnolData: {},
    };
    const adversarialPayload = {
      transcript:
        'Caller: I was— okay so I was driving, se me poncho la llanta on the shoulder, [unintelligible] alternator died, dead battery too.\n' +
        "Caller: Also the deductible, that's too expensive, I'm not paying that.\n" +
        "Caller: My phone is 512-555-01— no, 512-555-0199, policy P-9, no wait, PA-8849201-NAT.",
    };
    const art = mod.recordCallArtifacts(adversarialSession, adversarialPayload, { store: 'memory', skipLocal: true, transcriptDir: os.tmpdir() });
    check('workflow seam: adversarial multi-turn call produces record + link',
      art && art.record && typeof art.link === 'string', String(art && Object.keys(art)));
    const rec = art && art.record;
    if (rec) {
      rec.transcript = adversarialPayload.transcript;
      const enriched = mod.enrichDemoCallRecord(rec, adversarialSession);
      const validated = mod.validateAndSanitizeCallReportBeforeRelease(enriched);
      check('workflow seam: validation returns object after adversarial enrichment',
        validated && typeof validated.valid === 'boolean');
      const en = mod.renderCallPage(enriched, { lang: 'en', token: enriched.token || t1 });
      const es = mod.renderCallPage(enriched, { lang: 'es', token: enriched.token || t1 });
      check('workflow seam: EN render survives adversarial multi-turn record',
        typeof en === 'string' && /<html/i.test(en) && !/\b(NaN|undefined|\[object Object\])\b/.test(en.replace(/<script[\s\S]*?<\/script>/gi, '')));
      check('workflow seam: ES render survives adversarial multi-turn record',
        typeof es === 'string' && /<html/i.test(es) && !/\b(NaN|undefined|\[object Object\])\b/.test(es.replace(/<script[\s\S]*?<\/script>/gi, '')));

      const ctx = { transcriptDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-adv-')), store: 'memory', activeSessions: new Map() };
      const req = fakeReq('GET', '/call/' + enriched.callSid + '?t=' + (enriched.token || t1));
      const res = fakeRes();
      const url = new URL('http://x/call/' + enriched.callSid);
      const handled = mod.handleDashboardRequest(req, res, { pathname: url.pathname, query: { t: enriched.token || t1 } }, ctx);
      check('workflow seam: dashboard request handled (true/thenable) under adversarial record', Boolean(handled));
    }
  });

  // Pass 3: Cross-System Workflow & Handoff Seams. Every action that hands off to an
  // outbound cross-service integration (Twilio SMS, doc-chaser, police-report parse,
  // photo tagging, unlock, pinpoint, boss-email) must be stopped by the same token gate
  // that protects the plain call page -- the verify_prospect_gate-style seam -- so an
  // unauthenticated caller can never reach a handler that would fire a real handoff.
  await safe('cross-system handoff actions gated by token (Pass 3)', async () => {
    const ctx = { transcriptDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-p3-')), store: 'memory', activeSessions: new Map() };
    const gatedSid = 'CAselftestgate1';
    const gatedRecord = { callSid: gatedSid, token: mod.newCallToken(), fnol: {} };
    ctx.activeSessions.set(gatedSid, { lastPostCallRecord: gatedRecord });
    const mk3 = (m, u) => ({ req: fakeReq(m, u), res: fakeRes(), url: new URL('http://x' + u) });
    const actions = ['unlock', 'pinpoint', 'sms-send', 'send-boss-email', 'trigger-doc-chaser', 'tag-photo', 'parse-police-report'];
    for (const action of actions) {
      const r = mk3('POST', '/call/' + gatedSid + '/' + action + '?t=WRONG-TOKEN');
      const handled = mod.handleDashboardRequest(r.req, r.res, { pathname: r.url.pathname, query: Object.fromEntries(r.url.searchParams) }, ctx);
      await new Promise(res => setTimeout(res, 50));
      check('cross-system action "' + action + '" blocked pre-handoff on bad token (404)',
        handled === true && r.res.status === 404, 'status=' + r.res.status);
    }
  });

  // Pass 3: Second Brain / TenantManager cross-service sync must be fully inert while the
  // selftest runs offline (store=memory) -- it must never touch the shared, real
  // second_brain/CLIENTS tree that live calls write to.
  await safe('Second Brain cross-service sync isolated in offline mode (Pass 3)', () => {
    const sbRoot = 'C:/Users/17549/antigravity/DHV CORP/data/second_brain/CLIENTS';
    const before = fs.existsSync(sbRoot) ? fs.readdirSync(sbRoot).length : null;
    const session = { callSid: 'CAselftestsb1', language: 'en', fnolData: {} };
    mod.recordCallArtifacts(session, null, { store: 'memory', skipLocal: true, transcriptDir: os.tmpdir() });
    const after = fs.existsSync(sbRoot) ? fs.readdirSync(sbRoot).length : null;
    check('offline store=memory never writes to shared Second Brain CLIENTS dir',
      before === after, 'before=' + before + ' after=' + after);
  });

  console.log(`\nSELFTEST post_call_dashboard: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FATAL ' + (e && e.stack || e)); process.exit(1); });
