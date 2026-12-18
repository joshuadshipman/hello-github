'use strict';

/**
 * SMS Channel Adapter (OMNI-SMS-019)
 * Pass 4: Adversarial Persona & Multi-Turn Stress Hardening.
 *
 * Implements the ChannelAdapter contract for the SMS communication channel and hardens it
 * against adversarial multi-turn caller/buyer behavior observed in Mirofish simulations:
 * 1. Keyword Short-Circuit First (carrier-compliant exact match only):
 *    - STOP/HELP/START must match the WHOLE sanitized message (word-boundary), not a
 *      substring. This prevents a price-objection message like "please stop charging me
 *      so much, it's too expensive" from ever being misclassified as an opt-out.
 * 2. Multi-Part / "Interrupted Speech" Reassembly:
 *    - Segmented messages tagged "(1/2)" / "(2/2)" style markers are buffered per thread
 *      and only forwarded to the orchestrator once the full utterance is assembled,
 *      mirroring end-of-speech handling on the voice channel.
 * 3. Mid-Sentence Digit Correction:
 *    - Follow-up corrections ("sorry I meant 555-123-4567", "correction: ...") are
 *      detected, normalized to E.164 via the shared identity/normalize seam, and applied
 *      to the cached conversation/session context rather than passed through blind.
 * 4. EN/ES Code-Switching:
 *    - Locale is detected per-message (including mixed-language messages) so downstream
 *      HELP/START/orchestrator replies can select the correct template without a hard
 *      channel-level locale flag.
 * 5. Noisy / Garbled Text Normalization:
 *    - Unicode NFC normalization, zero-width character stripping, and replacement-
 *      character cleanup protect against mangled SMS payloads (encoding mismatches,
 *      "noisy roadside" transcoding artifacts) crashing downstream classification.
 * 6. SMB Price-Objection Detection:
 *    - Bilingual objection phrases are flagged as metadata for the orchestrator turn
 *      (never short-circuited) so objection-handling scripts can engage.
 *
 * Clean-Room Invariants:
 * - Zero ambient environment access.
 * - Zero terminal logging.
 * - Zero transport provider references or direct message creation (pure port encapsulation).
 */

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { normalizePhoneE164 } = require('../../identity/normalize');

/**
 * Validates strict E.164 phone format (+ followed by 8-15 digits).
 *
 * @param {string} phone
 * @returns {boolean}
 */
function isE164(phone) {
  return typeof phone === 'string' && /^\+[1-9]\d{7,14}$/.test(phone);
}

const SUPPORTED_CHANNELS = Object.freeze(['SMS', 'VOICE', 'CHAT', 'EMAIL', 'WEB']);

const THREAD_STATUS = Object.freeze({
  OPEN: 'OPEN',
  HUMAN_CONTROLLED: 'HUMAN_CONTROLLED',
  CLOSED: 'CLOSED'
});

const KEYWORD_CLASSES = Object.freeze({
  STOP: 'STOP',
  HELP: 'HELP',
  START: 'START',
  NONE: 'NONE'
});

// Carrier-compliant keyword sets (10DLC/TCPA norms): the ENTIRE sanitized message,
// not a substring, must equal one of these tokens (case-insensitive) to short-circuit.
const STOP_WORDS = new Set(['stop', 'stopall', 'unsubscribe', 'cancel', 'end', 'quit']);
const HELP_WORDS = new Set(['help', 'info']);
const START_WORDS = new Set(['start', 'yes', 'unstop']);

// Bilingual SMB price-objection phrases (checked via substring, since objections never
// short-circuit and false-positive risk is acceptable for routing metadata only).
const PRICE_OBJECTION_PHRASES = [
  'too expensive', 'too much money', "can't afford", 'cannot afford', 'too pricey',
  'overpriced', 'lower price', 'any discount', 'cheaper option', 'out of my budget',
  'muy caro', 'muy cara', 'demasiado caro', 'demasiado caro', 'no puedo pagar',
  'mas barato', 'más barato', 'descuento', 'fuera de mi presupuesto'
];

// Minimal bilingual locale detection markers.
const SPANISH_MARKERS = /[áéíóúñ¿¡]/i;
const SPANISH_WORDS = /\b(hola|gracias|cu[aá]nto|cuesta|cita|cancelar|ayuda|por favor|si\b|señor|señora)\b/i;
const ENGLISH_WORDS = /\b(the|please|appointment|price|cost|thanks|hello|cancel|help)\b/i;

// Multi-part "interrupted" message marker: "(1/2) ..." or "... (2/2)".
const SEGMENT_MARKER = /\(\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\)/;

// Mid-sentence digit-correction lead-ins.
const CORRECTION_LEAD_IN = /^(correction[:,]?|sorry[,]?|actually[,]?|no wait[,]?|i meant|my (?:phone|number) is)\b/i;
const DIGIT_SEQUENCE = /(\+?\d[\d\s().-]{6,}\d)/;

/**
 * Validates that an adapter satisfies the ChannelAdapter contract.
 *
 * @param {object} adapter
 * @returns {object} The validated adapter
 * @throws {OmniError} code VALIDATION_FAILED if invalid
 */
function assertChannelAdapter(adapter) {
  const problems = [];
  if (!adapter || typeof adapter !== 'object') {
    problems.push('adapter must be an object');
  } else {
    if (!SUPPORTED_CHANNELS.includes(adapter.channel)) {
      problems.push(`channel must be one of ${SUPPORTED_CHANNELS.join(', ')}, got ${adapter.channel}`);
    }
    if (typeof adapter.toInboundEvent !== 'function') {
      problems.push('toInboundEvent must be a function');
    }
    if (typeof adapter.deliver !== 'function') {
      problems.push('deliver must be a function');
    }
  }

  if (problems.length > 0) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `invalid channel adapter: ${problems.join('; ')}`,
      { problems }
    );
  }
  return adapter;
}

/**
 * Normalizes noisy/garbled inbound text: NFC unicode normalization, zero-width
 * character stripping, and replacement-character cleanup.
 *
 * @param {string} raw
 * @returns {string}
 */
function sanitizeBody(raw) {
  if (raw === null || raw === undefined) {
    return '';
  }
  let body = String(raw).normalize('NFC');
  body = body.replace(/[​-‍﻿]/g, '');
  body = body.replace(/�/g, '');
  return body.trim();
}

/**
 * Classifies a sanitized SMS body as STOP/HELP/START using carrier-compliant exact
 * whole-message matching (word-boundary against punctuation), never a substring match.
 *
 * @param {string} sanitizedBody
 * @returns {string} One of KEYWORD_CLASSES
 */
function classifyKeyword(sanitizedBody) {
  const normalized = sanitizedBody.toLowerCase().replace(/[.!?\s]+$/g, '').trim();
  if (STOP_WORDS.has(normalized)) return KEYWORD_CLASSES.STOP;
  if (HELP_WORDS.has(normalized)) return KEYWORD_CLASSES.HELP;
  if (START_WORDS.has(normalized)) return KEYWORD_CLASSES.START;
  return KEYWORD_CLASSES.NONE;
}

/**
 * Detects the locale of a message body, flagging EN/ES code-switching.
 *
 * @param {string} body
 * @returns {{ locale: string, mixed: boolean }}
 */
function detectLocale(body) {
  const hasSpanish = SPANISH_MARKERS.test(body) || SPANISH_WORDS.test(body);
  const hasEnglish = ENGLISH_WORDS.test(body);
  if (hasSpanish && hasEnglish) {
    return { locale: 'es', mixed: true };
  }
  if (hasSpanish) {
    return { locale: 'es', mixed: false };
  }
  return { locale: 'en', mixed: false };
}

/**
 * Detects a bilingual SMB price-objection phrase. Never short-circuits the turn;
 * only attaches routing metadata for the orchestrator.
 *
 * @param {string} body
 * @returns {{ isObjection: boolean, phrase: string|null }}
 */
function detectPriceObjection(body) {
  const lower = body.toLowerCase();
  for (const phrase of PRICE_OBJECTION_PHRASES) {
    if (lower.includes(phrase)) {
      return { isObjection: true, phrase };
    }
  }
  return { isObjection: false, phrase: null };
}

/**
 * Detects a mid-sentence digit correction ("sorry I meant 555-123-4567") and
 * normalizes the corrected number to E.164 via the shared identity seam.
 *
 * @param {string} body
 * @returns {{ isCorrection: boolean, correctedPhone: string|null }}
 */
function detectDigitCorrection(body) {
  if (!CORRECTION_LEAD_IN.test(body)) {
    return { isCorrection: false, correctedPhone: null };
  }
  const match = body.match(DIGIT_SEQUENCE);
  if (!match) {
    return { isCorrection: false, correctedPhone: null };
  }
  const correctedPhone = normalizePhoneE164(match[1]);
  if (!correctedPhone || !isE164(correctedPhone)) {
    return { isCorrection: false, correctedPhone: null };
  }
  return { isCorrection: true, correctedPhone };
}

/**
 * Factory for creating an SMS Channel Adapter.
 *
 * @param {object} deps
 * @param {object} [deps.orchestrator] - Turn orchestrator instance with handleInbound()
 * @param {object} [deps.sender] - Outbound SMS sender instance with send()
 * @param {object} [deps.threading] - SMS threading service with resolveThread()
 * @param {object} [deps.events] - Events repository port with append()
 * @param {object} [deps.consent] - Consent service port
 * @param {object} [deps.config] - Optional configuration
 * @param {object} [deps.handoffQueue] - Handoff queue for human operator takeover
 * @param {object} [deps.conversations] - Optional conversation repository/service
 * @returns {object} ChannelAdapter implementation for SMS
 */
function createSmsAdapter(deps = {}) {
  const orchestrator = deps.orchestrator || null;
  const sender = deps.sender || null;
  const threading = deps.threading || null;
  const events = deps.events || null;
  const consent = deps.consent || null;
  const config = deps.config || {};
  const handoffQueue = deps.handoffQueue || deps.handoffs || null;
  const conversations = deps.conversations || deps.conversationRepo || null;

  const pausedConversations = new Set();
  const enqueuedConversations = new Set();
  const conversationContexts = new Map();
  // Multi-part reassembly buffers: threadKey -> Map(partIndex -> text)
  const segmentBuffers = new Map();

  let seq = 0;
  function nextId(prefix) {
    seq += 1;
    return `${prefix}_${Date.now()}_${seq}`;
  }

  function threadKey(from, to) {
    return `${to}|${from}`;
  }

  /**
   * Normalizes an incoming SMS provider payload into a canonical message.received event.
   *
   * @param {object} providerPayload
   * @param {object} [ctx={}]
   * @returns {object} Canonical message.received domain event
   */
  function toInboundEvent(providerPayload = {}, ctx = {}) {
    if (!providerPayload || typeof providerPayload !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'providerPayload must be an object');
    }

    const tenantId = ctx.tenantId || providerPayload.tenantId || 'default';
    const conversationId = ctx.conversationId || providerPayload.conversationId || null;
    const sessionId = ctx.sessionId || providerPayload.sessionId || null;
    const from = providerPayload.from || providerPayload.From || '';
    const to = providerPayload.to || providerPayload.To || '';
    const body = sanitizeBody(
      providerPayload.body !== undefined ? providerPayload.body : providerPayload.Body
    );
    const messageSid = providerPayload.messageSid || providerPayload.MessageSid || null;
    const nowIso = new Date().toISOString();

    return {
      schema_version: 1,
      event_id: nextId('evt'),
      type: 'message.received',
      channel: 'SMS',
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: sessionId,
      actor: { kind: 'USER', id: from },
      occurred_at: providerPayload.occurred_at || nowIso,
      recorded_at: nowIso,
      payload: {
        message_id: nextId('msg'),
        body,
        from,
        to,
        provider_message_ref: messageSid
      }
    };
  }

  /**
   * Delivers an outbound event through the injected SMS sender.
   *
   * @param {string} tenantId
   * @param {object} outboundEvent
   * @param {object} [session={}]
   * @returns {Promise<object>} Delivery receipt
   */
  async function deliver(tenantId, outboundEvent = {}, session = {}) {
    if (!sender || typeof sender.send !== 'function') {
      throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'SMS deliver requires sender with send()');
    }
    const payload = outboundEvent.payload || outboundEvent;
    const to = payload.to || session.customerNumber || session.from || outboundEvent.to;
    const from = payload.from || session.tenantNumber || session.to || outboundEvent.from;
    const body = payload.body || payload.text || '';

    const sendReceipt = await sender.send(tenantId, {
      to,
      from,
      body,
      purpose: payload.purpose || outboundEvent.purpose || 'TRANSACTIONAL',
      conversationId: session.conversationId || outboundEvent.conversation_id,
      sessionId: session.sessionId || outboundEvent.session_id,
      idempotencyKey: outboundEvent.idempotency_key || `deliv_${outboundEvent.event_id || Date.now()}`
    });

    return { provider_message_ref: sendReceipt?.provider_message_ref || sendReceipt?.sid || 'sent' };
  }

  /**
   * Buffers and, once complete, reassembles a multi-part ("interrupted") SMS burst.
   *
   * @param {string} key - Thread key
   * @param {string} body - Raw sanitized body, possibly containing a segment marker
   * @returns {{ complete: boolean, body: string, awaiting: number }}
   */
  function reassembleSegment(key, body) {
    const match = body.match(SEGMENT_MARKER);
    if (!match) {
      return { complete: true, body, awaiting: 0 };
    }
    const index = parseInt(match[1], 10);
    const total = parseInt(match[2], 10);
    const stripped = body.replace(SEGMENT_MARKER, '').trim();

    if (!segmentBuffers.has(key)) {
      segmentBuffers.set(key, new Map());
    }
    const buffer = segmentBuffers.get(key);
    buffer.set(index, stripped);

    if (buffer.size < total) {
      return { complete: false, body: '', awaiting: total - buffer.size };
    }

    const parts = [];
    for (let i = 1; i <= total; i++) {
      parts.push(buffer.get(i) || '');
    }
    segmentBuffers.delete(key);
    return { complete: true, body: parts.join(' ').trim(), awaiting: 0 };
  }

  /**
   * Processes an incoming SMS through keyword handling, segment reassembly, locale
   * detection, objection/correction classification, threading, orchestrator turn, and
   * delivery.
   *
   * @param {string} tenantId
   * @param {object} inbound
   * @returns {Promise<object>} Processing outcome summary
   */
  async function onInbound(tenantId, inbound) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
    }
    if (!inbound || typeof inbound !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'onInbound requires an inbound payload object');
    }

    const from = inbound.from || inbound.From || '';
    const to = inbound.to || inbound.To || '';
    const rawBody = inbound.body !== undefined ? inbound.body : inbound.Body;
    const sanitized = sanitizeBody(rawBody);
    const key = threadKey(from, to);

    // =========================================================================
    // STEP 1: Multi-Part / "Interrupted Speech" Reassembly
    // =========================================================================
    const assembly = reassembleSegment(key, sanitized);
    if (!assembly.complete) {
      return {
        handled: true,
        buffered: true,
        awaiting: assembly.awaiting,
        outbound: []
      };
    }
    const body = assembly.body;

    // =========================================================================
    // STEP 2: Keyword Classification (exact whole-message match, never substring)
    // =========================================================================
    const keywordClass = classifyKeyword(body);

    if (keywordClass === KEYWORD_CLASSES.STOP) {
      if (consent && typeof consent.recordOptOut === 'function') {
        await consent.recordOptOut(tenantId, from);
      }
      return { handled: true, keyword: 'STOP', outbound: [] };
    }

    const { locale, mixed } = detectLocale(body);

    if (keywordClass === KEYWORD_CLASSES.HELP) {
      let outbound = [];
      if (sender && typeof sender.send === 'function') {
        const helpBody = locale === 'es'
          ? 'Ayuda: responda STOP para cancelar, PARA cancelar suscripcion.'
          : 'Help: reply STOP to unsubscribe.';
        const receipt = await sender.send(tenantId, { to: from, from: to, body: helpBody, purpose: 'TRANSACTIONAL' });
        outbound = [receipt];
      }
      return { handled: true, keyword: 'HELP', locale, outbound };
    }

    if (keywordClass === KEYWORD_CLASSES.START) {
      if (consent && typeof consent.recordOptIn === 'function') {
        await consent.recordOptIn(tenantId, from);
      }
      return { handled: true, keyword: 'START', locale, outbound: [] };
    }

    // =========================================================================
    // STEP 3: Threading Resolution
    // =========================================================================
    let thread = null;
    if (threading && typeof threading.resolveThread === 'function') {
      thread = await threading.resolveThread(tenantId, { from, to });
    }
    const customer = thread?.customer || null;
    const conversation = thread?.conversation || null;
    const session = thread?.session || null;
    const conversationId = conversation?.id || `conv_${key}`;
    const sessionId = session?.id || `sess_${key}`;

    const existingCtx = conversationContexts.get(conversationId) || {};
    const correction = detectDigitCorrection(body);
    const objection = detectPriceObjection(body);

    const ctx = {
      ...existingCtx,
      from,
      to,
      customerNumber: correction.isCorrection ? correction.correctedPhone : (existingCtx.customerNumber || from),
      tenantNumber: to,
      sessionId,
      conversation,
      customer,
      session
    };
    conversationContexts.set(conversationId, ctx);

    // =========================================================================
    // STEP 4: Human Takeover Gate (OMNI-SMS-022)
    // =========================================================================
    const isPaused = pausedConversations.has(conversationId)
      || conversation?.ai_paused === true
      || conversation?.status === THREAD_STATUS.HUMAN_CONTROLLED;

    if (isPaused) {
      if (!enqueuedConversations.has(conversationId)) {
        enqueuedConversations.add(conversationId);
        if (handoffQueue && typeof handoffQueue.enqueue === 'function') {
          await handoffQueue.enqueue({
            tenantId, conversationId, type: 'HANDOFF', channel: 'SMS', from, to, body
          });
        }
      }
      return { handled: true, paused: true, ai_paused: true, locale, outbound: [] };
    }

    // =========================================================================
    // STEP 5: Orchestrator Turn
    // =========================================================================
    let orchestratorResult = null;
    if (orchestrator && typeof orchestrator.handleInbound === 'function') {
      orchestratorResult = await orchestrator.handleInbound({
        tenantId,
        conversationId,
        sessionId,
        customer,
        conversation,
        session,
        body,
        locale,
        mixedLocale: mixed,
        objection: objection.isObjection,
        objectionPhrase: objection.phrase,
        correctedPhone: correction.isCorrection ? correction.correctedPhone : null
      });
    }

    // =========================================================================
    // STEP 6: Outbound Delivery
    // =========================================================================
    const outboundReceipts = [];
    const outboundList = Array.isArray(orchestratorResult?.outbound) ? orchestratorResult.outbound : [];
    if (sender && typeof sender.send === 'function') {
      for (const outItem of outboundList) {
        const outPayload = outItem.payload || outItem;
        const receipt = await sender.send(tenantId, {
          to: outPayload.to || from,
          from: outPayload.from || to,
          body: outPayload.body || outPayload.text || '',
          purpose: outPayload.purpose || 'TRANSACTIONAL',
          conversationId,
          sessionId
        });
        outboundReceipts.push(receipt);
      }
    }

    return {
      handled: true,
      locale,
      mixedLocale: mixed,
      objection: objection.isObjection,
      correctedPhone: correction.isCorrection ? correction.correctedPhone : null,
      conversationId,
      outbound: outboundReceipts
    };
  }

  /**
   * Assumes human control of an SMS conversation thread (OMNI-SMS-022).
   *
   * @param {string} conversationId
   * @returns {{ ok: boolean, conversationId: string, ai_paused: boolean }}
   */
  function takeover(conversationId) {
    if (!conversationId || typeof conversationId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId must be a non-empty string');
    }
    pausedConversations.add(conversationId);
    return { ok: true, conversationId, ai_paused: true };
  }

  /**
   * Releases human control and resumes autonomous AI turn processing (OMNI-SMS-022).
   *
   * @param {string} conversationId
   * @returns {{ ok: boolean, conversationId: string, ai_paused: boolean }}
   */
  function release(conversationId) {
    if (!conversationId || typeof conversationId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId must be a non-empty string');
    }
    pausedConversations.delete(conversationId);
    enqueuedConversations.delete(conversationId);
    return { ok: true, conversationId, ai_paused: false };
  }

  const adapter = {
    channel: 'SMS',
    toInboundEvent,
    deliver,
    onInbound,
    handleInbound: onInbound,
    takeover,
    release,
    isPaused: (convId) => pausedConversations.has(convId)
  };

  assertChannelAdapter(adapter);
  return adapter;
}

module.exports = {
  createSmsAdapter,
  assertChannelAdapter,
  sanitizeBody,
  classifyKeyword,
  detectLocale,
  detectPriceObjection,
  detectDigitCorrection,
  SUPPORTED_CHANNELS,
  THREAD_STATUS,
  KEYWORD_CLASSES
};
