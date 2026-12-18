#!/usr/bin/env node
'use strict';
/**
 * Self-test: validates every export of Series_C/02_Production_Apps/post_call_dashboard.js
 * and the trigger/alert paths that run without network/GCP (token gate, JD feedback
 * POST trigger, Firestore doc codec, report sanitizer, page render EN/ES, router fall-through).
 * Read-only against the target. Writes only to an OS temp dir.
 * Usage: node post_call_dashboard.selftest.js [--target <path>]   exit 0 = all pass.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const argIdx = process.argv.indexOf('--target');
const CANDIDATES = [
  argIdx > -1 ? process.argv[argIdx + 1] : null,
  process.env.POST_CALL_DASHBOARD_PATH,
  path.join(__dirname, '..', '02_Production_Apps', 'post_call_dashboard.js'),
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/post_call_dashboard.js',
].filter(Boolean);
const target = CANDIDATES.find((p) => fs.existsSync(p));
if (!target) { console.error('FAIL: target not found in', CANDIDATES); process.exit(2); }
const m = require(path.resolve(target));

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : extra); }
}

function mockRes() {
  const r = { status: null, headers: null, body: '' };
  r.writeHead = (s, h) => { r.status = s; r.headers = h; };
  r.end = (b) => { r.body += b || ''; r.done = true; };
  return r;
}
function mockReq(method, body) {
  const e = new EventEmitter();
  e.method = method; e.headers = {};
  if (body !== undefined) setImmediate(() => { e.emit('data', Buffer.from(body)); e.emit('end'); });
  return e;
}

(async () => {
  // 1. export surface
  const fns = ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
    'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage',
    'handleDashboardRequest', 'persistRecordToFirestore', 'fetchRecordFromFirestore',
    'toFirestoreDoc', 'fromFirestoreDoc', 'extractMultipartImageBuffer', 'loadRecordByShortCode'];
  for (const f of fns) check('export function ' + f, typeof m[f] === 'function');
  check('export PAGE_STRINGS en+es', m.PAGE_STRINGS && m.PAGE_STRINGS.en && m.PAGE_STRINGS.es);
  check('export FNOL_MEDIA_BUCKET string', typeof m.FNOL_MEDIA_BUCKET === 'string' && m.FNOL_MEDIA_BUCKET.length > 0);

  // 2. token gate (access-control path)
  const t1 = m.newCallToken(), t2 = m.newCallToken();
  check('newCallToken unique + >=16 chars', t1 !== t2 && t1.length >= 16);
  check('tokenMatches accepts equal', m.tokenMatches(t1, t1) === true);
  check('tokenMatches rejects different', m.tokenMatches(t1, t2) === false);
  check('tokenMatches rejects empty/undefined', m.tokenMatches(t1, '') === false && m.tokenMatches(t1, undefined) === false && m.tokenMatches('', '') === false);

  // 3. Firestore codec round trip
  const doc = { a: 1, b: 'x', c: [1, 'two'], d: { e: true, f: null }, g: 1.5 };
  const rt = m.fromFirestoreDoc(m.toFirestoreDoc(doc));
  check('firestore codec round-trip', JSON.stringify(rt) === JSON.stringify(doc), JSON.stringify(rt));

  // 4. report sanitizer
  const rec = { callSid: 'CAselftest1', transcript: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }], fnol: {} };
  const v = m.validateAndSanitizeCallReportBeforeRelease(rec);
  check('sanitizer returns valid with 0 failures', v && v.valid === true && Array.isArray(v.failures) && v.failures.length === 0, JSON.stringify(v));

  // 5. render EN / ES
  const en = m.renderCallPage(rec, { lang: 'en', token: 'tok' });
  const es = m.renderCallPage(rec, { lang: 'es', token: 'tok' });
  check('renderCallPage en is HTML', typeof en === 'string' && /<html/i.test(en) && /<\/html>/i.test(en));
  check('renderCallPage es differs from en', typeof es === 'string' && es !== en);
  const xss = m.renderCallPage({ ...rec, transcript: [{ role: 'user', text: '<script>alert(1337)</script>' }] }, { lang: 'en', token: 'tok' });
  check('renderCallPage escapes transcript script injection', !xss.includes('<script>alert(1337)</script>'));

  // 6. multipart extractor
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const body = Buffer.concat([
    Buffer.from('--B\r\nContent-Disposition: form-data; name="photo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'),
    png, Buffer.from('\r\n--B--\r\n')]);
  const ex = m.extractMultipartImageBuffer(body, 'multipart/form-data; boundary=B');
  check('extractMultipartImageBuffer pulls PNG payload', ex && ex.buffer && ex.buffer.slice(0, 4).equals(png.slice(0, 4)) && /png/.test(ex.contentType || ''), JSON.stringify(ex && { ct: ex.contentType, len: ex.buffer && ex.buffer.length }));

  // 7. router: trigger path (JD feedback POST) + fall-through
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-selftest-'));
  const res = mockRes();
  const handled = m.handleDashboardRequest(mockReq('POST', JSON.stringify({ itemId: 'T1', status: 'OK', note: 'n' })), res,
    { pathname: '/api/jd-feedback', query: {} }, { transcriptDir: tmp });
  await new Promise((r) => setTimeout(r, 100));
  const ledger = path.join(tmp, 'data', 'jd_executive_feedback_ledger.json');
  check('jd-feedback POST handled + 200', handled === true && res.status === 200, res.status);
  check('jd-feedback POST persisted ledger', fs.existsSync(ledger) && JSON.parse(fs.readFileSync(ledger, 'utf8')).T1.status === 'OK');
  const res2 = mockRes();
  m.handleDashboardRequest(mockReq('GET'), res2, { pathname: '/api/jd-feedback', query: {} }, { transcriptDir: tmp });
  check('jd-feedback GET returns ledger', res2.status === 200 && JSON.parse(res2.body).ledger.T1.itemId === 'T1');
  const res3 = mockRes();
  const h3 = m.handleDashboardRequest(mockReq('GET'), res3, { pathname: '/not/a/dashboard/route', query: {} }, { transcriptDir: tmp });
  check('router falls through (not handled) on unrelated path', !h3 && !res3.done, String(h3));
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore */ }

  console.log(`\nSELFTEST target=${target}\nRESULT pass=${pass} fail=${fail}`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('SELFTEST CRASH', e); process.exit(1); });
