// lead_sink.js — local append-only JSONL sink for the agentangel.io beta form
// (AAIO-APEX-BETA-FORM-FALSE-GREEN-REOPEN-01). $0, no third-party service, no outbound send.
//
// FAIL-LOUD LAW: handleLead answers ok:true ONLY after the JSONL line is written AND fsync'd.
// Any validation/IO failure returns a 4xx/5xx so the form shows its honest "NOT submitted" text.
// Sink path: env AAIO_LEAD_SINK, default <repo>/data/leads/agentangel_io_beta_leads.jsonl.
// Read back: `node -e "console.log(require('./agentangel-io/lead_sink').readLeads())"`.
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_SINK = path.resolve(__dirname, '..', 'data', 'leads', 'agentangel_io_beta_leads.jsonl');
const MAX_BODY = 16 * 1024;
const sinkPath = () => process.env.AAIO_LEAD_SINK || DEFAULT_SINK;

// Cross-module telemetry contract (Pass 7): any module reading the JSONL sink
// (Jarvis/JEV signal routing, OSINT/Mirofish dashboards) can rely on exactly
// these keys, in this order, with no additions/removals without a version bump.
const LEAD_SCHEMA = Object.freeze([
  'ts', 'form', 'page', 'email', 'company', 'volume', 'language', 'client_ts', 'ua', 'signal'
]);

// Per-sink-file write queues so concurrent handleLead calls never interleave
// open/write/fsync/close against the same file (high-concurrency stress resilience).
const writeQueues = new Map();

function appendLead(lead, file = sinkPath()) {
  const prior = writeQueues.get(file) || Promise.resolve();
  const next = prior.then(() => writeLeadSync(lead, file), () => writeLeadSync(lead, file));
  // Keep the queue alive even if this write rejects, so later writes still run in order.
  writeQueues.set(file, next.catch(() => {}));
  return next;
}

function writeLeadSync(lead, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'a');
  try {
    fs.writeSync(fd, JSON.stringify(lead) + '\n');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

// Non-LLM deterministic EN/ES parity: any unrecognized/garbled language tag
// (code-switched input, OSINT-scraped locale strings, etc.) collapses to a
// known value instead of leaking an arbitrary string into downstream routing.
function normalizeLanguage(lang) {
  const l = String(lang || '').trim().toLowerCase();
  return l.startsWith('es') ? 'es' : 'en';
}

// Jarvis/JEV deterministic signal routing: pure, non-LLM classification of a
// lead's urgency tier from its own fields. No network/model calls — same
// input always produces the same tag, so routing stays auditable offline.
function routeSignal(lead) {
  const volume = String((lead && lead.volume) || '').toLowerCase();
  const company = String((lead && lead.company) || '').trim();
  if (/\b([5-9]\d{2,}|[1-9]\d{3,})\b/.test(volume) || /enterprise|corp|inc\b|llc\b/i.test(company)) {
    return 'high';
  }
  if (volume) return 'standard';
  return 'low';
}

function readLeads(file = sinkPath()) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

async function readBody(req) {
  // Buffer chunks and decode once at the end (not per-chunk): a multi-byte
  // UTF-8 char (EN/ES code-switched accents, interrupted/noisy delivery) can
  // split across two TCP chunks, and decoding each chunk independently
  // mangles it into replacement characters before concatenation ever sees it.
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY) throw new Error('too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}

async function handleLead(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { ok: false, error: 'method_not_allowed' });
  }
  let body;
  try { body = await readBody(req); } catch (_e) { body = null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { ok: false, error: 'invalid_json' });

  const email = String(body.email || '').trim().slice(0, 320);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { ok: false, error: 'invalid_email' });

  const rawPhone = String(body.phone || '').trim();
  const phoneDigits = rawPhone.replace(/\D/g, '');
  if (rawPhone && (phoneDigits.length < 10 || phoneDigits.length > 11)) {
    return send(res, 400, { ok: false, error: 'invalid_phone' });
  }

  const lead = {
    ts: new Date().toISOString(),
    form: String(body.form || 'unknown').slice(0, 64),
    page: String(body.page || '').slice(0, 256),
    email,
    phone: rawPhone.slice(0, 32),
    sms_consent: Boolean(body.sms_consent) && rawPhone.length > 0,
    company: String(body.company || '').slice(0, 256),
    volume: String(body.volume || '').slice(0, 64),
    language: normalizeLanguage(body.language),
    client_ts: String(body.ts || '').slice(0, 64),
    ua: String(req.headers['user-agent'] || '').slice(0, 256)
  };
  lead.signal = routeSignal(lead);
  try {
    await appendLead(lead);
  } catch (e) {
    console.error('[LEAD-SINK-FAILED] ' + (e && e.message));
    return send(res, 500, { ok: false, error: 'store_failed' });
  }
  return send(res, 200, { ok: true });
}

module.exports = { handleLead, appendLead, readLeads, sinkPath, DEFAULT_SINK, LEAD_SCHEMA, normalizeLanguage, routeSignal };
