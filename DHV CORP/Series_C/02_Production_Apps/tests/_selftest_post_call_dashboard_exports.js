#!/usr/bin/env node
/**
 * NTLB-GEMINI-PILLAR-1-CODE-01 - export/route validation for post_call_dashboard.js
 * Offline (no network, no spend): exercises every exported function that can be
 * driven without GCS/Firestore. Exits 0 only when every check passes.
 * Usage: node _selftest_post_call_dashboard_exports.js
 * Sibling-module resolution: this dir, else DHV_APP_DIR env (read-only require).
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { EventEmitter } = require('events');

function resolveAppDir() {
  const cands = [__dirname, process.env.DHV_APP_DIR, 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps'].filter(Boolean);
  for (const d of cands) if (fs.existsSync(path.join(d, 'mirofish_demo_analyzer.js'))) return d;
  return __dirname;
}
const appDir = resolveAppDir();
// Sibling engines are untracked on some lane branches: always test THIS dir's post_call_dashboard.js,
// resolving only its missing relative requires against appDir (read-only).
const Module = require('module');
const origResolve = Module._resolveFilename;
if (appDir !== __dirname) {
  Module._resolveFilename = function (request, parent, ...rest) {
    try { return origResolve.call(this, request, parent, ...rest); } catch (e) {
      if (request.startsWith('.') && parent && parent.filename && path.dirname(parent.filename) === __dirname) {
        return origResolve.call(this, path.resolve(appDir, request), parent, ...rest);
      }
      throw e;
    }
  };
}
const pcd = require(path.join(__dirname, 'post_call_dashboard.js'));

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}

function fakeRes() {
  const r = { status: null, headers: {}, body: '' };
  r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; };
  r.end = (b) => { r.body = b ? String(b) : ''; r.done = true; };
  return r;
}
function fakeReq(method, url) { const q = new EventEmitter(); q.method = method; q.url = url; q.headers = {}; return q; }
function call(method, pathname, query, ctx) {
  const res = fakeRes();
  const handled = pcd.handleDashboardRequest(fakeReq(method, pathname), res, { pathname, query: query || {} }, ctx);
  return new Promise((resolve) => {
    const t0 = Date.now();
    (function wait() { if (res.done || Date.now() - t0 > 4000) return resolve({ handled, res }); setTimeout(wait, 20); })();
  });
}

(async () => {
  // 1. export surface
  const expected = ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
    'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage', 'handleDashboardRequest',
    'PAGE_STRINGS', 'FNOL_MEDIA_BUCKET', 'persistRecordToFirestore', 'fetchRecordFromFirestore', 'toFirestoreDoc',
    'fromFirestoreDoc', 'extractMultipartImageBuffer', 'loadRecordByShortCode'];
  for (const k of expected) check('export ' + k + ' present', pcd[k] !== undefined && pcd[k] !== null);

  // 2. token primitives
  const t1 = pcd.newCallToken(), t2 = pcd.newCallToken();
  check('newCallToken unguessable (>=32 chars, base64url, unique)', t1.length >= 32 && /^[A-Za-z0-9_-]+$/.test(t1) && t1 !== t2);
  check('tokenMatches true on equal', pcd.tokenMatches(t1, t1) === true);
  check('tokenMatches false on different/empty/missing/length-mismatch',
    !pcd.tokenMatches(t1, t2) && !pcd.tokenMatches(t1, '') && !pcd.tokenMatches('', t1) && !pcd.tokenMatches(null, null) && !pcd.tokenMatches(t1, t1 + 'x'));

  // 3. Firestore (de)serialization round trip
  const sample = { callSid: 'CAtest123456', n: 3, flag: true, s: 'hola', nested: { a: 1, arr: ['x', 2] }, nil: null };
  const doc = pcd.toFirestoreDoc(sample);
  const back = pcd.fromFirestoreDoc(doc);
  check('toFirestoreDoc emits {fields}', doc && doc.fields && doc.fields.callSid);
  check('Firestore round trip preserves values', back && back.callSid === sample.callSid && back.n === 3 && back.flag === true && back.nested && back.nested.a === 1 && Array.isArray(back.nested.arr), JSON.stringify(back));
  check('fromFirestoreDoc(null/no fields) -> null', pcd.fromFirestoreDoc(null) === null && pcd.fromFirestoreDoc({}) === null);

  // 4. loadCallRecord guards (no network paths hit)
  check('loadCallRecord rejects invalid SID', (await pcd.loadCallRecord('../etc/passwd', os.tmpdir())) === null && (await pcd.loadCallRecord('', os.tmpdir())) === null);
  const live = { callSid: 'CALIVE0001', token: t1, language: 'en', fnol: {}, transcript: [] };
  const sessions = new Map([['CALIVE0001', { lastPostCallRecord: live }]]);
  check('loadCallRecord serves active session record', (await pcd.loadCallRecord('CALIVE0001', os.tmpdir(), { activeSessions: sessions })) === live);
  check('loadRecordByShortCode empty -> null', (await pcd.loadRecordByShortCode('', os.tmpdir())) === null);

  // 5. multipart extraction
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const boundary = 'XBOUND';
  const raw = Buffer.concat([Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="photo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--' + boundary + '--\r\n')]);
  let ex = null, exErr = null;
  try { ex = pcd.extractMultipartImageBuffer(raw, 'multipart/form-data; boundary=' + boundary); } catch (e) { exErr = e; }
  check('extractMultipartImageBuffer strips multipart framing to raw image bytes', !exErr && ex && Buffer.isBuffer(ex.buffer) && ex.buffer.equals(png) && ex.contentType === 'image/png' && ex.filename === 'a.png', exErr ? exErr.message : JSON.stringify(ex && { ct: ex.contentType, fn: ex.filename, len: ex.buffer && ex.buffer.length }));
  let exBad = null, exBadErr = null;
  try { exBad = pcd.extractMultipartImageBuffer(Buffer.from('nonsense'), ''); } catch (e) { exBadErr = e; }
  check('extractMultipartImageBuffer: non-multipart bytes pass through unchanged', !exBadErr && exBad && exBad.buffer.toString() === 'nonsense');
  let exEmpty = null; try { exEmpty = pcd.extractMultipartImageBuffer(Buffer.alloc(0)); } catch (e) { exEmpty = 'THROW'; }
  check('extractMultipartImageBuffer: empty/non-buffer input does not throw', exEmpty !== 'THROW');

  // 6. pre-release validation repairs NaN / undefined leakage
  const dirty = { fnol: { callerName: 'undefined', policyNumber: 'NaN', lossFacts: { weather: 'NaN mph' } } };
  const v = pcd.validateAndSanitizeCallReportBeforeRelease(dirty);
  check('validate repairs dirty record', v && v.repaired === true && !/\b(NaN|undefined)\b/.test(JSON.stringify(dirty.fnol)), JSON.stringify(v));
  const vn = pcd.validateAndSanitizeCallReportBeforeRelease(null);
  check('validate(null) -> invalid, NULL_OR_INVALID_RECORD', vn.valid === false && vn.failures.includes('NULL_OR_INVALID_RECORD'));

  // 7. recordCallArtifacts -> local record (token carried, reuseToken honored)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-selftest-'));
  let rec = null, recErr = null;
  try {
    rec = pcd.recordCallArtifacts({ callSid: 'CAREC000001', language: 'es', fnolData: { callerName: 'Ana Prueba' }, transcript: [{ role: 'caller', text: 'hola' }] }, null, { transcriptDir: tmp, reuseToken: 'REUSED-TOKEN-1234567890-ABCDEFGHIJ' });
  } catch (e) { recErr = e; }
  check('recordCallArtifacts runs without throwing', !recErr, recErr && recErr.stack);
  if (rec) check('recordCallArtifacts honors reuseToken', rec.record && rec.record.token === 'REUSED-TOKEN-1234567890-ABCDEFGHIJ' && /t=REUSED-TOKEN/.test(rec.link), JSON.stringify(Object.keys(rec)));

  if (rec && rec.record) check('array transcript normalized to Caller:/Agent Angel: text lines', rec.record.transcript === 'Caller: hola', JSON.stringify(rec.record.transcript));
  const origErr = console.error; let mfErr = false; console.error = (...a) => { if (String(a[0]).includes('MIROFISH TRIGGER ERROR')) mfErr = true; origErr(...a); };
  let rec2 = null;
  try { rec2 = pcd.recordCallArtifacts({ callSid: 'CAREC000002', fnolData: {}, transcript: [{ role: 'agent', text: 'Hi' }, { speaker: 'Caller', content: 'Hello' }, 'raw line', null] }, null, { transcriptDir: tmp, store: 'local' }); } finally { console.error = origErr; }
  check('array-shaped transcript no longer trips Mirofish trigger', mfErr === false);
  check('normalization handles agent/caller/plain/null turns',
    !!rec2 && rec2.record && rec2.record.transcript === 'Agent Angel: Hi\nCaller: Hello\nraw line',
    rec2 && JSON.stringify(rec2.record && rec2.record.transcript));
  check('normalizeTranscriptForAnalytics exported and passthrough-safe on strings/non-arrays',
    typeof pcd.normalizeTranscriptForAnalytics === 'function' &&
    pcd.normalizeTranscriptForAnalytics('already a string') === 'already a string' &&
    pcd.normalizeTranscriptForAnalytics(null) === '' &&
    pcd.normalizeTranscriptForAnalytics(undefined) === '');

  // 8. renderCallPage - EN/ES parity + brand-law (no remote font origin)
  const base = (rec && rec.record) || live;
  let htmlEn = '', htmlEs = '', rErr = null;
  try {
    htmlEn = pcd.renderCallPage(base, { lang: 'en', token: base.token });
    htmlEs = pcd.renderCallPage(base, { lang: 'es', token: base.token });
  } catch (e) { rErr = e; }
  check('renderCallPage renders EN and ES html', !rErr && /<html/i.test(htmlEn) && /<html/i.test(htmlEs), rErr && rErr.stack);
  check('ES page carries Spanish strings and differs from EN', htmlEs !== htmlEn && htmlEs.includes(pcd.PAGE_STRINGS.es.title));
  check('EN page carries English title', htmlEn.includes(pcd.PAGE_STRINGS.en.title));
  check('page has no remote font origin', !/fonts\.(googleapis|gstatic)\.com/i.test(htmlEn + htmlEs));
  check('no NaN/undefined/[object Object] leaked into html', !/>\s*(NaN|undefined|\[object Object\])\s*</.test(htmlEn + htmlEs));

  // 9. router: token gating, never confirm existence
  const ctx = { transcriptDir: tmp, activeSessions: sessions };
  const ok = await call('GET', '/call/CALIVE0001', { t: t1 }, ctx);
  check('GET /call/:sid good token -> 200 html noindex', ok.handled === true && ok.res.status === 200 && /noindex/.test(ok.res.headers['X-Robots-Tag'] || '') && /private, no-store/.test(ok.res.headers['Cache-Control'] || ''), JSON.stringify([ok.res.status, ok.res.headers]));
  const badTok = await call('GET', '/call/CALIVE0001', { t: 'wrong' }, ctx);
  const noTok = await call('GET', '/call/CALIVE0001', {}, ctx);
  const unknown = await call('GET', '/call/CAUNKNOWN99', { t: t1 }, { transcriptDir: tmp });
  check('wrong token / missing token -> 404 "Not Found"', badTok.res.status === 404 && noTok.res.status === 404 && badTok.res.body === 'Not Found');
  check('unknown sid response identical to wrong-token (no existence oracle)', unknown.res.status === 404 && unknown.res.body === badTok.res.body);
  const expiredSessions = new Map([['CAEXPIRED01', { lastPostCallRecord: { callSid: 'CAEXPIRED01', token: t1, tokenExpiresAt: new Date(Date.now() - 1000).toISOString() } }]]);
  const exp = await call('GET', '/call/CAEXPIRED01', { t: t1 }, { transcriptDir: tmp, activeSessions: expiredSessions });
  check('expired token -> 404', exp.res.status === 404);
  const notMine = await call('GET', '/not-a-call-route', {}, ctx);
  check('non-dashboard path -> not handled (false)', notMine.handled === false);
  const badMethod = await call('DELETE', '/call/CALIVE0001', { t: t1 }, ctx);
  check('DELETE on /call/:sid -> not handled', badMethod.handled === false);

  // 10. enrichDemoCallRecord
  let enr = null, enrErr = null;
  try { enr = pcd.enrichDemoCallRecord({ callSid: 'CAENR000001', fnol: {} }); } catch (e) { enrErr = e; }
  check('enrichDemoCallRecord runs on sparse record', !enrErr, enrErr && enrErr.stack);

  // 11. async persistence entry points are real async functions (not driven: would spend/need GCP creds)
  check('persist/fetch Firestore are async functions', pcd.persistRecordToFirestore.constructor.name === 'AsyncFunction' && pcd.fetchRecordFromFirestore.constructor.name === 'AsyncFunction');

  // 12. Cross-system handoff seam: recordCallArtifacts' Second Brain live_outputs sync.
  // Uses a clearly-ephemeral clientId (never 'Client_001_Template') so this never mixes
  // selftest rows into the real demo client's second_brain store, and self-cleans the
  // candidate CLIENTS/<ephemeral>/live_outputs dirs this process may have created on every
  // path post_call_dashboard.js resolves clientsRoot against (mirrors its own fallback order).
  const EPHEMERAL_CLIENT_ID = 'COS_SELFTEST_EPHEMERAL_P03';
  const sbCandidateRoots = [
    path.resolve(appDir, '..', '..', 'data', 'second_brain', 'CLIENTS'),
    path.resolve(appDir, '..', '..', '..', 'data', 'second_brain', 'CLIENTS'),
  ];
  let sbRec = null, sbErr = null;
  try {
    sbRec = pcd.recordCallArtifacts(
      { callSid: 'CASBSYNC00001', clientId: EPHEMERAL_CLIENT_ID, language: 'en', fnolData: { lossDescription: 'selftest sync probe' }, transcript: [{ role: 'caller', text: 'hola' }] },
      null,
      { transcriptDir: tmp, reuseToken: 'SB-SYNC-TOKEN-1234567890-ABCDEFGHIJ' }
    );
  } catch (e) { sbErr = e; }
  check('Second Brain handoff: recordCallArtifacts runs without throwing', !sbErr, sbErr && sbErr.stack);
  let sbWrittenRoot = sbCandidateRoots.find((r) => fs.existsSync(path.join(r, EPHEMERAL_CLIENT_ID, 'live_outputs')));
  let sbJson = null, sbSummaryLine = null;
  if (sbWrittenRoot) {
    const liveDir = path.join(sbWrittenRoot, EPHEMERAL_CLIENT_ID, 'live_outputs');
    try {
      sbJson = JSON.parse(fs.readFileSync(path.join(liveDir, 'CASBSYNC00001.json'), 'utf8'));
      sbSummaryLine = fs.readFileSync(path.join(liveDir, 'call_summaries.md'), 'utf8');
    } catch (e) {}
  }
  check('Second Brain sync wrote a per-call handoff JSON for the ephemeral client', !!sbJson, 'writtenRoot=' + sbWrittenRoot);
  if (sbJson) {
    check('Second Brain handoff contract carries callSid/client_id/status', sbJson.callSid === 'CASBSYNC00001' && sbJson.client_id === EPHEMERAL_CLIENT_ID && sbJson.status === 'completed', JSON.stringify(sbJson));
  }
  check('Second Brain call_summaries.md line references this callSid', !!sbSummaryLine && sbSummaryLine.includes('CASBSYNC00001'));
  // Self-clean: never leave ephemeral selftest rows in the real second_brain store.
  for (const r of sbCandidateRoots) {
    try { fs.rmSync(path.join(r, EPHEMERAL_CLIENT_ID), { recursive: true, force: true }); } catch (_) {}
  }
  const residue = sbCandidateRoots.some((r) => fs.existsSync(path.join(r, EPHEMERAL_CLIENT_ID)));
  check('Second Brain ephemeral probe leaves no residue after cleanup', !residue);

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nRESULT pass=' + pass + ' fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('SELFTEST CRASH', e); process.exit(2); });
