'use strict';
/**
 * api/portal-settings.js — authenticated Series C portal container settings.
 * Requires 'Authorization: Bearer <session token>' from /api/portal-otp (401 otherwise).
 *   POST {hours, escalationPhone} -> validates, persists a tenant settings record through
 *   portal_store (append-only JSON), returns 200 {ok:true, savedAt}.
 * AgentAngel AI lines are rejected as escalation numbers to prevent a self-loop.
 */

const A = require('./_lib/portal_auth');
const { saveRecord } = require('./_lib/portal_store');

const CONTROL_RE = /[\x00-\x1F\x7F]/; // eslint-disable-line no-control-regex

function createPortalSettingsHandler(deps = {}) {
  const now = deps.now || (() => Date.now());
  const store = deps.saveRecord || saveRecord;

  return async function portalSettingsHandler(req, res) {
    const env = deps.env || process.env;

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return A.sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    }

    const secret = env.PORTAL_OTP_SECRET || '';
    if (!secret) return A.sendJson(res, 503, { ok: false, error: 'portal_secret_unconfigured' });
    const session = A.verifySessionToken(secret, A.getBearerToken(req), now());
    if (!session) return A.sendJson(res, 401, { ok: false, error: 'unauthorized' });
    const customerId = session.sub;

    const body = await A.readJsonBody(req);
    if (!body) return A.sendJson(res, 400, { ok: false, error: 'invalid_json' });

    const hours = String(body.hours || '').replace(/\s+/g, ' ').trim();
    if (!hours || hours.length > 160 || CONTROL_RE.test(hours)) {
      return A.sendJson(res, 400, { ok: false, error: 'invalid_hours' });
    }

    const escalationPhone = A.normalizePhone(body.escalationPhone);
    if (!escalationPhone) return A.sendJson(res, 400, { ok: false, error: 'invalid_escalation_phone' });
    if (A.isAgentAngelLine(escalationPhone)) {
      return A.sendJson(res, 400, { ok: false, error: 'escalation_phone_is_agentangel_line' });
    }

    const savedAt = new Date(now()).toISOString();
    try {
      await store(`settings/${customerId}/${savedAt.replace(/[:.]/g, '-')}`, {
        customerId,
        hours,
        escalationPhone,
        savedAt
      }, { env });
    } catch (_) {
      return A.sendJson(res, 502, { ok: false, error: 'settings_store_failed' });
    }
    return A.sendJson(res, 200, { ok: true, savedAt });
  };
}

const handler = createPortalSettingsHandler();
module.exports = handler;
module.exports.handler = handler;
module.exports.createPortalSettingsHandler = createPortalSettingsHandler;
