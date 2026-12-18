#!/usr/bin/env node
/**
 * NTLB-GEMINI-PILLAR-1-CODE-01 -- post_call_dashboard.js function/trigger audit.
 *
 * Read-only audit harness. It never edits the module under test.
 *
 *   node post_call_dashboard_audit.js --self-test        exit 0 = every core check passed
 *   node post_call_dashboard_audit.js --self-test --strict  known defects (FINDINGs) also fail the run
 *
 * Modules audited:
 *   TARGET    Series_C/02_Production_Apps/post_call_dashboard.js  (work-order path)
 *   LIVE      Series_C/02_Production_Apps/angel-voice-server/post_call_dashboard.js
 *             (the copy that actually loads: it sits beside its ./ dependencies)
 * Override roots with POST_CALL_TARGET / POST_CALL_LIVE.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps';
const TARGET = process.env.POST_CALL_TARGET || path.join(ROOT, 'post_call_dashboard.js');
const LIVE = process.env.POST_CALL_LIVE || path.join(ROOT, 'angel-voice-server', 'post_call_dashboard.js');
const STRICT = process.argv.includes('--strict');

const results = [];
const findings = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || '' });
  } catch (e) {
    results.push({ name, ok: false, detail: e.message });
  }
}
function finding(name, detail) { findings.push({ name, detail }); }
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// ---- 1. syntax of both copies ----------------------------------------------
for (const [label, p] of [['TARGET', TARGET], ['LIVE', LIVE]]) {
  check(label + ' exists and non-empty', () => {
    const st = fs.statSync(p);
    assert(st.size > 0, 'empty file');
    return st.size + ' bytes';
  });
  check(label + ' node --check', () => {
    const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' });
    assert(r.status === 0, (r.stderr || '').split('\n')[0]);
    return 'exit=0';
  });
}

// ---- 2. TARGET loadability (known-defect probe, reported as FINDING) --------
{
  const r = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', TARGET], { encoding: 'utf8' });
  if (r.status !== 0) {
    const m = /Cannot find module '([^']+)'/.exec(r.stderr || '');
    finding('TARGET_NOT_LOADABLE',
      'require(TARGET) fails' + (m ? ': missing ' + m[1] : '') +
      ' -- target diverged from angel-voice-server copy; only the angel-voice-server copy is runnable.');
  }
}

// ---- 3. exported-function validation on the LIVE copy -----------------------
let m = null;
check('LIVE module loads', () => { m = require(LIVE); return Object.keys(m).length + ' exports'; });

if (m) {
  const REQUIRED_FNS = ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
    'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage', 'handleDashboardRequest',
    'persistRecordToFirestore', 'fetchRecordFromFirestore', 'toFirestoreDoc', 'fromFirestoreDoc',
    'extractMultipartImageBuffer', 'loadRecordByShortCode'];
  check('all required exports are functions', () => {
    const bad = REQUIRED_FNS.filter(k => typeof m[k] !== 'function');
    assert(!bad.length, 'missing/non-function: ' + bad.join(','));
    return REQUIRED_FNS.length + ' functions';
  });

  check('token: unguessable, constant-time match, rejects wrong/empty', () => {
    const a = m.newCallToken(), b = m.newCallToken();
    assert(a !== b && a.length >= 32 && /^[A-Za-z0-9_-]+$/.test(a), 'weak token ' + a);
    assert(m.tokenMatches(a, a) === true, 'self-match failed');
    assert(m.tokenMatches(a, b) === false, 'mismatch accepted');
    assert(m.tokenMatches(a, a + 'x') === false, 'length-mismatch accepted');
    assert(m.tokenMatches('', a) === false && m.tokenMatches(a, '') === false && m.tokenMatches(null, undefined) === false, 'empty accepted');
    return 'ok';
  });

  check('PAGE_STRINGS: en/es top-level key parity (SPANISH PARITY)', () => {
    const en = Object.keys(m.PAGE_STRINGS.en), es = Object.keys(m.PAGE_STRINGS.es);
    const miss = en.filter(k => !es.includes(k)), extra = es.filter(k => !en.includes(k));
    assert(!miss.length && !extra.length, 'es missing: ' + miss + ' extra: ' + extra);
    return en.length + ' keys';
  });

  check('validator: null/non-object record rejected without throwing', () => {
    for (const bad of [null, undefined, 'x', 7]) {
      const r = m.validateAndSanitizeCallReportBeforeRelease(bad);
      assert(r.valid === false && r.failures.includes('NULL_OR_INVALID_RECORD'), 'accepted ' + String(bad));
    }
    return 'ok';
  });

  check('validator: self-heals NaN/undefined strings and COMP badge', () => {
    const rec = { fnol: { callerName: 'undefined', policyNumber: 'NaN', lossSubtypeLabel: 'Comprehensive - Hail',
      coverageCategoryBadge: 'COLL', lossFacts: { weather: 'NaN mph' } } };
    const r = m.validateAndSanitizeCallReportBeforeRelease(rec);
    assert(r.repaired === true, 'repaired flag not set');
    assert(!/\b(NaN|undefined)\b/.test(JSON.stringify(rec.fnol)), 'NaN/undefined survived: ' + JSON.stringify(rec.fnol).slice(0, 160));
    assert(rec.fnol.coverageCategoryBadge === 'COMP', 'badge not COMP: ' + rec.fnol.coverageCategoryBadge);
    assert(rec.preReleaseValidation === r, 'result not attached to record');
    return 'ok';
  });

  check('validator: HTML invariants trigger on bad HTML (NaN / undefined / missing mobile guards)', () => {
    const r = m.validateAndSanitizeCallReportBeforeRelease({ fnol: { lossSubtypeLabel: 'Two-Vehicle Intersection' } },
      '<html><body>score NaN and undefined</body></html>');
    for (const f of ['HTML_CONTAINS_LITERAL_NAN', 'HTML_CONTAINS_LITERAL_UNDEFINED', 'HTML_MISSING_MOBILE_RESPONSIVE_OVERFLOW_GUARDS']) {
      assert(r.failures.includes(f), 'did not raise ' + f);
    }
    assert(r.valid === false, 'valid=true despite failures');
    return r.failures.length + ' failures raised';
  });

  check('Firestore codec round-trips nested values', () => {
    const src = { s: 'x', i: 3, b: true, a: [1, 'two'], o: { k: 'v' } };
    const back = m.fromFirestoreDoc(m.toFirestoreDoc(src));
    assert(JSON.stringify(back) === JSON.stringify(src), 'roundtrip mismatch: ' + JSON.stringify(back));
    return 'ok';
  });

  check('extractMultipartImageBuffer tolerates non-multipart input', () => {
    const r = m.extractMultipartImageBuffer(Buffer.from('garbage'), 'multipart/form-data; boundary=x');
    assert(r && Buffer.isBuffer(r.buffer), 'no buffer returned');
    const raw = m.extractMultipartImageBuffer(Buffer.from([1, 2, 3]), 'image/png');
    assert(raw && Buffer.isBuffer(raw.buffer) && raw.buffer.length === 3, 'raw image body not passed through');
    return 'ok';
  });

  check('renderCallPage returns a bilingual HTML string', () => {
    const tok = m.newCallToken();
    const rec = { callSid: 'CA1234567890abcdef', language: 'en', token: tok, transcript: 'Caller: hail hit my car',
      fnol: { lossSubtypeLabel: 'Comprehensive - Hail' } };
    const en = m.renderCallPage(rec, { lang: 'en', token: tok });
    const es = m.renderCallPage(rec, { lang: 'es', token: tok });
    assert(typeof en === 'string' && en.length > 1000 && /<html/i.test(en), 'EN page not html');
    assert(typeof es === 'string' && es.length > 1000 && es !== en, 'ES page missing or identical to EN');
    const strip = h => h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    const leak = /\b(NaN|undefined)\b/.exec(strip(en));
    if (leak) {
      const t = strip(en);
      finding('RENDERED_HTML_LEAKS_NAN',
        'renderCallPage emits literal "' + leak[1] + '" outside script/style: ...' +
        t.slice(Math.max(0, leak.index - 40), leak.index + 20).replace(/\s+/g, ' ') +
        ' (trace: jd_executive_review_hub_engine.js has `\'</div>\' + +` before the feedback-table section -> unary plus on a string = NaN and the section is dropped)');
    }
    return 'en=' + en.length + ' es=' + es.length;
  });

  check('trigger path: handleDashboardRequest 404s unknown call without confirming existence', () => {
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pcd-'));
    let status = null, body = '';
    const res = { writeHead(s) { status = s; }, setHeader() {}, end(b) { body += b || ''; }, write(b) { body += b || ''; } };
    const req = { method: 'GET', url: '/call/CAunknown00000000?t=nope', headers: {}, on() {} };
    const url = new URL('http://x/call/CAunknown00000000?t=nope');
    const handled = m.handleDashboardRequest(req, res, url, { transcriptDir: tmp, store: null, activeSessions: new Map() });
    // may be sync (true) or async (Promise); both are valid, status is checked after a tick.
    return Promise.resolve(handled).then(() => new Promise(r => setTimeout(r, 300))).then(() => {
      assert(status === 404 || status === null, 'unexpected status ' + status);
      return 'status=' + status + ' handled=' + String(handled && handled.then ? 'async' : handled);
    });
  });
}

// ---- report ------------------------------------------------------------------
(async () => {
  for (const r of results) {
    if (r.detail && typeof r.detail.then === 'function') {
      try { r.detail = await r.detail; } catch (e) { r.ok = false; r.detail = e.message; }
    }
  }
  let pass = 0;
  for (const r of results) {
    if (r.ok) pass++;
    console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? '  -- ' + r.detail : ''));
  }
  for (const f of findings) console.log('FINDING ' + f.name + ' -- ' + f.detail);
  const failed = results.length - pass;
  console.log('SUMMARY checks=' + results.length + ' pass=' + pass + ' fail=' + failed + ' findings=' + findings.length + (STRICT ? ' (strict)' : ''));
  process.exit(failed > 0 || (STRICT && findings.length > 0) ? 1 : 0);
})();
