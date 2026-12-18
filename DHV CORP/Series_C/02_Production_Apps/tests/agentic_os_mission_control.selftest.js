'use strict';
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');

const STATE_PATH = path.join(__dirname, `selftest_state_${Date.now()}.json`);
process.env.STATE_PATH = STATE_PATH;
process.env.PORT = 0;

const { server } = require('./mission_control.js');

function req(method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const address = server.address();
    const r = http.request({ host: '127.0.0.1', port: address.port, path: p, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} },
      (res) => {
        let chunks = '';
        res.on('data', (c) => chunks += c);
        res.on('end', () => {
          const isJson = (res.headers['content-type'] || '').includes('application/json');
          resolve({ status: res.statusCode, body: chunks && isJson ? JSON.parse(chunks) : chunks });
        });
      });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function main() {
  await new Promise((resolve) => server.listen(0, resolve));

  const goals = await req('GET', '/api/goals');
  assert.strictEqual(goals.status, 200);
  const goalId = goals.body[0].id;
  assert.ok(goals.body[0].miniGoals.length >= 1, 'seeded mini-goals present');

  const clientGoals = await req('GET', '/api/client/goals');
  assert.strictEqual(clientGoals.status, 200);
  assert.ok(clientGoals.body[0].progressPct >= 0);
  assert.ok(!('handshakes' in clientGoals.body[0]), 'client shape must not leak internal handshakes array');

  const miniId = goals.body[0].miniGoals.find((m) => m.status !== 'done').id;
  const patch = await req('PATCH', `/api/goals/${goalId}/mini-goals/${miniId}`, { status: 'done' });
  assert.strictEqual(patch.status, 200);
  assert.strictEqual(patch.body.status, 'done');

  const dlv = await req('POST', `/api/goals/${goalId}/deliverables`, { title: 'Week 1 report', url: 'file://w1.pdf' });
  assert.strictEqual(dlv.status, 201);

  const dlvList = await req('GET', `/api/goals/${goalId}/deliverables`);
  assert.strictEqual(dlvList.body.length, 1);

  const hs = await req('POST', `/api/goals/${goalId}/handshakes`, { note: 'Confirm scope for week 2' });
  assert.strictEqual(hs.status, 201);
  const hsResolve = await req('POST', `/api/goals/${goalId}/handshakes/${hs.body.id}/resolve`);
  assert.strictEqual(hsResolve.body.status, 'resolved');

  const summary = await req('GET', `/api/goals/${goalId}/weekly-summary`);
  assert.strictEqual(summary.status, 200);
  assert.ok(typeof summary.body.progressPct === 'number');
  assert.strictEqual(summary.body.deliverableCount, 1);

  const portalHtml = await req('GET', '/portal');
  assert.strictEqual(portalHtml.status, 200);
  const consoleHtml = await req('GET', '/console');
  assert.strictEqual(consoleHtml.status, 200);

  // Failure Vector 1: corrupt state file recovers instead of crashing
  fs.writeFileSync(STATE_PATH, '{ not json');
  delete require.cache[require.resolve('./mission_control.js')];
  const reloaded = require('./mission_control.js');
  const recovered = reloaded.loadState();
  assert.ok(Array.isArray(recovered.goals), 'recovers from corrupt state file');

  server.close();
  try { fs.unlinkSync(STATE_PATH); } catch (e) {}
  console.log('SELFTEST_PASS: all assertions passed');
  process.exit(0);
}

main().catch((err) => {
  console.error('SELFTEST_FAIL:', err);
  process.exit(1);
});
