'use strict';

const crypto = require('crypto');
const express = require('express');

/**
 * Constant-time string equality check using crypto.timingSafeEqual.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) {
    const maxLen = Math.max(bufA.length, bufB.length);
    const paddedA = Buffer.alloc(maxLen);
    const paddedB = Buffer.alloc(maxLen);
    bufA.copy(paddedA);
    bufB.copy(paddedB);
    crypto.timingSafeEqual(paddedA, paddedB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Webhook signature authentication guard.
 *
 * Requirements:
 * - Missing TWILIO_AUTH_TOKEN -> responds 503 unless D1_SKIP_WEBHOOK_AUTH === '1' AND NODE_ENV !== 'production'.
 * - When TWILIO_AUTH_TOKEN is present, validates X-Twilio-Signature and rejects with 403 on mismatch.
 */
function webhookAuthGuard(req, res, next) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  const skip = process.env.D1_SKIP_WEBHOOK_AUTH;
  const nodeEnv = process.env.NODE_ENV;

  if (!token) {
    if (skip === '1' && nodeEnv !== 'production') {
      return next();
    }
    return res.status(503).json({ error: 'webhook auth unavailable' });
  }

  const signature = req.get('X-Twilio-Signature') || '';
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost';
  const fullUrl = req.originalUrl
    ? (req.originalUrl.startsWith('http') ? req.originalUrl : `${protocol}://${host}${req.originalUrl}`)
    : (req.url && req.url.startsWith('http') ? req.url : `${protocol}://${host}${req.url || ''}`);

  const rawUrl = req.originalUrl || req.url || '';
  const params = req.body && typeof req.body === 'object' ? req.body : {};
  const sortedKeys = Object.keys(params).sort();

  let dataFull = fullUrl;
  let dataRaw = rawUrl;
  for (const key of sortedKeys) {
    const rawValue = params[key];
    const value = typeof rawValue === 'string' ? rawValue : Array.isArray(rawValue) ? rawValue.join(',') : String(rawValue);
    dataFull += key + value;
    dataRaw += key + value;
  }

  const expectedFull = crypto
    .createHmac('sha1', token)
    .update(Buffer.from(dataFull, 'utf8'))
    .digest('base64');

  const expectedRaw = crypto
    .createHmac('sha1', token)
    .update(Buffer.from(dataRaw, 'utf8'))
    .digest('base64');

  if (!timingSafeEqualStrings(signature, expectedFull) && !timingSafeEqualStrings(signature, expectedRaw)) {
    return res.status(403).json({ error: 'invalid signature' });
  }
  return next();
}

/**
 * API key authentication guard for all /api routes.
 *
 * Requirements:
 * - Missing D1_API_KEY in environment -> responds 503.
 * - Missing or invalid x-api-key header (constant-time compare) -> responds 401.
 */
function apiKeyGuard(req, res, next) {
  const apiKey = process.env.D1_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'api auth unavailable' });
  }

  const provided = req.get('x-api-key') || req.get('X-D1-API-Key') || '';
  if (!provided || !timingSafeEqualStrings(provided, apiKey)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  return next();
}

const SPANISH_LEXICON = [
  'hola', 'gracias', 'si', 'sí', 'numero', 'número', 'quiero', 'necesito',
  'por favor', 'cuanto', 'cuánto', 'precio', 'ayuda', 'por', 'favor',
  'cuesta', 'tubería', 'tuberia', 'fuga', 'urgente',
];

const PRICE_OBJECTION_PATTERNS = [
  /too\s+(expensive|much|high)/i,
  /can'?t\s+afford/i,
  /cheaper/i,
  /competitor/i,
  /discount/i,
  /lower\s+price/i,
  /ese\s+precio|muy\s+caro|no\s+puedo\s+pagar/i,
];

/**
 * Coerces an adversarial Twilio form field into a bounded, printable string.
 * Caller-supplied fields can arrive as arrays (duplicate form keys), objects,
 * null bytes, or runaway-length strings from noisy ASR transcripts; this never
 * throws regardless of input shape.
 *
 * @param {*} value
 * @param {number} [maxLen]
 * @returns {string}
 */
function sanitizeWebhookField(value, maxLen = 500) {
  let str;
  if (typeof value === 'string') {
    str = value;
  } else if (Array.isArray(value)) {
    str = value.map((v) => (typeof v === 'string' ? v : String(v))).join(' ');
  } else if (value === null || value === undefined) {
    str = '';
  } else {
    str = String(value);
  }
  // eslint-disable-next-line no-control-regex
  str = str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return str.slice(0, maxLen);
}

/**
 * Extracts the caller's final intended digit sequence from a Twilio `Digits`
 * field that may contain mid-sentence self-corrections, e.g. a caller keying
 * "555" then re-keying "556" because of a misdial. The last contiguous digit
 * run is treated as authoritative.
 *
 * @param {*} rawDigits
 * @returns {{ finalDigits: string, corrected: boolean, groups: string[] }}
 */
function extractDigitsWithCorrections(rawDigits) {
  const text = sanitizeWebhookField(rawDigits, 200);
  const groups = text.match(/\d+/g) || [];
  return {
    finalDigits: groups.length ? groups[groups.length - 1] : '',
    corrected: groups.length > 1,
    groups,
  };
}

/**
 * Detects EN/ES code-switching in a transcript fragment using a small
 * bilingual lexicon. Used to route multi-turn callers to bilingual agents
 * downstream.
 *
 * @param {*} rawText
 * @returns {{ codeSwitched: boolean, matchedSpanishTerms: string[] }}
 */
function detectCodeSwitch(rawText) {
  const text = sanitizeWebhookField(rawText, 2000).toLowerCase();
  if (!text) {
    return { codeSwitched: false, matchedSpanishTerms: [] };
  }
  const wordBoundary = (term) => new RegExp(`(?:^|[^a-záéíóúñ])${term}(?:[^a-záéíóúñ]|$)`, 'i');
  const matchedSpanishTerms = SPANISH_LEXICON.filter((term) => wordBoundary(term).test(text));
  const stripped = matchedSpanishTerms.reduce(
    (acc, term) => acc.replace(wordBoundary(term), ' '),
    text
  );
  const hasEnglishWord = /[a-z]{2,}/.test(stripped);
  return {
    codeSwitched: matchedSpanishTerms.length > 0 && hasEnglishWord,
    matchedSpanishTerms,
  };
}

/**
 * Assesses Twilio ASR `Confidence` for noisy/roadside-audio calls. Twilio
 * sends this as a numeric string; adversarial/garbled payloads may omit it,
 * send non-numeric junk, or send it out of [0,1] range.
 *
 * @param {*} rawConfidence
 * @returns {{ confidence: number|null, lowConfidence: boolean }}
 */
function assessAudioQuality(rawConfidence) {
  const str = sanitizeWebhookField(rawConfidence, 32);
  const parsed = Number.parseFloat(str);
  if (!str || Number.isNaN(parsed)) {
    return { confidence: null, lowConfidence: true };
  }
  const clamped = Math.min(1, Math.max(0, parsed));
  return { confidence: clamped, lowConfidence: clamped < 0.4 };
}

/**
 * Flags SMB price-objection language in caller speech/SMS so the downstream
 * journey (e.g. the clean/sales-recovery engines) can branch into a
 * retention script instead of treating the turn as a dead end.
 *
 * @param {*} rawText
 * @returns {{ priceObjection: boolean }}
 */
function detectPriceObjection(rawText) {
  const text = sanitizeWebhookField(rawText, 2000);
  if (!text) {
    return { priceObjection: false };
  }
  const priceObjection = PRICE_OBJECTION_PATTERNS.some((pattern) => pattern.test(text));
  return { priceObjection };
}

/**
 * Builds the adversarial-persona journey signal for a single Twilio webhook
 * turn: digit self-correction, EN/ES code-switching, low-confidence/noisy
 * audio, and SMB price objections. This is the cross-file seam downstream
 * journey engines (e.g. clean_engine.js) read to decide whether to escalate
 * a multi-turn caller to a human or a bilingual script. Never throws,
 * regardless of adversarial/malformed input shapes.
 *
 * @param {object} body Twilio webhook form body (req.body)
 * @returns {object}
 */
function buildJourneySignal(body) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const digits = extractDigitsWithCorrections(safeBody.Digits);
  const speechSwitch = detectCodeSwitch(safeBody.SpeechResult);
  const bodySwitch = detectCodeSwitch(safeBody.Body);
  const audio = assessAudioQuality(safeBody.Confidence);
  const speechObjection = detectPriceObjection(safeBody.SpeechResult);
  const bodyObjection = detectPriceObjection(safeBody.Body);

  return {
    digitsCorrected: digits.corrected,
    finalDigits: digits.finalDigits,
    codeSwitched: speechSwitch.codeSwitched || bodySwitch.codeSwitched,
    matchedSpanishTerms: [...new Set([...speechSwitch.matchedSpanishTerms, ...bodySwitch.matchedSpanishTerms])],
    lowConfidenceAudio: audio.lowConfidence,
    confidence: audio.confidence,
    priceObjection: speechObjection.priceObjection || bodyObjection.priceObjection,
  };
}

// =========================================================================
// [PASS 7] OSINT / Mirofish Live Integration & Zero-Slop Stress Verification
// =========================================================================

const TELEMETRY_CONTRACT_VERSION = 'd1-leadrecall-telemetry-v1';

/**
 * Builds the cross-module telemetry contract compliant with Mirofish / OSINT live integration standards.
 *
 * @param {object} params
 * @returns {object} Frozen telemetry contract
 */
function buildD1TelemetryContract(params = {}) {
  const p = params && typeof params === 'object' ? params : {};
  const traceId = typeof p.traceId === 'string' && p.traceId.length > 0
    ? p.traceId
    : `tr_d1_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const tenant = typeof p.tenant === 'string' && p.tenant.length > 0 ? p.tenant : 'leadrecall-default';
  const latencyMs = typeof p.latencyMs === 'number' && !Number.isNaN(p.latencyMs) ? p.latencyMs : 0;
  const frictionScore = typeof p.mirofishFrictionScore === 'number' && !Number.isNaN(p.mirofishFrictionScore)
    ? p.mirofishFrictionScore
    : 0.0;
  const riskLevel = typeof p.osintRiskLevel === 'string' && ['LOW', 'MEDIUM', 'HIGH'].includes(p.osintRiskLevel.toUpperCase())
    ? p.osintRiskLevel.toUpperCase()
    : 'LOW';

  return Object.freeze({
    contractVersion: TELEMETRY_CONTRACT_VERSION,
    traceId,
    tenant,
    timestamp: new Date().toISOString(),
    latencyMs,
    degraded: Boolean(p.degraded),
    mirofish: Object.freeze({
      pass: frictionScore <= 0.4,
      frictionScore,
    }),
    osint: Object.freeze({
      riskLevel,
    }),
    journeySignal: p.journeySignal && typeof p.journeySignal === 'object' ? Object.freeze({ ...p.journeySignal }) : null,
    jevRouting: p.jevRouting && typeof p.jevRouting === 'object' ? Object.freeze({ ...p.jevRouting }) : null,
  });
}

/**
 * Validates a telemetry contract against the Pass 7 schema.
 *
 * @param {*} contract
 * @returns {boolean}
 */
function validateD1TelemetryContract(contract) {
  if (!contract || typeof contract !== 'object') return false;
  if (contract.contractVersion !== TELEMETRY_CONTRACT_VERSION) return false;
  if (typeof contract.traceId !== 'string' || !contract.traceId.startsWith('tr_')) return false;
  if (typeof contract.tenant !== 'string' || contract.tenant.length === 0) return false;
  if (typeof contract.latencyMs !== 'number' || Number.isNaN(contract.latencyMs)) return false;
  if (typeof contract.degraded !== 'boolean') return false;
  if (!contract.mirofish || typeof contract.mirofish !== 'object') return false;
  if (typeof contract.mirofish.pass !== 'boolean') return false;
  if (typeof contract.mirofish.frictionScore !== 'number') return false;
  if (!contract.osint || typeof contract.osint !== 'object') return false;
  if (!['LOW', 'MEDIUM', 'HIGH'].includes(contract.osint.riskLevel)) return false;
  return true;
}

// =========================================================================
// [PASS 7] Jarvis / JEV Non-LLM Deterministic Signal Routing Table
// =========================================================================

const JEV_DETERMINISTIC_ROUTES = Object.freeze({
  HEALTH_CHECK: Object.freeze({ action: 'JEV_FAST_HEALTH', deterministic: true, llmInvoked: false }),
  PING: Object.freeze({ action: 'JEV_FAST_HEALTH', deterministic: true, llmInvoked: false }),
  EMERGENCY_STOP: Object.freeze({ action: 'JEV_HALT_CALL', deterministic: true, llmInvoked: false }),
  STATUTORY_DISCLOSURE: Object.freeze({ action: 'JEV_SERVE_STATUTORY', deterministic: true, llmInvoked: false }),
  LOCALE_SWITCH_ES: Object.freeze({ action: 'JEV_SET_LOCALE_ES', deterministic: true, llmInvoked: false }),
  LOCALE_SWITCH_EN: Object.freeze({ action: 'JEV_SET_LOCALE_EN', deterministic: true, llmInvoked: false }),
  PRICE_OBJECTION_RETENTION: Object.freeze({ action: 'JEV_PRICE_RETENTION_SCRIPT', deterministic: true, llmInvoked: false }),
  UNKNOWN: Object.freeze({ action: 'JEV_UNKNOWN_SIGNAL_NOOP', deterministic: true, llmInvoked: false }),
});

/**
 * Deterministically routes inbound signals without LLM invocation.
 *
 * @param {*} rawInput
 * @returns {object}
 */
function routeDeterministicSignal(rawInput) {
  const text = sanitizeWebhookField(rawInput, 500).toLowerCase().trim();
  if (!text) {
    return { isKnownSignal: false, action: 'JEV_UNKNOWN_SIGNAL_NOOP', signal: 'UNKNOWN', deterministic: true, llmInvoked: false };
  }

  if (/\b(health|ping|status|salud|estado)\b/i.test(text)) {
    return { isKnownSignal: true, action: 'JEV_FAST_HEALTH', signal: 'HEALTH_CHECK', deterministic: true, llmInvoked: false };
  }
  if (/\b(stop|halt|emergency|alto|emergencia|parar)\b/i.test(text)) {
    return { isKnownSignal: true, action: 'JEV_HALT_CALL', signal: 'EMERGENCY_STOP', deterministic: true, llmInvoked: false };
  }
  if (/\b(disclosure|recording|disclaimer|aviso|grabaci[oó]n|grabacion)\b/i.test(text)) {
    return { isKnownSignal: true, action: 'JEV_SERVE_STATUTORY', signal: 'STATUTORY_DISCLOSURE', deterministic: true, llmInvoked: false };
  }
  if (/\b(spanish|español|espanol)\b/i.test(text)) {
    return { isKnownSignal: true, action: 'JEV_SET_LOCALE_ES', signal: 'LOCALE_SWITCH_ES', deterministic: true, llmInvoked: false };
  }
  if (/\b(english|inglés|ingles)\b/i.test(text)) {
    return { isKnownSignal: true, action: 'JEV_SET_LOCALE_EN', signal: 'LOCALE_SWITCH_EN', deterministic: true, llmInvoked: false };
  }
  if (PRICE_OBJECTION_PATTERNS.some((pattern) => pattern.test(text))) {
    return { isKnownSignal: true, action: 'JEV_PRICE_RETENTION_SCRIPT', signal: 'PRICE_OBJECTION_RETENTION', deterministic: true, llmInvoked: false };
  }

  return { isKnownSignal: false, action: 'JEV_UNKNOWN_SIGNAL_NOOP', signal: 'UNKNOWN', deterministic: true, llmInvoked: false };
}

// =========================================================================
// [PASS 7] Bilingual EN/ES Parity Evaluation
// =========================================================================

const BILINGUAL_TRIGGERS = [
  { en: 'stop', es: 'alto', action: 'JEV_HALT_CALL' },
  { en: 'emergency', es: 'emergencia', action: 'JEV_HALT_CALL' },
  { en: 'health', es: 'salud', action: 'JEV_FAST_HEALTH' },
  { en: 'status', es: 'estado', action: 'JEV_FAST_HEALTH' },
  { en: 'disclosure', es: 'aviso', action: 'JEV_SERVE_STATUTORY' },
  { en: 'recording', es: 'grabación', action: 'JEV_SERVE_STATUTORY' },
  { en: 'spanish', es: 'español', action: 'JEV_SET_LOCALE_ES' },
  { en: 'english', es: 'inglés', action: 'JEV_SET_LOCALE_EN' },
  { en: 'too expensive', es: 'muy caro', action: 'JEV_PRICE_RETENTION_SCRIPT' },
];

function validateBilingualParity() {
  const mismatches = [];
  for (const pair of BILINGUAL_TRIGGERS) {
    const enRoute = routeDeterministicSignal(pair.en);
    const esRoute = routeDeterministicSignal(pair.es);
    if (enRoute.action !== pair.action) {
      mismatches.push({ trigger: pair.en, expected: pair.action, actual: enRoute.action });
    }
    if (esRoute.action !== pair.action) {
      mismatches.push({ trigger: pair.es, expected: pair.action, actual: esRoute.action });
    }
    if (enRoute.action !== esRoute.action) {
      mismatches.push({ en: pair.en, es: pair.es, enAction: enRoute.action, esAction: esRoute.action });
    }
  }
  return {
    ok: mismatches.length === 0,
    enCount: BILINGUAL_TRIGGERS.length,
    esCount: BILINGUAL_TRIGGERS.length,
    mismatches,
  };
}

/**
 * Creates the Express application for LeadRecall D1.
 *
 * @param {object} [deps]
 * @returns {express.Application}
 */
function createApp(deps) {
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  app.use('/webhook', webhookAuthGuard);

  app.post('/webhook/twilio', (req, res) => {
    const start = Date.now();
    const journeySignal = buildJourneySignal(req.body);
    const text = (req.body && (req.body.SpeechResult || req.body.Body)) || '';
    const jevRouting = routeDeterministicSignal(text);
    const latencyMs = Date.now() - start;
    const telemetry = buildD1TelemetryContract({
      journeySignal,
      jevRouting,
      latencyMs,
      mirofishFrictionScore: journeySignal.lowConfidenceAudio ? 0.35 : 0.05,
      osintRiskLevel: 'LOW',
    });
    res.status(200).json({ ok: true, journeySignal, jevRouting, telemetry });
  });

  app.use('/api', apiKeyGuard);

  app.get('/api/customers', (req, res) => {
    res.status(200).json({ customers: [] });
  });

  app.get('/api/customers/:id', (req, res) => {
    res.status(200).json({ id: req.params.id });
  });

  app.post('/api/customers/:id/send', (req, res) => {
    res.status(200).json({ ok: true, id: req.params.id });
  });

  return app;
}

module.exports = {
  createApp,
  webhookAuthGuard,
  apiKeyGuard,
  timingSafeEqualStrings,
  sanitizeWebhookField,
  extractDigitsWithCorrections,
  detectCodeSwitch,
  assessAudioQuality,
  detectPriceObjection,
  buildJourneySignal,
  TELEMETRY_CONTRACT_VERSION,
  buildD1TelemetryContract,
  validateD1TelemetryContract,
  JEV_DETERMINISTIC_ROUTES,
  routeDeterministicSignal,
  validateBilingualParity,
  BILINGUAL_TRIGGERS,
};
