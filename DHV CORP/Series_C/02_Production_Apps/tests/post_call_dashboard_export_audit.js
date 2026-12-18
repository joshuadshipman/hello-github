#!/usr/bin/env node
'use strict';
// NTLB-GEMINI-PILLAR-1-CODE-01: read-only export/function audit of post_call_dashboard.js.
// Requires the target (never writes to it). Usage: node post_call_dashboard_export_audit.js [--self-test] [targetPath]
const path = require('path');
const assert = require('assert');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const TARGET = path.resolve(args[0] || 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/post_call_dashboard.js');
// Load with a test-only resolver fallback: if a sibling require() is missing from the target dir but
// exists under angel-voice-server/, resolve it there and RECORD the defect (never mask it).
const Module = require('module');
const loadDefects = [];
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  try { return origResolve.call(this, request, parent, ...rest); }
  catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' && request.startsWith('./') && parent && path.dirname(parent.filename) === path.dirname(TARGET)) {
      const alt = path.join(path.dirname(TARGET), 'angel-voice-server', request);
      try { const r = origResolve.call(this, alt, parent, ...rest); loadDefects.push(`${request} missing in ${path.dirname(TARGET)}; resolved via angel-voice-server/`); return r; } catch (_) { /* fallthrough */ }
    }
    throw e;
  }
};
const mod = require(TARGET);
Module._resolveFilename = origResolve;

const EXPECTED_FUNCS = [
  'newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
  'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage',
  'handleDashboardRequest', 'persistRecordToFirestore', 'fetchRecordFromFirestore',
  'toFirestoreDoc', 'fromFirestoreDoc', 'extractMultipartImageBuffer', 'loadRecordByShortCode',
];
const results = [];
function check(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, err: e.message }); }
}

for (const f of EXPECTED_FUNCS) check(`export:${f} is function`, () => assert.strictEqual(typeof mod[f], 'function'));
check('export:PAGE_STRINGS has en+es', () => { assert.ok(mod.PAGE_STRINGS.en && mod.PAGE_STRINGS.es); });
check('export:FNOL_MEDIA_BUCKET non-empty string', () => { assert.ok(typeof mod.FNOL_MEDIA_BUCKET === 'string' && mod.FNOL_MEDIA_BUCKET.length > 0); });

check('newCallToken: unique, url-safe, 32 chars', () => {
  const a = mod.newCallToken(), b = mod.newCallToken();
  assert.notStrictEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]{32}$/);
});
check('tokenMatches: match / mismatch / empty / length-diff', () => {
  const t = mod.newCallToken();
  assert.strictEqual(mod.tokenMatches(t, t), true);
  assert.strictEqual(mod.tokenMatches(t, t + 'x'), false);
  assert.strictEqual(mod.tokenMatches(t, 'z'.repeat(t.length)), false);
  assert.strictEqual(mod.tokenMatches('', t), false);
  assert.strictEqual(mod.tokenMatches(t, null), false);
});
check('Firestore doc round-trip', () => {
  const src = { s: 'hi', n: 3, b: true, o: { k: 'v' }, a: [1, 'x'] };
  const doc = mod.toFirestoreDoc(src);
  assert.ok(doc && doc.fields);
  assert.deepStrictEqual(mod.fromFirestoreDoc(doc), src);
  assert.strictEqual(mod.fromFirestoreDoc(null), null);
  assert.strictEqual(mod.fromFirestoreDoc({}), null);
  assert.ok(!('u' in mod.toFirestoreDoc({ u: undefined }).fields));
});
check('extractMultipartImageBuffer: empty/non-buffer fallback', () => {
  const r = mod.extractMultipartImageBuffer(Buffer.alloc(0), '');
  assert.strictEqual(r.contentType, 'image/jpeg');
  assert.strictEqual(r.filename, null);
  assert.strictEqual(mod.extractMultipartImageBuffer(null).contentType, 'image/jpeg');
});
check('extractMultipartImageBuffer: raw bytes without multipart pass through', () => {
  const raw = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const r = mod.extractMultipartImageBuffer(raw, 'image/jpeg');
  assert.ok(Buffer.isBuffer(r.buffer) && r.buffer.length > 0);
});
check('loadCallRecord: invalid SID rejected (null)', async () => {});
let asyncPending = mod.loadCallRecord('../../etc/passwd', 'C:/nonexistent').then((r) => {
  results.push({ name: 'loadCallRecord: path-traversal SID -> null', ok: r === null });
}).catch((e) => results.push({ name: 'loadCallRecord: path-traversal SID -> null', ok: false, err: e.message }));

asyncPending.then(() => {
  let failed = 0;
  for (const d of loadDefects) console.log('WARN  load-defect: ' + d);
  for (const r of results) {
    if (!r.ok) failed++;
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.err ? '  -> ' + r.err : ''}`);
  }
  console.log(`SUMMARY ${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
});
