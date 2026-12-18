'use strict';

/**
 * SC-UNIVERSAL-CALL-INGEST-API-01
 * Platform-Agnostic Call & Transcript Ingest API
 *
 * Verifies:
 *  (1) Endpoint validates API keys and schemas
 *  (2) Ingests audio/transcript and triggers AxiRate scoring pipeline
 *  (3) Canonical receipt written to
 *      data/orchestrator/receipts/SC-UNIVERSAL-CALL-INGEST-API-01.json
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const _nodeTest = typeof globalThis.describe === 'function' ? null : require('node:test');
const describe = globalThis.describe || _nodeTest.describe;
const it = globalThis.it || _nodeTest.it;
const before = globalThis.before || _nodeTest.before;
const after = globalThis.after || _nodeTest.after;

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const RECEIPT_PATH = path.join(
  REPO_ROOT,
  'data',
  'orchestrator',
  'receipts',
  'SC-UNIVERSAL-CALL-INGEST-API-01.json'
);

const SUPPORTED_PLATFORMS = ['strada', 'genesys_cxone', 'five9', 'twilio', 'ringcentral'];

function loadIngestModule() {
  const candidates = [
    path.resolve(__dirname, '..', '..', 'src', 'ingest', 'universal_call_ingest.js'),
    path.resolve(__dirname, '..', '..', 'src', 'ingest', 'universalCallIngest.js'),
    path.resolve(__dirname, '..', '..', 'src', 'api', 'calls', 'ingest.js'),
    path.resolve(__dirname, '..', '..', 'src', 'routes', 'calls', 'ingest.js')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return require(candidate);
    }
  }
  throw new Error(
    'Universal call ingest module not found. Expected one of: ' + candidates.join(', ')
  );
}

function buildServer(handler) {
  return http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      let parsed = null;
      if (body) {
        try {
          parsed = JSON.parse(body);
        } catch (err) {
          parsed = null;
        }
      }
      Promise.resolve(handler({ req, res, body, parsed })).catch((err) => {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err.message }));
      });
    });
  });
}

function request(server, options, payload) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const data = payload === undefined ? null : JSON.stringify(payload);
    const req = http.request(
      {
        host: '127.0.0.1',
        port: address.port,
        method: options.method || 'POST',
        path: options.path || '/api/v1/calls/ingest',
        headers: Object.assign(
          {
            'Content-Type': 'application/json'
          },
          options.headers || {},
          data ? { 'Content-Length': Buffer.byteLength(data) } : {}
        )
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          if (body) {
            try {
              parsed = JSON.parse(body);
            } catch (err) {
              parsed = body;
            }
          }
          resolve({ statusCode: res.statusCode, headers: res.headers, body: parsed, raw: body });
        });
      }
    );
    req.on('error', reject);
    if (data) {
      req.write(data);
    }
    req.end();
  });
}

function makeValidApiKey() {
  return 'test_' + crypto.randomBytes(16).toString('hex');
}

function makeTranscriptPayload(overrides) {
  return Object.assign(
    {
      platform: 'twilio',
      external_call_id: 'call_' + crypto.randomBytes(6).toString('hex'),
      direction: 'inbound',
      started_at: new Date().toISOString(),
      duration_seconds: 312,
      agent: {
        id: 'agent_1001',
        name: 'Test Agent'
      },
      customer: {
        id: 'cust_2002',
        phone: '+15551234567'
      },
      transcript: [
        { speaker: 'agent', start_ms: 0, end_ms: 4200, text: 'Thank you for calling support.' },
        { speaker: 'customer', start_ms: 4200, end_ms: 9100, text: 'I need help with my bill.' },
        { speaker: 'agent', start_ms: 9100, end_ms: 15200, text: 'I can help with that today.' }
      ]
    },
    overrides || {}
  );
}

function makeAudioPayload(overrides) {
  return Object.assign(
    {
      platform: 'genesys_cxone',
      external_call_id: 'call_' + crypto.randomBytes(6).toString('hex'),
      direction: 'outbound',
      started_at: new Date().toISOString(),
      duration_seconds: 188,
      agent: {
        id: 'agent_3003',
        name: 'Audio Agent'
      },
      customer: {
        id: 'cust_4004',
        phone: '+15559876543'
      },
      audio_url: 'https://media.example.com/recordings/' + crypto.randomBytes(4).toString('hex') + '.wav',
      audio_format: 'wav'
    },
    overrides || {}
  );
}

function cleanupReceipt() {
  try {
    if (fs.existsSync(RECEIPT_PATH)) {
      fs.unlinkSync(RECEIPT_PATH);
    }
  } catch (err) {
    // ignore cleanup failures
  }
}

describe('SC-UNIVERSAL-CALL-INGEST-API-01 Universal Call & Transcript Ingest API', function () {
  if (typeof this?.timeout === 'function') this.timeout(20000);

  let ingestModule;
  let server;
  let validApiKey;

  before(function () {
    ingestModule = loadIngestModule();
    validApiKey = makeValidApiKey();
    cleanupReceipt();
  });

  after(function () {
    if (server && server.listening) {
      server.close();
    }
  });

  function startServer() {
    if (server && server.listening) {
      return Promise.resolve(server);
    }
    return new Promise((resolve) => {
      const handler = ingestModule.createIngestHandler
        ? ingestModule.createIngestHandler({ apiKeys: [validApiKey] })
        : ingestModule.handleIngest;
      server = buildServer(handler);
      server.listen(0, '127.0.0.1', () => resolve(server));
    });
  }

  it('exposes a supported platform list covering Strada, Genesys CXone, Five9, Twilio, RingCentral', function () {
    const platforms =
      (ingestModule.SUPPORTED_PLATFORMS && ingestModule.SUPPORTED_PLATFORMS.slice()) ||
      (ingestModule.supportedPlatforms && ingestModule.supportedPlatforms.slice()) ||
      [];
    assert.ok(platforms.length >= 5, 'expected at least five supported platforms');
    for (const expected of SUPPORTED_PLATFORMS) {
      assert.ok(
        platforms.map((p) => String(p).toLowerCase()).includes(expected),
        'missing supported platform: ' + expected
      );
    }
  });

  it('rejects requests without an API key', async function () {
    await startServer();
    const res = await request(server, { method: 'POST' }, makeTranscriptPayload());
    assert.strictEqual(res.statusCode, 401, 'expected 401 for missing API key');
    assert.ok(res.body && (res.body.error || res.body.message), 'expected error body');
  });

  it('rejects requests with an invalid API key', async function () {
    await startServer();
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': 'invalid_key_value' } },
      makeTranscriptPayload()
    );
    assert.strictEqual(res.statusCode, 401, 'expected 401 for invalid API key');
  });

  it('rejects payloads with an unsupported platform', async function () {
    await startServer();
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      makeTranscriptPayload({ platform: 'unknown_platform' })
    );
    assert.strictEqual(res.statusCode, 400, 'expected 400 for unsupported platform');
  });

  it('rejects payloads missing required schema fields', async function () {
    await startServer();
    const payload = makeTranscriptPayload();
    delete payload.external_call_id;
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      payload
    );
    assert.strictEqual(res.statusCode, 400, 'expected 400 for missing external_call_id');
  });

  it('rejects payloads that provide neither audio_url nor transcript', async function () {
    await startServer();
    const payload = makeTranscriptPayload();
    delete payload.transcript;
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      payload
    );
    assert.strictEqual(res.statusCode, 400, 'expected 400 when no audio or transcript supplied');
  });

  it('ingests a multi-speaker transcript and triggers the AxiRate scoring pipeline', async function () {
    await startServer();
    const payload = makeTranscriptPayload();
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      payload
    );
    assert.strictEqual(res.statusCode, 202, 'expected 202 Accepted for transcript ingest');
    assert.ok(res.body, 'expected response body');
    assert.ok(res.body.ingest_id, 'expected ingest_id in response');
    assert.ok(res.body.axirate_job_id, 'expected axirate_job_id in response');
    assert.strictEqual(res.body.status, 'accepted');
    assert.strictEqual(res.body.platform, payload.platform);
    assert.strictEqual(res.body.external_call_id, payload.external_call_id);
    assert.strictEqual(res.body.source_type, 'transcript');
  });

  it('ingests an audio URL and triggers the AxiRate scoring pipeline', async function () {
    await startServer();
    const payload = makeAudioPayload();
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      payload
    );
    assert.strictEqual(res.statusCode, 202, 'expected 202 Accepted for audio ingest');
    assert.ok(res.body, 'expected response body');
    assert.ok(res.body.ingest_id, 'expected ingest_id in response');
    assert.ok(res.body.axirate_job_id, 'expected axirate_job_id in response');
    assert.strictEqual(res.body.source_type, 'audio');
  });

  it('writes the canonical receipt to data/orchestrator/receipts/SC-UNIVERSAL-CALL-INGEST-API-01.json', async function () {
    await startServer();
    const payload = makeTranscriptPayload({ platform: 'five9' });
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      payload
    );
    assert.strictEqual(res.statusCode, 202);

    assert.ok(fs.existsSync(RECEIPT_PATH), 'receipt file must exist at ' + RECEIPT_PATH);
    const receipt = JSON.parse(fs.readFileSync(RECEIPT_PATH, 'utf8'));
    assert.strictEqual(receipt.ticket, 'SC-UNIVERSAL-CALL-INGEST-API-01');
    assert.ok(receipt.generated_at, 'receipt must include generated_at');
    assert.ok(receipt.ingest_id, 'receipt must include ingest_id');
    assert.strictEqual(receipt.ingest_id, res.body.ingest_id);
    assert.strictEqual(receipt.platform, 'five9');
    assert.strictEqual(receipt.external_call_id, payload.external_call_id);
    assert.strictEqual(receipt.axirate_job_id, res.body.axirate_job_id);
    assert.strictEqual(receipt.status, 'accepted');
    assert.ok(Array.isArray(receipt.supported_platforms));
    for (const expected of SUPPORTED_PLATFORMS) {
      assert.ok(
        receipt.supported_platforms.map((p) => String(p).toLowerCase()).includes(expected),
        'receipt supported_platforms missing ' + expected
      );
    }
  });

  it('accepts API key via Authorization Bearer header', async function () {
    await startServer();
    const res = await request(
      server,
      { method: 'POST', headers: { authorization: 'Bearer ' + validApiKey } },
      makeTranscriptPayload({ platform: 'ringcentral' })
    );
    assert.strictEqual(res.statusCode, 202, 'expected 202 with bearer auth');
  });

  it('accepts API key via x-api-key header', async function () {
    await startServer();
    const res = await request(
      server,
      { method: 'POST', headers: { 'x-api-key': validApiKey } },
      makeTranscriptPayload({ platform: 'strada' })
    );
    assert.strictEqual(res.statusCode, 202, 'expected 202 with x-api-key auth');
  });
});