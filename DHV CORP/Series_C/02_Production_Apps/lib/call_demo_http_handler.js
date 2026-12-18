'use strict';
/**
 * call_demo_http_handler.js — GL-SEC-03
 * =============================================================================
 * Production HTTP handler for POST /api/call-demo, wiring callback_demo_guard.js
 * (NANP abuse/toll-fraud blocking, IP + number + global daily rate limits,
 * HMAC-hashed 6-digit OTP verification, single-use dial authorization).
 */
const querystring = require('querystring');
const path = require('path');
const { createCallbackDemoGuard, parseE164 } = require(path.resolve(__dirname, '..', 'callback_demo_guard.js'));

const ALLOWED_MODES = new Set(['claims', 'plumbing', 'hvac', 'roofing', 'electrical', 'trades']);

function createCallDemoHttpHandler(opts = {}) {
  const guard = opts.guard || createCallbackDemoGuard(opts.guardOpts || {});
  const routedClaimsDid = opts.routedClaimsDid || '+14699166767';
  const plumbingDid = opts.plumbingDid || process.env.TWILIO_PLUMBING_NUMBER || '+17543342877';

  function handleRequest(req, res) {
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const payload = body.trim().startsWith('{') ? JSON.parse(body) : querystring.parse(body);
        const rawPhone = String(payload.phone || payload.phoneNumber || payload.to || '').trim();
        const clientIp = String(
          (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
          (req.socket && req.socket.remoteAddress) ||
          'unknown'
        );
        const mode = String(payload.mode || payload.specialist || 'claims').toLowerCase().trim();
        if (!ALLOWED_MODES.has(mode)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: 'INVALID_DEMO_MODE', allowedModes: Array.from(ALLOWED_MODES) }));
        }

        const fromDid = mode === 'claims' ? routedClaimsDid : plumbingDid;

        if (payload.otpCode) {
          const vRes = guard.verifyNumber({ phone: rawPhone, code: String(payload.otpCode) });
          if (!vRes.ok) {
            res.writeHead(vRes.status || 400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(vRes));
          }
          const authRes = guard.authorizeDial({ phone: vRes.e164 });
          if (!authRes.ok) {
            res.writeHead(authRes.status || 403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(authRes));
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            ok: true,
            status: 'DEMO_DISPATCH_AUTHORIZED',
            demoId: 'DEMO-CALL-' + Date.now(),
            mode,
            subMode: mode,
            to: authRes.e164,
            fromDid,
            authorized: true,
            record_type: 'Preliminary',
            timestamp: new Date().toISOString()
          }));
        }

        const guardRes = guard.requestCallback({ phone: rawPhone, ip: clientIp });
        if (!guardRes.ok) {
          const hdrs = { 'Content-Type': 'application/json' };
          if (guardRes.retryAfterMs) hdrs['Retry-After'] = String(Math.ceil(guardRes.retryAfterMs / 1000));
          res.writeHead(guardRes.status || 400, hdrs);
          return res.end(JSON.stringify(guardRes));
        }

        res.writeHead(202, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          ok: true,
          status: 'VERIFICATION_REQUIRED',
          demoId: 'DEMO-CALL-' + Date.now(),
          mode,
          subMode: mode,
          to: guardRes.e164,
          fromDid,
          verificationRequired: true,
          withinHandoffSla: guardRes.withinHandoffSla,
          record_type: 'Preliminary',
          timestamp: new Date().toISOString()
        }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
  }

  return { handleRequest, guard, ALLOWED_MODES };
}

module.exports = { createCallDemoHttpHandler, parseE164, ALLOWED_MODES };
