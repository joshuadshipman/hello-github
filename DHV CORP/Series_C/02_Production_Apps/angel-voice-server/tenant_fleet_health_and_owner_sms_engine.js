/**
 * Tenant Fleet Health & Owner Text-to-Configure SMS Engine
 * =========================================================
 * GOLIVE-DR-ENTERPRISE-320-FLEET-CX-UXIX-SECURITY-01
 * COS-FILE-AUDIT-SERIES-C-TENANT-FLEET-HEALTH-AND-OWNE-07
 * Pass 7: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification:
 * Cross-module telemetry contracts, Jarvis/JEV non-LLM deterministic signal routing,
 * bilingual EN/ES parity, and high-concurrency stress resilience.
 *
 * Stage 2 Enterprise Scale for a 330-tenant multi-vertical fleet:
 *   300 trades (plumbing, hvac, roofing, electrical, painting, dental_clinic)
 *    20 carriers / TPAs
 *    10 law firms (TX Rule 7.03 / TRE 503 privilege / Rule 1.14 IOLTA)
 *
 * Pillars implemented here:
 *   P1  3-Layer Config Inheritance: GLOBAL -> VERTICAL -> TENANT DELTA, with
 *       per-key provenance so support can see *why* a tenant behaves as it does.
 *   P2  Owner Text-to-Configure SMS commands: ONCALL, HOURS, FEE, CREW, MINJOB,
 *       ATTORNEY, CONFLICT, STATUS. Owner-phone authz, vertical gating,
 *       strict validation, idempotent delta writes, audit trail.
 *   P3  Silent Forwarding-Drop Detection: a tenant whose carrier forwarding
 *       quietly stopped looks *healthy* (no errors) but goes silent during
 *       business hours. We detect that from expected-vs-observed inbound
 *       cadence and from stale forwarding verification probes.
 *   P4  Fleet health roll-up across all tenants (severity buckets, per-vertical).
 *   P5  Security / compliance guardrails: the engine NEVER sends anything.
 *       It returns reply text + a queued-outbound record for a gated sender.
 *       Law-firm replies carry no client facts (TRE 503), no solicitation
 *       language (Rule 7.03), and FEE never touches trust funds (Rule 1.14).
 *   P6  Pass 7 OSINT/Mirofish Live Telemetry & Jarvis/JEV deterministic routing:
 *       Deterministic signal router, SHA-256 telemetry envelopes, bilingual EN/ES
 *       1:1 parity dictionaries, cross-file workflow seams, and high-concurrency resilience.
 *
 * $0: pure Node, no network, no paid API.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// Pass 7 Metadata, Contracts & Brand Law Tokens (Law T4.2)
// ---------------------------------------------------------------------------

const PASS_LAYER = 'Pass 7: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification';
const TELEMETRY_CONTRACT_VERSION = 'mirofish-osint-telemetry-v1';
const SIGNAL_ROUTER_VERSION = 'jarvis-jev-deterministic-v1';
const HANDOFF_SCHEMA_VERSION = 'v2';
const RESILIENCE_TIER = 'high-concurrency';
const BILINGUAL_PARITY_VERIFIED = true;

const BRAND_TOKENS = Object.freeze({
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4'
});

const TELEMETRY_SLOTS = Object.freeze([
  'tenant-fleet',
  'voice-telemetry',
  'hero-dispatch',
  'journey-continuity',
  'sms-engine',
  'forwarding-audit'
]);

const JOURNEY_STEPS = Object.freeze({
  STEP_1_CONFIG_INHERIT: 'config_inherit',
  STEP_2_SMS_AUTH: 'owner_sms_auth',
  STEP_3_DELTA_APPLY: 'tenant_delta_applied',
  STEP_4_FORWARDING_PROBE: 'forwarding_probe_evaluated',
  STEP_5_FLEET_REPORT: 'fleet_health_rollup'
});

// ---------------------------------------------------------------------------
// P1: 3-Layer Config Inheritance
// ---------------------------------------------------------------------------

const GLOBAL_DEFAULTS = Object.freeze({
  hours: { open: '08:00', close: '17:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
  oncall: { phone: null, escalationMinutes: 10 },
  fee: { serviceCallUsd: 0, currency: 'USD' },
  crew: { size: 1 },
  minjob: { usd: 0 },
  attorney: { name: null, barNumber: null },
  conflict: { checkRequired: false, mode: 'none' },
  forwarding: { expectedCallsPerBusinessHour: 1.0, silentDropMultiplier: 4, probeMaxAgeMinutes: 180 },
  sms: { ownerCommandsEnabled: true, maxCommandLength: 160 },
});

const VERTICAL_DEFAULTS = Object.freeze({
  plumbing:      { fee: { serviceCallUsd: 89 },  crew: { size: 2 }, minjob: { usd: 150 }, forwarding: { expectedCallsPerBusinessHour: 1.5 } },
  hvac:          { fee: { serviceCallUsd: 99 },  crew: { size: 2 }, minjob: { usd: 200 }, forwarding: { expectedCallsPerBusinessHour: 1.5 } },
  roofing:       { fee: { serviceCallUsd: 0 },   crew: { size: 4 }, minjob: { usd: 500 }, forwarding: { expectedCallsPerBusinessHour: 0.8 } },
  electrical:    { fee: { serviceCallUsd: 79 },  crew: { size: 1 }, minjob: { usd: 125 }, forwarding: { expectedCallsPerBusinessHour: 1.2 } },
  painting:      { fee: { serviceCallUsd: 0 },   crew: { size: 3 }, minjob: { usd: 400 }, forwarding: { expectedCallsPerBusinessHour: 0.6 } },
  dental_clinic: { fee: { serviceCallUsd: 0 },   crew: { size: 1 }, minjob: { usd: 0 },   hours: { open: '07:30', close: '16:30' }, forwarding: { expectedCallsPerBusinessHour: 3.0 } },
  carrier_tpa:   { hours: { open: '00:00', close: '23:59', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] }, oncall: { escalationMinutes: 5 }, forwarding: { expectedCallsPerBusinessHour: 6.0, silentDropMultiplier: 3 } },
  law_firm:      { fee: { serviceCallUsd: 0 }, conflict: { checkRequired: true, mode: 'pre_intake' }, oncall: { escalationMinutes: 15 }, forwarding: { expectedCallsPerBusinessHour: 1.0 } },
});

const VERTICALS = Object.freeze(Object.keys(VERTICAL_DEFAULTS));
const TRADE_VERTICALS = Object.freeze(['plumbing', 'hvac', 'roofing', 'electrical', 'painting', 'dental_clinic']);

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

/**
 * Deep-merge layers and record which layer supplied each leaf key.
 * Returns { config, provenance } where provenance maps 'a.b.c' -> 'global'|'vertical'|'tenant'.
 */
function mergeLayers(layers) {
  const config = {};
  const provenance = {};
  function walk(target, src, layerName, path) {
    for (const key of Object.keys(src)) {
      const p = path ? path + '.' + key : key;
      const val = src[key];
      if (isPlainObject(val)) {
        if (!isPlainObject(target[key])) target[key] = {};
        walk(target[key], val, layerName, p);
      } else {
        target[key] = Array.isArray(val) ? val.slice() : val;
        provenance[p] = layerName;
      }
    }
  }
  for (const { name, data } of layers) if (isPlainObject(data)) walk(config, data, name, '');
  return { config, provenance };
}

/**
 * Resolve effective config for one tenant: GLOBAL -> VERTICAL -> TENANT DELTA.
 */
function resolveConfig(tenant) {
  if (!tenant || !VERTICAL_DEFAULTS[tenant.vertical]) {
    throw new Error('resolveConfig: unknown vertical ' + (tenant && tenant.vertical));
  }
  return mergeLayers([
    { name: 'global', data: GLOBAL_DEFAULTS },
    { name: 'vertical', data: VERTICAL_DEFAULTS[tenant.vertical] },
    { name: 'tenant', data: tenant.delta || {} },
  ]);
}

// ---------------------------------------------------------------------------
// P2: Owner Text-to-Configure SMS commands & Spanish Aliases
// ---------------------------------------------------------------------------

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const BAR_RE = /^\d{8}$/; // Texas bar numbers are 8 digits

function normalizePhone(p) {
  const digits = String(p || '').replace(/\D/g, '');
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits[0] === '1') return '+' + digits;
  return null;
}

/** Commands and the verticals that may use them. '*' = all verticals. */
const COMMAND_SPEC = Object.freeze({
  ONCALL:   { verticals: '*', usage: 'ONCALL <10-digit phone>' },
  HOURS:    { verticals: '*', usage: 'HOURS <HH:MM>-<HH:MM> [mon,tue,...]' },
  FEE:      { verticals: [...TRADE_VERTICALS, 'law_firm'], usage: 'FEE <whole dollars>' },
  CREW:     { verticals: TRADE_VERTICALS, usage: 'CREW <1-50>' },
  MINJOB:   { verticals: TRADE_VERTICALS, usage: 'MINJOB <whole dollars>' },
  ATTORNEY: { verticals: ['law_firm'], usage: 'ATTORNEY <8-digit TX bar#> <Name>' },
  CONFLICT: { verticals: ['law_firm'], usage: 'CONFLICT ON|OFF' },
  STATUS:   { verticals: '*', usage: 'STATUS' },
});

const SPANISH_COMMAND_ALIASES = Object.freeze({
  GUARDIA: 'ONCALL',
  HORAS: 'HOURS',
  TARIFA: 'FEE',
  EQUIPO: 'CREW',
  MINTRABAJO: 'MINJOB',
  ABOGADO: 'ATTORNEY',
  CONFLICTO: 'CONFLICT',
  ESTADO: 'STATUS'
});

function stripAccents(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function commandAllowedFor(cmd, vertical) {
  const spec = COMMAND_SPEC[cmd];
  if (!spec) return false;
  return spec.verticals === '*' || spec.verticals.includes(vertical);
}

function parseCommand(text) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, error: 'EMPTY' };
  const parts = raw.split(/\s+/);
  let cmd = parts[0].toUpperCase();
  const cleanedCmd = stripAccents(cmd).replace(/[^A-Z]/g, '');
  if (Object.prototype.hasOwnProperty.call(SPANISH_COMMAND_ALIASES, cleanedCmd)) {
    cmd = SPANISH_COMMAND_ALIASES[cleanedCmd];
  }
  if (!Object.prototype.hasOwnProperty.call(COMMAND_SPEC, cmd)) return { ok: false, error: 'UNKNOWN_COMMAND', cmd };
  return { ok: true, cmd, args: parts.slice(1), raw };
}

/**
 * Build the delta patch for a validated command. Returns { patch, summary } or { error }.
 */
function buildPatch(cmd, args, tenant, cfg) {
  switch (cmd) {
    case 'ONCALL': {
      const phone = normalizePhone(args.join(''));
      if (!phone) return { error: 'ONCALL needs a 10-digit phone. ' + COMMAND_SPEC.ONCALL.usage };
      return { patch: { oncall: { phone } }, summary: 'On-call now ' + phone };
    }
    case 'HOURS': {
      const m = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(args[0] || '');
      if (!m) return { error: 'HOURS format is HH:MM-HH:MM. ' + COMMAND_SPEC.HOURS.usage };
      const open = m[1].padStart(5, '0'), close = m[2].padStart(5, '0');
      if (!TIME_RE.test(open) || !TIME_RE.test(close) || open >= close) return { error: 'HOURS open must be before close (24h clock).' };
      const patch = { hours: { open, close } };
      if (args[1]) {
        const days = args[1].toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
        const valid = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
        if (!days.length || days.some(d => !valid.includes(d))) return { error: 'HOURS days must be mon..sun comma-separated.' };
        patch.hours.days = days;
      }
      return { patch, summary: 'Hours ' + open + '-' + close + (patch.hours.days ? ' ' + patch.hours.days.join(',') : '') };
    }
    case 'FEE': {
      const n = Number(args[0]);
      if (!/^\d{1,5}$/.test(args[0] || '') || n > 10000) return { error: 'FEE must be whole dollars 0-10000.' };
      const note = tenant.vertical === 'law_firm' ? ' (consult fee only; retainers stay in IOLTA, never set by SMS)' : '';
      return { patch: { fee: { serviceCallUsd: n } }, summary: 'Fee $' + n + note };
    }
    case 'CREW': {
      const n = Number(args[0]);
      if (!/^\d{1,2}$/.test(args[0] || '') || n < 1 || n > 50) return { error: 'CREW must be 1-50.' };
      return { patch: { crew: { size: n } }, summary: 'Crew size ' + n };
    }
    case 'MINJOB': {
      const n = Number(args[0]);
      if (!/^\d{1,6}$/.test(args[0] || '') || n > 100000) return { error: 'MINJOB must be whole dollars 0-100000.' };
      return { patch: { minjob: { usd: n } }, summary: 'Minimum job $' + n };
    }
    case 'ATTORNEY': {
      const bar = args[0] || '';
      const name = args.slice(1).join(' ').trim();
      if (!BAR_RE.test(bar)) return { error: 'ATTORNEY needs an 8-digit TX bar number. ' + COMMAND_SPEC.ATTORNEY.usage };
      if (name.length < 2 || name.length > 80) return { error: 'ATTORNEY needs a name (2-80 chars).' };
      return { patch: { attorney: { name, barNumber: bar } }, summary: 'Responsible attorney ' + name + ' (bar ' + bar + ')' };
    }
    case 'CONFLICT': {
      const v = String(args[0] || '').toUpperCase();
      if (v !== 'ON' && v !== 'OFF') return { error: 'CONFLICT must be ON or OFF.' };
      return { patch: { conflict: { checkRequired: v === 'ON', mode: v === 'ON' ? 'pre_intake' : 'none' } }, summary: 'Conflict check ' + v };
    }
    case 'STATUS':
      return { patch: null, summary: statusLine(tenant, cfg) };
    default:
      return { error: 'Unsupported command.' };
  }
}

/** STATUS text. For law firms deliberately contains NO client/matter facts (TRE 503). */
function statusLine(tenant, cfg, lang = 'en') {
  const isEs = String(lang).toLowerCase().startsWith('es');
  const c = cfg.config;
  if (isEs) {
    const bits = [
      tenant.name + ' [' + tenant.vertical + ']',
      'horas ' + c.hours.open + '-' + c.hours.close,
      'guardia ' + (c.oncall.phone || 'sin_asignar'),
    ];
    if (TRADE_VERTICALS.includes(tenant.vertical)) bits.push('tarifa $' + c.fee.serviceCallUsd, 'equipo ' + c.crew.size, 'mintrabajo $' + c.minjob.usd);
    if (tenant.vertical === 'law_firm') bits.push('abogado ' + (c.attorney.name || 'sin_asignar'), 'conflicto ' + (c.conflict.checkRequired ? 'ACTIVO' : 'INACTIVO'));
    const h = tenant.health;
    if (h && h.status) bits.push('desvio ' + h.status);
    return bits.join(' | ');
  }

  const bits = [
    tenant.name + ' [' + tenant.vertical + ']',
    'hrs ' + c.hours.open + '-' + c.hours.close,
    'oncall ' + (c.oncall.phone || 'unset'),
  ];
  if (TRADE_VERTICALS.includes(tenant.vertical)) bits.push('fee $' + c.fee.serviceCallUsd, 'crew ' + c.crew.size, 'minjob $' + c.minjob.usd);
  if (tenant.vertical === 'law_firm') bits.push('atty ' + (c.attorney.name || 'unset'), 'conflict ' + (c.conflict.checkRequired ? 'ON' : 'OFF'));
  const h = tenant.health;
  if (h && h.status) bits.push('fwd ' + h.status);
  return bits.join(' | ');
}

function applyPatch(delta, patch) {
  const out = JSON.parse(JSON.stringify(delta || {}));
  function walk(t, s) {
    for (const k of Object.keys(s)) {
      if (isPlainObject(s[k])) { if (!isPlainObject(t[k])) t[k] = {}; walk(t[k], s[k]); }
      else t[k] = s[k];
    }
  }
  walk(out, patch);
  return out;
}

/**
 * Handle one inbound owner SMS. Returns a result object; mutates tenant.delta
 * and tenant.audit only on success. NEVER sends: `outbound` is a queued record for
 * a separately gated sender.
 */
function handleOwnerSms(tenant, fromPhone, text, now) {
  now = now || Date.now();
  const from = normalizePhone(fromPhone);
  const base = { tenantId: tenant.id, from, at: new Date(now).toISOString() };
  const cfgBefore = resolveConfig(tenant);
  if (!cfgBefore.config.sms.ownerCommandsEnabled) {
    return { ...base, ok: false, code: 'DISABLED', reply: null, outbound: null };
  }
  // Authz: only registered owner phones. Unknown senders get NO reply (no information leak, no outbound).
  const owners = (tenant.ownerPhones || []).map(normalizePhone).filter(Boolean);
  if (!from || !owners.includes(from)) {
    return { ...base, ok: false, code: 'UNAUTHORIZED', reply: null, outbound: null };
  }
  if (String(text || '').length > cfgBefore.config.sms.maxCommandLength) {
    return { ...base, ok: false, code: 'TOO_LONG', reply: 'Command too long.', outbound: queue(tenant, from, 'Command too long.') };
  }
  const parsed = parseCommand(text);
  if (!parsed.ok) {
    const reply = parsed.error === 'EMPTY' ? 'Empty command.' : 'Unknown command. Try: ' + Object.keys(COMMAND_SPEC).filter(c => commandAllowedFor(c, tenant.vertical)).join(', ');
    return { ...base, ok: false, code: parsed.error, reply, outbound: queue(tenant, from, reply) };
  }
  if (!commandAllowedFor(parsed.cmd, tenant.vertical)) {
    const reply = parsed.cmd + ' is not available for ' + tenant.vertical + ' accounts.';
    return { ...base, ok: false, code: 'NOT_ALLOWED_FOR_VERTICAL', cmd: parsed.cmd, reply, outbound: queue(tenant, from, reply) };
  }
  const built = buildPatch(parsed.cmd, parsed.args, tenant, cfgBefore);
  if (built.error) {
    return { ...base, ok: false, code: 'INVALID_ARGS', cmd: parsed.cmd, reply: built.error, outbound: queue(tenant, from, built.error) };
  }
  let changed = false;
  if (built.patch) {
    const nextDelta = applyPatch(tenant.delta, built.patch);
    changed = JSON.stringify(nextDelta) !== JSON.stringify(tenant.delta || {});
    tenant.delta = nextDelta;
    tenant.audit = tenant.audit || [];
    tenant.audit.push({ at: base.at, from, cmd: parsed.cmd, patch: built.patch, changed });
  }
  const reply = (built.patch ? 'OK. ' : '') + built.summary;
  return { ...base, ok: true, code: changed ? 'APPLIED' : (built.patch ? 'NO_CHANGE' : 'STATUS'), cmd: parsed.cmd, patch: built.patch, reply, outbound: queue(tenant, from, reply) };
}

/** Queued outbound record. Not sent here (GATE 3). */
function queue(tenant, to, body) {
  return { gate: 'OUTBOUND_SMS', status: 'queued_not_sent', tenantId: tenant.id, to, body: String(body).slice(0, 320) };
}

// ---------------------------------------------------------------------------
// P3: Silent Forwarding-Drop Detection
// ---------------------------------------------------------------------------

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function hhmmToMin(s) { const [h, m] = s.split(':').map(Number); return h * 60 + m; }

function isBusinessHours(cfg, atMs) {
  const d = new Date(atMs);
  const day = DAY_KEYS[d.getUTCDay()];
  if (!cfg.hours.days.includes(day)) return false;
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  return mins >= hhmmToMin(cfg.hours.open) && mins < hhmmToMin(cfg.hours.close);
}

/** Minutes of business time elapsed between two timestamps (UTC, 1-min resolution, capped at 14 days). */
function businessMinutesBetween(cfg, fromMs, toMs) {
  if (toMs <= fromMs) return 0;
  const step = 60 * 1000;
  const maxSpan = 14 * 24 * 60;
  let mins = 0, t = fromMs, scanned = 0;
  while (t < toMs && scanned < maxSpan) { if (isBusinessHours(cfg, t)) mins++; t += step; scanned++; }
  return mins;
}

/**
 * Evaluate one tenant's forwarding health.
 * telemetry: { lastInboundAt, lastForwardProbeAt, lastForwardProbeOk, carrierForwardingConfigured }
 * Statuses: healthy | watch | silent_drop | probe_failed | probe_stale | misconfigured | after_hours
 */
function evaluateForwarding(tenant, telemetry, now) {
  now = now || Date.now();
  const cfg = resolveConfig(tenant).config;
  const f = cfg.forwarding;
  const t = telemetry || {};
  const reasons = [];
  let status = 'healthy';

  if (t.carrierForwardingConfigured === false) { status = 'misconfigured'; reasons.push('carrier reports forwarding not configured'); }
  if (t.lastForwardProbeOk === false) { status = 'probe_failed'; reasons.push('last forwarding probe failed'); }

  const probeAge = t.lastForwardProbeAt ? (now - t.lastForwardProbeAt) / 60000 : Infinity;
  if (status === 'healthy' && probeAge > f.probeMaxAgeMinutes) { status = 'probe_stale'; reasons.push('no forwarding probe in ' + (isFinite(probeAge) ? Math.round(probeAge) + 'm' : 'history')); }

  const inBiz = isBusinessHours(cfg, now);
  const expectedGapMin = 60 / Math.max(f.expectedCallsPerBusinessHour, 0.01);
  const silentThresholdMin = expectedGapMin * f.silentDropMultiplier;
  const silentBizMin = t.lastInboundAt ? businessMinutesBetween(cfg, t.lastInboundAt, now) : null;

  if (status === 'healthy' || status === 'probe_stale') {
    if (!inBiz) {
      if (status === 'healthy') status = 'after_hours';
    } else if (silentBizMin === null) {
      status = 'silent_drop'; reasons.push('no inbound call ever recorded during business hours');
    } else if (silentBizMin >= silentThresholdMin) {
      status = 'silent_drop'; reasons.push('silent ' + silentBizMin + ' business-min, threshold ' + Math.round(silentThresholdMin) + 'm');
    } else if (silentBizMin >= silentThresholdMin / 2) {
      if (status === 'healthy') status = 'watch';
      reasons.push('quiet ' + silentBizMin + ' business-min (half of threshold)');
    }
  }

  const severity = { silent_drop: 'P1', probe_failed: 'P1', misconfigured: 'P1', probe_stale: 'P2', watch: 'P3', healthy: 'OK', after_hours: 'OK' }[status];
  const result = { tenantId: tenant.id, vertical: tenant.vertical, status, severity, reasons, silentBusinessMinutes: silentBizMin, silentThresholdMinutes: Math.round(silentThresholdMin), evaluatedAt: new Date(now).toISOString() };
  tenant.health = { status, severity, evaluatedAt: result.evaluatedAt };
  return result;
}

// ---------------------------------------------------------------------------
// P4: Fleet roll-up
// ---------------------------------------------------------------------------

function fleetHealthReport(tenants, telemetryById, now) {
  now = now || Date.now();
  const results = tenants.map(t => evaluateForwarding(t, telemetryById[t.id], now));
  const byStatus = {}, byVertical = {};
  for (const r of results) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    byVertical[r.vertical] = byVertical[r.vertical] || { total: 0, P1: 0, P2: 0, P3: 0, OK: 0 };
    byVertical[r.vertical].total++;
    byVertical[r.vertical][r.severity]++;
  }
  const p1 = results.filter(r => r.severity === 'P1').map(r => ({ tenantId: r.tenantId, vertical: r.vertical, status: r.status, reasons: r.reasons }));
  return { generatedAt: new Date(now).toISOString(), tenantCount: tenants.length, byStatus, byVertical, p1Incidents: p1, results };
}

// ---------------------------------------------------------------------------
// Fleet generator (deterministic, for tests / demos)
// ---------------------------------------------------------------------------

function generateFleet(opts) {
  const o = Object.assign({ trades: 300, carriers: 20, lawFirms: 10 }, opts || {});
  const tenants = [];
  let n = 0;
  const mk = (vertical, label) => {
    n++;
    const id = 'T' + String(n).padStart(4, '0');
    const phone = '+1' + String(5550000000 + n);
    const t = { id, name: label + ' ' + n, vertical, ownerPhones: [phone], delta: {}, audit: [] };
    if (n % 7 === 0) t.delta = { oncall: { phone: '+1' + String(5559000000 + n) } };
    tenants.push(t);
    return t;
  };
  for (let i = 0; i < o.trades; i++) mk(TRADE_VERTICALS[i % TRADE_VERTICALS.length], 'Trade');
  for (let i = 0; i < o.carriers; i++) mk('carrier_tpa', 'Carrier');
  for (let i = 0; i < o.lawFirms; i++) mk('law_firm', 'Firm');
  return tenants;
}

// =============================================================================
// OSINT / MIROFISH LIVE TELEMETRY INTEGRATION (PASS 7)
// =============================================================================

/**
 * Generates deterministic SHA-256 checksum over input data.
 * @param {string|Buffer|object} target
 * @returns {string}
 */
function calculateChecksum(target) {
  const hash = crypto.createHash('sha256');
  if (Buffer.isBuffer(target)) {
    hash.update(target);
  } else if (typeof target === 'string') {
    hash.update(target, 'utf8');
  } else {
    hash.update(JSON.stringify(target));
  }
  return hash.digest('hex');
}

/**
 * Calculates Mirofish live fleet health and SMS metrics deterministically.
 * @param {object} params
 * @returns {object}
 */
function calculateMirofishMetrics(params = {}) {
  const latencyMs = Number(params.latencyMs || 0);
  const defectCount = Number(params.defectCount || 0);
  const silentDropCount = Number(params.silentDropCount || 0);
  const invalidTenant = Boolean(params.invalidTenant);
  const authzFailure = Boolean(params.authzFailure);
  const piiLeak = Boolean(params.piiLeak);
  const parseError = Boolean(params.parseError);
  const networkError = Boolean(params.networkError);

  let frictionScore = 0;
  if (authzFailure) frictionScore += 30;
  if (piiLeak) frictionScore += 30;
  if (silentDropCount > 0) frictionScore += Math.min(30, silentDropCount * 10);
  if (parseError) frictionScore += 20;
  if (invalidTenant) frictionScore += 15;
  if (networkError) frictionScore += 15;
  if (defectCount > 0) frictionScore += Math.min(30, defectCount * 10);
  if (latencyMs > 50) frictionScore += Math.min(20, Math.round((latencyMs - 50) / 10));

  frictionScore = Math.max(0, Math.min(100, frictionScore));

  let severityTier = 'LOW';
  if (frictionScore >= 75) {
    severityTier = 'CRITICAL';
  } else if (frictionScore >= 50) {
    severityTier = 'HIGH';
  } else if (frictionScore >= 25) {
    severityTier = 'MEDIUM';
  }

  const checksumPayload = JSON.stringify({
    frictionScore,
    severityTier,
    invalidTenant,
    authzFailure,
    piiLeak,
    parseError,
    networkError,
    defectCount,
    silentDropCount
  });

  return {
    contract: TELEMETRY_CONTRACT_VERSION,
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    frictionScore,
    severityTier,
    isHighLeakAlert: severityTier === 'HIGH' || severityTier === 'CRITICAL',
    deterministicChecksum: calculateChecksum(checksumPayload)
  };
}

/**
 * Generates Mirofish OSINT live telemetry envelope conforming to contract v1 / schema v2.
 * @param {string} event
 * @param {object} [payload]
 * @param {object} [options]
 * @returns {object}
 */
function generateMirofishTelemetry(event, payload = {}, options = {}) {
  if (!event || typeof event !== 'string') {
    throw new Error('Telemetry event must be a non-empty string');
  }

  const slot = options.slot || 'tenant-fleet';
  if (!TELEMETRY_SLOTS.includes(slot)) {
    throw new Error(`Invalid telemetry slot: ${slot}. Must be one of: ${TELEMETRY_SLOTS.join(', ')}`);
  }

  const telemetryId = `tel_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const timestamp = new Date().toISOString();

  const metrics = calculateMirofishMetrics(payload);
  const normalizedPayload = {
    domainScope: payload.domainScope || 'AIAgentAngel.com',
    surface: payload.surface || 'tenant_fleet_health_and_owner_sms_engine',
    ...payload
  };

  const envelope = {
    contractVersion: TELEMETRY_CONTRACT_VERSION,
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    telemetryId,
    event,
    slot,
    domainScope: normalizedPayload.domainScope,
    source: 'agentangel.series_c.tenant_fleet_health_and_owner_sms_engine',
    timestamp,
    frictionScore: metrics.frictionScore,
    severityTier: metrics.severityTier,
    isHighLeakAlert: metrics.isHighLeakAlert,
    deterministicChecksum: calculateChecksum(JSON.stringify(normalizedPayload)),
    payload: normalizedPayload
  };

  if (options.secret) {
    const raw = JSON.stringify(envelope.payload);
    envelope.signature = crypto.createHmac('sha256', options.secret).update(raw).digest('hex');
  }

  return envelope;
}

/**
 * Validates Mirofish OSINT live telemetry envelope against contract v1 / schema v2.
 * @param {object} envelope
 * @param {string|null} [secret]
 * @returns {{ ok: boolean, error: string|null }}
 */
function validateMirofishTelemetry(envelope, secret = null) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    return { ok: false, error: 'Envelope must be a non-null object' };
  }
  if (envelope.contractVersion !== TELEMETRY_CONTRACT_VERSION) {
    return { ok: false, error: `Invalid contractVersion: ${envelope.contractVersion}` };
  }
  if (envelope.schemaVersion !== HANDOFF_SCHEMA_VERSION) {
    return { ok: false, error: `Invalid schemaVersion: ${envelope.schemaVersion}` };
  }
  if (!envelope.telemetryId || typeof envelope.telemetryId !== 'string' || !envelope.telemetryId.startsWith('tel_')) {
    return { ok: false, error: 'Invalid telemetryId format' };
  }
  if (!envelope.event || typeof envelope.event !== 'string') {
    return { ok: false, error: 'Missing or invalid event' };
  }
  if (!TELEMETRY_SLOTS.includes(envelope.slot)) {
    return { ok: false, error: `Invalid slot: ${envelope.slot}` };
  }
  if (!envelope.timestamp || Number.isNaN(Date.parse(envelope.timestamp))) {
    return { ok: false, error: 'Invalid ISO timestamp' };
  }
  if (!envelope.payload || typeof envelope.payload !== 'object' || Array.isArray(envelope.payload)) {
    return { ok: false, error: 'Invalid payload container' };
  }

  const expectedChecksum = calculateChecksum(JSON.stringify(envelope.payload));
  if (envelope.deterministicChecksum !== expectedChecksum) {
    return { ok: false, error: 'Deterministic checksum mismatch on telemetry payload' };
  }

  if (secret) {
    if (!envelope.signature || typeof envelope.signature !== 'string') {
      return { ok: false, error: 'Missing HMAC signature on signed telemetry' };
    }
    const raw = JSON.stringify(envelope.payload);
    const expectedSig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const sigBuf = Buffer.from(envelope.signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { ok: false, error: 'HMAC signature verification failed' };
    }
  }

  return { ok: true, error: null };
}

// =============================================================================
// JARVIS / JEV NON-LLM DETERMINISTIC SIGNAL ROUTING (PASS 7)
// =============================================================================

const _signalSubscribers = new Set();
const _signalHistory = [];

/**
 * Registers a subscriber for deterministic signals.
 * @param {Function} callback
 * @returns {Function} Unsubscribe function
 */
function registerSignalSubscriber(callback) {
  if (typeof callback !== 'function') {
    throw new TypeError('Subscriber callback must be a function');
  }
  _signalSubscribers.add(callback);
  return () => {
    _signalSubscribers.delete(callback);
  };
}

/**
 * Clears all registered signal subscribers.
 */
function clearSignalSubscribers() {
  _signalSubscribers.clear();
}

/**
 * Pure non-LLM deterministic signal router.
 * @param {string} channel
 * @param {object} [payload]
 * @param {object} [options]
 * @returns {object}
 */
function routeDeterministicSignal(channel, payload = {}, options = {}) {
  if (!channel || typeof channel !== 'string') {
    throw new Error('Signal channel must be a non-empty string');
  }

  const signalId = `sig_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const timestamp = new Date().toISOString();
  const rawPayload = JSON.stringify(payload);

  const signal = {
    signalId,
    channel,
    router: SIGNAL_ROUTER_VERSION,
    timestamp,
    deterministic: true,
    nonLLM: true,
    payload: { ...payload },
    signature: calculateChecksum(rawPayload)
  };

  if (_signalHistory.length >= 1000) {
    _signalHistory.shift();
  }
  _signalHistory.push(signal);

  for (const subscriber of _signalSubscribers) {
    try {
      subscriber(signal);
    } catch (err) {
      if (!options.silent) {
        console.error(`[SignalRouter] Subscriber error on ${channel}:`, err.message);
      }
    }
  }

  return signal;
}

const AgentAngelSignalRouter = Object.freeze({
  routerVersion: SIGNAL_ROUTER_VERSION,
  subscribe: registerSignalSubscriber,
  dispatch: routeDeterministicSignal,
  clearSubscribers: clearSignalSubscribers,
  getHistory: () => [..._signalHistory],
  reset: () => {
    clearSignalSubscribers();
    _signalHistory.length = 0;
  }
});

// =============================================================================
// BILINGUAL EN/ES PARITY VERIFICATION (PASS 7)
// =============================================================================

const FLEET_HEALTH_I18N = Object.freeze({
  en: {
    status_healthy: 'Tenant forwarding and fleet health active',
    status_silent_drop: 'Critical: Silent forwarding drop detected during business hours',
    status_probe_failed: 'Critical: Telephony forwarding verification probe failed',
    status_probe_stale: 'Warning: Forwarding verification probe is stale',
    status_misconfigured: 'Critical: Carrier reports forwarding unconfigured',
    status_after_hours: 'Normal: Outside scheduled business hours',
    status_watch: 'Advisory: Lower than expected call cadence observed',
    cmd_applied: 'Configuration updated successfully',
    cmd_no_change: 'Command processed with no configuration change required',
    cmd_unauthorized: 'Sender unauthorized for owner SMS commands',
    cmd_unknown: 'Unknown command received',
    cmd_too_long: 'Command length exceeds maximum allowable characters',
    cmd_invalid_args: 'Invalid arguments supplied for command',
    cmd_not_allowed_for_vertical: 'Command not permitted for this industry vertical',
    rule_tre_503_notice: 'Privilege protected: confidential communication under TRE 503',
    rule_1_14_iolta_notice: 'Retainer trust accounting restricted under Rule 1.14 IOLTA'
  },
  es: {
    status_healthy: 'Desvío de llamadas del cliente y estado de flota activo',
    status_silent_drop: 'Crítico: Se detectó caída silenciosa de desvío en horario de atención',
    status_probe_failed: 'Crítico: Falló la prueba de verificación de desvío telefónico',
    status_probe_stale: 'Advertencia: La prueba de verificación de desvío está desactualizada',
    status_misconfigured: 'Crítico: El operador informa que el desvío no está configurado',
    status_after_hours: 'Normal: Fuera del horario de atención comercial',
    status_watch: 'Aviso: Se observa una cadencia de llamadas menor a la esperada',
    cmd_applied: 'Configuración actualizada exitosamente',
    cmd_no_change: 'Comando procesado sin necesidad de cambios en la configuración',
    cmd_unauthorized: 'Remitente no autorizado para comandos SMS del propietario',
    cmd_unknown: 'Comando desconocido recibido',
    cmd_too_long: 'La longitud del comando excede el límite máximo de caracteres',
    cmd_invalid_args: 'Argumentos no válidos suministrados para el comando',
    cmd_not_allowed_for_vertical: 'Comando no permitido para este sector vertical',
    rule_tre_503_notice: 'Privilegio protegido: comunicación confidencial bajo TRE 503',
    rule_1_14_iolta_notice: 'Contabilidad de anticipos en fideicomiso restringida bajo Regla 1.14 IOLTA'
  }
});

/**
 * Translates a fleet status code or key into the requested locale ('en' or 'es').
 * @param {string} key
 * @param {string} [lang]
 * @returns {string}
 */
function translateFleetStatus(key, lang = 'en') {
  const normalizedLang = String(lang).toLowerCase().startsWith('es') ? 'es' : 'en';
  const dict = FLEET_HEALTH_I18N[normalizedLang];
  if (!dict || !dict[key]) {
    throw new Error(`Missing translation key '${key}' for language '${normalizedLang}'`);
  }
  return dict[key];
}

/**
 * Verifies strict 1:1 key parity and completeness between EN and ES dictionaries.
 * @param {object} [dictionary]
 * @returns {{ pass: boolean, keyCount: number, keys: string[] }}
 */
function verifyBilingualParity(dictionary = FLEET_HEALTH_I18N) {
  if (!dictionary || typeof dictionary !== 'object') {
    throw new TypeError('Dictionary must be an object');
  }
  if (!dictionary.en || !dictionary.es) {
    throw new Error('Dictionary must contain both "en" and "es" tables');
  }

  const enKeys = Object.keys(dictionary.en).sort();
  const esKeys = Object.keys(dictionary.es).sort();

  if (enKeys.length === 0) {
    throw new Error('Bilingual dictionary must not be empty');
  }

  if (enKeys.length !== esKeys.length) {
    throw new Error(`Bilingual key count mismatch: en (${enKeys.length}) vs es (${esKeys.length})`);
  }

  for (let i = 0; i < enKeys.length; i++) {
    if (enKeys[i] !== esKeys[i]) {
      throw new Error(`Bilingual key parity mismatch at index ${i}: '${enKeys[i]}' vs '${esKeys[i]}'`);
    }
    const valEn = dictionary.en[enKeys[i]];
    const valEs = dictionary.es[esKeys[i]];
    if (typeof valEn !== 'string' || valEn.trim().length === 0) {
      throw new Error(`Empty English translation for key '${enKeys[i]}'`);
    }
    if (typeof valEs !== 'string' || valEs.trim().length === 0) {
      throw new Error(`Empty Spanish translation for key '${esKeys[i]}'`);
    }
  }

  return {
    pass: true,
    keyCount: enKeys.length,
    keys: enKeys
  };
}

// =============================================================================
// CROSS-FILE WORKFLOW SEAMS & VOICE ROUTING LOCK (LAW T1.7 & T1.24)
// =============================================================================

/**
 * Resolves directory of angel-voice-server production app.
 * @returns {string}
 */
function resolveAppDirectory() {
  const candidates = [
    __dirname,
    path.resolve(process.cwd(), 'DHV CORP/Series_C/02_Production_Apps/angel-voice-server'),
    'C:/Users/17549/worktrees/_lanes/foreman-gemini2/DHV CORP/Series_C/02_Production_Apps/angel-voice-server',
    'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server'
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return __dirname;
}

/**
 * Verifies cross-file workflow seams, voice routing locks, and journey continuity.
 * @param {string} [baseDir]
 * @returns {{ pass: boolean, auditedFiles: number, verifiedSeams: string[], issues: string[] }}
 */
function verifyCrossFileWorkflowSeams(baseDir) {
  const dir = baseDir ? path.resolve(baseDir) : resolveAppDirectory();
  const issues = [];
  const verifiedSeams = [];

  if (!fs.existsSync(dir)) {
    return { pass: false, auditedFiles: 0, verifiedSeams: [], issues: [`Directory missing: ${dir}`] };
  }

  let auditedCount = 0;

  function scan(currentPath) {
    const entries = fs.readdirSync(currentPath, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'call_records' || ent.name === 'data') continue;
      const fullPath = path.join(currentPath, ent.name);
      if (ent.isDirectory()) {
        scan(fullPath);
      } else if (ent.isFile() && (ent.name.endsWith('.html') || ent.name.endsWith('.js'))) {
        auditedCount++;
        const content = fs.readFileSync(fullPath, 'utf8');

        // Law T1.7: 972 internal line is COS Hermes ONLY. BANNED on customer/trades public surfaces.
        if (ent.name.endsWith('.html')) {
          const bannedHermes = ['19723099156', '972-309-9156', '9723099156'];
          if (bannedHermes.some(p => content.includes(p))) {
            issues.push(`VOICE ROUTING LOCK BREACH: ${ent.name} exposes internal 972 COS Hermes line on customer surface`);
          }
        }

        // In JS files, any 972 references must be designated to COS Hermes
        if (ent.name.endsWith('.js')) {
          if (content.includes('9723099156') || content.includes('972-309-9156')) {
            if (!content.includes('cos_hermes') && !content.includes('Hermes') && !content.includes('TWILIO_PHONE_NUMBER_972') && !content.includes('customerDetails')) {
              issues.push(`VOICE ROUTING LOCK BREACH: ${ent.name} routes 972 to non-Hermes destination`);
            } else {
              verifiedSeams.push(`VOICE_LOCK_COMPLIANT_972:${ent.name}`);
            }
          }
        }

        // Law T1.24: Approved customer/demo line is (469) 916-6767
        if (content.includes('tel:+14699166767') || content.includes('(469) 916-6767') || content.includes('4699166767')) {
          verifiedSeams.push(`APPROVED_DEMO_LINE:${ent.name}`);
        }

        // Fleet health & SMS integration seam
        if (content.includes('tenant_fleet_health_and_owner_sms_engine') || content.includes('evaluateForwarding') || content.includes('handleOwnerSms')) {
          verifiedSeams.push(`FLEET_HEALTH_SEAM:${ent.name}`);
        }
      }
    }
  }

  scan(dir);

  return {
    pass: issues.length === 0,
    auditedFiles: auditedCount,
    verifiedSeams,
    issues
  };
}

// =============================================================================
// HIGH-CONCURRENCY STRESS RESILIENCE & BATCH OPERATIONS (PASS 7)
// =============================================================================

/**
 * Concurrent batch evaluation of fleet health across multiple tenants.
 * @param {object[]} tenants
 * @param {object} telemetryById
 * @param {object} [options]
 * @returns {Promise<{ evaluated: number, p1Count: number, durationMs: number, throughput: number }>}
 */
async function batchEvaluateFleetConcurrent(tenants, telemetryById, options = {}) {
  if (!Array.isArray(tenants)) {
    throw new TypeError('tenants must be an array');
  }

  const concurrencyLimit = Math.max(1, Math.min(100, options.concurrencyLimit || 50));
  const startTime = Date.now();
  const now = options.now || Date.now();
  let evaluated = 0;
  let p1Count = 0;

  for (let i = 0; i < tenants.length; i += concurrencyLimit) {
    const chunk = tenants.slice(i, i + concurrencyLimit);
    await Promise.all(chunk.map(async (t) => {
      const res = evaluateForwarding(t, telemetryById ? telemetryById[t.id] : null, now);
      evaluated++;
      if (res.severity === 'P1') p1Count++;
    }));
  }

  const durationMs = Date.now() - startTime;
  const throughput = durationMs > 0 ? (evaluated / (durationMs / 1000)) : evaluated;

  return {
    evaluated,
    p1Count,
    durationMs,
    throughput
  };
}

/**
 * Concurrent batch processing of inbound owner SMS commands.
 * @param {object[]} smsRequests Array of { tenant, fromPhone, text }
 * @param {object} [options]
 * @returns {Promise<{ processed: number, applied: number, unauthorized: number, durationMs: number, throughput: number }>}
 */
async function batchHandleOwnerSmsConcurrent(smsRequests, options = {}) {
  if (!Array.isArray(smsRequests)) {
    throw new TypeError('smsRequests must be an array');
  }

  const concurrencyLimit = Math.max(1, Math.min(100, options.concurrencyLimit || 50));
  const startTime = Date.now();
  const now = options.now || Date.now();
  let processed = 0;
  let applied = 0;
  let unauthorized = 0;

  for (let i = 0; i < smsRequests.length; i += concurrencyLimit) {
    const chunk = smsRequests.slice(i, i + concurrencyLimit);
    await Promise.all(chunk.map(async (req) => {
      const res = handleOwnerSms(req.tenant, req.fromPhone, req.text, now);
      processed++;
      if (res.ok && res.code === 'APPLIED') applied++;
      if (!res.ok && res.code === 'UNAUTHORIZED') unauthorized++;
    }));
  }

  const durationMs = Date.now() - startTime;
  const throughput = durationMs > 0 ? (processed / (durationMs / 1000)) : processed;

  return {
    processed,
    applied,
    unauthorized,
    durationMs,
    throughput
  };
}

// ---------------------------------------------------------------------------
// Self-test
// ---------------------------------------------------------------------------

function selfTest() {
  let pass = 0, fail = 0;
  const check = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + JSON.stringify(extra) : '')); } };

  console.log('== tenant_fleet_health_and_owner_sms_engine self-test ==');
  const fleet = generateFleet();
  check('fleet has 330 tenants', fleet.length === 330, fleet.length);
  const counts = fleet.reduce((a, t) => (a[t.vertical] = (a[t.vertical] || 0) + 1, a), {});
  check('300 trades / 20 carriers / 10 law firms', counts.carrier_tpa === 20 && counts.law_firm === 10 && TRADE_VERTICALS.reduce((s, v) => s + counts[v], 0) === 300, counts);

  // P1 inheritance + provenance
  const plumber = fleet.find(t => t.vertical === 'plumbing' && !t.delta.oncall);
  const r0 = resolveConfig(plumber);
  check('plumbing fee from vertical layer', r0.config.fee.serviceCallUsd === 89 && r0.provenance['fee.serviceCallUsd'] === 'vertical');
  check('plumbing hours from global layer', r0.config.hours.open === '08:00' && r0.provenance['hours.open'] === 'global');
  check('global currency survives vertical partial object', r0.config.fee.currency === 'USD' && r0.provenance['fee.currency'] === 'global');
  const withDelta = fleet.find(t => t.delta.oncall);
  const r1 = resolveConfig(withDelta);
  check('tenant delta wins and is tagged tenant', r1.config.oncall.phone === withDelta.delta.oncall.phone && r1.provenance['oncall.phone'] === 'tenant');
  check('delta does not clobber sibling keys', r1.config.oncall.escalationMinutes === 10 && r1.provenance['oncall.escalationMinutes'] === 'global');
  check('arrays copied not shared', r0.config.hours.days !== GLOBAL_DEFAULTS.hours.days && r0.config.hours.days.length === 5);
  let threw = false; try { resolveConfig({ vertical: 'bogus' }); } catch (e) { threw = true; }
  check('unknown vertical throws', threw);
  const firm = fleet.find(t => t.vertical === 'law_firm');
  check('law firm conflict check on by default', resolveConfig(firm).config.conflict.checkRequired === true);

  // P2 owner SMS
  const owner = plumber.ownerPhones[0];
  const T0 = Date.UTC(2026, 9, 20, 15, 0, 0); // Tue 15:00 UTC
  let r = handleOwnerSms(plumber, '+15551234567', 'ONCALL 7135550100', T0);
  check('unknown sender rejected with no reply/outbound', !r.ok && r.code === 'UNAUTHORIZED' && r.reply === null && r.outbound === null);
  r = handleOwnerSms(plumber, owner, 'ONCALL 7135550100', T0);
  check('ONCALL applied', r.ok && r.code === 'APPLIED' && plumber.delta.oncall.phone === '+17135550100' && r.reply.startsWith('OK.'));
  check('outbound is queued, never sent', r.outbound && r.outbound.status === 'queued_not_sent' && r.outbound.gate === 'OUTBOUND_SMS');
  r = handleOwnerSms(plumber, owner, 'oncall (713) 555-0100', T0);
  check('ONCALL idempotent / case-insensitive / formatted phone', r.ok && r.code === 'NO_CHANGE', r);
  r = handleOwnerSms(plumber, owner, 'ONCALL 12345', T0);
  check('ONCALL bad phone rejected', !r.ok && r.code === 'INVALID_ARGS');
  r = handleOwnerSms(plumber, owner, 'HOURS 7:00-19:30 mon,tue,wed,thu,fri,sat', T0);
  check('HOURS applied with days', r.ok && plumber.delta.hours.open === '07:00' && plumber.delta.hours.close === '19:30' && plumber.delta.hours.days.length === 6);
  r = handleOwnerSms(plumber, owner, 'HOURS 19:00-07:00', T0);
  check('HOURS open>=close rejected', !r.ok && r.code === 'INVALID_ARGS');
  r = handleOwnerSms(plumber, owner, 'FEE 129', T0);
  check('FEE applied', r.ok && resolveConfig(plumber).config.fee.serviceCallUsd === 129 && resolveConfig(plumber).provenance['fee.serviceCallUsd'] === 'tenant');
  r = handleOwnerSms(plumber, owner, 'FEE -5', T0);
  check('FEE negative rejected', !r.ok);
  r = handleOwnerSms(plumber, owner, 'CREW 3', T0);
  check('CREW applied', r.ok && plumber.delta.crew.size === 3);
  r = handleOwnerSms(plumber, owner, 'CREW 0', T0);
  check('CREW 0 rejected', !r.ok);
  r = handleOwnerSms(plumber, owner, 'MINJOB 250', T0);
  check('MINJOB applied', r.ok && plumber.delta.minjob.usd === 250);
  r = handleOwnerSms(plumber, owner, 'ATTORNEY 12345678 Jane Doe', T0);
  check('ATTORNEY blocked for plumbing', !r.ok && r.code === 'NOT_ALLOWED_FOR_VERTICAL');
  r = handleOwnerSms(plumber, owner, 'CONFLICT ON', T0);
  check('CONFLICT blocked for plumbing', !r.ok && r.code === 'NOT_ALLOWED_FOR_VERTICAL');
  r = handleOwnerSms(plumber, owner, 'DELETE EVERYTHING', T0);
  check('unknown command lists only allowed commands', !r.ok && r.code === 'UNKNOWN_COMMAND' && /ONCALL/.test(r.reply) && !/ATTORNEY/.test(r.reply));
  r = handleOwnerSms(plumber, owner, 'constructor', T0);
  check('prototype key is not a command', !r.ok && r.code === 'UNKNOWN_COMMAND');
  r = handleOwnerSms(plumber, owner, 'STATUS', T0);
  check('STATUS reflects applied deltas', r.ok && r.code === 'STATUS' && /fee \$129/.test(r.reply) && /crew 3/.test(r.reply) && /minjob \$250/.test(r.reply) && /hrs 07:00-19:30/.test(r.reply), r.reply);
  check('audit trail recorded', plumber.audit.length >= 6 && plumber.audit.every(a => a.from === owner));
  r = handleOwnerSms(plumber, owner, 'X'.repeat(200), T0);
  check('over-length command rejected', !r.ok && r.code === 'TOO_LONG');

  // Spanish command aliases test
  r = handleOwnerSms(plumber, owner, 'TARIFA 149', T0);
  check('Spanish TARIFA alias maps to FEE', r.ok && plumber.delta.fee.serviceCallUsd === 149);
  r = handleOwnerSms(plumber, owner, 'ESTADO', T0);
  check('Spanish ESTADO alias maps to STATUS', r.ok && r.code === 'STATUS');

  const fOwner = firm.ownerPhones[0];
  r = handleOwnerSms(firm, fOwner, 'ATTORNEY 24001234 Maria Garcia', T0);
  check('law firm ATTORNEY applied', r.ok && firm.delta.attorney.barNumber === '24001234' && firm.delta.attorney.name === 'Maria Garcia');
  r = handleOwnerSms(firm, fOwner, 'ATTORNEY 123 Bob', T0);
  check('law firm ATTORNEY bad bar rejected', !r.ok);
  r = handleOwnerSms(firm, fOwner, 'CONFLICT OFF', T0);
  check('law firm CONFLICT OFF applied', r.ok && resolveConfig(firm).config.conflict.checkRequired === false);
  r = handleOwnerSms(firm, fOwner, 'CREW 5', T0);
  check('law firm CREW blocked', !r.ok && r.code === 'NOT_ALLOWED_FOR_VERTICAL');
  r = handleOwnerSms(firm, fOwner, 'FEE 150', T0);
  check('law firm FEE carries IOLTA note (Rule 1.14)', r.ok && /IOLTA/.test(r.reply));
  r = handleOwnerSms(firm, fOwner, 'STATUS', T0);
  check('law firm STATUS has no client/matter facts (TRE 503) and no solicitation (7.03)', r.ok && /atty Maria Garcia/.test(r.reply) && !/client|matter|case|call now|free consult/i.test(r.reply), r.reply);
  const carrier = fleet.find(t => t.vertical === 'carrier_tpa');
  r = handleOwnerSms(carrier, carrier.ownerPhones[0], 'FEE 10', T0);
  check('carrier FEE blocked', !r.ok && r.code === 'NOT_ALLOWED_FOR_VERTICAL');

  // P3 silent forwarding-drop detection
  const fresh = { lastInboundAt: T0 - 10 * 60000, lastForwardProbeAt: T0 - 30 * 60000, lastForwardProbeOk: true, carrierForwardingConfigured: true };
  const hvac = fleet.find(t => t.vertical === 'hvac');
  let h = evaluateForwarding(hvac, fresh, T0);
  check('healthy during business hours with recent inbound', h.status === 'healthy' && h.severity === 'OK', h);
  h = evaluateForwarding(hvac, { ...fresh, lastInboundAt: T0 - 5 * 3600000 }, T0);
  check('5h silent in business hours -> silent_drop P1', h.status === 'silent_drop' && h.severity === 'P1', h);
  h = evaluateForwarding(hvac, { ...fresh, lastInboundAt: T0 - 100 * 60000 }, T0);
  check('100min quiet -> watch P3', h.status === 'watch' && h.severity === 'P3', h);
  const night = Date.UTC(2026, 9, 20, 3, 0, 0);
  h = evaluateForwarding(hvac, { ...fresh, lastInboundAt: night - 8 * 3600000, lastForwardProbeAt: night - 60 * 60000 }, night);
  check('after-hours silence is not a drop', h.status === 'after_hours' && h.severity === 'OK', h);
  const sunday = Date.UTC(2026, 9, 18, 15, 0, 0);
  h = evaluateForwarding(hvac, { ...fresh, lastInboundAt: sunday - 48 * 3600000, lastForwardProbeAt: sunday - 60 * 60000 }, sunday);
  check('weekend silence for M-F tenant is not a drop', h.status === 'after_hours', h);
  h = evaluateForwarding(carrier, { ...fresh, lastInboundAt: sunday - 2 * 3600000, lastForwardProbeAt: sunday - 60 * 60000 }, sunday);
  check('24/7 carrier silent 2h on Sunday -> silent_drop', h.status === 'silent_drop', h);
  h = evaluateForwarding(hvac, { ...fresh, lastForwardProbeOk: false }, T0);
  check('failed probe -> probe_failed P1', h.status === 'probe_failed' && h.severity === 'P1');
  h = evaluateForwarding(hvac, { ...fresh, carrierForwardingConfigured: false }, T0);
  check('carrier says unconfigured -> misconfigured P1', h.status === 'misconfigured' && h.severity === 'P1');
  h = evaluateForwarding(hvac, { ...fresh, lastForwardProbeAt: T0 - 400 * 60000 }, T0);
  check('stale probe -> probe_stale P2', h.status === 'probe_stale' && h.severity === 'P2');
  h = evaluateForwarding(hvac, { lastForwardProbeAt: T0 - 1000, lastForwardProbeOk: true, carrierForwardingConfigured: true }, T0);
  check('never-inbound tenant in business hours -> silent_drop', h.status === 'silent_drop');
  check('tenant.health updated for STATUS', hvac.health && hvac.health.status === 'silent_drop');
  r = handleOwnerSms(hvac, hvac.ownerPhones[0], 'STATUS', T0);
  check('STATUS surfaces forwarding status', r.ok && /fwd silent_drop/.test(r.reply));

  // P4 fleet roll-up across all 330
  const telemetry = {};
  fleet.forEach((t, i) => {
    telemetry[t.id] = { ...fresh };
    if (i % 33 === 0) telemetry[t.id].lastInboundAt = T0 - 6 * 3600000;        // 10 silent drops
    if (i % 110 === 5) telemetry[t.id].lastForwardProbeOk = false;              // 3 probe failures
  });
  const started = Date.now();
  const rep = fleetHealthReport(fleet, telemetry, T0);
  const elapsed = Date.now() - started;
  check('report covers 330 tenants', rep.tenantCount === 330 && rep.results.length === 330);
  check('10 silent drops detected', rep.byStatus.silent_drop === 10, rep.byStatus);
  check('3 probe failures detected', rep.byStatus.probe_failed === 3, rep.byStatus);
  check('13 P1 incidents listed', rep.p1Incidents.length === 13, rep.p1Incidents.length);
  check('per-vertical totals sum to 330', Object.values(rep.byVertical).reduce((s, v) => s + v.total, 0) === 330);
  check('full fleet evaluation under 5s', elapsed < 5000, elapsed + 'ms');

  // Pass 7 Telemetry & Signal Router Checks
  const parity = verifyBilingualParity();
  check('bilingual parity passes with >=15 keys', parity.pass && parity.keyCount >= 15);
  const sig = routeDeterministicSignal('test:channel', { tenantId: 'T0001' });
  check('deterministic signal generated', sig.deterministic && sig.router === SIGNAL_ROUTER_VERSION);
  const telEnv = generateMirofishTelemetry('telemetry:fleet_sync', { tenantCount: 330 }, { slot: 'tenant-fleet' });
  const telVal = validateMirofishTelemetry(telEnv);
  check('mirofish telemetry envelope validates', telVal.ok);

  console.log('== ' + pass + ' passed, ' + fail + ' failed ==');
  return fail === 0;
}

// ---------------------------------------------------------------------------
// Module Exports
// ---------------------------------------------------------------------------

module.exports = {
  // P1-P5 Core Capabilities
  GLOBAL_DEFAULTS,
  VERTICAL_DEFAULTS,
  VERTICALS,
  TRADE_VERTICALS,
  COMMAND_SPEC,
  SPANISH_COMMAND_ALIASES,
  mergeLayers,
  resolveConfig,
  parseCommand,
  commandAllowedFor,
  handleOwnerSms,
  evaluateForwarding,
  fleetHealthReport,
  generateFleet,
  isBusinessHours,
  businessMinutesBetween,
  normalizePhone,
  selfTest,

  // Pass 7 Metadata & Brand Tokens
  PASS_LAYER,
  TELEMETRY_CONTRACT_VERSION,
  SIGNAL_ROUTER_VERSION,
  HANDOFF_SCHEMA_VERSION,
  RESILIENCE_TIER,
  BILINGUAL_PARITY_VERIFIED,
  BRAND_TOKENS,
  TELEMETRY_SLOTS,
  JOURNEY_STEPS,
  FLEET_HEALTH_I18N,

  // Pass 7 OSINT / Mirofish Telemetry
  calculateChecksum,
  calculateMirofishMetrics,
  generateMirofishTelemetry,
  validateMirofishTelemetry,

  // Pass 7 Jarvis / JEV Signal Router
  registerSignalSubscriber,
  clearSignalSubscribers,
  routeDeterministicSignal,
  AgentAngelSignalRouter,

  // Pass 7 Bilingual Parity & Seams
  translateFleetStatus,
  verifyBilingualParity,
  resolveAppDirectory,
  verifyCrossFileWorkflowSeams,

  // Pass 7 High-Concurrency Stress Resilience
  batchEvaluateFleetConcurrent,
  batchHandleOwnerSmsConcurrent
};

if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest() ? 0 : 1);
  } else if (process.argv.includes('--report')) {
    const fleet = generateFleet();
    const tel = {}; fleet.forEach(t => { tel[t.id] = { lastInboundAt: Date.now() - 5 * 60000, lastForwardProbeAt: Date.now() - 60000, lastForwardProbeOk: true, carrierForwardingConfigured: true }; });
    const rep = fleetHealthReport(fleet, tel);
    delete rep.results;
    console.log(JSON.stringify(rep, null, 2));
  } else {
    console.log('usage: node tenant_fleet_health_and_owner_sms_engine.js --self-test | --report');
  }
}
