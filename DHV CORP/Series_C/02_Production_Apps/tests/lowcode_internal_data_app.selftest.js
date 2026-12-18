#!/usr/bin/env node
'use strict';
// Regression test for INGEST-VOICE-ROW-71: latency hardening of lowcode_internal_data_app.js.
// Local-only ($0): spins up the server on 127.0.0.1 with an ephemeral port.
//
// AUDIT FIX (COS-FILE-AUDIT-SERIES-C-LOWCODE-INTERNAL-DATA-APP-SE-01): the require()
// below pointed at './lowcode_internal_data_app.js', a module that does not exist in
// this tests/ directory -- the real app lives in ../02_Production_Apps/. The original
// path made this file throw MODULE_NOT_FOUND on every run, so the regression suite was
// never actually executing. Corrected to the real relative location.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const app = require('../02_Production_Apps/lowcode_internal_data_app.js');

function request(port, method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: headers || {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body != null) req.write(body);
    req.end();
  });
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lowcode-row71-'));
  const schemaPath = path.join(dir, 'in.json');
  fs.writeFileSync(schemaPath, JSON.stringify({
    appName: 'T', tables: [{ name: 'tickets', fields: ['title', '</script><b>x'] }],
  }));
  const out = path.join(dir, 'out');
  app.buildApp(schemaPath, out);

  // XSS: embedded TABLES JSON must not be able to close the <script> tag.
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.strictEqual(html.split('</script>').length - 1, 1, 'only the real </script> may appear');

  const server = app.serveApp(out, 0);
  await new Promise((r) => server.on('listening', r));
  const port = server.address().port;
  assert.ok(server.requestTimeout > 0 && server.headersTimeout > 0, 'timeouts set');
  try {
    let r = await request(port, 'POST', '/api/tickets', JSON.stringify({ title: 'a' }), { 'Content-Type': 'application/json' });
    assert.strictEqual(r.status, 201);

    // Cache: N GETs after a write must not re-read/parse data.json from disk.
    const readsBefore = app.dbStats.diskReads;
    const N = 200;
    const lat = [];
    for (let i = 0; i < N; i++) {
      const t0 = process.hrtime.bigint();
      r = await request(port, 'GET', '/api/tickets');
      lat.push(Number(process.hrtime.bigint() - t0) / 1e6);
      assert.strictEqual(r.status, 200);
    }
    assert.strictEqual(JSON.parse(r.body).length, 1);
    const diskReads = app.dbStats.diskReads - readsBefore;
    assert.strictEqual(diskReads, 0, 'GETs must be served from cache, got ' + diskReads + ' disk reads');
    lat.sort((a, b) => a - b);
    const p50 = lat[Math.floor(N * 0.5)];
    const p95 = lat[Math.floor(N * 0.95)];
    assert.ok(p95 < 50, 'p95 latency ' + p95.toFixed(2) + 'ms must be < 50ms');

    // External edit invalidates cache (mtime/size changed).
    fs.writeFileSync(path.join(out, 'data.json'), JSON.stringify({ tickets: [] }));
    r = await request(port, 'GET', '/api/tickets');
    assert.strictEqual(JSON.parse(r.body).length, 0, 'cache must invalidate on external edit');

    // Oversized body rejected fast with 413 (declared length).
    const big = 'x'.repeat(app.MAX_BODY_BYTES + 10);
    r = await request(port, 'POST', '/api/tickets', big, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(big) }).catch((e) => ({ status: 'err:' + e.code }));
    assert.ok(r.status === 413 || String(r.status).startsWith('err:ECONNRESET'), 'oversized body rejected, got ' + r.status);

    // Non-object JSON rejected.
    r = await request(port, 'POST', '/api/tickets', '[1,2]', { 'Content-Type': 'application/json' });
    assert.strictEqual(r.status, 400);

    // Unknown table rejected with 404 (edge case: table name not in schema).
    r = await request(port, 'GET', '/api/nonexistent_table');
    assert.strictEqual(r.status, 404);

    // Path traversal in table name segment must not escape the known-tables allowlist.
    r = await request(port, 'GET', '/api/' + encodeURIComponent('../../etc'));
    assert.strictEqual(r.status, 404, 'path-traversal-style table name must be rejected');

    // index.html served from memory.
    r = await request(port, 'GET', '/');
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.includes('<title>T</title>'));

    console.log('PASS lowcode_internal_data_app.selftest: ' + N + ' GETs, diskReads=' + diskReads +
      ', p50=' + p50.toFixed(2) + 'ms, p95=' + p95.toFixed(2) + 'ms, 413 on >1MB, 400 on non-object, 404 on unknown/traversal table, cache invalidation OK, script-tag escape OK');
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error('FAIL', e && e.stack || e); process.exit(1); });
