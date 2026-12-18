'use strict';

const { HandoffQueue } = require('../../handoff/queue');
const { route, evaluateBusinessHours, findNextOpen, getZonedParts } = require('../../handoff/routing');
const {
  CALLBACK_STRINGS,
  captureCallback,
  shouldCapture,
  isValidNumber,
  formatLocal
} = require('../../handoff/callback_capture');
const { systemClock } = require('../../contracts/clock');

const DEFAULT_ESTIMATED_WAIT_PER_PERSON_MINUTES = 2;

const CHAT_TRANSFER_STRINGS = Object.freeze({
  en: Object.freeze({
    QUEUE_STATUS: 'You are number {position} in line. Estimated wait time: {wait_minutes} minute(s). An agent will be with you shortly.',
    QUEUE_POSITION_ONLY: 'You are number {position} in line. An agent will be with you shortly.',
    CLOSED_NOTICE: 'We are currently closed.',
    NEXT_OPEN_NOTICE: 'Our next open time is {next_open}.',
    CALLBACK_SMS_OFFER: 'Our next open time is {next_open}. Would you like us to call or text you back when we open? Please provide your phone number.',
    ASK_CHANNEL: 'Would you prefer a phone call or a text message (SMS)?',
    INVALID_PHONE: 'Please provide a valid phone number with area code for follow-up.',
    CALLBACK_CAPTURED: 'Thanks — I have your callback number {number} and preferred time {preferred_time}. A teammate will call you back during the next business hours.',
    SMS_CAPTURED: 'Thanks — I have your phone number {number}. A teammate will text you back during the next business hours.',
  }),
  es: Object.freeze({
    QUEUE_STATUS: 'Usted es el número {position} en la fila. Tiempo estimado de espera: {wait_minutes} minuto(s). Un agente le atenderá en breve.',
    QUEUE_POSITION_ONLY: 'Usted es el número {position} en la fila. Un agente le atenderá en breve.',
    CLOSED_NOTICE: 'Actualmente estamos cerrados.',
    NEXT_OPEN_NOTICE: 'Nuestro próximo horario de atención es {next_open}.',
    CALLBACK_SMS_OFFER: 'Nuestro próximo horario de atención es {next_open}. ¿Desea que le devolvamos la llamada o le enviemos un SMS cuando abramos? Por favor proporcione su número de teléfono.',
    ASK_CHANNEL: '¿Prefiere una llamada telefónica o un mensaje de texto (SMS)?',
    INVALID_PHONE: 'Por favor proporcione un número de teléfono válido con código de área para el seguimiento.',
    CALLBACK_CAPTURED: 'Gracias — tengo su número de devolución de llamada {number} y la hora preferida {preferred_time}. Un compañero le devolverá la llamada durante el próximo horario de atención.',
    SMS_CAPTURED: 'Gracias — tengo su número de teléfono {number}. Un compañero le enviará un mensaje de texto durante el próximo horario de atención.',
  })
});

// ============================================================================
// PASS 4: ADVERSARIAL PERSONA & MULTI-TURN STRESS SIMULATION (Mirofish)
// ============================================================================

/**
 * Speech repair trigger patterns for self-corrections mid-sentence.
 */
const SPEECH_REPAIR_TRIGGERS = [
  /\bno\s+wait\b/i,
  /\bwait\s+no\b/i,
  /\bscratch\s+that\b/i,
  /\bactually\b/i,
  /\bi\s+mean\b/i,
  /(?<![a-zA-Z-])correction:?\b/i,
  /\bsorry\s+no\b/i,
  /\bno,\s*wait\b/i,
  /\bwait,\s*sorry\b/i
];

/**
 * Resolves interrupted speech and mid-sentence self-corrections.
 * When a caller asserts a fact and then self-corrects ("it was green, no wait, it was red"),
 * extracts the active/final assertion and records the correction metadata.
 *
 * @param {string} text
 * @returns {{ raw: string, repaired: string, hasCorrection: boolean, trigger: string | null }}
 */
function resolveInterruptedSpeech(text) {
  if (typeof text !== 'string') {
    return Object.freeze({ raw: '', repaired: '', hasCorrection: false, trigger: null });
  }

  let matchedTrigger = null;
  let splitIndex = -1;

  for (const trigger of SPEECH_REPAIR_TRIGGERS) {
    const match = text.match(trigger);
    if (match && match.index !== undefined) {
      if (splitIndex === -1 || match.index > splitIndex) {
        splitIndex = match.index;
        matchedTrigger = match[0];
      }
    }
  }

  if (splitIndex === -1 || !matchedTrigger) {
    return Object.freeze({
      raw: text,
      repaired: text.trim(),
      hasCorrection: false,
      trigger: null
    });
  }

  const afterTrigger = text.substring(splitIndex + matchedTrigger.length).trim();
  const cleanedAfter = afterTrigger.replace(/^[,;:\-\s]+/, '');

  return Object.freeze({
    raw: text,
    repaired: cleanedAfter.length > 0 ? cleanedAfter : text.trim(),
    hasCorrection: true,
    trigger: matchedTrigger
  });
}

/**
 * Regex for standard phone numbers (US formats) and policy identifiers.
 */
const PHONE_PATTERN = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
const POLICY_PATTERN = /\b[A-Z]{2,4}[-\s]?\d{4,10}\b/g;

/**
 * Resolves mid-sentence digit corrections on phone numbers, policy IDs, or sequences.
 * For example: "It's 469-555-1234, no wait, sorry, it's 469-555-9988".
 *
 * @param {string} text
 * @returns {{ hasCorrection: boolean, original: string | null, corrected: string | null, activePhone: string | null, activePolicyNumber: string | null, numbersFound: string[] }}
 */
function resolveDigitCorrections(text) {
  if (typeof text !== 'string') {
    return Object.freeze({
      hasCorrection: false,
      original: null,
      corrected: null,
      activePhone: null,
      activePolicyNumber: null,
      numbersFound: []
    });
  }

  const phones = Array.from(text.matchAll(PHONE_PATTERN)).map(m => m[0]);
  const policies = Array.from(text.matchAll(POLICY_PATTERN)).map(m => m[0]);

  const hasRepairMarker = SPEECH_REPAIR_TRIGGERS.some(trigger => trigger.test(text));

  let activePhone = null;
  let activePolicy = null;
  let original = null;
  let corrected = null;

  if (phones.length >= 2 && hasRepairMarker) {
    original = phones[0];
    corrected = phones[phones.length - 1];
    activePhone = corrected;
  } else if (phones.length > 0) {
    activePhone = phones[phones.length - 1];
  }

  if (policies.length >= 2 && hasRepairMarker) {
    original = policies[0];
    corrected = policies[policies.length - 1];
    activePolicy = corrected;
  } else if (policies.length > 0) {
    activePolicy = policies[policies.length - 1];
  }

  return Object.freeze({
    hasCorrection: (phones.length >= 2 || policies.length >= 2) && hasRepairMarker,
    original,
    corrected,
    activePhone,
    activePolicyNumber: activePolicy,
    numbersFound: Object.freeze([...phones, ...policies])
  });
}

/**
 * Spanish keywords commonly found in claims, legal, SMB trades, and customer service.
 */
const SPANISH_MARKERS = new Set([
  'choque', 'accidente', 'poliza', 'póliza', 'seguro', 'aseguradora',
  'carro', 'auto', 'camion', 'camión', 'gracias', 'hola', 'buenos', 'dias', 'tardes',
  'por', 'favor', 'si', 'sí', 'ayuda', 'abogado', 'lesion', 'lesión', 'herido',
  'hospital', 'taller', 'reparacion', 'reparación', 'dinero', 'cuanto', 'cuánto',
  'precio', 'costo', 'cobertura', 'reclamo', 'siniestro', 'que', 'qué', 'como', 'cómo',
  'donde', 'dónde', 'estoy', 'estaba', 'urgente', 'aseguranza', 'cita', 'hablar', 'persona',
  'humano', 'operador', 'representante'
]);

const ENGLISH_COMMON_MARKERS = new Set([
  'accident', 'crash', 'policy', 'insurance', 'coverage', 'claim',
  'car', 'truck', 'damage', 'help', 'lawyer', 'injury', 'hospital',
  'repair', 'cost', 'price', 'please', 'thank', 'thanks', 'hello',
  'what', 'when', 'where', 'urgent', 'appointment', 'need', 'i', 'the',
  'human', 'agent', 'speak', 'person', 'operator', 'representative'
]);

/**
 * Detects English / Spanish code-switching in adversarial or bilingual customer turns.
 *
 * @param {string} text
 * @returns {{ language: 'en' | 'es' | 'code-switch', isCodeSwitch: boolean, spanishTokenCount: number, englishTokenCount: number, suggestedLocale: 'en-US' | 'es-US', detectedMarkers: string[] }}
 */
function detectCodeSwitching(text) {
  if (typeof text !== 'string') {
    return Object.freeze({
      language: 'en',
      isCodeSwitch: false,
      spanishTokenCount: 0,
      englishTokenCount: 0,
      suggestedLocale: 'en-US',
      detectedMarkers: []
    });
  }

  const tokens = text.toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let esCount = 0;
  let enCount = 0;
  const detectedMarkers = [];

  for (const tok of tokens) {
    if (SPANISH_MARKERS.has(tok)) {
      esCount++;
      detectedMarkers.push(tok);
    } else if (ENGLISH_COMMON_MARKERS.has(tok)) {
      enCount++;
    }
  }

  const isCodeSwitch = esCount > 0 && enCount > 0;
  let language = 'en';
  if (isCodeSwitch) {
    language = 'code-switch';
  } else if (esCount > 0 && enCount === 0) {
    language = 'es';
  }

  const suggestedLocale = (esCount >= enCount && esCount > 0) ? 'es-US' : 'en-US';

  return Object.freeze({
    language,
    isCodeSwitch,
    spanishTokenCount: esCount,
    englishTokenCount: enCount,
    suggestedLocale,
    detectedMarkers: Object.freeze(Array.from(new Set(detectedMarkers)))
  });
}

/**
 * ASR noise markers indicating noisy roadside audio, sirens, cross-talk, or speech degradations.
 */
const ROADSIDE_NOISE_TAGS = [
  /\[(?:noise|horn|traffic|inaudible|crosstalk|siren|static|background noise|unclear|screech|applause|laughter|music|cough)\]/gi,
  /\((?:noise|horn|traffic|inaudible|crosstalk|siren|static|background noise|unclear|screech)\)/gi,
  /\b(?:\[beep\]|\(beep\)|\[hum\]|\(hum\))\b/gi
];

/**
 * Filler words common in high-stress roadside calls or hesitant buyer personas.
 */
const FILLER_PATTERN = /\b(?:um|uh|er|ah)\b/gi;

/**
 * Cleans noisy roadside audio transcripts and ASR artifacts.
 *
 * @param {string} text
 * @returns {{ cleaned: string, noiseMarkersFound: string[], snrEstimate: 'clean' | 'moderate_noise' | 'severe_noise', removedFillers: string[] }}
 */
function cleanRoadsideNoise(text) {
  if (typeof text !== 'string') {
    return Object.freeze({
      cleaned: '',
      noiseMarkersFound: [],
      snrEstimate: 'clean',
      removedFillers: []
    });
  }

  const noiseMarkersFound = [];
  let cleaned = text;

  for (const tag of ROADSIDE_NOISE_TAGS) {
    const matches = cleaned.match(tag);
    if (matches) {
      for (const m of matches) noiseMarkersFound.push(m);
      cleaned = cleaned.replace(tag, ' ');
    }
  }

  const removedFillers = [];
  const fillerMatches = cleaned.match(FILLER_PATTERN);
  if (fillerMatches) {
    for (const f of fillerMatches) removedFillers.push(f);
    cleaned = cleaned.replace(FILLER_PATTERN, ' ');
  }

  // Remove stuttering repetitions like "I-I-I was" -> "I was" and prefixes like "s-s-stopped" -> "stopped"
  cleaned = cleaned.replace(/\b([a-zA-Z]+)(?:-\1)+\b/gi, '$1');
  cleaned = cleaned.replace(/\b(?:([a-zA-Z])-)+(?=[a-zA-Z])/gi, '');

  // Normalize excessive spaces and punctuation spacing
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  let snrEstimate = 'clean';
  if (noiseMarkersFound.length >= 3 || (text.length > 0 && (noiseMarkersFound.length + removedFillers.length) >= 4)) {
    snrEstimate = 'severe_noise';
  } else if (noiseMarkersFound.length > 0 || removedFillers.length > 0) {
    snrEstimate = 'moderate_noise';
  }

  return Object.freeze({
    cleaned,
    noiseMarkersFound: Object.freeze(noiseMarkersFound),
    snrEstimate,
    removedFillers: Object.freeze(removedFillers)
  });
}

/**
 * SMB buyer price objection categories and regex patterns.
 */
const PRICE_OBJECTION_PATTERNS = {
  too_expensive: /\b(?:too\s+expensive|cost(?:s)?\s+too\s+much|cannot\s+afford|can't\s+afford|out\s+of\s+(?:my|our)\s+budget|over\s+budget|steep|way\s+too\s+high|pricey)\b/i,
  discount_request: /\b(?:discount|cheaper|lower\s+(?:rate|price|cost)|deal|coupon|promo|special\s+pricing|best\s+(?:price|offer))\b/i,
  competitor_comparison: /\b(?:competitor|other\s+company|state\s+farm|geico|progressive|allstate|another\s+provider|cheaper\s+somewhere\s+else)\b/i,
  roi_justification: /\b(?:roi|return\s+on\s+investment|worth\s+(?:the|it)|value\s+proposition|justify\s+the\s+cost)\b/i,
  authority_delay: /\b(?:talk\s+to\s+my\s+partner|speak\s+with\s+(?:my\s+)?wife|ask\s+(?:my\s+)?boss|need\s+approval|think\s+about\s+it|not\s+ready\s+right\s+now)\b/i,
  cancellation_threat: /\b(?:cancel|terminate|walk\s+away|switch\s+providers|take\s+my\s+business\s+elsewhere)\b/i
};

/**
 * Detects and classifies SMB buyer price objections and negotiation friction.
 *
 * @param {string} text
 * @returns {{ hasObjection: boolean, objectionTypes: string[], sentiment: 'hostile' | 'hesitant' | 'neutral' | 'receptive', recommendedPivot: string }}
 */
function classifyBuyerObjection(text) {
  if (typeof text !== 'string') {
    return Object.freeze({
      hasObjection: false,
      objectionTypes: [],
      sentiment: 'neutral',
      recommendedPivot: 'standard_assistance'
    });
  }

  const objectionTypes = [];
  for (const [type, pattern] of Object.entries(PRICE_OBJECTION_PATTERNS)) {
    if (pattern.test(text)) {
      objectionTypes.push(type);
    }
  }

  const hasObjection = objectionTypes.length > 0;
  let sentiment = 'neutral';
  let recommendedPivot = 'standard_assistance';

  if (objectionTypes.includes('cancellation_threat') || objectionTypes.includes('too_expensive')) {
    sentiment = 'hostile';
    recommendedPivot = 'value_retention_and_payment_tiers';
  } else if (objectionTypes.includes('discount_request') || objectionTypes.includes('competitor_comparison')) {
    sentiment = 'hesitant';
    recommendedPivot = 'differentiator_breakdown_and_custom_quote';
  } else if (objectionTypes.includes('authority_delay') || objectionTypes.includes('roi_justification')) {
    sentiment = 'hesitant';
    recommendedPivot = 'one_pager_executive_summary_and_case_study';
  }

  return Object.freeze({
    hasObjection,
    objectionTypes: Object.freeze(objectionTypes),
    sentiment,
    recommendedPivot
  });
}

/**
 * High-level multi-turn sanitizer and validator for transfer queue requests across adversarial dimensions.
 *
 * @param {object} payload
 * @returns {object}
 */
function sanitizeAndValidateTransferTurn(payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return Object.freeze({
      valid: false,
      error: 'invalid_payload',
      message: 'Payload must be an object.'
    });
  }

  const rawMessage = typeof payload.message === 'string'
    ? payload.message
    : (typeof payload.reasonCode === 'string' ? payload.reasonCode : '');

  // 1. Scrub acoustic noise and ASR tags
  const noiseScrub = cleanRoadsideNoise(rawMessage);

  // 2. Resolve speech repairs and self-corrections
  const speechRepair = resolveInterruptedSpeech(noiseScrub.cleaned);

  // 3. Resolve digit and ID corrections
  const digitCorrections = resolveDigitCorrections(noiseScrub.cleaned);

  // 4. Detect English/Spanish code-switching
  const languageAnalysis = detectCodeSwitching(noiseScrub.cleaned || rawMessage);

  // 5. Detect SMB price objections & customer friction
  const buyerObjection = classifyBuyerObjection(noiseScrub.cleaned || rawMessage);

  const isAdversarialPersona = speechRepair.hasCorrection ||
    digitCorrections.hasCorrection ||
    languageAnalysis.isCodeSwitch ||
    noiseScrub.snrEstimate !== 'clean' ||
    buyerObjection.hasObjection;

  return Object.freeze({
    valid: true,
    rawMessage,
    sanitizedMessage: speechRepair.repaired,
    noiseScrub,
    speechRepair,
    digitCorrections,
    languageAnalysis,
    buyerObjection,
    isAdversarialPersona
  });
}

/**
 * Format a Date or ISO timestamp into a localized YYYY-MM-DD HH:MM string using tenant timezone.
 *
 * @param {Date|string} nextOpenAt
 * @param {string} [timeZone='UTC']
 * @returns {string}
 */
function formatNextOpen(nextOpenAt, timeZone = 'UTC') {
  if (!nextOpenAt) return '';
  const date = nextOpenAt instanceof Date ? nextOpenAt : new Date(nextOpenAt);
  if (Number.isNaN(date.getTime())) return String(nextOpenAt);

  const parts = getZonedParts(date, timeZone);
  const pad2 = (n) => String(n).padStart(2, '0');
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/**
 * Evaluates a chat handoff request against tenant routing hours and transfer queue.
 * Hardened with Pass 4 Adversarial Persona & Multi-Turn Stress defenses.
 *
 * - OPEN hours: Enqueues visitor into HandoffQueue and reports 1-based queue_position and estimated wait.
 * - CLOSED hours: Evaluates next open window from tenant business_hours, states next open time,
 *   and triggers callback / SMS follow-up capture in HND-008 format.
 *
 * @param {object} params - Request parameters
 * @param {object} [params.tenant] - Tenant config (timezone, business_hours, transfer_number, etc.)
 * @param {string} [params.tenantId] - Fallback tenant id
 * @param {string} params.conversationId - Conversation ID
 * @param {string} [params.reasonCode='HUMAN_REQUEST'] - Reason for handoff
 * @param {number} [params.priority=0] - Queue priority
 * @param {string} [params.packageId] - Handoff package ID
 * @param {string} [params.channel='CHAT'] - Channel name
 * @param {string} [params.locale='en'] - 'en' or 'es'
 * @param {object} [params.callback] - Optional callback details { number, preferred_time, channel }
 * @param {Date} [params.now] - Explicit Date instant
 * @param {object} [deps={}] - Injected dependencies
 * @param {HandoffQueue} [deps.handoffQueue] - Handoff queue instance
 * @param {object} [deps.clock] - Clock with now() and iso()
 * @param {number} [deps.estimatedWaitPerPersonMinutes=2] - Wait per position
 * @param {object} [deps.repos] - Repositories for persistence
 * @param {Function} [deps.createTask] - Follow-up task creator
 * @param {Function} [deps.captureCallback] - Callback capture handler
 * @returns {Promise<object>} Evaluation result
 */
async function evaluateChatHandoff(params = {}, deps = {}) {
  const tenant = params.tenant || deps.tenant || {};
  const tenantId = String(
    tenant.tenant_id != null
      ? tenant.tenant_id
      : (tenant.tenantId != null ? tenant.tenantId : (params.tenantId || deps.tenantId || 'ten_default'))
  );
  const tenantWithId = { ...tenant, tenant_id: tenantId, tenantId };

  const conversationId = params.conversationId || params.conversation_id;
  if (!conversationId) {
    throw new TypeError('conversationId is required');
  }

  let reasonCode = params.reasonCode || params.reason_code || 'HUMAN_REQUEST';
  let priority = params.priority !== undefined ? params.priority : 0;
  const packageId = params.packageId || params.handoffId || null;
  const channel = params.channel || 'CHAT';

  // Pass 4 Adversarial Hardening: detect code-switching in reason/message if locale not explicitly set
  let locale = String(params.locale || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const textForAnalysis = `${reasonCode} ${params.message || ''} ${params.notes || ''}`.trim();
  const langAnalysis = detectCodeSwitching(textForAnalysis);
  if (!params.locale && langAnalysis.suggestedLocale === 'es-US') {
    locale = 'es';
  }

  // Pass 4 Adversarial Hardening: classify buyer price objections and escalate priority for churn risks
  const buyerObjection = classifyBuyerObjection(textForAnalysis);
  if (buyerObjection.hasObjection) {
    if (buyerObjection.sentiment === 'hostile') {
      priority = Math.max(priority, 10); // Priority boost for cancellation/steep cost objections
    } else if (buyerObjection.sentiment === 'hesitant') {
      priority = Math.max(priority, 5);
    }
  }

  const clock = deps.clock || params.clock || systemClock;
  const now = params.now instanceof Date
    ? params.now
    : (typeof clock.now === 'function' ? clock.now() : new Date());

  const handoffQueue = deps.handoffQueue || params.handoffQueue || (deps.queue ? deps.queue : null);
  const waitPerPersonMinutes = typeof deps.estimatedWaitPerPersonMinutes === 'number'
    ? deps.estimatedWaitPerPersonMinutes
    : DEFAULT_ESTIMATED_WAIT_PER_PERSON_MINUTES;

  // 1. Evaluate routing and business hours using tenant schedule and timezone
  const routingResult = route(tenantWithId, {
    reason_code: reasonCode,
    channel,
    now
  });

  const tenantTimeZone = tenantWithId.timezone || 'UTC';

  // ------------------------------------------------------------------
  // 2. OPEN HOURS: Enqueue and report queue position & wait
  // ------------------------------------------------------------------
  if (routingResult.open) {
    let queueItem = null;
    let queuePosition = 1;

    if (handoffQueue && typeof handoffQueue.enqueue === 'function') {
      queueItem = handoffQueue.enqueue(
        { tenantId },
        {
          conversationId: String(conversationId),
          type: 'HANDOFF',
          priority,
          packageId,
          buyerObjection: buyerObjection.hasObjection ? buyerObjection : undefined
        }
      );

      if (typeof handoffQueue.position === 'function') {
        const queriedPos = handoffQueue.position({ tenantId }, conversationId);
        if (queriedPos > 0) {
          queuePosition = queriedPos;
        }
      }
    }

    const estimatedWaitMinutes = queuePosition * waitPerPersonMinutes;
    const strings = CHAT_TRANSFER_STRINGS[locale] || CHAT_TRANSFER_STRINGS.en;
    const message = strings.QUEUE_STATUS
      .replace('{position}', String(queuePosition))
      .replace('{wait_minutes}', String(estimatedWaitMinutes));

    return Object.freeze({
      open: true,
      status: 'QUEUED',
      queue_position: queuePosition,
      estimated_wait_minutes: estimatedWaitMinutes,
      queue_item: queueItem,
      message,
      routing: routingResult,
      action: 'TRANSFER_ENQUEUED',
      buyer_objection: buyerObjection,
      language_analysis: langAnalysis
    });
  }

  // ------------------------------------------------------------------
  // 3. CLOSED HOURS: Trigger callback/SMS follow-up and state next open time
  // ------------------------------------------------------------------
  const nextOpenAtIso = routingResult.next_open_at;
  const nextOpenFormatted = formatNextOpen(nextOpenAtIso, tenantTimeZone);
  const cbStrings = CALLBACK_STRINGS[locale] || CALLBACK_STRINGS.en;
  const nextOpenNotice = cbStrings.NEXT_OPEN.replace(
    '{next_open}',
    nextOpenFormatted || nextOpenAtIso || 'the next scheduled business day'
  );

  const callbackInput = params.callback || params.callbackDetails || null;
  let callbackCaptureResult = null;
  let message = '';
  let action = 'CALLBACK_OFFERED';

  if (callbackInput && typeof callbackInput === 'object') {
    let rawNumber = callbackInput.number || callbackInput.phone || '';
    const followUpChannel = String(callbackInput.channel || 'VOICE').toUpperCase();
    const isSms = followUpChannel === 'SMS';

    // Pass 4 Adversarial Hardening: Resolve acoustic noise, interrupted speech & digit corrections in callback phone
    const noiseCleanedPhone = cleanRoadsideNoise(String(rawNumber));
    const digitResolution = resolveDigitCorrections(noiseCleanedPhone.cleaned);
    if (digitResolution.activePhone) {
      rawNumber = digitResolution.activePhone;
    }

    // Resolve interrupted speech in preferred time
    let preferredTimeStr = callbackInput.preferred_time || callbackInput.preferredTime || nextOpenFormatted;
    if (typeof preferredTimeStr === 'string') {
      const speechTime = resolveInterruptedSpeech(preferredTimeStr);
      preferredTimeStr = speechTime.repaired;
    }

    if (isValidNumber(rawNumber)) {
      const captureFn = deps.captureCallback || captureCallback;

      callbackCaptureResult = await captureFn({
        repos: deps.repos,
        tenantId,
        handoffId: packageId || `hnd_${conversationId}`,
        routing: routingResult,
        locale,
        number: rawNumber,
        preferredTime: preferredTimeStr,
        createTask: deps.createTask,
        now
      });

      if (callbackCaptureResult && callbackCaptureResult.say) {
        message = callbackCaptureResult.say;
      } else {
        const trStrings = CHAT_TRANSFER_STRINGS[locale] || CHAT_TRANSFER_STRINGS.en;
        const template = isSms ? trStrings.SMS_CAPTURED : trStrings.CALLBACK_CAPTURED;
        message = template
          .replace('{number}', rawNumber)
          .replace('{preferred_time}', nextOpenFormatted || 'business hours');
      }

      action = callbackCaptureResult && callbackCaptureResult.captured ? 'CALLBACK_CAPTURED' : 'CALLBACK_OFFERED';
    } else {
      const trStrings = CHAT_TRANSFER_STRINGS[locale] || CHAT_TRANSFER_STRINGS.en;
      message = `${nextOpenNotice} ${trStrings.INVALID_PHONE}`;
      action = 'INVALID_PHONE';
    }
  } else {
    // Offer callback or SMS follow-up capture in HND-008 format
    message = `${nextOpenNotice} ${cbStrings.ASK_NUMBER}`;
  }

  return Object.freeze({
    open: false,
    status: 'CLOSED',
    next_open_at: nextOpenAtIso,
    next_open_formatted: nextOpenFormatted,
    queue_position: null,
    estimated_wait_minutes: null,
    callback_offered: true,
    callback_capture: callbackCaptureResult,
    message,
    routing: routingResult,
    action,
    buyer_objection: buyerObjection,
    language_analysis: langAnalysis
  });
}

/**
 * ChatTransferQueue service managing handoff queues and business hours rules for chat channels.
 */
class ChatTransferQueue {
  /**
   * @param {object} [deps={}]
   * @param {HandoffQueue} [deps.handoffQueue] - Shared handoff queue instance
   * @param {object} [deps.tenant] - Tenant configuration
   * @param {object} [deps.clock] - Clock instance
   * @param {object} [deps.repos] - Persistence repos
   * @param {Function} [deps.createTask] - Follow-up task creator
   * @param {number} [deps.estimatedWaitPerPersonMinutes=2] - Wait per queue position
   */
  constructor(deps = {}) {
    this.handoffQueue = deps.handoffQueue || new HandoffQueue({
      clock: deps.clock ? () => deps.clock.iso() : undefined
    });
    this.tenant = deps.tenant || null;
    this.clock = deps.clock || systemClock;
    this.deps = deps;
    this.estimatedWaitPerPersonMinutes = typeof deps.estimatedWaitPerPersonMinutes === 'number'
      ? deps.estimatedWaitPerPersonMinutes
      : DEFAULT_ESTIMATED_WAIT_PER_PERSON_MINUTES;
  }

  /**
   * Evaluates a handoff request and enqueues (if open) or captures callback (if closed).
   *
   * @param {object} params
   * @returns {Promise<object>}
   */
  async evaluateHandoff(params = {}) {
    return evaluateChatHandoff(
      { tenant: this.tenant, ...params },
      {
        ...this.deps,
        handoffQueue: this.handoffQueue,
        clock: this.clock,
        estimatedWaitPerPersonMinutes: this.estimatedWaitPerPersonMinutes
      }
    );
  }

  /**
   * Checks 1-based queue position for a conversation in the handoff queue.
   *
   * @param {object|string} tenantCtx
   * @param {string} conversationId
   * @returns {number} 1-based position, or -1 if not waiting
   */
  getQueuePosition(tenantCtx, conversationId) {
    const ctx = typeof tenantCtx === 'string' ? { tenantId: tenantCtx } : tenantCtx;
    return this.handoffQueue.position(ctx, conversationId);
  }

  /**
   * Determines whether AI should be paused for a conversation due to waiting or active takeover.
   *
   * @param {string} tenantId
   * @param {string} conversationId
   * @returns {boolean}
   */
  isPaused(tenantId, conversationId) {
    const ctx = { tenantId };
    const pos = this.handoffQueue.position(ctx, conversationId);
    if (pos > 0) return true;

    if (typeof this.handoffQueue.list === 'function') {
      const assigned = this.handoffQueue.list(ctx, { state: 'ASSIGNED' });
      return assigned.some((item) => item.conversationId === String(conversationId));
    }

    return false;
  }
}

/**
 * Factory for creating a ChatTransferQueue instance.
 *
 * @param {object} [deps={}]
 * @returns {ChatTransferQueue}
 */
function createChatTransferQueue(deps = {}) {
  return new ChatTransferQueue(deps);
}

module.exports = Object.freeze({
  evaluateChatHandoff,
  createChatTransferQueue,
  ChatTransferQueue,
  formatNextOpen,
  CHAT_TRANSFER_STRINGS,
  DEFAULT_ESTIMATED_WAIT_PER_PERSON_MINUTES,
  // Pass 4 Adversarial Persona & Multi-Turn Stress simulation exports
  resolveInterruptedSpeech,
  resolveDigitCorrections,
  detectCodeSwitching,
  cleanRoadsideNoise,
  classifyBuyerObjection,
  sanitizeAndValidateTransferTurn,
  SPEECH_REPAIR_TRIGGERS,
  PRICE_OBJECTION_PATTERNS
});
