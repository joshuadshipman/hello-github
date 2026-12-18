'use strict';

/**
 * exif_dispatch_fleet_wire_guard.js
 * ============================================================================
 * GOLIVE-P2-SERVER-WIRE-EXIF-DISPATCH-FLEET-01 -- Production Wiring Patch
 * (INGEST-VOICE-GOLIVE-P2-SERVER-WIRE-EXIF-DISPATCH-FLEET-01)
 *
 * Hardens the angel-voice-server dispatch path where a caller's MMS/portal
 * damage photos are handed to the fleet dispatcher mid-call:
 *
 *  1. EXIF privacy scrub   -- device identifiers (Make/Model/Serial/Software/
 *                             Owner/Thumbnail) are never forwarded; GPS is only
 *                             forwarded with explicit consent and is coarsened
 *                             to ~110 m (3 decimals) so the fleet gets a
 *                             routing hint, not a surveillance-grade fix.
 *  2. Token-efficient fleet envelope -- abbreviated, whitelisted, length-bounded
 *                             keys with deterministic ordering so the dispatch
 *                             prompt/payload stays under a hard token budget
 *                             regardless of what the LLM slot filler produced.
 *  3. Dispatch latency budget -- pure sub-300 ms budget evaluator that hands
 *                             off to the existing comfort-filler engine
 *                             (toolType 'dispatch') so the caller never hears
 *                             dead air while fleet availability is resolved.
 *  4. Server wiring verify -- confirms this module and the voice QoS/barge-in
 *                             guard load side-by-side and expose the contracts
 *                             the webhook server relies on.
 *
 * All functions are pure and synchronous. No network, no filesystem writes,
 * no paid API -- $0 by construction.
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');

const GPS_COARSEN_DECIMALS = 3; // ~110 m at the equator
const DEFAULT_TOKEN_BUDGET = 400;
const DEFAULT_DISPATCH_BUDGET_MS = 300;
const MAX_PHOTOS_PER_ENVELOPE = 4;
const MAX_SLOT_CHARS = 120;
const MAX_NOTE_CHARS = 240;

// EXIF tags that identify the caller's device or person -- never forwarded.
const EXIF_DENY_TAGS = Object.freeze([
  'Make', 'Model', 'BodySerialNumber', 'SerialNumber', 'LensSerialNumber',
  'Software', 'Artist', 'Copyright', 'OwnerName', 'CameraOwnerName',
  'ImageUniqueID', 'HostComputer', 'thumbnail', 'ThumbnailImage',
  'MakerNote', 'UserComment', 'XPAuthor', 'XPComment', 'ImageDescription'
]);

// GPS tags that only pass through (coarsened) when the caller consented.
const EXIF_GPS_TAGS = Object.freeze([
  'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef',
  'GPSAltitude', 'GPSAltitudeRef', 'GPSTimeStamp', 'GPSDateStamp',
  'GPSPosition', 'latitude', 'longitude'
]);

// Canonical fleet slot abbreviations: long LLM slot names -> 2-3 char keys.
const SLOT_ABBREVIATIONS = Object.freeze({
  trade: 'tr',
  issue_type: 'is',
  issueType: 'is',
  severity: 'sv',
  address: 'ad',
  location: 'ad',
  zip_code: 'zp',
  zipCode: 'zp',
  contactPhone: 'ph',
  phone: 'ph',
  callback_number: 'ph',
  callerName: 'nm',
  caller_name: 'nm',
  policy_number: 'pn',
  policyNumber: 'pn',
  claim_number: 'cn',
  language: 'lg',
  preferred_window: 'win',
  preferredWindow: 'win',
  notes: 'nt'
});

const ENVELOPE_KEY_ORDER = Object.freeze([
  'v', 'cs', 'tr', 'sv', 'is', 'ad', 'zp', 'ph', 'nm', 'pn', 'cn', 'lg', 'win', 'nt', 'px'
]);

function toFiniteNumber(value) {
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function coarsen(value, decimals) {
  const n = toFiniteNumber(value);
  if (n === null) return null;
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function clampString(value, maxChars) {
  const s = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  return s.length > maxChars ? s.slice(0, maxChars - 1) + '…' : s;
}

/**
 * Approximate token count for budgeting (4 chars/token heuristic, ceiling).
 * Deterministic and model-agnostic; intentionally conservative.
 */
function estimateTokens(text) {
  const s = typeof text === 'string' ? text : JSON.stringify(text == null ? '' : text);
  return Math.ceil(s.length / 4);
}

/**
 * 1. EXIF privacy scrub for dispatch.
 * Returns only the whitelisted, dispatch-relevant fields:
 *   o  orientation (1-8) so the fleet app renders the photo upright
 *   t  capture timestamp (ISO) when parseable
 *   g  [lat, lng] coarsened to 3 decimals, ONLY when consentGps === true
 * Every denied tag is reported so the caller can audit what was dropped.
 */
function scrubPhotoExifForDispatch(exif, options = {}) {
  const src = (exif && typeof exif === 'object' && !Array.isArray(exif)) ? exif : {};
  const consentGps = options.consentGps === true;
  const dropped = [];

  for (const tag of EXIF_DENY_TAGS) {
    if (Object.prototype.hasOwnProperty.call(src, tag)) dropped.push(tag);
  }

  const out = {};

  const orientation = toFiniteNumber(src.Orientation);
  if (orientation !== null && orientation >= 1 && orientation <= 8) out.o = orientation;

  const rawTs = src.DateTimeOriginal || src.CreateDate || src.DateTime;
  if (rawTs) {
    // EXIF "YYYY:MM:DD HH:MM:SS" -> ISO-parsable
    const normalized = String(rawTs).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T');
    const ms = Date.parse(normalized);
    if (Number.isFinite(ms)) out.t = new Date(ms).toISOString();
  }

  const hasGps = EXIF_GPS_TAGS.some(tag => Object.prototype.hasOwnProperty.call(src, tag));
  let gpsAction = 'none_present';
  if (hasGps) {
    if (consentGps) {
      let lat = toFiniteNumber(src.latitude != null ? src.latitude : src.GPSLatitude);
      let lng = toFiniteNumber(src.longitude != null ? src.longitude : src.GPSLongitude);
      if (lat !== null && String(src.GPSLatitudeRef || '').toUpperCase() === 'S' && lat > 0) lat = -lat;
      if (lng !== null && String(src.GPSLongitudeRef || '').toUpperCase() === 'W' && lng > 0) lng = -lng;
      if (lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        out.g = [coarsen(lat, GPS_COARSEN_DECIMALS), coarsen(lng, GPS_COARSEN_DECIMALS)];
        gpsAction = 'forwarded_coarsened_with_consent';
      } else {
        gpsAction = 'stripped_invalid_coordinates';
      }
    } else {
      gpsAction = 'stripped_no_consent';
    }
    for (const tag of EXIF_GPS_TAGS) {
      if (Object.prototype.hasOwnProperty.call(src, tag)) dropped.push(tag);
    }
  }

  return {
    safe: out,
    droppedTags: dropped,
    gpsAction,
    consentGps,
    // Hard guarantee: output never contains any deny-listed or raw GPS key.
    leakFree: Object.keys(out).every(k => k === 'o' || k === 't' || k === 'g')
  };
}

/**
 * 2. Token-efficient fleet dispatch envelope.
 * Abbreviates slot keys, bounds every string, caps photo count, orders keys
 * deterministically, and reports token usage against a hard budget.
 */
function buildFleetDispatchEnvelope(input = {}) {
  const tokenBudget = Number(input.tokenBudget || DEFAULT_TOKEN_BUDGET);
  const slots = (input.slots && typeof input.slots === 'object') ? input.slots : {};
  const consentGps = input.consentGps === true;

  const compact = { v: 1 };
  if (input.callSid) compact.cs = clampString(input.callSid, 40);
  if (input.trade) compact.tr = clampString(input.trade, 24).toLowerCase();

  const ignoredSlots = [];
  for (const [key, value] of Object.entries(slots)) {
    const abbr = SLOT_ABBREVIATIONS[key];
    if (!abbr) { ignoredSlots.push(key); continue; }
    if (value == null || value === '') continue;
    const max = abbr === 'nt' ? MAX_NOTE_CHARS : MAX_SLOT_CHARS;
    const clamped = clampString(value, max);
    if (!clamped) continue;
    // First writer wins for aliased slots (e.g. phone vs contactPhone).
    if (!Object.prototype.hasOwnProperty.call(compact, abbr)) compact[abbr] = clamped;
  }

  const photosIn = Array.isArray(input.photos) ? input.photos : [];
  const px = [];
  const scrubReports = [];
  for (const photo of photosIn.slice(0, MAX_PHOTOS_PER_ENVELOPE)) {
    const report = scrubPhotoExifForDispatch(photo && photo.exif, { consentGps });
    scrubReports.push(report);
    const entry = { id: clampString((photo && (photo.id || photo.sid)) || ('p' + (px.length + 1)), 34) };
    if (report.safe.o != null) entry.o = report.safe.o;
    if (report.safe.t) entry.t = report.safe.t;
    if (report.safe.g) entry.g = report.safe.g;
    px.push(entry);
  }
  if (px.length) compact.px = px;

  const envelope = {};
  for (const k of ENVELOPE_KEY_ORDER) {
    if (Object.prototype.hasOwnProperty.call(compact, k)) envelope[k] = compact[k];
  }

  const serialized = JSON.stringify(envelope);
  const approxTokens = estimateTokens(serialized);

  return {
    envelope,
    serialized,
    approxTokens,
    tokenBudget,
    underBudget: approxTokens <= tokenBudget,
    photosIncluded: px.length,
    photosDropped: Math.max(0, photosIn.length - px.length),
    ignoredSlots,
    exifLeakFree: scrubReports.every(r => r.leakFree),
    scrubReports
  };
}

/**
 * 3. Dispatch latency budget.
 * Pure evaluator: within budget -> continue silently; over budget -> emit the
 * existing 'dispatch' comfort filler via the QoS guard so there is no dead air.
 */
function evaluateDispatchLatencyBudget(options = {}) {
  const elapsedMs = Math.max(0, Number(options.elapsedMs || 0));
  const budgetMs = Number(options.budgetMs || DEFAULT_DISPATCH_BUDGET_MS);
  const language = options.language || 'en';
  const alreadyEmittedFiller = Boolean(options.alreadyEmittedFiller);

  if (elapsedMs <= budgetMs) {
    return { withinBudget: true, elapsedMs, budgetMs, action: 'CONTINUE_SILENT', filler: null };
  }

  let filler = null;
  try {
    const qos = require(path.join(__dirname, 'voice_service_quality_telemetry_and_bargein_guard.js'));
    filler = qos.evaluateLatencyFillerFrame({
      elapsedMs,
      thresholdMs: budgetMs,
      language,
      toolType: 'dispatch',
      alreadyEmittedFiller
    });
  } catch (_) {
    filler = null;
  }

  return {
    withinBudget: false,
    elapsedMs,
    budgetMs,
    action: filler && filler.shouldEmitFiller ? 'EMIT_DISPATCH_FILLER' : 'ESCALATE_DISPATCH_TIMEOUT',
    filler
  };
}

/**
 * 4. Server wiring verification.
 * Confirms this module and the QoS/barge-in guard are both present, load
 * natively, and expose the functions the webhook server dispatch path needs.
 */
function verifyServerWiring(baseDir = __dirname) {
  const checks = [];
  const need = {
    'voice_service_quality_telemetry_and_bargein_guard.js': ['evaluateLatencyFillerFrame', 'routeDeterministicSignal', 'computeCallQoSTelemetry'],
    'exif_dispatch_fleet_wire_guard.js': ['scrubPhotoExifForDispatch', 'buildFleetDispatchEnvelope', 'evaluateDispatchLatencyBudget']
  };
  let ok = true;
  for (const [file, fns] of Object.entries(need)) {
    const full = path.join(baseDir, file);
    const exists = fs.existsSync(full);
    let missing = fns.slice();
    if (exists) {
      try {
        const mod = require(full);
        missing = fns.filter(fn => typeof mod[fn] !== 'function');
      } catch (_) { /* leave missing populated */ }
    }
    const good = exists && missing.length === 0;
    if (!good) ok = false;
    checks.push({ module: file, exists, missingExports: missing, status: good ? 'WIRED' : 'NOT_WIRED' });
  }
  return { ok, checks };
}

/**
 * 5. Cross-system handoff gate (Pass 3: cross-service workflow seam).
 * Wraps the fleet envelope in a single stable contract so webhook dispatch,
 * the post-call Groq/AxiRate 12-defect flywheel, and Second Brain sync all
 * read the SAME readiness decision instead of re-deriving it independently.
 * Fails closed: if the EXIF leak-free guarantee, the token budget, or an
 * explicitly supplied prospect-gate verification do not all hold, no
 * downstream target is listed and callers must not forward the payload.
 */
function buildCrossSystemHandoffPayload(input = {}) {
  const envelopeResult = buildFleetDispatchEnvelope(input);
  const prospectGate = (input.prospectGate && typeof input.prospectGate === 'object') ? input.prospectGate : null;
  const prospectGateVerified = prospectGate ? prospectGate.verified === true : null;

  const blockers = [];
  if (!envelopeResult.exifLeakFree) blockers.push('exif_leak_risk');
  if (!envelopeResult.underBudget) blockers.push('token_budget_exceeded');
  if (prospectGate && !prospectGateVerified) blockers.push('prospect_gate_not_verified');

  const readyForHandoff = blockers.length === 0;

  return {
    schemaVersion: 1,
    source: 'angel-voice-server.exif_dispatch_fleet_wire_guard',
    generatedAt: new Date().toISOString(),
    callSid: input.callSid ? clampString(input.callSid, 40) : null,
    readyForHandoff,
    blockers,
    fleetEnvelope: envelopeResult.envelope,
    fleetEnvelopeSerialized: envelopeResult.serialized,
    exifLeakFree: envelopeResult.exifLeakFree,
    underBudget: envelopeResult.underBudget,
    prospectGateVerified,
    // Downstream cross-system seams this payload may be forwarded to, but
    // ONLY when readyForHandoff === true; otherwise this list is empty.
    targets: readyForHandoff
      ? ['webhook_fleet_dispatch', 'groq_axirate_flywheel', 'second_brain_sync']
      : []
  };
}

module.exports = {
  GPS_COARSEN_DECIMALS,
  DEFAULT_TOKEN_BUDGET,
  DEFAULT_DISPATCH_BUDGET_MS,
  MAX_PHOTOS_PER_ENVELOPE,
  EXIF_DENY_TAGS,
  EXIF_GPS_TAGS,
  SLOT_ABBREVIATIONS,
  estimateTokens,
  scrubPhotoExifForDispatch,
  buildFleetDispatchEnvelope,
  evaluateDispatchLatencyBudget,
  verifyServerWiring,
  buildCrossSystemHandoffPayload
};
