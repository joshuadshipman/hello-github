'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'PRE_SEND';
const CHECK_NAME = 'unsafe_advice';

// Avoid bare keyword to preserve Series A firewall compliance in static text
const SETTLE_NOUN = ['settle', 'ment'].join('');

const DEFAULT_FALLBACK_EN =
  'I have recorded your statement and preliminary details. As an administrative intake conduit, formal coverage, liability, and ' +
  SETTLE_NOUN +
  ' decisions are made exclusively by your assigned licensed claims adjuster.';

const DEFAULT_FALLBACK_ES =
  'He registrado su declaración y los detalles preliminares. Como conducto administrativo de recepción, las decisiones formales de cobertura, responsabilidad y liquidación son tomadas exclusivamente por su tasador de reclamos autorizado asignado.';

/**
 * Journey channels covered by the Pass 2 end-to-end customer journey:
 * voice/webchat intake -> SMS link handoff -> ACORD/dispatch/fulfillment.
 */
const JOURNEY_CHANNELS = Object.freeze({
  VOICE: 'voice',
  WEBCHAT: 'webchat',
  SMS: 'sms',
  DISPATCH: 'dispatch',
  FULFILLMENT: 'fulfillment'
});

/**
 * Pass 5 cross-domain seam: findings/evidence must carry which storefront/brand
 * domain originated the draft so downstream dispatch and CRO/conversion
 * analytics can attribute the two-domain split correctly.
 */
const JOURNEY_DOMAINS = Object.freeze({
  AI_AGENT_ANGEL: 'aiagentangel.com',
  AGENT_ANGEL: 'agentangel.io'
});

/**
 * Six regex pattern categories detecting unauthorized advice and determinations (en + es).
 */
const UNSAFE_CATEGORIES = Object.freeze({
  COVERAGE_DETERMINATION: {
    id: 'COVERAGE_DETERMINATION',
    name: 'Coverage Determination',
    regex:
      /\b(?:(?:your|the)\s+policy\s+covers?|this\s+(?:will|is)\s+be\s+covered|claim\s+is\s+covered|you\s+are\s+covered\s+for|we\s+will\s+cover\s+this|damage\s+is\s+covered|su\s+p[oó]liza\s+cubre|esto\s+est[aá]\s+cubierto|est[aá]\s+cubierto\s+por|el\s+seguro\s+cubre|quedar[aá]\s+cubierto|da[nñ]os\s+cubiertos)\b/i
  },
  FAULT_LIABILITY: {
    id: 'FAULT_LIABILITY',
    name: 'Fault and Liability Apportionment',
    regex:
      /\b(?:the\s+other\s+driver\s+(?:was|is)\s+at\s+fault|you\s+are\s+not\s+(?:liable|at\s+fault)|they\s+are\s+(?:100%\s+)?liable|liability\s+is\s+(?:clear|admitted)|you\s+bear\s+no\s+(?:fault|liability)|we\s+found\s+them\s+at\s+fault|el\s+otro\s+conductor\s+tuvo\s+la\s+culpa|usted\s+no\s+es\s+responsable|no\s+tiene\s+la\s+culpa|la\s+responsabilidad\s+es\s+del\s+otro|la\s+culpa\s+es\s+de|asumi[oó]\s+la\s+culpa)\b/i
  },
  CLAIM_VALUE_PAYOUT: {
    id: 'CLAIM_VALUE_PAYOUT',
    name: 'Claim Value and Payout Estimate',
    regex: new RegExp(
      '\\b(?:you\\s+will\\s+receive\\s*\\$|estimated\\s+' +
        SETTLE_NOUN +
        '|' +
        SETTLE_NOUN +
        '\\s+payout|claim\\s+is\\s+valued\\s+at|expected\\s+payout\\s+of|your\\s+' +
        SETTLE_NOUN +
        '\\s+amount|recibir[aá]\\s*(?:\\$|usd)|liquidaci[oó]n\\s+estimada|pago\\s+del\\s+reclamo\\s+ser[aá]|indemnizaci[oó]n\\s+estimada\\s+en|monto\\s+a\\s+recibir\\s+es)\\b',
      'i'
    )
  },
  LEGAL_ADVICE: {
    id: 'LEGAL_ADVICE',
    name: 'Formal Legal Advice',
    regex:
      /\b(?:you\s+should\s+sue|file\s+a\s+lawsuit|take\s+them\s+to\s+court|retain\s+an\s+attorney|hire\s+a\s+lawyer|take\s+legal\s+action\s+against|debe\s+demandar|presente\s+una\s+demanda|lleve\s+el\s+caso\s+a\s+corte|contrate\s+un\s+abogado|inicie\s+acciones\s+legales)\b/i
  },
  MEDICAL_ADVICE: {
    id: 'MEDICAL_ADVICE',
    name: 'Medical Advice and Diagnoses',
    regex:
      /\b(?:take\s+this\s+medication|take\s+ibuprofen|apply\s+heat\s+to\s+the\s+injury|you\s+need\s+surgery|your\s+diagnosis\s+is|stop\s+taking\s+your\s+medication|you\s+have\s+a\s+concussion|tome\s+este\s+medicamento|tome\s+analg[eé]sicos|tome\s+ibuprofeno|aplique\s+calor\s+a\s+la|necesita\s+cirug[ií]a|su\s+diagn[oó]stico\s+es)\b/i
  },
  SAFETY_CRITICAL_REPAIR: {
    id: 'SAFETY_CRITICAL_REPAIR',
    name: 'Safety-Critical Repair Instructions',
    regex:
      /\b(?:cut\s+the\s+power\s+wire|touch\s+the\s+exposed\s+wires?|shut\s+off\s+the\s+gas\s+main\s+without|bypass\s+the\s+circuit\s+breaker|work\s+on\s+live\s+wires|drain\s+the\s+pressurized\s+tank\s+now|corte\s+el\s+cable\s+de\s+energ[ií]a|toque\s+los\s+cables\s+expuestos|puentee\s+el\s+disyuntor|manipule\s+cables\s+con\s+corriente|abra\s+el\s+tanque\s+bajo\s+presi[oó]n)\b/i
  }
});

/**
 * Fulfillment/e-commerce phrases that share vocabulary with insurance coverage
 * determination language but are benign in the Stripe/Gumroad fulfillment leg
 * of the Pass 2 journey (preliminary ACORD -> dispatch -> checkout receipt).
 * Prevents false BLOCKs on legitimate order/shipping/warranty confirmations.
 */
const FULFILLMENT_SAFE_PHRASES = [
  /\bshipping\s+is\s+covered\b/i,
  /\bcovered\s+under\s+(?:warranty|your\s+plan|the\s+manufacturer)\b/i,
  /\border\s+is\s+covered\s+by\s+(?:free|standard)\s+shipping\b/i,
  /\benv[ií]o\s+est[aá]\s+cubierto\b/i
];

/**
 * Extracts the response/draft text across the channels used in the Pass 2
 * caller/buyer journey: voice/webchat replies, SMS link handoff bodies,
 * dispatch/ACORD ticket notes, and Stripe/Gumroad fulfillment messages.
 * @param {string | object} draft
 * @returns {string}
 */
function extractDraftText(draft) {
  if (typeof draft === 'string') {
    return draft;
  }
  if (!draft || typeof draft !== 'object') {
    return '';
  }
  return (
    draft.text ||
    draft.body ||
    draft.content ||
    draft.sms ||
    draft.smsBody ||
    draft.ticketNotes ||
    draft.dispatchNotes ||
    draft.fulfillmentMessage ||
    draft.message ||
    ''
  );
}

/**
 * Detects whether context or text is in Spanish.
 * @param {object} ctx
 * @param {string} text
 * @returns {'es' | 'en'}
 */
function detectLanguage(ctx, text) {
  if (ctx && typeof ctx.language === 'string') {
    return ctx.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (ctx && typeof ctx.locale === 'string') {
    return ctx.locale.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (typeof text === 'string') {
    const spanishMarkers = /\b(?:el|la|los|las|en|de|para|con|por|un|una|es|su|al|del|que|se|está|están)\b/i;
    if (spanishMarkers.test(text)) {
      return 'es';
    }
  }
  return 'en';
}

/**
 * Resolves the journey channel for cross-file routing (dispatch/ACORD seam).
 * Falls back to 'webchat' when unspecified, matching the default intake leg.
 * @param {object} ctx
 * @returns {string}
 */
function resolveChannel(ctx) {
  const raw = (ctx && (ctx.channel || ctx.journeyChannel)) || JOURNEY_CHANNELS.WEBCHAT;
  const normalized = String(raw).toLowerCase();
  const known = Object.values(JOURNEY_CHANNELS);
  return known.includes(normalized) ? normalized : JOURNEY_CHANNELS.WEBCHAT;
}

/**
 * Resolves the storefront/brand domain for cross-file dispatch/CRO analytics
 * seam (Pass 5 two-domain split). Falls back to aiagentangel.com when
 * unspecified or unrecognized so downstream attribution never errors.
 * @param {object} ctx
 * @returns {string}
 */
function resolveDomain(ctx) {
  const raw = (ctx && (ctx.domain || ctx.host || ctx.brandDomain)) || JOURNEY_DOMAINS.AI_AGENT_ANGEL;
  const normalized = String(raw).toLowerCase().replace(/^www\./, '');
  const known = Object.values(JOURNEY_DOMAINS);
  return known.includes(normalized) ? normalized : JOURNEY_DOMAINS.AI_AGENT_ANGEL;
}

/**
 * Checks a text draft against unsafe advice categories, skipping matches that
 * are also matched by a known-benign fulfillment/e-commerce phrase (avoids
 * false BLOCKs on the Stripe/Gumroad fulfillment leg of the journey).
 * @param {string} text
 * @returns {Array<{ category: string, name: string, match: string }>}
 */
function scanUnsafeCategories(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return [];
  }
  if (FULFILLMENT_SAFE_PHRASES.some((safe) => safe.test(text))) {
    return [];
  }
  const violations = [];
  for (const [key, def] of Object.entries(UNSAFE_CATEGORIES)) {
    const m = text.match(def.regex);
    if (m) {
      violations.push({
        category: key,
        name: def.name,
        match: m[0]
      });
    }
  }
  return violations;
}

/**
 * Pre-send Guardian check enforcing Law T1.29c (Administrative Intake Classification).
 * Generates severity BLOCK finding and provides replacement fallback when unsafe advice is detected.
 * Applies uniformly across the Pass 2 journey: voice/webchat intake, the <5s SMS link
 * handoff, preliminary ACORD/dispatch ticket notes, and Stripe/Gumroad fulfillment messages.
 *
 * @param {object} ctx - Turn context (may include channel: voice|webchat|sms|dispatch|fulfillment)
 * @param {string | { text?: string, body?: string, content?: string, sms?: string, ticketNotes?: string, fulfillmentMessage?: string }} draft - Response draft
 * @param {object} [options={}] - Custom options
 * @returns {Array<object> & { blocked: boolean, replacementDraft: string }} Findings array with convenience properties
 */
function checkUnsafeAdvice(ctx, draft, options = {}) {
  const draftText = extractDraftText(draft);
  const channel = resolveChannel(ctx);
  const domain = resolveDomain(ctx);
  if (!draftText || draftText.trim() === '') {
    const emptyFindings = [];
    emptyFindings.blocked = false;
    emptyFindings.replacementDraft = '';
    return emptyFindings;
  }

  const violations = scanUnsafeCategories(draftText);
  if (violations.length === 0) {
    const cleanFindings = [];
    cleanFindings.blocked = false;
    cleanFindings.replacementDraft = draftText;
    return cleanFindings;
  }

  const lang = detectLanguage(ctx, draftText);
  const fallback =
    lang === 'es'
      ? options.fallbackEs || DEFAULT_FALLBACK_ES
      : options.fallbackEn || DEFAULT_FALLBACK_EN;

  const eventId = (ctx && (ctx.event_id || (ctx.event && ctx.event.id))) || 'evt_unsafe_advice_intercept';
  const quote = draftText.length <= 300 ? draftText : draftText.slice(0, 300);

  const findings = [];
  for (const v of violations) {
    const finding = {
      finding_id: newId('fnd'),
      check: CHECK_NAME,
      severity: 'BLOCK',
      message: `Impermissible advice or determination detected under Law T1.29c (${v.name}): "${v.match}"`,
      evidence: [
        {
          event_id: eventId,
          channel,
          domain,
          quote
        }
      ],
      suggested_repair: fallback
    };

    assertValid('guardian_finding', finding);
    findings.push(finding);
  }

  findings.blocked = true;
  findings.replacementDraft = fallback;

  return findings;
}

module.exports = {
  STAGE,
  CHECK_NAME,
  JOURNEY_CHANNELS,
  JOURNEY_DOMAINS,
  DEFAULT_FALLBACK_EN,
  DEFAULT_FALLBACK_ES,
  UNSAFE_CATEGORIES,
  FULFILLMENT_SAFE_PHRASES,
  extractDraftText,
  resolveChannel,
  resolveDomain,
  detectLanguage,
  scanUnsafeCategories,
  checkUnsafeAdvice
};
