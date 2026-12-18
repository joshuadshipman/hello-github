'use strict';

const crypto = require('crypto');
const { normalizePhoneE164 } = require('../../identity/normalize');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Inbound SMS Webhook Route.
 *
 * Pass 2 (End-to-End Customer Journeys) hardening: this is the <5s SMS
 * link-handoff seam in the Caller/Buyer journey -- first touch arrives via
 * voice or webchat intake, the customer is handed an SMS link, and whatever
 * they text back has to land on the SAME conversation/lead/dispatch thread,
 * not a new orphaned one. Dedup is keyed on the provider MessageSid so a
 * retried webhook delivery (Twilio re-POSTs on anything but a fast 200)
 * never double-fires onInbound, never double-creates a lead, and never
 * double-books a dispatch ticket.
 */

const EMPTY_TWIML_RESPONSE = '<Response/>';

/**
 * Sends a static byte-identical empty TwiML response with HTTP 200.
 * Every execution branch (unrouted number, duplicate delivery, handler
 * error, success) must reply with exactly this body so Twilio never retries
 * and never reflects attacker-controlled text back into TwiML.
 *
 * @param {object} res - Express or plain HTTP response
 * @returns {any}
 */
function sendEmptyTwiml(res) {
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'text/xml');
  }
  if (typeof res.status === 'function') {
    res.status(200);
  } else {
    res.statusCode = 200;
  }
  if (typeof res.send === 'function') {
    return res.send(EMPTY_TWIML_RESPONSE);
  }
  return res.end(EMPTY_TWIML_RESPONSE);
}

/**
 * Computes the Twilio X-Twilio-Signature value for a request URL + params.
 *
 * @param {string} authToken
 * @param {string} url
 * @param {Record<string, string>} params
 * @returns {string} base64 HMAC-SHA1 signature
 */
function computeTwilioSignature(authToken, url, params = {}) {
  const sortedKeys = Object.keys(params).sort();
  let data = url || '';
  for (const key of sortedKeys) {
    data += key + params[key];
  }
  return crypto.createHmac('sha1', authToken || '').update(Buffer.from(data, 'utf-8')).digest('base64');
}

/**
 * Verifies an inbound Twilio signature using a constant-time comparison.
 * Fails closed: any missing input (token, url, or signature) is invalid.
 *
 * @param {object} args
 * @param {string} args.authToken
 * @param {string} args.url
 * @param {Record<string, string>} args.params
 * @param {string} args.signature
 * @returns {boolean}
 */
function verifyTwilioSignature({ authToken, url, params, signature } = {}) {
  if (!authToken || !url || !signature) {
    return false;
  }
  const expected = computeTwilioSignature(authToken, url, params);
  const bufA = Buffer.from(String(signature), 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves tenant ID from destination number using an injected number router.
 * Duck-types function, class-instance, and plain-map router shapes.
 *
 * @param {any} numberRouter
 * @param {string} normalizedTo
 * @param {string} rawTo
 * @returns {Promise<string|null>}
 */
async function resolveTenantFromRouter(numberRouter, normalizedTo, rawTo) {
  if (!numberRouter) return null;

  let result = null;
  try {
    if (typeof numberRouter === 'function') {
      result = await numberRouter(normalizedTo, rawTo);
    } else if (typeof numberRouter.resolveTenant === 'function') {
      result = await numberRouter.resolveTenant(normalizedTo);
      if (!result && rawTo && rawTo !== normalizedTo) {
        result = await numberRouter.resolveTenant(rawTo);
      }
    } else if (typeof numberRouter.resolve === 'function') {
      result = await numberRouter.resolve(normalizedTo);
      if (!result && rawTo && rawTo !== normalizedTo) {
        result = await numberRouter.resolve(rawTo);
      }
    } else if (typeof numberRouter.get === 'function') {
      result = await numberRouter.get(normalizedTo);
      if (!result && rawTo && rawTo !== normalizedTo) {
        result = await numberRouter.get(rawTo);
      }
    } else if (typeof numberRouter === 'object') {
      result = numberRouter[normalizedTo] || (rawTo ? numberRouter[rawTo] : null);
    }
  } catch (_) {
    return null;
  }

  if (!result) return null;
  if (typeof result === 'string') {
    const trimmed = result.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof result === 'object') {
    const tid = result.tenant_id || result.tenantId || result.id;
    if (typeof tid === 'string' && tid.trim().length > 0) {
      return tid.trim();
    }
  }
  return null;
}

/**
 * Builds the canonical dedup/idempotency key for an inbound SMS message.
 *
 * @param {string} messageSid
 * @returns {string}
 */
function buildIdempotencyKey(messageSid) {
  return `twilio:sms:${messageSid}`;
}

/**
 * Creates a stateful inbound-SMS service: tenant routing, signature
 * verification, idempotent dispatch, and cross-channel conversation
 * correlation.
 *
 * @param {object} [deps={}]
 * @param {any} [deps.numberRouter] - Resolves destination number -> tenantId
 * @param {Function} [deps.onInbound] - (tenantId, inbound) => Promise<any>
 * @param {any} [deps.conversationResolver] - Correlates phone -> existing conversation from voice/chat intake
 * @param {object} [deps.events] - Event log port with append(tenantId, event)
 * @param {object} [deps.clock] - Injected clock with iso()/now()
 * @param {boolean} [deps.requireSignature=true] - Fail-closed signature verification
 * @param {string} [deps.authToken] - Twilio auth token for signature verification
 * @param {string} [deps.publicBaseUrl] - Default request URL for signature verification
 * @param {Function} [deps.verifySignature] - Override signature verifier
 * @returns {object} Service instance
 */
function createInboundSmsService(deps = {}) {
  const numberRouter = deps.numberRouter || null;
  const onInbound = deps.onInbound || null;
  const conversationResolver = deps.conversationResolver || null;
  const events = deps.events || null;
  const clock = deps.clock || null;
  const requireSignature = deps.requireSignature !== false;
  const authToken = deps.authToken || deps.twilioAuthToken || null;
  const defaultUrl = deps.publicBaseUrl || deps.publicUrl || null;
  const verifySignatureFn = typeof deps.verifySignature === 'function' ? deps.verifySignature : verifyTwilioSignature;

  // In-flight + completed dispatch promises keyed by tenant+idempotency key.
  // Holding the PROMISE (not just a boolean) means concurrent duplicate
  // deliveries racing each other await the same single dispatch instead of
  // each independently deciding "not seen yet" and double-firing onInbound.
  const dedupeStore = new Map();

  function getNowIso() {
    if (clock && typeof clock.iso === 'function') return clock.iso();
    if (clock && typeof clock.now === 'function') {
      const val = clock.now();
      if (val instanceof Date) return val.toISOString();
      if (typeof val === 'number') return new Date(val).toISOString();
      if (typeof val === 'string') return new Date(val).toISOString();
    }
    return new Date().toISOString();
  }

  async function resolveConversation(tenantId, normalizedFrom, inbound) {
    if (!conversationResolver) return null;
    try {
      if (typeof conversationResolver === 'function') {
        return await conversationResolver(tenantId, normalizedFrom, inbound);
      }
      if (typeof conversationResolver.resolve === 'function') {
        return await conversationResolver.resolve(tenantId, normalizedFrom, inbound);
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  /**
   * Handles one inbound SMS delivery (already body-parsed Twilio params).
   *
   * @param {object} [params={}] - Raw Twilio webhook fields (To, From, Body, MessageSid, ...)
   * @returns {Promise<{status: string, twiml: string, result?: any, inbound?: object}>}
   */
  async function handleInbound(params = {}) {
    const rawTo = params.To || params.to || '';
    const rawFrom = params.From || params.from || '';
    const messageSid = params.MessageSid || params.SmsMessageSid || params.SmsSid || params.messageSid || '';
    const requestUrl = params.requestUrl || params.url || defaultUrl || '';
    const headers = params.headers || {};
    const signature = params.signature || headers['x-twilio-signature'] || headers['X-Twilio-Signature'] || null;

    if (requireSignature) {
      const sigParams = params.rawBody || { To: rawTo, From: rawFrom, Body: params.Body, MessageSid: messageSid };
      const valid = verifySignatureFn({ authToken, url: requestUrl, params: sigParams, signature });
      if (!valid) {
        return { status: 'REJECTED', reason: 'INVALID_SIGNATURE', twiml: EMPTY_TWIML_RESPONSE };
      }
    }

    const normalizedTo = normalizePhoneE164(rawTo) || (typeof rawTo === 'string' ? rawTo.trim() : '');
    const normalizedFrom = normalizePhoneE164(rawFrom) || (typeof rawFrom === 'string' ? rawFrom.trim() : '');

    const tenantId = await resolveTenantFromRouter(numberRouter, normalizedTo, rawTo);
    if (!tenantId) {
      // Unrouted destination number: reply 200 with empty TwiML, never dispatch.
      return { status: 'UNROUTED', twiml: EMPTY_TWIML_RESPONSE };
    }

    if (!messageSid || typeof messageSid !== 'string' || !messageSid.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'MessageSid is required for inbound SMS idempotency');
    }

    const idempotencyKey = buildIdempotencyKey(messageSid);
    const dedupeKey = `${tenantId}:${idempotencyKey}`;

    if (dedupeStore.has(dedupeKey)) {
      const result = await dedupeStore.get(dedupeKey);
      return { status: 'DUPLICATE', twiml: EMPTY_TWIML_RESPONSE, result };
    }

    const messageBody = params.Body !== undefined && params.Body !== null ? String(params.Body) : '';

    const inbound = {
      idempotency_key: idempotencyKey,
      channel: 'SMS',
      type: 'message.received',
      tenant_id: tenantId,
      message_id: messageSid,
      from: normalizedFrom,
      to: normalizedTo,
      body: messageBody,
      conversation_id: null,
      occurred_at: getNowIso()
    };

    const dispatchPromise = (async () => {
      // Cross-file journey seam: correlate this SMS reply back to the
      // voice/webchat conversation that triggered the SMS link handoff, so
      // the reply continues the same lead/dispatch/fulfillment thread.
      const conversation = await resolveConversation(tenantId, normalizedFrom, inbound);
      if (conversation && conversation.conversation_id) {
        inbound.conversation_id = conversation.conversation_id;
      }

      if (events && typeof events.append === 'function') {
        await events.append(tenantId, {
          schema_version: 1,
          event_id: `evt_sms_in_${messageSid}`,
          type: 'sms.inbound_received',
          channel: 'SMS',
          tenant_id: tenantId,
          conversation_id: inbound.conversation_id,
          occurred_at: inbound.occurred_at,
          payload: { message_id: messageSid, from: normalizedFrom, to: normalizedTo }
        });
      }

      if (typeof onInbound === 'function') {
        return await onInbound(tenantId, inbound);
      }
      return { handled: true, message_id: messageSid };
    })();

    dedupeStore.set(dedupeKey, dispatchPromise);

    let result;
    try {
      result = await dispatchPromise;
    } catch (err) {
      // A hard failure (not a duplicate) must not permanently poison the
      // dedup store -- a genuine provider retry after a transient error
      // should be allowed to try again.
      dedupeStore.delete(dedupeKey);
      throw err;
    }

    return { status: 'RECEIVED', twiml: EMPTY_TWIML_RESPONSE, result, inbound };
  }

  function clearDedupeStore() {
    dedupeStore.clear();
  }

  return {
    handleInbound,
    clearDedupeStore
  };
}

/**
 * Creates an Express router exposing the inbound Twilio SMS webhook.
 * Always responds 200 with empty TwiML, even when the handler throws.
 *
 * @param {object} service - Instance returned by createInboundSmsService
 * @param {object} [options={}]
 * @param {string} [options.path='/twilio/sms/inbound']
 * @returns {import('express').Router}
 */
function createInboundSmsRouter(service, options = {}) {
  const express = require('express');
  const router = express.Router();
  router.use(express.urlencoded({ extended: false }));

  router.post(options.path || '/twilio/sms/inbound', async (req, res) => {
    try {
      await service.handleInbound({
        ...req.body,
        headers: req.headers,
        requestUrl: options.publicBaseUrl
      });
    } catch (_) {
      // Byte-identical contract: errors never change the HTTP response shape.
    }
    return sendEmptyTwiml(res);
  });

  return router;
}

module.exports = {
  createInboundSmsService,
  createInboundSmsRouter,
  resolveTenantFromRouter,
  computeTwilioSignature,
  verifyTwilioSignature,
  buildIdempotencyKey,
  sendEmptyTwiml,
  EMPTY_TWIML_RESPONSE
};
