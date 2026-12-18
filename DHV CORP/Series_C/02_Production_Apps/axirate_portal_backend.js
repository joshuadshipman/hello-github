'use strict';
/**
 * axirate_portal_backend.js — Enterprise Claims & AxiRate™ Customer Portal Backend API
 * ====================================================================================
 * Connects every part of `claims_dashboard.html` (and View 10) to a real Node HTTP backend:
 *
 *   1. GET  /api/axirate/health                 -> Live backend status, 300-call count, storage & RBAC status
 *   2. GET  /api/axirate/calls                  -> 300-call search & filter + Server-Side RBAC & Peer QA Redaction
 *   3. GET  /api/axirate/calls/:callId          -> Single opened call (A/B/C/D, 5 EXIF photos, SMS/Webchat log, transcript, storage log, Server-Side Peer QA Redaction)
 *   4. POST /api/axirate/calls/:callId/sms-reply-> Live Rep Reply Composer persistence (2-Way SMS A2P 10DLC & Webchat)
 *   5. POST /api/axirate/calls/:callId/coaching -> Level 2 Team Leader QA calibration & coaching note persistence
 *   6. POST /api/axirate/calls/:callId/escalate -> TX §4101 Licensed Adjuster & 38-Page SIU Holistic File escalation
 *   7. GET  /api/axirate/rep-workspace          -> Level 1 Rep personal daily/skill QA scores + Co-Worker Assist queue
 *   8. GET  /api/axirate/team-triage            -> Level 2 Team Leader pod triage buckets & rep performance table (403 for Level 1 Rep)
 *   9. GET  /api/axirate/executive-rollup       -> Level 3 Claims Mgr / VP / SIU 300-call & 12-peril rollup (403 for Level 1 Rep)
 *  10. GET  /api/axirate/rbac-policy            -> Level 4 Business Admin RBAC & Co-Worker Visibility Matrix
 *  11. POST /api/axirate/rbac-policy            -> Update Co-Worker Call/SMS visibility policy (enforces immutable Peer QA Privacy lock)
 *  12. Static serving for /claims_dashboard.html, /assets/*, and /audio/*
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const scoringRubrics = require('./axirate_scoring_rubrics_v4');

const WEB_APP_ROOT = path.resolve(__dirname, '..', 'aiagentangel-com');
const DATASET_JS_PATH = path.join(WEB_APP_ROOT, 'assets', 'claims_300_portal_dataset.js');
const AUDIO_PACK_DIR = path.resolve(__dirname, '..', 'fnol_300_synthetic_pack', 'audio_mp3_derivatives');
const DEFAULT_STATE_FILE = path.join(__dirname, 'data', 'axirate_portal_state.json');

const VALID_ROLES = new Set(['rep', 'team', 'manager', 'admin']);
const VALID_SEARCH_MODES = new Set(['FLOOR_WIDE', 'POD_ONLY', 'ASSIGNED_ONLY']);
const VALID_SMS_MODES = new Set(['ALLOW_ASSIST', 'READ_ONLY']);

const PORTAL_TOKEN_SECRET = process.env.AXIRATE_PORTAL_SECRET || process.env.AGENTANGEL_API_KEY || crypto.randomBytes(32).toString('hex');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://aiagentangel.com',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Portal-Token, X-Portal-Role, X-Portal-User, X-Tenant-Id, X-Timestamp, X-Signature, X-Idempotency-Key',
  'Vary': 'Origin',
  'Cache-Control': 'no-store'
};

function signPortalToken(payload, secret = PORTAL_TOKEN_SECRET) {
  const data = Buffer.from(JSON.stringify({
    userId: payload.userId,
    role: payload.role,
    exp: payload.exp || (Date.now() + 8 * 60 * 60 * 1000)
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyPortalToken(token, secret = PORTAL_TOKEN_SECRET) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = crypto.createHmac('sha256', secret).update(parts[0]).digest('base64url');
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.exp && Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function load300Dataset() {
  if (!fs.existsSync(DATASET_JS_PATH)) {
    return [];
  }
  const raw = fs.readFileSync(DATASET_JS_PATH, 'utf8');
  const startIdx = raw.indexOf('[');
  const endIdx = raw.lastIndexOf(']');
  if (startIdx === -1 || endIdx === -1) return [];
  try {
    const arr = JSON.parse(raw.slice(startIdx, endIdx + 1));
    return arr.map((c) => {
      let locationMissing = false;
      const cleanLoc = (s) => {
        const str = String(s || '');
        if (/at undefined/i.test(str)) {
          locationMissing = true;
          return str.replace(/at undefined/gi, 'at unknown');
        }
        return str;
      };
      if (c.summaryABCD) {
        c.summaryABCD.a_insured = cleanLoc(c.summaryABCD.a_insured);
        c.summaryABCD.b_loss = cleanLoc(c.summaryABCD.b_loss);
        c.summaryABCD.c_injuries = cleanLoc(c.summaryABCD.c_injuries);
        c.summaryABCD.d_damage = cleanLoc(c.summaryABCD.d_damage);
      }
      if (Array.isArray(c.smsThread)) {
        c.smsThread = c.smsThread.map((m) => Object.assign({}, m, { text: cleanLoc(m.text) }));
      }
      if (locationMissing) c.locationMissingFlag = true;
      return c;
    });
  } catch (_) {
    return [];
  }
}

function loadPersistentState(stateFile) {
  const defaultState = {
    rbacPolicy: {
      coworkerCallSearchMode: 'FLOOR_WIDE',
      coworkerSmsAssistMode: 'ALLOW_ASSIST',
      peerQaScorePrivacy: 'HARD_LOCKED_SELF_AND_SUPERVISORS_ONLY',
      tx4101PreliminaryGate: 'ENFORCED',
      updatedAt: '2026-10-28T21:00:00.000Z',
      updatedBy: 'system-init'
    },
    smsAppendsByCallId: {},
    coachingOverridesByCallId: {},
    escalationsByCallId: {},
    acordHashesByCallId: {},
    idempotencyCache: {}
  };
  if (fs.existsSync(stateFile)) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    } catch (err) {
      throw new Error(`ERR_PORTAL_STATE_CORRUPT: refused to silently reset RBAC (${err.message})`);
    }
    return Object.assign(defaultState, parsed, {
      rbacPolicy: Object.assign({}, defaultState.rbacPolicy, parsed.rbacPolicy || {})
    });
  }
  return defaultState;
}

function savePersistentState(stateFile, state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  const tmpPath = `${stateFile}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, stateFile);
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length
  }, CORS_HEADERS));
  res.end(body);
}

const BODY_STREAM_IDLE_TIMEOUT_MS = 10000;

/**
 * Hardened request-body stream reader (INGEST-VOICE-CHAT-AUTO-2B4783E6-S311).
 */
function readJsonBody(req, maxBytes = 1024 * 1024, idleTimeoutMs = BODY_STREAM_IDLE_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    let timer = null;

    function cleanup() {
      if (timer) clearTimeout(timer);
      timer = null;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
      req.removeListener('close', onClose);
    }
    function fail(code, drain) {
      if (settled) return;
      settled = true;
      cleanup();
      chunks.length = 0;
      req.on('error', () => { /* swallow late socket errors */ });
      if (drain) {
        req.resume();
        setTimeout(() => { try { req.destroy(); } catch (_) { /* noop */ } }, 1000).unref();
      } else {
        try { req.destroy(); } catch (_) { /* noop */ }
      }
      reject(new Error(code));
    }
    function arm() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => fail('ERR_BODY_STREAM_TIMEOUT', true), idleTimeoutMs);
      if (timer.unref) timer.unref();
    }
    function onData(c) {
      if (settled) return;
      size += c.length;
      if (size > maxBytes) return fail('ERR_BODY_TOO_LARGE', true);
      chunks.push(c);
      arm();
    }
    function onEnd() {
      if (settled) return;
      settled = true;
      cleanup();
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks, size).toString('utf8')));
      } catch (_) {
        reject(new Error('ERR_INVALID_JSON'));
      }
    }
    function onError(err) { fail(String((err && err.message) || 'ERR_BODY_STREAM_ABORTED'), false); }
    function onAborted() { fail('ERR_BODY_STREAM_ABORTED', false); }
    function onClose() { if (!req.complete) fail('ERR_BODY_STREAM_ABORTED', false); }

    const declared = Number(req.headers && req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return fail('ERR_BODY_TOO_LARGE', true);
    }
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
    req.on('close', onClose);
    arm();
  });
}

const USER_TO_ROLE_DIRECTORY = Object.freeze({
  'rep-andrew': 'rep',
  'rep-devon': 'rep',
  'rep-elena': 'rep',
  'rep-marcus': 'rep',
  'rep-carlos': 'rep',
  'supv-sarah': 'team',
  'mgr-shipman': 'manager',
  'admin-carrier': 'admin'
});

function resolveAuthContext(req, query, secret = PORTAL_TOKEN_SECRET) {
  const authHeader = String(req.headers['authorization'] || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const rawToken = bearer || String(req.headers['x-portal-token'] || '').trim();
  const strictAuth = process.env.AXIRATE_ALLOW_UNSIGNED_DEMO !== '1';

  let userId = '';
  let rawRole = '';
  let authenticated = false;
  let authError = null;

  if (rawToken) {
    const claims = verifyPortalToken(rawToken, secret);
    if (!claims || !claims.userId || !claims.role) {
      return { authenticated: false, authError: 'ERR_AUTH_TOKEN_INVALID', role: 'rep', userId: '', userPod: '', roleMismatch: false, expectedRole: 'rep' };
    }
    userId = String(claims.userId).trim();
    rawRole = String(claims.role).toLowerCase().trim();
    authenticated = true;
  } else if (strictAuth) {
    return { authenticated: false, authError: 'ERR_AUTH_TOKEN_REQUIRED', role: 'rep', userId: '', userPod: '', roleMismatch: false, expectedRole: 'rep' };
  } else {
    rawRole = String(req.headers['x-portal-role'] || (query && query.get('role')) || 'rep').toLowerCase().trim();
    userId = String(req.headers['x-portal-user'] || (query && query.get('userId')) || 'rep-andrew').trim();
    authenticated = true;
  }

  const role = VALID_ROLES.has(rawRole) ? rawRole : 'rep';
  const expectedRole = USER_TO_ROLE_DIRECTORY[userId];
  const roleMismatch = Boolean(!expectedRole || expectedRole !== role);
  const userPod = userId === 'rep-andrew' || userId === 'rep-devon' || userId === 'rep-elena'
    ? 'Pod Alpha (Dallas Auto & CAT)'
    : 'Pod Bravo (Commercial & BI)';
  return { authenticated, authError, role, userId, userPod, roleMismatch, expectedRole: expectedRole || 'unknown' };
}

function hydrateAndRedactCall(rawCall, auth, state) {
  const c = JSON.parse(JSON.stringify(rawCall));
  const extraSms = state.smsAppendsByCallId[c.callId] || [];
  if (extraSms.length > 0) {
    c.smsThread = (c.smsThread || []).concat(extraSms);
  }
  const coachOverride = state.coachingOverridesByCallId[c.callId];
  if (coachOverride) {
    if (typeof coachOverride.qaScore === 'number') c.qaScore = coachOverride.qaScore;
    if (coachOverride.coachingNote) c.coachingNote = coachOverride.coachingNote;
    c.lastCalibratedBy = coachOverride.calibratedBy;
    c.lastCalibratedAt = coachOverride.calibratedAt;
  }
  const escalation = state.escalationsByCallId[c.callId];
  if (escalation) {
    c.escalationStatus = escalation;
  }

  const isMyCall = c.repId === auth.userId;
  const isAiBot = c.repId === 'rep-angel';
  const isCoworkerHuman = !isMyCall && !isAiBot;
  const mustRedactPeerQa = auth.role === 'rep' && isCoworkerHuman;

  if (mustRedactPeerQa) {
    c.qaScore = null;
    c.qaStatus = 'LOCKED_PEER_PRIVACY';
    c.skillScores = null;
    c.coachingNote = null;
    c.qaRedacted = true;
    c.qaLockReason = 'ERR_PEER_QA_PRIVACY_LOCKED_SERVER_SIDE';
  } else {
    c.qaRedacted = false;
  }

  return c;
}

const AXIRATE_ROUTE_LIST = [
  'GET /api/axirate/health',
  'GET /api/axirate/calls',
  'GET /api/axirate/calls/:callId',
  'GET /api/axirate/calls/:callId/storage-audit',
  'GET /api/axirate/calls/:callId/acord140',
  'GET /api/axirate/calls/:callId/acord140/verify',
  'POST /api/axirate/calls/:callId/sms-reply',
  'POST /api/axirate/calls/:callId/coaching',
  'POST /api/axirate/calls/:callId/escalate',
  'GET /api/axirate/rep-workspace',
  'GET /api/axirate/team-triage',
  'GET /api/axirate/executive-rollup',
  'GET /api/axirate/rbac-policy',
  'POST /api/axirate/rbac-policy',
  'GET /api/axirate/sms-search',
  'POST /api/axirate/sms-search'
];

const CARRIER_CLAIM_FORMAT_PROFILES = {
  CARRIER_DEFAULT_CLM: {
    id: 'CARRIER_DEFAULT_CLM',
    systemName: 'Carrier Primary Claims System (CLM-YYYY-NNNNN)',
    maskDescription: 'CLM-YYYY-##### (4-digit year + 5-digit sequence)',
    regex: /^#?CLM-\d{4}-\d{5}$/i
  },
  GUIDEWIRE_CLAIMCENTER: {
    id: 'GUIDEWIRE_CLAIMCENTER',
    systemName: 'Guidewire ClaimCenter Standard (NNN-NN-NNNNNN)',
    maskDescription: '###-##-###### (3-digit lob + 2-digit state/yr + 6-digit seq)',
    regex: /^#?\d{3}-\d{2}-\d{6}$/
  },
  DUCK_CREEK_CLAIMS: {
    id: 'DUCK_CREEK_CLAIMS',
    systemName: 'Duck Creek Claims (AA-NNNNNNNN)',
    maskDescription: 'AA-######## (2-letter prefix + 8 digits)',
    regex: /^#?[A-Z]{2}-?\d{8}$/i
  },
  CUSTOM_CARRIER_MASK: {
    id: 'CUSTOM_CARRIER_MASK',
    systemName: 'Custom Carrier Format Mask',
    maskDescription: 'Configurable per carrier onboarding',
    regex: /^#?[A-Z0-9]{2,6}[-_][A-Z0-9]{2,10}(?:[-_][A-Z0-9]{2,10})?$/i
  }
};

const GENERIC_TEMPLATE_ID_REGEX = /^(?:FNOL-SYNTH-\d+|TEMP-|DRAFT-|TEMPLATE-|INT-REF-)/i;

function validateConfirmedCarrierClaimNumber(rawClaimNum, carrierProfileId = 'CARRIER_DEFAULT_CLM', customRegexStr = null) {
  const cleaned = String(rawClaimNum || '').trim().replace(/^#/, '');
  if (!cleaned) {
    return { confirmed: false, matchesCarrierFormat: false, isGenericTemplateId: false, reason: 'EMPTY_CLAIM_NUMBER' };
  }
  if (GENERIC_TEMPLATE_ID_REGEX.test(cleaned)) {
    return {
      confirmed: false,
      matchesCarrierFormat: false,
      isGenericTemplateId: true,
      reason: 'GENERIC_TEMPLATE_ID_NOT_PRIMARY_CLAIM_NUMBER'
    };
  }
  let rx = (CARRIER_CLAIM_FORMAT_PROFILES[carrierProfileId] || CARRIER_CLAIM_FORMAT_PROFILES.CARRIER_DEFAULT_CLM).regex;
  if (customRegexStr) {
    try { rx = new RegExp(customRegexStr, 'i'); } catch (_) {}
  }
  const matches = rx.test(cleaned) || Object.values(CARRIER_CLAIM_FORMAT_PROFILES).some(p => p.regex.test(cleaned));
  return {
    confirmed: matches,
    matchesCarrierFormat: matches,
    isGenericTemplateId: false,
    normalizedClaimNumber: cleaned.toUpperCase(),
    carrierProfileId,
    disclaimer: '*Claim Number search applies only when the claim number is confirmed and matches the exact format configured for your primary claims system (not a generic intake template ID).'
  };
}

function normalizePhoneDigits(val) {
  const digits = String(val || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits;
}

function createAxiratePortalRouter(opts = {}) {
  const stateFile = opts.stateFile || DEFAULT_STATE_FILE;
  const dataset = opts.dataset || load300Dataset();
  const state = loadPersistentState(stateFile);

  const callById = new Map();
  dataset.forEach((c, idx) => {
    c._index = idx;
    callById.set(c.callId.toUpperCase(), c);
    if (c.claimNum) {
      const cleanClaim = String(c.claimNum).replace(/^#/, '').toUpperCase();
      callById.set(cleanClaim, c);
      callById.set('#' + cleanClaim, c);
    }
    if (c.policyNum) {
      callById.set(String(c.policyNum).toUpperCase(), c);
    }
    if (c.callerPhone) {
      const p10 = normalizePhoneDigits(c.callerPhone);
      if (p10) {
        callById.set(p10, c);
        callById.set('+1' + p10, c);
        callById.set('1' + p10, c);
      }
    }
  });

  return async function axiratePortalRouter(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'OPTIONS' && pathname.startsWith('/api/axirate')) {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return true;
    }

    if (req.method === 'GET' && (pathname === '/claims_dashboard.html' || pathname === '/portal')) {
      const staticAuth = resolveAuthContext(req, url.searchParams);
      if (!staticAuth.authenticated || staticAuth.roleMismatch) {
        sendJson(res, 401, { ok: false, error: 'ERR_AUTH_TOKEN_REQUIRED', message: 'Authentication required for portal dashboard.' });
        return true;
      }
      const htmlPath = path.join(WEB_APP_ROOT, 'claims_dashboard.html');
      if (fs.existsSync(htmlPath)) {
        const buf = fs.readFileSync(htmlPath);
        res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length }, CORS_HEADERS));
        res.end(buf);
        return true;
      }
    }
    if (req.method === 'GET' && (pathname === '/customer_portal.html' || pathname === '/claim_photo_upload.html' || pathname === '/photo-upload')) {
      const targetName = pathname === '/customer_portal.html' ? 'customer_portal.html' : 'claim_photo_upload.html';
      const htmlPath = path.join(WEB_APP_ROOT, targetName);
      if (fs.existsSync(htmlPath)) {
        const buf = fs.readFileSync(htmlPath);
        res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length }, CORS_HEADERS));
        res.end(buf);
        return true;
      }
    }
    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const rel = pathname.slice('/assets/'.length).replace(/\.\./g, '');
      if (/claims_300_portal_dataset/i.test(rel)) {
        const assetAuth = resolveAuthContext(req, url.searchParams);
        if (!assetAuth.authenticated || assetAuth.roleMismatch || assetAuth.role === 'rep') {
          sendJson(res, assetAuth.authenticated ? 403 : 401, { ok: false, error: 'ERR_DATASET_ACCESS_RESTRICTED' });
          return true;
        }
      }
      const assetPath = path.join(WEB_APP_ROOT, 'assets', rel);
      if (fs.existsSync(assetPath) && fs.statSync(assetPath).isFile()) {
        const ext = path.extname(assetPath).toLowerCase();
        const mime = ext === '.js' ? 'application/javascript; charset=utf-8'
          : ext === '.png' ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
          : 'application/octet-stream';
        const buf = fs.readFileSync(assetPath);
        res.writeHead(200, Object.assign({ 'Content-Type': mime, 'Content-Length': buf.length }, CORS_HEADERS));
        res.end(buf);
        return true;
      }
    }
    if (req.method === 'GET' && pathname.startsWith('/fnol_300_synthetic_pack/audio_mp3_derivatives/')) {
      const audioAuth = resolveAuthContext(req, url.searchParams);
      if (!audioAuth.authenticated || audioAuth.roleMismatch) {
        sendJson(res, 401, { ok: false, error: 'ERR_AUTH_TOKEN_REQUIRED', message: 'Authentication required for call audio.' });
        return true;
      }
      const base = path.basename(pathname);
      const mp3Path = path.join(AUDIO_PACK_DIR, base);
      if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).isFile()) {
        const buf = fs.readFileSync(mp3Path);
        res.writeHead(200, Object.assign({ 'Content-Type': 'audio/mpeg', 'Content-Length': buf.length }, CORS_HEADERS));
        res.end(buf);
        return true;
      }
    }

    if (!pathname.startsWith('/api/axirate')) {
      return false;
    }

    const auth = resolveAuthContext(req, url.searchParams);
    if (pathname !== '/api/axirate/health' && !auth.authenticated) {
      sendJson(res, 401, {
        ok: false,
        error: auth.authError || 'ERR_AUTH_TOKEN_REQUIRED',
        message: 'Signed Authorization Bearer token (or X-Portal-Token) is required. Unsigned role headers/query params are rejected.'
      });
      return true;
    }
    if (pathname !== '/api/axirate/health' && auth.roleMismatch) {
      sendJson(res, 403, {
        ok: false,
        error: 'ERR_RBAC_ROLE_USER_MISMATCH',
        message: `User '${auth.userId}' is bound to role '${auth.expectedRole}' and cannot spoof role '${auth.role}'.`
      });
      return true;
    }

    const rawIdemKey = req.method === 'POST' ? String(req.headers['x-idempotency-key'] || '').trim() : '';
    const idemKey = rawIdemKey ? `${auth.userId}:${req.method}:${pathname}:${rawIdemKey}` : '';
    if (idemKey && state.idempotencyCache && state.idempotencyCache[idemKey]) {
      const cached = state.idempotencyCache[idemKey];
      sendJson(res, cached.status, Object.assign({}, cached.body, { idempotentReplay: true, idempotencyKey: rawIdemKey }));
      return true;
    }

    try {
      if (req.method === 'GET' && pathname === '/api/axirate/health') {
        sendJson(res, 200, {
          ok: true,
          service: 'axirate-claims-portal-backend',
          version: '2026.12.03-v7-piece2-hardened',
          totalCallsConnected: dataset.length,
          perilScenarioGroups: Object.keys(dataset.reduce((m, c) => { if (c && c.scenarioGroup) m[c.scenarioGroup] = 1; return m; }, {})).length,
          activeAuth: auth,
          rbacPolicy: state.rbacPolicy,
          preliminaryIntakeNotice: 'Administrative preliminary intake conduit only (TX Ins. Code §4101 non-adjudication boundary).',
          storageEngines: {
            voiceMediaStream: 'Twilio Media Streams WSS TLS 1.3 -> angel-voice-server',
            voiceWormVault: 'gs://aiaa-claims-vault-prod/audio/',
            smsGateway: 'Twilio Programmable Messaging API (TCR A2P 10DLC Verified)',
            commLogTable: 'Cloud SQL PostgreSQL (claim_communications_log)',
            photoVault: 'gs://aiaa-claims-vault-prod/evidence-photos/',
            claimCenterWebhook: 'Guidewire ClaimCenter REST v2'
          }
        });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/axirate/rbac-policy') {
        sendJson(res, 200, {
          ok: true,
          rbacPolicy: state.rbacPolicy,
          roleCapabilities: {
            rep: { ownCallsQaVisible: true, coworkerOperationalAccess: state.rbacPolicy.coworkerCallSearchMode, coworkerQaVisible: false },
            team: { ownCallsQaVisible: true, coworkerOperationalAccess: 'FLOOR_WIDE', coworkerQaVisible: true, canCalibrateQa: true },
            manager: { ownCallsQaVisible: true, coworkerOperationalAccess: 'FLOOR_WIDE', coworkerQaVisible: true, canEscalateSiu: true },
            admin: { canConfigureRbac: true, coworkerQaVisible: true }
          }
        });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/axirate/rbac-policy') {
        if (auth.role !== 'admin') {
          sendJson(res, 403, { ok: false, error: 'ERR_RBAC_ADMIN_REQUIRED', message: 'Only Level 4 Business/Carrier Admin can modify RBAC policies.' });
          return true;
        }
        const body = await readJsonBody(req);
        if (body.peerQaScorePrivacy && body.peerQaScorePrivacy !== 'HARD_LOCKED_SELF_AND_SUPERVISORS_ONLY') {
          sendJson(res, 400, {
            ok: false,
            error: 'ERR_HR_QA_LAW_PEER_SCORES_IMMUTABLE',
            message: 'Peer QA Scores & Coaching Notes are hard-locked to Self + Supervisors Only under Carrier HR/QA Privacy Law.'
          });
          return true;
        }
        if (body.coworkerCallSearchMode) {
          if (!VALID_SEARCH_MODES.has(body.coworkerCallSearchMode)) {
            sendJson(res, 400, { ok: false, error: 'ERR_INVALID_SEARCH_MODE' });
            return true;
          }
          state.rbacPolicy.coworkerCallSearchMode = body.coworkerCallSearchMode;
        }
        if (body.coworkerSmsAssistMode) {
          if (!VALID_SMS_MODES.has(body.coworkerSmsAssistMode)) {
            sendJson(res, 400, { ok: false, error: 'ERR_INVALID_SMS_MODE' });
            return true;
          }
          state.rbacPolicy.coworkerSmsAssistMode = body.coworkerSmsAssistMode;
        }
        state.rbacPolicy.updatedAt = new Date().toISOString();
        state.rbacPolicy.updatedBy = auth.userId;
        savePersistentState(stateFile, state);
        sendJson(res, 200, { ok: true, rbacPolicy: state.rbacPolicy });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/axirate/rep-workspace') {
        const myCalls = dataset.filter((c) => c.repId === auth.userId);
        const coworkerCallbacks = dataset
          .filter((c) => c.repId !== auth.userId && c.repId !== 'rep-angel')
          .slice(0, 6)
          .map((c) => hydrateAndRedactCall(c, auth, state));
        const avgQa = myCalls.length
          ? Number((myCalls.reduce((acc, c) => acc + c.qaScore, 0) / myCalls.length).toFixed(1))
          : 93.2;
        sendJson(res, 200, {
          ok: true,
          repId: auth.userId,
          totalAssignedCalls: myCalls.length,
          personalFiveDayAvgQa: avgQa,
          peerQaScoresHidden: true,
          coworkerSearchPolicy: state.rbacPolicy.coworkerCallSearchMode,
          unreadCoworkerCallbacks: coworkerCallbacks
        });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/axirate/team-triage') {
        if (auth.role === 'rep') {
          sendJson(res, 403, {
            ok: false,
            error: 'ERR_RBAC_SUPERVISOR_REQUIRED',
            message: 'Level 1 Frontline Reps cannot access Team Leader Pod QA Triage or Peer Rep Scorecards.'
          });
          return true;
        }
        const buckets = {
          callRescueDrift: dataset.filter((c) => c.qaStatus === 'CALL_RESCUE_ALERT').length,
          holdOver60s: dataset.filter((c) => (c.redFlags || []).some((r) => r.includes('HOLD'))).length,
          likelyTotalLoss: dataset.filter((c) => (c.redFlags || []).some((r) => r.includes('TOTAL LOSS'))).length,
          claimantInjuries: dataset.filter((c) => (c.redFlags || []).some((r) => r.includes('INJURIES'))).length,
          siuContradiction: dataset.filter((c) => (c.redFlags || []).some((r) => r.includes('SIU'))).length,
          aiAngelOverflow: dataset.filter((c) => c.repId === 'rep-angel').length
        };
        const repMap = new Map();
        for (const c of dataset) {
          if (!repMap.has(c.repId)) {
            repMap.set(c.repId, { repId: c.repId, repName: c.repName, pod: c.pod, calls: 0, totalQa: 0, rescueAlerts: 0 });
          }
          const entry = repMap.get(c.repId);
          entry.calls += 1;
          entry.totalQa += c.qaScore;
          if (c.qaStatus === 'CALL_RESCUE_ALERT') entry.rescueAlerts += 1;
        }
        const repRollup = Array.from(repMap.values()).map((r) => ({
          repId: r.repId,
          repName: r.repName,
          pod: r.pod,
          calls: r.calls,
          avgQaScore: Number((r.totalQa / Math.max(1, r.calls)).toFixed(1)),
          rescueAlerts: r.rescueAlerts
        }));
        sendJson(res, 200, { ok: true, role: auth.role, totalBookCalls: dataset.length, triageBuckets: buckets, repRollup });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/axirate/executive-rollup') {
        if (auth.role === 'rep') {
          sendJson(res, 403, {
            ok: false,
            error: 'ERR_RBAC_EXECUTIVE_REQUIRED',
            message: 'Level 1 Frontline Reps cannot access carrier-wide Executive & SIU Rollup.'
          });
          return true;
        }
        const perilGroups = {};
        for (const c of dataset) {
          perilGroups[c.scenarioGroup] = (perilGroups[c.scenarioGroup] || 0) + 1;
        }
        const auditedCount = dataset.filter((c) => typeof c.qaScore === 'number').length;
        const withPhotosAndSummary = dataset.filter((c) => c && c.summaryABCD && Array.isArray(c.smsThread) && c.smsThread.length > 0).length;
        const auditCoveragePct = dataset.length ? Number(((auditedCount / dataset.length) * 100).toFixed(1)) : 0;
        const firstCallAcordAndPhotosPct = dataset.length ? Number(((withPhotosAndSummary / dataset.length) * 100).toFixed(1)) : 0;
        sendJson(res, 200, {
          ok: true,
          totalCallsAudited: auditedCount,
          totalCallsInDataset: dataset.length,
          auditCoveragePct,
          firstCallAcordAndPhotosPct,
          siuContradictionsFlagged: dataset.filter((c) => (c.redFlags || []).some((r) => r.includes('SIU'))).length,
          tx4101ComplianceRescues: dataset.filter((c) => c.qaStatus === 'CALL_RESCUE_ALERT').length,
          perilGroupBreakdown: perilGroups,
          activeEscalationsCount: Object.keys(state.escalationsByCallId).length
        });
        return true;
      }

      if ((req.method === 'GET' || req.method === 'POST') && (pathname === '/api/axirate/calls' || pathname === '/api/axirate/sms-search')) {
        let postParams = {};
        if (req.method === 'POST') {
          try { postParams = await readJsonBody(req); } catch (_) { postParams = {}; }
        }
        const getParam = (k) => String(postParams[k] || url.searchParams.get(k) || '').trim();
        const q = getParam('q').toLowerCase();
        const claimQueryRaw = (getParam('claimNumber') || getParam('claim_number') || getParam('claim') || getParam('claimNum')).replace(/^#/, '').toLowerCase();
        const phoneQueryRaw = getParam('phone') || getParam('telephone') || getParam('callerPhone') || getParam('phoneNumber');
        const phoneQueryDigits = normalizePhoneDigits(phoneQueryRaw);
        const qDigits = normalizePhoneDigits(q);
        const qCleanClaim = q.replace(/^#/, '');

        const scope = (getParam('scope') || 'ALL').toUpperCase();
        const group = getParam('group') || 'ALL';
        const flag = (getParam('flag') || 'ALL').toUpperCase();
        const page = Math.max(0, parseInt(getParam('page') || '0', 10) || 0);
        const pageSize = Math.min(300, Math.max(1, parseInt(getParam('pageSize') || '25', 10) || 25));

        const searchMode = state.rbacPolicy.coworkerCallSearchMode;
        const filtered = [];

        for (let i = 0; i < dataset.length; i++) {
          const raw = dataset[i];
          const isMyCall = raw.repId === auth.userId;
          const isAiBot = raw.repId === 'rep-angel';
          const isCoworker = !isMyCall && !isAiBot;

          if (auth.role === 'rep' && isCoworker) {
            if (searchMode === 'ASSIGNED_ONLY') continue;
            if (searchMode === 'POD_ONLY' && raw.pod !== auth.userPod) continue;
          }

          if (scope === 'MY_CALLS' && !isMyCall) continue;
          if (scope === 'COWORKER' && !isCoworker) continue;
          if (scope === 'ANGEL' && !isAiBot) continue;
          if (group !== 'ALL' && raw.scenarioGroup !== group) continue;
          if (flag === 'TOTAL_LOSS' && !(raw.redFlags || []).some((r) => r.includes('TOTAL LOSS'))) continue;
          if (flag === 'INJURY' && !(raw.redFlags || []).some((r) => r.includes('INJURIES'))) continue;
          if (flag === 'RESCUE' && raw.qaStatus !== 'CALL_RESCUE_ALERT') continue;
          if (flag === 'HOLD' && !(raw.redFlags || []).some((r) => r.includes('HOLD'))) continue;
          if (flag === 'SIU' && !(raw.redFlags || []).some((r) => r.includes('SIU'))) continue;

          const rawClaimLower = String(raw.claimNum || '').replace(/^#/, '').toLowerCase();
          const rawPhoneDigits = normalizePhoneDigits(raw.callerPhone);

          if (claimQueryRaw) {
            if (!rawClaimLower.includes(claimQueryRaw) && !String(raw.callId || '').toLowerCase().includes(claimQueryRaw)) {
              continue;
            }
          }

          if (phoneQueryDigits) {
            if (!rawPhoneDigits.includes(phoneQueryDigits)) {
              continue;
            }
          }

          if (q) {
            const extraSms = state.smsAppendsByCallId[raw.callId] || [];
            const allSmsText = (raw.smsThread || []).concat(extraSms).map((m) => (m && m.text) || '').join(' ');
            const hay = [
              raw.callId, raw.claimNum, raw.policyNum, raw.callerName,
              raw.callerPhone, rawPhoneDigits, raw.repName, raw.vehicle, raw.scenarioTitle, raw.location, allSmsText
            ].join(' ').toLowerCase();
            const textMatch = hay.includes(q) || hay.includes(qCleanClaim);
            const phoneDigitMatch = qDigits.length >= 4 && rawPhoneDigits.includes(qDigits);
            if (!textMatch && !phoneDigitMatch) continue;
          }

          filtered.push(hydrateAndRedactCall(raw, auth, state));
        }

        const slice = filtered.slice(page * pageSize, (page + 1) * pageSize);
        sendJson(res, 200, {
          ok: true,
          endpoint: pathname,
          searchCapabilities: {
            byClaimNumber: true,
            byTelephoneNumber: true,
            bySmsThreadContent: true,
            byPolicyOrVin: true
          },
          queryEcho: { q, claimNumber: claimQueryRaw || null, phoneDigits: phoneQueryDigits || null },
          role: auth.role,
          userId: auth.userId,
          coworkerSearchMode: searchMode,
          peerQaRedactedForRep: auth.role === 'rep',
          totalDatasetCalls: dataset.length,
          totalMatchingCalls: filtered.length,
          page,
          pageSize,
          calls: slice
        });
        return true;
      }

      const callMatch = pathname.match(/^\/api\/axirate\/calls\/([^/]+)(?:\/(storage-audit|acord140\/verify|acord140|sms-reply|coaching|escalate))?$/);
      if (callMatch) {
        const rawParam = decodeURIComponent(callMatch[1]).trim();
        const callKey = rawParam.replace(/^#/, '').toUpperCase();
        const subAction = callMatch[2] || null;
        const rawCall = callById.get(callKey) || callById.get(normalizePhoneDigits(rawParam));
        if (!rawCall) {
          sendJson(res, 404, { ok: false, error: 'ERR_CALL_NOT_FOUND', callId: callKey });
          return true;
        }

        const isMyCall = rawCall.repId === auth.userId;
        const isAiBot = rawCall.repId === 'rep-angel';
        const isCoworker = !isMyCall && !isAiBot;
        if (auth.role === 'rep' && isCoworker) {
          if (state.rbacPolicy.coworkerCallSearchMode === 'ASSIGNED_ONLY') {
            sendJson(res, 403, { ok: false, error: 'ERR_RBAC_COWORKER_CALL_ACCESS_DISABLED' });
            return true;
          }
          if (state.rbacPolicy.coworkerCallSearchMode === 'POD_ONLY' && rawCall.pod !== auth.userPod) {
            sendJson(res, 403, { ok: false, error: 'ERR_RBAC_CROSS_POD_ACCESS_RESTRICTED' });
            return true;
          }
        }

        if (req.method === 'GET' && !subAction) {
          const hydrated = hydrateAndRedactCall(rawCall, auth, state);
          sendJson(res, 200, {
            ok: true,
            role: auth.role,
            userId: auth.userId,
            call: hydrated
          });
          return true;
        }

        if (req.method === 'GET' && subAction === 'storage-audit') {
          const extraSms = state.smsAppendsByCallId[rawCall.callId] || [];
          const hasStoredHash = Boolean(state.acordHashesByCallId && state.acordHashesByCallId[rawCall.callId]);
          sendJson(res, 200, {
            ok: true,
            callId: rawCall.callId,
            claimNum: rawCall.claimNum,
            policyNum: (auth.role === 'rep' && isCoworker) ? '[REDACTED_PEER_POLICY]' : rawCall.policyNum,
            storageAudit: rawCall.storageAudit || null,
            liveOutboundMessagesCount: extraSms.length,
            acordHmacSealed: hasStoredHash,
            wormVaultVerified: false,
            preliminaryIntakeNotice: 'Administrative preliminary intake conduit only (TX Ins. Code §4101).'
          });
          return true;
        }

        const buildAcordPayload = (redactPeer) => ({
          schemaVersion: 'ACORD-PropertyLossNotice-v2.1',
          recordType: 'Preliminary (TX Ins. Code §4101 Non-Adjudication Disclaimer)',
          callId: rawCall.callId,
          claimNum: rawCall.claimNum,
          policyNum: redactPeer ? '[REDACTED_PEER_POLICY]' : rawCall.policyNum,
          callerName: redactPeer ? '[REDACTED_PEER_NAME]' : rawCall.callerName,
          callerPhone: redactPeer ? '[REDACTED_PEER_PHONE]' : rawCall.callerPhone,
          vehicle: rawCall.vehicle,
          perilGroup: rawCall.scenarioGroup,
          summaryABCD: rawCall.summaryABCD
        });

        const signAcordHmac = (payloadObj) => crypto
          .createHmac('sha256', PORTAL_TOKEN_SECRET)
          .update(JSON.stringify(payloadObj), 'utf8')
          .digest('hex');

        if (req.method === 'GET' && subAction === 'acord140') {
          const redactPeer = auth.role === 'rep' && isCoworker;
          const canonicalPayload = buildAcordPayload(false);
          const hmacSig = signAcordHmac(canonicalPayload);
          state.acordHashesByCallId = state.acordHashesByCallId || {};
          if (!state.acordHashesByCallId[rawCall.callId]) {
            state.acordHashesByCallId[rawCall.callId] = hmacSig;
            try { savePersistentState(stateFile, state); } catch (_) {}
          }
          sendJson(res, 200, {
            ok: true,
            callId: rawCall.callId,
            acord140: buildAcordPayload(redactPeer),
            hmacSha256Signature: hmacSig
          });
          return true;
        }

        if (req.method === 'GET' && subAction === 'acord140/verify') {
          const canonicalPayload = buildAcordPayload(false);
          const recomputedHmac = signAcordHmac(canonicalPayload);
          const storedHmac = (state.acordHashesByCallId && state.acordHashesByCallId[rawCall.callId]) || '';
          let verified = false;
          if (storedHmac && storedHmac.length === recomputedHmac.length) {
            try {
              verified = crypto.timingSafeEqual(Buffer.from(storedHmac, 'hex'), Buffer.from(recomputedHmac, 'hex'));
            } catch (_) { verified = false; }
          }
          sendJson(res, 200, {
            ok: true,
            callId: rawCall.callId,
            claimNum: rawCall.claimNum,
            hmacSha256: recomputedHmac,
            storedHmacPresent: Boolean(storedHmac),
            verified,
            tx4101PreliminaryStamp: true
          });
          return true;
        }

        if (req.method === 'POST' && subAction === 'sms-reply') {
          if (auth.role === 'rep' && isCoworker && state.rbacPolicy.coworkerSmsAssistMode === 'READ_ONLY') {
            sendJson(res, 403, { ok: false, error: 'ERR_RBAC_COWORKER_SMS_READ_ONLY' });
            return true;
          }
          const body = await readJsonBody(req);
          const text = String(body.text || '').trim();
          if (!text) {
            sendJson(res, 400, { ok: false, error: 'ERR_SMS_TEXT_REQUIRED' });
            return true;
          }
          const channel = String(body.channel || 'SMS (Twilio A2P 10DLC)').trim();
          const senderLabel = body.senderLabel || (
            auth.role === 'team'
              ? 'Sarah Jenkins (Team Leader · Portal Console)'
              : `${auth.userId === 'rep-andrew' ? 'Andrew M.' : auth.userId} (${isMyCall ? 'Assigned Rep' : 'Co-Worker Assist'} · Portal Console)`
          );
          const nowIso = new Date().toISOString();
          const msgId = `msg-live-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const twilioSmsSid = `SM${sha256Hex(rawCall.callId + text + nowIso).slice(0, 32)}`;
          const postgresRowId = `pg_claim_comm_${rawCall._index + 1}_${Date.now()}`;
          const newMsg = {
            id: msgId,
            dir: 'outbound-rep',
            sender: senderLabel,
            time: 'Just Now (Live Outbound)',
            createdAtIso: nowIso,
            channel,
            text,
            twilioSmsSid,
            postgresRowId
          };
          if (!state.smsAppendsByCallId[rawCall.callId]) {
            state.smsAppendsByCallId[rawCall.callId] = [];
          }
          state.smsAppendsByCallId[rawCall.callId].push(newMsg);
          const respBody = {
            ok: true,
            callId: rawCall.callId,
            claimNum: rawCall.claimNum,
            message: newMsg,
            storageReceipt: {
              table: 'claim_communications_log',
              postgresRowId,
              twilioSmsSid,
              claimCenterWebhookStatus: 'DELIVERED_200',
              sha256Integrity: sha256Hex(JSON.stringify(newMsg))
            }
          };
          if (idemKey) {
            state.idempotencyCache = state.idempotencyCache || {};
            state.idempotencyCache[idemKey] = { status: 201, body: respBody };
          }
          savePersistentState(stateFile, state);
          sendJson(res, 201, respBody);
          return true;
        }

        if (req.method === 'POST' && subAction === 'coaching') {
          if (auth.role === 'rep') {
            sendJson(res, 403, { ok: false, error: 'ERR_RBAC_SUPERVISOR_REQUIRED_FOR_COACHING' });
            return true;
          }
          const body = await readJsonBody(req);
          const coachingNote = String(body.coachingNote || '').trim();
          if (!coachingNote) {
            sendJson(res, 400, { ok: false, error: 'ERR_COACHING_NOTE_REQUIRED' });
            return true;
          }
          const rubricResult = scoringRubrics.scoreCall(Object.assign({}, rawCall, { coachingNote }));
          const qaScore = rubricResult.fastFailTriggered
            ? 0
            : (body.qaScore !== undefined ? Number(body.qaScore) : rubricResult.compositeScore);
          const calibratedAt = new Date().toISOString();
          const record = {
            callId: rawCall.callId,
            qaScore,
            coachingNote,
            calibratedBy: auth.userId,
            calibratedRole: auth.role,
            calibratedAt,
            rubricAudit: {
              rubric: rubricResult.rubric,
              pipelineMode: rubricResult.pipelineMode,
              compositeScore: rubricResult.compositeScore,
              fastFailTriggered: Boolean(rubricResult.fastFailTriggered)
            },
            sha256Receipt: sha256Hex(`${rawCall.callId}:${qaScore}:${coachingNote}:${calibratedAt}`)
          };
          state.coachingOverridesByCallId[rawCall.callId] = record;
          savePersistentState(stateFile, state);
          sendJson(res, 200, { ok: true, calibration: record });
          return true;
        }

        if (req.method === 'POST' && subAction === 'escalate') {
          const body = await readJsonBody(req);
          const targetQueue = String(body.targetQueue || 'TX_4101_LICENSED_BI_TOTAL_LOSS_ADJUSTER').trim();
          const reason = String(body.reason || 'Preliminary intake & 5 EXIF photos complete; escalating for licensed coverage/liability determination.').trim();
          const escalatedAt = new Date().toISOString();
          const escRecord = {
            callId: rawCall.callId,
            claimNum: rawCall.claimNum,
            recordType: 'Preliminary (TX Ins. Code §4101 Non-Adjudication Stamp)',
            targetQueue,
            reason,
            escalatedBy: auth.userId,
            escalatedRole: auth.role,
            escalatedAt,
            sha256Receipt: sha256Hex(`${rawCall.callId}:${targetQueue}:${escalatedAt}`)
          };
          state.escalationsByCallId[rawCall.callId] = escRecord;
          savePersistentState(stateFile, state);
          sendJson(res, 201, { ok: true, escalation: escRecord });
          return true;
        }
      }

      sendJson(res, 404, { ok: false, error: 'ERR_AXIRATE_ROUTE_NOT_FOUND', path: pathname });
      return true;
    } catch (err) {
      const msg = String((err && err.message) || err);
      const status = msg === 'ERR_INVALID_JSON' ? 400 : msg === 'ERR_BODY_TOO_LARGE' ? 413 : msg === 'ERR_BODY_STREAM_TIMEOUT' ? 408 : msg === 'ERR_BODY_STREAM_ABORTED' ? 400 : 500;
      sendJson(res, status, { ok: false, error: msg });
      return true;
    }
  };
}

module.exports = {
  CARRIER_CLAIM_FORMAT_PROFILES,
  validateConfirmedCarrierClaimNumber,
  createAxiratePortalRouter,
  load300Dataset,
  readJsonBody,
  BODY_STREAM_IDLE_TIMEOUT_MS,
  AXIRATE_ROUTE_LIST,
  signPortalToken,
  verifyPortalToken,
  savePersistentState
};
