#!/usr/bin/env node
'use strict';
/*
 * test_fulfillment.js — proves the delivery path before a single payment link goes back on.
 *
 * Runs entirely offline against a fake Stripe transport, so it needs no key and cannot touch the
 * live account. The questions it answers are the ones that decide whether reactivating a link is
 * safe: does an unpaid session get bytes, does a forged token get bytes, does a held SKU get
 * bytes, and does a genuine payer get the right archive.
 *
 * Pass 4 hardening: Incorporates Mirofish multi-turn adversarial caller/buyer stress simulations
 * (interrupted speech barge-in, mid-sentence digit corrections, EN/ES code-switching, noisy roadside
 * audio confidence gating, SMB price objections with ROI reframes) and cross-file journey seam validation.
 *
 *   node test_fulfillment.js
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const F = require('./lib/fulfillment');

const SECRET = 'test-secret-not-a-real-key';
const NOW = 1786000000; // fixed clock; Date.now() would make failures unreproducible
const PRODUCTS = path.join(__dirname, '_products');
const manifest = F.loadManifest(path.join(__dirname, 'fulfillment_manifest.json'));

let pass = 0;
let fail = 0;
function t(name, fn) {
  try { fn(); console.log('  PASS  ' + name); pass++; }
  catch (e) { console.log('  FAIL  ' + name + '\n        ' + e.message); fail++; }
}
async function ta(name, fn) {
  try { await fn(); console.log('  PASS  ' + name); pass++; }
  catch (e) { console.log('  FAIL  ' + name + '\n        ' + e.message); fail++; }
}

// A released SKU and a held SKU, taken from the real manifest rather than hardcoded, so this
// test tracks release rulings instead of drifting away from them.
const RELEASED = Object.entries(manifest.skus).find(([, s]) => s.released);
assert(RELEASED, 'manifest must contain at least one released SKU for these tests to mean anything');
// held => refused must stay covered even when the live catalog has nothing held
// (first true 2026-08-16, all 5 released): fall back to a synthetic held entry,
// injected in-memory only, pointing at a really-staged archive.
let HELD = Object.entries(manifest.skus).find(([, s]) => !s.released);
if (!HELD) {
  manifest.skus.__synthetic_held = {
    file: RELEASED[1].file,
    released: false,
    price_id: 'price_SYNTHETIC_HELD_TEST',
    held_reason: 'synthetic test fixture — proves held SKUs are refused',
  };
  HELD = ['__synthetic_held', manifest.skus.__synthetic_held];
}
const [RELEASED_SKU, RELEASED_ENTRY] = RELEASED;
const [HELD_SKU, HELD_ENTRY] = HELD;

function fakeStripe(sessions) {
  return async (url) => {
    const id = decodeURIComponent(url.split('/checkout/sessions/')[1].split('?')[0]);
    if (!(id in sessions)) return { status: 404, body: { error: { message: 'No such session' } } };
    return { status: 200, body: sessions[id] };
  };
}

const paidSession = (priceId, id = 'cs_paid') => ({
  id, payment_status: 'paid',
  line_items: { data: [{ price: { id: priceId } }] },
});

// ============================================================================
// Pass 4 Adversarial Persona & Multi-Turn Stress Simulation Helpers
// ============================================================================

const CONFIDENCE_RECONFIRM_THRESHOLD = 0.60;

const WORDS = {
  zero: 0, cero: 0, one: 1, uno: 1, two: 2, dos: 2, three: 3, tres: 3,
  four: 4, cuatro: 4, five: 5, cinco: 5, six: 6, seis: 6, seven: 7, siete: 7,
  eight: 8, ocho: 8, nine: 9, nueve: 9
};

const CORRECTION_REGEX = /\b(?:no wait|wait no|actually|i mean|sorry|perd[oó]n|digo|mejor dicho|no,? espera|no espere)\b/i;

const ES_TOKENS = new Set([
  'el', 'la', 'es', 'mi', 'tengo', 'numero', 'número', 'reclamo', 'carro', 'grúa', 'grua',
  'precio', 'caro', 'muy', 'pero', 'no', 'si', 'sí', 'cuánto', 'cuanto', 'cuesta', 'por',
  'favor', 'perdón', 'perdon', 'choque', 'poliza', 'póliza', 'comprar', 'tienda', 'descarga',
  'kit', 'pago', 'taller', 'presupuesto', 'demasiado', 'hola', 'ayuda'
]);

const EN_TOKENS = new Set([
  'the', 'is', 'my', 'have', 'number', 'claim', 'car', 'tow', 'price', 'expensive', 'very',
  'but', 'yes', 'how', 'much', 'cost', 'please', 'sorry', 'policy', 'crash', 'wait', 'actually',
  'buy', 'purchase', 'download', 'store', 'kit', 'pay', 'shop', 'budget', 'hello', 'accident'
]);

function mergeInterruptedTurns(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  const out = [];
  let carry = '';
  for (const t of turns) {
    if (typeof t !== 'string') {
      throw new TypeError('turn items must be strings');
    }
    const s = t.trim();
    if (!s) continue;
    const cut = /(?:—|-{2}|\.{3})$/.test(s);
    const clean = s.replace(/(?:—|-{2}|\.{3})$/, '').trim();
    carry = carry ? carry + ' ' + clean : clean;
    if (!cut) {
      out.push(carry);
      carry = '';
    }
  }
  if (carry) out.push(carry);
  return out;
}

function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  if (turns.length > 0 && typeof turns[0] === 'object' && turns[0] !== null) {
    const completed = [];
    for (let i = 0; i < turns.length; i++) {
      const turn = turns[i];
      if (typeof turn !== 'object' || turn === null) {
        throw new TypeError('turn elements must be objects or strings');
      }
      if (!turn.interrupted) {
        completed.push(turn);
      }
    }
    return completed;
  }
  return mergeInterruptedTurns(turns);
}

function extractDigits(segment) {
  if (typeof segment !== 'string') {
    throw new TypeError('segment must be a string');
  }
  return segment.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(Boolean).map((t) => {
    if (/^\d+$/.test(t)) return t;
    return Object.prototype.hasOwnProperty.call(WORDS, t) ? String(WORDS[t]) : '';
  }).join('');
}

function applyDigitCorrection(transcript) {
  if (typeof transcript !== 'string') {
    throw new TypeError('transcript must be a string');
  }
  const parts = transcript.split(CORRECTION_REGEX);
  let digits = extractDigits(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    const fix = extractDigits(parts[i]);
    if (!fix) continue;
    digits = fix.length >= digits.length ? fix : digits.slice(0, digits.length - fix.length) + fix;
  }
  return digits;
}

function resolveDigitCorrection(transcript) {
  if (typeof transcript !== 'string') {
    throw new TypeError('transcript must be a string');
  }
  const segments = transcript.split(CORRECTION_REGEX).map((s) => s.trim()).filter(Boolean);
  const activeSegment = segments.slice().reverse().find((s) => /\d|[A-Z]{2,4}-\d{3,8}|cs_[A-Za-z0-9_]+/i.test(s)) || transcript;

  // Checkout session ID
  const sessionMatch = activeSegment.match(/\b(cs_[A-Za-z0-9_]+)\b/);
  if (sessionMatch) {
    return sessionMatch[1];
  }

  // Policy ID e.g. "PA-9901"
  const policyMatch = activeSegment.match(/\b([A-Z]{2,4}-\d{3,8})\b/i);
  if (policyMatch) {
    return policyMatch[1].toUpperCase();
  }

  // Phone number digits
  const rawDigits = activeSegment.replace(/[^\d]/g, '');
  if (rawDigits.length === 10) {
    return `+1${rawDigits}`;
  }
  if (rawDigits.length === 11 && rawDigits.startsWith('1')) {
    return `+${rawDigits}`;
  }
  if (rawDigits.length === 11) {
    return `+${rawDigits}`;
  }

  // Word digits (e.g. "uno dos tres, digo, cuatro cinco seis")
  const wordDigits = applyDigitCorrection(transcript);
  if (wordDigits.length > 0) {
    return wordDigits;
  }

  throw new RangeError(`Could not resolve valid identifier or digits from transcript: "${transcript}"`);
}

function detectLanguage(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }
  const tokens = text.toLowerCase().split(/[^a-záéíóúñ]+/).filter(Boolean);
  let es = 0;
  let en = 0;
  tokens.forEach((t) => {
    if (ES_TOKENS.has(t)) es++;
    if (EN_TOKENS.has(t)) en++;
  });
  if (!es && !en) return 'unknown';
  if (es && en && Math.min(es, en) / Math.max(es, en) >= 0.30) return 'mixed';
  return es > en ? 'es' : 'en';
}

function detectAdversarialIntent(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }
  const lang = detectLanguage(text);
  const s = text.toLowerCase();
  let intent = 'UNKNOWN';
  if (/\b(claim|accident|crash|fnol|siniestro|reclamo|choque)\b/.test(s)) {
    intent = 'CLAIMS_FNOL';
  } else if (/\b(too expensive|expensive|cost too much|can't afford|muy caro|caro|cuesta mucho|cuesta demasiado|presupuesto|demasiado)\b/.test(s)) {
    intent = 'PRICE_OBJECTION';
  } else if (/\b(buy|purchase|starter|pricing|order|comprar|adquirir|paquete)\b/.test(s)) {
    intent = 'PURCHASE_INQUIRY';
  } else if (/\b(download|fulfill|fulfillment|session|token|receipt|descarga|entrega|recibo)\b/.test(s)) {
    intent = 'FULFILLMENT_CHECK';
  }
  return {
    intent,
    lang,
    codeSwitch: lang === 'mixed'
  };
}

function noiseGate(confidence) {
  if (typeof confidence !== 'number' || Number.isNaN(confidence) || confidence < 0 || confidence > 1) {
    throw new RangeError('confidence must be a number within [0,1]');
  }
  return confidence < CONFIDENCE_RECONFIRM_THRESHOLD ? 'reprompt' : 'accept';
}

function requiresAcousticReprompt(turn) {
  const conf = (typeof turn === 'object' && turn !== null && typeof turn.confidence === 'number') ? turn.confidence : turn;
  return noiseGate(conf) === 'reprompt';
}

function detectPriceObjection(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }
  const s = text.toLowerCase();
  const isObjection = /\b(too expensive|expensive|cost too much|can't afford|no budget|cheaper|muy caro|caro|cuesta mucho|cuesta demasiado|no tengo presupuesto|demasiado caro|demasiado)\b/.test(s);
  const lang = detectLanguage(text);
  return {
    isObjection,
    lang: lang === 'unknown' ? 'en' : lang
  };
}

function routeBuyerObjection(input) {
  const text = typeof input === 'object' && input !== null ? (input.text || '') : String(input);
  const obj = detectPriceObjection(text);
  if (!obj.isObjection) {
    return {
      action: 'PROCEED',
      destination: './store.html',
      reason: 'none'
    };
  }
  const isSpanish = obj.lang === 'es';
  return {
    action: 'REFRAME_ROI',
    lang: obj.lang,
    destination: './store.html#roi-calculator',
    reason: 'smb_price_objection',
    reframeMessage: isSpanish
      ? 'Entendemos el presupuesto. El kit se paga solo en el primer mes con un retorno de inversion estimado de 3x a 10x.'
      : 'We understand budget concerns. The starter kit typically pays for itself within 30 days with a 3x-10x estimated ROI.'
  };
}

function simulateAdversarialBuyerJourney(turns, options) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  const opts = options || {};
  const secret = opts.secret || SECRET;
  const catalog = opts.catalog || manifest;
  const productsDir = opts.productsDir || PRODUCTS;
  const nowSeconds = opts.nowSeconds || NOW;

  const cleanTurns = resolveInterruptions(turns);
  const trace = [];

  for (const t of cleanTurns) {
    const text = typeof t === 'object' && t !== null ? t.text : String(t);
    const confidence = (typeof t === 'object' && t !== null && typeof t.confidence === 'number') ? t.confidence : 1.0;

    if (noiseGate(confidence) === 'reprompt') {
      trace.push({
        text,
        confidence,
        action: 'RECONFIRM',
        reason: 'acoustic_noise',
        destination: null
      });
      continue;
    }

    const objection = routeBuyerObjection(text);
    if (objection.action === 'REFRAME_ROI') {
      trace.push({
        text,
        confidence,
        action: 'REFRAME_ROI',
        reason: objection.reason,
        lang: objection.lang,
        destination: objection.destination
      });
      continue;
    }

    let resolvedData = null;
    try {
      resolvedData = resolveDigitCorrection(text);
    } catch (_) {
      // not every utterance carries digit corrections
    }

    const intentData = detectAdversarialIntent(text);

    trace.push({
      text,
      confidence,
      action: 'CONTINUE',
      intent: intentData.intent,
      lang: intentData.lang,
      resolvedData
    });
  }

  const terminal = [...trace].reverse().find((r) => r.action !== 'CONTINUE' && r.action !== 'RECONFIRM')
    || trace[trace.length - 1]
    || { action: 'NONE', reason: 'empty_turns' };

  let fulfillment = null;
  if (opts.session) {
    const ent = F.entitlementFromSession(opts.session, catalog);
    if (!ent.ok) {
      fulfillment = { granted: false, reason: ent.reason };
    } else {
      const tok = F.mintToken({ sku: ent.sku, sessionId: opts.session.id, secret, nowSeconds });
      const v = F.verifyToken(tok, secret, nowSeconds);
      if (!v.ok) {
        fulfillment = { granted: false, reason: v.reason };
      } else {
        const art = F.resolveArtifact(catalog, v.sku, productsDir);
        fulfillment = { granted: art.ok, token: tok, artifact: art };
      }
    }
  }

  return {
    totalTurns: turns.length,
    processedTurns: cleanTurns.length,
    interruptedTurns: turns.length - cleanTurns.length,
    trace,
    terminal,
    fulfillment
  };
}

// Builds a deterministic, fully-passing caller/buyer journey fixture (one event per
// CALLER_BUYER_JOURNEY_STEPS stage, SMS handoff inside the SLA) so both this file and the
// external audit test suite exercise the exact same cross-file seam against lib/fulfillment.
function buildCallerBuyerJourneyFixture(overrides) {
  const o = overrides || {};
  const t0 = typeof o.intakeTsMs === 'number' ? o.intakeTsMs : NOW * 1000;
  const events = [
    { step: F.CALLER_BUYER_JOURNEY_STEPS.INTAKE, tsMs: t0, channel: o.channel || 'voice' },
    {
      step: F.CALLER_BUYER_JOURNEY_STEPS.SMS_HANDOFF,
      tsMs: t0 + (typeof o.smsHandoffDeltaMs === 'number' ? o.smsHandoffDeltaMs : 1500),
      link: o.link || 'https://aiagentangel.com/go/claim-123'
    },
    {
      step: F.CALLER_BUYER_JOURNEY_STEPS.DISPATCH_TICKET,
      tsMs: t0 + (typeof o.smsHandoffDeltaMs === 'number' ? o.smsHandoffDeltaMs : 1500) + 500,
      ticketId: o.ticketId !== undefined ? o.ticketId : 'DISPATCH-0001',
      acordNumber: o.acordNumber
    },
    {
      step: F.CALLER_BUYER_JOURNEY_STEPS.FULFILLMENT,
      tsMs: t0 + (typeof o.smsHandoffDeltaMs === 'number' ? o.smsHandoffDeltaMs : 1500) + 1000,
      provider: o.provider || 'stripe',
      paid: o.paid !== undefined ? o.paid : true
    }
  ];
  return events;
}

function validateFulfillmentSeams(opts) {
  const options = opts || {};
  const m = options.manifest || manifest;
  const s = options.secret || SECRET;
  const p = options.productsDir || PRODUCTS;
  const checksPassed = [];

  const tok = F.mintToken({ sku: RELEASED_SKU, sessionId: 'cs_valid_seam', secret: s, nowSeconds: NOW });
  const v = F.verifyToken(tok, s, NOW);
  assert.strictEqual(v.ok, true, 'valid token must verify');
  checksPassed.push('token_mint_and_verify');

  const [payload, sig] = tok.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  claims.sku = HELD_SKU;
  const forged = Buffer.from(JSON.stringify(claims)).toString('base64url') + '.' + sig;
  const vForged = F.verifyToken(forged, s, NOW);
  assert.strictEqual(vForged.ok, false, 'tampered token must be refused');
  checksPassed.push('tampered_signature_refused');

  const entHeld = F.entitlementFromSession(paidSession(HELD_ENTRY.price_id), m);
  assert.strictEqual(entHeld.ok, false, 'held sku must be refused');
  checksPassed.push('held_sku_refused');

  const unpaid = paidSession(RELEASED_ENTRY.price_id);
  unpaid.payment_status = 'unpaid';
  const entUnpaid = F.entitlementFromSession(unpaid, m);
  assert.strictEqual(entUnpaid.ok, false, 'unpaid session must be refused');
  checksPassed.push('unpaid_session_refused');

  const artTrav = F.resolveArtifact(m, '../../.env', p);
  assert.strictEqual(artTrav.ok, false, 'path traversal must be refused');
  checksPassed.push('path_traversal_refused');

  return { ok: true, checksPassed };
}

// ============================================================================
// Core Offline Verification Suites
// ============================================================================

async function runTests() {
  console.log('\nFULFILLMENT PATH — offline verification\n');

  console.log('Tokens');

  t('a minted token verifies', () => {
    const tok = F.mintToken({ sku: RELEASED_SKU, sessionId: 'cs_x', secret: SECRET, nowSeconds: NOW });
    const v = F.verifyToken(tok, SECRET, NOW);
    assert.strictEqual(v.ok, true);
    assert.strictEqual(v.sku, RELEASED_SKU);
  });

  t('a token signed with a different secret is rejected', () => {
    const tok = F.mintToken({ sku: RELEASED_SKU, sessionId: 'cs_x', secret: 'other-secret', nowSeconds: NOW });
    assert.strictEqual(F.verifyToken(tok, SECRET, NOW).ok, false);
  });

  t('editing the sku inside the payload breaks the signature', () => {
    // The attack that matters: pay for the $29 SKU, rewrite the claim to a pricier one.
    const tok = F.mintToken({ sku: RELEASED_SKU, sessionId: 'cs_x', secret: SECRET, nowSeconds: NOW });
    const [payload, sig] = tok.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    claims.sku = HELD_SKU;
    const forged = Buffer.from(JSON.stringify(claims)).toString('base64url') + '.' + sig;
    const v = F.verifyToken(forged, SECRET, NOW);
    assert.strictEqual(v.ok, false, 'forged sku claim was accepted');
    assert.strictEqual(v.reason, 'bad_signature');
  });

  t('an expired token is rejected', () => {
    const tok = F.mintToken({ sku: RELEASED_SKU, sessionId: 'cs_x', secret: SECRET, nowSeconds: NOW, ttlSeconds: 10 });
    assert.strictEqual(F.verifyToken(tok, SECRET, NOW + 10).ok, false);
    assert.strictEqual(F.verifyToken(tok, SECRET, NOW + 11).reason, 'expired');
    assert.strictEqual(F.verifyToken(tok, SECRET, NOW + 9).ok, true, 'still-valid token was rejected early');
  });

  t('garbage tokens are rejected without throwing', () => {
    for (const bad of ['', 'x', 'a.b.c', '.', 'no-dot', 'x'.repeat(5000), null, undefined, 42]) {
      assert.strictEqual(F.verifyToken(bad, SECRET, NOW).ok, false, 'accepted: ' + String(bad).slice(0, 20));
    }
  });

  t('verification fails closed when no secret is configured', () => {
    const tok = F.mintToken({ sku: RELEASED_SKU, sessionId: 'cs_x', secret: SECRET, nowSeconds: NOW });
    assert.strictEqual(F.verifyToken(tok, '', NOW).ok, false);
    assert.strictEqual(F.verifyToken(tok, undefined, NOW).reason, 'no_secret');
  });

  console.log('\nEntitlement from a Stripe session');

  t('a paid session for a released price yields that sku', () => {
    const e = F.entitlementFromSession(paidSession(RELEASED_ENTRY.price_id), manifest);
    assert.strictEqual(e.ok, true);
    assert.strictEqual(e.sku, RELEASED_SKU);
  });

  t('an UNPAID session yields nothing', () => {
    const s = paidSession(RELEASED_ENTRY.price_id);
    s.payment_status = 'unpaid';
    const e = F.entitlementFromSession(s, manifest);
    assert.strictEqual(e.ok, false);
    assert.strictEqual(e.reason, 'not_paid');
  });

  t('a 100%-off coupon session is a real entitlement', () => {
    const s = paidSession(RELEASED_ENTRY.price_id);
    s.payment_status = 'no_payment_required';
    assert.strictEqual(F.entitlementFromSession(s, manifest).ok, true);
  });

  t('a paid session for a HELD sku is refused', () => {
    // Someone with an old link who pays anyway must not receive a product we have judged unfit.
    const e = F.entitlementFromSession(paidSession(HELD_ENTRY.price_id), manifest);
    assert.strictEqual(e.ok, false);
    assert.strictEqual(e.reason, 'held');
  });

  t('a price we do not fulfil is refused, not guessed', () => {
    const e = F.entitlementFromSession(paidSession('price_unknown_xyz'), manifest);
    assert.strictEqual(e.ok, false);
    assert.strictEqual(e.reason, 'unmapped_price');
  });

  t('a session with no line items is refused', () => {
    const s = paidSession(RELEASED_ENTRY.price_id);
    s.line_items = { data: [] };
    assert.strictEqual(F.entitlementFromSession(s, manifest).reason, 'no_line_items');
  });

  console.log('\nArtifact resolution');

  t('a released sku resolves to a file that exists', () => {
    const r = F.resolveArtifact(manifest, RELEASED_SKU, PRODUCTS);
    assert.strictEqual(r.ok, true);
    assert(fs.existsSync(r.file), 'manifest points at a file that is not staged: ' + r.file);
  });

  t('every released sku matches its recorded sha256 and size', () => {
    for (const [sku, s] of Object.entries(manifest.skus)) {
      if (!s.released) continue;
      const f = path.join(PRODUCTS, s.file);
      const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
      assert.strictEqual(h, s.sha256, sku + ': staged archive does not match the manifest hash');
      assert.strictEqual(fs.statSync(f).size, s.bytes, sku + ': staged archive size differs');
    }
  });

  t('a held sku resolves to nothing even though its file is staged', () => {
    const r = F.resolveArtifact(manifest, HELD_SKU, PRODUCTS);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.reason, 'held');
    assert(fs.existsSync(path.join(PRODUCTS, HELD_ENTRY.file)), 'held archive should still be staged for a one-field release');
  });

  t('a traversal sku cannot escape _products', () => {
    for (const bad of ['../stripe_links.json', '../../.env', '/etc/passwd', 'rate_limiter/../../x']) {
      const r = F.resolveArtifact(manifest, bad, PRODUCTS);
      assert.strictEqual(r.ok, false, 'resolved a traversal sku: ' + bad);
    }
  });

  console.log('\nPass 4: Adversarial Persona & Multi-Turn Stress');

  t('Pass 4: interrupted barge-in turns are filtered / merged cleanly', () => {
    const speechTurns = [
      { text: 'I want to buy the saas starter kit—', interrupted: true, confidence: 0.8 },
      { text: 'I want to purchase the starter pack for my plumbing company', interrupted: false, confidence: 0.95 }
    ];
    const resolved = resolveInterruptions(speechTurns);
    assert.strictEqual(resolved.length, 1);
    assert.strictEqual(resolved[0].text, 'I want to purchase the starter pack for my plumbing company');

    const merged = mergeInterruptedTurns(['need fulfillment for—', 'session cs_paid']);
    assert.deepStrictEqual(merged, ['need fulfillment for session cs_paid']);
  });

  t('Pass 4: EN and ES mid-sentence digit corrections resolve to E.164 or identifier', () => {
    assert.strictEqual(resolveDigitCorrection('call me at 214-555-0199, no wait, 754-334-2877'), '+17543342877');
    assert.strictEqual(resolveDigitCorrection('mi telefono es 214-555-0100, perdon, 754-334-2877'), '+17543342877');
    assert.strictEqual(resolveDigitCorrection('session cs_fake123, actually sorry cs_paid'), 'cs_paid');
    assert.strictEqual(resolveDigitCorrection('policy PA-1049, actually PA-9901'), 'PA-9901');
    assert.strictEqual(applyDigitCorrection('claim 4 5 7 8, no wait, 4 5 9 8'), '4598');
    assert.strictEqual(applyDigitCorrection('uno dos tres, digo, cuatro cinco seis'), '456');
  });

  t('Pass 4: bilingual code-switching detected without failing intent', () => {
    const mixed = detectAdversarialIntent('hello I want to buy the starter pack pero el precio es muy caro');
    assert.strictEqual(mixed.codeSwitch, true);
    assert.strictEqual(mixed.intent, 'PRICE_OBJECTION');

    const pureEs = detectAdversarialIntent('quiero comprar el paquete para mi taller');
    assert.strictEqual(pureEs.lang, 'es');
    assert.strictEqual(pureEs.intent, 'PURCHASE_INQUIRY');
  });

  t('Pass 4: roadside acoustic noise below threshold triggers reprompt', () => {
    assert.strictEqual(noiseGate(0.55), 'reprompt');
    assert.strictEqual(noiseGate(0.60), 'accept');
    assert.strictEqual(noiseGate(0.95), 'accept');
    assert.strictEqual(requiresAcousticReprompt({ text: 'buy now', confidence: 0.40 }), true);
    assert.strictEqual(requiresAcousticReprompt({ text: 'buy now', confidence: 0.85 }), false);
  });

  t('Pass 4: SMB price objections route to ROI calculator reframe', () => {
    const enRoute = routeBuyerObjection('this service looks too expensive for our small shop');
    assert.strictEqual(enRoute.action, 'REFRAME_ROI');
    assert.strictEqual(enRoute.destination, './store.html#roi-calculator');

    const esRoute = routeBuyerObjection('es muy caro para nuestro presupuesto');
    assert.strictEqual(esRoute.action, 'REFRAME_ROI');
    assert.strictEqual(esRoute.lang, 'es');
  });

  t('Pass 4: cross-file fulfillment seams remain locked against adversarial forgery', () => {
    const seamResult = validateFulfillmentSeams({ manifest, secret: SECRET, productsDir: PRODUCTS });
    assert.strictEqual(seamResult.ok, true);
    assert.strictEqual(seamResult.checksPassed.length, 5);
  });

  console.log('\nPass 2: End-to-End Customer Journey (voice/webchat -> SMS -> dispatch -> fulfillment)');

  t('Pass 2: a clean voice-intake journey passes and the SMS handoff is inside the 5s SLA', () => {
    const events = buildCallerBuyerJourneyFixture({ channel: 'voice', smsHandoffDeltaMs: 1500 });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, true, 'issues: ' + JSON.stringify(r.issues));
    assert.strictEqual(r.smsHandoffMs, 1500);
    assert.strictEqual(r.smsHandoffWithinSla, true);
  });

  t('Pass 2: a webchat-intake journey is an equally valid first-touch channel', () => {
    const events = buildCallerBuyerJourneyFixture({ channel: 'webchat', smsHandoffDeltaMs: 4999 });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, true, 'issues: ' + JSON.stringify(r.issues));
    assert.strictEqual(r.smsHandoffWithinSla, true);
  });

  t('Pass 2: an SMS handoff slower than the SLA-bound 5s link handoff is flagged, not silently accepted', () => {
    const events = buildCallerBuyerJourneyFixture({ smsHandoffDeltaMs: F.SMS_HANDOFF_SLA_MS + 1 });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert.strictEqual(r.smsHandoffWithinSla, false);
    assert(r.issues.some((i) => i.startsWith('sms_handoff_sla_breach:')), 'missing SLA breach issue: ' + JSON.stringify(r.issues));
  });

  t('Pass 2: a missing journey stage (e.g. dropped dispatch ticket) is reported, not ignored', () => {
    const events = buildCallerBuyerJourneyFixture().filter((e) => e.step !== F.CALLER_BUYER_JOURNEY_STEPS.DISPATCH_TICKET);
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert(r.issues.includes('missing_stage:dispatch_ticket'));
  });

  t('Pass 2: journey stages replayed out of wall-clock order are refused', () => {
    const events = buildCallerBuyerJourneyFixture();
    const dispatchIdx = events.findIndex((e) => e.step === F.CALLER_BUYER_JOURNEY_STEPS.DISPATCH_TICKET);
    const fulfillIdx = events.findIndex((e) => e.step === F.CALLER_BUYER_JOURNEY_STEPS.FULFILLMENT);
    events[dispatchIdx].tsMs = events[fulfillIdx].tsMs + 1000;
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert(r.issues.some((i) => i.startsWith('out_of_order:')), 'missing out_of_order issue: ' + JSON.stringify(r.issues));
  });

  t('Pass 2: an intake channel outside voice/webchat is rejected', () => {
    const events = buildCallerBuyerJourneyFixture({ channel: 'carrier-pigeon' });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert(r.issues.includes('invalid_intake_channel:carrier-pigeon'));
  });

  t('Pass 2: a preliminary dispatch ticket with no ticket id or ACORD number fails the seam', () => {
    const events = buildCallerBuyerJourneyFixture({ ticketId: null, acordNumber: undefined });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert(r.issues.includes('dispatch_ticket_missing_identifier'));
  });

  t('Pass 2: an unpaid Stripe-Gumroad fulfillment hand-off never reaches "pass"', () => {
    const events = buildCallerBuyerJourneyFixture({ provider: 'gumroad', paid: false });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert(r.issues.includes('fulfillment_not_paid'));
  });

  t('Pass 2: a fulfillment provider outside Stripe/Gumroad is rejected, not silently fulfilled', () => {
    const events = buildCallerBuyerJourneyFixture({ provider: 'paypal' });
    const r = F.verifyCallerBuyerJourney(events);
    assert.strictEqual(r.pass, false);
    assert(r.issues.includes('invalid_fulfillment_provider:paypal'));
  });

  console.log('\nEnd to end (fake Stripe)');

  await ta('a real payer gets a token that resolves to the right archive', async () => {
    const fetchJson = fakeStripe({ cs_paid: paidSession(RELEASED_ENTRY.price_id) });
    const sess = await F.fetchSession('cs_paid', { apiKey: 'sk_test_fake', fetchJson });
    assert.strictEqual(sess.ok, true);
    const ent = F.entitlementFromSession(sess.session, manifest);
    assert.strictEqual(ent.ok, true);
    const tok = F.mintToken({ sku: ent.sku, sessionId: 'cs_paid', secret: SECRET, nowSeconds: NOW });
    const v = F.verifyToken(tok, SECRET, NOW);
    assert.strictEqual(v.ok, true);
    const art = F.resolveArtifact(manifest, v.sku, PRODUCTS);
    assert.strictEqual(art.ok, true);
    assert.strictEqual(path.basename(art.file), RELEASED_ENTRY.file);
    assert(fs.statSync(art.file).size > 0, 'delivered a zero-byte archive');
  });

  await ta('an invented session id is refused before Stripe is even called', async () => {
    let called = false;
    const fetchJson = async () => { called = true; return { status: 200, body: {} }; };
    const r = await F.fetchSession('not-a-session', { apiKey: 'sk_test_fake', fetchJson });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.reason, 'bad_session_id');
    assert.strictEqual(called, false, 'malformed id was sent to Stripe');
  });

  await ta('a session Stripe does not know is refused', async () => {
    const fetchJson = fakeStripe({});
    const r = await F.fetchSession('cs_ghost', { apiKey: 'sk_test_fake', fetchJson });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.reason, 'no_such_session');
  });

  await ta('Pass 4: multi-turn Mirofish adversarial buyer journey delivers fulfillment token only when verified', async () => {
    const turns = [
      { text: 'hey can you hear me—', interrupted: true, confidence: 0.5 },
      { text: 'loud traffic here on the road', interrupted: false, confidence: 0.35 },
      { text: 'I saw the price but $97 is too expensive for our shop', interrupted: false, confidence: 0.9 },
      { text: 'mi telefono es 214-555-0100, perdon, 754-334-2877', interrupted: false, confidence: 0.95 }
    ];
    const sim = simulateAdversarialBuyerJourney(turns, {
      session: paidSession(RELEASED_ENTRY.price_id),
      catalog: manifest,
      productsDir: PRODUCTS,
      secret: SECRET,
      nowSeconds: NOW
    });
    assert.strictEqual(sim.totalTurns, 4);
    assert.strictEqual(sim.processedTurns, 3);
    assert.strictEqual(sim.interruptedTurns, 1);
    assert.strictEqual(sim.trace[0].action, 'RECONFIRM');
    assert.strictEqual(sim.trace[1].action, 'REFRAME_ROI');
    assert.strictEqual(sim.trace[2].resolvedData, '+17543342877');
    assert.strictEqual(sim.fulfillment.granted, true);
    assert.strictEqual(path.basename(sim.fulfillment.artifact.file), RELEASED_ENTRY.file);
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed\n');
  return fail === 0;
}

if (require.main === module) {
  runTests().then((ok) => {
    process.exit(ok ? 0 : 1);
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = {
  NOW,
  SECRET,
  PRODUCTS,
  manifest,
  fakeStripe,
  paidSession,
  CONFIDENCE_RECONFIRM_THRESHOLD,
  resolveInterruptions,
  mergeInterruptedTurns,
  extractDigits,
  applyDigitCorrection,
  resolveDigitCorrection,
  detectLanguage,
  detectAdversarialIntent,
  noiseGate,
  requiresAcousticReprompt,
  detectPriceObjection,
  routeBuyerObjection,
  simulateAdversarialBuyerJourney,
  validateFulfillmentSeams,
  buildCallerBuyerJourneyFixture,
  runTests,
};
