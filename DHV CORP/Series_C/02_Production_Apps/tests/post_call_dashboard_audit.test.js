#!/usr/bin/env node
'use strict';
// NTLB-GEMINI-PILLAR-1-CODE-01: offline audit of post_call_dashboard.js exports + trigger/alert paths.
// Usage: node post_call_dashboard_audit.test.js [--self-test]   (exit 0 = all pass). No network, no outbound sends.
const fs = require('fs');
const path = require('path');
const url = require('url');
const candidates = [
  process.env.POST_CALL_DASHBOARD_PATH,
  path.join(__dirname, '..', '02_Production_Apps', 'post_call_dashboard.js'),
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/post_call_dashboard.js',
].filter(Boolean);
const target = candidates.find((p) => fs.existsSync(p));
if (!target) { console.error('FAIL target post_call_dashboard.js not found in: ' + candidates.join(' | ')); process.exit(2); }
process.env.POSTCALL_STORE = 'local'; // never reach GCS/Firestore
const m = require(target);
const out = []; let fail = 0;
const ck = (n, c, d) => { out.push((c ? 'PASS ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); if (!c) fail++; };
const guard = (n, fn) => { try { return fn(); } catch (e) { ck(n, false, 'threw ' + e.message); return undefined; } };

function mkReqRes(method, u) {
  const parsed = url.parse(u, true);
  const req = { method, url: u, headers: { host: 'localhost' }, socket: {}, on() {} };
  let done; const finished = new Promise((r) => { done = r; });
  const res = { code: null, hdr: {}, body: '',
    setHeader(k, v) { this.hdr[k] = v; }, writeHead(c, h) { this.code = c; Object.assign(this.hdr, h || {}); },
    write(b) { this.body += b; }, end(b) { this.body += b || ''; done(); } };
  return { req, res, parsed, finished };
}
async function call(method, u, ctx) {
  const { req, res, parsed, finished } = mkReqRes(method, u);
  const handled = m.handleDashboardRequest(req, res, parsed, ctx);
  if (handled) await Promise.race([finished, new Promise((r) => setTimeout(r, 3000))]);
  return { handled, res };
}

(async () => {
  for (const k of ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord', 'validateAndSanitizeCallReportBeforeRelease',
    'loadCallRecord', 'renderCallPage', 'handleDashboardRequest', 'persistRecordToFirestore', 'fetchRecordFromFirestore', 'toFirestoreDoc',
    'fromFirestoreDoc', 'extractMultipartImageBuffer', 'loadRecordByShortCode']) ck('export ' + k + ' is function', typeof m[k] === 'function');
  ck('export PAGE_STRINGS en+es', !!(m.PAGE_STRINGS && m.PAGE_STRINGS.en && m.PAGE_STRINGS.es));
  ck('export FNOL_MEDIA_BUCKET string', typeof m.FNOL_MEDIA_BUCKET === 'string');

  const t1 = m.newCallToken(), t2 = m.newCallToken();
  ck('newCallToken unique >=16 chars', typeof t1 === 'string' && t1.length >= 16 && t1 !== t2);
  ck('tokenMatches equal/differ', m.tokenMatches(t1, t1) === true && m.tokenMatches(t1, t2) === false);
  ck('tokenMatches rejects empty/undefined/length-mismatch', !m.tokenMatches(t1, '') && !m.tokenMatches(t1, undefined) && !m.tokenMatches(undefined, t1) && !m.tokenMatches(t1, t1 + 'x'));

  const fsDoc = { a: 1, b: [1, 'x', { c: null }], d: 's', e: true, f: 2.5 };
  ck('firestore doc roundtrip', JSON.stringify(m.fromFirestoreDoc(m.toFirestoreDoc(fsDoc))) === JSON.stringify(fsDoc));
  guard('extractMultipartImageBuffer garbage', () => { m.extractMultipartImageBuffer(Buffer.from('junk'), 'multipart/form-data; boundary=x'); ck('extractMultipartImageBuffer garbage safe', true); });
  guard('extractMultipartImageBuffer empty', () => { m.extractMultipartImageBuffer(Buffer.alloc(0), ''); ck('extractMultipartImageBuffer empty safe', true); });
  guard('enrichDemoCallRecord', () => ck('enrichDemoCallRecord returns object', typeof m.enrichDemoCallRecord({ callSid: 'CAtest', transcript: [] }) === 'object'));
  for (const lang of ['en', 'es']) guard('renderCallPage ' + lang, () => {
    const h = m.renderCallPage({ callSid: 'CAtest', transcript: [], fnol: {} }, { lang, token: 't' });
    ck('renderCallPage ' + lang + ' html', typeof h === 'string' && h.length > 1000 && h.includes('<html'));
  });
  guard('validateAndSanitize', () => { const r = m.validateAndSanitizeCallReportBeforeRelease({ callSid: 'CAtest', transcript: [] }); ck('validateAndSanitize valid, 0 failures', !!r && r.valid === true && Array.isArray(r.failures) && r.failures.length === 0, JSON.stringify(r).slice(0, 120)); });

  // Trigger/alert routes: unauthenticated or unknown MUST be an identical 404 and must not run any handler (no SMS/email/doc-chaser fires).
  const sid = 'CAaudit0000000000000000000000000001', good = 'goodtoken_' + t1;
  const sessions = new Map([[sid, { lastPostCallRecord: { callSid: sid, token: good, transcript: [], fnol: {} } }]]);
  const ctx = { transcriptDir: path.join(require('os').tmpdir(), 'pcd_audit_nonexistent'), activeSessions: sessions, store: 'local' };
  const routes = [['GET', ''], ['GET', '/recording'], ['GET', '/photo/0'], ['GET', '/guidewire-overlay.json'], ['POST', '/upload'], ['POST', '/unlock'], ['POST', '/pinpoint'],
    ['POST', '/sms-send'], ['POST', '/send-boss-email'], ['POST', '/trigger-doc-chaser'], ['POST', '/tag-photo'], ['POST', '/parse-police-report']];
  for (const [method, suffix] of routes) {
    for (const [label, q, id] of [['no-token', '', sid], ['bad-token', '?t=wrong', sid], ['unknown-call', '?t=' + good, 'CAunknown0000000000000000000000000']]) {
      const r = await guard('route', () => call(method, '/call/' + id + suffix + q, ctx));
      ck(method + ' /call/<sid>' + suffix + ' ' + label + ' => 404 Not Found', !!r && r.handled === true && r.res.code === 404 && r.res.body === 'Not Found', r ? 'code=' + r.res.code : '');
    }
  }
  const ok = await call('GET', '/call/' + sid + '?t=' + good, ctx);
  ck('authorised GET dashboard => 200 html noindex', ok.res.code === 200 && ok.res.hdr['X-Robots-Tag'] === 'noindex, nofollow' && /<html/i.test(ok.res.body), 'code=' + ok.res.code);
  const bad = await call('GET', '/call/bad%20sid!?t=x', ctx);
  ck('invalid sid charset => 404', bad.res.code === 404 || bad.handled === false, 'code=' + bad.res.code);
  const other = await call('GET', '/nothing/here', ctx);
  ck('unrelated path => not handled (false)', other.handled === false);
  const short = await call('GET', '/c/ZZZnotreal', ctx);
  ck('short link unknown => 404', short.res.code === 404, 'code=' + short.res.code);

  console.log(out.join('\n')); console.log('FAILS=' + fail + ' TOTAL=' + out.length + ' TARGET=' + target);
  process.exit(fail ? 1 : 0);
})();
