'use strict';

/**
 * REMAINING RISKS:
 * - No rate limiting or auth on this function
 * - @google/generative-ai is not declared in APP/package.json
 * - No live page calls it
 */

const MAX_MESSAGE_LENGTH = 2000;
const MIN_MESSAGE_LENGTH = 1;
const MAX_HISTORY_LENGTH = 20;
const MAX_PART_TEXT_LENGTH = 2000;
const ALLOWED_ROLES = Object.freeze(['user', 'model']);

const REMAINING_RISKS = Object.freeze([
  'no rate limiting or auth on this function',
  '@google/generative-ai is not declared in APP/package.json',
  'no live page calls it'
]);

/**
 * Validates the inbound message field.
 * Must be a string of 1..2000 characters.
 *
 * @param {any} message
 * @returns {{ valid: boolean, error?: string, message?: string }}
 */
function validateMessage(message) {
  if (typeof message !== 'string') {
    return Object.freeze({
      valid: false,
      error: 'invalid_message',
      message: 'Message must be a string of 1..2000 characters.'
    });
  }

  if (message.length < MIN_MESSAGE_LENGTH || message.length > MAX_MESSAGE_LENGTH) {
    return Object.freeze({
      valid: false,
      error: 'invalid_message_length',
      message: `Message length must be between ${MIN_MESSAGE_LENGTH} and ${MAX_MESSAGE_LENGTH} characters.`
    });
  }

  return Object.freeze({ valid: true });
}

/**
 * Validates the inbound history field.
 * Must be an array of at most 20 items, each { role: "user" | "model", parts: [{ text <= 2000 }] }.
 * Any other role is rejected.
 *
 * @param {any} history
 * @returns {{ valid: boolean, error?: string, message?: string }}
 */
function validateHistory(history) {
  if (history === undefined || history === null) {
    return Object.freeze({ valid: true });
  }

  if (!Array.isArray(history)) {
    return Object.freeze({
      valid: false,
      error: 'invalid_history',
      message: 'History must be an array of at most 20 items.'
    });
  }

  if (history.length > MAX_HISTORY_LENGTH) {
    return Object.freeze({
      valid: false,
      error: 'history_too_long',
      message: `History array cannot exceed ${MAX_HISTORY_LENGTH} items.`
    });
  }

  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return Object.freeze({
        valid: false,
        error: 'invalid_history_item',
        message: `History item at index ${i} must be an object.`
      });
    }

    if (!ALLOWED_ROLES.includes(item.role)) {
      return Object.freeze({
        valid: false,
        error: 'invalid_history_role',
        message: `History item at index ${i} has invalid role "${item.role}". Role must be "user" or "model".`
      });
    }

    if (!Array.isArray(item.parts)) {
      return Object.freeze({
        valid: false,
        error: 'invalid_history_parts',
        message: `History item at index ${i} parts must be an array.`
      });
    }

    if (item.parts.length === 0) {
      return Object.freeze({
        valid: false,
        error: 'empty_history_parts',
        message: `History item at index ${i} parts array cannot be empty.`
      });
    }

    for (let j = 0; j < item.parts.length; j++) {
      const part = item.parts[j];
      if (!part || typeof part !== 'object' || Array.isArray(part)) {
        return Object.freeze({
          valid: false,
          error: 'invalid_history_part',
          message: `Part at index ${j} in history item ${i} must be an object.`
        });
      }

      if (typeof part.text !== 'string') {
        return Object.freeze({
          valid: false,
          error: 'invalid_part_text',
          message: `Part at index ${j} in history item ${i} text must be a string.`
        });
      }

      if (part.text.length > MAX_PART_TEXT_LENGTH) {
        return Object.freeze({
          valid: false,
          error: 'part_text_too_long',
          message: `Part at index ${j} in history item ${i} text exceeds maximum length of ${MAX_PART_TEXT_LENGTH} characters.`
        });
      }
    }
  }

  return Object.freeze({ valid: true });
}

/**
 * Validates complete chat input payload.
 *
 * @param {object} payload
 * @returns {{ valid: boolean, error?: string, message?: string }}
 */
function validateChatInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return Object.freeze({
      valid: false,
      error: 'invalid_payload',
      message: 'Payload must be an object.'
    });
  }

  const msgValidation = validateMessage(payload.message);
  if (!msgValidation.valid) {
    return msgValidation;
  }

  const histValidation = validateHistory(payload.history);
  if (!histValidation.valid) {
    return histValidation;
  }

  return Object.freeze({ valid: true });
}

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
 * For example: "It's 555-123-4567, no wait, sorry, it's 555-999-8888".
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
  'donde', 'dónde', 'estoy', 'estaba', 'urgente', 'aseguranza', 'cita'
]);

const ENGLISH_COMMON_MARKERS = new Set([
  'accident', 'crash', 'policy', 'insurance', 'coverage', 'claim',
  'car', 'truck', 'damage', 'help', 'lawyer', 'injury', 'hospital',
  'repair', 'cost', 'price', 'please', 'thank', 'thanks', 'hello',
  'what', 'when', 'where', 'urgent', 'appointment', 'need', 'i', 'the'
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
 * High-level multi-turn sanitizer and validator across adversarial dimensions.
 *
 * @param {object} payload
 * @param {object} [options]
 * @returns {object}
 */
function sanitizeAndValidateChatTurn(payload, options = {}) {
  const baseValidation = validateChatInput(payload);
  if (!baseValidation.valid) {
    return baseValidation;
  }

  // 1. Scrub acoustic noise and ASR tags
  const noiseScrub = cleanRoadsideNoise(payload.message);

  // 2. Resolve speech repairs and self-corrections
  const speechRepair = resolveInterruptedSpeech(noiseScrub.cleaned);

  // 3. Resolve digit and ID corrections
  const digitCorrections = resolveDigitCorrections(noiseScrub.cleaned);

  // 4. Code-switching and bilingual analysis
  const languageAnalysis = detectCodeSwitching(noiseScrub.cleaned);

  // 5. SMB buyer price objection analysis
  const buyerObjection = classifyBuyerObjection(noiseScrub.cleaned);

  // 6. Multi-turn history adversarial sanitization (null-byte and exploit defense)
  let sanitizedHistory = [];
  if (Array.isArray(payload.history)) {
    sanitizedHistory = payload.history.map(item => ({
      role: item.role,
      parts: item.parts.map(part => ({
        text: part.text.replace(/\0/g, '').trim()
      }))
    }));
  }

  return Object.freeze({
    valid: true,
    originalMessage: payload.message,
    sanitizedMessage: noiseScrub.cleaned,
    repairedMessage: speechRepair.repaired,
    speechRepair,
    digitCorrections,
    languageAnalysis,
    buyerObjection,
    sanitizedHistory: Object.freeze(sanitizedHistory),
    turnMetadata: Object.freeze({
      isAdversarialPersona: buyerObjection.hasObjection ||
                            digitCorrections.hasCorrection ||
                            speechRepair.hasCorrection ||
                            noiseScrub.snrEstimate !== 'clean',
      suggestedLocale: languageAnalysis.suggestedLocale
    })
  });
}

// ============================================================================
// PASS 5: 50MS VISUAL TRUST, MOBILE UX & CRO CONVERSION AUDIT
// ============================================================================

/**
 * Approved brand palette hex tokens (case-insensitive) for the chat widget.
 * #172554 = deep navy trust anchor, #3B82F6 = primary CTA blue, #EEF0F4 = surface/bg.
 */
const APPROVED_PALETTE_HEX = Object.freeze(['#172554', '#3B82F6', '#EEF0F4']);

/**
 * Two-domain split: public marketing (AIAgentAngel.com) vs product app (AgentAngel.io).
 * Any other origin is untrusted for widget embedding/postMessage purposes.
 */
const ALLOWED_WIDGET_ORIGINS = Object.freeze([
  'https://aiagentangel.com',
  'https://www.aiagentangel.com',
  'https://agentangel.io',
  'https://www.agentangel.io'
]);

/**
 * Reference viewports audited for this pass.
 */
const DESKTOP_VIEWPORT = Object.freeze({ width: 1920, height: 1080 });
const MOBILE_VIEWPORT = Object.freeze({ width: 390, height: 844 });

/** Minimum touch target size (px) for mobile tap affordances (WCAG 2.5.5 / CRO best practice). */
const MIN_MOBILE_TOUCH_TARGET_PX = 44;

/** Maximum clicks/taps from widget open to a submitted CTA action. */
const MAX_CTA_CLICK_DEPTH = 2;

/** Minimum pixel width for an asset to legitimately claim an "8k" label. */
const EIGHT_K_MIN_WIDTH_PX = 7680;

/**
 * Validates that a set of hex color tokens used by the chat widget UI
 * belong to the approved brand palette. Rejects unapproved/off-brand colors.
 *
 * @param {string[]} hexColors
 * @returns {{ valid: boolean, offBrand: string[], error?: string, message?: string }}
 */
function validateBrandPalette(hexColors) {
  if (!Array.isArray(hexColors) || hexColors.length === 0) {
    return Object.freeze({
      valid: false,
      offBrand: [],
      error: 'invalid_palette_input',
      message: 'hexColors must be a non-empty array of hex color strings.'
    });
  }

  const approved = new Set(APPROVED_PALETTE_HEX.map(h => h.toLowerCase()));
  const offBrand = [];

  for (const raw of hexColors) {
    if (typeof raw !== 'string' || !approved.has(raw.toLowerCase())) {
      offBrand.push(raw);
    }
  }

  if (offBrand.length > 0) {
    return Object.freeze({
      valid: false,
      offBrand: Object.freeze(offBrand),
      error: 'off_brand_color',
      message: `Found ${offBrand.length} color(s) outside the approved palette.`
    });
  }

  return Object.freeze({ valid: true, offBrand: Object.freeze([]) });
}

/**
 * Validates an embedding/request origin against the two-domain split allowlist
 * (AIAgentAngel.com marketing domain vs AgentAngel.io product domain).
 *
 * @param {any} origin
 * @returns {{ valid: boolean, domain: 'marketing' | 'product' | null, error?: string, message?: string }}
 */
function validateOriginDomain(origin) {
  if (typeof origin !== 'string' || origin.length === 0) {
    return Object.freeze({
      valid: false,
      domain: null,
      error: 'invalid_origin',
      message: 'Origin must be a non-empty string.'
    });
  }

  const normalized = origin.toLowerCase().replace(/\/+$/, '');
  if (!ALLOWED_WIDGET_ORIGINS.includes(normalized)) {
    return Object.freeze({
      valid: false,
      domain: null,
      error: 'untrusted_origin',
      message: `Origin "${origin}" is not part of the two-domain split allowlist.`
    });
  }

  const domain = normalized.includes('agentangel.io') ? 'product' : 'marketing';
  return Object.freeze({ valid: true, domain });
}

/**
 * Classifies a viewport against the audited desktop/mobile breakpoints and
 * returns the minimum tappable target size required at that breakpoint.
 *
 * @param {{ width: number, height: number }} viewport
 * @returns {{ valid: boolean, breakpoint: 'desktop' | 'mobile' | 'unsupported', minTouchTargetPx: number, error?: string, message?: string }}
 */
function validateViewportLayout(viewport) {
  if (!viewport || typeof viewport !== 'object' ||
      typeof viewport.width !== 'number' || typeof viewport.height !== 'number') {
    return Object.freeze({
      valid: false,
      breakpoint: 'unsupported',
      minTouchTargetPx: MIN_MOBILE_TOUCH_TARGET_PX,
      error: 'invalid_viewport',
      message: 'viewport must be an object with numeric width and height.'
    });
  }

  if (viewport.width <= 480) {
    return Object.freeze({
      valid: true,
      breakpoint: 'mobile',
      minTouchTargetPx: MIN_MOBILE_TOUCH_TARGET_PX
    });
  }

  if (viewport.width >= 1024) {
    return Object.freeze({
      valid: true,
      breakpoint: 'desktop',
      minTouchTargetPx: 24
    });
  }

  return Object.freeze({
    valid: false,
    breakpoint: 'unsupported',
    minTouchTargetPx: MIN_MOBILE_TOUCH_TARGET_PX,
    error: 'unsupported_breakpoint',
    message: `Viewport width ${viewport.width} falls outside the audited desktop/mobile breakpoints.`
  });
}

/**
 * Validates a conversion path (sequence of user interaction steps) against the
 * <=2-click CTA conversion requirement, and that it terminates on a CTA action.
 *
 * @param {string[]} steps
 * @returns {{ valid: boolean, clickDepth: number, error?: string, message?: string }}
 */
function validateCtaConversionPath(steps) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return Object.freeze({
      valid: false,
      clickDepth: 0,
      error: 'invalid_steps',
      message: 'steps must be a non-empty array of interaction step names.'
    });
  }

  const clickDepth = steps.length;
  if (clickDepth > MAX_CTA_CLICK_DEPTH) {
    return Object.freeze({
      valid: false,
      clickDepth,
      error: 'cta_click_depth_exceeded',
      message: `Conversion path requires ${clickDepth} clicks; maximum allowed is ${MAX_CTA_CLICK_DEPTH}.`
    });
  }

  const finalStep = steps[steps.length - 1];
  if (typeof finalStep !== 'string' || !/cta|submit|send|start/i.test(finalStep)) {
    return Object.freeze({
      valid: false,
      clickDepth,
      error: 'missing_terminal_cta',
      message: 'Conversion path must terminate on a CTA/submit/send/start action.'
    });
  }

  return Object.freeze({ valid: true, clickDepth });
}

/**
 * Validates an asset's claimed resolution label (e.g. filename or metadata claiming "8k")
 * against its real declared pixel width, guarding against false "8K" marketing claims.
 *
 * @param {{ label: string, width: number }} asset
 * @returns {{ valid: boolean, claims8k: boolean, error?: string, message?: string }}
 */
function validateAssetResolutionClaim(asset) {
  if (!asset || typeof asset !== 'object' || typeof asset.label !== 'string' || typeof asset.width !== 'number') {
    return Object.freeze({
      valid: false,
      claims8k: false,
      error: 'invalid_asset',
      message: 'asset must be an object with a string label and numeric width.'
    });
  }

  const claims8k = /(?<!4)8k\b/i.test(asset.label);
  if (claims8k && asset.width < EIGHT_K_MIN_WIDTH_PX) {
    return Object.freeze({
      valid: false,
      claims8k: true,
      error: 'false_8k_claim',
      message: `Asset "${asset.label}" claims 8K but width ${asset.width}px is below ${EIGHT_K_MIN_WIDTH_PX}px.`
    });
  }

  return Object.freeze({ valid: true, claims8k });
}

/**
 * Composite Pass 5 audit: runs the visual trust / mobile UX / CRO conversion
 * checks relevant to a single chat widget render context.
 *
 * @param {object} context
 * @param {string[]} [context.hexColors]
 * @param {string} [context.origin]
 * @param {{ width: number, height: number }} [context.viewport]
 * @param {string[]} [context.ctaSteps]
 * @returns {{ valid: boolean, palette: object, origin: object, viewport: object, ctaPath: object }}
 */
function auditChatWidgetUx(context = {}) {
  const palette = validateBrandPalette(context.hexColors || APPROVED_PALETTE_HEX);
  const origin = validateOriginDomain(context.origin);
  const viewport = validateViewportLayout(context.viewport || DESKTOP_VIEWPORT);
  const ctaPath = validateCtaConversionPath(context.ctaSteps || ['open_widget', 'submit']);

  return Object.freeze({
    valid: palette.valid && origin.valid && viewport.valid && ctaPath.valid,
    palette,
    origin,
    viewport,
    ctaPath
  });
}

// ============================================================================
// PASS 2: END-TO-END CUSTOMER JOURNEY (CALLER/BUYER) — intake -> <5s SMS
// handoff -> preliminary ACORD/dispatch ticket -> Stripe/Gumroad fulfillment
// ============================================================================

/** SLA ceiling for the SMS link handoff, measured from intake receipt. */
const SMS_HANDOFF_SLA_MS = 5000;

/**
 * Builds the SMS link handoff leg of the journey. Never sends anything —
 * callers (sms_outbound_sender.js) own the live/dry-run send; this only
 * decides timing/eligibility so the seam stays pure and test-safe.
 *
 * @param {object} params
 * @param {number} params.intakeReceivedAtMs - epoch ms the intake turn landed
 * @param {number} [params.nowMs] - epoch ms "now" (defaults to Date.now())
 * @returns {{ eligible: boolean, elapsedMs: number, withinSla: boolean, error?: string, message?: string }}
 */
function buildSmsHandoff({ intakeReceivedAtMs, nowMs } = {}) {
  if (typeof intakeReceivedAtMs !== 'number' || !Number.isFinite(intakeReceivedAtMs)) {
    return Object.freeze({
      eligible: false,
      elapsedMs: 0,
      withinSla: false,
      error: 'invalid_intake_timestamp',
      message: 'intakeReceivedAtMs must be a finite epoch-ms number.'
    });
  }

  const resolvedNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const elapsedMs = Math.max(0, resolvedNow - intakeReceivedAtMs);
  const withinSla = elapsedMs <= SMS_HANDOFF_SLA_MS;

  return Object.freeze({
    eligible: true,
    elapsedMs,
    withinSla,
    error: withinSla ? undefined : 'sms_handoff_sla_breach',
    message: withinSla
      ? undefined
      : `SMS link handoff took ${elapsedMs}ms, exceeding the ${SMS_HANDOFF_SLA_MS}ms SLA.`
  });
}

/**
 * Builds a preliminary ACORD / dispatch ticket stub from a sanitized chat
 * turn. Deterministic and offline: no live ACORD/CRM write, only the shape
 * downstream dispatch/fulfillment seams depend on.
 *
 * @param {object} sanitizedTurn - output of sanitizeAndValidateChatTurn()
 * @param {object} [meta]
 * @param {string} [meta.ticketId]
 * @returns {{ valid: boolean, ticketId?: string, phone?: string|null, policyNumber?: string|null, locale?: string, priority?: string, error?: string, message?: string }}
 */
function buildPreliminaryDispatchTicket(sanitizedTurn, meta = {}) {
  if (!sanitizedTurn || typeof sanitizedTurn !== 'object' || sanitizedTurn.valid !== true) {
    return Object.freeze({
      valid: false,
      error: 'invalid_sanitized_turn',
      message: 'sanitizedTurn must be a valid output of sanitizeAndValidateChatTurn().'
    });
  }

  const digitCorrections = sanitizedTurn.digitCorrections || {};
  const buyerObjection = sanitizedTurn.buyerObjection || {};
  const languageAnalysis = sanitizedTurn.languageAnalysis || {};
  const isAdversarial = Boolean(sanitizedTurn.turnMetadata && sanitizedTurn.turnMetadata.isAdversarialPersona);

  const ticketId = typeof meta.ticketId === 'string' && meta.ticketId.length > 0
    ? meta.ticketId
    : `DISPATCH-${Date.now()}`;

  return Object.freeze({
    valid: true,
    ticketId,
    phone: digitCorrections.activePhone || null,
    policyNumber: digitCorrections.activePolicyNumber || null,
    locale: languageAnalysis.suggestedLocale || 'en-US',
    priority: (buyerObjection.sentiment === 'hostile' || isAdversarial) ? 'high' : 'standard'
  });
}

/**
 * Chooses a fulfillment checkout path (Stripe vs Gumroad) for the buyer leg
 * of the journey. Never calls out to Stripe/Gumroad — only selects the
 * route the dedicated webhook/checkout modules should take next.
 *
 * @param {object} sanitizedTurn - output of sanitizeAndValidateChatTurn()
 * @returns {{ valid: boolean, route?: 'stripe' | 'gumroad', reason?: string, error?: string, message?: string }}
 */
function routeFulfillmentCheckout(sanitizedTurn) {
  if (!sanitizedTurn || typeof sanitizedTurn !== 'object' || sanitizedTurn.valid !== true) {
    return Object.freeze({
      valid: false,
      error: 'invalid_sanitized_turn',
      message: 'sanitizedTurn must be a valid output of sanitizeAndValidateChatTurn().'
    });
  }

  const buyerObjection = sanitizedTurn.buyerObjection || {};

  // Price-sensitive/discount-seeking buyers route to the lighter-weight,
  // one-time Gumroad checkout; everyone else uses the metered Stripe path.
  if (buyerObjection.objectionTypes && (
    buyerObjection.objectionTypes.includes('too_expensive') ||
    buyerObjection.objectionTypes.includes('discount_request')
  )) {
    return Object.freeze({ valid: true, route: 'gumroad', reason: 'price_sensitive_buyer' });
  }

  return Object.freeze({ valid: true, route: 'stripe', reason: 'standard_buyer' });
}

/**
 * Composite Pass 2 journey builder: ties chat intake -> SMS handoff timing ->
 * preliminary ACORD/dispatch ticket -> fulfillment routing into one seam so
 * callers don't have to re-derive the cross-file wiring for every workflow.
 *
 * @param {object} payload - raw chat input payload (message/history)
 * @param {object} [journey]
 * @param {number} [journey.intakeReceivedAtMs]
 * @param {number} [journey.nowMs]
 * @param {string} [journey.ticketId]
 * @returns {{ valid: boolean, sanitizedTurn?: object, smsHandoff?: object, dispatchTicket?: object, fulfillment?: object, error?: string, message?: string }}
 */
function buildCustomerJourney(payload, journey = {}) {
  const sanitizedTurn = sanitizeAndValidateChatTurn(payload);
  if (!sanitizedTurn.valid) {
    return Object.freeze({ valid: false, error: sanitizedTurn.error, message: sanitizedTurn.message });
  }

  const smsHandoff = buildSmsHandoff({
    intakeReceivedAtMs: journey.intakeReceivedAtMs,
    nowMs: journey.nowMs
  });

  const dispatchTicket = buildPreliminaryDispatchTicket(sanitizedTurn, { ticketId: journey.ticketId });
  const fulfillment = routeFulfillmentCheckout(sanitizedTurn);

  return Object.freeze({
    valid: true,
    sanitizedTurn,
    smsHandoff,
    dispatchTicket,
    fulfillment
  });
}

module.exports = Object.freeze({
  // Existing contract (Pass 1 - 3)
  validateChatInput,
  validateMessage,
  validateHistory,
  MAX_MESSAGE_LENGTH,
  MIN_MESSAGE_LENGTH,
  MAX_HISTORY_LENGTH,
  MAX_PART_TEXT_LENGTH,
  ALLOWED_ROLES,
  REMAINING_RISKS,

  // Pass 4 Adversarial Persona & Multi-turn Stress Simulation exports
  resolveInterruptedSpeech,
  resolveDigitCorrections,
  detectCodeSwitching,
  cleanRoadsideNoise,
  classifyBuyerObjection,
  sanitizeAndValidateChatTurn,
  SPEECH_REPAIR_TRIGGERS,
  PRICE_OBJECTION_PATTERNS,

  // Pass 5 Visual Trust, Mobile UX & CRO Conversion exports
  validateBrandPalette,
  validateOriginDomain,
  validateViewportLayout,
  validateCtaConversionPath,
  validateAssetResolutionClaim,
  auditChatWidgetUx,
  APPROVED_PALETTE_HEX,
  ALLOWED_WIDGET_ORIGINS,
  DESKTOP_VIEWPORT,
  MOBILE_VIEWPORT,
  MIN_MOBILE_TOUCH_TARGET_PX,
  MAX_CTA_CLICK_DEPTH,
  EIGHT_K_MIN_WIDTH_PX,

  // Pass 2 End-to-End Customer Journey exports
  buildSmsHandoff,
  buildPreliminaryDispatchTicket,
  routeFulfillmentCheckout,
  buildCustomerJourney,
  SMS_HANDOFF_SLA_MS
});
