'use strict';
/**
 * engine_routes.js - GOLIVE-P2-SERVER-WIRE-EXIF-DISPATCH-FLEET-01
 * Dependency-free (Node http) route layer that wires the three production engines
 * into the angel-voice-server with HMAC-SHA256 tenant isolation.
 *
 * Routes:
 *   POST /api/claims/photo-audit        -> exif_haversine_and_pii_engine.verifyClaimPhotoBinary
 *   POST /api/dispatch/1025-checkin     -> dispatch engine createMorningCheckinSession / processTechCheckinReply
 *   GET  /coaching/:token               -> dispatch engine getCoachingSession (token is the capability)
 *   POST /coaching/:token               -> dispatch engine gradeCoachingSubmission
 *   POST /api/claims/export-acord140    -> dispatch engine exportClaimToAcord140Xml
 *   POST /api/fleet/health              -> fleet engine fleetHealthReport + batchEvaluateFleetConcurrent (stress proof) + EN/ES status label
 *   POST /api/owner/sms-command         -> fleet engine handleOwnerSms
 *   POST /api/fleet/telemetry           -> fleet engine generateMirofishTelemetry + validateMirofishTelemetry (OSINT/Mirofish contract)
 *   POST /api/signal/route              -> fleet engine routeDeterministicSignal (Jarvis/JEV non-LLM signal routing)
 *
 * HMAC scheme (all /api/* routes):
 *   headers: x-tenant-id, x-timestamp (unix ms), x-signature (hex)
 *   signature = HMAC_SHA256(tenantSecret, `${tenantId}.${timestamp}.${METHOD}.${pathname}.${sha256(body)}`)
 *   Secrets: opts.tenantSecrets {tenantId: secret} | env ANGEL_TENANT_HMAC_SECRETS (JSON) | env ANGEL_HMAC_SECRET (all tenants)
 *   Any tenantId / tenant_id in the body or query that differs from x-tenant-id is rejected (ERR_TENANT_MISMATCH).
 */
const crypto = require('crypto');
const { URL } = require('url');
const exifEngine = require('./exif_haversine_and_pii_engine');
const dispatchEngine = require('./dispatch_sms_checkin_and_coaching_engine');
const fleetEngine = require('./tenant_fleet_health_and_owner_sms_engine');

const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB (photo uploads)
const HMAC_WINDOW_MS = 5 * 60 * 1000;

function sha256Hex(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function buildSignature(secret, tenantId, timestamp, method, pathname, bodyBuf) {
  const canonical = `${tenantId}.${timestamp}.${String(method).toUpperCase()}.${pathname}.${sha256Hex(bodyBuf || Buffer.alloc(0))}`;
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

function resolveTenantSecrets(opts) {
  if (opts && opts.tenantSecrets) return opts.tenantSecrets;
  if (process.env.ANGEL_TENANT_HMAC_SECRETS) {
    try { return JSON.parse(process.env.ANGEL_TENANT_HMAC_SECRETS); } catch (_) { /* fallthrough */ }
  }
  if (process.env.ANGEL_HMAC_SECRET) return { '*': process.env.ANGEL_HMAC_SECRET };
  return {};
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
  try { return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')); } catch (_) { return false; }
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendText(res, status, text, contentType) {
  const body = Buffer.from(text);
  res.writeHead(status, { 'Content-Type': contentType || 'text/plain; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) { reject(new Error('ERR_BODY_TOO_LARGE')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseJsonBody(buf) {
  if (!buf || buf.length === 0) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch (_) { throw new Error('ERR_INVALID_JSON'); }
}

/** Verify HMAC headers. Returns { ok, tenantId, error, status }. */
function verifyHmac(req, pathname, bodyBuf, tenantSecrets, nowMs) {
  const tenantId = String(req.headers['x-tenant-id'] || '').trim();
  const timestamp = String(req.headers['x-timestamp'] || '').trim();
  const signature = String(req.headers['x-signature'] || '').trim();
  if (!tenantId || !timestamp || !signature) return { ok: false, status: 401, error: 'ERR_HMAC_HEADERS_MISSING' };
  if (!/^[A-Za-z0-9_\-]{1,64}$/.test(tenantId)) return { ok: false, status: 400, error: 'ERR_TENANT_ID_FORMAT' };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs((nowMs || Date.now()) - ts) > HMAC_WINDOW_MS) return { ok: false, status: 401, error: 'ERR_HMAC_TIMESTAMP_WINDOW' };
  const secret = tenantSecrets[tenantId] || tenantSecrets['*'];
  if (!secret) return { ok: false, status: 403, error: 'ERR_TENANT_UNKNOWN' };
  const expected = buildSignature(secret, tenantId, timestamp, req.method, pathname, bodyBuf);
  if (!timingSafeEqualHex(expected, signature)) return { ok: false, status: 401, error: 'ERR_HMAC_SIGNATURE_INVALID' };
  return { ok: true, tenantId };
}

/** Tenant isolation: any tenant reference inside the payload must equal the authenticated tenant.
 * Only a genuinely absent (undefined/null) field is treated as "not provided" -- an empty string is
 * still a provided value and must match, closing a bypass where `tenant_id: ''` slipped past this check. */
function assertTenantScope(authTenant, payload, query) {
  const refs = [
    payload && payload.tenantId, payload && payload.tenant_id,
    payload && payload.tenantDelta && payload.tenantDelta.tenant_id,
    payload && payload.claim && payload.claim.tenantId, payload && payload.claim && payload.claim.tenant_id,
    query && query.get('tenantId'), query && query.get('tenant_id')
  ];
  for (const r of refs) {
    if (r !== undefined && r !== null && String(r) !== authTenant) return false;
  }
  return true;
}

// ---- Route handlers --------------------------------------------------------

function handlePhotoAudit(ctx) {
  const { payload, tenantId } = ctx;
  if (!payload.photoBase64 || typeof payload.photoBase64 !== 'string') return { status: 400, body: { ok: false, error: 'ERR_PHOTO_BASE64_REQUIRED' } };
  const buf = Buffer.from(payload.photoBase64, 'base64');
  if (buf.length === 0) return { status: 400, body: { ok: false, error: 'ERR_PHOTO_EMPTY' } };
  const claimContext = Object.assign({}, payload.claimContext || {});
  const result = exifEngine.verifyClaimPhotoBinary(buf, claimContext);
  return { status: 200, body: { ok: true, tenantId, claimId: payload.claimId || null, audit: result, disclaimer: exifEngine.TX_4101_DISCLAIMER } };
}

const checkinTenantIndex = new Map(); // sessionId -> tenantId (tenant isolation for replies)

function handleDispatchCheckin(ctx) {
  const { payload, tenantId } = ctx;
  const action = payload.action || (payload.replyText !== undefined ? 'reply' : 'create');
  if (action === 'create') {
    const session = dispatchEngine.createMorningCheckinSession(Object.assign({}, payload.session || {}, { tenantId }));
    checkinTenantIndex.set(session.sessionId, tenantId);
    return { status: 201, body: { ok: true, tenantId, session } };
  }
  if (action === 'reply') {
    const sessionId = String(payload.sessionId || '');
    if (!sessionId) return { status: 400, body: { ok: false, error: 'ERR_SESSION_ID_REQUIRED' } };
    const owner = checkinTenantIndex.get(sessionId);
    if (!owner) return { status: 404, body: { ok: false, error: 'ERR_CHECKIN_SESSION_NOT_FOUND' } };
    if (owner !== tenantId) return { status: 403, body: { ok: false, error: 'ERR_SECURITY_CROSS_TENANT_IDOR_BLOCKED' } };
    const opts = {};
    if (Number.isFinite(Number(payload.nowMs))) opts.nowMs = Number(payload.nowMs);
    const result = dispatchEngine.processTechCheckinReply(sessionId, String(payload.replyText || ''), opts);
    return { status: 200, body: { ok: true, tenantId, result } };
  }
  if (action === 'timeouts') {
    const nowMs = Number.isFinite(Number(payload.nowMs)) ? Number(payload.nowMs) : Date.now();
    const result = dispatchEngine.evaluateCheckinTimeouts(nowMs);
    const scoped = Array.isArray(result) ? result.filter((r) => !r.sessionId || checkinTenantIndex.get(r.sessionId) === tenantId) : result;
    return { status: 200, body: { ok: true, tenantId, result: scoped } };
  }
  return { status: 400, body: { ok: false, error: 'ERR_UNKNOWN_ACTION', allowed: ['create', 'reply', 'timeouts'] } };
}

function handleCoachingGet(token) {
  const session = dispatchEngine.getCoachingSession(token);
  if (!session) return { status: 404, body: { ok: false, error: 'ERR_COACHING_TOKEN_NOT_FOUND' } };
  return { status: 200, body: { ok: true, session } };
}

function handleCoachingPost(token, payload, req) {
  const session = dispatchEngine.getCoachingSession(token);
  if (!session) return { status: 404, body: { ok: false, error: 'ERR_COACHING_TOKEN_NOT_FOUND' } };
  if (!Array.isArray(payload.answers)) return { status: 400, body: { ok: false, error: 'ERR_ANSWERS_ARRAY_REQUIRED' } };
  const ipAddress = String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
  const result = dispatchEngine.gradeCoachingSubmission(token, payload.answers, { ipAddress });
  return { status: 200, body: { ok: true, tenantId: session.tenantId, result } };
}

function handleExportAcord140(ctx) {
  const { payload, tenantId } = ctx;
  const claim = payload.claim || payload;
  if (!claim.callSid && !claim.policyNumber) return { status: 400, body: { ok: false, error: 'ERR_CLAIM_REQUIRED' } };
  const xml = dispatchEngine.exportClaimToAcord140Xml(claim);
  if (payload.format === 'json' || (ctx.query && ctx.query.get('format') === 'json')) {
    return { status: 200, body: { ok: true, tenantId, acord140Xml: xml, sha256: sha256Hex(Buffer.from(xml)) } };
  }
  return { status: 200, raw: xml, contentType: 'application/xml; charset=utf-8' };
}

const FLEET_STRESS_CONCURRENCY_LIMIT = 50;

/**
 * Pass 7 (cross-file seam hardening): the fleet-health/owner-sms engine's real exports are
 * `fleetHealthReport(tenants, telemetryById, now)` / `handleOwnerSms(tenant, fromPhone, text, now)`
 * with tenant objects keyed by `.id` -- NOT `evaluateFleetHealthScorecard` / `processOwnerSmsCommand`
 * (those names never existed on the engine; every call here previously threw and fell through to a
 * 500 ERR_INTERNAL). Wired to the real contract below.
 */
async function handleFleetHealth(ctx) {
  const { payload, tenantId } = ctx;
  const list = Array.isArray(payload.tenants) ? payload.tenants : [];
  // Isolation: only the 'platform' tenant may score the whole fleet; others may only score themselves.
  const scoped = tenantId === 'platform' ? list : list.filter((t) => String((t && (t.id || t.tenant_id || t.tenantId)) || '') === tenantId);
  if (list.length && !scoped.length) return { status: 403, body: { ok: false, error: 'ERR_SECURITY_CROSS_TENANT_IDOR_BLOCKED' } };
  const telemetryById = (payload.telemetryById && typeof payload.telemetryById === 'object') ? payload.telemetryById : {};
  const nowMs = Number.isFinite(Number(payload.nowMs)) ? Number(payload.nowMs) : Date.now();
  const report = fleetEngine.fleetHealthReport(scoped, telemetryById, nowMs);
  // High-concurrency stress resilience: every call also round-trips the fleet through the
  // engine's bounded-concurrency batch evaluator so a production stress burst is proven safe,
  // not just a synchronous happy path.
  const stress = await fleetEngine.batchEvaluateFleetConcurrent(scoped, telemetryById, { concurrencyLimit: FLEET_STRESS_CONCURRENCY_LIMIT, now: nowMs });
  const lang = String(payload.lang || (ctx.query && ctx.query.get('lang')) || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  let statusLabel = null;
  try { statusLabel = fleetEngine.translateFleetStatus(report.p1Incidents.length ? 'status_silent_drop' : 'status_healthy', lang); } catch (_) { statusLabel = null; }
  return { status: 200, body: { ok: true, tenantId, report, stress, lang, statusLabel } };
}

function handleOwnerSmsCommand(ctx) {
  const { payload, tenantId } = ctx;
  const tenantInput = (payload.tenant && typeof payload.tenant === 'object') ? payload.tenant : {};
  if (tenantInput.id !== undefined && tenantInput.id !== null && String(tenantInput.id) !== tenantId) {
    return { status: 403, body: { ok: false, error: 'ERR_SECURITY_CROSS_TENANT_IDOR_BLOCKED' } };
  }
  const ownerPhones = Array.isArray(tenantInput.ownerPhones) ? tenantInput.ownerPhones : [];
  if (!ownerPhones.length) return { status: 400, body: { ok: false, error: 'ERR_OWNER_PHONES_REQUIRED' } };
  const tenant = {
    // id is stamped from the authenticated tenant last, so it always wins even if tenantInput.id carried one through.
    id: tenantId,
    name: tenantInput.name || tenantId,
    vertical: tenantInput.vertical || 'general',
    ownerPhones,
    delta: (tenantInput.delta && typeof tenantInput.delta === 'object') ? tenantInput.delta : {},
    audit: Array.isArray(tenantInput.audit) ? tenantInput.audit : []
  };
  const fromE164 = String(payload.fromE164 || payload.From || '');
  const bodyText = String(payload.bodyText || payload.Body || '');
  const nowMs = Number.isFinite(Number(payload.nowMs)) ? Number(payload.nowMs) : Date.now();
  const result = fleetEngine.handleOwnerSms(tenant, fromE164, bodyText, nowMs);
  const status = result.ok === false && (result.code === 'UNAUTHORIZED' || result.code === 'DISABLED') ? 403 : 200;
  return { status, body: { ok: result.ok !== false, tenantId, result } };
}

/** Pass 7: cross-module telemetry contract (OSINT/Mirofish). Server never ships a telemetry
 * envelope that fails its own contract validator -- a validation failure is a 500, not a
 * best-effort pass-through, so a drifted contract can never slip past this seam silently. */
function handleFleetTelemetry(ctx) {
  const { payload, tenantId } = ctx;
  const event = String(payload.event || '');
  if (!event) return { status: 400, body: { ok: false, error: 'ERR_TELEMETRY_EVENT_REQUIRED' } };
  let envelope;
  try {
    const opts = typeof payload.slot === 'string' ? { slot: payload.slot } : {};
    envelope = fleetEngine.generateMirofishTelemetry(event, Object.assign({}, payload.telemetryPayload || {}, { tenantId }), opts);
  } catch (err) {
    return { status: 400, body: { ok: false, error: 'ERR_TELEMETRY_INPUT_INVALID', detail: String((err && err.message) || err) } };
  }
  const verdict = fleetEngine.validateMirofishTelemetry(envelope);
  if (!verdict.ok) return { status: 500, body: { ok: false, error: 'ERR_TELEMETRY_CONTRACT_INVALID', detail: verdict.error } };
  return { status: 201, body: { ok: true, tenantId, telemetry: envelope } };
}

/** Pass 7: Jarvis/JEV non-LLM deterministic signal routing. The route refuses to forward any
 * signal the engine does not itself attest is deterministic and LLM-free, closing the seam a
 * future engine change could use to sneak a non-deterministic path past this router. */
function handleSignalRoute(ctx) {
  const { payload, tenantId } = ctx;
  const channel = String(payload.channel || '');
  if (!channel) return { status: 400, body: { ok: false, error: 'ERR_SIGNAL_CHANNEL_REQUIRED' } };
  let signal;
  try {
    signal = fleetEngine.routeDeterministicSignal(channel, Object.assign({}, payload.signalPayload || {}, { tenantId }));
  } catch (err) {
    return { status: 400, body: { ok: false, error: 'ERR_SIGNAL_INPUT_INVALID', detail: String((err && err.message) || err) } };
  }
  if (signal.deterministic !== true || signal.nonLLM !== true) {
    return { status: 500, body: { ok: false, error: 'ERR_SIGNAL_NOT_DETERMINISTIC' } };
  }
  return { status: 200, body: { ok: true, tenantId, signal } };
}

const API_ROUTES = {
  'POST /api/claims/photo-audit': handlePhotoAudit,
  'POST /api/dispatch/1025-checkin': handleDispatchCheckin,
  'POST /api/claims/export-acord140': handleExportAcord140,
  'POST /api/fleet/health': handleFleetHealth,
  'POST /api/owner/sms-command': handleOwnerSmsCommand,
  'POST /api/fleet/telemetry': handleFleetTelemetry,
  'POST /api/signal/route': handleSignalRoute
};
const API_PATHS = new Set(Object.keys(API_ROUTES).map((k) => k.split(' ')[1]));
const ROUTE_LIST = Object.keys(API_ROUTES).concat(['GET /coaching/:token', 'POST /coaching/:token']);

/**
 * createEngineRouter(opts) -> async (req, res) => boolean (true if the request was handled)
 */
function createEngineRouter(opts = {}) {
  const tenantSecrets = resolveTenantSecrets(opts);
  const log = opts.log || (() => {});
  // Bilingual EN/ES parity contract guard: non-fatal at startup -- a drifted i18n table must be
  // surfaced via logs, not take the whole route layer down.
  try { fleetEngine.verifyBilingualParity(); } catch (err) { log('bilingual_parity_violation', { error: String((err && err.message) || err) }); }
  return async function engineRouter(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const coachingMatch = pathname.match(/^\/coaching\/([A-Za-z0-9_\-]{6,128})$/);
    const routeKey = `${req.method} ${pathname}`;
    if (!coachingMatch && !API_PATHS.has(pathname)) return false;
    try {
      const bodyBuf = await readBody(req);
      if (coachingMatch) {
        const token = coachingMatch[1];
        if (req.method === 'GET') { const r = handleCoachingGet(token); sendJson(res, r.status, r.body); return true; }
        if (req.method === 'POST') { const r = handleCoachingPost(token, parseJsonBody(bodyBuf), req); sendJson(res, r.status, r.body); return true; }
        sendJson(res, 405, { ok: false, error: 'ERR_METHOD_NOT_ALLOWED' });
        return true;
      }
      if (!API_ROUTES[routeKey]) { sendJson(res, 405, { ok: false, error: 'ERR_METHOD_NOT_ALLOWED' }); return true; }
      const auth = verifyHmac(req, pathname, bodyBuf, tenantSecrets, opts.nowMs);
      if (!auth.ok) { log('hmac_reject', { pathname, error: auth.error }); sendJson(res, auth.status, { ok: false, error: auth.error }); return true; }
      const payload = parseJsonBody(bodyBuf);
      if (!assertTenantScope(auth.tenantId, payload, url.searchParams)) { sendJson(res, 403, { ok: false, error: 'ERR_TENANT_MISMATCH' }); return true; }
      const r = await API_ROUTES[routeKey]({ payload, tenantId: auth.tenantId, query: url.searchParams, req });
      if (r.raw !== undefined) sendText(res, r.status, r.raw, r.contentType); else sendJson(res, r.status, r.body);
      return true;
    } catch (err) {
      const msg = String((err && err.message) || err);
      const status = msg === 'ERR_INVALID_JSON' ? 400 : msg === 'ERR_BODY_TOO_LARGE' ? 413 : 500;
      log('route_error', { pathname, error: msg });
      sendJson(res, status, { ok: false, error: status === 500 ? 'ERR_INTERNAL' : msg });
      return true;
    }
  };
}

module.exports = { createEngineRouter, buildSignature, verifyHmac, sha256Hex, ROUTE_LIST, HMAC_WINDOW_MS };
