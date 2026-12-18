#!/usr/bin/env node
'use strict';
/**
 * post_call_dashboard_selftest.js  (NTLB-GEMINI-PILLAR-1-CODE-01)
 *
 * Offline, zero-spend validation of every export of post_call_dashboard.js:
 * token helpers, Firestore (de)serialisers, multipart extraction, local record
 * persistence + load, short-code lookup, HTML render, pre-release sanitiser and
 * the HTTP dispatcher (auth/404 paths). Network exports (persistRecordToFirestore, fetchRecordFromFirestore)
 * are only checked for presence + function type - never invoked.
 *
 * Usage: node post_call_dashboard_selftest.js [path/to/post_call_dashboard.js]
 * Exit 0 = all checks pass, 1 = at least one failure.
 *
 * The stray copy in 02_Production_Apps/ requires ./top_20_claim_diagrams_catalog,
 * which only exists in 02_Production_Apps/angel-voice-server/. A resolver fallback
 * to that sibling directory is installed so the module can still be loaded.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const DEFAULT_TARGET = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/post_call_dashboard.js';
const target = path.resolve(process.argv[2] || DEFAULT_TARGET);
const fallbackDirs = [path.join(path.dirname(target), 'angel-voice-server')];

const origResolve = Module._resolveFilename;
const fallbackHits = [];
Module._resolveFilename = function (request, parent, ...rest) {
  try {
    return origResolve.call(this, request, parent, ...rest);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND' && request.startsWith('./')) {
      for (const dir of fallbackDirs) {
        try {
          const r = origResolve.call(this, path.join(dir, request), parent, ...rest);
          fallbackHits.push(request);
          return r;
        } catch (_) { /* try next */ }
      }
    }
    throw err;
  }
};

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}
function mockRes() {
  const r = { status: null, headers: {}, body: '', ended: false };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h || {}); };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.end = (b) => { if (b) r.body += b; r.ended = true; };
  r.write = (b) => { r.body += b; };
  return r;
}

async function main() {
  console.log('target: ' + target);
  const syntax = require('child_process').spawnSync(process.execPath, ['--check', target], { encoding: 'utf8' });
  check('node --check exit 0', syntax.status === 0, syntax.stderr);

  let m;
  try { m = require(target); } catch (e) { check('module loads', false, e.message.split('\n')[0]); return; }
  check('module loads', true);
  if (fallbackHits.length) console.log('NOTE resolver fallback used for: ' + fallbackHits.join(', '));

  const expected = ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
    'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage', 'handleDashboardRequest',
    'persistRecordToFirestore', 'fetchRecordFromFirestore', 'toFirestoreDoc', 'fromFirestoreDoc',
    'extractMultipartImageBuffer', 'loadRecordByShortCode'];
  for (const k of expected) check('export ' + k + ' is function', typeof m[k] === 'function');
  check('export PAGE_STRINGS is object with en+es', m.PAGE_STRINGS && m.PAGE_STRINGS.en && m.PAGE_STRINGS.es);
  check('export FNOL_MEDIA_BUCKET is non-empty string', typeof m.FNOL_MEDIA_BUCKET === 'string' && m.FNOL_MEDIA_BUCKET.length > 0);

  // ---- token helpers
  const t1 = m.newCallToken(), t2 = m.newCallToken();
  check('newCallToken unique, url-safe, >=32 chars', t1 !== t2 && /^[A-Za-z0-9_-]{32,}$/.test(t1));
  check('tokenMatches true on equal', m.tokenMatches(t1, t1) === true);
  check('tokenMatches false on different', m.tokenMatches(t1, t2) === false);
  check('tokenMatches false on empty/length mismatch', !m.tokenMatches('', t1) && !m.tokenMatches(t1, '') && !m.tokenMatches(t1, t1 + 'x'));

  // ---- Firestore (de)serialisers round trip
  const obj = { s: 'hi', i: 7, d: 1.5, b: true, n: null, a: [1, 'x', { k: 2 }], o: { deep: { z: 'ok' } }, u: undefined };
  const doc = m.toFirestoreDoc(obj);
  check('toFirestoreDoc omits undefined', doc.fields && !('u' in doc.fields));
  const back = m.fromFirestoreDoc(doc);
  check('Firestore round trip preserves values',
    back && back.s === 'hi' && back.i === 7 && back.d === 1.5 && back.b === true && back.n === null &&
    back.a[2].k === 2 && back.o.deep.z === 'ok', JSON.stringify(back));
  check('fromFirestoreDoc(null) -> null', m.fromFirestoreDoc(null) === null && m.fromFirestoreDoc({}) === null);

  // ---- multipart extraction
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const mp = Buffer.concat([
    Buffer.from('--B\r\nContent-Disposition: form-data; name="f"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'),
    png, Buffer.from('\r\n--B--\r\n')]);
  const ex = m.extractMultipartImageBuffer(mp, 'multipart/form-data; boundary=B');
  check('extractMultipartImageBuffer strips envelope', ex.contentType === 'image/png' && ex.filename === 'a.png' &&
    Buffer.isBuffer(ex.buffer) && ex.buffer.slice(0, 4).equals(png.slice(0, 4)), JSON.stringify({ ct: ex.contentType, fn: ex.filename }));
  const raw = m.extractMultipartImageBuffer(png, '');
  check('extractMultipartImageBuffer passes raw bytes through', raw.buffer.equals(png));
  const emp = m.extractMultipartImageBuffer(Buffer.alloc(0), '');
  check('extractMultipartImageBuffer empty buffer safe', emp && emp.contentType === 'image/jpeg');

  // ---- record build + local persistence + load
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-selftest-'));
  const callSid = 'CAselftest' + Date.now();
  const session = {
    callSid, callerPhone: '+15555550100', lang: 'en',
    fnolData: { insuredName: 'Test Caller', lossDescription: 'Rear-ended at a stop light', injuries: 'none' },
    transcript: 'Agent: Hello\nCaller: I had an accident',
  };
  let art;
  try { art = m.recordCallArtifacts(session, null, { transcriptDir: tmp, store: 'local', publicUrl: 'https://example.test' }); }
  catch (e) { check('recordCallArtifacts runs', false, e.message); }
  if (art) {
    check('recordCallArtifacts returns record+link+shortLink', art.record && /\/call\//.test(art.link) && /\/c\//.test(art.shortLink));
    check('recordCallArtifacts wrote local file', art.localPath && fs.existsSync(art.localPath));
    check('recordCallArtifacts link carries token', /[?]t=/.test(art.link));
    check('recordCallArtifacts caches record on session', session.lastPostCallRecord === art.record);

    const loaded = await m.loadCallRecord(art.record.callSid, tmp, { store: 'local' });
    check('loadCallRecord reads local record', loaded && loaded.callSid === art.record.callSid);
    check('loadCallRecord rejects invalid sid', (await m.loadCallRecord('../../etc/passwd', tmp, { store: 'local' })) === null);
    check('loadCallRecord unknown sid -> null (store=local)', (await m.loadCallRecord('CAunknown00000', tmp, { store: 'local' })) === null);
    const sess = new Map([[art.record.callSid, { lastPostCallRecord: { callSid: 'memhit' } }]]);
    check('loadCallRecord prefers active session', (await m.loadCallRecord(art.record.callSid, tmp, { store: 'local', activeSessions: sess })).callSid === 'memhit');

    const bySc = await m.loadRecordByShortCode(art.shortCode, tmp, { store: 'local' });
    check('loadRecordByShortCode resolves short code', bySc && bySc.callSid === art.record.callSid);
    check('loadRecordByShortCode empty -> null', (await m.loadRecordByShortCode('', tmp, { store: 'local' })) === null);

    // ---- enrich + validate (mutating, idempotent)
    const enr = m.enrichDemoCallRecord(JSON.parse(JSON.stringify(art.record)));
    check('enrichDemoCallRecord returns populated record', enr && enr.fnol && typeof enr.carrier === 'string');
    check('enrichDemoCallRecord passes through non-object', m.enrichDemoCallRecord(null) === null);

    const dirty = JSON.parse(JSON.stringify(art.record));
    dirty.fnol = dirty.fnol || {};
    dirty.fnol.lossFacts = Object.assign({}, dirty.fnol.lossFacts, { weather: 'NaN mph wind' });
    const v = m.validateAndSanitizeCallReportBeforeRelease(dirty);
    check('validateAndSanitize returns verdict shape', v && typeof v.valid === 'boolean' && Array.isArray(v.failures) && (v.checksRun === 12 || v.checksRun === 13), JSON.stringify(v));
    check('validateAndSanitize repairs NaN in weather', !/\bNaN\b/.test(String(dirty.fnol.lossFacts.weather)));
    const vn = m.validateAndSanitizeCallReportBeforeRelease(null);
    check('validateAndSanitize(null) -> invalid', vn.valid === false && vn.failures.includes('NULL_OR_INVALID_RECORD'));

    // ---- render
    for (const lang of ['en', 'es']) {
      let html;
      try { html = m.renderCallPage(JSON.parse(JSON.stringify(art.record)), { lang, token: art.record.token }); }
      catch (e) { check('renderCallPage ' + lang, false, e.message); continue; }
      check('renderCallPage ' + lang + ' returns html doc', typeof html === 'string' && /<html/i.test(html) && html.length > 2000);
      check('renderCallPage ' + lang + ' has no NaN/undefined/[object Object]', !/\b(NaN|undefined)\b|\[object Object\]/.test(html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')));
    }
    const xss = JSON.parse(JSON.stringify(art.record));
    xss.fnol = xss.fnol || {};
    xss.fnol.insuredName = '<script>alert(1)</script>';
    xss.insuredName = '<script>alert(1)</script>';
    let xh = '';
    try { xh = m.renderCallPage(xss, { lang: 'en', token: art.record.token }); } catch (_) { /* covered above */ }
    check('renderCallPage escapes injected <script> in insured name', xh && !xh.includes('<script>alert(1)</script>'));

    // ---- dispatcher
    const ctx = { transcriptDir: tmp, store: 'local' };
    const mkReq = (method, url) => { const r = new (require('events'))(); r.method = method; r.url = url; r.headers = {}; return r; };
    const run = async (method, url) => {
      const res = mockRes();
      const u = require('url').parse(url, true); // handler reads parsedUrl.query as an object
      const handled = await m.handleDashboardRequest(mkReq(method, url), res, u, ctx);
      await new Promise((r) => setTimeout(r, 50));
      return { handled, res };
    };
    const ok = await run('GET', '/call/' + art.record.callSid + '?t=' + art.record.token);
    check('dispatcher GET /call with valid token -> 200 html', ok.handled && ok.res.status === 200 && /<html/i.test(ok.res.body), 'status=' + ok.res.status);
    const bad = await run('GET', '/call/' + art.record.callSid + '?t=WRONGTOKEN');
    check('dispatcher GET /call bad token is NOT 200', bad.handled && bad.res.status !== 200 && !/Test Caller/.test(bad.res.body), 'status=' + bad.res.status);
    const nf = await run('GET', '/call/CAdoesnotexist1?t=x');
    check('dispatcher unknown call -> 404', nf.handled && nf.res.status === 404, 'status=' + nf.res.status);
    const other = await run('GET', '/totally/unrelated');
    check('dispatcher ignores unrelated path (returns falsy)', !other.handled);
  }

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
}

main().then(() => {
  console.log('\nRESULT pass=' + pass + ' fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
}).catch((e) => { console.log('FATAL ' + (e && e.stack || e)); process.exit(1); });
