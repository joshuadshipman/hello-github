'use strict';

const express = require('express');

const VOICE_CHANNEL = 'VOICE';
const STREAM_URL = 'wss://voice.example.com/twilio/voice/stream';

const APOLOGY_EN = 'We are sorry, but we could not route your call.';
const APOLOGY_ES = 'Lo sentimos, pero no pudimos enrutar su llamada.';

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeFrom(from) {
  if (from == null) {
    return '';
  }
  const raw = String(from).trim();
  if (raw === '') {
    return '';
  }
  if (raw.startsWith('+')) {
    return raw;
  }
  if (raw.startsWith('00')) {
    return `+${raw.slice(2)}`;
  }
  if (raw.startsWith('0')) {
    return `+1${raw.slice(1)}`;
  }
  return raw;
}

function buildUnknownDidTwiml() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `<Say language="en-US">${escapeXml(APOLOGY_EN)}</Say>`,
    `<Say language="es-MX">${escapeXml(APOLOGY_ES)}</Say>`,
    '<Hangup/>',
    '</Response>',
  ].join('');
}

function buildStreamTwiml({ token, tenantId, conversationId }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    '<Connect>',
    `<Stream url="${escapeXml(STREAM_URL)}">`,
    `<Parameter name="auth" value="${escapeXml(token)}"/>`,
    `<Parameter name="tenant_id" value="${escapeXml(tenantId)}"/>`,
    `<Parameter name="conversation_id" value="${escapeXml(conversationId)}"/>`,
    '</Stream>',
    '</Connect>',
    '</Response>',
  ].join('');
}

function createInboundVoiceRoute(deps) {
  const {
    signatureMiddleware,
    didRouter,
    identity,
    continuation,
    signedToken,
  } = deps || {};

  if (typeof signatureMiddleware !== 'function') {
    throw new TypeError('createInboundVoiceRoute requires signatureMiddleware');
  }
  if (!didRouter || typeof didRouter.route !== 'function') {
    throw new TypeError('createInboundVoiceRoute requires didRouter.route');
  }
  if (!identity || typeof identity.resolveOrCreate !== 'function') {
    throw new TypeError('createInboundVoiceRoute requires identity.resolveOrCreate');
  }
  if (!continuation || typeof continuation.continueOrOpen !== 'function') {
    throw new TypeError('createInboundVoiceRoute requires continuation.continueOrOpen');
  }
  if (!signedToken || typeof signedToken.sign !== 'function') {
    throw new TypeError('createInboundVoiceRoute requires signedToken.sign');
  }

  const router = express.Router();
  const idempotencyCache = new Map();

  router.post(
    '/twilio/voice/inbound',
    express.urlencoded({ extended: false }),
    signatureMiddleware,
    async (req, res, next) => {
      try {
        const body = req.body || {};
        const callSid = body.CallSid == null ? '' : String(body.CallSid);
        const to = body.To == null ? '' : String(body.To);
        const from = normalizeFrom(body.From);

        if (callSid === '') {
          res.status(400).type('text/xml').send(buildUnknownDidTwiml());
          return;
        }

        const cached = idempotencyCache.get(callSid);
        if (cached) {
          res.status(200).type('text/xml').send(cached);
          return;
        }

        const routed = await didRouter.route(to);
        if (!routed || !routed.tenantId) {
          const twiml = buildUnknownDidTwiml();
          idempotencyCache.set(callSid, twiml);
          res.status(200).type('text/xml').send(twiml);
          return;
        }

        const tenantId = routed.tenantId;

        const identityResult = await identity.resolveOrCreate({
          channel: VOICE_CHANNEL,
          from,
          tenantId,
        });

        const continuationResult = await continuation.continueOrOpen({
          channel: VOICE_CHANNEL,
          providerSessionRef: callSid,
          tenantId,
          identityId: identityResult && identityResult.identityId,
        });

        const conversationId =
          continuationResult && continuationResult.conversationId
            ? continuationResult.conversationId
            : continuationResult;

        const token = signedToken.sign({
          tenant_id: tenantId,
          call_sid: callSid,
          conversation_id: conversationId,
        });

        const twiml = buildStreamTwiml({
          token,
          tenantId,
          conversationId,
        });

        idempotencyCache.set(callSid, twiml);
        res.status(200).type('text/xml').send(twiml);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

module.exports = {
  createInboundVoiceRoute,
  STREAM_URL,
  APOLOGY_EN,
  APOLOGY_ES,
};