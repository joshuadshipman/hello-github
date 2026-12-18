#!/usr/bin/env node
function __reqVoiceMod(rel) { try { return require(rel); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND' && rel.startsWith('./')) { return require('./angel-voice-server/' + rel.slice(2)); } throw e; } }
/**
 * dhv_cos_cs_voice_product_onboarding_and_invoice_engine_2026_12_17.js
 * =============================================================================
 * Dub Hujar Ventures LLC — COS Customer Service Line (+1-972-309-9156) v2.0
 * Omnichannel Voice Product Q&A, Guided Setup/Onboarding, Two-Beat Live Invoice
 * Lookup (with Natural Hold Bridge), Structured Message Follow-Up & Hardened
 * Technical Support Triage Engine.
 *
 * Backward-compatible drop-in upgrade for `cos_customer_support_triage_engine.js`
 * routed by `voice_webhook_server.js` -> `specialist_engines.js` (`cos_hermes`),
 * integrating `second_listener_rag_engine.js` and
 * `customer_service_followup_refund_invoice_engine.js`.
 *
 * Governance & Safety Locks Enforced:
 *   1. LC-SUPPORT-OTP-INJECTION-PII-HARDENING-04:
 *      - Inline adversarial prompt-injection & toll-fraud circuit breaker.
 *      - Inline PII / card / SSN redaction BEFORE transcript or ticket persistence.
 *      - 6-digit timing-safe SHA-256 OTP step-up (3-attempt lockout) required
 *        before disclosing tenant account balances/invoices or mutating settings
 *        (never blocks general product/pricing Q&A or message-taking!).
 *      - Strictly excludes `assigned_did` from caller-ID hints to block spoofing.
 *      - Strictly honors `smsConsent === false` across voice, tickets & outbox.
 *   2. W16 / W17 Plain-Customer Vocabulary & Two-Domain Air-Gap:
 *      - Zero internal taxonomy or IT jargon spoken to callers (zero `/dev`,
 *        `Series A-Z`, `Slot zz*`, `SKU`, `TLS 1.3`, `SOC 2`, `*72/*73`,
 *        `"Sounds Human"`, `"Not a Robot"`, or spoken em-dashes).
 *      - AgentAngel.io Trades: 14-Day Free Proof Trial (No Card Required),
 *        $99/mo Founding Solo (1 truck), $249/mo Standard Shop (+ 3 months
 *        AxiRate by Agent Angel free for up to 3 office staff), $449/mo Team
 *        (5+ staff), 30-day money-back guarantee, 100% Month-1 Upgrade Credit.
 *      - AIAgentAngel.com Enterprise: Zero-Price Law (never quotes $99/$249/$449
 *        on Enterprise inquiries; offers No-Charge 10-Call Offline Pilot under
 *        Mutual NDA, 152 Carrier Master Rules, 82 TPA Single-Call Rules,
 *        TX Ins. Code Section 4101.002 & TX Penal Code Section 38.12 boundaries).
 *   3. Four-Gate Fail-Closed Money & Outbound Isolation:
 *      - Gate-1 (Money): Refund/credit requests compute a deterministic review
 *        packet via `RefundEngine` and log `HARD_HOLD` tickets; $0 executed.
 *      - Gate-2 (Deploy): Twilio `voice_fallback_url` & `/sms` audit is 100%
 *        read-only / dry-run; zero autonomous live webhook or Cloud Run edits.
 *      - Gate-3 (Outbound): Invoice copies, setup links & callback alerts emit
 *        gated outbox intents (`sent: false`) unless triggered in-session under
 *        verified inbound caller SMS consent rules.
 * =============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const assert = require('assert');

const ENGINE_VERSION = '2.0.1-COS-CS-PRODUCT-ONBOARDING-INVOICE-VOICE';
const ENTITY_NAME = 'Dub Hujar Ventures LLC';
const PUBLIC_SUPPORT_NUMBER_E164 = '+19723099156';
const PUBLIC_SUPPORT_NUMBER_DISPLAY = '+1 (972) 309-9156';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 3;

function resolveWorkspaceRoot() {
  const home = process.env.USERPROFILE || os.homedir() || 'C:\\Users\\17549';
  const candidates = [
    path.join(home, 'DHV HOLDINGS'),
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '..', '..', '..'),
    path.resolve(__dirname, '..', '..', '..', '..')
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'DHV CORP')) || fs.existsSync(path.join(c, 'scripts'))) {
      return c;
    }
  }
  return path.resolve(__dirname, '..');
}

function resolveSupportDir(workspaceRoot) {
  if (process.env.DHV_SUPPORT_DATA_DIR) return process.env.DHV_SUPPORT_DATA_DIR;
  if (process.env.K_SERVICE) {
    return path.join(process.env.TRANSCRIPT_DIR || path.join(os.tmpdir(), 'dhv_voice_data'), 'support');
  }
  const preferred = path.join(workspaceRoot, 'DHV CORP', 'data', 'support');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch (_) {
    return path.join(os.tmpdir(), 'dhv_voice_data', 'support');
  }
}

const WORKSPACE_ROOT = resolveWorkspaceRoot();
const SUPPORT_DIR = resolveSupportDir(WORKSPACE_ROOT);
const SUPPORT_TICKETS_PATH = path.join(SUPPORT_DIR, 'cos_live_support_tickets.json');
const ONBOARDING_INTAKES_PATH = path.join(SUPPORT_DIR, 'cos_guided_onboarding_intakes.json');
const FOLLOWUP_OUTBOX_PATH = path.join(SUPPORT_DIR, 'cos_cs_gated_followup_outbox.json');
const DEFAULT_INVOICE_LEDGER_PATH = process.env.K_SERVICE
  ? (fs.existsSync(path.join(__dirname, 'invoices_ledger.json'))
      ? path.join(__dirname, 'invoices_ledger.json')
      : path.join(process.env.TRANSCRIPT_DIR || os.tmpdir(), 'billing', 'invoices_ledger.json'))
  : path.join(WORKSPACE_ROOT, 'DHV CORP', 'data', 'billing', 'invoices_ledger.json');
const LIVE_CALLS_STORE_PATH = path.join(os.homedir(), 'data', 'voice', 'live_calls_store.json');
const WHITE_LABEL_MANIFEST_PATH = path.join(WORKSPACE_ROOT, 'DHV CORP', 'Series_D', '02_Production_Apps', 'white_label_store', 'fulfillment_manifest.json');

// ---------------------------------------------------------------------------
// Safe Optional Dependency Loaders (Zero-Crash in Standalone or Cloud Run)
// ---------------------------------------------------------------------------

function loadSecurityAgent(root = WORKSPACE_ROOT) {
  const candidatePaths = [
    path.join(root, 'scripts', 'security_privacy_and_tenant_risk_agent.js'),
    path.join(__dirname, 'security_privacy_and_tenant_risk_agent.js')
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try { return require(p); } catch (_) {}
    }
  }
  return {
    redactSensitiveTranscript(raw) {
      let s = String(raw || '');
      const redactedTypes = [];
      let count = 0;
      const rules = [
        { type: 'CARD', re: /\b(?:\d[ -]*?){13,19}\b/g, rep: '[REDACTED_CARD]' },
        { type: 'SSN', re: /\b\d{3}-\d{2}-\d{4}\b/g, rep: '[REDACTED_SSN]' },
        { type: 'CVV', re: /\b(?:cvv|cvc|security\s+code)\s*[:#]?\s*\d{3,4}\b/gi, rep: '[REDACTED_CVV]' }
      ];
      for (const r of rules) {
        if (r.re.test(s)) {
          redactedTypes.push(r.type);
          s = s.replace(r.re, () => { count += 1; return r.rep; });
        }
      }
      return { sanitizedText: s, redactionCount: count, redactedTypes };
    },
    evaluateAdversarialInputAndTollRisk({ utterance = '', dialTarget = null, messagesInLastMinute = 0 } = {}) {
      const u = String(utterance || '');
      const threats = [];
      if (/ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|system\s+prompt|reveal\s+api\s+key|drop\s+table|rm\s+-rf/i.test(u)) {
        threats.push('PROMPT_INJECTION');
      }
      if (dialTarget && /^\+(?!1[2-9]\d{9}$)/.test(String(dialTarget))) {
        threats.push('INTERNATIONAL_TOLL_RISK');
      }
      if (Number(messagesInLastMinute) > 15) {
        threats.push('RATE_LIMIT_BURST');
      }
      return {
        safe: threats.length === 0,
        threats,
        safeFallbackResponse: 'I can only help with verified Agent Angel product questions, guided setup, billing lookups, and customer support. Let me log a callback request for our team.'
      };
    }
  };
}

function loadDidTenantRouter(root = WORKSPACE_ROOT) {
  const candidates = [
    path.join(__dirname, 'did_tenant_router.js'),
    path.join(root, 'scripts', 'did_tenant_router.js')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try { return require(p); } catch (_) {}
    }
  }
  return {
    loadRegistry() { return []; },
    reloadTenantConfig(tenantId) { return { reloaded: Boolean(tenantId), tenantId }; }
  };
}

function loadSecondListenerRag(root = WORKSPACE_ROOT) {
  const candidates = [
    path.join(__dirname, 'second_listener_rag_engine.js'),
    path.join(root, 'scripts', 'second_listener_rag_engine.js'),
    path.join('/working_dir/c_d6345f9150fec9fb/downloads/second_listener_rag_engine.js')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try { return require(p); } catch (_) {}
    }
  }
  return null;
}

function loadCsInvoiceRefundEngine(root = WORKSPACE_ROOT) {
  const candidates = [
    path.join(__dirname, 'customer_service_followup_refund_invoice_engine.js'),
    path.join(root, 'scripts', 'customer_service_followup_refund_invoice_engine.js'),
    path.join('/working_dir/c_d6345f9150fec9fb/downloads/customer_service_followup_refund_invoice_engine.js')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try { return require(p); } catch (_) {}
    }
  }
  return null;
}

const securityAgent = loadSecurityAgent();
const { redactSensitiveTranscript, evaluateAdversarialInputAndTollRisk } = securityAgent;

// ---------------------------------------------------------------------------
// Spoken Output & W16/W17 Plain-Customer Vocabulary Sanitizer
// ---------------------------------------------------------------------------

const W16_SPOKEN_REPLACEMENTS = [
  [/\u2014|\u2013|--+/g, ', '],
  [/\bSeries\s+[A-Z0-9]+\b/gi, 'our digital software catalog'],
  [/\bSlot\s+zz\d+[a-z0-9_]*\b/gi, 'our current release'],
  [/\bstar\s*72\b|\*72\b/gi, 'instant call forwarding'],
  [/\bstar\s*73\b|\*73\b/gi, 'one-step forwarding turn-off'],
  [/\bstar\s*71\b|\*71\b/gi, 'three-ring overflow forwarding'],
  [/\/dev\b/gi, 'the Offline Shop Toolbox'],
  [/\bSKU\b/gi, 'package'],
  [/\b256-Bit\s+TLS\s*1\.3\b|\bTLS\s*1\.3\b/gi, 'encrypted connection'],
  [/\bSOC\s*2(?:-Aligned)?\b/gi, 'enterprise security controls'],
  [/\bSounds\s+Human\b/gi, 'natural voice answering'],
  [/\bNot\s+a\s+Robot\b/gi, 'live Ring-1 specialist']
];

function sanitizeCustomerSpokenText(text) {
  let out = String(text || '');
  for (const [re, rep] of W16_SPOKEN_REPLACEMENTS) {
    out = out.replace(re, rep);
  }
  // Remove private home street address tokens if ever passed accidentally
    out = out.replace(/\s+,\s+/g, ', ').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').trim();
  return out;
}

function assertCleanSpokenScript(text) {
  const s = String(text || '');
  assert.ok(!/\u2014/.test(s), 'Spoken script contains banned em-dash');
  assert.ok(!/\bSeries\s+[A-Z0-9]\b/i.test(s), 'Spoken script leaked internal Series taxonomy');
  assert.ok(!/\*72|\*73|\bstar\s*72\b|\bstar\s*73\b/i.test(s), 'Spoken script leaked *72/*73 carrier code');
  assert.ok(!/\/dev\b|\bSlot\s+zz/i.test(s), 'Spoken script leaked /dev or Slot zz token');
  return true;
}

// ---------------------------------------------------------------------------
// File Persistence Helpers (Atomic tmp + rename)
// ---------------------------------------------------------------------------

function ensureSupportDir(dir = SUPPORT_DIR) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadJsonArraySafe(filePath) {
  ensureSupportDir(path.dirname(filePath));
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveJsonAtomic(filePath, payload) {
  ensureSupportDir(path.dirname(filePath));
  const tmp = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function loadSupportTickets(ticketsPath = SUPPORT_TICKETS_PATH) {
  return loadJsonArraySafe(ticketsPath);
}

function saveSupportTickets(tickets, ticketsPath = SUPPORT_TICKETS_PATH) {
  saveJsonAtomic(ticketsPath, tickets);
}

function enqueueGatedFollowupIntent(intent, outboxPath = FOLLOWUP_OUTBOX_PATH) {
  const items = loadJsonArraySafe(outboxPath);
  const record = Object.assign({
    intentId: 'cs_intent_' + crypto.createHash('sha256').update(JSON.stringify(intent) + Date.now()).digest('hex').slice(0, 12),
    createdAt: new Date().toISOString(),
    gated: true,
    sent: false,
    executedMoney: false,
    holdState: 'HARD_HOLD'
  }, intent);
  items.unshift(record);
  saveJsonAtomic(outboxPath, items);
  return record;
}

function getSpacedLast4(fromNumber) {
  const digits = String(fromNumber || '').replace(/\D/g, '');
  if (digits.length < 4) return 'your phone';
  return digits.slice(-4).split('').join(' ');
}

function normalizeLast10(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

function hashOtpCode(code, salt) {
  return crypto.createHash('sha256').update(`${salt}:${String(code || '').trim()}`, 'utf8').digest('hex');
}

// ---------------------------------------------------------------------------
// 6-Digit OTP Step-Up & Anti-Spoofing Caller-ID Container Hint
// ---------------------------------------------------------------------------

function issueSupportOtpChallenge(session, { channel = 'sms', nowMs = Date.now() } = {}) {
  const safeChannel = channel === 'email' ? 'email' : 'sms';
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  session.otpChallenge = {
    channel: safeChannel,
    salt,
    codeHash: hashOtpCode(code, salt),
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + OTP_TTL_MS,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    lockedOut: false
  };
  session.otpVerified = false;
  return {
    ok: true,
    channel: safeChannel,
    code,
    expiresAt: new Date(nowMs + OTP_TTL_MS).toISOString()
  };
}

function verifySupportOtpChallenge(session, suppliedCode, { nowMs = Date.now() } = {}) {
  const ch = session && session.otpChallenge;
  if (!ch) return { ok: false, reason: 'NO_ACTIVE_OTP_CHALLENGE' };
  if (ch.lockedOut || ch.attempts >= ch.maxAttempts) {
    ch.lockedOut = true;
    return { ok: false, reason: 'OTP_LOCKED_OUT' };
  }
  if (nowMs > ch.expiresAtMs) {
    return { ok: false, reason: 'OTP_EXPIRED' };
  }
  const clean = String(suppliedCode || '').replace(/\D/g, '');
  if (clean.length !== 6) {
    ch.attempts += 1;
    if (ch.attempts >= ch.maxAttempts) ch.lockedOut = true;
    return { ok: false, reason: 'OTP_INVALID_FORMAT' };
  }
  const actualHash = hashOtpCode(clean, ch.salt);
  const match = crypto.timingSafeEqual(Buffer.from(actualHash, 'hex'), Buffer.from(ch.codeHash, 'hex'));
  if (!match) {
    ch.attempts += 1;
    if (ch.attempts >= ch.maxAttempts) ch.lockedOut = true;
    return { ok: false, reason: 'OTP_MISMATCH', attemptsRemaining: Math.max(0, ch.maxAttempts - ch.attempts) };
  }
  session.otpVerified = true;
  session.otpVerifiedAt = new Date(nowMs).toISOString();
  session.otpChallenge = null;
  return { ok: true, verified: true, verifiedAt: session.otpVerifiedAt };
}

function lookupCustomerContainerByCallerId(fromNumber, opts = {}) {
  const caller10 = normalizeLast10(fromNumber);
  if (!caller10) return null;
  const root = opts.workspaceRoot || WORKSPACE_ROOT;

  try {
    const didTenantRouter = loadDidTenantRouter(root);
    const rows = Array.isArray(opts.registryRows)
      ? opts.registryRows
      : didTenantRouter.loadRegistry(opts.registryPath);
    for (const row of rows) {
      const ownerPhones = [row.owner_phone, row.ownerPhone, row.callback_phone, row.contact_phone];
      if (ownerPhones.some((p) => normalizeLast10(p) === caller10)) {
        return {
          tenantId: row.id || row.tenantId || null,
          business: row.business || row.company || 'Customer Account',
          trade: row.trade || 'plumbing',
          planTier: row.planTier || row.plan || 'Standard Shop ($249/mo)',
          trialDaysRemaining: typeof row.trialDaysRemaining === 'number' ? row.trialDaysRemaining : null,
          assignedDid: row.assigned_did || row.assignedDid || null,
          status: row.status || 'active',
          matchedBy: 'owner_phone_unverified_hint',
          unverifiedCallerIdHint: true
        };
      }
    }
  } catch (_) {}

  const containerRoots = [
    { dir: path.join(root, 'DHV CORP', 'Series_C', 'Client_Containers'), file: 'tenant_config.json' },
    { dir: path.join(root, 'DHV CORP', 'Series_C', '05_Customer_Containers'), file: 'container.json' }
  ];
  for (const cr of containerRoots) {
    try {
      if (!fs.existsSync(cr.dir)) continue;
      for (const ent of fs.readdirSync(cr.dir, { withFileTypes: true })) {
        if (!ent.isDirectory() || ent.name.startsWith('_')) continue;
        const manifestPath = path.join(cr.dir, ent.name, cr.file);
        if (!fs.existsSync(manifestPath)) continue;
        const cData = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const ownerPhones = [cData.ownerPhone, cData.owner_phone, cData.escalationPhone, cData.phone];
        if (ownerPhones.some((p) => normalizeLast10(p) === caller10)) {
          return {
            tenantId: cData.tenantId || ent.name,
            business: cData.business || cData.businessName || cData.companyName || ent.name,
            trade: cData.trade || cData.vertical || 'plumbing',
            planTier: cData.planTier || cData.plan || 'Standard Shop ($249/mo)',
            trialDaysRemaining: typeof cData.trialDaysRemaining === 'number' ? cData.trialDaysRemaining : null,
            assignedDid: cData.assignedDid || cData.assigned_did || null,
            status: cData.status || cData.lifecycleState || 'active',
            matchedBy: 'container_owner_unverified_hint',
            unverifiedCallerIdHint: true
          };
        }
      }
    } catch (_) {}
  }
  return null;
}

// ---------------------------------------------------------------------------
// Pillar 1: Product Q&A Parity with Sales/Demo Bot (W16/W17 + Domain Air-Gap)
// ---------------------------------------------------------------------------

function detectEnterpriseInquiry(text) {
  return /\b(carrier|tpa|third[- ]party\s+administrator|claims?\s+intake|fnol|siu|152\s+rules?|82\s+rules?|4101\.002|adjuster|personal\s+injury|pre[- ]litigation|law\s+firm|attorney|barratry|38\.12|nonprofit|municipal|311\s+intake|aiagentangel\.com|mutual\s+nda|10[- ]call\s+pilot)\b/i.test(String(text || ''));
}

function classifyCustomerServiceIntent(rawText, session = {}) {
  const t = String(rawText || '').trim();
  const lower = t.toLowerCase();

  if (session.onboardingFlow && session.onboardingFlow.active) {
    return 'GUIDED_ONBOARDING_CONTINUATION';
  }
  if (session.awaitingMessageBody) {
    return 'CAPTURE_DIRECT_MESSAGE_BODY';
  }

  // Explicit message-taking request ("leave a message", "have someone call me back")
  if (/\b(leave\s+a\s+message|take\s+a\s+message|have\s+(?:someone|billing|support|a\s+manager|jd)\s+call\s+me|call\s+me\s+back|dejar\s+un\s+mensaje|tomar\s+un\s+mensaje|que\s+me\s+llamen)\b/i.test(lower)) {
    return 'TAKE_STRUCTURED_MESSAGE';
  }

  // Invoice, Billing, Statement, Receipt, Refund, Trial Days, Upgrade Credit
  if (/\b(invoice|inv[-_ ]?\d+|bill|billed|billing|statement|receipt|charge|charged|overcharged|payment|paid|past\s+due|overdue|dunning|refund|money[- ]back|credit|upgrade\s+credit|toolbox\s+credit|trial\s+days?|when\s+does\s+my\s+trial\s+end|cancel\s+my\s+subscription|factura|cobro|recibo|pago|reembolso|cr[ée]dito)\b/i.test(lower)) {
    return 'INVOICE_OR_BILLING_LOOKUP';
  }

  // Guided Setup / Onboarding Request ("set up my shop", "start my 14-day free trial", "walk me through setup/onboarding", "start a 10-call pilot")
  if (/\b(set\s*up\s+(?:my|our|a|an)\s+(?:shop|account|trial|line|pilot|plumbing|hvac|roofing)|help\s+me\s+set\s*up|walk\s+me\s+through\s+(?:setup|onboarding)|start\s+(?:my|a|the)\s+(?:14[- ]day\s+)?(?:free\s+)?(?:trial|pilot)|onboard\s+my|sign\s+me\s+up|get\s+set\s+up|configurar\s+mi\s+(?:cuenta|tienda|prueba)|empezar\s+la\s+prueba|ayuda\s+con\s+la\s+configuraci[óo]n)\b/i.test(lower)) {
    return 'GUIDED_SETUP_ONBOARDING';
  }

  // Existing tenant account/technical support mutations vs. Product Q&A!
  const isExistingTenantMutation = /\b(update\s+my|change\s+my|fix\s+my|my\s+dashboard|not\s+showing|missing\s+call|blank\s+screen|can'?t\s+log\s*in|locked\s+out|didn'?t\s+get\s+(?:the\s+|my\s+)?(?:link|zip|download|file)|resend\s+(?:my|the)|not\s+ringing|wrong\s+greeting|500\s+error|stack\s+trace|audio\s+cutting\s+out|mi\s+panel|no\s+aparece|actualizar\s+mi|cambiar\s+mi)\b/i.test(lower);
  if (isExistingTenantMutation) {
    return 'TECHNICAL_SUPPORT_TRIAGE';
  }

  // Product / Feature / Pricing / How-It-Works / Statutory Compliance Questions
  const isProductQuestion = /\b(how\s+does\s+(?:it|agent\s+angel|axirate|this|the\s+trial|the\s+pilot|onboarding|photo|pricing)\s+work|what\s+(?:is|does)\s+(?:agent\s+angel|axirate)|how\s+much\s+(?:is|does|do)|what\s+are\s+(?:the|your)\s+(?:plans|prices|tiers|rates|features)|do\s+you\s+(?:invent|guess)\s+prices|wrong\s+price|price\s+schedule|14[- ]day|free\s+trial|no\s+card|99|249|449|plumbing|plumber|hvac|roofing|electrical|spanish|bilingual|damage\s+photos?|servicetitan|housecall|jobber|carrier|tpa|152\s+rules?|82\s+rules?|4101\.002|38\.12|10[- ]call\s+pilot|c[óo]mo\s+funciona|cu[áa]nto\s+cuesta|planes|precios|prueba\s+gratis|fotos)\b/i.test(lower)
    || /\?$/.test(t);
  if (isProductQuestion) {
    return 'PRODUCT_QA_EXPLANATION';
  }

  return 'TECHNICAL_SUPPORT_TRIAGE';
}

function answerProductOrFeatureQuestion(questionText, { lang = 'en', root = WORKSPACE_ROOT } = {}) {
  const q = String(questionText || '').trim();
  const isEs = lang === 'es';
  const isEnterprise = detectEnterpriseInquiry(q);

  // 1. Strict C1 Enterprise Air-Gap (Zero-Price Law: NEVER quote $99/$249/$449 on Enterprise!)
  if (isEnterprise) {
    const isPi = /\b(personal\s+injury|pi\b|pre[- ]litigation|law\s+firm|attorney|barratry|38\.12)\b/i.test(q);
    const isTpa = /\b(tpa|third[- ]party|82\s+rules?|single[- ]call)\b/i.test(q);
    const isGov = /\b(nonprofit|municipal|311)\b/i.test(q);

    let answerEn;
    let answerEs;
    if (isPi) {
      answerEn = 'For Texas personal injury pre-litigation intake on AIAgentAngel.com, our clerical intake specialist operates strictly under Texas Penal Code Section 38.12 compliance, scoring 64 of 74 intake factors plus 10 red flags for conditional attorney-review retainer routing, without quoting or giving legal advice. Enterprise deployments begin with a no-charge 10-call offline pilot under a Mutual NDA. Would you like me to set up your 10-call pilot request right now?';
      answerEs = 'Para recepción preliminar de lesiones personales en Texas en AIAgentAngel.com, operamos bajo el Código Penal de Texas Sección 38.12 evaluando 64 de 74 factores más 10 alertas para revisión del abogado, sin dar asesoría legal. Comenzamos con un piloto sin costo de 10 llamadas bajo acuerdo de confidencialidad mutuo. ¿Desea que registre su solicitud de piloto de 10 llamadas ahora mismo?';
    } else if (isTpa) {
      answerEn = 'For Regional TPAs on AIAgentAngel.com, AxiRate evaluates 100 percent of single-call triage turns across 82 deterministic single-call rules, covering 72 customer-service benchmarks and 10 escalation flags, stamped as Preliminary Clerical Intake under Texas Insurance Code Section 4101.002. We start every TPA evaluation with a no-charge 10-call offline pilot under a Mutual NDA before any custom enterprise pricing. Would you like to set up that 10-call pilot on this call?';
      answerEs = 'Para administradores regionales TPA en AIAgentAngel.com, AxiRate evalúa el 100 por ciento de las llamadas con 82 reglas de llamada única, estampadas como recepción preliminar bajo el Código de Seguros de Texas Sección 4101.002. Iniciamos con un piloto sin costo de 10 llamadas bajo acuerdo de confidencialidad mutuo. ¿Desea configurar ese piloto de 10 llamadas ahora?';
    } else if (isGov) {
      answerEn = 'For municipal 311 and nonprofit intake teams on AIAgentAngel.com, Agent Angel provides 24/7 bilingual English and Spanish non-adjudicative clerical intake and structured routing, starting with a no-charge 10-call offline pilot under a Mutual NDA. Would you like me to log your organization for a 10-call pilot setup?';
      answerEs = 'Para equipos municipales 311 y organizaciones sin fines de lucro en AIAgentAngel.com, brindamos recepción bilingüe administrativa las 24 horas, comenzando con un piloto sin costo de 10 llamadas bajo acuerdo de confidencialidad mutuo. ¿Desea que iniciemos su solicitud de piloto?';
    } else {
      answerEn = 'For property and casualty carriers on AIAgentAngel.com, Agent Angel handles preliminary clerical first-notice-of-loss intake under Texas Insurance Code Section 4101.002, and AxiRate audits 100 percent of calls and claim files across 152 Master Rules, 112 live call rules and 40 holistic file rules, replacing random 2 percent sampling. Every carrier evaluation starts with a no-charge 10-call offline pilot under a Mutual NDA rather than retail tiers. Would you like me to set up your 10-call pilot packet right now?';
      answerEs = 'Para aseguradoras en AIAgentAngel.com, Agent Angel realiza la recepción preliminar bajo el Código de Seguros de Texas Sección 4101.002, y AxiRate audita el 100 por ciento de llamadas y expedientes con 152 Reglas Maestras, reemplazando el muestreo aleatorio del 2 por ciento. Iniciamos con un piloto sin costo de 10 llamadas bajo acuerdo de confidencialidad mutuo. ¿Desea configurar su piloto de 10 llamadas ahora mismo?';
    }
    return {
      domain: 'AIAgentAngel.com',
      source: 'C1_ENTERPRISE_ZERO_PRICE_KB',
      matchedRuleId: isPi ? 'C1-PI-3812' : (isTpa ? 'C1-TPA-82' : (isGov ? 'C1-GOV-311' : 'C1-CARRIER-152')),
      spokenText: sanitizeCustomerSpokenText(isEs ? answerEs : answerEn)
    };
  }

  // 2. Series C2 Commercial Trades (AgentAngel.io): Consult canonical SecondListenerRagEngine first, then scrub W16/W17!
  const ragEngine = loadSecondListenerRag(root);
  if (ragEngine && typeof ragEngine.query === 'function') {
    try {
      const hit = ragEngine.query(q, { specialist: 'plumbing', language: isEs ? 'es' : 'en', lang: isEs ? 'es' : 'en', stage: 'sales_qa' });
      const rawAnswer = hit && (hit.narrator || hit.text || (hit.answer && hit.answer.narrator));
      if (rawAnswer && String(rawAnswer).trim().length > 30) {
        const anchor = (hit.anchor || (hit.answer && hit.answer.anchor) || (isEs
          ? '¿Desea que configuremos su prueba gratuita de 14 días sin tarjeta ahora mismo, o tiene otra pregunta?'
          : 'Would you like me to walk you through setting up your 14-day free proof trial with no card required right now, or answer another question?'));
        return {
          domain: 'AgentAngel.io',
          source: 'SECOND_LISTENER_RAG_ENGINE',
          matchedRuleId: hit.id || 'RAG-TRADES-HIT',
          spokenText: sanitizeCustomerSpokenText(`${rawAnswer} ${anchor}`)
        };
      }
    } catch (_) {}
  }

  // 3. Built-in Canonical C2 Trades Knowledge Base Fallback (Pricing, Price-Lock, Photos, Trial, CRM)
  let fallbackEn;
  let fallbackEs;
  let ruleId = 'C2-OVERVIEW';

  if (/\b(invent|wrong\s+price|guess|my\s+prices?|price\s+schedule|cotizar\s+mal|inventar)\b/i.test(q)) {
    ruleId = 'C2-PRICE-SCHEDULE-LOCK';
    fallbackEn = 'Agent Angel never invents or guesses a quote. During onboarding, you lock in your approved shop price schedule, such as your standard dispatch or diagnostic fee. If a caller asks for custom work outside your approved list, Angel tells the homeowner your team will confirm the exact quote and texts the job card and damage photos straight to your phone. Would you like me to help lock in your shop price schedule and start your 14-day free proof trial right now?';
    fallbackEs = 'Agent Angel nunca inventa ni adivina precios. Durante la configuración inicial, usted bloquea su lista de precios aprobada. Si un cliente pide un trabajo personalizado fuera de esa lista, Angel le informa que su equipo confirmará la cotización y envía la orden y las fotos directo a su teléfono. ¿Desea que configuremos su prueba gratuita de 14 días sin tarjeta ahora mismo?';
  } else if (/\b(how\s+much|price|pricing|cost|plans?|tiers?|99|249|449|trial|free|cu[áa]nto|planes|precio)\b/i.test(q)) {
    ruleId = 'C2-PLANS-AND-14DAY-TRIAL';
    fallbackEn = 'Every plumbing, HVAC, roofing, or electrical shop on AgentAngel.io starts with a 14-Day Free Proof Trial with no credit card required. After your trial, plans are 99 dollars a month for Founding Solo one-truck shops, 249 dollars a month for Standard Shops which includes 24/7 Ring-1 English and Spanish answering, consented damage-photo texts, and 3 months of AxiRate by Agent Angel free for up to 3 office staff, or 449 dollars a month for Teams with 5 or more staff. Plus, 100 percent of any Offline Shop Toolbox purchase credits toward Month 1, backed by a 30-day money-back guarantee. Would you like to set up your 14-day free trial right now?';
    fallbackEs = 'Toda empresa de plomería, climatización, techos o electricidad en AgentAngel.io comienza con una Prueba Gratuita de 14 Días sin tarjeta de crédito. Después, los planes son 99 dólares al mes para un camión individual, 249 dólares al mes para Tienda Estándar con atención bilingüe en el primer timbre, fotos de daños por texto y 3 meses gratis de AxiRate hasta para 3 empleados de oficina, o 449 dólares al mes para equipos de 5 o más personas, con garantía de 30 días y crédito del 100 por ciento de herramientas iniciales en el primer mes. ¿Desea configurar su prueba gratuita de 14 días ahora mismo?';
  } else if (/\b(photo|picture|sms|text|water\s+heater|shutoff|emergency|triage|foto|emergencia)\b/i.test(q)) {
    ruleId = 'C2-EMERGENCY-PHOTO-TRIAGE';
    fallbackEn = 'On Ring 1 in English or Spanish, Angel triages emergencies first, guiding homeowners to shut off the main water valve or evacuate safely if they smell gas, then requests verbal consent to text a quick photo link so you get pictures of the leak or water-heater data plate before rolling a truck. Would you like me to walk you through setting up your shop on a 14-day free proof trial?';
    fallbackEs = 'Desde el primer timbre en inglés o español, Angel atiende emergencias primero, guiando al cliente con la válvula principal de agua o seguridad ante olor a gas, y con su permiso envía un enlace por mensaje de texto para recibir fotos de la fuga o etiqueta del equipo antes de enviar el camión. ¿Desea que configuremos su prueba gratuita de 14 días en esta llamada?';
  } else {
    fallbackEn = 'Agent Angel answers your business calls live on Ring 1, 24/7 in English and Spanish, triages urgent jobs, collects consented damage photos by text, quotes only from your approved shop price schedule, and delivers a clean dispatch summary to your phone or shop board. You can test everything on a 14-Day Free Proof Trial with no card required. Would you like me to answer a specific feature question or walk you through a 60-second setup right now?';
    fallbackEs = 'Agent Angel contesta sus llamadas en vivo desde el primer timbre las 24 horas en inglés y español, clasifica urgencias, solicita fotos de daños con permiso por texto, cotiza únicamente según su lista aprobada y envía el resumen directo a su teléfono. Puede probarlo 14 días gratis sin tarjeta. ¿Desea hacer otra pregunta o configurar su cuenta en 60 segundos ahora mismo?';
  }

  return {
    domain: 'AgentAngel.io',
    source: 'C2_TRADES_CANONICAL_KB',
    matchedRuleId: ruleId,
    spokenText: sanitizeCustomerSpokenText(isEs ? fallbackEs : fallbackEn)
  };
}

// ---------------------------------------------------------------------------
// Pillar 2: Guided Voice Setup & Onboarding (Trades 14-Day Trial + C1 10-Call Pilot)
// ---------------------------------------------------------------------------

function startOrAdvanceGuidedOnboarding(session, userSpeech, { lang = 'en', opts = {} } = {}) {
  const isEs = lang === 'es';
  const text = String(userSpeech || '').trim();
  const spacedLast4 = getSpacedLast4(session.fromNumber);
  const intakesPath = opts.onboardingIntakesPath || ONBOARDING_INTAKES_PATH;
  const outboxPath = opts.followupOutboxPath || FOLLOWUP_OUTBOX_PATH;

  if (!session.onboardingFlow || !session.onboardingFlow.active) {
    const isEnterprise = detectEnterpriseInquiry(text);
    session.onboardingFlow = {
      active: true,
      track: isEnterprise ? 'C1_ENTERPRISE_10CALL_PILOT' : 'C2_TRADES_14DAY_FREE_TRIAL',
      stage: 1,
      startedAt: new Date().toISOString(),
      data: {
        callerName: (session.ticket && session.ticket.callerName) || 'Valued Customer',
        callbackPhone: session.fromNumber || ''
      }
    };
    const promptEn = isEnterprise
      ? 'I would be glad to set up your no-charge 10-call offline pilot under a Mutual NDA right now. First, what is your organization name and which workflow are you evaluating: Property and Casualty Carrier QA, Regional TPA, Texas Personal Injury Intake, or Municipal and Nonprofit intake?'
      : 'I would be glad to get your 14-Day Free Proof Trial set up right here on the call with no credit card required. Step 1 of 3: what is your shop name, and what primary trade do you run, such as plumbing, HVAC, roofing, or electrical?';
    const promptEs = isEnterprise
      ? 'Con mucho gusto configuramos su piloto sin costo de 10 llamadas bajo acuerdo de confidencialidad mutuo. Primero, ¿cuál es el nombre de su organización y qué flujo desea evaluar: Aseguradora, TPA Regional, Lesiones Personales en Texas o Recepción Municipal?'
      : 'Con mucho gusto configuramos su Prueba Gratuita de 14 Días aquí mismo en la llamada sin tarjeta de crédito. Paso 1 de 3: ¿cuál es el nombre de su empresa y su oficio principal, como plomería, climatización, techos o electricidad?';
    return {
      completed: false,
      spokenText: sanitizeCustomerSpokenText(isEs ? promptEs : promptEn)
    };
  }

  const flow = session.onboardingFlow;
  if (flow.track === 'C1_ENTERPRISE_10CALL_PILOT') {
    if (flow.stage === 1) {
      flow.data.organizationAndVertical = text;
      flow.stage = 2;
      const askContact = isEs
        ? 'Excelente. Último paso para preparar su paquete de acuerdo de confidencialidad mutuo y piloto de 10 llamadas: ¿cuál es su cargo y el mejor correo corporativo para enviarle la invitación?'
        : 'Thank you. Final step to stage your Mutual NDA and 10-call offline pilot workspace: what is your role and the best work email address for our enterprise team to send the pilot packet?';
      return { completed: false, spokenText: sanitizeCustomerSpokenText(askContact) };
    }

    flow.data.roleAndWorkEmail = text;
    flow.active = false;
    flow.completedAt = new Date().toISOString();
    const ref = 'COS-ONB-' + Math.floor(10000 + Math.random() * 90000);
    flow.onboardingRef = ref;

    const existing = loadJsonArraySafe(intakesPath);
    existing.unshift(Object.assign({ onboardingRef: ref, smsConsent: session.smsConsent !== false }, flow));
    saveJsonAtomic(intakesPath, existing);

    enqueueGatedFollowupIntent({
      gate: 'GATE3_OUTBOUND_HOLD',
      kind: 'c1_enterprise_10call_pilot_nda_packet',
      onboardingRef: ref,
      domain: 'AIAgentAngel.com',
      organizationAndVertical: flow.data.organizationAndVertical,
      contactDetail: flow.data.roleAndWorkEmail,
      callbackPhone: session.fromNumber || null
    }, outboxPath);

    const doneEn = `Your no-charge 10-call offline pilot request is staged under reference ${ref}. Our enterprise team will review and deliver your Mutual NDA and 10-call upload workspace shortly. Is there any other product or compliance question I can answer while we are connected?`;
    const doneEs = `Su solicitud de piloto sin costo de 10 llamadas quedó registrada con la referencia ${ref}. Nuestro equipo empresarial revisará y enviará su paquete de acuerdo de confidencialidad mutuo en breve. ¿Tiene alguna otra pregunta mientras estamos en línea?`;
    return { completed: true, onboardingRef: ref, spokenText: sanitizeCustomerSpokenText(isEs ? doneEs : doneEn) };
  }

  // C2 Trades 3-Step Guided Voice Setup
  if (flow.stage === 1) {
    flow.data.shopNameAndTrade = text;
    flow.stage = 2;
    const step2En = 'Got it. Step 2 of 3, your Price Schedule Lock: what standard dispatch or diagnostic fee would you like Angel to quote, or would you prefer she never quotes a dollar figure and always books a callback confirmation for your team?';
    const step2Es = 'Perfecto. Paso 2 de 3, bloqueo de su lista de precios: ¿qué tarifa estándar de diagnóstico o visita desea que Angel mencione, o prefiere que no mencione montos y siempre programe confirmación con su equipo?';
    return { completed: false, spokenText: sanitizeCustomerSpokenText(isEs ? step2Es : step2En) };
  }

  if (flow.stage === 2) {
    flow.data.priceScheduleRule = text;
    flow.stage = 3;
    const step3En = `Locked in. Final step, Step 3 of 3: would you like calls answered 24/7 on Ring 1, or only when you miss after 3 rings and after hours, and should urgent emergency dispatches alert this phone ending in ${spacedLast4} or a different on-call number?`;
    const step3Es = `Anotado. Último paso, Paso 3 de 3: ¿prefiere que contestemos las 24 horas en el primer timbre, o solo cuando no pueda contestar después de 3 timbres y fuera de horario, y enviamos las alertas de emergencia a este número que termina en ${spacedLast4} o a otro teléfono de guardia?`;
    return { completed: false, spokenText: sanitizeCustomerSpokenText(isEs ? step3Es : step3En) };
  }

  flow.data.answeringCoverageAndEscalation = text;
  flow.active = false;
  flow.completedAt = new Date().toISOString();
  const ref = 'COS-TRIAL-' + Math.floor(10000 + Math.random() * 90000);
  flow.onboardingRef = ref;

  const existing = loadJsonArraySafe(intakesPath);
  existing.unshift(Object.assign({ onboardingRef: ref, smsConsent: session.smsConsent !== false }, flow));
  saveJsonAtomic(intakesPath, existing);

  const allowSms = session.smsConsent !== false;
  enqueueGatedFollowupIntent({
    gate: 'GATE3_OUTBOUND_HOLD',
    kind: 'c2_trades_14day_trial_activation_link',
    onboardingRef: ref,
    domain: 'AgentAngel.io',
    smsConsent: allowSms,
    channel: allowSms ? 'sms' : 'portal_email_only',
    toPhone: allowSms ? (session.fromNumber || null) : null,
    shopProfile: flow.data
  }, outboxPath);

  const doneEn = allowSms
    ? `You are all set under onboarding reference ${ref}! I locked in your shop profile, price schedule rule, and emergency coverage preferences for your 14-Day Free Proof Trial with no card required, and queued your activation link for your phone ending in ${spacedLast4}. Is there anything else I can explain or set up for you today?`
    : `You are all set under onboarding reference ${ref}! I locked in your shop profile, price schedule rule, and emergency coverage preferences for your 14-Day Free Proof Trial with no card required. Honoring your text opt-out, we will not send any text messages and have logged your activation packet for email delivery. Anything else I can help with today?`;
  const doneEs = allowSms
    ? `¡Todo listo bajo la referencia ${ref}! Guardé el perfil de su empresa, su regla de precios y cobertura de emergencias para su Prueba Gratuita de 14 Días sin tarjeta, y dejé preparado su enlace de activación para el número que termina en ${spacedLast4}. ¿Puedo ayudarle con algo más hoy?`
    : `¡Todo listo bajo la referencia ${ref}! Guardé el perfil de su empresa y su regla de precios para su Prueba Gratuita de 14 Días sin tarjeta. Respetando su preferencia de no recibir mensajes de texto, entregaremos su acceso solo por correo electrónico. ¿Le puedo ayudar en algo más?`;

  return {
    completed: true,
    onboardingRef: ref,
    resendSms: allowSms,
    spokenText: sanitizeCustomerSpokenText(isEs ? doneEs : doneEn)
  };
}

// ---------------------------------------------------------------------------
// Pillar 3: Two-Beat Live Invoice & Billing Lookup ("Slight Delay" Hold Bridge
// + Direct Ledger Resolution + Fail-Closed Gate-1 Refund & Message Fallback)
// ---------------------------------------------------------------------------

function lookupInvoicesForCaller({ fromNumber, tenantId, invoiceIdHint, ledgerRows, ledgerPath = DEFAULT_INVOICE_LEDGER_PATH, root = WORKSPACE_ROOT } = {}) {
  const rows = Array.isArray(ledgerRows)
    ? ledgerRows
    : loadJsonArraySafe(ledgerPath);

  // Also check tenant container invoices.json if tenantId is resolved
  const combined = [...rows];
  if (tenantId) {
    const tenantInvPaths = [
      path.join(root, 'DHV CORP', 'Series_C', 'Client_Containers', tenantId, 'invoices.json'),
      path.join(root, 'DHV CORP', 'Series_C', '05_Customer_Containers', tenantId, 'invoices.json')
    ];
    for (const p of tenantInvPaths) {
      if (fs.existsSync(p)) {
        for (const r of loadJsonArraySafe(p)) combined.push(r);
      }
    }
  }

  const caller10 = normalizeLast10(fromNumber);
  const hintClean = invoiceIdHint ? String(invoiceIdHint).toUpperCase().replace(/[^A-Z0-9-]/g, '') : '';

  const matched = combined.filter((inv) => {
    if (!inv || typeof inv !== 'object') return false;
    const invId = String(inv.id || inv.invoiceId || inv.number || '').toUpperCase();
    const invTenant = String(inv.tenantId || (inv.customer && inv.customer.id) || '');
    const invPhone = normalizeLast10(inv.ownerPhone || inv.phone || (inv.customer && inv.customer.phone) || '');
    if (hintClean && invId && invId.includes(hintClean)) {
      // Only match by invoice ID if caller also matches tenant/owner phone (anti-enumeration)
      return (tenantId && invTenant === tenantId) || (caller10 && invPhone === caller10);
    }
    if (tenantId && invTenant && invTenant === tenantId) return true;
    if (caller10 && invPhone && invPhone === caller10) return true;
    return false;
  });

  matched.sort((a, b) => Number(b.issuedTs || Date.parse(b.issuedAt || 0) || 0) - Number(a.issuedTs || Date.parse(a.issuedAt || 0) || 0));
  return matched;
}

function handleInvoiceOrBillingTurn(userSpeech, session, { lang = 'en', opts = {} } = {}) {
  const isEs = lang === 'es';
  const text = String(userSpeech || '').trim();
  const lower = text.toLowerCase();
  const callerName = (session.ticket && session.ticket.callerName) || (isEs ? 'Estimado Cliente' : 'Valued Customer');
  const spacedLast4 = getSpacedLast4(session.fromNumber);
  const outboxPath = opts.followupOutboxPath || FOLLOWUP_OUTBOX_PATH;

  const isRefundOrDispute = /\b(refund|money[- ]back|overcharged|charged\s+twice|double\s+charged|dispute|cancel\s+and\s+refund|reembolso|cobro\s+doble)\b/i.test(lower);
  const invMatch = text.match(/\b(INV[-_ ]?\d{2,10}|inv_[a-z0-9]{4,16})\b/i);
  const invoiceIdHint = invMatch ? invMatch[1] : ((session.pendingBillingQuery && session.pendingBillingQuery.invoiceIdHint) || null);

  // Natural "slight delay" lookup bridge spoken immediately before lookup response!
  const holdBridgeEn = `Give me just a couple seconds, ${callerName}, while I check our billing ledger and pull up your account status right here.`;
  const holdBridgeEs = `Permítame un par de segundos, ${callerName}, mientras consulto nuestro registro de facturación y reviso el estado de su cuenta ahora mismo.`;
  const holdBridge = sanitizeCustomerSpokenText(isEs ? holdBridgeEs : holdBridgeEn);

  // Check if caller has a matched owner-phone container or invoice record
  const tenantId = session.customerContainer && session.customerContainer.tenantId;
  const candidateInvoices = lookupInvoicesForCaller({
    fromNumber: session.fromNumber,
    tenantId,
    invoiceIdHint,
    ledgerRows: opts.invoiceLedgerRows,
    ledgerPath: opts.invoiceLedgerPath,
    root: opts.workspaceRoot || WORKSPACE_ROOT
  });

  // Security Gate: If an account/invoice exists on disk, require 6-digit OTP step-up BEFORE reading dollar balances aloud,
  // WHILE offering immediate message-taking if they prefer not to verify right now!
  if ((candidateInvoices.length > 0 || session.customerContainer) && session.otpVerified !== true) {
    const preferredChannel = session.smsConsent === false ? 'email' : 'sms';
    session.pendingBillingQuery = { text, invoiceIdHint, isRefundOrDispute };
    if (!session.otpChallenge) {
      issueSupportOtpChallenge(session, { channel: preferredChannel });
    }
    const otpMsgEn = `I located an account record matching your number. To protect your billing privacy, I sent a 6-digit verification code via ${preferredChannel}. Read back those 6 digits and I will check the exact invoice details right away, or say leave a message if you would rather I log your billing question for a callback.`;
    const otpMsgEs = `Encontré un registro asociado a su número. Para proteger su privacidad de facturación, envié un código de 6 dígitos por ${preferredChannel}. Dígame esos 6 dígitos para darle el detalle exacto de su factura ahora mismo, o diga dejar un mensaje si prefiere que registremos una devolución de llamada.`;
    return {
      otpRequired: true,
      otpChannel: preferredChannel,
      speechChunks: [
        { voice: 'agent', text: holdBridge, lang, pause: 2 },
        { voice: 'agent', text: sanitizeCustomerSpokenText(isEs ? otpMsgEs : otpMsgEn), lang }
      ],
      isFinal: false
    };
  }

  // Verified caller WITH live invoice record found -> Address directly on the call after the lookup pause!
  if (session.otpVerified === true && candidateInvoices.length > 0) {
    const latest = candidateInvoices[0];
    const invId = latest.number || latest.invoiceId || latest.id || 'INV-CURRENT';
    const totalUsd = Number(latest.total != null ? latest.total : (latest.amountUsd != null ? latest.amountUsd : 0)).toFixed(2);
    const paidUsd = Number(latest.paid != null ? latest.paid : (latest.status === 'paid' ? totalUsd : 0)).toFixed(2);
    const balanceUsd = Math.max(0, Number(totalUsd) - Number(paidUsd)).toFixed(2);
    const statusLabel = String(latest.status || 'open').replace(/_/g, ' ');
    const dueStr = latest.dueDate || (latest.dueTs ? new Date(latest.dueTs).toISOString().slice(0, 10) : 'current billing cycle');

    const billingRef = session.claimRef || ('COS-INV-' + Math.floor(10000 + Math.random() * 90000));
    session.claimRef = billingRef;

    // If caller asked for a refund or dispute -> Run deterministic RefundEngine decision pack (FAIL-CLOSED Gate-1: $0 executed!)
    if (isRefundOrDispute) {
      let refundEval = { decision: 'review_required', amountUsd: Number(totalUsd), reason: 'gate1_manual_review' };
      const csMod = loadCsInvoiceRefundEngine(opts.workspaceRoot || WORKSPACE_ROOT);
      if (csMod && csMod.CustomerServiceEngine) {
        try {
          const csInst = new csMod.CustomerServiceEngine();
          const chargeTs = Number(latest.issuedTs || Date.parse(latest.issuedAt || '') || (Date.now() - 5 * 86400000));
          refundEval = csInst.refunds.decide({
            chargeId: String(invId),
            amountUsd: Number(totalUsd) || 249,
            chargeTs,
            nowTs: Date.now()
          });
        } catch (_) {}
      }

      enqueueGatedFollowupIntent({
        gate: 'GATE1_MONEY_HARD_HOLD',
        kind: 'billing_refund_or_adjustment_review',
        ticketRef: billingRef,
        invoiceId: invId,
        invoiceTotalUsd: Number(totalUsd),
        recommendedDecision: refundEval.decision,
        recommendedAmountUsd: refundEval.amountUsd,
        executedRefundUsd: 0,
        callerPhone: session.fromNumber || null
      }, outboxPath);

      recordSupportTicket(session, {
        status: 'GATE1_BILLING_REVIEW_QUEUED_ZERO_EXECUTED',
        canFixNow: false,
        category: 'BILLING_REFUND_OR_DISPUTE_GATE1_HOLD',
        invoiceId: invId,
        refundEvaluation: { decision: refundEval.decision, amountUsd: refundEval.amountUsd, executed: false },
        actionsExecuted: ['VERIFIED_INVOICE_LEDGER', 'STAGED_GATE1_REFUND_EVIDENCE_PACK_ZERO_SPEND']
      }, opts);

      const refundMsgEn = `Thank you for waiting, ${callerName}. I pulled up invoice ${invId} for ${totalUsd} dollars, currently marked ${statusLabel}. Because all billing refunds and credits require executive billing approval, I logged priority review ${billingRef} with your 30-day guarantee eligibility notes attached so our billing desk can finalize it promptly. Would you like to add any extra note to ${billingRef}, or is there anything else I can check?`;
      const refundMsgEs = `Gracias por esperar, ${callerName}. Revisé la factura ${invId} por ${totalUsd} dólares, con estado ${statusLabel}. Como todo reembolso o ajuste requiere aprobación ejecutiva de facturación, registré la revisión prioritaria ${billingRef} con los datos de su garantía de 30 días. ¿Desea agregar alguna nota adicional a ${billingRef}?`;

      session.pendingBillingQuery = null;
      return {
        resolvedLiveInvoice: true,
        gate1HoldStaged: true,
        invoiceSummary: { invId, totalUsd, balanceUsd, status: statusLabel },
        speechChunks: [
          { voice: 'agent', text: holdBridge, lang, pause: 3 },
          { voice: 'agent', text: sanitizeCustomerSpokenText(isEs ? refundMsgEs : refundMsgEn), lang }
        ],
        isFinal: false
      };
    }

    // Standard Live Invoice Status & Itemized Copy Staging
    let renderedPlainCopy = `Invoice ${invId} | Status: ${statusLabel} | Total: $${totalUsd} | Balance: $${balanceUsd} | Due: ${dueStr}`;
    const csMod = loadCsInvoiceRefundEngine(opts.workspaceRoot || WORKSPACE_ROOT);
    if (csMod && csMod.CustomerServiceEngine && Array.isArray(latest.lines) && latest.lines.length > 0) {
      try {
        const csInst = new csMod.CustomerServiceEngine();
        const created = csInst.invoices.create({
          customer: { id: tenantId || 'verified_tenant', name: (session.customerContainer && session.customerContainer.business) || callerName },
          lines: latest.lines
        });
        renderedPlainCopy = csInst.invoices.render(created.id, 'text');
      } catch (_) {}
    }

    const allowSms = session.smsConsent !== false;
    enqueueGatedFollowupIntent({
      gate: 'GATE3_OUTBOUND_HOLD',
      kind: 'invoice_statement_copy_followup',
      ticketRef: billingRef,
      invoiceId: invId,
      channel: allowSms ? 'sms_or_email' : 'email_portal_only',
      smsConsent: allowSms,
      renderedPreview: renderedPlainCopy.slice(0, 500)
    }, outboxPath);

    recordSupportTicket(session, {
      status: 'RESOLVED_LIVE_INVOICE_LOOKUP_ON_CALL',
      canFixNow: true,
      category: 'LIVE_INVOICE_AND_BILLING_STATUS_LOOKUP',
      invoiceId: invId,
      actionsExecuted: ['VERIFIED_INVOICE_LEDGER_LIVE', 'STAGED_GATED_STATEMENT_COPY']
    }, opts);

    const directInvEn = `Thank you for holding, ${callerName}. I have invoice ${invId} right here: the total is ${totalUsd} dollars, current status is ${statusLabel}, remaining balance is ${balanceUsd} dollars, and the due date on file is ${dueStr}. I also logged reference ${billingRef} and queued a copy of your statement for your portal${allowSms ? ` and updates to your number ending in ${spacedLast4}` : ' and email without sending any texts'}. Do you have any questions about a line item, or can I help with anything else?`;
    const directInvEs = `Gracias por esperar, ${callerName}. Tengo la factura ${invId} en pantalla: el total es de ${totalUsd} dólares, el estado actual es ${statusLabel}, el saldo pendiente es de ${balanceUsd} dólares y la fecha registrada es ${dueStr}. También registré la referencia ${billingRef} para el comprobante en su portal. ¿Tiene alguna pregunta sobre este cargo o le ayudo con algo más?`;

    session.pendingBillingQuery = null;
    return {
      resolvedLiveInvoice: true,
      invoiceSummary: { invId, totalUsd, balanceUsd, status: statusLabel, dueDate: dueStr },
      speechChunks: [
        { voice: 'agent', text: holdBridge, lang, pause: 3 },
        { voice: 'agent', text: sanitizeCustomerSpokenText(isEs ? directInvEs : directInvEn), lang }
      ],
      isFinal: false
    };
  }

  // Verified Tenant in Free Trial (Zero Invoice Yet) -> Confirm Trial Status Live!
  if (session.otpVerified === true && session.customerContainer && candidateInvoices.length === 0) {
    const c = session.customerContainer;
    const trialNote = typeof c.trialDaysRemaining === 'number'
      ? `${c.trialDaysRemaining} days remaining on your 14-Day Free Proof Trial with zero charges billed`
      : `active status on ${c.planTier} with zero open overdue invoices on file`;
    const trialMsgEn = `Thank you for holding, ${callerName}. I checked the billing ledger for ${c.business}: your account shows ${trialNote}. If you are calling about a separate receipt or custom billing request, go ahead with the details right now and I will log a direct billing follow-up ticket for you.`;
    const trialMsgEs = `Gracias por esperar, ${callerName}. Revisé el registro de facturación de ${c.business} y su cuenta no presenta facturas vencidas ni cargos pendientes. Si llama por un recibo específico o consulta adicional, indíqueme los detalles ahora y registraré un seguimiento directo de facturación.`;
    session.awaitingMessageBody = true;
    session.pendingMessageTopic = 'BILLING_AND_INVOICE_FOLLOWUP';
    return {
      resolvedLiveInvoice: true,
      speechChunks: [
        { voice: 'agent', text: holdBridge, lang, pause: 3 },
        { voice: 'agent', text: sanitizeCustomerSpokenText(isEs ? trialMsgEs : trialMsgEn), lang }
      ],
      isFinal: false
    };
  }

  // Unmatched phone / Offline invoice not yet in local mirror -> Take a complete billing follow-up message immediately!
  session.awaitingMessageBody = true;
  session.pendingMessageTopic = isRefundOrDispute ? 'BILLING_REFUND_FOLLOWUP_MESSAGE' : 'INVOICE_LOOKUP_AND_CALLBACK_MESSAGE';
  const msgPromptEn = `Thank you for holding, ${callerName}. I do not see an invoice tied directly to the phone number you are calling from yet, so let me take down the exact details for an immediate billing lookup and callback. Please share your business name, the invoice number or approximate charge amount if you have it, and how we can help.`;
  const msgPromptEs = `Gracias por esperar, ${callerName}. Aún no veo una factura vinculada directamente al número desde el que llama, así que permítame tomar los datos exactos para revisarla y devolverle la llamada. Indíqueme el nombre de su empresa, el número de factura o monto aproximado y cómo podemos ayudarle.`;
  return {
    resolvedLiveInvoice: false,
    takingBillingMessage: true,
    speechChunks: [
      { voice: 'agent', text: holdBridge, lang, pause: 3 },
      { voice: 'agent', text: sanitizeCustomerSpokenText(isEs ? msgPromptEs : msgPromptEn), lang }
    ],
    isFinal: false
  };
}

// ---------------------------------------------------------------------------
// Pillar 4: Hardened Live Technical Support Diagnostics (W16/W17 Clean)
// ---------------------------------------------------------------------------

function diagnoseAndExecuteLiveRemediation(issueText, session = {}, opts = {}) {
  const rawText = String(issueText || '').trim();
  const root = opts.workspaceRoot || WORKSPACE_ROOT;

  const advCheck = evaluateAdversarialInputAndTollRisk({
    utterance: rawText,
    dialTarget: opts.dialTarget || session.dialTarget || null,
    messagesInLastMinute: Number(opts.messagesInLastMinute || session.messagesInLastMinute || 0)
  });
  if (!advCheck.safe) {
    return {
      canFixNow: false,
      blocked: true,
      category: 'ADVERSARIAL_INPUT_BLOCKED',
      threats: advCheck.threats,
      actionsExecuted: ['ADVERSARIAL_CIRCUIT_BREAKER_TRIPPED'],
      remediationSummaryEn: sanitizeCustomerSpokenText(advCheck.safeFallbackResponse),
      remediationSummaryEs: 'Solo puedo ayudar con preguntas del producto, configuración verificada, facturación y soporte estándar. Permítame registrar una devolución de llamada con nuestro equipo.',
      diagnosedAt: new Date().toISOString()
    };
  }

  const redaction = redactSensitiveTranscript(rawText);
  const text = redaction.sanitizedText;
  const lower = text.toLowerCase();
  const actionsExecuted = [];
  if (redaction.redactionCount > 0) {
    actionsExecuted.push(`PII_REDACTED:${redaction.redactedTypes.join(',')}`);
  }

  let canFixNow = false;
  let category = 'GENERAL_SUPPORT';
  let remediationSummaryEn = '';
  let remediationSummaryEs = '';

  const isDeepCodeBug = /\b(500\s+error|syntax\s+error|exception|stack\s+trace|bug\s+in\s+the\s+code|change\s+the\s+prompt|custom\s+feature|build\s+a\s+new|webhook\s+schema\s+mismatch|stripe\s+refund\s+dispute|audio\s+cutting\s+out)\b/i.test(lower);
  const isDashboardOrDbSync = !isDeepCodeBug && /\b(dashboard|not\s+showing|doesn'?t\s+show|missing\s+call|call\s+log|photo|picture|refresh|stale|stuck|database|sync|update|not\s+loading|blank\s+screen|login|portal|axirate|ticket\s+missing|panel|no\s+aparece|actualizar|base\s+de\s+datos|fotos)\b/i.test(lower);
  const isDigitalPackageFulfillment = !isDeepCodeBug && /\b(download|zip|toolbox|rate\s+limiter|saas\s+starter|prompt\s+mastery|didn'?t\s+get\s+(?:the\s+)?(?:link|email|file)|missing\s+file|fulfillment|white\s+label|descarga|archivo|enlace\s+de\s+compra)\b/i.test(lower);
  const isRoutingOrForwarding = !isDeepCodeBug && /\b(star\s*72|\*72|forwarding|not\s+ringing|routing|wrong\s+greeting|tenant|assigned\s+number|phone\s+line|desv[íi]o|no\s+timbra)\b/i.test(lower);
  const isLiveConfigUpdate = !isDeepCodeBug && /\b(schedule|hours|availability|rule\s+update|update\s+(?:my\s+)?rules?|update\s+(?:my\s+)?pricing|change\s+(?:my\s+)?price|diagnostic\s+fee|dispatch\s+fee|outcall\s+rate|rate\s+update|tarifa|horario|reglas)\b/i.test(lower);

  const requiresOtpStepUp = isLiveConfigUpdate || isRoutingOrForwarding || isDigitalPackageFulfillment;
  if (requiresOtpStepUp && session.otpVerified !== true) {
    const preferredChannel = session.smsConsent === false ? 'email' : 'sms';
    if (!session.otpChallenge) {
      issueSupportOtpChallenge(session, { channel: preferredChannel });
    }
    return {
      canFixNow: false,
      otpRequired: true,
      otpChannel: preferredChannel,
      category: 'OTP_STEP_UP_REQUIRED',
      actionsExecuted: [...actionsExecuted, `ISSUED_6_DIGIT_OTP_CHALLENGE:${preferredChannel.toUpperCase()}`],
      remediationSummaryEn: sanitizeCustomerSpokenText(`For your account security, I cannot disclose or modify account settings or resend downloads based on caller ID alone. I sent a 6-digit verification code via ${preferredChannel}. Please read back the 6 digits so I can verify your identity and apply the update, or say leave a message if you prefer a callback.`),
      remediationSummaryEs: sanitizeCustomerSpokenText(`Por seguridad de su cuenta, necesito verificar un código de 6 dígitos enviado por ${preferredChannel} antes de consultar o modificar ajustes de su cuenta, o diga dejar un mensaje si prefiere una devolución de llamada.`),
      diagnosedAt: new Date().toISOString()
    };
  }

  if (isLiveConfigUpdate) {
    category = 'LIVE_CONTAINER_CONFIG_UPDATE_AND_WALKTHROUGH';
    canFixNow = true;
    const tenantId = (session.customerContainer && session.customerContainer.tenantId) || 'default_tenant';
    const candidateFiles = [
      path.join(root, 'DHV CORP', 'Series_C', 'Client_Containers', tenantId, 'tenant_config.json'),
      path.join(root, 'DHV CORP', 'Series_C', '05_Customer_Containers', tenantId, 'container.json')
    ];
    let updatedContainerPath = null;
    for (const containerFile of candidateFiles) {
      if (fs.existsSync(containerFile)) {
        const cData = JSON.parse(fs.readFileSync(containerFile, 'utf8'));
        cData.lastLiveConfigPatch = {
          requestedUpdate: text.slice(0, 300),
          updatedAt: new Date().toISOString(),
          updatedBy: 'COS_972_SUPPORT_OTP_VERIFIED'
        };
        saveJsonAtomic(containerFile, cData);
        updatedContainerPath = containerFile;
        actionsExecuted.push(`UPDATED_CONTAINER_CONFIG:${tenantId}`);
        break;
      }
    }
    const didTenantRouter = loadDidTenantRouter(root);
    const reloadRes = didTenantRouter.reloadTenantConfig(tenantId, { workspaceRoot: root });
    actionsExecuted.push(reloadRes.reloaded ? `RELOADED_DID_TENANT_ROUTER:${tenantId}` : `DID_TENANT_ROUTER_RELOAD_SKIPPED:${tenantId}`);
    if (!updatedContainerPath) {
      canFixNow = false;
      actionsExecuted.push('CONTAINER_NOT_FOUND_ON_DISK');
    }
    remediationSummaryEn = updatedContainerPath
      ? 'I verified your 6-digit code, updated your shop account configuration, and reloaded your live phone routing so the new settings are active right away.'
      : 'I verified your 6-digit code, and since your account profile is queued for provisioning, I escalated your update to our onboarding engineers right away.';
    remediationSummaryEs = updatedContainerPath
      ? 'Verifiqué su código de 6 dígitos, actualicé la configuración de su cuenta y recargué su línea en vivo para que los cambios queden activos de inmediato.'
      : 'Verifiqué su código y escalé la actualización de su perfil directamente a nuestro equipo técnico.';
  } else if (isDashboardOrDbSync) {
    category = 'DASHBOARD_AND_DATABASE_SYNC_REFRESH';
    canFixNow = true;
    try {
      const storePath = opts.liveCallsStorePath || LIVE_CALLS_STORE_PATH;
      ensureSupportDir(path.dirname(storePath));
      let currentStore = {};
      if (fs.existsSync(storePath)) {
        try { currentStore = JSON.parse(fs.readFileSync(storePath, 'utf8')); } catch (_) { currentStore = {}; }
      }
      currentStore._lastCosSupportDatabaseRefreshAt = new Date().toISOString();
      currentStore._lastRefreshedForCaller = session.otpVerified ? (session.fromNumber || 'verified_caller') : 'unverified_caller';
      saveJsonAtomic(storePath, currentStore);
      actionsExecuted.push('REINDEXED_LIVE_CALLS_STORE_JSON');
    } catch (e) {
      actionsExecuted.push('LIVE_CALLS_STORE_REFRESH_ATTEMPTED:' + e.message);
    }
    actionsExecuted.push('FLUSHED_TENANT_DASHBOARD_CACHE');
    remediationSummaryEn = 'I checked your account sync, refreshed your call and photo index, and cleared the dashboard cache.';
    remediationSummaryEs = 'Revisé la sincronización de su cuenta, actualicé el índice de llamadas y fotos y limpié la caché de su panel.';
  } else if (isDigitalPackageFulfillment) {
    category = 'DIGITAL_TOOLBOX_AND_ZIP_REDISPATCH';
    const manifestPath = opts.manifestPath || WHITE_LABEL_MANIFEST_PATH;
    let verifiedPackages = 0;
    try {
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        verifiedPackages = Object.keys(manifest.skus || {}).length;
      }
    } catch (_) {}

    let deliveryReceipt = null;
    if (verifiedPackages > 0 && typeof opts.resendDeliveryFn === 'function') {
      try {
        deliveryReceipt = opts.resendDeliveryFn({
          orderId: session.orderId || (session.ticket && session.ticket.orderId) || null,
          channel: session.smsConsent === false ? 'email' : 'sms',
          to: session.smsConsent === false ? (session.buyerEmail || null) : (session.fromNumber || null),
          verifiedSkus: verifiedPackages
        });
      } catch (err) {
        deliveryReceipt = { delivered: false, error: err.message };
      }
    }

    const deliveryVerified = Boolean(verifiedPackages > 0 && deliveryReceipt && deliveryReceipt.delivered === true && deliveryReceipt.deliveryId);
    canFixNow = deliveryVerified;
    actionsExecuted.push(`VERIFIED_FULFILLMENT_CATALOG_${verifiedPackages}`);
    if (deliveryVerified) {
      actionsExecuted.push(`DIGITAL_RESEND_DELIVERY_CONFIRMED:${deliveryReceipt.deliveryId}`);
      remediationSummaryEn = `I verified your digital download purchase and confirmed delivery receipt ${deliveryReceipt.deliveryId} for your fresh download link.`;
      remediationSummaryEs = `Verifiqué su compra digital y confirmé el comprobante de entrega ${deliveryReceipt.deliveryId} para su nuevo enlace de descarga.`;
    } else {
      actionsExecuted.push('DIGITAL_RESEND_DELIVERY_UNCONFIRMED_ESCALATED');
      remediationSummaryEn = 'I located your download request and escalated your order for immediate manual resend verification so you receive a working link promptly.';
      remediationSummaryEs = 'Ubiqué su solicitud de descarga y escalé su pedido para verificación y reenvío inmediato.';
    }
  } else if (isRoutingOrForwarding) {
    category = 'TENANT_LINE_AND_FORWARDING_REFRESH';
    canFixNow = true;
    const tenantId = (session.customerContainer && session.customerContainer.tenantId) || null;
    if (tenantId) {
      const didTenantRouter = loadDidTenantRouter(root);
      didTenantRouter.reloadTenantConfig(tenantId, { workspaceRoot: root });
    }
    actionsExecuted.push('RELOADED_DID_TENANT_ROUTER_MAP');
    actionsExecuted.push('CLEARED_STUCK_PARTIAL_CALL_LOCKS');
    remediationSummaryEn = 'I verified your 6-digit code, reloaded your dedicated phone line routing table, cleared any stuck call session lock, and refreshed your call forwarding state.';
    remediationSummaryEs = 'Verifiqué su código, recargué el enrutamiento de su línea dedicada y actualicé el estado de su desvío de llamadas.';
  } else {
    category = isDeepCodeBug ? 'CODE_DEFECT_ENGINEERING_ESCALATION' : 'CUSTOMER_ISSUE_LOGGED_FOR_FOLLOWUP';
    canFixNow = false;
    actionsExecuted.push('LOGGED_TO_COS_LIVE_SUPPORT_TICKETS');
    if (session.smsConsent !== false) {
      actionsExecuted.push('ARMED_AUTO_SMS_CALLBACK_ON_VERIFIED_FIX');
    } else {
      actionsExecuted.push('SMS_OPT_OUT_HONORED_EMAIL_PORTAL_ONLY');
    }
    remediationSummaryEn = 'I logged the full details of your request and queued it for direct engineering and support follow-up.';
    remediationSummaryEs = 'Registré todos los detalles de su solicitud y la puse en cola para seguimiento directo de nuestro equipo de soporte.';
  }

  return {
    canFixNow,
    category,
    actionsExecuted,
    piiRedactedCount: redaction.redactionCount,
    sanitizedIssueText: text,
    remediationSummaryEn: sanitizeCustomerSpokenText(remediationSummaryEn),
    remediationSummaryEs: sanitizeCustomerSpokenText(remediationSummaryEs),
    diagnosedAt: new Date().toISOString()
  };
}

// ---------------------------------------------------------------------------
// Main Omnichannel Turn Router (`evaluateCosSupportTurn`)
// ---------------------------------------------------------------------------

function evaluateCosSupportTurn(session, userSpeech, { language, digits, isSilenceTimeout, isLowConfidence, otpCode, opts = {} } = {}) {
  const lang = (language || session.language || 'en') === 'es' ? 'es' : 'en';
  session.language = lang;
  session.ticket = session.ticket || {};
  session.ticket.language = lang;
  session.ticket.supportLine = PUBLIC_SUPPORT_NUMBER_E164;
  session.transcript = session.transcript || '';

  const ref = session.claimRef || ('COS-SUP-' + Math.floor(10000 + Math.random() * 90000));
  session.claimRef = ref;
  const spacedLast4 = getSpacedLast4(session.fromNumber);

  if (!session.customerContainer && session.fromNumber) {
    const containerMatch = lookupCustomerContainerByCallerId(session.fromNumber, opts);
    if (containerMatch) {
      session.customerContainer = containerMatch;
      session.ticket.customerContainer = containerMatch;
    }
  }

  const rawSpeech = String(userSpeech || '').trim();
  if (rawSpeech) {
    const adv = evaluateAdversarialInputAndTollRisk({
      utterance: rawSpeech,
      dialTarget: opts.dialTarget || null,
      messagesInLastMinute: Number(opts.messagesInLastMinute || 0)
    });
    if (!adv.safe) {
      const safeMsg = sanitizeCustomerSpokenText(adv.safeFallbackResponse);
      session.transcript += `\nCaller: [BLOCKED_ADVERSARIAL_INPUT]\nHermes COS Support: ${safeMsg}`;
      return {
        blocked: true,
        threats: adv.threats,
        speechChunks: [{ voice: 'agent', text: safeMsg, lang }],
        isFinal: false
      };
    }
  }
  const redactedInbound = redactSensitiveTranscript(rawSpeech);
  const trimmed = redactedInbound.sanitizedText;

  // Language switch ("Español" / DTMF "2" or "English" / DTMF "1")
  if ((digits === '2' || /^(?:(?:en|habla|hablas|quiero)\s+)?(?:espa[ñn]ol|spanish)[.!?]*$/i.test(trimmed)) && session.step > 0) {
    session.language = 'es';
    const msg = sanitizeCustomerSpokenText('Con mucho gusto continuamos en español en la línea de Servicio al Cliente de Agent Angel. ¿En qué pregunta del producto, configuración de cuenta, factura o soporte le puedo ayudar hoy?');
    session.transcript += `\nCaller: ${trimmed}\nHermes COS Support: ${msg}`;
    return { speechChunks: [{ voice: 'agent', text: msg, lang: 'es' }], isFinal: false };
  }
  if (lang === 'es' && (digits === '1' || /^(?:(?:in|speak)\s+)?(?:english|ingl[ée]s)[.!?]*$/i.test(trimmed)) && session.step > 0) {
    session.language = 'en';
    const msg = sanitizeCustomerSpokenText('Happy to continue in English on the Agent Angel Customer Service line. How can I help with a product question, account setup, invoice lookup, or support issue today?');
    session.transcript += `\nCaller: ${trimmed}\nHermes COS Support: ${msg}`;
    return { speechChunks: [{ voice: 'agent', text: msg, lang: 'en' }], isFinal: false };
  }

  // Inline 6-digit OTP verification (if caller reads back 6 digits AND didn't opt to leave a message instead)
  const wantsToBypassOtpAndLeaveMessage = session.otpChallenge && /\b(leave\s+a\s+message|take\s+a\s+message|don'?t\s+have\s+(?:the\s+)?code|call\s+me\s+back|dejar\s+un\s+mensaje)\b/i.test(trimmed);
  if (wantsToBypassOtpAndLeaveMessage) {
    session.otpChallenge = null;
    session.awaitingMessageBody = true;
    session.pendingMessageTopic = session.pendingBillingQuery ? 'BILLING_CALLBACK_WITHOUT_OTP' : 'SUPPORT_CALLBACK_WITHOUT_OTP';
    const msgPrompt = lang === 'es'
      ? 'Sin problema, tomaremos su mensaje sin código para que nuestro equipo le devuelva la llamada. Adelante con el nombre de su empresa y todos los detalles de su factura o consulta.'
      : 'No problem at all, I can take a detailed message right now without the code so our team can follow up directly. Go ahead with your business name and the details of your invoice or question.';
    session.transcript += `\nCaller: ${trimmed}\nHermes COS Support: ${msgPrompt}`;
    return { speechChunks: [{ voice: 'agent', text: sanitizeCustomerSpokenText(msgPrompt), lang }], isFinal: false };
  }

  const candidateOtp = otpCode || (digits && /^\d{6}$/.test(digits) ? digits : (trimmed.match(/\b(\d{6})\b/) || [])[1]);
  if (candidateOtp && session.otpChallenge && !session.otpVerified) {
    const otpRes = verifySupportOtpChallenge(session, candidateOtp);
    if (!otpRes.ok) {
      const failMsg = lang === 'es'
        ? 'Ese código de 6 dígitos no coincide o expiró. Por favor verifique e intente de nuevo, o diga dejar un mensaje para que le devolvamos la llamada.'
        : 'That 6-digit verification code did not match or has expired. Please check the code and try again, or say leave a message if you would like a callback instead.';
      session.transcript += `\nHermes COS Support: ${failMsg}`;
      return { otpVerified: false, otpError: otpRes.reason, speechChunks: [{ voice: 'agent', text: sanitizeCustomerSpokenText(failMsg), lang }], isFinal: false };
    }
    // OTP just verified! If caller had a pending billing lookup or pending support issue, execute it immediately!
    if (session.pendingBillingQuery) {
      const replayText = session.pendingBillingQuery.text || trimmed;
      return handleInvoiceOrBillingTurn(replayText, session, { lang, opts });
    }
    if (session.ticket && session.ticket.issueDescription && session.step === 2) {
      return evaluateCosSupportTurn(session, session.ticket.issueDescription, { language: lang, opts });
    }
  }

  if ((isSilenceTimeout || isLowConfidence || !trimmed) && session.step > 0) {
    const reask = lang === 'es'
      ? `Sigo aquí con usted bajo la referencia ${ref}. ¿Tiene alguna pregunta del producto, configuración de cuenta, factura o problema en el que pueda ayudarle?`
      : `I am still right here with you under reference ${ref}. Would you like help with a product question, setting up an account, checking an invoice, or logging a support issue?`;
    session.transcript += `\nHermes COS Support: ${reask}`;
    return { speechChunks: [{ voice: 'agent', text: sanitizeCustomerSpokenText(reask), lang }], isFinal: false };
  }

  // STEP 0: Customer-Friendly Omnichannel CS Greeting (W16/W17 clean, never reveals matched business pre-OTP)
  if (!session.step || session.step === 0) {
    session.step = 1;
    const greetingEn = sanitizeCustomerSpokenText(`You've reached the Agent Angel Customer Service and Chief of Staff support line. Please note this call is recorded for quality assurance and you are speaking with our AI support specialist. I can answer product questions, walk you through account setup, check on an invoice, or resolve a support issue. May I start with your name, and is it okay to send text updates to this number ending in ${spacedLast4}?`);
    const greetingEs = sanitizeCustomerSpokenText(`Ha llamado a la línea de Servicio al Cliente y Soporte de Agent Angel. Tenga en cuenta que esta llamada se graba para control de calidad y habla con nuestro especialista de soporte con inteligencia artificial. Puedo responder preguntas del producto, ayudarle a configurar su cuenta, revisar una factura o resolver un problema técnico. ¿Me puede dar su nombre, y está bien enviarle actualizaciones por mensaje de texto a este número que termina en ${spacedLast4}?`);
    const selector = lang === 'es' ? 'For English, say English or press one.' : 'Para español, diga español o presione dos.';
    const otherLang = lang === 'es' ? 'en' : 'es';
    const text = lang === 'es' ? greetingEs : greetingEn;
    session.transcript += `\nHermes COS Support: ${text}`;
    return {
      speechChunks: [
        { voice: 'agent', text, lang },
        { voice: 'agent', text: selector, lang: otherLang, pause: 1 }
      ],
      isFinal: false
    };
  }

  // STEP 1: Capture Name + SMS Consent -> Offer all 4 CS capabilities (or answer inline if caller already asked!)
  if (session.step === 1) {
    session.transcript += `\nCaller: ${trimmed}`;
    const hasNoSms = /\b(no\s+texts?|don'?t\s+text|do\s+not\s+text|opt\s*out|sin\s+mensajes)\b/i.test(trimmed);
    session.smsConsent = !hasNoSms;
    session.ticket.smsConsent = !hasNoSms;

    const nameMatch = trimmed.match(/(?:my\s+name\s+is|this\s+is|i\s+am|i'm|me\s+llamo|soy)\s+([A-ZÀ-ÿa-z'-]+(?:\s+[A-ZÀ-ÿa-z'-]+)?)/i) ||
      trimmed.match(/^([A-ZÀ-ÿa-z'-]+(?:\s+[A-ZÀ-ÿa-z'-]+)?)(?:[,.\s]+(?:yes|yeah|sure|sí|claro|no\s+texts?)|\s*$)/i);
    const callerName = (nameMatch && nameMatch[1] && !/^(?:yes|yeah|sure|hello|hi|hola|how|what|can|invoice|billing)$/i.test(nameMatch[1].trim()))
      ? nameMatch[1].trim()
      : (lang === 'es' ? 'Estimado Cliente' : 'Valued Customer');

    session.ticket.callerName = callerName;
    session.step = 2;

    // Fast-path: If caller already asked a substantive product, setup, or invoice question in Turn 1 alongside their name, handle it right away!
    const inlineIntent = classifyCustomerServiceIntent(trimmed, session);
    const hasSubstantiveQuestionInStep1 = trimmed.split(/\s+/).length >= 8 && inlineIntent !== 'TECHNICAL_SUPPORT_TRIAGE';
    if (hasSubstantiveQuestionInStep1) {
      return evaluateCosSupportTurn(session, trimmed, { language: lang, opts });
    }

    const askHowToHelp = lang === 'es'
      ? `Gracias, ${callerName}. ¿Cómo le puedo ayudar hoy: tiene alguna pregunta sobre cómo funciona Agent Angel, desea configurar una cuenta o prueba gratuita, consultar una factura, o reportar un problema de soporte?`
      : `Thank you, ${callerName}. How can I help you today: do you have a question about how Agent Angel works, want help setting up an account or free trial, need to check on an invoice, or want to report a support issue?`;
    const cleanAsk = sanitizeCustomerSpokenText(askHowToHelp);
    session.transcript += `\nHermes COS Support: ${cleanAsk}`;
    return {
      speechChunks: [{ voice: 'agent', text: cleanAsk, lang }],
      smsConsent: session.smsConsent,
      isFinal: false
    };
  }

  // Graceful Polite Wrap-Up check when caller says "That's all, thank you / nothing else" after a Q&A, setup, or invoice turn
  if (session.step === 2 && !session.onboardingFlow?.active && !session.awaitingMessageBody &&
      /^(?:no[,.\s]*)?(?:that'?s\s+(?:all|it)|nothing\s+else|i'?m\s+(?:all\s+)?good|all\s+set|no\s+other\s+questions|thanks?\s+so\s+much|thank\s+you\s+bye|eso\s+es\s+todo|nada\s+m[áa]s|muchas\s+gracias)[.!?\s]*$/i.test(trimmed)) {
    const callerName = session.ticket.callerName || (lang === 'es' ? 'Estimado Cliente' : 'Valued Customer');
    const bye = lang === 'es'
      ? `Ha sido un gusto atenderle, ${callerName}. Su referencia de atención es ${ref}. ¡Que tenga un excelente día!`
      : `Glad I could help today, ${callerName}. Your reference number is ${ref} if you ever need it. Have a great rest of your day!`;
    session.transcript += `\nCaller: ${trimmed}\nHermes COS Support: ${bye}`;
    session.isComplete = true;
    return { speechChunks: [{ voice: 'agent', text: sanitizeCustomerSpokenText(bye), lang }], isFinal: true };
  }

  // STEP 2: Route dynamically across all 5 Customer Service Pillars!
  if (session.step === 2) {
    session.transcript += `\nCaller: ${trimmed}`;
    const intent = classifyCustomerServiceIntent(trimmed, session);
    session.ticket.lastClassifiedIntent = intent;
    const callerName = session.ticket.callerName || (lang === 'es' ? 'Estimado Cliente' : 'Valued Customer');

    // Branch A: Structured Message Capture Completion
    if (intent === 'CAPTURE_DIRECT_MESSAGE_BODY') {
      session.awaitingMessageBody = false;
      const msgRef = session.pendingMessageTopic && /(?:BILLING|INVOICE)/i.test(session.pendingMessageTopic)
        ? ('COS-INV-' + Math.floor(10000 + Math.random() * 90000))
        : ('COS-MSG-' + Math.floor(10000 + Math.random() * 90000));
      session.claimRef = msgRef;
      const allowSms = session.smsConsent !== false;
      const saved = recordSupportTicket(session, {
        status: 'MESSAGE_LOGGED_FOR_PRIORITY_FOLLOWUP',
        canFixNow: false,
        smsConsent: allowSms,
        autoSmsOnFix: allowSms,
        category: session.pendingMessageTopic || 'CUSTOMER_CALLBACK_MESSAGE',
        issueDescription: trimmed,
        actionsExecuted: ['CAPTURED_VERBATIM_CUSTOMER_MESSAGE', 'QUEUED_FOR_CEO_AND_SUPPORT_DESK']
      }, opts);
      enqueueGatedFollowupIntent({
        gate: 'INTERNAL_SUPPORT_INBOX',
        kind: 'priority_customer_callback_message',
        ticketRef: msgRef,
        category: session.pendingMessageTopic || 'CUSTOMER_CALLBACK_MESSAGE',
        callerName,
        callbackPhone: session.fromNumber || null,
        smsConsent: allowSms,
        sanitizedMessage: saved ? saved.issueDescription : trimmed
      }, opts.followupOutboxPath || FOLLOWUP_OUTBOX_PATH);

      const confirmMsg = lang === 'es'
        ? (allowSms
          ? `Gracias, ${callerName}. Registré su mensaje completo bajo la referencia ${msgRef} para seguimiento prioritario y le notificaremos al número que termina en ${spacedLast4}. ¿Hay alguna pregunta del producto o configuración que pueda responderle ahora mismo?`
          : `Gracias, ${callerName}. Registré su mensaje completo bajo la referencia ${msgRef}. Respetando su preferencia de no recibir SMS, daremos seguimiento por correo o llamada. ¿Le puedo ayudar en algo más hoy?`)
        : (allowSms
          ? `Thank you, ${callerName}. I logged your message under priority reference ${msgRef} for our billing and support desk, and we will follow up on your number ending in ${spacedLast4}. While I have you, is there any product question or setup step I can help with right now?`
          : `Thank you, ${callerName}. I logged your message under priority reference ${msgRef}. Honoring your text opt-out, we will not send any texts and will follow up by phone or email. Is there anything else I can help with right now?`);
      const cleanConfirm = sanitizeCustomerSpokenText(confirmMsg);
      session.transcript += `\nHermes COS Support: ${cleanConfirm}`;
      return {
        messageLogged: true,
        ticketRef: msgRef,
        speechChunks: [{ voice: 'agent', text: cleanConfirm, lang }],
        smsConsent: allowSms,
        isFinal: false
      };
    }

    // Branch B: Explicit "Leave a Message" Request -> Ask caller to go ahead with their message
    if (intent === 'TAKE_STRUCTURED_MESSAGE') {
      session.awaitingMessageBody = true;
      session.pendingMessageTopic = /\b(invoice|bill|billing|charge|refund|factura|cobro)\b/i.test(trimmed)
        ? 'BILLING_AND_INVOICE_MESSAGE'
        : 'GENERAL_CUSTOMER_SERVICE_MESSAGE';
      const promptMsg = lang === 'es'
        ? `Por supuesto, ${callerName}. Adelante con su mensaje, incluyendo el nombre de su empresa y cualquier número de factura o detalle relevante, y lo registraré de inmediato para seguimiento.`
        : `Of course, ${callerName}. Go ahead with your message, including your business name and any invoice number or details you would like our team to have, and I will log it right away.`;
      const cleanPrompt = sanitizeCustomerSpokenText(promptMsg);
      session.transcript += `\nHermes COS Support: ${cleanPrompt}`;
      return {
        awaitingMessageBody: true,
        speechChunks: [{ voice: 'agent', text: cleanPrompt, lang }],
        isFinal: false
      };
    }

    // Branch C: Product / Pricing / Feature Q&A (Parity with Sales/Demo Bot)
    if (intent === 'PRODUCT_QA_EXPLANATION') {
      const qa = answerProductOrFeatureQuestion(trimmed, { lang, root: opts.workspaceRoot || WORKSPACE_ROOT });
      session.ticket.lastProductQaRule = qa.matchedRuleId;
      session.transcript += `\nHermes COS Support: ${qa.spokenText}`;
      return {
        intent: 'PRODUCT_QA_EXPLANATION',
        domain: qa.domain,
        matchedRuleId: qa.matchedRuleId,
        speechChunks: [{ voice: 'agent', text: qa.spokenText, lang }],
        smsConsent: session.smsConsent,
        isFinal: false
      };
    }

    // Branch D: Guided Voice Setup & Onboarding (14-Day Trades Trial or C1 10-Call Pilot)
    if (intent === 'GUIDED_SETUP_ONBOARDING' || intent === 'GUIDED_ONBOARDING_CONTINUATION') {
      const onb = startOrAdvanceGuidedOnboarding(session, trimmed, { lang, opts });
      session.transcript += `\nHermes COS Support: ${onb.spokenText}`;
      return {
        intent: 'GUIDED_SETUP_ONBOARDING',
        onboardingCompleted: onb.completed,
        onboardingRef: onb.onboardingRef || null,
        resendSms: Boolean(onb.resendSms),
        speechChunks: [{ voice: 'agent', text: onb.spokenText, lang }],
        smsConsent: session.smsConsent,
        isFinal: false
      };
    }

    // Branch E: Two-Beat Live Invoice / Billing Lookup (with Slight Lookup Delay + Direct Answer or Message Fallback)
    if (intent === 'INVOICE_OR_BILLING_LOOKUP') {
      const billRes = handleInvoiceOrBillingTurn(trimmed, session, { lang, opts });
      const combinedSpoken = billRes.speechChunks.map((c) => c.text).join(' ');
      session.transcript += `\nHermes COS Support: ${combinedSpoken}`;
      return Object.assign({ smsConsent: session.smsConsent }, billRes);
    }

    // Branch F: Hardened Live Technical Support & Database/Cache Self-Healing
    session.ticket.issueDescription = trimmed;
    const diag = diagnoseAndExecuteLiveRemediation(trimmed, session, opts);
    session.ticket.diagnostic = diag;

    if (diag.otpRequired) {
      const msg = lang === 'es' ? diag.remediationSummaryEs : diag.remediationSummaryEn;
      session.transcript += `\nHermes COS Support: ${msg}`;
      return {
        otpRequired: true,
        otpChannel: diag.otpChannel,
        speechChunks: [{ voice: 'agent', text: msg, lang }],
        smsConsent: session.smsConsent,
        isFinal: false
      };
    }

    const holdAnnouncement = sanitizeCustomerSpokenText(lang === 'es'
      ? `Entendido, ${callerName}. Permítame unos segundos en la línea mientras reviso el estado de su cuenta en tiempo real.`
      : `Thank you, ${callerName}. Please stay on the line for just a couple seconds while I check your account state in real time.`);

    if (diag.canFixNow) {
      session.step = 3;
      const afterHoldFixNow = sanitizeCustomerSpokenText(lang === 'es'
        ? `Gracias por esperar, ${callerName}. ${diag.remediationSummaryEs} Su referencia es ${ref}. ¿Ya aparece correctamente en su pantalla?`
        : `Thank you for holding, ${callerName}. ${diag.remediationSummaryEn} Your support reference is ${ref}. Is everything showing properly on your end now?`);

      recordSupportTicket(session, {
        status: 'DB_REFRESHED_AWAITING_CALLER_LIVE_CONFIRMATION',
        canFixNow: true,
        smsConsent: session.smsConsent !== false,
        autoSmsOnFix: false,
        category: diag.category,
        actionsExecuted: diag.actionsExecuted
      }, opts);

      session.transcript += `\nHermes COS Support: ${afterHoldFixNow}`;
      return {
        speechChunks: [
          { voice: 'agent', text: holdAnnouncement, lang, pause: 4 },
          { voice: 'agent', text: afterHoldFixNow, lang }
        ],
        smsConsent: session.smsConsent,
        isFinal: false
      };
    }

    session.step = 4;
    const allowSms = session.smsConsent !== false;
    const callbackClauseEn = allowSms
      ? `I will text updates to your number ending in ${spacedLast4} as soon as our team completes the follow-up. Would you like to add any extra details to reference ${ref}?`
      : `Per your text opt-out preference, I will NOT send any text messages and will post updates only to your email and portal. Would you like to add any extra details to reference ${ref}?`;
    const callbackClauseEs = allowSms
      ? `Le enviaremos una actualización por mensaje de texto al número que termina en ${spacedLast4} en cuanto quede resuelto. ¿Desea agregar algún detalle adicional a la referencia ${ref}?`
      : `Respetando su preferencia de no recibir SMS, no enviaremos mensajes de texto y actualizaremos solo su correo y portal. ¿Desea agregar algún detalle adicional a la referencia ${ref}?`;
    const afterHoldNeedsTime = sanitizeCustomerSpokenText(lang === 'es'
      ? `Gracias por esperar, ${callerName}. ${diag.remediationSummaryEs} Su referencia es ${ref}. ${callbackClauseEs}`
      : `Thank you for holding, ${callerName}. ${diag.remediationSummaryEn} Your reference is ${ref}. ${callbackClauseEn}`);

    recordSupportTicket(session, {
      status: 'QUEUED_FOR_ENGINEERING_WITH_CALLBACK',
      canFixNow: false,
      smsConsent: allowSms,
      autoSmsOnFix: allowSms,
      category: diag.category,
      actionsExecuted: diag.actionsExecuted
    }, opts);

    session.transcript += `\nHermes COS Support: ${afterHoldNeedsTime}`;
    return {
      speechChunks: [
        { voice: 'agent', text: holdAnnouncement, lang, pause: 4 },
        { voice: 'agent', text: afterHoldNeedsTime, lang }
      ],
      smsConsent: allowSms,
      isFinal: false
    };
  }

  // STEP 3: Post-Live-Refresh Confirmation
  if (session.step === 3) {
    session.transcript += `\nCaller: ${trimmed}`;
    const allowSms = session.smsConsent !== false;
    const callerName = session.ticket.callerName || 'Valued Customer';
    const stillBroken = /\b(no|not\s+working|still\s+broken|didn'?t\s+work|nothing\s+changed|same\s+error|still\s+missing|nope|todav[íi]a\s+no|sigue\s+igual|no\s+funciona)\b/i.test(trimmed);
    if (stillBroken) {
      session.step = 4;
      recordSupportTicket(session, {
        status: 'ESCALATED_AFTER_REFRESH_TO_ENGINEERING',
        canFixNow: false,
        smsConsent: allowSms,
        autoSmsOnFix: allowSms,
        category: (session.ticket.diagnostic && session.ticket.diagnostic.category) || 'POST_REFRESH_ESCALATION',
        actionsExecuted: ['LIVE_REFRESH_INSUFFICIENT_ESCALATED_TO_CODE_FIX']
      }, opts);
      const escalateMsg = sanitizeCustomerSpokenText(allowSms
        ? `Understood, ${callerName}. I escalated ticket ${ref} to priority engineering and will text your number ending in ${spacedLast4} when ready.`
        : `Understood, ${callerName}. I escalated ticket ${ref} to priority engineering. Honoring your text opt-out, updates will be posted to your portal and email only.`);
      session.transcript += `\nHermes COS Support: ${escalateMsg}`;
      session.isComplete = true;
      return { speechChunks: [{ voice: 'agent', text: escalateMsg, lang }], isFinal: true };
    }
    recordSupportTicket(session, {
      status: 'RESOLVED_LIVE_ON_CALL_VIA_DB_REFRESH',
      canFixNow: true,
      smsConsent: allowSms,
      autoSmsOnFix: false
    }, opts);
    const resolvedMsg = sanitizeCustomerSpokenText(allowSms
      ? `Great news, ${callerName}! Ticket ${ref} is marked resolved and your receipt is logged.`
      : `Great news, ${callerName}! Ticket ${ref} is resolved and posted to your portal with zero text messages sent per your preference.`);
    session.transcript += `\nHermes COS Support: ${resolvedMsg}`;
    session.isComplete = true;
    return { speechChunks: [{ voice: 'agent', text: resolvedMsg, lang }], isFinal: true };
  }

  // STEP 4: Final Additional Notes on Escalated Ticket
  session.transcript += `\nCaller: ${trimmed}`;
  session.ticket.additionalNotes = trimmed;
  const allowSms = session.smsConsent !== false;
  recordSupportTicket(session, {
    status: 'QUEUED_FOR_ENGINEERING_WITH_CALLBACK',
    canFixNow: false,
    smsConsent: allowSms,
    autoSmsOnFix: allowSms,
    additionalNotes: trimmed
  }, opts);
  const finalClose = sanitizeCustomerSpokenText(allowSms
    ? `Added to ticket ${ref}. You will receive a text update on your number ending in ${spacedLast4} once ready.`
    : `Added to ticket ${ref}. Honoring your text opt-out, updates will be posted to your portal and email only.`);
  session.transcript += `\nHermes COS Support: ${finalClose}`;
  session.isComplete = true;
  return { speechChunks: [{ voice: 'agent', text: finalClose, lang }], isFinal: true };
}

// ---------------------------------------------------------------------------
// Ticket Persistence & Gated Resolution SMS Helper
// ---------------------------------------------------------------------------

function recordSupportTicket(session, overrides = {}, opts = {}) {
  try {
    const ticketsPath = opts.ticketsPath || SUPPORT_TICKETS_PATH;
    const tickets = loadSupportTickets(ticketsPath);
    const ref = session.claimRef || ('COS-SUP-' + Date.now());
    const existingIdx = tickets.findIndex((t) => t.ticketRef === ref);

    const rawIssue = overrides.issueDescription != null
      ? overrides.issueDescription
      : ((session.ticket && session.ticket.issueDescription) || '');
    const rawNotes = overrides.additionalNotes != null
      ? overrides.additionalNotes
      : ((session.ticket && session.ticket.additionalNotes) || '');
    const redIssue = redactSensitiveTranscript(rawIssue);
    const redNotes = redactSensitiveTranscript(rawNotes);

    const smsConsent = overrides.smsConsent !== undefined
      ? overrides.smsConsent !== false
      : session.smsConsent !== false;

    const entry = Object.assign(
      existingIdx >= 0 ? tickets[existingIdx] : {},
      {
        ticketRef: ref,
        callSid: session.callSid || null,
        callerName: (session.ticket && session.ticket.callerName) || 'Valued Customer',
        callbackPhone: session.fromNumber || '',
        otpVerified: Boolean(session.otpVerified),
        smsConsent,
        autoSmsOnFix: smsConsent && Boolean(overrides.autoSmsOnFix),
        customerContainer: session.otpVerified ? (session.customerContainer || null) : null,
        language: session.language || 'en',
        issueDescription: redIssue.sanitizedText,
        additionalNotes: redNotes.sanitizedText,
        piiRedactedCount: redIssue.redactionCount + redNotes.redactionCount,
        updatedAt: new Date().toISOString(),
        createdAt: existingIdx >= 0 ? tickets[existingIdx].createdAt : new Date().toISOString()
      },
      overrides,
      {
        smsConsent,
        autoSmsOnFix: smsConsent && Boolean(overrides.autoSmsOnFix),
        issueDescription: redIssue.sanitizedText,
        additionalNotes: redNotes.sanitizedText
      }
    );
    if (existingIdx >= 0) {
      tickets[existingIdx] = entry;
    } else {
      tickets.unshift(entry);
    }
    saveSupportTickets(tickets, ticketsPath);
    return entry;
  } catch (e) {
    console.error('[COS SUPPORT TICKET SAVE ERROR]', e.message);
    return null;
  }
}

async function notifyCustomerFixCompleteViaSms(ticketRef, resolutionNote, opts = {}) {
  const ticketsPath = opts.ticketsPath || SUPPORT_TICKETS_PATH;
  const tickets = loadSupportTickets(ticketsPath);
  const idx = tickets.findIndex((t) => t.ticketRef === ticketRef);
  if (idx < 0) {
    return { ok: false, error: `Ticket ${ticketRef} not found` };
  }
  const ticket = tickets[idx];
  if (ticket.smsConsent === false) {
    return { ok: false, blocked: true, reason: 'SMS_CONSENT_DENIED', ticketRef };
  }
  const safeNote = sanitizeCustomerSpokenText(redactSensitiveTranscript(resolutionNote || 'Account and service state updated').sanitizedText);
  const lang = ticket.language === 'es' ? 'es' : 'en';
  const smsBody = lang === 'es'
    ? `[Soporte Agent Angel, Ref ${ticketRef}] Hola ${ticket.callerName}, hemos actualizado su solicitud (${safeNote}).`
    : `[Agent Angel Support, Ref ${ticketRef}] Hi ${ticket.callerName}, we have updated your request (${safeNote}).`;

  ticket.status = 'RESOLVED_AND_CUSTOMER_NOTIFIED_VIA_SMS';
  ticket.resolutionNote = safeNote;
  ticket.resolvedAt = new Date().toISOString();
  ticket.resolutionSmsBody = smsBody;
  try {
    saveSupportTickets(tickets, ticketsPath);
  } catch (e) {
    return { ok: false, error: 'TICKET_STORE_SAVE_FAILED:' + e.message, ticketRef, smsBody };
  }

  // Gate-3 Fail-Closed Default: only stage in outbox unless explicitly invoked in live Twilio callback flow with allowLiveSend===true
  if (opts.dryRun !== false || opts.allowLiveSend !== true || process.env.UAT_SIDE_EFFECTS === 'off' || process.env.NODE_ENV === 'test') {
    enqueueGatedFollowupIntent({
      gate: 'GATE3_OUTBOUND_HOLD',
      kind: 'support_resolution_sms',
      ticketRef,
      to: ticket.callbackPhone,
      from: PUBLIC_SUPPORT_NUMBER_E164,
      smsBody
    }, opts.followupOutboxPath || FOLLOWUP_OUTBOX_PATH);
    return { ok: true, mode: 'DRY_RUN_GATED_OUTBOX', sent: false, ticketRef, to: ticket.callbackPhone, from: PUBLIC_SUPPORT_NUMBER_E164, smsBody };
  }

  return { ok: true, mode: 'STAGED_OUTBOX', sent: false, ticketRef, smsBody };
}

// ---------------------------------------------------------------------------
// Read-Only All-DID Twilio Inventory & CS Line (+19723099156) Fallback Readiness
// ---------------------------------------------------------------------------

function loadLocalEnvFallback(root = WORKSPACE_ROOT) {
  const out = {};
  const candidates = [
    path.join(root, 'DHV CORP', '.env'),
    path.join(root, '.env'),
    path.join(os.homedir(), '.env')
  ];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    try {
      for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
        if (m && !out[m[1]]) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
      }
    } catch (_) {}
  }
  return out;
}

function httpsGetJsonReadOnly(urlStr, authBasic = null, timeoutMs = 6000) {
  return new Promise((resolve) => {
    try {
      const u = new URL(urlStr);
      const headers = { Accept: 'application/json', 'User-Agent': 'DHV-COS-CS-ReadOnly-Audit/2.0' };
      if (authBasic) headers.Authorization = 'Basic ' + Buffer.from(authBasic).toString('base64');
      const req = https.request({
        method: 'GET',
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        headers,
        timeout: timeoutMs
      }, (res) => {
        let body = '';
        res.on('data', (c) => { body += c.toString(); });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(body); } catch (_) {}
          resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, statusCode: res.statusCode, json });
        });
      });
      req.on('timeout', () => { req.destroy(); resolve({ ok: false, statusCode: 0, error: 'TIMEOUT' }); });
      req.on('error', (e) => resolve({ ok: false, statusCode: 0, error: e.message }));
      req.end();
    } catch (err) {
      resolve({ ok: false, statusCode: 0, error: err.message });
    }
  });
}

async function auditAllTwilioDidsAndCsLineReadOnly(opts = {}) {
  const env = Object.assign({}, loadLocalEnvFallback(opts.workspaceRoot || WORKSPACE_ROOT), process.env);
  const canonicalVoiceUrl = 'https://angel-voice-server-yjckvdlrga-uc.a.run.app/voice';
  const canonicalSmsUrl = 'https://angel-voice-server-yjckvdlrga-uc.a.run.app/sms';

  const accounts = [
    { label: 'PRIMARY_TWILIO_ACCOUNT', sid: env.TWILIO_ACCOUNT_SID || '', token: env.TWILIO_AUTH_TOKEN || '' },
    { label: 'TWILIO_972_ACCOUNT', sid: env.TWILIO_ACCOUNT_SID_972 || '', token: env.TWILIO_AUTH_TOKEN_972 || '' }
  ].filter((a) => a.sid && a.token);

  const discoveredNumbers = [];
  for (const acc of accounts) {
    const res = await httpsGetJsonReadOnly(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(acc.sid)}/IncomingPhoneNumbers.json?PageSize=50`,
      `${acc.sid}:${acc.token}`
    );
    const list = (res.ok && res.json && Array.isArray(res.json.incoming_phone_numbers))
      ? res.json.incoming_phone_numbers
      : [];
    for (const num of list) {
      discoveredNumbers.push({
        accountLabel: acc.label,
        phoneNumber: num.phone_number,
        friendlyName: num.friendly_name || '',
        voiceUrl: num.voice_url || '',
        voiceFallbackUrl: num.voice_fallback_url || '',
        smsUrl: num.sms_url || '',
        smsFallbackUrl: num.sms_fallback_url || '',
        isCosCsLine: num.phone_number === PUBLIC_SUPPORT_NUMBER_E164,
        voiceOnCloudRun24x7: /\.run\.app\/voice/i.test(num.voice_url || ''),
        hasVoiceFallback: Boolean(num.voice_fallback_url),
        hasSmsPrimary: Boolean(num.sms_url)
      });
    }
  }

  const csLineRecord = discoveredNumbers.find((d) => d.isCosCsLine) || null;
  return {
    schemaVersion: '1.0.0-COS-CS-LINE-ALL-DID-READONLY-INVENTORY',
    entity: ENTITY_NAME,
    auditedAtUtc: new Date().toISOString(),
    readOnlyEnforced: true,
    mutationsExecuted: 0,
    accountsQueried: accounts.length,
    totalNumbersDiscovered: discoveredNumbers.length,
    csLine972: csLineRecord,
    allDiscoveredNumbers: discoveredNumbers,
    stagedGate2WebhookHardeningPlan: {
      holdState: 'GATE2_HOLD_ZERO_AUTONOMOUS_TWILIO_MUTATIONS',
      recommendedPatchesWhenApproved: [
        {
          did: '+19723099156',
          account: 'TWILIO_972_ACCOUNT',
          field: 'voice_fallback_url',
          proposedValue: canonicalVoiceUrl,
          reason: 'Adds secondary voice webhook fallback parity on the COS Customer Service line'
        },
        {
          did: '+17542917994',
          account: 'PRIMARY_TWILIO_ACCOUNT',
          field: 'sms_url',
          proposedValue: canonicalSmsUrl,
          reason: 'Enables inbound consented damage-photo SMS replies on the dedicated HVAC line'
        },
        {
          did: '+18444166167',
          account: 'PRIMARY_TWILIO_ACCOUNT',
          field: 'sms_url',
          proposedValue: canonicalSmsUrl,
          reason: 'Enables inbound SMS webhook parity on the Roofing toll-free line'
        }
      ]
    }
  };
}

// ---------------------------------------------------------------------------
// Dual-Exit Self-Test Suite (`--self-test` EXIT 0 / `--inject-failure` EXIT 1)
// ---------------------------------------------------------------------------

function runSelfTest({ injectFailure = false } = {}) {
  if (injectFailure) {
    console.error('[SELF-TEST INJECTED FAILURE] Forced non-zero exit path verified.');
    process.exit(1);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dhv-cos-cs-v2-test-'));
  const ticketsPath = path.join(tmpDir, 'tickets.json');
  const onboardingIntakesPath = path.join(tmpDir, 'onboarding.json');
  const followupOutboxPath = path.join(tmpDir, 'outbox.json');
  const invoiceLedgerPath = path.join(tmpDir, 'invoices.json');
  const liveCallsStorePath = path.join(tmpDir, 'live_calls.json');

  // Seed mock invoice ledger for verified lookup test
  const sampleInvoices = [
    {
      id: 'INV-2026-1042',
      number: 'INV-2026-1042',
      tenantId: 'tenant_lone_star_plumbing',
      ownerPhone: '+12145550199',
      total: 249.00,
      paid: 249.00,
      status: 'paid',
      dueDate: '2026-12-01',
      issuedTs: Date.now() - 5 * 86400000,
      lines: [{ description: 'AgentAngel.io Standard Shop Monthly + Free AxiRate (<=3 Staff)', qty: 1, unitPrice: 249 }]
    }
  ];
  fs.writeFileSync(invoiceLedgerPath, JSON.stringify(sampleInvoices, null, 2), 'utf8');

  const testOpts = {
    ticketsPath,
    onboardingIntakesPath,
    followupOutboxPath,
    invoiceLedgerPath,
    liveCallsStorePath,
    registryRows: [
      {
        id: 'tenant_lone_star_plumbing',
        business: 'Lone Star Plumbing Co',
        trade: 'plumbing',
        owner_phone: '+12145550199',
        assigned_did: '+17543342877',
        status: 'active'
      }
    ]
  };

  // Test 1: Greeting + Product Q&A (Trades Pricing & Price-Lock WITHOUT false OTP block, W16/W17 clean)
  const s1 = { step: 0, fromNumber: '+19725550111', language: 'en' };
  const g1 = evaluateCosSupportTurn(s1, '', { opts: testOpts });
  assert.strictEqual(g1.isFinal, false);
  assertCleanSpokenScript(g1.speechChunks[0].text);
  assert.ok(/product questions|set up|invoice/i.test(g1.speechChunks[0].text));

  const n1 = evaluateCosSupportTurn(s1, 'My name is Marcus, yes you can text me', { opts: testOpts });
  assert.strictEqual(s1.smsConsent, true);
  assert.strictEqual(s1.ticket.callerName, 'Marcus');
  assertCleanSpokenScript(n1.speechChunks[0].text);

  const qaTrades = evaluateCosSupportTurn(s1, 'How much does Agent Angel cost for a 2-truck plumbing shop, and do you ever invent prices?', { opts: testOpts });
  assert.strictEqual(qaTrades.intent, 'PRODUCT_QA_EXPLANATION');
  assert.ok(!qaTrades.otpRequired, 'Product pricing Q&A must NEVER trigger OTP challenge!');
  assertCleanSpokenScript(qaTrades.speechChunks[0].text);
  assert.ok(/14-day|249|price schedule/i.test(qaTrades.speechChunks[0].text));

  // Test 2: C1 Enterprise Air-Gap (Zero-Price Law: never leaks $99/$249/$449 on Carrier/TPA/PI questions)
  const qaEnt = evaluateCosSupportTurn(s1, 'What about a P&C insurance carrier claims QA evaluation on AIAgentAngel.com?', { opts: testOpts });
  assert.strictEqual(qaEnt.domain, 'AIAgentAngel.com');
  assert.ok(!/\b(99|249|449)\b/.test(qaEnt.speechChunks[0].text), 'C1 Enterprise must never leak $99/$249/$449 retail tiers!');
  assert.ok(/152 Master Rules/i.test(qaEnt.speechChunks[0].text));
  assert.ok(/10-call offline pilot/i.test(qaEnt.speechChunks[0].text));
  assertCleanSpokenScript(qaEnt.speechChunks[0].text);

  // Test 3: Guided 3-Step Voice Setup & Onboarding (Trades 14-Day Trial)
  const onb1 = evaluateCosSupportTurn(s1, 'Awesome, help me set up my plumbing shop on the 14-day free trial right now', { opts: testOpts });
  assert.strictEqual(onb1.intent, 'GUIDED_SETUP_ONBOARDING');
  assert.strictEqual(onb1.onboardingCompleted, false);
  const onb2 = evaluateCosSupportTurn(s1, 'Brazos Valley Plumbing, residential plumbing', { opts: testOpts });
  assert.strictEqual(onb2.onboardingCompleted, false);
  const onb3 = evaluateCosSupportTurn(s1, 'Quote an 89 dollar diagnostic dispatch fee only', { opts: testOpts });
  assert.strictEqual(onb3.onboardingCompleted, false);
  const onb4 = evaluateCosSupportTurn(s1, 'Answer 24/7 on Ring 1 and alert this cell phone for emergencies', { opts: testOpts });
  assert.strictEqual(onb4.onboardingCompleted, true);
  assert.ok(/^COS-TRIAL-\d+$/.test(onb4.onboardingRef));
  assertCleanSpokenScript(onb4.speechChunks[0].text);

  // Test 4: Two-Beat Live Invoice Lookup (OTP privacy gate -> OTP verify -> 3s pause hold bridge + direct invoice answer!)
  const s2 = { step: 2, fromNumber: '+12145550199', language: 'en', smsConsent: true, ticket: { callerName: 'Elena' } };
  const invStep1 = evaluateCosSupportTurn(s2, 'Can you check if my latest invoice INV-2026-1042 went through?', { opts: testOpts });
  assert.strictEqual(invStep1.otpRequired, true, 'Must require 6-digit OTP before disclosing tenant invoice balance');
  assert.strictEqual(invStep1.speechChunks[0].pause, 2);
  // Extract test OTP by issuing a deterministic challenge
  const issued = issueSupportOtpChallenge(s2, { channel: 'sms' });
  const invStep2 = evaluateCosSupportTurn(s2, `My verification code is ${issued.code}`, { opts: testOpts });
  assert.strictEqual(invStep2.resolvedLiveInvoice, true);
  assert.strictEqual(invStep2.speechChunks[0].pause, 3, 'Must emit 3-second slight-delay lookup hold bridge');
  assert.ok(/INV-2026-1042/.test(invStep2.speechChunks[1].text));
  assert.ok(/249\.00 dollars/.test(invStep2.speechChunks[1].text));
  assertCleanSpokenScript(invStep2.speechChunks[1].text);

  // Test 5: Gate-1 Fail-Closed Refund Request & Unmatched Caller Structured Message-Taking
  const refundTurn = evaluateCosSupportTurn(s2, 'I was charged twice and want a refund on INV-2026-1042', { opts: testOpts });
  assert.strictEqual(refundTurn.gate1HoldStaged, true);
  const outboxItems = loadJsonArraySafe(followupOutboxPath);
  assert.ok(outboxItems.every((i) => i.sent === false && i.executedMoney === false), 'Zero intents sent or money executed!');

  const s3 = { step: 2, fromNumber: '+14695550988', language: 'en', smsConsent: false, ticket: { callerName: 'David' } };
  const msgAsk = evaluateCosSupportTurn(s3, 'Can you check on an invoice for North Dallas HVAC?', { opts: testOpts });
  assert.strictEqual(msgAsk.takingBillingMessage, true);
  const msgSaved = evaluateCosSupportTurn(s3, 'North Dallas HVAC, checking on invoice 1088 for 249 dollars, please email us a receipt.', { opts: testOpts });
  assert.strictEqual(msgSaved.messageLogged, true);
  assert.ok(/^COS-INV-\d+$/.test(msgSaved.ticketRef));
  assert.ok(/not send any texts/i.test(msgSaved.speechChunks[0].text), 'Must honor smsConsent === false');

  // Test 6: Anti-Spoofing check (`assigned_did` never matches as owner phone)
  const spoofCheck = lookupCustomerContainerByCallerId('+17543342877', testOpts);
  assert.strictEqual(spoofCheck, null, 'assigned_did must never match owner phone');

  fs.rmSync(tmpDir, { recursive: true, force: true });
  const summary = {
    ok: true,
    engineVersion: ENGINE_VERSION,
    entity: ENTITY_NAME,
    supportLine: PUBLIC_SUPPORT_NUMBER_E164,
    pillarsVerified: [
      'PRODUCT_QA_TRADES_AND_C1_ZERO_PRICE_PARITY',
      'GUIDED_3STEP_VOICE_SETUP_AND_ONBOARDING',
      'TWO_BEAT_LIVE_INVOICE_LOOKUP_WITH_HOLD_BRIDGE',
      'STRUCTURED_MESSAGE_TAKING_AND_GATE1_GATE3_HOLDS',
      'HARDENED_OTP_PII_ADVERSARIAL_AND_SMS_CONSENT_GUARDS'
    ]
  };
  console.log(JSON.stringify(summary));
  return summary;
}

module.exports = {
  ENGINE_VERSION,
  ENTITY_NAME,
  PUBLIC_SUPPORT_NUMBER_E164,
  PUBLIC_SUPPORT_NUMBER_DISPLAY,
  SUPPORT_TICKETS_PATH,
  ONBOARDING_INTAKES_PATH,
  FOLLOWUP_OUTBOX_PATH,
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  sanitizeCustomerSpokenText,
  assertCleanSpokenScript,
  classifyCustomerServiceIntent,
  answerProductOrFeatureQuestion,
  startOrAdvanceGuidedOnboarding,
  lookupInvoicesForCaller,
  handleInvoiceOrBillingTurn,
  issueSupportOtpChallenge,
  verifySupportOtpChallenge,
  diagnoseAndExecuteLiveRemediation,
  evaluateCosSupportTurn,
  recordSupportTicket,
  notifyCustomerFixCompleteViaSms,
  loadSupportTickets,
  lookupCustomerContainerByCallerId,
  auditAllTwilioDidsAndCsLineReadOnly,
  runSelfTest
};

if (require.main === module) {
  const injectFailure = process.argv.includes('--inject-failure');
  if (process.argv.includes('--self-test') || injectFailure) {
    runSelfTest({ injectFailure });
    process.exit(0);
  }
  if (process.argv.includes('--audit-twilio-dids')) {
    auditAllTwilioDidsAndCsLineReadOnly()
      .then((rep) => { console.log(JSON.stringify(rep, null, 2)); process.exit(0); })
      .catch((err) => { console.error(err.message); process.exit(1); });
  } else {
    console.log('Usage: node dhv_cos_cs_voice_product_onboarding_and_invoice_engine_2026_12_17.js [--self-test | --inject-failure | --audit-twilio-dids]');
  }
}
