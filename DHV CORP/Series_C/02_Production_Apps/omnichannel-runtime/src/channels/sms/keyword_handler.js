'use strict';

/**
 * SMS Keyword Handler (OMNI-SMS-006)
 *
 * Processes inbound control keywords (STOP and equivalents):
 * 1. Revokes SMS consent across all purposes with keyword provenance evidence.
 * 2. Invokes the onRevoked callback hook to cancel active sequences and scheduled outreach.
 * 3. Enforces tenant opt-out confirmation policy:
 *    - PROVIDER (default): Sends nothing because carrier-side handling confirms automatically.
 *    - RUNTIME: Sends exactly one confirmation message via sender.sendOptOutConfirmation().
 *
 * Invariants:
 * - Deterministic: Pure domain logic without ambient state or external API bindings.
 * - Zero cognitive/generative loop: No dynamic text synthesis or model calls.
 * - Clean-room: Zero ambient environment access, zero logging.
 */

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Default fixed message text sent when RUNTIME confirmation mode is configured.
 */
const DEFAULT_OPT_OUT_CONFIRMATION_TEXT =
  'You have successfully been unsubscribed and will receive no further messages. Reply START to resubscribe.';

/**
 * Handles STOP-class opt-out keywords.
 *
 * @param {object} params
 * @param {string} params.messageSid - Provider message SID of the inbound message
 * @param {string} params.from - E.164 phone number of the sender opting out
 * @param {object} params.tenant - Tenant record containing id and settings
 * @param {object} params.consent - Consent service instance with revoke()
 * @param {Function} [params.onRevoked] - Hook called when consent is revoked
 * @param {object} [params.sender] - Outbound SMS sender with sendOptOutConfirmation()
 * @param {object} [params.conversation] - Optional in-flight journey/conversation context
 *   (e.g. an active ACORD/dispatch-ticket SMS link handoff). Threaded through so callers
 *   can correlate and cancel the correct journey rather than only the correct phone number.
 * @returns {Promise<object>} Processing outcome summary
 */
async function handleStop({ messageSid, from, tenant, consent, onRevoked, sender, conversation } = {}) {
  const tenantId = tenant?.id || tenant?.tenant_id;
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'tenant.id must be a non-empty string'
    );
  }

  if (!from || typeof from !== 'string' || !from.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'from must be a non-empty string'
    );
  }

  if (!consent || typeof consent.revoke !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'consent service with revoke() is required'
    );
  }

  const conversationId = conversation?.conversation_id || conversation?.id || undefined;

  // 1. Revoke consent for all purposes on SMS channel with keyword evidence
  await consent.revoke(tenantId, {
    identifier: from,
    channel: 'SMS',
    evidence: {
      type: 'INBOUND_KEYWORD',
      message_sid: messageSid || null,
      text: 'STOP keyword opt-out received',
      text_version: '1.0'
    },
    conversationId
  });

  // 2. Cancel pending sequences or callbacks via injected hook. conversationId is
  // included so the hook can cancel the specific in-flight journey (e.g. an
  // outstanding ACORD/dispatch-ticket SMS link handoff) rather than only matching
  // on phone number, which can span multiple concurrent journeys for the same sender.
  if (typeof onRevoked === 'function') {
    await onRevoked({ from, tenantId, conversationId, messageSid: messageSid || null });
  }

  // 3. Confirmation policy evaluation
  const mode = tenant?.settings?.opt_out_confirmation || 'PROVIDER';
  let confirmationResult = null;

  if (mode === 'RUNTIME') {
    if (!sender || typeof sender.sendOptOutConfirmation !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'sender with sendOptOutConfirmation() is required for RUNTIME confirmation mode'
      );
    }

    const confirmationBody =
      tenant?.settings?.opt_out_text || DEFAULT_OPT_OUT_CONFIRMATION_TEXT;

    confirmationResult = await sender.sendOptOutConfirmation(tenantId, {
      to: from,
      from: tenant?.smsNumber || tenant?.settings?.from_number || undefined,
      body: confirmationBody,
      conversationId,
      idempotencyKey: `optout_confirm_${messageSid || from}`
    });
  }

  return {
    revoked: true,
    mode,
    conversation_id: conversationId || null,
    confirmation_sent: mode === 'RUNTIME',
    confirmation: confirmationResult
  };
}

/**
 * Canonical English and Spanish disclosure statements for HELP replies.
 */
const MSG_DATA_RATES_EN = 'Msg&data rates may apply. Reply STOP to opt out.';
const MSG_DATA_RATES_ES = 'Pueden aplicar tarifas de mensajes y datos. Responda STOP para cancelar.';

/**
 * Builds static, tenant-specific help text for SMS in English or Spanish.
 * Covers all four contact combinations:
 * 1. Both phone and email
 * 2. Phone only
 * 3. Email only
 * 4. Neither phone nor email
 *
 * @param {object} options
 * @param {string} [options.businessName='Support'] - Business or organization display name
 * @param {string|null} [options.supportPhone] - Customer support phone number
 * @param {string|null} [options.supportEmail] - Customer support email address
 * @param {string} [options.locale='en'] - Conversation locale ('en' or 'es')
 * @returns {string} Static help text (guaranteed <= 320 characters)
 */
function buildHelpText({ businessName, supportPhone, supportEmail, locale = 'en' } = {}) {
  const name = businessName && typeof businessName === 'string' && businessName.trim()
    ? businessName.trim()
    : 'Support';

  const phone = supportPhone && typeof supportPhone === 'string' && supportPhone.trim()
    ? supportPhone.trim()
    : null;

  const email = supportEmail && typeof supportEmail === 'string' && supportEmail.trim()
    ? supportEmail.trim()
    : null;

  const isSpanish = typeof locale === 'string' && locale.toLowerCase().startsWith('es');

  let text;
  if (isSpanish) {
    if (phone && email) {
      text = `${name}: Para ayuda, llame al ${phone} o escriba a ${email}. ${MSG_DATA_RATES_ES}`;
    } else if (phone) {
      text = `${name}: Para ayuda, llame al ${phone}. ${MSG_DATA_RATES_ES}`;
    } else if (email) {
      text = `${name}: Para ayuda, escriba a ${email}. ${MSG_DATA_RATES_ES}`;
    } else {
      text = `${name}: Para ayuda, responda a este mensaje. ${MSG_DATA_RATES_ES}`;
    }
  } else {
    if (phone && email) {
      text = `${name}: For help, call ${phone} or email ${email}. ${MSG_DATA_RATES_EN}`;
    } else if (phone) {
      text = `${name}: For help, call ${phone}. ${MSG_DATA_RATES_EN}`;
    } else if (email) {
      text = `${name}: For help, email ${email}. ${MSG_DATA_RATES_EN}`;
    } else {
      text = `${name}: For help, reply to this message. ${MSG_DATA_RATES_EN}`;
    }
  }

  if (text.length > 320) {
    text = text.slice(0, 320);
  }

  return text;
}

/**
 * Handles HELP-class inbound keyword messages.
 *
 * @param {object} params
 * @param {string} params.messageSid - Inbound message SID
 * @param {string} params.from - Inbound sender phone number
 * @param {object} params.tenant - Tenant record with id and settings
 * @param {object} [params.conversation] - Optional conversation context
 * @param {object} params.sender - Outbound SMS sender instance with send()
 * @param {string} [params.locale] - Explicit locale override
 * @returns {Promise<object>} Processing outcome summary
 */
async function handleHelp({ messageSid, from, tenant, conversation, sender, locale } = {}) {
  const tenantId = tenant?.id || tenant?.tenant_id;
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'tenant.id must be a non-empty string'
    );
  }

  if (!from || typeof from !== 'string' || !from.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'from must be a non-empty string'
    );
  }

  if (!sender || typeof sender.send !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'sender with send() is required'
    );
  }

  const businessName =
    tenant?.businessName ||
    tenant?.name ||
    tenant?.settings?.business_name ||
    'Support';

  const supportPhone =
    tenant?.supportPhone ||
    tenant?.settings?.support_phone ||
    null;

  const supportEmail =
    tenant?.supportEmail ||
    tenant?.settings?.support_email ||
    null;

  const resolvedLocale =
    locale ||
    conversation?.locale ||
    tenant?.settings?.locale ||
    'en';

  const helpText = buildHelpText({
    businessName,
    supportPhone,
    supportEmail,
    locale: resolvedLocale
  });

  const sendReceipt = await sender.send(tenantId, {
    to: from,
    from: tenant?.smsNumber || tenant?.settings?.from_number || undefined,
    body: helpText,
    purpose: 'TRANSACTIONAL',
    replyToEventId: messageSid || undefined,
    conversationId: conversation?.conversation_id || conversation?.id || undefined,
    sessionId: conversation?.session_id || undefined,
    // Keyed on messageSid/from only (no Date.now()) so a duplicate webhook delivery
    // of the same inbound HELP message is deduped by the sender instead of sending twice.
    idempotencyKey: `help_${messageSid || from}`
  });

  return {
    sent: true,
    body: helpText,
    receipt: sendReceipt
  };
}
/**
 * Canonical English and Spanish re-opt-in confirmation templates (<= 160 characters before business name).
 */
const START_CONFIRMATION_EN =
  'You have re-subscribed to messages from {businessName}. Reply HELP for help, STOP to cancel. Msg&data rates may apply.';
const START_CONFIRMATION_ES =
  'Se ha vuelto a suscribir a los mensajes de {businessName}. Responda HELP para ayuda o STOP para cancelar. Aplican tarifas.';

const DEFAULT_START_CONFIRMATION_EN = START_CONFIRMATION_EN;
const DEFAULT_START_CONFIRMATION_ES = START_CONFIRMATION_ES;

/**
 * Builds static re-opt-in confirmation text in English or Spanish.
 *
 * @param {object} options
 * @param {string} [options.businessName='Support'] - Business or organization display name
 * @param {string} [options.locale='en'] - Conversation locale ('en' or 'es')
 * @returns {string} Confirmation text
 */
function buildStartConfirmationText({ businessName, locale = 'en' } = {}) {
  const name = businessName && typeof businessName === 'string' && businessName.trim()
    ? businessName.trim()
    : 'Support';

  const isSpanish = typeof locale === 'string' && locale.toLowerCase().startsWith('es');
  const template = isSpanish ? START_CONFIRMATION_ES : START_CONFIRMATION_EN;

  return template.replace('{businessName}', name);
}

/**
 * Handles START-class inbound re-opt-in keyword messages.
 * Grants TRANSACTIONAL consent with keyword provenance evidence and sends
 * exactly one confirmation message.
 *
 * Under TCPA and CTIA rules, inbound keyword re-opt-in restores transactional
 * communications only; promotional/marketing consent requires affirmative opt-in
 * with web-form evidence and cannot be granted via keyword.
 *
 * @param {object} params
 * @param {string} params.messageSid - Inbound message SID
 * @param {string} params.from - Inbound sender phone number
 * @param {object} params.tenant - Tenant record with id and settings
 * @param {object} params.consent - Consent service instance with grant()
 * @param {object} [params.sender] - Outbound SMS sender instance with send()
 * @param {string} [params.locale='en'] - Conversation locale ('en' or 'es')
 * @param {object} [params.conversation] - Optional conversation context
 * @returns {Promise<object>} Processing outcome summary
 */
async function handleStart({ messageSid, from, tenant, consent, sender, locale = 'en', conversation } = {}) {
  const tenantId = tenant?.id || tenant?.tenant_id;
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'tenant.id must be a non-empty string'
    );
  }

  if (!from || typeof from !== 'string' || !from.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'from must be a non-empty string'
    );
  }

  if (!consent || typeof consent.grant !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'consent service with grant() is required'
    );
  }

  // 1. Grant TRANSACTIONAL consent with keyword provenance evidence.
  // Re-opt-in via keyword restores transactional communications only.
  const grantResult = await consent.grant(tenantId, {
    identifier: from,
    channel: 'SMS',
    purpose: 'TRANSACTIONAL',
    evidence: {
      type: 'INBOUND_KEYWORD',
      message_sid: messageSid || null,
      text: 'START',
      text_version: '1.0'
    },
    conversationId: conversation?.conversation_id || conversation?.id || undefined
  });

  // 2. Build static confirmation message
  const businessName =
    tenant?.businessName ||
    tenant?.name ||
    tenant?.settings?.business_name ||
    'Support';

  const resolvedLocale =
    locale ||
    conversation?.locale ||
    tenant?.settings?.locale ||
    'en';

  const confirmationText = buildStartConfirmationText({
    businessName,
    locale: resolvedLocale
  });

  // 3. Send at most one confirmation message if sender is provided
  let sendReceipt = null;
  const shouldSendConfirmation = tenant?.settings?.start_confirmation !== false;
  if (shouldSendConfirmation && sender && typeof sender.send === 'function') {
    sendReceipt = await sender.send(tenantId, {
      to: from,
      from: tenant?.smsNumber || tenant?.settings?.from_number || undefined,
      body: confirmationText,
      purpose: 'TRANSACTIONAL',
      replyToEventId: messageSid || undefined,
      conversationId: conversation?.conversation_id || conversation?.id || undefined,
      sessionId: conversation?.session_id || undefined,
      idempotencyKey: `start_confirm_${messageSid || from}`
    });
  }

  return {
    granted: true,
    purpose: 'TRANSACTIONAL',
    consent: grantResult,
    confirmation_sent: sendReceipt !== null,
    body: confirmationText,
    receipt: sendReceipt
  };
}

module.exports = {
  handleStop,
  handleHelp,
  handleStart,
  buildHelpText,
  buildStartConfirmationText,
  DEFAULT_OPT_OUT_CONFIRMATION_TEXT,
  START_CONFIRMATION_EN,
  START_CONFIRMATION_ES,
  DEFAULT_START_CONFIRMATION_EN,
  DEFAULT_START_CONFIRMATION_ES,
  MSG_DATA_RATES_EN,
  MSG_DATA_RATES_ES
};
