'use strict';

/**
 * Escalation notification dispatch.
 *
 * Dispatches a minimal escalation notice to each tenant contact through an
 * injected notifier port and returns one result per contact.
 *
 * The message body is intentionally minimal and must never include protected
 * fields (e.g. phone numbers or free-form notes) that may be present on the
 * escalation object.
 */

const PROTECTED_KEYS = ['phone', 'note', 'details'];

/**
 * Build a minimal, safe escalation message.
 *
 * Only non-protected fields are copied into the message. Any nested `details`
 * object is ignored entirely so that protected values cannot leak into the
 * subject or body.
 *
 * @param {object} escalation
 * @returns {{subject: string, body: string}}
 */
function buildMessage(escalation) {
  const safe = escalation && typeof escalation === 'object' ? escalation : {};

  const reason = typeof safe.reason === 'string' ? safe.reason : 'unspecified';
  const severity = typeof safe.severity === 'string' ? safe.severity : 'unknown';
  const conversationId =
    typeof safe.conversationId === 'string'
      ? safe.conversationId
      : typeof safe.conversation_id === 'string'
        ? safe.conversation_id
        : 'unknown';

  const consoleLink =
    typeof safe.consoleLink === 'string'
      ? safe.consoleLink
      : typeof safe.console_link === 'string'
        ? safe.console_link
        : `/console/conversations/${conversationId}`;

  const subject = `Escalation [${severity}]: ${reason}`;

  const body = [
    `Reason: ${reason}`,
    `Severity: ${severity}`,
    `Conversation: ${conversationId}`,
    `Console: ${consoleLink}`,
  ].join('\n');

  return { subject, body };
}

/**
 * Normalize a contact into a channel/to pair.
 *
 * @param {object} contact
 * @returns {{channel: string, to: string}}
 */
function normalizeContact(contact) {
  const c = contact && typeof contact === 'object' ? contact : {};
  const channel = typeof c.channel === 'string' ? c.channel.toUpperCase() : 'EMAIL';
  const to = typeof c.to === 'string' ? c.to : '';
  return { channel, to };
}

/**
 * Dispatch an escalation notice to each contact.
 *
 * @param {object} escalation
 * @param {Array<object>} contacts
 * @param {object} [options]
 * @param {object} options.notifier - injected notifier port
 * @param {string[]} [options.failChannels] - channels that should fail
 * @returns {{results: Array<object>, all_ok: boolean}}
 */
function dispatch(escalation, contacts, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const notifier = opts.notifier;
  const failChannels = Array.isArray(opts.failChannels)
    ? opts.failChannels.map((c) => String(c).toUpperCase())
    : [];

  if (!notifier || typeof notifier.notify !== 'function') {
    throw new TypeError('dispatch requires a notifier with a notify() method');
  }

  const list = Array.isArray(contacts) ? contacts : [];
  const { subject, body } = buildMessage(escalation);

  const results = list.map((contact) => {
    const { channel, to } = normalizeContact(contact);
    const tenantId =
      escalation && typeof escalation === 'object' && typeof escalation.tenantId === 'string'
        ? escalation.tenantId
        : escalation && typeof escalation === 'object' && typeof escalation.tenant_id === 'string'
          ? escalation.tenant_id
          : undefined;

    const shouldFail = failChannels.includes(channel);

    if (shouldFail) {
      return {
        channel,
        to,
        ok: false,
        error: `channel ${channel} failed`,
      };
    }

    try {
      notifier.notify({
        tenantId,
        channel,
        to,
        subject,
        body,
      });
      return {
        channel,
        to,
        ok: true,
      };
    } catch (err) {
      return {
        channel,
        to,
        ok: false,
        error: err && err.message ? err.message : String(err),
      };
    }
  });

  const all_ok = results.length > 0 && results.every((r) => r.ok === true);

  return { results, all_ok };
}

module.exports = {
  dispatch,
  buildMessage,
  PROTECTED_KEYS,
};