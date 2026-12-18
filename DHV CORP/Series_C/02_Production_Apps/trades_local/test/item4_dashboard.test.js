'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const L = path.join(__dirname, '..');
const { createStore } = require(path.join(L, 'store.js'));
const W = require(path.join(L, 'session_wrapper.js'));
const S = require(path.join(L, 'server.js'));

const get = (port, url, options = {}) => new Promise((resolve, reject) => {
  const req = http.request({
    host: '127.0.0.1',
    port,
    path: url,
    method: options.method || 'GET',
    headers: options.headers || {}
  }, (res) => {
    let d = '';
    res.on('data', (c) => { d += c; });
    res.on('end', () => resolve({
      status: res.statusCode,
      headers: res.headers,
      body: d
    }));
  });
  req.on('error', reject);
  if (options.body) {
    req.write(options.body);
  }
  req.end();
});

const mkStore = () => createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'tl4-dash-')));

test('dashboard lists tickets with all columns and missed view from ledger', async (t) => {
  const store = mkStore();
  const call = W.createCall(store, {
    from: '+12145550111',
    baseUrl: 'http://127.0.0.1:1',
    now: () => Date.parse('2026-10-05T03:10:00Z')
  });

  const turns = [
    null,
    'My name is John Smith',
    '123 Elm Street, Dallas Texas',
    'I have a burst pipe and water is actively leaking under the sink',
    'It is an emergency, I need someone out today',
    'As soon as possible please',
    'the first one',
    'Sure, you can text me the link',
    'Yes that is correct'
  ];
  for (const x of turns) {
    W.turn(call, x || '');
    if (call.session.isComplete) break;
  }

  store.attachPhoto(call.session.claimRef, { file: 'p.png', bytes: 3 });
  const c2 = W.createCall(store, { from: '+12145550222', baseUrl: 'http://127.0.0.1:1' });
  W.turn(c2, '');
  store.recordMissedCall({ from: '+12145550333', reason: 'no_answer' });

  const srv = S.createServer(store);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const port = srv.address().port;

  const d = await get(port, '/dashboard');
  assert.strictEqual(d.status, 200);
  assert.strictEqual(d.headers['content-type'], 'text/html');
  assert.strictEqual(d.headers['x-content-type-options'], 'nosniff');

  for (const k of ['John Smith', 'burst', 'P0_EMERGENCY', '123 Elm Street', '+12145550111', 'queued', '1 photo']) {
    assert.ok(d.body.toLowerCase().includes(k.toLowerCase()), 'missing column value: ' + k);
  }
  assert.match(d.body, /Appointment/);
  assert.ok(/2026-10-0\d/.test(d.body));

  const api = JSON.parse((await get(port, '/api/tickets')).body);
  assert.strictEqual(api.length, 1);
  assert.strictEqual(api[0].callerName, 'John Smith');

  const m = JSON.parse((await get(port, '/api/missed-calls')).body);
  assert.deepStrictEqual(m.map((x) => x.from).sort(), ['+12145550222', '+12145550333']);

  const mv = await get(port, '/dashboard/missed');
  assert.strictEqual(mv.status, 200);
  assert.ok(mv.body.includes('+12145550222') && mv.body.includes('+12145550333'));
  assert.ok(!mv.body.includes('+12145550111'));

  const badPath = await get(port, '/photos/..%2f..%2fetc/x');
  assert.strictEqual(badPath.status, 404);
});

test('dashboard handles empty state gracefully', async (t) => {
  const store = mkStore();
  const srv = S.createServer(store);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const port = srv.address().port;

  const d = await get(port, '/dashboard');
  assert.strictEqual(d.status, 200);
  assert.match(d.body, /<h1>Tickets<\/h1>/);
  assert.match(d.body, /Missed calls \(0\)/);

  const m = await get(port, '/dashboard/missed');
  assert.strictEqual(m.status, 200);
  assert.match(m.body, /<h1>Missed calls<\/h1>/);

  const tickets = JSON.parse((await get(port, '/api/tickets')).body);
  assert.deepStrictEqual(tickets, []);

  const missed = JSON.parse((await get(port, '/api/missed-calls')).body);
  assert.deepStrictEqual(missed, []);
});

test('dashboard escapes XSS and special characters in ticket and missed call data', async (t) => {
  const store = mkStore();
  const ticketRef = 'SVC-PLB-XSS01';
  store.saveTicket({
    ref: ticketRef,
    callerName: '<script>alert("xss")</script>',
    from: '+12145559999',
    trade: 'plumbing & heating',
    incidentClassification: 'leak <major>',
    dispatchPriority: 'P1 "urgent"',
    emergency: false,
    serviceAddress: '456 Oak St & Apt #2 <Floor 3>',
    preferredWindow: 'tomorrow morning "early"',
    photos: []
  });
  store.recordMissedCall({
    from: '+12145558888',
    reason: 'call dropped <re-dial & wait>'
  });

  const srv = S.createServer(store);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const port = srv.address().port;

  const d = await get(port, '/dashboard');
  assert.strictEqual(d.status, 200);
  assert.ok(!d.body.includes('<script>alert("xss")</script>'), 'Must not contain raw script tag');
  assert.ok(d.body.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(d.body.includes('plumbing &amp; heating'));
  assert.ok(d.body.includes('leak &lt;major&gt;'));
  assert.ok(d.body.includes('P1 &quot;urgent&quot;'));
  assert.ok(d.body.includes('456 Oak St &amp; Apt #2 &lt;Floor 3&gt;'));

  const m = await get(port, '/dashboard/missed');
  assert.strictEqual(m.status, 200);
  assert.ok(!m.body.includes('<re-dial & wait>'));
  assert.ok(m.body.includes('&lt;re-dial &amp; wait&gt;'));
});

test('method restrictions and 404 unknown routes on dashboard and api endpoints', async (t) => {
  const store = mkStore();
  const srv = S.createServer(store);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const port = srv.address().port;

  // Root / serves dashboard
  const root = await get(port, '/');
  assert.strictEqual(root.status, 200);
  assert.match(root.body, /<h1>Tickets<\/h1>/);

  // Method not allowed on GET-only routes
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const res = await get(port, '/dashboard', { method });
    assert.strictEqual(res.status, 405, `Expected 405 for ${method} /dashboard`);
    assert.strictEqual(res.body, 'method not allowed');

    const resApi = await get(port, '/api/tickets', { method });
    assert.strictEqual(resApi.status, 405, `Expected 405 for ${method} /api/tickets`);
  }

  // Unknown route returns 404
  const notFound = await get(port, '/dashboard/nonexistent');
  assert.strictEqual(notFound.status, 404);
  assert.strictEqual(notFound.body, 'not found');
});

test('photo route serves static images with correct content types and blocks traversal', async (t) => {
  const store = mkStore();
  const ref = 'SVC-PLB-IMG01';
  const ticketDir = store.ticketDir(ref);
  fs.mkdirSync(ticketDir, { recursive: true });

  // Valid 1x1 PNG buffer
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fileName = 'photo-1.png';
  fs.writeFileSync(path.join(ticketDir, fileName), pngHeader);
  store.saveTicket({
    ref,
    callerName: 'Jane Doe',
    from: '+12145551234',
    photos: [{ file: fileName, bytes: pngHeader.length }]
  });

  const srv = S.createServer(store);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const port = srv.address().port;

  // Valid photo retrieval
  const okPhoto = await get(port, `/photos/${ref}/${fileName}`);
  assert.strictEqual(okPhoto.status, 200);
  assert.strictEqual(okPhoto.headers['content-type'], 'image/png');

  // Traversal & invalid attempts
  assert.strictEqual((await get(port, `/photos/${ref}/../secret.txt`)).status, 404);
  assert.strictEqual((await get(port, `/photos/${ref}/photo-1.exe`)).status, 404);
  assert.strictEqual((await get(port, `/photos/invalid_ref/${fileName}`)).status, 404);
  assert.strictEqual((await get(port, `/photos/${ref}/missing.png`)).status, 404);
});
