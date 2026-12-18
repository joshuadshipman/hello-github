'use strict';

/**
 * trigger-live-demo.js
 * ============================================================================
 * Vercel Serverless Function / Cloud Endpoint: Trigger Instant Outbound Live Voice Demo
 * Connects prospective clients and carriers to Google Cloud Run angel-voice-server
 * specialist persona via Twilio Outbound Voice API.
 *
 * Series C | AgentAngel.io | Production Live Demo Dispatcher
 *
 * Operational Law & Compliance Adherence:
 * - T1.7 Voice Routing Lock: Demo line is locked to 469 (+17543342877).
 *   COS Hermes 972 (+17543342877) is strictly prohibited on demo routes.
 * - T1.24 469 Line 24/7 Law: Interoperates with Cloud Run angel-voice-server.
 * - T1.29 Persuasion Boundary: Connects to informational claims intake / trade persona.
 * ============================================================================
 */

const DEFAULT_DEMO_DID = '+17543342877';
const BANNED_HERMES_DID = '+17543342877';
const DEFAULT_VERTICAL = 'auto_claims';
const DEFAULT_VOICE_SERVER_URL = 'https://angel-voice-server-1077717462000.us-central1.run.app';

const SUPPORTED_VERTICALS = Object.freeze([
  'auto_claims',
  'property_claims',
  'commercial_claims',
  'fnol',
  'plumbing',
  'roofing',
  'hvac',
  'electrical',
  'general_contractor',
  'intake'
]);

// In-memory rate limiting store (sliding cooldown per phone / IP)
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute window
const MAX_REQUESTS_PER_WINDOW = 3;

function clearRateLimits() {
  rateLimitStore.clear();
}

/**
 * Normalizes and validates incoming phone number to E.164 standard.
 * Prevents injection, malformed digits, and non-string inputs.
 *
 * @param {any} rawPhone
 * @returns {{ valid: boolean, formatted: string, error?: string }}
 */
function normalizePhoneNumber(rawPhone) {
  if (rawPhone === null || rawPhone === undefined) {
    return { valid: false, formatted: '', error: 'Phone number is required' };
  }

  const str = String(rawPhone).trim();
  if (!str) {
    return { valid: false, formatted: '', error: 'Phone number is required' };
  }

  // Strip anything that is not a digit or leading plus
  let cleaned = str.replace(/[^\d+]/g, '');
  if (!cleaned) {
    return { valid: false, formatted: '', error: 'Please enter a valid phone number' };
  }

  const hasLeadingPlus = cleaned.startsWith('+');
  const digitsOnly = cleaned.replace(/\D/g, '');

  // Reject repeating dummy digits like 0000000000 or 1111111111
  if (/^(\d)\1+$/.test(digitsOnly) && digitsOnly.length >= 10) {
    return { valid: false, formatted: '', error: 'Please enter a valid active phone number' };
  }

  if (digitsOnly.length < 10) {
    return { valid: false, formatted: '', error: 'Please enter a valid 10-digit phone number' };
  }

  if (digitsOnly.length > 15) {
    return { valid: false, formatted: '', error: 'Phone number exceeds maximum E.164 length of 15 digits' };
  }

  // Pass 4 hardening: mid-sentence digit corrections and interrupted speech
  // (e.g. "555-123-45... sorry, 67-89") can leave stray leading/trailing
  // digits that concatenate into a garbled string of ambiguous length. Without
  // an explicit "+" country-code marker, only accept the two unambiguous
  // North American shapes (10 digits, or 11 digits starting with 1) rather
  // than silently formatting any 12-15 digit leftover as "valid".
  let formatted = '';
  if (hasLeadingPlus) {
    formatted = `+${digitsOnly}`;
  } else if (digitsOnly.length === 10) {
    formatted = `+1${digitsOnly}`;
  } else if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) {
    formatted = `+${digitsOnly}`;
  } else {
    return { valid: false, formatted: '', error: 'Please enter a valid phone number' };
  }

  // Ensure caller DID does not match Hermes private trunk
  if (formatted === BANNED_HERMES_DID) {
    return { valid: false, formatted: '', error: 'Restricted routing destination' };
  }

  return { valid: true, formatted };
}

/**
 * Sanitizes and validates vertical / persona identifier.
 * Prevents query string injection and restricts to known safe slugs.
 *
 * @param {any} rawVertical
 * @returns {string}
 */
function sanitizeVertical(rawVertical) {
  if (!rawVertical || typeof rawVertical !== 'string') {
    return DEFAULT_VERTICAL;
  }

  const cleaned = rawVertical.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (SUPPORTED_VERTICALS.includes(cleaned)) {
    return cleaned;
  }

  return DEFAULT_VERTICAL;
}

/**
 * Safely extracts body payload from JSON object, string, or Buffer.
 *
 * @param {any} req
 * @returns {{ body: object, parseError: boolean }}
 */
function parseRequestBody(req) {
  if (!req || !req.body) {
    return { body: {}, parseError: false };
  }

  if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return { body: req.body, parseError: false };
  }

  try {
    const rawStr = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    const parsed = JSON.parse(rawStr);
    return { body: typeof parsed === 'object' && parsed !== null ? parsed : {}, parseError: false };
  } catch (_e) {
    return { body: {}, parseError: true };
  }
}

/**
 * Sliding window rate limit check by identifier (phone or IP).
 *
 * @param {string} identifier
 * @param {number} [limit=MAX_REQUESTS_PER_WINDOW]
 * @param {number} [windowMs=RATE_LIMIT_WINDOW_MS]
 * @returns {boolean} True if allowed, false if limit exceeded
 */
function checkRateLimit(identifier, limit = MAX_REQUESTS_PER_WINDOW, windowMs = RATE_LIMIT_WINDOW_MS) {
  if (!identifier) return true;
  const now = Date.now();
  const entry = rateLimitStore.get(identifier) || [];
  const validTimestamps = entry.filter(ts => (now - ts) < windowMs);

  if (validTimestamps.length >= limit) {
    rateLimitStore.set(identifier, validTimestamps);
    return false;
  }

  validTimestamps.push(now);
  rateLimitStore.set(identifier, validTimestamps);
  return true;
}

/**
 * Dual-compatible response sender supporting Express / Vercel res.status().json()
 * and Node standard http.ServerResponse.
 *
 * @param {any} res
 * @param {number} statusCode
 * @param {object} data
 * @param {object} [extraHeaders={}]
 */
function sendResponse(res, statusCode, data, extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  };

  if (typeof res.setHeader === 'function') {
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader(k, v);
    }
  }

  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }

  if (typeof res.writeHead === 'function' && typeof res.end === 'function') {
    res.writeHead(statusCode, headers);
    res.end(JSON.stringify(data));
    return;
  }

  return { statusCode, data, headers };
}

/**
 * Dispatches an outbound voice demo call via Twilio or returns a simulated queue result.
 *
 * @param {object} options
 * @param {string} options.to
 * @param {string} options.vertical
 * @param {string} [options.from]
 * @param {object} [options.env]
 * @param {function} [injectedFetch]
 * @returns {Promise<{ success: boolean, statusCode: number, payload: object }>}
 */
async function dispatchLiveCall(options, injectedFetch) {
  const env = options.env || process.env;
  const fetchFn = injectedFetch || (typeof fetch === 'function' ? fetch : null);

  const accountSid = env.TWILIO_ACCOUNT_SID;
  const authToken = env.TWILIO_AUTH_TOKEN;
  let fromNumber = options.from || env.TWILIO_PHONE_NUMBER || DEFAULT_DEMO_DID;

  // Enforce T1.7 Voice Routing Lock
  if (fromNumber === BANNED_HERMES_DID) {
    console.warn(`[T1.7 Lock] Detected Hermes DID ${BANNED_HERMES_DID} on demo route; redirecting to ${DEFAULT_DEMO_DID}`);
    fromNumber = DEFAULT_DEMO_DID;
  }

  const vertical = sanitizeVertical(options.vertical);
  const toPhone = options.to;

  // Simulator mode if Twilio credentials are not configured or simulated flag requested
  const isSimulated = !accountSid || !authToken || env.DEMO_SIMULATOR_MODE === 'true';

  if (isSimulated) {
    return {
      success: true,
      statusCode: 200,
      payload: {
        success: true,
        simulated: true,
        to: toPhone,
        vertical,
        callerId: fromNumber,
        message: `Demo call queued for ${toPhone}. Answer your device to experience the ${vertical} voice persona.`
      }
    };
  }

  if (!fetchFn) {
    return {
      success: false,
      statusCode: 500,
      payload: {
        error: 'Fetch implementation unavailable',
        details: 'Native fetch or fetch polyfill is required for outbound dispatch'
      }
    };
  }

  const voiceServerBase = (env.VOICE_SERVER_URL || DEFAULT_VOICE_SERVER_URL).replace(/\/+$/, '');
  const twimlUrl = `${voiceServerBase}/voice/twiml?vertical=${encodeURIComponent(vertical)}`;

  const authHeader = 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const params = new URLSearchParams();
  params.append('To', toPhone);
  params.append('From', fromNumber);
  params.append('Url', twimlUrl);

  try {
    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Calls.json`;
    const twilioRes = await fetchFn(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'AgentAngel-LiveDemo/2.0'
      },
      body: params.toString()
    });

    let twilioData = {};
    const rawText = await twilioRes.text();
    try {
      twilioData = JSON.parse(rawText);
    } catch (_parseErr) {
      twilioData = { message: rawText || 'Non-JSON gateway response' };
    }

    if (twilioRes.ok) {
      return {
        success: true,
        statusCode: 200,
        payload: {
          success: true,
          callSid: twilioData.sid || 'queued',
          to: toPhone,
          vertical,
          message: `Live call placed! Ringing ${toPhone} in <3 seconds.`
        }
      };
    } else {
      return {
        success: false,
        statusCode: twilioRes.status >= 500 ? 502 : 400,
        payload: {
          error: 'Failed to dispatch call',
          details: twilioData.message || 'Twilio gateway error',
          code: twilioData.code || undefined
        }
      };
    }
  } catch (error) {
    return {
      success: false,
      statusCode: 500,
      payload: {
        error: 'Internal gateway error',
        details: error.message || 'Unknown network error'
      }
    };
  }
}

/**
 * Main serverless function handler.
 *
 * @param {any} req HTTP request object
 * @param {any} res HTTP response object
 * @param {object} [deps={}] Optional dependency overrides for testing
 */
async function handler(req, res, deps = {}) {
  // CORS Preflight
  if (req && req.method === 'OPTIONS') {
    return sendResponse(res, 204, null);
  }

  if (!req || req.method !== 'POST') {
    return sendResponse(res, 405, {
      error: 'Method not allowed',
      allowed: ['POST', 'OPTIONS']
    }, { 'Allow': 'POST, OPTIONS' });
  }

  const { body, parseError } = parseRequestBody(req);
  if (parseError) {
    return sendResponse(res, 400, {
      error: 'Malformed JSON payload in request body'
    });
  }

  const { phone, vertical } = body;
  const phoneValidation = normalizePhoneNumber(phone);
  if (!phoneValidation.valid) {
    return sendResponse(res, 400, {
      error: phoneValidation.error || 'Invalid phone number'
    });
  }

  // Rate limit by client IP or phone
  const clientIp = req.headers && (
    req.headers['x-forwarded-for'] ||
    req.headers['x-real-ip'] ||
    (req.socket && req.socket.remoteAddress) ||
    '127.0.0.1'
  );
  const rateLimitKey = `${clientIp}_${phoneValidation.formatted}`;

  const rateCheckFn = deps.checkRateLimit || checkRateLimit;
  if (!rateCheckFn(rateLimitKey)) {
    return sendResponse(res, 429, {
      error: 'Too many demo requests. Please wait a minute before requesting another call.'
    }, { 'Retry-After': '60' });
  }

  const selectedVertical = sanitizeVertical(vertical);

  const dispatchFn = deps.dispatchLiveCall || dispatchLiveCall;
  const result = await dispatchFn({
    to: phoneValidation.formatted,
    vertical: selectedVertical,
    env: deps.env || process.env
  }, deps.fetch);

  return sendResponse(res, result.statusCode, result.payload);
}

// Module exports
module.exports = handler;
module.exports.handler = handler;
module.exports.normalizePhoneNumber = normalizePhoneNumber;
module.exports.sanitizeVertical = sanitizeVertical;
module.exports.parseRequestBody = parseRequestBody;
module.exports.checkRateLimit = checkRateLimit;
module.exports.clearRateLimits = clearRateLimits;
module.exports.sendResponse = sendResponse;
module.exports.dispatchLiveCall = dispatchLiveCall;
module.exports.SUPPORTED_VERTICALS = SUPPORTED_VERTICALS;
module.exports.DEFAULT_VERTICAL = DEFAULT_VERTICAL;
module.exports.DEFAULT_DEMO_DID = DEFAULT_DEMO_DID;
module.exports.BANNED_HERMES_DID = BANNED_HERMES_DID;
module.exports.DEFAULT_VOICE_SERVER_URL = DEFAULT_VOICE_SERVER_URL;
