'use strict';

/**
 * OMNI-ACT-027
 * Action: followup_sequence.start
 *
 * Starts an SMS-023 follow-up sequence. The consent state checked at start
 * time is recorded in the receipt evidence. Compensation cancels the
 * sequence that was started.
 *
 * Pass 7 additions:
 *   - Deterministic (non-LLM) Jarvis/JEV signal routing for cross-module
 *     telemetry contracts.
 *   - Bilingual EN/ES message parity on every outcome (success + errors).
 *   - Concurrency-safe idempotency: concurrent starts for the same
 *     recipient+sequenceId key join a single in-flight start instead of
 *     racing to create duplicate sequence runs.
 *
 * Depends on:
 *   - OMNI-ACT-002 (action registry / receipt evidence contract)
 *   - OMNI-SMS-023 (SMS sequence runtime)
 */

const crypto = require('crypto');

const ACTION_NAME = 'followup_sequence.start';

const DEFAULT_SEQUENCE_ID = 'sms-023-default';
const DEFAULT_CHANNEL = 'sms';
const DEFAULT_LOCALE = 'en';

const CONSENT_STATES = Object.freeze({
  GRANTED: 'granted',
  DENIED: 'denied',
  UNKNOWN: 'unknown',
  EXPIRED: 'expired',
});

const LOCALES = Object.freeze({
  EN: 'en',
  ES: 'es',
});

// Deterministic, non-LLM Jarvis/JEV signal codes. These are pure lookups so
// routing stays reproducible under audit and never depends on a model call.
const JEV_SIGNALS = Object.freeze({
  STARTED: 'JEV_FOLLOWUP_SEQUENCE_STARTED',
  CONSENT_BLOCKED: 'JEV_FOLLOWUP_SEQUENCE_CONSENT_BLOCKED',
  DEPENDENCY_UNAVAILABLE: 'JEV_FOLLOWUP_SEQUENCE_DEPENDENCY_UNAVAILABLE',
  INVALID_INPUT: 'JEV_FOLLOWUP_SEQUENCE_INVALID_INPUT',
});

// EN/ES message parity table. Every outcome key must resolve in both locales.
const MESSAGES = Object.freeze({
  started: {
    en: 'Follow-up sequence started.',
    es: 'Secuencia de seguimiento iniciada.',
  },
  consent_not_granted: {
    en: 'Follow-up sequence blocked: consent not granted.',
    es: 'Secuencia de seguimiento bloqueada: consentimiento no otorgado.',
  },
  dependency_unavailable: {
    en: 'Follow-up sequence unavailable: SMS-023 dependency missing.',
    es: 'Secuencia de seguimiento no disponible: falta la dependencia SMS-023.',
  },
  invalid_input: {
    en: 'Follow-up sequence requires a recipient.',
    es: 'La secuencia de seguimiento requiere un destinatario.',
  },
});

// Module-level in-flight registry so concurrent callers that race to start
// the same (recipient, sequenceId) pair join the same promise instead of
// each kicking off a duplicate SMS-023 sequence run under stress.
const IN_FLIGHT_STARTS = new Map();

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  const rand = crypto.randomBytes(8).toString('hex');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function normalizeString(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).trim();
}

function normalizeConsentState(raw) {
  const value = normalizeString(raw).toLowerCase();
  switch (value) {
    case 'granted':
    case 'opt_in':
    case 'opted_in':
    case 'subscribed':
    case 'true':
      return CONSENT_STATES.GRANTED;
    case 'denied':
    case 'opt_out':
    case 'opted_out':
    case 'unsubscribed':
    case 'false':
      return CONSENT_STATES.DENIED;
    case 'expired':
      return CONSENT_STATES.EXPIRED;
    default:
      return CONSENT_STATES.UNKNOWN;
  }
}

function isConsentGranted(state) {
  return state === CONSENT_STATES.GRANTED;
}

/** Normalize any input locale hint down to a supported locale, EN default. */
function normalizeLocale(raw) {
  const value = normalizeString(raw).toLowerCase();
  if (value === LOCALES.ES || value.startsWith('es-') || value === 'spanish') {
    return LOCALES.ES;
  }
  return LOCALES.EN;
}

/** Deterministic EN/ES message lookup. Falls back to EN if a key is missing. */
function localizeMessage(key, locale) {
  const resolvedLocale = normalizeLocale(locale);
  const entry = MESSAGES[key];
  if (!entry) {
    return '';
  }
  return entry[resolvedLocale] || entry[LOCALES.EN];
}

/**
 * Deterministic (non-LLM) Jarvis/JEV signal router. Pure lookup from an
 * outcome code to a fixed signal string so downstream automation can route
 * on it without any model inference.
 */
function resolveJevSignal(outcomeCode) {
  return JEV_SIGNALS[outcomeCode] || null;
}

/**
 * Emit a cross-module telemetry event if the runtime context provides a
 * telemetry sink. Telemetry is best-effort: a missing or throwing sink must
 * never block the action outcome.
 */
function emitTelemetry(context, event, payload) {
  const sink =
    context && context.telemetry && typeof context.telemetry.emit === 'function'
      ? context.telemetry.emit
      : null;
  if (!sink) {
    return;
  }
  try {
    sink.call(context.telemetry, event, payload);
  } catch (_err) {
    // Telemetry must never break the action path.
  }
}

function inFlightKey(sequenceId, recipient) {
  return `${sequenceId}::${recipient}`;
}

function buildReceiptEvidence(params) {
  return {
    action: ACTION_NAME,
    sequenceId: params.sequenceId,
    channel: params.channel,
    recipient: params.recipient,
    consentState: params.consentState,
    consentSource: params.consentSource,
    consentCheckedAt: params.consentCheckedAt,
    startedAt: params.startedAt,
    sequenceRunId: params.sequenceRunId,
    sms023SequenceRef: params.sms023SequenceRef,
    locale: params.locale,
    message: params.message,
    jevSignal: params.jevSignal,
    compensation: {
      type: 'sequence.cancel',
      target: params.sequenceRunId,
      sequenceId: params.sequenceId,
    },
  };
}

/**
 * Resolve the consent state for a recipient from the provided context.
 * The consent resolver is injected so this action stays decoupled from the
 * concrete consent store implementation.
 */
async function resolveConsentState(context, recipient) {
  const resolver =
    context && typeof context.resolveConsent === 'function'
      ? context.resolveConsent
      : null;

  if (!resolver) {
    return {
      state: CONSENT_STATES.UNKNOWN,
      source: 'unavailable',
      checkedAt: nowIso(),
    };
  }

  const result = await resolver({
    recipient,
    channel: DEFAULT_CHANNEL,
    action: ACTION_NAME,
  });

  if (result && typeof result === 'object') {
    return {
      state: normalizeConsentState(result.state || result.consentState),
      source: normalizeString(result.source) || 'consent-resolver',
      checkedAt: normalizeString(result.checkedAt) || nowIso(),
    };
  }

  return {
    state: normalizeConsentState(result),
    source: 'consent-resolver',
    checkedAt: nowIso(),
  };
}

/**
 * Start an SMS-023 sequence.
 *
 * @param {object} input
 * @param {string} input.recipient - E.164 phone number or recipient id.
 * @param {string} [input.sequenceId] - SMS-023 sequence definition id.
 * @param {string} [input.locale] - 'en' or 'es'; defaults to 'en'.
 * @param {object} [input.variables] - Template variables for the sequence.
 * @param {object} context - Runtime context with injected dependencies.
 * @returns {Promise<object>} Action result with receipt evidence.
 */
async function start(input, context) {
  const ctx = context || {};
  const params = input || {};
  const locale = normalizeLocale(params.locale);

  const recipient = normalizeString(params.recipient);
  if (!recipient) {
    const error = new Error(localizeMessage('invalid_input', locale));
    error.code = 'INVALID_INPUT';
    error.jevSignal = resolveJevSignal('INVALID_INPUT');
    emitTelemetry(ctx, 'followup_sequence.invalid_input', {
      action: ACTION_NAME,
      jevSignal: error.jevSignal,
      locale,
    });
    throw error;
  }

  const sequenceId = normalizeString(params.sequenceId) || DEFAULT_SEQUENCE_ID;
  const channel = normalizeString(params.channel) || DEFAULT_CHANNEL;
  const key = inFlightKey(sequenceId, recipient);

  const existing = IN_FLIGHT_STARTS.get(key);
  if (existing) {
    // Join the in-flight start instead of racing a duplicate sequence run.
    return existing;
  }

  const runPromise = (async () => {
    const consent = await resolveConsentState(ctx, recipient);

    if (!isConsentGranted(consent.state)) {
      const error = new Error(
        `${localizeMessage('consent_not_granted', locale)} (state=${consent.state})`
      );
      error.code = 'CONSENT_NOT_GRANTED';
      error.jevSignal = resolveJevSignal('CONSENT_BLOCKED');
      error.evidence = buildReceiptEvidence({
        sequenceId,
        channel,
        recipient,
        consentState: consent.state,
        consentSource: consent.source,
        consentCheckedAt: consent.checkedAt,
        startedAt: null,
        sequenceRunId: null,
        sms023SequenceRef: null,
        locale,
        message: localizeMessage('consent_not_granted', locale),
        jevSignal: error.jevSignal,
      });
      emitTelemetry(ctx, 'followup_sequence.consent_blocked', {
        action: ACTION_NAME,
        jevSignal: error.jevSignal,
        locale,
        consentState: consent.state,
      });
      throw error;
    }

    const sms023 =
      ctx.sms023 && typeof ctx.sms023.startSequence === 'function'
        ? ctx.sms023
        : null;

    if (!sms023) {
      const error = new Error(localizeMessage('dependency_unavailable', locale));
      error.code = 'DEPENDENCY_UNAVAILABLE';
      error.jevSignal = resolveJevSignal('DEPENDENCY_UNAVAILABLE');
      error.evidence = buildReceiptEvidence({
        sequenceId,
        channel,
        recipient,
        consentState: consent.state,
        consentSource: consent.source,
        consentCheckedAt: consent.checkedAt,
        startedAt: null,
        sequenceRunId: null,
        sms023SequenceRef: null,
        locale,
        message: localizeMessage('dependency_unavailable', locale),
        jevSignal: error.jevSignal,
      });
      emitTelemetry(ctx, 'followup_sequence.dependency_unavailable', {
        action: ACTION_NAME,
        jevSignal: error.jevSignal,
        locale,
      });
      throw error;
    }

    const startedAt = nowIso();
    const sequenceRunId = makeId('seqrun');

    const startResult = await sms023.startSequence({
      sequenceId,
      channel,
      recipient,
      variables: params.variables || {},
      sequenceRunId,
      consent: {
        state: consent.state,
        source: consent.source,
        checkedAt: consent.checkedAt,
      },
      metadata: {
        action: ACTION_NAME,
        startedAt,
        locale,
      },
    });

    const sms023SequenceRef =
      startResult && typeof startResult === 'object'
        ? normalizeString(
            startResult.sequenceRef ||
              startResult.id ||
              startResult.runId ||
              sequenceRunId
          )
        : sequenceRunId;

    const jevSignal = resolveJevSignal('STARTED');
    const message = localizeMessage('started', locale);

    const evidence = buildReceiptEvidence({
      sequenceId,
      channel,
      recipient,
      consentState: consent.state,
      consentSource: consent.source,
      consentCheckedAt: consent.checkedAt,
      startedAt,
      sequenceRunId,
      sms023SequenceRef,
      locale,
      message,
      jevSignal,
    });

    emitTelemetry(ctx, 'followup_sequence.started', {
      action: ACTION_NAME,
      jevSignal,
      locale,
      sequenceRunId,
    });

    return {
      ok: true,
      action: ACTION_NAME,
      sequenceRunId,
      sequenceId,
      channel,
      recipient,
      startedAt,
      consentState: consent.state,
      locale,
      message,
      jevSignal,
      evidence,
      compensation: {
        type: 'sequence.cancel',
        target: sequenceRunId,
        sequenceId,
        async apply(compensationContext) {
          const compCtx = compensationContext || ctx;
          if (
            !compCtx.sms023 ||
            typeof compCtx.sms023.cancelSequence !== 'function'
          ) {
            const error = new Error(
              'followup_sequence.start compensation: sms023.cancelSequence dependency is unavailable'
            );
            error.code = 'DEPENDENCY_UNAVAILABLE';
            throw error;
          }
          return compCtx.sms023.cancelSequence({
            sequenceRunId,
            sequenceId,
            reason: 'compensation',
          });
        },
      },
    };
  })();

  IN_FLIGHT_STARTS.set(key, runPromise);
  try {
    return await runPromise;
  } finally {
    IN_FLIGHT_STARTS.delete(key);
  }
}

module.exports = {
  ACTION_NAME,
  CONSENT_STATES,
  LOCALES,
  JEV_SIGNALS,
  MESSAGES,
  DEFAULT_SEQUENCE_ID,
  DEFAULT_CHANNEL,
  DEFAULT_LOCALE,
  start,
  normalizeConsentState,
  normalizeLocale,
  localizeMessage,
  resolveJevSignal,
  isConsentGranted,
  buildReceiptEvidence,
};
