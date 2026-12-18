'use strict';

// windowsHide: true

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { normalizePhoneE164 } = require('../../identity/normalize');
const { isE164 } = require('../voice/transfer');
const { placeCall: defaultPlaceCall } = require('../voice/outbound');

const CONSENT_TEXT = 'By clicking Call Me, you agree to receive an automated voice call from Agent Angel to discuss your inquiry';
const CONSENT_VERSION = '1.0';
const EVIDENCE_SOURCE = 'WEB_FORM';

const CALLBACK_STATES = Object.freeze({
  REQUESTED: 'requested',
  CONNECTED: 'connected',
  FAILED: 'failed'
});

const TERMINAL_CALLBACK_STATES = Object.freeze([
  CALLBACK_STATES.CONNECTED,
  CALLBACK_STATES.FAILED
]);

const ACTIVE_CALLBACK_STATES = Object.freeze([
  CALLBACK_STATES.REQUESTED,
  CALLBACK_STATES.CONNECTED
]);

/**
 * Maps Twilio provider CallStatus to normalized chat callback status.
 *
 * @param {string} providerStatus - Raw CallStatus from Twilio webhook
 * @returns {'requested'|'connected'|'failed'}
 */
function mapProviderStatusToCallbackState(providerStatus) {
  const norm = String(providerStatus || '').toLowerCase().trim();
  switch (norm) {
    case 'in-progress':
    case 'answered':
    case 'completed':
      return CALLBACK_STATES.CONNECTED;
    case 'busy':
    case 'failed':
    case 'no-answer':
    case 'canceled':
      return CALLBACK_STATES.FAILED;
    case 'queued':
    case 'initiated':
    case 'ringing':
    default:
      return CALLBACK_STATES.REQUESTED;
  }
}

/**
 * Creates the Chat "Call me" voice callback service.
 *
 * @param {Object} [deps={}] - Injected dependencies
 * @param {Object} deps.consentService - Consent service implementing grant() and state()
 * @param {Object} deps.twilio - Twilio client implementing createCall()
 * @param {Function} [deps.placeCallFn] - Outbound call dispatcher (defaults to placeCall)
 * @param {Object} [deps.repos] - Repositories map containing callbacks / idempotency_keys
 * @param {Object} [deps.events] - Event log port with append()
 * @param {Object} [deps.clock] - Clock instance
 * @param {Object} [deps.config] - Configuration (publicBaseUrl, from, etc.)
 * @param {Function} [deps.dncCheck] - Optional Do-Not-Contact check
 * @param {Function} [deps.quietHoursCheck] - Optional Quiet Hours check
 * @returns {Object} Callback service instance
 */
function createChatCallbackService(deps = {}) {
  const consentService = deps.consentService || null;
  const twilio = deps.twilio || null;
  const placeCallFn = deps.placeCallFn || defaultPlaceCall;
  const repos = deps.repos || null;
  const events = deps.events || null;
  const clock = deps.clock || null;
  const config = deps.config || {};
  const dncCheck = deps.dncCheck || null;
  const quietHoursCheck = deps.quietHoursCheck || null;

  // In-memory fallback stores for callbacks
  const callbacksByCallSid = new Map();
  const callbacksByConversationId = new Map();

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

  /**
   * Validates and normalizes phone number to strict E.164.
   *
   * @param {string} phone
   * @returns {string} Normalized E.164 phone string
   * @throws {OmniError} VALIDATION_FAILED if invalid
   */
  function validatePhoneNumber(phone) {
    if (!phone || typeof phone !== 'string' || !phone.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Phone number is required');
    }
    const normalized = normalizePhoneE164(phone.trim());
    if (!normalized || !isE164(normalized)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Phone number "${phone}" is not a valid E.164 phone number`
      );
    }
    return normalized;
  }

  /**
   * Looks up an existing callback record for a conversation via repo or in-memory fallback.
   *
   * @param {string} tenantId
   * @param {string} conversationId
   * @returns {Promise<Object|null>}
   */
  async function findExistingRecordForConversation(tenantId, conversationId) {
    const cached = callbacksByConversationId.get(`${tenantId}:${conversationId}`);
    if (cached) return cached;

    if (repos?.callbacks && typeof repos.callbacks.query === 'function') {
      const results = await repos.callbacks.query(tenantId, {
        where: { conversation_id: conversationId },
        orderBy: { field: 'createdAt', direction: 'desc' },
        limit: 1
      });
      if (results && results.length > 0) return results[0];
    }

    return null;
  }

  /**
   * Requests a voice callback for an existing chat conversation.
   *
   * Re-entrant/idempotent against the webchat "Call Me" button: if an active
   * (requested/connected) callback already exists for this conversation, the
   * existing record is returned instead of re-granting consent and placing a
   * second outbound call, so a double-click or UI retry during intake cannot
   * fan out into duplicate voice/dispatch journeys downstream.
   *
   * @param {Object} params
   * @param {string} [params.tenantId='default']
   * @param {string} params.conversationId
   * @param {string} params.phone
   * @param {boolean} [params.confirmed=false]
   * @returns {Promise<Object>}
   */
  async function requestCallback(params = {}) {
    const tenantId = params.tenantId || 'default';
    const conversationId = params.conversationId;
    const phone = params.phone;
    const confirmed = Boolean(params.confirmed);

    if (!conversationId || typeof conversationId !== 'string' || !conversationId.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId is required');
    }

    const cleanPhone = validatePhoneNumber(phone);

    // Confirmation gate: If requester has not confirmed the number, prompt for confirmation
    if (!confirmed) {
      return {
        status: 'CONFIRMATION_REQUIRED',
        phone: cleanPhone,
        conversationId,
        message: `Please confirm that you want Agent Angel to call you at ${cleanPhone}`
      };
    }

    const existing = await findExistingRecordForConversation(tenantId, conversationId);
    if (existing && ACTIVE_CALLBACK_STATES.includes(existing.status) && existing.phone === cleanPhone) {
      return {
        status: existing.status,
        callSid: existing.callSid || existing.call_sid,
        phone: existing.phone,
        conversationId,
        createdAt: existing.createdAt,
        deduped: true
      };
    }

    // Record VOICE consent with WEB_FORM evidence
    if (!consentService || typeof consentService.grant !== 'function') {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'consentService with grant() is required for voice callback'
      );
    }

    const consentRecord = await consentService.grant(tenantId, {
      identifier: cleanPhone,
      channel: 'VOICE',
      purpose: 'TRANSACTIONAL',
      evidence: {
        source: EVIDENCE_SOURCE,
        text: CONSENT_TEXT,
        text_version: CONSENT_VERSION
      },
      conversationId
    });

    // Call placeCall attaching to the exact same conversationId
    const callResult = await placeCallFn({
      tenantId,
      toNumber: cleanPhone,
      purpose: 'TRANSACTIONAL',
      conversationId,
      config,
      twilio,
      consentService,
      dncCheck,
      quietHoursCheck,
      clock,
      repos
    });

    const callSid = callResult.call_sid;
    const nowIso = getNowIso();

    const record = {
      callback_id: callSid,
      tenantId,
      tenant_id: tenantId,
      conversationId,
      conversation_id: conversationId,
      phone: cleanPhone,
      callSid,
      call_sid: callSid,
      status: CALLBACK_STATES.REQUESTED,
      consentId: consentRecord?.consent_id || null,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    // Store in repo or in-memory
    if (repos?.callbacks && typeof repos.callbacks.put === 'function') {
      await repos.callbacks.put(tenantId, record);
    }
    callbacksByCallSid.set(`${tenantId}:${callSid}`, record);
    callbacksByConversationId.set(`${tenantId}:${conversationId}`, record);

    // Emit event if events port is available
    if (events && typeof events.append === 'function') {
      await events.append(tenantId, {
        schema_version: 1,
        event_id: `evt_cb_req_${callSid}`,
        type: 'chat.callback_requested',
        channel: 'CHAT',
        tenant_id: tenantId,
        conversation_id: conversationId,
        occurred_at: nowIso,
        payload: {
          call_sid: callSid,
          phone: cleanPhone,
          status: CALLBACK_STATES.REQUESTED
        }
      });
    }

    return {
      status: CALLBACK_STATES.REQUESTED,
      callSid,
      phone: cleanPhone,
      conversationId,
      createdAt: nowIso
    };
  }

  /**
   * Updates callback status exclusively based on provider webhook callbacks.
   *
   * Twilio may deliver status webhooks out of order or more than once. Once a
   * callback has reached a terminal state (connected/failed), a late-arriving
   * non-terminal status (e.g. a delayed "ringing"/"queued" retry) is ignored
   * rather than regressing the record back to "requested" -- that regression
   * would make the voice journey look pending again and could trigger a
   * duplicate dispatch ticket / fulfillment step downstream.
   *
   * @param {Object} params
   * @param {string} [params.tenantId='default']
   * @param {string} params.callSid
   * @param {string} params.CallStatus
   * @returns {Promise<Object>}
   */
  async function handleProviderCallback(params = {}) {
    const tenantId = params.tenantId || params.tenant || 'default';
    const callSid = params.callSid || params.CallSid;
    const providerStatus = params.CallStatus || params.callStatus || params.status;

    if (!callSid || typeof callSid !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'callSid is required');
    }

    // Retrieve callback record
    let record = null;
    if (repos?.callbacks && typeof repos.callbacks.get === 'function') {
      record = await repos.callbacks.get(tenantId, callSid);
    }
    if (!record) {
      record = callbacksByCallSid.get(`${tenantId}:${callSid}`);
    }

    if (!record) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `No voice callback record found for callSid "${callSid}"`
      );
    }

    const previousStatus = record.status;
    const mappedStatus = mapProviderStatusToCallbackState(providerStatus);
    const isRegressionFromTerminal =
      TERMINAL_CALLBACK_STATES.includes(previousStatus) &&
      !TERMINAL_CALLBACK_STATES.includes(mappedStatus);
    const nextStatus = isRegressionFromTerminal ? previousStatus : mappedStatus;
    const nowIso = getNowIso();

    record.status = nextStatus;
    record.providerStatus = providerStatus;
    record.updatedAt = nowIso;

    if (repos?.callbacks && typeof repos.callbacks.put === 'function') {
      await repos.callbacks.put(tenantId, record);
    }
    callbacksByCallSid.set(`${tenantId}:${callSid}`, record);
    callbacksByConversationId.set(`${tenantId}:${record.conversationId}`, record);

    // Emit status updated event
    if (events && typeof events.append === 'function') {
      await events.append(tenantId, {
        schema_version: 1,
        event_id: `evt_cb_upd_${callSid}_${Date.now()}`,
        type: 'chat.callback_status_updated',
        channel: 'CHAT',
        tenant_id: tenantId,
        conversation_id: record.conversationId,
        occurred_at: nowIso,
        payload: {
          call_sid: callSid,
          status: nextStatus,
          previous_status: previousStatus,
          provider_status: providerStatus
        }
      });
    }

    return {
      callSid,
      conversationId: record.conversationId,
      status: nextStatus,
      previousStatus,
      providerStatus
    };
  }

  /**
   * Retrieves current callback status by conversationId or callSid.
   *
   * @param {string} [tenantId='default']
   * @param {Object} query
   * @param {string} [query.conversationId]
   * @param {string} [query.callSid]
   * @returns {Promise<Object>}
   */
  async function getCallbackStatus(tenantId = 'default', query = {}) {
    const { conversationId, callSid } = query;

    if (callSid) {
      let record = null;
      if (repos?.callbacks && typeof repos.callbacks.get === 'function') {
        record = await repos.callbacks.get(tenantId, callSid);
      }
      if (!record) {
        record = callbacksByCallSid.get(`${tenantId}:${callSid}`);
      }
      if (record) return record;
    }

    if (conversationId) {
      let record = callbacksByConversationId.get(`${tenantId}:${conversationId}`);
      if (record) return record;

      if (repos?.callbacks && typeof repos.callbacks.query === 'function') {
        const results = await repos.callbacks.query(tenantId, {
          where: { conversation_id: conversationId },
          orderBy: { field: 'createdAt', direction: 'desc' },
          limit: 1
        });
        if (results && results.length > 0) return results[0];
      }
    }

    throw new OmniError(ERROR_CODES.NOT_FOUND, 'Callback record not found');
  }

  return {
    requestCallback,
    handleProviderCallback,
    getCallbackStatus,
    validatePhoneNumber,
    mapProviderStatusToCallbackState
  };
}

/**
 * Creates an Express router exposing chat callback REST endpoints.
 *
 * @param {Object} callbackService
 * @param {Object} [options={}]
 * @returns {import('express').Router}
 */
function createChatCallbackRouter(callbackService, options = {}) {
  const express = require('express');
  const router = express.Router();
  const originGuard = options.originGuard || ((req, res, next) => next());

  router.post('/chat/callback/request', originGuard, async (req, res, next) => {
    try {
      const body = req.body || {};
      const result = await callbackService.requestCallback({
        tenantId: body.tenant_id || body.tenantId || 'default',
        conversationId: body.conversation_id || body.conversationId,
        phone: body.phone,
        confirmed: body.confirmed
      });
      res.status(result.status === 'CONFIRMATION_REQUIRED' ? 200 : 201).json(result);
    } catch (err) {
      if (err instanceof OmniError) {
        return res.status(err.code === 'VALIDATION_FAILED' ? 400 : 403).json({
          error: err.code,
          message: err.message,
          details: err.details
        });
      }
      next(err);
    }
  });

  router.post('/chat/callback/provider-status', async (req, res, next) => {
    try {
      const body = req.body || {};
      const result = await callbackService.handleProviderCallback({
        tenantId: body.tenant_id || body.tenantId || req.query.tenant || 'default',
        callSid: body.CallSid || body.callSid,
        CallStatus: body.CallStatus || body.callStatus
      });
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof OmniError) {
        return res.status(err.code === 'NOT_FOUND' ? 404 : 400).json({
          error: err.code,
          message: err.message
        });
      }
      next(err);
    }
  });

  router.get('/chat/callback/status', originGuard, async (req, res, next) => {
    try {
      const tenantId = req.query.tenant_id || req.query.tenantId || 'default';
      const conversationId = req.query.conversation_id || req.query.conversationId;
      const callSid = req.query.call_sid || req.query.callSid;
      const result = await callbackService.getCallbackStatus(tenantId, {
        conversationId,
        callSid
      });
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof OmniError) {
        return res.status(err.code === 'NOT_FOUND' ? 404 : 400).json({
          error: err.code,
          message: err.message
        });
      }
      next(err);
    }
  });

  return router;
}

module.exports = {
  createChatCallbackService,
  createChatCallbackRouter,
  mapProviderStatusToCallbackState,
  CONSENT_TEXT,
  CONSENT_VERSION,
  EVIDENCE_SOURCE,
  CALLBACK_STATES
};

