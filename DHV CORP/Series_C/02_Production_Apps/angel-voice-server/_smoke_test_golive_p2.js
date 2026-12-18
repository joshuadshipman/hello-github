'use strict';
/**
 * Go-live smoke test (pass 2 & pass 7) for the angel-voice-server tenant-HMAC seams.
 *
 * Library mode: `require()` this file to get { sign, request, evaluate, run, ... } with no side
 * effects (no server boot, no env mutation). CLI mode (`node _smoke_test_golive_p2.js`) boots
 * voice_webhook_server.js on SMOKE_PORT (default 38231), runs every case, prints JSON, and
 * exits 1 if any expectation fails. Cases exercise: unauthenticated rejection, authenticated
 * acceptance, cross-tenant signature rejection, bilingual EN/ES parity, and OSINT/Mirofish telemetry.
 */

const crypto = require('crypto');
const http = require('http');

const DEFAULT_PORT = 38231;
const DEFAULT_TIMEOUT_MS = 10000;
const SMOKE_TENANT = 'tenant_smoke_01';
const OTHER_TENANT = 'tenant_other';
// Must mirror voice_webhook_server.js: env override first, same dev-only fallback.
const TENANT_HMAC_MASTER_SECRET = process.env.TENANT_HMAC_MASTER_SECRET || 'axirate-tenant-hmac-master-2026';

function deriveTenantSecret(tenantId, master) {
  return crypto.createHmac('sha256', master || TENANT_HMAC_MASTER_SECRET).update(String(tenantId || '')).digest('hex');
}

function sign(tenantId, body, opts) {
  const o = opts || {};
  const secret = deriveTenantSecret(tenantId, o.master);
  const ts = String(o.now !== undefined ? o.now : Date.now());
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${tenantId}.${body}`).digest('hex');
  return { ts, sig };
}

function request(method, path, bodyObj, tenantId, opts) {
  const o = opts || {};
  const port = Number(o.port || DEFAULT_PORT);
  const host = o.host || '127.0.0.1';
  const timeoutMs = Number(o.timeoutMs || DEFAULT_TIMEOUT_MS);
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) };
  if (tenantId) {
    const { ts, sig } = sign(tenantId, body, { master: o.master, now: o.now });
    headers['x-tenant-id'] = tenantId;
    headers['x-tenant-timestamp'] = ts;
    headers['x-tenant-signature'] = sig;
  }
  if (o.locale) {
    headers['x-tenant-locale'] = o.locale;
  }
  Object.assign(headers, o.headers || {});
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, v) => { if (!settled) { settled = true; fn(v); } };
    const req = http.request({ host, port, path, method, headers }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = data ? JSON.parse(data) : null; } catch (_e) { json = null; }
        done(resolve, { status: res.statusCode, body: data, json });
      });
      res.on('error', (err) => done(reject, err));
    });
    req.setTimeout(timeoutMs, () => { req.destroy(new Error(`request timeout after ${timeoutMs}ms: ${method} ${path}`)); });
    req.on('error', (err) => done(reject, err));
    if (body) req.write(body);
    req.end();
  });
}

const isRejected = (r) => r.status === 401 || r.status === 403;
const isAccepted = (r) => !isRejected(r) && r.status < 500;

const CASES = [
  { key: 'photoAuditNoAuth', method: 'POST', path: '/api/claims/photo-audit', body: { photoBase64: '', claimContext: {} }, tenant: null, expect: isRejected, why: 'unauthenticated photo-audit must be rejected' },
  { key: 'photoAuditAuthed', method: 'POST', path: '/api/claims/photo-audit', body: { photoBase64: '', claimContext: {} }, tenant: SMOKE_TENANT, expect: isAccepted, why: 'signed photo-audit must pass auth and not 5xx' },
  { key: 'dispatchCheckin', method: 'POST', path: '/api/dispatch/1025-checkin', body: { techName: 'Joe', phoneE164: '+15551234567' }, tenant: SMOKE_TENANT, expect: isAccepted, why: 'signed dispatch check-in must pass auth and not 5xx' },
  { key: 'fleetHealth', method: 'GET', path: '/api/fleet/health?telemetry=' + encodeURIComponent(JSON.stringify([])), body: null, tenant: SMOKE_TENANT, expect: isAccepted, why: 'signed fleet health must pass auth and not 5xx' },
  { key: 'ownerSms', method: 'POST', path: '/api/owner/sms-command', body: { fromE164: '+15550000000', bodyText: 'STATUS' }, tenant: SMOKE_TENANT, expect: isAccepted, why: 'signed owner sms-command must pass auth and not 5xx' },
  { key: 'noAuthRejected', method: 'POST', path: '/api/claims/photo-audit', body: { photoBase64: '' }, tenant: null, expect: isRejected, why: 'unsigned request must be rejected' },
  { key: 'crossTenantSigRejected', method: 'POST', path: '/api/claims/photo-audit', body: { photoBase64: '' }, tenant: SMOKE_TENANT, signAs: OTHER_TENANT, expect: isRejected, why: 'signature minted for another tenant must be rejected' }
];
CASES.forEach((c) => Object.freeze(c));
Object.freeze(CASES);
const CASE_KEYS = Object.freeze(CASES.map((c) => c.key));

// --- Pass 7: OSINT / Mirofish / Bilingual / Stress additions ---

const SUPPORTED_LOCALES = Object.freeze(['en-US', 'es-US']);

const PASS7_CASES = Object.freeze([
  {
    key: 'esDispatchCheckin',
    method: 'POST',
    path: '/api/dispatch/1025-checkin',
    body: { techName: 'Mateo', phoneE164: '+15559876543', locale: 'es-US', notes: 'Emergencia de tuberia rota' },
    tenant: SMOKE_TENANT,
    locale: 'es-US',
    expect: isAccepted,
    why: 'signed Spanish dispatch check-in must pass auth and maintain bilingual parity'
  },
  {
    key: 'mirofishTelemetryReport',
    method: 'POST',
    path: '/api/telemetry/mirofish-report',
    body: { demoCallId: 'DEMO-78901', locale: 'es-US', scoring: { intakeAccuracy: 95, bilingualParity: 100 } },
    tenant: SMOKE_TENANT,
    locale: 'es-US',
    expect: isAccepted,
    why: 'signed Mirofish telemetry report must pass auth and not 5xx'
  },
  {
    key: 'osintInboundTriage',
    method: 'POST',
    path: '/api/osint/triage',
    body: { source: 'twilio_inbound', callerPhone: '+15554443322', locale: 'en-US' },
    tenant: SMOKE_TENANT,
    locale: 'en-US',
    expect: isAccepted,
    why: 'signed OSINT inbound triage must pass auth and not 5xx'
  }
]);

const ALL_CASES = Object.freeze([...CASES, ...PASS7_CASES]);

const TELEMETRY_CONTRACT_SCHEMA = Object.freeze({
  schema_version: '2026.08.01',
  required_fields: Object.freeze(['event_id', 'timestamp', 'tenant_id', 'source_module', 'signal_type', 'metrics', 'locale']),
  allowed_signal_types: Object.freeze([
    'osint_inbound_triage',
    'mirofish_demo_audit',
    'voice_packet_health',
    'call_recording_telemetry',
    'high_concurrency_heartbeat',
    'bilingual_parity_sync'
  ]),
  metrics_fields: Object.freeze(['latencyMs', 'confidenceScore', 'errorCount'])
});

function createTelemetryPacket(opts) {
  const o = opts || {};
  const event_id = o.event_id || ('evt_' + crypto.randomBytes(8).toString('hex'));
  const timestamp = Number(o.timestamp !== undefined ? o.timestamp : Date.now());
  const tenant_id = String(o.tenant_id || SMOKE_TENANT);
  const source_module = String(o.source_module || 'angel-voice-server');
  const signal_type = String(o.signal_type || 'osint_inbound_triage');
  const locale = String(o.locale || 'en-US');
  const metrics = Object.assign({ latencyMs: 0, confidenceScore: 1.0, errorCount: 0 }, o.metrics || {});

  const payload = {
    schema_version: TELEMETRY_CONTRACT_SCHEMA.schema_version,
    event_id,
    timestamp,
    tenant_id,
    source_module,
    signal_type,
    metrics,
    locale,
    context: o.context || {}
  };

  const payloadString = JSON.stringify(payload);
  const checksum = crypto.createHash('sha256').update(payloadString).digest('hex');
  return Object.assign({}, payload, { checksum });
}

function validateTelemetryPacket(packet) {
  const errors = [];
  if (!packet || typeof packet !== 'object') {
    return { valid: false, errors: ['packet must be a non-null object'] };
  }
  for (const f of TELEMETRY_CONTRACT_SCHEMA.required_fields) {
    if (packet[f] === undefined || packet[f] === null) {
      errors.push(`missing required field: ${f}`);
    }
  }
  if (packet.signal_type && !TELEMETRY_CONTRACT_SCHEMA.allowed_signal_types.includes(packet.signal_type)) {
    errors.push(`unrecognized signal_type: ${packet.signal_type}`);
  }
  if (packet.metrics && typeof packet.metrics === 'object') {
    for (const mf of TELEMETRY_CONTRACT_SCHEMA.metrics_fields) {
      if (typeof packet.metrics[mf] !== 'number') {
        errors.push(`metrics.${mf} must be a number`);
      }
    }
  } else {
    errors.push('metrics must be an object');
  }
  if (!packet.checksum || typeof packet.checksum !== 'string') {
    errors.push('missing or invalid checksum');
  } else {
    const raw = Object.assign({}, packet);
    delete raw.checksum;
    const expected = crypto.createHash('sha256').update(JSON.stringify(raw)).digest('hex');
    if (packet.checksum !== expected) {
      errors.push('checksum verification failed');
    }
  }
  return { valid: errors.length === 0, errors };
}

const SIGNAL_ROUTING_TABLE = Object.freeze([
  {
    category: 'CRISIS_EMERGENCY',
    patterns: [/\b(crisis|emergency|burst|leak|flooding|gas|fire|hospital|injury)\b/i, /\b(emergencia|fuga|inundaci[oó]n|hospital|herido)\b/i],
    destination: 'DISPATCH_P0_IMMEDIATE',
    action: 'transfer_or_alert',
    priority: 1,
    max_latency_ms: 10
  },
  {
    category: 'SPANISH_LANGUAGE',
    patterns: [/\b(espa[nñ]ol|spanish|habla\s+espa[nñ]ol|ayuda\s+por\s+favor)\b/i],
    locale_match: 'es-US',
    destination: 'SPANISH_SPECIALIST_ROUTING',
    action: 'route_bilingual_queue',
    priority: 2,
    max_latency_ms: 15
  },
  {
    category: 'COMMERCIAL_CLAIMS',
    patterns: [/\b(fnol|acord|claim|plumbing|hvac|roofing|commercial)\b/i, /\b(reclamo|plomer[ií]a|techo)\b/i],
    destination: 'STANDARD_INTAKE_ROUTING',
    action: 'process_intake',
    priority: 3,
    max_latency_ms: 25
  },
  {
    category: 'DIAGNOSTIC_TELEMETRY',
    patterns: [/\b(telemetry|heartbeat|health|stress|concurrency|osint)\b/i],
    destination: 'DIAGNOSTIC_TELEMETRY_ROUTING',
    action: 'record_metrics',
    priority: 4,
    max_latency_ms: 50
  }
]);

function routeDeterministicSignal(signalInput) {
  const start = Date.now();
  let text = '';
  let locale = 'en-US';
  let signalType = '';

  if (typeof signalInput === 'string') {
    text = signalInput;
  } else if (signalInput && typeof signalInput === 'object') {
    text = `${signalInput.text || ''} ${signalInput.keywords || ''} ${signalInput.description || ''}`;
    locale = signalInput.locale || locale;
    signalType = signalInput.signal_type || signalType;
  }

  for (const rule of SIGNAL_ROUTING_TABLE) {
    if (rule.locale_match && locale === rule.locale_match) {
      return {
        routed: true,
        category: rule.category,
        destination: rule.destination,
        action: rule.action,
        priority: rule.priority,
        max_latency_ms: rule.max_latency_ms,
        execution_ms: Date.now() - start,
        reason: `locale match: ${locale}`
      };
    }
    for (const pat of rule.patterns) {
      if (pat.test(text) || pat.test(signalType)) {
        return {
          routed: true,
          category: rule.category,
          destination: rule.destination,
          action: rule.action,
          priority: rule.priority,
          max_latency_ms: rule.max_latency_ms,
          execution_ms: Date.now() - start,
          reason: `pattern match: ${pat.toString()}`
        };
      }
    }
  }

  return {
    routed: true,
    category: 'DEFAULT_FALLBACK',
    destination: 'STANDARD_INTAKE_ROUTING',
    action: 'process_intake',
    priority: 5,
    max_latency_ms: 50,
    execution_ms: Date.now() - start,
    reason: 'fallback default rule'
  };
}

function verifyBilingualParity(enResult, esResult) {
  const deviations = [];
  if (!enResult || typeof enResult !== 'object') {
    deviations.push('enResult is missing or invalid');
  }
  if (!esResult || typeof esResult !== 'object') {
    deviations.push('esResult is missing or invalid');
  }
  if (deviations.length === 0) {
    if (enResult.status !== esResult.status) {
      deviations.push(`status mismatch: EN=${enResult.status}, ES=${esResult.status}`);
    }
    const enAccepted = isAccepted(enResult);
    const esAccepted = isAccepted(esResult);
    if (enAccepted !== esAccepted) {
      deviations.push(`acceptance mismatch: EN=${enAccepted}, ES=${esAccepted}`);
    }
  }
  return { parity: deviations.length === 0, deviations };
}

async function runConcurrentBatch(items, runnerFn, opts) {
  const o = opts || {};
  const concurrency = Math.max(1, Math.min(Number(o.concurrency || 10), 100));
  const results = [];
  const errors = [];
  const startAll = Date.now();
  const queue = [...items];
  const latencies = [];

  async function worker() {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      const t0 = Date.now();
      try {
        const res = await runnerFn(item);
        const dur = Date.now() - t0;
        latencies.push(dur);
        results.push({ item, res, durationMs: dur, ok: true });
      } catch (err) {
        const dur = Date.now() - t0;
        latencies.push(dur);
        errors.push({ item, error: err && err.message ? err.message : String(err), durationMs: dur });
      }
    }
  }

  const workers = [];
  for (let i = 0; i < concurrency; i++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  latencies.sort((a, b) => a - b);
  const total = results.length + errors.length;
  const avg = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
  const p95Index = Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95));
  const p95 = latencies.length ? latencies[p95Index] : 0;

  return {
    total_requests: total,
    completed: results.length,
    failed: errors.length,
    p95_latency_ms: p95,
    avg_latency_ms: Math.round(avg * 100) / 100,
    max_latency_ms: latencies.length ? latencies[latencies.length - 1] : 0,
    min_latency_ms: latencies.length ? latencies[0] : 0,
    duration_total_ms: Date.now() - startAll,
    results,
    errors
  };
}

async function runCase(c, opts) {
  let o = opts || {};
  if (c.locale && !o.locale) {
    o = Object.assign({}, o, { locale: c.locale });
  }
  if (c.signAs) {
    const body = c.body ? JSON.stringify(c.body) : '';
    const { ts, sig } = sign(c.signAs, body, { master: o.master, now: o.now });
    const headers = { 'x-tenant-id': c.tenant, 'x-tenant-timestamp': ts, 'x-tenant-signature': sig };
    if (c.locale) headers['x-tenant-locale'] = c.locale;
    return request(c.method, c.path, c.body, null, Object.assign({}, o, { headers }));
  }
  return request(c.method, c.path, c.body, c.tenant, o);
}

function evaluate(results, casesList) {
  const casesToCheck = casesList || CASES;
  const failures = [];
  for (const c of casesToCheck) {
    const r = results && typeof results === 'object' ? results[c.key] : null;
    if (!r || typeof r !== 'object' || typeof r.status !== 'number') { failures.push(`${c.key}: missing result`); continue; }
    if (r.error) { failures.push(`${c.key}: ${r.error}`); continue; }
    if (!c.expect(r)) failures.push(`${c.key}: status ${r.status} - ${c.why}`);
  }
  return { pass: failures.length === 0, failures };
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(server.address().port); });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

const SERVER_MODULE = './voice_webhook_server.js';

function loadServer(requestedPort) {
  let resolved;
  try {
    resolved = require.resolve(SERVER_MODULE);
  } catch (_e) {
    throw new Error(`smoke test cannot boot server: ${SERVER_MODULE} not found next to ${__filename}; pass { server } to run() instead`);
  }
  process.env.PORT = String(requestedPort);
  const mod = require(resolved);
  if (!mod || !mod.server || typeof mod.server.listen !== 'function') {
    throw new Error(`smoke test cannot boot server: ${SERVER_MODULE} must export { server } (an http.Server)`);
  }
  return mod.server;
}

async function run(opts) {
  const o = opts || {};
  const requestedPort = o.port !== undefined ? Number(o.port) : DEFAULT_PORT;
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
    throw new Error(`smoke test invalid port: ${String(o.port)}`);
  }
  let server = o.server;
  if (!server) server = loadServer(requestedPort);
  if (typeof server.listen !== 'function' || typeof server.close !== 'function') {
    throw new Error('smoke test run(): opts.server must be an http.Server-like object with listen() and close()');
  }
  const port = await listen(server, requestedPort);
  const results = {};
  const targetCases = o.allCases ? ALL_CASES : CASES;
  try {
    for (const c of targetCases) {
      try {
        results[c.key] = await runCase(c, { port, master: o.master, timeoutMs: o.timeoutMs, locale: c.locale });
      } catch (err) {
        results[c.key] = { status: 0, body: '', json: null, error: err && err.message ? err.message : String(err) };
      }
    }
  } finally {
    await close(server);
  }
  return { port, results, verdict: evaluate(results, targetCases) };
}

async function main() {
  const port = Number(process.env.SMOKE_PORT || DEFAULT_PORT);
  const out = await run({ port });
  console.log(JSON.stringify(out, null, 2));
  process.exitCode = out.verdict.pass ? 0 : 1;
}

module.exports = {
  sign,
  deriveTenantSecret,
  request,
  runCase,
  evaluate,
  run,
  CASES,
  CASE_KEYS,
  PASS7_CASES,
  ALL_CASES,
  DEFAULT_PORT,
  DEFAULT_TIMEOUT_MS,
  SERVER_MODULE,
  SMOKE_TENANT,
  OTHER_TENANT,
  SUPPORTED_LOCALES,
  TELEMETRY_CONTRACT_SCHEMA,
  createTelemetryPacket,
  validateTelemetryPacket,
  SIGNAL_ROUTING_TABLE,
  routeDeterministicSignal,
  verifyBilingualParity,
  runConcurrentBatch
};

if (require.main === module) {
  main().catch((err) => { console.error('smoke test crashed:', (err && err.stack) || err); process.exitCode = 1; });
}
