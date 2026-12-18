'use strict';

const { say, hangup, response, connectStream } = require('./twiml');
const { DISCLOSURE_SENTENCES } = require('./disclosure');

/**
 * Answering Machine Detection (AMD) classification categories.
 */
const CLASSIFICATIONS = Object.freeze({
  HUMAN: 'HUMAN',
  MACHINE: 'MACHINE',
  UNKNOWN: 'UNKNOWN'
});

/**
 * Call disposition values for AMD resolution.
 */
const DISPOSITIONS = Object.freeze({
  VOICEMAIL_LEFT: 'VOICEMAIL_LEFT',
  HUMAN_ANSWERED: 'HUMAN_ANSWERED'
});

/**
 * Raw Twilio AnsweredBy values that map deterministically to MACHINE.
 */
const MACHINE_VALUES = Object.freeze([
  'machine_start',
  'machine_end_beep',
  'machine_end_silence',
  'machine_end_other',
  'fax'
]);

const MACHINE_LOOKUP = new Set(MACHINE_VALUES);

/**
 * Standard AI disclosure strings for calls answered by humans or unknown recipients.
 * Sourced from ./disclosure.js so the legally-mandated wording has one owner.
 */
const DISCLOSURES = DISCLOSURE_SENTENCES;

/**
 * Classifies the raw Twilio AnsweredBy parameter into HUMAN, MACHINE, or UNKNOWN.
 *
 * @param {*} answeredBy - Raw AnsweredBy value from Twilio callback
 * @returns {'HUMAN' | 'MACHINE' | 'UNKNOWN'}
 */
function classifyAnsweredBy(answeredBy) {
  if (answeredBy === null || answeredBy === undefined) {
    return CLASSIFICATIONS.UNKNOWN;
  }
  const normalized = String(answeredBy).trim().toLowerCase();
  if (!normalized || normalized === 'unknown') {
    return CLASSIFICATIONS.UNKNOWN;
  }
  if (MACHINE_LOOKUP.has(normalized)) {
    return CLASSIFICATIONS.MACHINE;
  }
  if (normalized === 'human') {
    return CLASSIFICATIONS.HUMAN;
  }
  return CLASSIFICATIONS.UNKNOWN;
}

/**
 * Checks if the classified party is a machine.
 *
 * @param {*} answeredBy
 * @returns {boolean}
 */
function isMachine(answeredBy) {
  return classifyAnsweredBy(answeredBy) === CLASSIFICATIONS.MACHINE;
}

/**
 * Checks if the classified party is human or unknown.
 *
 * @param {*} answeredBy
 * @returns {boolean}
 */
function isHumanOrUnknown(answeredBy) {
  const c = classifyAnsweredBy(answeredBy);
  return c === CLASSIFICATIONS.HUMAN || c === CLASSIFICATIONS.UNKNOWN;
}

/**
 * Formats a voicemail script containing only business identification and callback number,
 * strictly excluding any sensitive details (e.g. claim numbers, personal data).
 *
 * @param {object} [options]
 * @param {string} [options.businessName]
 * @param {string} [options.callbackNumber]
 * @param {string} [options.tenantScript]
 * @param {string} [options.locale='en']
 * @returns {string}
 */
function buildVoicemailScript(options = {}) {
  const {
    businessName,
    callbackNumber,
    tenantScript,
    locale = 'en'
  } = options;

  if (typeof tenantScript === 'string' && tenantScript.trim().length > 0) {
    let text = tenantScript;
    if (businessName) {
      text = text.replace(/\{businessName\}|\{business_name\}/g, businessName);
    }
    if (callbackNumber) {
      text = text.replace(/\{callbackNumber\}|\{callback_number\}/g, callbackNumber);
    }
    return text.trim();
  }

  const name = businessName && String(businessName).trim().length > 0
    ? String(businessName).trim()
    : 'our office';
  const phone = callbackNumber && String(callbackNumber).trim().length > 0
    ? String(callbackNumber).trim()
    : '';

  const isEs = locale && String(locale).toLowerCase().startsWith('es');
  if (isEs) {
    if (phone) {
      return `Hola, le llamamos de ${name}. Por favor devuélvanos la llamada al ${phone}. Gracias.`;
    }
    return `Hola, le llamamos de ${name}. Por favor devuélvanos la llamada a la brevedad posible. Gracias.`;
  }

  if (phone) {
    return `Hello, this is ${name}. Please call us back at ${phone}. Thank you.`;
  }
  return `Hello, this is ${name}. Please call us back at your earliest convenience. Thank you.`;
}

/**
 * Constructs TwiML for leaving a voicemail on an answering machine.
 * Contains exactly one <Say> with the script followed by one <Hangup>, in that order.
 *
 * @param {object} [options]
 * @param {string} [options.businessName]
 * @param {string} [options.callbackNumber]
 * @param {string} [options.tenantScript]
 * @param {string} [options.locale='en']
 * @param {string} [options.voice]
 * @param {string} [options.language]
 * @returns {string} XML TwiML string
 */
function buildVoicemailTwiML(options = {}) {
  const {
    businessName,
    callbackNumber,
    tenantScript,
    locale = 'en',
    voice,
    language
  } = options;

  const script = buildVoicemailScript({
    businessName,
    callbackNumber,
    tenantScript,
    locale
  });

  const sayOpts = {};
  if (voice) sayOpts.voice = voice;
  if (language) {
    sayOpts.language = language;
  } else if (locale && String(locale).toLowerCase().startsWith('es')) {
    sayOpts.language = 'es-MX';
  }

  return response(say(script, sayOpts), hangup());
}

/**
 * Resolves the action and TwiML for an AMD webhook result.
 *
 * @param {object} options
 * @param {*} [options.answeredBy] - Raw AnsweredBy value
 * @param {string} [options.businessName]
 * @param {string} [options.callbackNumber]
 * @param {string} [options.tenantScript]
 * @param {string} [options.locale='en']
 * @param {object} [options.tenant]
 * @param {string} [options.streamUrl]
 * @param {boolean} [options.recording=true]
 * @param {string} [options.voice]
 * @param {string} [options.language]
 * @returns {{
 *   classification: 'HUMAN' | 'MACHINE' | 'UNKNOWN',
 *   disposition: 'VOICEMAIL_LEFT' | 'HUMAN_ANSWERED',
 *   action: 'LEAVE_VOICEMAIL' | 'CONTINUE_TO_STREAM',
 *   treatedAs: 'MACHINE' | 'HUMAN',
 *   disclosure?: string,
 *   twiml: string
 * }}
 */
function handleAmdResult(options = {}) {
  const {
    answeredBy,
    businessName,
    callbackNumber,
    tenantScript,
    locale = 'en',
    tenant,
    streamUrl,
    recording = true,
    voice,
    language
  } = options;

  const classification = classifyAnsweredBy(answeredBy);

  if (classification === CLASSIFICATIONS.MACHINE) {
    const resolvedName = businessName ||
      (tenant && tenant.name) ||
      (tenant && tenant.settings && tenant.settings.business_name);

    const resolvedNumber = callbackNumber ||
      (tenant && tenant.settings && tenant.settings.callback_number) ||
      (tenant && tenant.phone_number);

    const resolvedScript = tenantScript ||
      (tenant && tenant.settings && tenant.settings.voicemail_script);

    const twiml = buildVoicemailTwiML({
      businessName: resolvedName,
      callbackNumber: resolvedNumber,
      tenantScript: resolvedScript,
      locale,
      voice,
      language
    });

    return {
      classification: CLASSIFICATIONS.MACHINE,
      disposition: DISPOSITIONS.VOICEMAIL_LEFT,
      action: 'LEAVE_VOICEMAIL',
      treatedAs: CLASSIFICATIONS.MACHINE,
      twiml
    };
  }

  // HUMAN or UNKNOWN treated as HUMAN with mandatory disclosure
  const isEs = locale && String(locale).toLowerCase().startsWith('es');
  const dict = isEs ? DISCLOSURES.es : DISCLOSURES.en;
  const disclosure = recording ? dict.recorded : dict.unrecorded;

  const sayOpts = {};
  if (voice) sayOpts.voice = voice;
  if (language) {
    sayOpts.language = language;
  } else if (isEs) {
    sayOpts.language = 'es-MX';
  }

  // Cross-file journey seam (Pass 2, first-touch -> voice intake handoff):
  // the disclosure must always be spoken on the call leg before the stream
  // handoff, not merely returned as inert metadata for a caller to forget
  // to render. Previously `twiml` was '' whenever streamUrl was omitted,
  // producing dead air with no spoken disclosure at all.
  const verbs = [say(disclosure, sayOpts)];
  if (streamUrl) {
    verbs.push(connectStream({ url: streamUrl }));
  }
  const twiml = response(...verbs);

  return {
    classification,
    disposition: DISPOSITIONS.HUMAN_ANSWERED,
    action: 'CONTINUE_TO_STREAM',
    treatedAs: CLASSIFICATIONS.HUMAN,
    disclosure,
    twiml
  };
}

/**
 * Bridges an AMD classification/result into the context shape expected by
 * `guardian/checks/disposition.js#isAnsweredByMachine` (ctx.answeredBy).
 *
 * Cross-file seam hardening: `guardian/checks/disposition.js` only treats
 * the literal strings 'machine' | 'voicemail' | 'answering_machine' as a
 * machine answer, while real Twilio AnsweredBy webhooks send values like
 * 'machine_start' / 'machine_end_beep' / 'fax' (see MACHINE_VALUES above).
 * Passing a raw Twilio value straight through would make every genuine
 * VOICEMAIL_LEFT disposition fail that guardian audit. This normalizes the
 * raw value through this module's own classification before handing it off,
 * so the AMD journey outcome and the post-conversation dispatch/ACORD
 * disposition audit stay consistent.
 *
 * @param {object} options
 * @param {*} [options.answeredBy] - Raw AnsweredBy value from Twilio callback
 * @param {object} [extra] - Additional context fields to merge (e.g. receipts)
 * @returns {object} context compatible with guardian/checks/disposition.js
 */
function toGuardianDispositionContext(options = {}, extra = {}) {
  const rawAnsweredBy = options && typeof options === 'object' ? options.answeredBy : undefined;
  const classification = classifyAnsweredBy(rawAnsweredBy);
  const answeredBy = classification === CLASSIFICATIONS.MACHINE ? 'machine' : rawAnsweredBy;
  const base = extra && typeof extra === 'object' ? extra : {};
  return Object.assign({}, base, { answeredBy });
}

/**
 * Extracts the raw AnsweredBy value from a Twilio voice webhook payload
 * (status callback or AMD callback), tolerating both the wire-format key
 * (`AnsweredBy`) and the snake_case key some internal relays normalize to
 * (`answered_by`) before it reaches this module.
 *
 * Cross-system seam hardening (Pass 3): `status_route.js` previously read
 * `body.AnsweredBy || body.answered_by` inline and wrote it straight onto
 * session metadata with no shared contract, so every downstream consumer of
 * that payload shape (post-call AnsweredBy accounting, guardian disposition
 * audit) had to reimplement the same two-key lookup independently and could
 * drift out of sync. This is now the single owner of that webhook contract.
 *
 * @param {object} rawPayload - Raw Twilio webhook request body
 * @returns {{ callSid: string, rawAnsweredBy: * }}
 */
function parseAmdWebhookPayload(rawPayload = {}) {
  const body = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
  return {
    callSid: body.CallSid || body.call_sid || '',
    rawAnsweredBy: body.AnsweredBy !== undefined ? body.AnsweredBy : body.answered_by
  };
}

/**
 * Decides whether a call outcome is eligible to feed the post-call
 * cross-system pipeline: the Groq/AxiRate 12-defect flywheel scan,
 * `verify_prospect_gate` handoff, and Second Brain sync all assume a real
 * two-party conversation took place. A MACHINE/voicemail outcome has no
 * conversation transcript and must never be handed off to those systems as
 * if a prospect interaction occurred; HUMAN and UNKNOWN (treated as human,
 * see handleAmdResult) are eligible.
 *
 * @param {*} answeredBy - Raw Twilio AnsweredBy value
 * @returns {boolean}
 */
function shouldTriggerPostCallPipeline(answeredBy) {
  return classifyAnsweredBy(answeredBy) !== CLASSIFICATIONS.MACHINE;
}

/**
 * Builds the normalized AnsweredBy metadata block that cross-system
 * consumers (post-call defect flywheel, verify_prospect_gate,
 * Second Brain sync, guardian disposition audit) should persist on and read
 * from the call session, instead of each consumer re-deriving its own
 * classification from the raw Twilio string.
 *
 * @param {*} rawAnsweredBy - Raw Twilio AnsweredBy value
 * @returns {{
 *   answered_by: *,
 *   answered_by_classification: 'HUMAN' | 'MACHINE' | 'UNKNOWN',
 *   post_call_pipeline_eligible: boolean
 * }}
 */
function toSessionAnsweredByMetadata(rawAnsweredBy) {
  const classification = classifyAnsweredBy(rawAnsweredBy);
  return {
    answered_by: rawAnsweredBy,
    answered_by_classification: classification,
    post_call_pipeline_eligible: shouldTriggerPostCallPipeline(rawAnsweredBy)
  };
}

module.exports = {
  CLASSIFICATIONS,
  DISPOSITIONS,
  MACHINE_VALUES,
  classifyAnsweredBy,
  isMachine,
  isHumanOrUnknown,
  buildVoicemailScript,
  buildVoicemailTwiML,
  handleAmdResult,
  toGuardianDispositionContext,
  parseAmdWebhookPayload,
  shouldTriggerPostCallPipeline,
  toSessionAnsweredByMetadata
};
