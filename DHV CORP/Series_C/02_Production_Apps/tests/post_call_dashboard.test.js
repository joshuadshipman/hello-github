/**
 * DHV CORP - Series C Tests
 * Export / function validation for 02_Production_Apps/post_call_dashboard.js
 * (NTLB-GEMINI-PILLAR-1-CODE-01). Offline: no network, no Firestore, no spend.
 *
 * Target resolution: worktree copy first, then canonical checkout (read-only require).
 * Run: node post_call_dashboard.test.js   (exit 0 = pass)
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const CANDIDATES = [
  path.join(__dirname, '..', '02_Production_Apps', 'post_call_dashboard.js'),
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/post_call_dashboard.js',
];
const target = CANDIDATES.find((p) => fs.existsSync(p));
if (!target) {
  console.error('post_call_dashboard.js not found in: ' + CANDIDATES.join(' | '));
  process.exit(2);
}
const m = require(target);

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; }
}

t('exports: expected functions present', () => {
  const fns = ['newCallToken', 'tokenMatches', 'recordCallArtifacts', 'enrichDemoCallRecord',
    'validateAndSanitizeCallReportBeforeRelease', 'loadCallRecord', 'renderCallPage',
    'handleDashboardRequest', 'persistRecordToFirestore', 'fetchRecordFromFirestore',
    'toFirestoreDoc', 'fromFirestoreDoc', 'extractMultipartImageBuffer', 'loadRecordByShortCode'];
  for (const f of fns) assert.strictEqual(typeof m[f], 'function', f + ' not a function');
  assert.strictEqual(typeof m.FNOL_MEDIA_BUCKET, 'string');
  assert.ok(m.FNOL_MEDIA_BUCKET.length > 0);
});

t('PAGE_STRINGS has en + es with identical key sets (bilingual parity)', () => {
  assert.ok(m.PAGE_STRINGS.en && m.PAGE_STRINGS.es);
  const en = Object.keys(m.PAGE_STRINGS.en).sort();
  const es = Object.keys(m.PAGE_STRINGS.es).sort();
  assert.deepStrictEqual(es, en);
});

t('call token: unique, 32 chars, tokenMatches exact only', () => {
  const a = m.newCallToken();
  const b = m.newCallToken();
  assert.strictEqual(typeof a, 'string');
  assert.strictEqual(a.length, 32);
  assert.notStrictEqual(a, b);
  assert.strictEqual(m.tokenMatches(a, a), true);
  assert.strictEqual(m.tokenMatches(a, b), false);
  assert.strictEqual(m.tokenMatches(a, ''), false);
  assert.strictEqual(m.tokenMatches(a, undefined), false);
});

t('Firestore doc round-trip preserves scalars, arrays, nested objects; drops undefined', () => {
  const src = { s: 'x', n: 42, b: true, arr: [1, 'two'], nested: { k: 'v' }, u: undefined };
  const doc = m.toFirestoreDoc(src);
  assert.ok(doc.fields && !('u' in doc.fields));
  const back = m.fromFirestoreDoc(doc);
  assert.strictEqual(back.s, 'x');
  assert.strictEqual(back.n, 42);
  assert.strictEqual(back.b, true);
  assert.deepStrictEqual(back.arr, [1, 'two']);
  assert.deepStrictEqual(back.nested, { k: 'v' });
  assert.strictEqual(m.fromFirestoreDoc(null), null);
  assert.strictEqual(m.fromFirestoreDoc({}), null);
});

t('extractMultipartImageBuffer: plain buffer passthrough; multipart unwrapped', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const plain = m.extractMultipartImageBuffer(png, 'image/png');
  assert.ok(Buffer.isBuffer(plain.buffer));
  assert.ok(plain.buffer.equals(png));
  const empty = m.extractMultipartImageBuffer(Buffer.alloc(0));
  assert.strictEqual(empty.contentType, 'image/jpeg');
  const mp = Buffer.concat([
    Buffer.from('--B\r\nContent-Disposition: form-data; name="f"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'),
    png,
    Buffer.from('\r\n--B--\r\n'),
  ]);
  const out = m.extractMultipartImageBuffer(mp, 'multipart/form-data; boundary=B');
  assert.strictEqual(out.contentType, 'image/png');
  assert.strictEqual(out.filename, 'a.png');
  assert.ok(out.buffer.slice(0, png.length).equals(png));
});

t('validateAndSanitizeCallReportBeforeRelease: null record rejected, NaN repaired', () => {
  const bad = m.validateAndSanitizeCallReportBeforeRelease(null);
  assert.strictEqual(bad.valid, false);
  assert.ok(bad.failures.includes('NULL_OR_INVALID_RECORD'));
  const rec = { fnol: { callerName: 'NaN', lossSubtypeLabel: 'Collision', lossFacts: { weather: 'NaN mph wind' } } };
  const res = m.validateAndSanitizeCallReportBeforeRelease(rec);
  assert.strictEqual(res.repaired, true);
  assert.ok(!/\bNaN\b/.test(rec.fnol.callerName));
  assert.ok(!/\bNaN\b/.test(rec.fnol.lossFacts.weather));
  assert.strictEqual(rec.fnol.coverageCategoryBadge, 'COLL');
});

t('validateAndSanitize: comprehensive subtype forces COMP badge', () => {
  const rec = { fnol: { lossSubtypeLabel: 'Comprehensive - Hail', coverageCategoryBadge: 'COLL' } };
  m.validateAndSanitizeCallReportBeforeRelease(rec);
  assert.strictEqual(rec.fnol.coverageCategoryBadge, 'COMP');
});

t('handleDashboardRequest: unrelated path is not handled (falsy), no throw', () => {
  const res = { writeHead() {}, end() {}, setHeader() {} };
  const out = m.handleDashboardRequest({ method: 'GET', headers: {}, url: '/__nope__' },
    res, { pathname: '/__nope__', searchParams: new URLSearchParams() }, {});
  assert.ok(!out);
});

console.log('post_call_dashboard.test: ' + passed + ' passed, exit=' + (process.exitCode || 0));
