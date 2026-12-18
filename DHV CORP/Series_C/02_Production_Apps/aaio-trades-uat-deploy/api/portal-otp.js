'use strict';
/**
 * api/portal-otp.js — Series C client portal SMS one-time-code gate (server-verified).
 *   POST {action:'send', customerId, phone}      -> 200 {ok:true, expiresInSeconds} | 503 sms_unconfigured
 *   POST {action:'verify', customerId, code}     -> 200 {ok:true, token, expiresInSeconds}
 *                                                   401 invalid_code / otp_expired / no_active_challenge
 *                                                   429 too_many_attempts
 * Codes are random 6-digit values; only an HMAC hash (PORTAL_OTP_SECRET) is held in memory, with a
 * 5-minute TTL and a 5-attempt lockout. Session tokens are HMAC-signed and last 30 minutes.
 * SMS goes out through the Twilio Messages REST API only when TWILIO_* env vars are present.
 */

const crypto = require('crypto');
const A = require('./_lib/portal_auth');

function defaultSendSms(env, to, body) {
  const sid = env.TWILIO_ACCOUNT_SID;
  const auth = env.TWILIO_AUTH_TOKEN;
  const from = env.TWILIO_FROM_NUMBER;
  const form = new URLSearchParams({ From: from, To: to, Body: body }).toString();
  return fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${auth}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: form,
    signal: AbortSignal.timeout(12000)
  }).then((res) => {
    if (res.status < 200 || res.status >= 300) throw new Error(`twilio_http_${res.status}`);
    return true;
  });
}

function smsConfigured(env) {
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER);
}

function createPortalOtpHandler(deps = {}) {
  const now = deps.now || (() => Date.now());
  const challenges = deps.challenges || new Map();
  const randomCode = deps.randomCode || (() => String(crypto.randomInt(0, 1000000)).padStart(6, '0'));

  return async function portalOtpHandler(req, res) {
    const env = deps.env || process.env;
    const sendSms = deps.sendSms || ((to, body) => defaultSendSms(env, to, body));

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return A.sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    }
    const body = await A.readJsonBody(req);
    if (!body) return A.sendJson(res, 400, { ok: false, error: 'invalid_json' });
    if (!A.isValidCustomerId(body.customerId)) {
      return A.sendJson(res, 400, { ok: false, error: 'invalid_customer_id' });
    }
    const customerId = String(body.customerId);

    if (body.action === 'send') {
      if (!smsConfigured(env)) return A.sendJson(res, 503, { ok: false, error: 'sms_unconfigured' });
      const secret = env.PORTAL_OTP_SECRET || '';
      if (!secret) return A.sendJson(res, 503, { ok: false, error: 'portal_secret_unconfigured' });

      const phone = A.normalizePhone(body.phone);
      if (!phone) return A.sendJson(res, 400, { ok: false, error: 'invalid_phone' });
      if (A.isAgentAngelLine(phone)) return A.sendJson(res, 400, { ok: false, error: 'phone_is_agentangel_line' });

      const existing = challenges.get(customerId);
      if (existing && existing.expiresAt > now() && existing.attempts >= A.OTP_MAX_ATTEMPTS) {
        return A.sendJson(res, 429, { ok: false, error: 'too_many_attempts' });
      }

      const code = randomCode();
      const nonce = crypto.randomBytes(16).toString('hex');
      const expiresAt = now() + A.OTP_TTL_MS;
      challenges.set(customerId, {
        nonce,
        hash: A.hmacHex(secret, `${nonce}:${customerId}:${code}`),
        expiresAt,
        attempts: 0
      });
      try {
        await sendSms(phone, `Your AgentAngel portal code is ${code}. It expires in 5 minutes.`);
      } catch (_) {
        challenges.delete(customerId);
        return A.sendJson(res, 502, { ok: false, error: 'sms_send_failed' });
      }
      return A.sendJson(res, 200, { ok: true, expiresInSeconds: Math.floor(A.OTP_TTL_MS / 1000) });
    }

    if (body.action === 'verify') {
      const secret = env.PORTAL_OTP_SECRET || '';
      if (!secret) return A.sendJson(res, 503, { ok: false, error: 'portal_secret_unconfigured' });
      const code = String(body.code || '').trim();
      if (!/^\d{6}$/.test(code)) return A.sendJson(res, 400, { ok: false, error: 'invalid_code_format' });

      const challenge = challenges.get(customerId);
      if (!challenge) return A.sendJson(res, 401, { ok: false, error: 'no_active_challenge' });
      if (challenge.expiresAt <= now()) {
        challenges.delete(customerId);
        return A.sendJson(res, 401, { ok: false, error: 'otp_expired' });
      }
      if (challenge.attempts >= A.OTP_MAX_ATTEMPTS) {
        return A.sendJson(res, 429, { ok: false, error: 'too_many_attempts' });
      }

      const candidate = A.hmacHex(secret, `${challenge.nonce}:${customerId}:${code}`);
      if (A.safeEqual(candidate, challenge.hash)) {
        challenges.delete(customerId);
        const token = A.signSessionToken(secret, customerId, now());
        return A.sendJson(res, 200, { ok: true, token, expiresInSeconds: A.SESSION_TTL_SECONDS });
      }

      challenge.attempts += 1;
      if (challenge.attempts >= A.OTP_MAX_ATTEMPTS) {
        return A.sendJson(res, 429, { ok: false, error: 'too_many_attempts' });
      }
      return A.sendJson(res, 401, {
        ok: false,
        error: 'invalid_code',
        attemptsRemaining: A.OTP_MAX_ATTEMPTS - challenge.attempts
      });
    }

    return A.sendJson(res, 400, { ok: false, error: 'unknown_action' });
  };
}

const handler = createPortalOtpHandler();
module.exports = handler;
module.exports.handler = handler;
module.exports.createPortalOtpHandler = createPortalOtpHandler;
