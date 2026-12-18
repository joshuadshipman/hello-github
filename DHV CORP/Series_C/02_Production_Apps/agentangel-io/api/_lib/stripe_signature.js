'use strict';
/**
 * api/_lib/stripe_signature.js
 * ============================
 * Self-contained Stripe webhook signature verification bundled inside the Vercel
 * serverless app root so Vercel deployments never hit MODULE_NOT_FOUND.
 */

const crypto = require('crypto');

const DEFAULT_TOLERANCE_SECONDS = 300;

function constructEvent(rawBody, sigHeader, secret, toleranceSeconds = DEFAULT_TOLERANCE_SECONDS) {
  if (!sigHeader || typeof sigHeader !== 'string') {
    throw new Error('Missing Stripe-Signature header');
  }
  if (!secret) {
    throw new Error('Missing webhook signing secret');
  }

  const parts = sigHeader.split(',').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k === 't') acc.timestamp = v;
      if (k === 'v1') { acc.v1 = acc.v1 || []; acc.v1.push(v); }
    }
    return acc;
  }, {});

  if (!parts.timestamp || !parts.v1 || parts.v1.length === 0) {
    throw new Error('Malformed Stripe-Signature header');
  }

  const rawStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const payloadString = `${parts.timestamp}.${rawStr}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadString, 'utf8').digest('hex');

  const matched = parts.v1.some((sig) => {
    try {
      const a = Buffer.from(sig, 'hex');
      const b = Buffer.from(expectedSig, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch (_) {
      return false;
    }
  });

  if (!matched) {
    throw new Error('Signature mismatch');
  }

  const age = Math.abs((Date.now() / 1000) - Number(parts.timestamp));
  if (toleranceSeconds > 0 && age > toleranceSeconds) {
    throw new Error(`Timestamp outside tolerance (${Math.round(age)}s > ${toleranceSeconds}s)`);
  }

  return JSON.parse(rawStr);
}

module.exports = {
  constructEvent,
  DEFAULT_TOLERANCE_SECONDS
};
