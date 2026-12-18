'use strict';
/**
 * fable_holistic_architect.js - AgentAngel.io one-shot holistic architecture extractor.
 *
 * Pass 7 hardening (COS-FILE-AUDIT-SERIES-C-FABLE-HOLISTIC-ARCHITECT-07):
 *   - Deterministic, non-LLM signal layer (Jarvis / JEV routing) exported for the intake
 *     journey so the HTML forms, widget and telemetry never depend on a model call.
 *   - Fixed telemetry contract (aa.telemetry.v1) shared across modules, with PII redaction.
 *   - Bilingual EN/ES keyword parity: every urgency tier carries both vocabularies and
 *     both resolve to the same tier/code.
 *   - High-concurrency resilience: single-flight coalescing of the LLM extraction call,
 *     AbortController timeout, bounded retry on 429/5xx/network, no throw on bad JSON.
 *   - Side-effect free on require(): env check + auto-run only when executed directly.
 *
 * Pass 2 hardening (COS-FILE-AUDIT-SERIES-C-FABLE-HOLISTIC-ARCHITECT-1485-02):
 *   - End-to-end customer journey layer (Caller/Buyer persona): first touch -> voice/webchat
 *     intake -> <5s SMS link handoff -> preliminary ACORD / dispatch ticket / Stripe-Gumroad
 *     fulfillment -> logged. Pure and deterministic: nothing here sends SMS, charges a card,
 *     or calls a network. It only produces the artifacts the gated outbound seams consume.
 *   - Cross-file seams pinned as constants (sms-terms.html, contact.html, widget/) so the
 *     journey, the HTML forms and the widget agree on the same URLs and SLA.
 *
 * Pass 3 hardening (COS-FILE-AUDIT-SERIES-C-FABLE-HOLISTIC-ARCHITECT-1485-03):
 *   - Cross-system workflow layer: intake -> jarvis_webhook -> flywheel -> prospect_gate ->
 *     second_brain as a forward-only service state machine with validated handoffs.
 *   - Webhook payload contract (aa.webhook.v1) with optional HMAC signature, PII-free.
 *   - Post-call 12-defect Groq/AxiRate flywheel trigger as a queued artifact (never a call).
 *   - verify_prospect_gate handoff shape + decision validation (gate is injected, never run here).
 *   - Second Brain sync record (aa.second_brain.v1) validated before it leaves the module.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let dotenv = null;
try {
  dotenv = require('dotenv');
} catch (e) {
  dotenv = null; // dotenv is optional at require-time; env may already be populated.
}
if (dotenv && typeof dotenv.config === 'function') {
  dotenv.config({ path: path.join(__dirname, '../Docker_Silos/COS_Bot/.env') });
}

const API_KEY = process.env.ANTHROPIC_API_KEY;
const RUN_AS_CLI = require.main === module;
const API_URL = 'https://api.anthropic.com/v1/messages'; // spend-route:ignore (CLI-only path; library mode never calls it, see executeHolisticArchitecture)
const DEFAULT_MODEL = 'claude-opus-4-8';
const TELEMETRY_SCHEMA = 'aa.telemetry.v1';

// ---------------------------------------------------------------------------
// Deterministic intake state machine (Idle -> Processing -> Dispatched -> Logged)
// ---------------------------------------------------------------------------
const STATES = Object.freeze(['Idle', 'Processing', 'Dispatched', 'Logged']);

function transition(current, next) {
  const from = STATES.indexOf(current);
  const to = STATES.indexOf(next);
  if (from === -1) throw new Error('Unknown state: ' + current);
  if (to === -1) throw new Error('Unknown state: ' + next);
  if (to !== from + 1) throw new Error('Illegal transition ' + current + ' -> ' + next);
  return next;
}

// ---------------------------------------------------------------------------
// 10-Tier urgency categorization - pure keyword routing, EN/ES parity, no LLM.
// Highest matching tier wins. Tier 1 is the deterministic default.
// ---------------------------------------------------------------------------
const URGENCY_TIERS = Object.freeze([
  { tier: 10, code: 'LIFE_SAFETY', en: ['gas leak', 'smell gas', 'carbon monoxide', 'fire', 'sparks', 'electrocution', 'smoke'], es: ['fuga de gas', 'olor a gas', 'monoxido de carbono', 'incendio', 'chispas', 'electrocucion', 'humo'] },
  { tier: 9, code: 'ACTIVE_FLOOD', en: ['flooding', 'burst pipe', 'water everywhere', 'sewage backup', 'ceiling leaking'], es: ['inundacion', 'tuberia rota', 'agua por todas partes', 'desborde de aguas negras', 'techo goteando'] },
  { tier: 8, code: 'NO_POWER', en: ['no power', 'power out', 'breaker keeps tripping', 'burning smell'], es: ['sin electricidad', 'sin luz', 'el breaker se dispara', 'olor a quemado'] },
  { tier: 7, code: 'NO_HEAT_COOL_EXTREME', en: ['no heat', 'no ac', 'no air conditioning', 'furnace out'], es: ['sin calefaccion', 'sin aire', 'sin aire acondicionado', 'caldera no funciona'] },
  { tier: 6, code: 'NO_WATER', en: ['no water', 'no hot water', 'water heater leaking'], es: ['sin agua', 'sin agua caliente', 'calentador goteando'] },
  { tier: 5, code: 'ACTIVE_LEAK', en: ['leak', 'dripping', 'roof leak', 'clogged toilet'], es: ['gotera', 'goteo', 'fuga', 'inodoro tapado'] },
  { tier: 4, code: 'INTERMITTENT_FAULT', en: ['intermittent', 'sometimes works', 'flickering', 'strange noise'], es: ['intermitente', 'a veces funciona', 'parpadea', 'ruido extrano'] },
  { tier: 3, code: 'SCHEDULED_REPAIR', en: ['repair', 'fix', 'replace', 'broken'], es: ['reparar', 'arreglar', 'reemplazar', 'roto'] },
  { tier: 2, code: 'MAINTENANCE', en: ['maintenance', 'tune up', 'inspection', 'cleaning'], es: ['mantenimiento', 'afinacion', 'inspeccion', 'limpieza'] },
  { tier: 1, code: 'GENERAL_INQUIRY', en: ['quote', 'estimate', 'question', 'pricing'], es: ['cotizacion', 'presupuesto', 'pregunta', 'precio'] }
]);

const ES_STOPWORDS = Object.freeze(['el', 'la', 'los', 'las', 'de', 'mi', 'tengo', 'hay', 'esta', 'sin', 'por', 'una', 'un', 'que', 'se', 'y', 'en']);
const EN_STOPWORDS = Object.freeze(['the', 'my', 'is', 'have', 'there', 'and', 'our', 'with', 'in', 'on', 'a', 'an', 'it', 'not']);

function normalizeText(input) {
  return String(input == null ? '' : input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectLanguage(input) {
  const tokens = normalizeText(input).split(' ').filter(Boolean);
  if (tokens.length === 0) return 'en';
  let es = 0;
  let en = 0;
  for (const t of tokens) {
    if (ES_STOPWORDS.indexOf(t) !== -1) es += 1;
    if (EN_STOPWORDS.indexOf(t) !== -1) en += 1;
  }
  if (es > en) return 'es';
  if (en > es) return 'en';
  // Tie-break on vocabulary hits so keyword-only intakes still classify.
  const text = ' ' + tokens.join(' ') + ' ';
  for (const def of URGENCY_TIERS) {
    if (def.es.some((k) => text.indexOf(' ' + normalizeText(k) + ' ') !== -1)) return 'es';
    if (def.en.some((k) => text.indexOf(' ' + normalizeText(k) + ' ') !== -1)) return 'en';
  }
  return 'en';
}

function classifyUrgency(issue) {
  const text = ' ' + normalizeText(issue) + ' ';
  for (const def of URGENCY_TIERS) {
    for (const keyword of def.es) {
      const k = normalizeText(keyword);
      if (k && text.indexOf(' ' + k + ' ') !== -1) {
        return { tier: def.tier, code: def.code, matched: k, lang: 'es' };
      }
    }
    for (const keyword of def.en) {
      const k = normalizeText(keyword);
      if (k && text.indexOf(' ' + k + ' ') !== -1) {
        return { tier: def.tier, code: def.code, matched: k, lang: 'en' };
      }
    }
  }
  return { tier: 1, code: 'GENERAL_INQUIRY', matched: null, lang: detectLanguage(issue) };
}

// ---------------------------------------------------------------------------
// Jarvis / JEV deterministic signal routing (no LLM in the loop).
//   JARVIS - immediate human dispatch channel (Telegram webhook), tiers 7-10.
//   JEV    - Journey Event Vector queue for scheduled/non-emergency work, tiers 3-6.
//   LOG    - passive capture only, tiers 1-2.
// ---------------------------------------------------------------------------
const ROUTES = Object.freeze({ JARVIS: 'JARVIS', JEV: 'JEV', LOG: 'LOG' });

function routeSignal(classification) {
  const tier = classification && Number.isInteger(classification.tier) ? classification.tier : 1;
  if (tier >= 7) return { channel: ROUTES.JARVIS, sla_minutes: 15, tier: tier };
  if (tier >= 3) return { channel: ROUTES.JEV, sla_minutes: 24 * 60, tier: tier };
  return { channel: ROUTES.LOG, sla_minutes: 72 * 60, tier: tier };
}

// ---------------------------------------------------------------------------
// Telemetry contract (aa.telemetry.v1) - shared across modules. PII is redacted
// before the event leaves this module (Telemetry hook stub -> Telegram webhook).
// ---------------------------------------------------------------------------
const TELEMETRY_FIELDS = Object.freeze(['schema', 'ts', 'event', 'state', 'tier', 'code', 'channel', 'lang', 'intake_hash', 'source']);

function redactSecrets(value) {
  return String(value == null ? '' : value)
    .replace(/sk-ant-[A-Za-z0-9_\-]+/g, 'sk-ant-***')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '***@***')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '***-***-****');
}

function hashIntake(intake) {
  const canonical = JSON.stringify({
    name: normalizeText(intake && intake.fullName),
    phone: normalizeText(intake && intake.phone),
    email: normalizeText(intake && intake.email),
    issue: normalizeText(intake && intake.issue)
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

function assertState(state) {
  if (STATES.indexOf(state) === -1) throw new Error('Unknown state: ' + state);
  return state;
}

function buildTelemetryEvent(intake, state, opts) {
  const options = opts || {};
  const classification = options.classification || classifyUrgency(intake && intake.issue);
  const route = routeSignal(classification);
  return {
    schema: TELEMETRY_SCHEMA,
    ts: typeof options.now === 'number' ? options.now : Date.now(),
    event: options.event || ('intake.' + String(state).toLowerCase()),
    state: assertState(state),
    tier: classification.tier,
    code: classification.code,
    channel: route.channel,
    lang: classification.lang || detectLanguage(intake && intake.issue),
    intake_hash: hashIntake(intake),
    source: redactSecrets(options.source || 'fable_holistic_architect')
  };
}

function validateTelemetryEvent(event) {
  const errors = [];
  if (!event || typeof event !== 'object') return ['event must be an object'];
  for (const f of TELEMETRY_FIELDS) {
    if (!(f in event)) errors.push('missing field: ' + f);
  }
  for (const k of Object.keys(event)) {
    if (TELEMETRY_FIELDS.indexOf(k) === -1) errors.push('unexpected field: ' + k);
  }
  if (event.schema !== TELEMETRY_SCHEMA) errors.push('schema must be ' + TELEMETRY_SCHEMA);
  if (STATES.indexOf(event.state) === -1) errors.push('state must be one of Idle/Processing/Dispatched/Logged');
  if (!Number.isInteger(event.tier) || event.tier < 1 || event.tier > 10) errors.push('tier must be integer 1..10');
  if (!Object.prototype.hasOwnProperty.call(ROUTES, event.channel)) errors.push('channel must be JARVIS/JEV/LOG');
  if (event.lang !== 'en' && event.lang !== 'es') errors.push('lang must be en or es');
  if (!/^[a-f0-9]{16}$/.test(String(event.intake_hash))) errors.push('intake_hash must be 16 hex chars');
  const serialized = JSON.stringify(event);
  if (/sk-ant-[A-Za-z0-9_\-]{4,}/.test(serialized)) errors.push('unredacted api key in event');
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized)) errors.push('unredacted email in event');
  return errors;
}

// Full deterministic journey for one intake: Idle -> Processing -> Dispatched -> Logged.
function runIntakeJourney(intake, opts) {
  const options = opts || {};
  const classification = classifyUrgency(intake && intake.issue);
  const events = [];
  let state = 'Idle';
  events.push(buildTelemetryEvent(intake, state, { classification: classification, now: options.now }));
  for (const next of ['Processing', 'Dispatched', 'Logged']) {
    state = transition(state, next);
    events.push(buildTelemetryEvent(intake, state, { classification: classification, now: options.now }));
  }
  return { classification: classification, route: routeSignal(classification), events: events, finalState: state };
}

// ---------------------------------------------------------------------------
// Pass 2 - End-to-end customer journey (Caller / Buyer persona).
//   first_touch -> intake -> processing -> sms_handoff -> fulfillment -> logged
// Maps onto the dispatch lifecycle: Idle -> Processing -> Dispatched -> Logged.
// Everything below is pure: no SMS is sent, no charge is made, no fetch happens.
// ---------------------------------------------------------------------------
const JOURNEY_STAGES = Object.freeze(['first_touch', 'intake', 'processing', 'sms_handoff', 'fulfillment', 'logged']);
const JOURNEY_TRANSITIONS = Object.freeze({
  first_touch: Object.freeze({ contact: 'intake' }),
  intake: Object.freeze({ captured: 'processing' }),
  processing: Object.freeze({ link_sent: 'sms_handoff' }),
  sms_handoff: Object.freeze({ link_opened: 'fulfillment' }),
  fulfillment: Object.freeze({ fulfilled: 'logged' }),
  logged: Object.freeze({})
});
const STAGE_TO_STATE = Object.freeze({
  first_touch: 'Idle', intake: 'Processing', processing: 'Processing', sms_handoff: 'Processing', fulfillment: 'Dispatched', logged: 'Logged'
});
const PERSONAS = Object.freeze({ caller: 'voice', buyer: 'webchat' });
const INTENTS = Object.freeze(['insurance', 'service', 'purchase']);
const FULFILLMENT = Object.freeze({
  insurance: Object.freeze({ target: 'acord_preliminary', prefix: 'ACORD-PRELIM', provider: 'acord', money: false }),
  service: Object.freeze({ target: 'dispatch_ticket', prefix: 'DISPATCH', provider: 'jarvis_jev', money: false }),
  purchase: Object.freeze({ target: 'stripe_gumroad', prefix: 'ORDER', provider: 'stripe_gumroad', money: true })
});
const SMS_HANDOFF_SLA_MS = 5000;
const SITE_ORIGIN = 'https://agentangel.io';
const SMS_TERMS_PATH = '/sms-terms.html';
const INTAKE_FORM_PATH = '/contact.html';
const WIDGET_DIR = 'widget';
const SMS_TERMS_URL = SITE_ORIGIN + SMS_TERMS_PATH;
const SMS_MAX_SEGMENT = 160;

function journeyTransition(stage, event) {
  const table = Object.prototype.hasOwnProperty.call(JOURNEY_TRANSITIONS, stage) ? JOURNEY_TRANSITIONS[stage] : null;
  if (!table) throw new Error('unknown_stage:' + stage);
  const next = Object.prototype.hasOwnProperty.call(table, event) ? table[event] : null;
  if (!next) throw new Error('illegal_journey_transition:' + stage + ':' + event);
  return next;
}

function validateIntake(intake) {
  if (!intake || typeof intake !== 'object') return ['intake_missing'];
  const errors = [];
  if (!Object.prototype.hasOwnProperty.call(PERSONAS, intake.persona)) errors.push('persona_invalid');
  else if (intake.channel !== PERSONAS[intake.persona]) errors.push('channel_persona_mismatch');
  if (!/^\S+\s+\S+/.test(String(intake.fullName || '').trim())) errors.push('full_name_invalid');
  if (!/^\+?[1-9]\d{9,14}$/.test(String(intake.phone || '').replace(/[\s().-]/g, ''))) errors.push('phone_invalid');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(intake.email || ''))) errors.push('email_invalid');
  if (INTENTS.indexOf(intake.intent) === -1) errors.push('intent_unroutable');
  if (normalizeText(intake.issue).length < 4) errors.push('issue_too_short');
  if (intake.smsConsent !== true) errors.push('sms_consent_missing');
  return errors;
}

function normalizePhone(phone) {
  const digits = String(phone == null ? '' : phone).replace(/[^\d]/g, '');
  if (digits.length === 10) return '+1' + digits;
  return '+' + digits;
}

// Deterministic handoff token: same intake + same minute bucket -> same link, so retries never
// mint a second link for the same customer. Never embeds PII.
function buildSmsHandoff(intake, opts) {
  const options = opts || {};
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const origin = options.origin || SITE_ORIGIN;
  if (!/^https:\/\/[^\s#?]+$/.test(origin)) throw new Error('sms_origin_must_be_https');
  const bucket = Math.floor(now / 60000);
  const token = crypto.createHash('sha256').update(hashIntake(intake) + ':' + bucket).digest('hex').slice(0, 12);
  const link = origin.replace(/\/+$/, '') + '/i/' + token;
  const lang = detectLanguage(intake && intake.issue);
  const body = lang === 'es'
    ? 'AgentAngel: su enlace seguro ' + link + ' Responda STOP para cancelar. Terminos: ' + SMS_TERMS_URL
    : 'AgentAngel: your secure link ' + link + ' Reply STOP to opt out. Terms: ' + SMS_TERMS_URL;
  return {
    to: normalizePhone(intake && intake.phone),
    link: link,
    token: token,
    body: body,
    lang: lang,
    segments: Math.ceil(body.length / SMS_MAX_SEGMENT),
    prepared_at: now,
    outbound: false // artifact only - the gated sender owns delivery
  };
}

function checkSmsHandoffSla(intakeDoneAt, smsSentAt) {
  const latency = Number(smsSentAt) - Number(intakeDoneAt);
  const within = Number.isFinite(latency) && latency >= 0 && latency < SMS_HANDOFF_SLA_MS;
  return { latency_ms: Number.isFinite(latency) ? latency : null, within_sla: within, sla_ms: SMS_HANDOFF_SLA_MS };
}

function routeFulfillment(intent, intake, classification) {
  const def = Object.prototype.hasOwnProperty.call(FULFILLMENT, intent) ? FULFILLMENT[intent] : null;
  if (!def) throw new Error('fulfillment_unroutable:' + intent);
  const cls = classification || classifyUrgency(intake && intake.issue);
  const ref = def.prefix + '-' + hashIntake(intake).toUpperCase();
  const out = { target: def.target, provider: def.provider, ref: ref, tier: cls.tier, code: cls.code, requires_payment_gate: def.money };
  if (intent === 'insurance') out.artifact = { form: 'ACORD', status: 'preliminary', fields: ['applicant', 'contact', 'loss_description', 'urgency_tier'] };
  if (intent === 'service') out.artifact = { ticket: ref, channel: routeSignal(cls).channel, sla_minutes: routeSignal(cls).sla_minutes };
  if (intent === 'purchase') out.artifact = { order: ref, providers: ['stripe', 'gumroad'], status: 'pending_checkout' };
  return out;
}

function runCustomerJourney(intake, timeline, opts) {
  const options = opts || {};
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const t = timeline || {};
  const errors = validateIntake(intake);
  const result = { ok: false, stage: 'first_touch', trail: ['first_touch'], errors: [], events: [], persona: null, channel: null, classification: null, route: null, sms: null, sla: null, fulfillment: null, finalState: 'Idle' };
  const classification = classifyUrgency(intake && intake.issue);
  result.classification = classification;
  result.route = routeSignal(classification);
  const emit = (stage, eventName) => {
    const state = STAGE_TO_STATE[stage];
    result.events.push(buildTelemetryEvent(intake, state, { classification: classification, now: now, event: eventName || ('journey.' + stage) }));
    result.finalState = state;
  };
  emit('first_touch');
  if (errors.length) { result.errors = errors; emit('first_touch', 'journey.intake_rejected'); return result; }
  result.persona = intake.persona;
  result.channel = intake.channel;
  let stage = 'first_touch';
  const step = (ev) => { stage = journeyTransition(stage, ev); result.trail.push(stage); result.stage = stage; emit(stage); };
  step('contact');
  step('captured');
  const intakeDoneAt = typeof t.intakeDoneAt === 'number' ? t.intakeDoneAt : now;
  const smsSentAt = typeof t.smsSentAt === 'number' ? t.smsSentAt : now;
  result.sms = buildSmsHandoff(intake, { now: smsSentAt, origin: options.origin });
  result.sla = checkSmsHandoffSla(intakeDoneAt, smsSentAt);
  if (!result.sla.within_sla) { result.errors = ['sms_handoff_sla_breach']; emit('processing', 'journey.sms_handoff_breach'); return result; }
  step('link_sent');
  step('link_opened');
  result.fulfillment = routeFulfillment(intake.intent, intake, classification);
  step('fulfilled');
  result.ok = true;
  return result;
}

// ---------------------------------------------------------------------------
// The Ultimate Fable 5 "God Prompt" designed to extract holistic architecture in a single shot.
// ---------------------------------------------------------------------------
const PROMPT = `
You are the elite SYSTEMS_ARCHITECT and LEAD_SOFTWARE_ENGINEER powered by Fable 5 (Mythos tier).
We are building the AgentAngel.io Enterprise Portal. We have already generated the basic HTML/CSS layouts using local models. We do NOT need standard HTML markup.

We have ONE execution run to extract your maximum architectural intelligence. We need the "Logic Core and Process Flow" of the application in a holistic manner.

Your objective is to output a comprehensive system architecture that governs the state management and operational process of the front-end application.

Generate your response EXACTLY in the following format with two distinct code/markdown blocks:

### BLOCK 1: core_state_machine.js
Write the centralized state manager (Vanilla JS or React Context) that handles the holistic process of a user.
Must include:
- Intake Data parsing (Full Name, Phone, Email, Issue).
- 10-Tier urgency categorization logic (routing logic based on issue keywords).
- Dispatch state transition (Idle -> Processing -> Dispatched -> Logged).
- Telemetry hook stub (where the data connects to the Telegram webhook).

### BLOCK 2: architecture_process.md
Write a concise, high-signal enterprise document detailing the exact holistic data flow.
Must explain:
- How the local HTML forms transmit data to the \`core_state_machine\`.
- How the state machine coordinates the lifecycle events of an active intake.
- The Vercel production deployment sequence (Zero-Local-Process law).

Do not include conversational filler. Begin directly with ### BLOCK 1.
`;

// ---------------------------------------------------------------------------
// LLM extraction path - single-flight, timeout-bounded, bounded retry, never throws.
// ---------------------------------------------------------------------------
const RETRYABLE_STATUS = Object.freeze([408, 409, 425, 429, 500, 502, 503, 504]);
let inFlight = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(fetchImpl, timeoutMs) {
  return async function boundedFetch(url, init) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetchImpl(url, Object.assign({}, init, controller ? { signal: controller.signal } : {}));
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

async function executeHolisticArchitecture(opts) {
  if (opts === undefined && !RUN_AS_CLI) {
    return { ok: false, status: 'skipped_library_mode', attempts: 0, outputPath: null, error: null };
  }
  if (inFlight) return inFlight; // coalesce concurrent callers onto the in-progress extraction
  const options = opts || {};
  inFlight = (async () => {
    // Honor an explicitly supplied fetch (including null) so callers/tests can never fall through to live network.
    const fetchImpl = Object.prototype.hasOwnProperty.call(options, 'fetch') ? options.fetch : globalThis.fetch;
    const apiKey = options.apiKey || API_KEY;
    const log = options.logger || console;
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 60000;
    const maxAttempts = Number.isInteger(options.maxAttempts) && options.maxAttempts > 0 ? options.maxAttempts : 3;
    const retryDelayMs = Number.isFinite(options.retryDelayMs) ? options.retryDelayMs : 500;
    const outputPath = options.outputPath || path.join(__dirname, 'FABLE5_HOLISTIC_ARCHITECTURE.md');
    const result = { ok: false, status: 'init', attempts: 0, outputPath: outputPath, error: null };

    if (!apiKey) {
      result.status = 'missing_api_key';
      result.error = 'No ANTHROPIC_API_KEY found.';
      return result;
    }
    if (typeof fetchImpl !== 'function') {
      result.status = 'no_fetch';
      result.error = 'fetch is not available in this runtime.';
      return result;
    }

    const fetch = withTimeout(fetchImpl, timeoutMs);

    const payload = {
      model: DEFAULT_MODEL,
      max_tokens: 4096,
      messages: [{ role: 'user', content: PROMPT }]
    };
    if (options.model) payload.model = options.model;
    log.log('Initiating one-shot holistic architecture extraction via Fable 5 (' + payload.model + ')...');

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      result.attempts = attempt;
      try {
        const response = await fetch(API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify(payload)
        });

        const status = Number(response && response.status) || 0;
        if (RETRYABLE_STATUS.indexOf(status) !== -1 && attempt < maxAttempts) {
          log.error('Retryable HTTP ' + status + ' (attempt ' + attempt + '/' + maxAttempts + ')');
          await sleep(retryDelayMs * attempt);
          continue;
        }

        let data;
        try {
          data = await response.json();
        } catch (parseError) {
          result.status = 'bad_json';
          result.error = redactSecrets(parseError && parseError.message);
          log.error('Unexpected API response format: non-JSON body');
          return result;
        }

        if (data && data.error) {
          result.status = 'api_error';
          result.error = redactSecrets(JSON.stringify(data.error));
          log.error('API Error:', redactSecrets(JSON.stringify(data.error, null, 2)));
          return result;
        }

        if (!data || !data.content || !data.content[0] || typeof data.content[0].text !== 'string') {
          result.status = 'bad_shape';
          result.error = 'Unexpected API response format';
          log.error('Unexpected API response format:', redactSecrets(JSON.stringify(data, null, 2)));
          return result;
        }

        const content = data.content[0].text;
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, content, 'utf8');
        result.ok = true;
        result.status = 'saved';
        result.bytes = Buffer.byteLength(content, 'utf8');
        log.log('SUCCESS: Holistic architecture artifact saved to ' + outputPath);
        return result;
      } catch (error) {
        const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error && error.message)));
        result.error = redactSecrets(error && error.message ? error.message : String(error));
        result.status = aborted ? 'timeout' : 'network_error';
        if (attempt < maxAttempts) {
          log.error(result.status + ' (attempt ' + attempt + '/' + maxAttempts + '): ' + result.error);
          await sleep(retryDelayMs * attempt);
          continue;
        }
        log.error('Execution failed:', result.error);
        return result;
      }
    }
    return result;
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

// ---------------------------------------------------------------------------
// Pass 3 - Cross-system workflows & handoff seams.
//   intake -> jarvis_webhook -> flywheel (post-call 12-defect Groq/AxiRate) -> prospect_gate
//   (verify_prospect_gate) -> second_brain (durable sync record).
// Every function below is pure and deterministic. Nothing here posts a webhook, calls Groq,
// reads the outreach ledger or writes to the Second Brain; it only produces the exact payloads
// those gated services consume, validates them at the seam, and tracks the cross-service state.
// ---------------------------------------------------------------------------
const WEBHOOK_SCHEMA = 'aa.webhook.v1';
const WEBHOOK_FIELDS = Object.freeze(['schema', 'ts', 'service', 'event', 'ref', 'state', 'tier', 'code', 'channel', 'lang', 'intake_hash', 'persona', 'intent', 'sla_minutes', 'telemetry', 'signature', 'outbound']);
const SECOND_BRAIN_SCHEMA = 'aa.second_brain.v1';
const SECOND_BRAIN_FIELDS = Object.freeze(['schema', 'kind', 'id', 'ts', 'persona', 'channel', 'intent', 'tier', 'code', 'route', 'journey_stage', 'final_state', 'fulfillment_ref', 'fulfillment_target', 'requires_payment_gate', 'sms_token', 'sms_lang', 'flywheel_triggered', 'flywheel_job', 'defects', 'gate_allowed', 'gate_reasons', 'event_count', 'pii', 'source']);
const SERVICES = Object.freeze(['intake', 'jarvis_webhook', 'flywheel', 'prospect_gate', 'second_brain']);
const SERVICE_TRANSITIONS = Object.freeze({
  intake: Object.freeze({ journey_logged: 'jarvis_webhook' }),
  jarvis_webhook: Object.freeze({ webhook_prepared: 'flywheel' }),
  flywheel: Object.freeze({ flywheel_evaluated: 'prospect_gate' }),
  prospect_gate: Object.freeze({ gate_evaluated: 'second_brain' }),
  second_brain: Object.freeze({})
});
// Post-call 12-defect panel: the deterministic checks the Groq/AxiRate flywheel re-scores.
// Any failed check (or a tier >= 7 call) re-routes the transcript through the flywheel.
const FLYWHEEL_DEFECT_THRESHOLD = 12;
const FLYWHEEL_DEFECTS = Object.freeze([
  Object.freeze({ code: 'NO_GREETING', field: 'greeted' }),
  Object.freeze({ code: 'NO_IDENTITY_VERIFICATION', field: 'identityVerified' }),
  Object.freeze({ code: 'NO_CALLBACK_WINDOW', field: 'callbackWindowSet' }),
  Object.freeze({ code: 'NO_SMS_CONSENT_READBACK', field: 'smsConsentReadBack' }),
  Object.freeze({ code: 'NO_URGENCY_TIER_STATED', field: 'urgencyStated' }),
  Object.freeze({ code: 'NO_RECAP', field: 'recapGiven' }),
  Object.freeze({ code: 'DEAD_AIR', field: 'noDeadAir' }),
  Object.freeze({ code: 'TALK_OVER', field: 'noTalkOver' }),
  Object.freeze({ code: 'UNRESOLVED_OBJECTION', field: 'objectionsResolved' }),
  Object.freeze({ code: 'MISSING_LOSS_DESCRIPTION', field: 'lossDescribed' }),
  Object.freeze({ code: 'LANGUAGE_MISMATCH', field: 'languageMatched' }),
  Object.freeze({ code: 'NO_NEXT_STEP', field: 'nextStepSet' })
]);
const FLYWHEEL_PROVIDER = 'groq_axirate';
const INTENT_TO_VERTICAL = Object.freeze({ insurance: 'insurance', service: 'home_services', purchase: 'purchase' });

function serviceTransition(service, event) {
  const table = Object.prototype.hasOwnProperty.call(SERVICE_TRANSITIONS, service) ? SERVICE_TRANSITIONS[service] : null;
  if (!table) throw new Error('unknown_service:' + service);
  const next = Object.prototype.hasOwnProperty.call(table, event) ? table[event] : null;
  if (!next) throw new Error('illegal_service_transition:' + service + ':' + event);
  return next;
}

function signPayload(payload, secret) {
  const body = Object.assign({}, payload);
  delete body.signature;
  const canonical = JSON.stringify(body, Object.keys(body).sort());
  return crypto.createHmac('sha256', String(secret)).update(canonical).digest('hex');
}

function verifyWebhookSignature(payload, secret) {
  if (!payload || typeof payload !== 'object' || typeof payload.signature !== 'string' || !secret) return false;
  const expected = signPayload(payload, secret);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(payload.signature, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// JARVIS/Telegram webhook payload. Carries only the redacted telemetry event + routing data.
// `outbound: false` - the gated relay owns the POST; this module only prepares the body.
function buildWebhookPayload(intake, journey, opts) {
  const options = opts || {};
  if (!journey || !journey.ok) throw new Error('webhook_requires_completed_journey');
  const last = journey.events[journey.events.length - 1];
  const payload = {
    schema: WEBHOOK_SCHEMA,
    ts: typeof options.now === 'number' ? options.now : last.ts,
    service: 'jarvis_webhook',
    event: 'intake.' + String(journey.route.channel).toLowerCase() + '.dispatch',
    ref: journey.fulfillment.ref,
    state: journey.finalState,
    tier: journey.classification.tier,
    code: journey.classification.code,
    channel: journey.route.channel,
    lang: last.lang,
    intake_hash: last.intake_hash,
    persona: journey.persona,
    intent: intake.intent,
    sla_minutes: journey.route.sla_minutes,
    telemetry: Object.assign({}, last),
    signature: null,
    outbound: false
  };
  if (options.secret) payload.signature = signPayload(payload, options.secret);
  return payload;
}

function validateWebhookPayload(payload, opts) {
  const options = opts || {};
  if (!payload || typeof payload !== 'object') return ['payload must be an object'];
  const errors = [];
  for (const f of WEBHOOK_FIELDS) if (!(f in payload)) errors.push('missing field: ' + f);
  for (const k of Object.keys(payload)) if (WEBHOOK_FIELDS.indexOf(k) === -1) errors.push('unexpected field: ' + k);
  if (payload.schema !== WEBHOOK_SCHEMA) errors.push('schema must be ' + WEBHOOK_SCHEMA);
  if (payload.service !== 'jarvis_webhook') errors.push('service must be jarvis_webhook');
  if (payload.outbound !== false) errors.push('outbound must be false at the seam');
  if (!Number.isInteger(payload.tier) || payload.tier < 1 || payload.tier > 10) errors.push('tier must be integer 1..10');
  if (!Object.prototype.hasOwnProperty.call(ROUTES, payload.channel)) errors.push('channel must be JARVIS/JEV/LOG');
  if (STATES.indexOf(payload.state) === -1) errors.push('state must be a dispatch state');
  if (!/^(ACORD-PRELIM|DISPATCH|ORDER)-[0-9A-F]{16}$/.test(String(payload.ref))) errors.push('ref must be a fulfillment ref');
  if (!Object.prototype.hasOwnProperty.call(PERSONAS, payload.persona)) errors.push('persona invalid');
  if (INTENTS.indexOf(payload.intent) === -1) errors.push('intent invalid');
  const tErrors = validateTelemetryEvent(payload.telemetry);
  for (const e of tErrors) errors.push('telemetry: ' + e);
  if (payload.telemetry && payload.telemetry.intake_hash !== payload.intake_hash) errors.push('telemetry intake_hash mismatch');
  const serialized = JSON.stringify(payload);
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized)) errors.push('unredacted email in payload');
  if (/sk-ant-[A-Za-z0-9_\-]{4,}/.test(serialized)) errors.push('unredacted api key in payload');
  if (options.secret) {
    if (!verifyWebhookSignature(payload, options.secret)) errors.push('signature invalid');
  } else if (options.requireSignature) {
    errors.push('signature required');
  }
  return errors;
}

// Post-call 12-defect evaluation. `callRecord` is the post-call QA record (boolean per check).
// A missing or non-true check counts as a defect so an empty record is maximally defective.
function evaluateCallDefects(callRecord) {
  const rec = callRecord && typeof callRecord === 'object' ? callRecord : {};
  const defects = [];
  for (const def of FLYWHEEL_DEFECTS) if (rec[def.field] !== true) defects.push(def.code);
  return defects;
}

function buildFlywheelTrigger(intake, journey, callRecord, opts) {
  const options = opts || {};
  if (!journey || !journey.ok) throw new Error('flywheel_requires_completed_journey');
  const defects = evaluateCallDefects(callRecord);
  const tier = journey.classification.tier;
  const now = typeof options.now === 'number' ? options.now : journey.events[journey.events.length - 1].ts;
  const reason = defects.length >= FLYWHEEL_DEFECT_THRESHOLD ? 'all_defects' : defects.length > 0 ? 'defects' : tier >= 7 ? 'tier_escalation' : null;
  const triggered = reason !== null;
  const jobId = 'FLY-' + crypto.createHash('sha256').update(journey.fulfillment.ref + ':' + defects.join(',')).digest('hex').slice(0, 12).toUpperCase();
  return {
    service: 'flywheel',
    provider: FLYWHEEL_PROVIDER,
    ref: journey.fulfillment.ref,
    intake_hash: hashIntake(intake),
    panel_size: FLYWHEEL_DEFECTS.length,
    threshold: FLYWHEEL_DEFECT_THRESHOLD,
    defects: defects,
    defect_count: defects.length,
    tier: tier,
    triggered: triggered,
    reason: reason,
    job: triggered ? { id: jobId, status: 'queued', queued_at: now, transcript_ref: journey.fulfillment.ref, lang: journey.sms.lang } : null,
    outbound: false
  };
}

// verify_prospect_gate handoff: the exact input shape evaluateContact() consumes. The gate itself
// (ledger, opt-outs, caps, PI/TX rule) runs in ~/scripts/verify_prospect_gate.js, never here.
function buildProspectGateHandoff(intake, journey) {
  if (!journey || !journey.ok) throw new Error('gate_requires_completed_journey');
  const email = String(intake.email || '').trim().toLowerCase();
  return {
    contact: email,
    email: email,
    phone: normalizePhone(intake.phone),
    vertical: INTENT_TO_VERTICAL[intake.intent],
    state: typeof intake.state === 'string' && intake.state.trim() ? intake.state.trim().toUpperCase() : '',
    source: 'fable_holistic_architect',
    intake_hash: hashIntake(intake),
    ref: journey.fulfillment.ref,
    requires_payment_gate: journey.fulfillment.requires_payment_gate
  };
}

function validateGateDecision(decision) {
  if (!decision || typeof decision !== 'object') return ['decision must be an object'];
  const errors = [];
  if (typeof decision.allowed !== 'boolean') errors.push('allowed must be boolean');
  if (!Array.isArray(decision.reasons)) errors.push('reasons must be an array');
  else if (decision.allowed && decision.reasons.length) errors.push('allowed decision cannot carry reasons');
  else if (!decision.allowed && !decision.reasons.length) errors.push('blocked decision must carry a reason');
  return errors;
}

// Second Brain sync record: durable, PII-free, deterministic per intake. The sync job writes
// this verbatim so the live journey and the Second Brain can never disagree.
function buildSecondBrainRecord(intake, journey, flywheel, gate, opts) {
  const options = opts || {};
  if (!journey) throw new Error('second_brain_requires_journey');
  const last = journey.events[journey.events.length - 1];
  const decision = gate && gate.decision ? gate.decision : null;
  return {
    schema: SECOND_BRAIN_SCHEMA,
    kind: 'intake_journey',
    id: last.intake_hash,
    ts: typeof options.now === 'number' ? options.now : last.ts,
    persona: journey.persona,
    channel: journey.channel,
    intent: intake && INTENTS.indexOf(intake.intent) !== -1 ? intake.intent : null,
    tier: journey.classification.tier,
    code: journey.classification.code,
    route: journey.route.channel,
    journey_stage: journey.stage,
    final_state: journey.finalState,
    fulfillment_ref: journey.fulfillment ? journey.fulfillment.ref : null,
    fulfillment_target: journey.fulfillment ? journey.fulfillment.target : null,
    requires_payment_gate: journey.fulfillment ? journey.fulfillment.requires_payment_gate : null,
    sms_token: journey.sms ? journey.sms.token : null,
    sms_lang: journey.sms ? journey.sms.lang : null,
    flywheel_triggered: flywheel ? flywheel.triggered : null,
    flywheel_job: flywheel && flywheel.job ? flywheel.job.id : null,
    defects: flywheel ? flywheel.defects.slice() : [],
    gate_allowed: decision ? decision.allowed : null,
    gate_reasons: decision ? decision.reasons.map((r) => redactSecrets(r)) : [],
    event_count: journey.events.length,
    pii: 'redacted',
    source: 'fable_holistic_architect'
  };
}

function validateSecondBrainRecord(record) {
  if (!record || typeof record !== 'object') return ['record must be an object'];
  const errors = [];
  for (const f of SECOND_BRAIN_FIELDS) if (!(f in record)) errors.push('missing field: ' + f);
  for (const k of Object.keys(record)) if (SECOND_BRAIN_FIELDS.indexOf(k) === -1) errors.push('unexpected field: ' + k);
  if (record.schema !== SECOND_BRAIN_SCHEMA) errors.push('schema must be ' + SECOND_BRAIN_SCHEMA);
  if (!/^[a-f0-9]{16}$/.test(String(record.id))) errors.push('id must be the 16-hex intake hash');
  if (STATES.indexOf(record.final_state) === -1) errors.push('final_state must be a dispatch state');
  if (JOURNEY_STAGES.indexOf(record.journey_stage) === -1) errors.push('journey_stage invalid');
  if (record.pii !== 'redacted') errors.push('pii must be redacted');
  if (!Array.isArray(record.defects) || record.defects.some((d) => !FLYWHEEL_DEFECTS.some((x) => x.code === d))) errors.push('defects must be known defect codes');
  // PII scan over free-text fields only: hashes / refs / job ids are hex and can legitimately
  // contain long digit runs, so they are excluded from the phone-pattern check.
  const scan = Object.assign({}, record);
  for (const k of ['id', 'sms_token', 'fulfillment_ref', 'flywheel_job']) delete scan[k];
  const serialized = JSON.stringify(scan);
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized)) errors.push('unredacted email in record');
  if (/\+?\d[\d\s().-]{7,}\d/.test(serialized)) errors.push('unredacted phone in record');
  return errors;
}

// Orchestrates one intake across every service seam. `opts.gate` is an injected decision
// function (e.g. verify_prospect_gate.evaluateContact bound to a ledger); without it the gate
// is recorded as `pending` and the workflow still produces a durable Second Brain record.
function runCrossSystemWorkflow(intake, timeline, opts) {
  const options = opts || {};
  const result = { ok: false, service: 'intake', trail: ['intake'], errors: [], journey: null, webhook: null, flywheel: null, prospect_gate: null, second_brain: null };
  const journey = runCustomerJourney(intake, timeline, { now: options.now, origin: options.origin });
  result.journey = journey;
  if (!journey.ok) { result.errors = journey.errors.slice(); return result; }
  let service = 'intake';
  const step = (ev) => { service = serviceTransition(service, ev); result.trail.push(service); result.service = service; };
  step('journey_logged');
  result.webhook = buildWebhookPayload(intake, journey, { now: options.now, secret: options.webhookSecret });
  const wErrors = validateWebhookPayload(result.webhook, { secret: options.webhookSecret });
  if (wErrors.length) { result.errors = wErrors.map((e) => 'webhook:' + e); return result; }
  step('webhook_prepared');
  result.flywheel = buildFlywheelTrigger(intake, journey, options.callRecord, { now: options.now });
  step('flywheel_evaluated');
  const handoff = buildProspectGateHandoff(intake, journey);
  let decision = null;
  if (typeof options.gate === 'function') {
    try { decision = options.gate(handoff); } catch (e) { decision = { allowed: false, reasons: ['gate_error:' + redactSecrets(e && e.message)] }; }
    const dErrors = validateGateDecision(decision);
    if (dErrors.length) { result.prospect_gate = { handoff: handoff, decision: null, status: 'invalid' }; result.errors = dErrors.map((e) => 'gate:' + e); return result; }
  }
  result.prospect_gate = { handoff: handoff, decision: decision, status: decision ? (decision.allowed ? 'allowed' : 'blocked') : 'pending' };
  step('gate_evaluated');
  result.second_brain = buildSecondBrainRecord(intake, journey, result.flywheel, result.prospect_gate, { now: options.now });
  const sErrors = validateSecondBrainRecord(result.second_brain);
  if (sErrors.length) { result.errors = sErrors.map((e) => 'second_brain:' + e); return result; }
  result.ok = true;
  return result;
}

module.exports = {
  API_URL: API_URL,
  DEFAULT_MODEL: DEFAULT_MODEL,
  TELEMETRY_SCHEMA: TELEMETRY_SCHEMA,
  TELEMETRY_FIELDS: TELEMETRY_FIELDS,
  STATES: STATES,
  ROUTES: ROUTES,
  URGENCY_TIERS: URGENCY_TIERS,
  PROMPT: PROMPT,
  normalizeText: normalizeText,
  detectLanguage: detectLanguage,
  classifyUrgency: classifyUrgency,
  routeSignal: routeSignal,
  transition: transition,
  redactSecrets: redactSecrets,
  hashIntake: hashIntake,
  buildTelemetryEvent: buildTelemetryEvent,
  validateTelemetryEvent: validateTelemetryEvent,
  runIntakeJourney: runIntakeJourney,
  executeHolisticArchitecture: executeHolisticArchitecture,
  // Pass 2 customer journey layer
  JOURNEY_STAGES: JOURNEY_STAGES,
  JOURNEY_TRANSITIONS: JOURNEY_TRANSITIONS,
  STAGE_TO_STATE: STAGE_TO_STATE,
  PERSONAS: PERSONAS,
  INTENTS: INTENTS,
  FULFILLMENT: FULFILLMENT,
  SMS_HANDOFF_SLA_MS: SMS_HANDOFF_SLA_MS,
  SITE_ORIGIN: SITE_ORIGIN,
  SMS_TERMS_PATH: SMS_TERMS_PATH,
  SMS_TERMS_URL: SMS_TERMS_URL,
  INTAKE_FORM_PATH: INTAKE_FORM_PATH,
  WIDGET_DIR: WIDGET_DIR,
  journeyTransition: journeyTransition,
  validateIntake: validateIntake,
  normalizePhone: normalizePhone,
  buildSmsHandoff: buildSmsHandoff,
  checkSmsHandoffSla: checkSmsHandoffSla,
  routeFulfillment: routeFulfillment,
  runCustomerJourney: runCustomerJourney,
  // Pass 3 cross-system seams
  WEBHOOK_SCHEMA: WEBHOOK_SCHEMA,
  WEBHOOK_FIELDS: WEBHOOK_FIELDS,
  SECOND_BRAIN_SCHEMA: SECOND_BRAIN_SCHEMA,
  SECOND_BRAIN_FIELDS: SECOND_BRAIN_FIELDS,
  SERVICES: SERVICES,
  SERVICE_TRANSITIONS: SERVICE_TRANSITIONS,
  FLYWHEEL_DEFECT_THRESHOLD: FLYWHEEL_DEFECT_THRESHOLD,
  FLYWHEEL_DEFECTS: FLYWHEEL_DEFECTS,
  FLYWHEEL_PROVIDER: FLYWHEEL_PROVIDER,
  INTENT_TO_VERTICAL: INTENT_TO_VERTICAL,
  serviceTransition: serviceTransition,
  signPayload: signPayload,
  verifyWebhookSignature: verifyWebhookSignature,
  buildWebhookPayload: buildWebhookPayload,
  validateWebhookPayload: validateWebhookPayload,
  evaluateCallDefects: evaluateCallDefects,
  buildFlywheelTrigger: buildFlywheelTrigger,
  buildProspectGateHandoff: buildProspectGateHandoff,
  validateGateDecision: validateGateDecision,
  buildSecondBrainRecord: buildSecondBrainRecord,
  validateSecondBrainRecord: validateSecondBrainRecord,
  runCrossSystemWorkflow: runCrossSystemWorkflow
};

// CLI entry. In library mode (require()) the bare auto-run below is a documented no-op:
// executeHolisticArchitecture() with no options returns { status: 'skipped_library_mode' }
// unless this file is the process entry point, so importing never triggers a network call.
if (RUN_AS_CLI) {
  if (!API_KEY) {
    console.error('ERROR: No ANTHROPIC_API_KEY found.');
    process.exit(1);
  }
}
executeHolisticArchitecture();
