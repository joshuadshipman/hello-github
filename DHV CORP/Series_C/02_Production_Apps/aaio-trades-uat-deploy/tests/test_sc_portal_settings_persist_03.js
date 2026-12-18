'use strict';
/**
 * SC-PORTAL-SETTINGS-PERSIST-03
 * Verifies api/portal-settings.js: bearer-token gate, hours and escalation validation,
 * AgentAngel line rejection, persistence through the portal store, and the real local-disk
 * store writing a JSON record. No network: the store is injected or uses a temp LEADS_LOCAL_DIR.
 */

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { createPortalSettingsHandler } = require(path.join(ROOT, 'api', 'portal-settings.js'));
const { saveRecord } = require(path.join(ROOT, 'api', '_lib', 'portal_store.js'));
const A = require(path.join(ROOT, 'api', '_lib', 'portal_auth.js'));

const SECRET = 'test_portal_secret_0123456789abcdef';
const CUS = 'cus_TradesDemoShop01';
const NOW = 1_800_000_000_000;

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.body = s; return s; }
  };
}

async function call(handler, body, token) {
  const res = mockRes();
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  await handler({ method: 'POST', body, headers }, res);
  return { status: res.statusCode, json: JSON.parse(res.body) };
}

function validToken() {
  return A.signSessionToken(SECRET, CUS, NOW);
}

function makeHandler(storeImpl) {
  const writes = [];
  const store = storeImpl || (async (key, record) => { writes.push({ key, record }); return { stored: true }; });
  const handler = createPortalSettingsHandler({
    env: { PORTAL_OTP_SECRET: SECRET },
    now: () => NOW,
    saveRecord: store
  });
  return { handler, writes };
}

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`FAIL ${name} :: ${err && err.message ? err.message : err}`);
  }
}

const GOOD = { hours: 'Mon-Fri 7:30 AM - 6:00 PM | Sunday Closed', escalationPhone: '(903) 555-0144' };

(async () => {
  await test('no bearer token returns 401 and writes nothing', async () => {
    const { handler, writes } = makeHandler();
    const r = await call(handler, GOOD, null);
    assert.equal(r.status, 401);
    assert.equal(writes.length, 0);
  });

  await test('tampered token returns 401', async () => {
    const { handler, writes } = makeHandler();
    const tampered = validToken().replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    const r = await call(handler, GOOD, tampered);
    assert.equal(r.status, 401);
    assert.equal(writes.length, 0);
  });

  await test('valid token saves and returns 200 with savedAt', async () => {
    const { handler, writes } = makeHandler();
    const r = await call(handler, GOOD, validToken());
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.savedAt, new Date(NOW).toISOString());
    assert.equal(writes.length, 1);
    assert.equal(writes[0].record.customerId, CUS);
    assert.equal(writes[0].record.escalationPhone, '+19035550144');
    assert.equal(writes[0].record.hours, GOOD.hours);
  });

  await test('each AgentAngel AI line is rejected as escalation phone', async () => {
    for (const phone of ['+17543342877', '(972) 309-9156', '1-469-916-6767']) {
      const { handler, writes } = makeHandler();
      const r = await call(handler, { hours: GOOD.hours, escalationPhone: phone }, validToken());
      assert.equal(r.status, 400, `${phone} must be rejected`);
      assert.equal(r.json.error, 'escalation_phone_is_agentangel_line');
      assert.equal(writes.length, 0);
    }
  });

  await test('invalid escalation phone returns 400', async () => {
    const { handler, writes } = makeHandler();
    const r = await call(handler, { hours: GOOD.hours, escalationPhone: '12' }, validToken());
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'invalid_escalation_phone');
    assert.equal(writes.length, 0);
  });

  await test('empty or oversized hours return 400', async () => {
    const { handler, writes } = makeHandler();
    const empty = await call(handler, { hours: '   ', escalationPhone: GOOD.escalationPhone }, validToken());
    assert.equal(empty.status, 400);
    assert.equal(empty.json.error, 'invalid_hours');
    const long = await call(handler, { hours: 'x'.repeat(161), escalationPhone: GOOD.escalationPhone }, validToken());
    assert.equal(long.status, 400);
    assert.equal(writes.length, 0);
  });

  await test('store failure returns 502 and no savedAt is reported', async () => {
    const { handler } = makeHandler(async () => { throw new Error('store_unconfigured'); });
    const r = await call(handler, GOOD, validToken());
    assert.equal(r.status, 502);
    assert.equal(r.json.ok, false);
    assert.equal(r.json.savedAt, undefined);
  });

  await test('saveRecord with no store configured throws store_unconfigured', async () => {
    let caught = null;
    try {
      await saveRecord('settings/test', { a: 1 }, { env: {}, fetchImpl: async () => { throw new Error('no network allowed'); } });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'must throw');
    assert.equal(caught.code, 'store_unconfigured');
  });

  await test('saveRecord writes a real JSON record to LEADS_LOCAL_DIR (no network)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-settings-'));
    const key = `settings/${CUS}/2026-01-01T00-00-00-000Z`;
    const out = await saveRecord(key, { customerId: CUS, hours: GOOD.hours }, { env: { LEADS_LOCAL_DIR: dir } });
    assert.equal(out.stored, true);
    const file = path.join(dir, 'portal', `${key}.json`);
    assert.ok(fs.statSync(file).size > 0, 'record file must be non-empty');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).customerId, CUS);
  });

  const passed = results.filter(Boolean).length;
  const failed = results.length - passed;
  console.log(`SUMMARY ${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
})();
