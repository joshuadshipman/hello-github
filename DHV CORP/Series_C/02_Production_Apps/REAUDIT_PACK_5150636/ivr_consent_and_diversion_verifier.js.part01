#!/usr/bin/env node
'use strict';
/**
 * ivr_consent_and_diversion_verifier.js — Canonical Series C IVR Consent & Diversion Verifier
 * ===========================================================================================
 * Self-contained inside angel-voice-server/ (no external shim).
 * Implements:
 *   - Carrier-specific conditional call-forwarding star-code guidance
 *   - Loop-free forwarding target validation (prevents forward-to-self loops)
 *   - Fail-closed container telco verification (TEL-003 Turn-0 consent, TEL-004 star-code diversion)
 */

const fs = require('fs');
const path = require('path');

const APPROVED_STAR_CODES = Object.freeze(['*71', '*004*', '*61*', '*67*', '**61*', '**62*']);
const DEFAULT_CONTAINERS_PATH = path.join(__dirname, 'data', 'client_containers.json');

const CARRIER_STAR_CODES = Object.freeze({
  att_wireless: {
    label: 'AT&T Wireless',
    forward_busy_on: '*67*<10-digit-number>#',
    forward_busy_off: '*67#',
    forward_no_answer_on: '*61*<10-digit-number>#',
    forward_no_answer_off: '*61#',
    forward_unconditional_on: '*62*<10-digit-number>#',
    forward_unconditional_off: '*62#',
    notes: 'Dial the ON code from the handset tied to the number being forwarded; unconditional (*62*) must be OFF for conditional forwarding.'
  },
  verizon: {
    label: 'Verizon Wireless',
    forward_busy_on: '*71<10-digit-number>',
    forward_busy_off: '*73',
    forward_no_answer_on: '*71<10-digit-number>',
    forward_no_answer_off: '*73',
    forward_unconditional_on: '*72<10-digit-number>',
    forward_unconditional_off: '*73',
    notes: 'Verizon uses *71 for combined busy/no-answer conditional forwarding and *73 to cancel.'
  },
  tmobile: {
    label: 'T-Mobile',
    forward_busy_on: '**61*<10-digit-number>#',
    forward_busy_off: '##61#',
    forward_no_answer_on: '**62*<10-digit-number>#',
    forward_no_answer_off: '##62#',
    forward_unconditional_on: '**21*<10-digit-number>#',
    forward_unconditional_off: '##21#',
    notes: '**61* is no-reply forwarding, **62* is unreachable/busy forwarding; cancel with matching ##-prefixed code.'
  },
  spectrum_comcast_business: {
    label: 'Spectrum / Comcast Business',
    forward_busy_on: 'PORTAL_ONLY',
    forward_busy_off: 'PORTAL_ONLY',
    forward_no_answer_on: 'PORTAL_ONLY',
    forward_no_answer_off: 'PORTAL_ONLY',
    forward_unconditional_on: 'PORTAL_ONLY',
    forward_unconditional_off: 'PORTAL_ONLY',
    notes: 'Configure Busy and No Answer rules separately in the carrier online voice portal.'
  }
});

function getCarrierInstructions(carrierKey) {
  return CARRIER_STAR_CODES[carrierKey] || null;
}

function checkForwardingLoop(forwardFromDid, forwardToNumber, tenantDids) {
  const normalized = String(forwardToNumber || '').replace(/[^0-9+]/g, '');
  const ownDids = (tenantDids || []).map(d => String(d).replace(/[^0-9+]/g, ''));
  if (!normalized) return { loopFree: false, reason: 'empty_forward_target' };
  if (ownDids.includes(normalized) || normalized === String(forwardFromDid || '').replace(/[^0-9+]/g, '')) {
    return { loopFree: false, reason: 'forward_target_matches_tenant_did' };
  }
  return { loopFree: true, reason: 'target_distinct_from_tenant_dids' };
}

function verifyAllContainersTelco(containersPath = DEFAULT_CONTAINERS_PATH) {
  if (!fs.existsSync(containersPath)) {
    return {
      status: 'FAIL',
      error: `client_containers_not_found:${containersPath}`,
      controls: ['TEL-003', 'TEL-004'],
      total_checked: 0,
      total_verified: 0
    };
  }
  let containers;
  try {
    containers = JSON.parse(fs.readFileSync(containersPath, 'utf8'));
  } catch (err) {
    return {
      status: 'FAIL',
      error: `client_containers_parse_error:${err.message}`,
      controls: ['TEL-003', 'TEL-004'],
      total_checked: 0,
      total_verified: 0
    };
  }
  if (!Array.isArray(containers) || containers.length === 0) {
    return {
      status: 'FAIL',
      error: 'client_containers_empty',
      controls: ['TEL-003', 'TEL-004'],
      total_checked: 0,
      total_verified: 0
    };
  }
  const valid = containers.filter(c =>
    c && c.consentTurn0 === true &&
    c.ivrDiversion && APPROVED_STAR_CODES.includes(c.ivrDiversion.starCode)
  );
  return {
    status: valid.length === containers.length ? 'PASS' : 'FAIL',
    controls: ['TEL-003', 'TEL-004'],
    total_checked: containers.length,
    total_verified: valid.length
  };
}

function handleVerifyForwardingRequest(req, res, parsedUrl) {
  if (req.method === 'GET' && parsedUrl.pathname === '/api/onboarding/carrier-star-codes') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ carriers: CARRIER_STAR_CODES }));
    return true;
  }
  if (req.method !== 'POST' || parsedUrl.pathname !== '/api/onboarding/verify-forwarding') return false;

  let body = '';
  req.on('data', chunk => { body += chunk.toString(); });
  req.on('end', () => {
    let data = {};
    try {
      data = JSON.parse(body || '{}');
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'invalid_json', message: e.message }));
    }
    const { carrier, forwardFromDid, forwardToNumber, tenantDids, consentGiven } = data;
    if (!consentGiven) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'consent_required' }));
    }
    const instructions = getCarrierInstructions(carrier);
    if (!instructions) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'unknown_carrier', carrier }));
    }
    const loopCheck = checkForwardingLoop(forwardFromDid, forwardToNumber, tenantDids);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      carrier,
      instructions,
      loopCheck,
      readyToActivate: loopCheck.loopFree,
      liveRingGated: true,
      liveRingGateReason: 'Placing a real outbound verification ring is a metered telephony action and requires Gate 2/3 approval.'
    }));
  });
  return true;
}

module.exports = {
  CARRIER_STAR_CODES,
  APPROVED_STAR_CODES,
  getCarrierInstructions,
  checkForwardingLoop,
  verifyAllContainersTelco,
  handleVerifyForwardingRequest
};
