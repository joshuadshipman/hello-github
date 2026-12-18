'use strict';
// Pass 4 audit companion for pricing.html: Mirofish adversarial persona & multi-turn
// stress handling for the pricing and sales conversion funnels, plus cross-file
// workflow/journey-seam validation across 01_Core_Home_Pages and 02_Media_Inbound_Landers.

const fs = require('fs');
const path = require('path');

const CORE_DIR = __dirname;
const PRICING_HTML_PATH = path.join(CORE_DIR, 'pricing.html');
const PROFESSIONAL_HTML_PATH = path.join(CORE_DIR, 'professional.html');
const LANDERS_DIR = path.join(CORE_DIR, '..', '02_Media_Inbound_Landers');

const CANONICAL_DEMO_NUMBER = '+14699166767';

const PRICING_PLANS = {
  Solo: {
    name: 'Trade Solo',
    price: 149,
    interval: 'mo',
    annualPrice: 1788,
    typicalJobValue: 1800,
    target: 'independent owner-operators',
    cta: 'Start 14-Day Free Trial',
    link: 'demo.html'
  },
  Pro: {
    name: 'Trade Pro (Multi-Van & Dispatch)',
    price: 299,
    interval: 'mo',
    annualPrice: 3588,
    target: '2-10 vans and office/CSR staff',
    cta: 'Start 14-Day Free Trial',
    link: 'demo.html'
  },
  Regulated: {
    name: 'Regulated Professional',
    price: 749,
    interval: 'mo',
    annualPrice: 8988,
    target: 'Insurance FNOL, TPAs, and Law Firms',
    cta: 'Contact Carrier Sales',
    link: 'tel:+14699166767'
  }
};

function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  return turns.filter((t) => t && t.interrupted !== true);
}

function normalizePhoneDigits(raw) {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits[0] === '1') return '+' + digits;
  return null;
}

const SPANISH_DIGIT_WORDS = {
  cero: '0', uno: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5',
  seis: '6', siete: '7', ocho: '8', nueve: '9'
};

function spanishWordsToDigits(text) {
  return text
    .toLowerCase()
    .split(/[\s-]+/)
    .map((w) => (SPANISH_DIGIT_WORDS[w] !== undefined ? SPANISH_DIGIT_WORDS[w] : w))
    .join(' ');
}

// Resolves a mid-sentence self-corrected utterance ("call me at X, no wait, Y" or "we have 2 vans, actually 5 vans")
// to its final corrected value, taking the last corrected segment.
function resolveDigitCorrection(transcript) {
  if (typeof transcript !== 'string' || !transcript.trim()) {
    throw new RangeError('transcript must be a non-empty string');
  }

  // Check for van count corrections first
  const vanMatches = [...transcript.matchAll(/\b(\d+)\s*(?:vans?|trocas?|trucks?)\b/gi)];
  if (vanMatches.length > 1) {
    const lastCount = parseInt(vanMatches[vanMatches.length - 1][1], 10);
    return { type: 'van_count', value: lastCount, recommendedTier: lastCount >= 2 ? 'Pro' : 'Solo' };
  }

  const normalized = spanishWordsToDigits(transcript);
  const numberLike = normalized.match(/(\+?1[\s.-]?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/g);
  if (!numberLike || numberLike.length === 0) {
    // Check if simple digits exist
    const simpleDigits = normalized.match(/\b\d{10,11}\b/g);
    if (simpleDigits && simpleDigits.length > 0) {
      const resolved = normalizePhoneDigits(simpleDigits[simpleDigits.length - 1]);
      if (resolved) return resolved;
    }
    throw new RangeError('no resolvable digits found in transcript');
  }

  const last = numberLike[numberLike.length - 1];
  const resolved = normalizePhoneDigits(last);
  if (!resolved) throw new RangeError('unresolvable digit sequence');
  return resolved;
}

function requiresReconfirmation(turn) {
  if (!turn || typeof turn.confidence !== 'number') {
    throw new TypeError('turn.confidence required');
  }
  if (turn.confidence < 0 || turn.confidence > 1) {
    throw new RangeError('confidence out of bounds [0,1]');
  }
  return turn.confidence < 0.55;
}

const EN_PRICE_OBJECTION = /\b(expensive|too much|can'?t afford|no budget|cheaper|costs? too much|high price)\b/i;
const ES_PRICE_OBJECTION = /\b(muy caro|no (nos )?alcanza|sin presupuesto|demasiado caro|m[aá]s barato|costoso|no tengo plata)\b/i;

function detectPriceObjection(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  if (ES_PRICE_OBJECTION.test(text)) return { isObjection: true, lang: 'es' };
  if (EN_PRICE_OBJECTION.test(text)) return { isObjection: true, lang: 'en' };
  return { isObjection: false, lang: null };
}

const SPANISH_HINTS = /\b(quiero|necesito|tengo|hola|por favor|muy|caro|gracias|cuanto|cuánto|precio|plan|troca|fuga)\b/i;

function detectLanguage(text) {
  return SPANISH_HINTS.test(text) ? 'es' : 'en';
}

function reframePriceObjection(text, targetPlan = 'Solo') {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const objection = detectPriceObjection(text);
  const plan = PRICING_PLANS[targetPlan] || PRICING_PLANS.Solo;
  const isEs = objection.lang === 'es' || detectLanguage(text) === 'es';

  if (isEs) {
    return {
      reframed: true,
      lang: 'es',
      targetPlan: plan.name,
      monthlyPrice: plan.price,
      reframeScript: `Un solo trabajo de calentador de agua ($1,800) cubre todo el año de servicio ($${plan.annualPrice}). Comience con nuestra prueba gratuita de 14 días sin compromiso.`,
      roiProof: '$1,800 trabajo capturado > costo anual',
      trialOffered: true,
      ctaLink: plan.link
    };
  }

  return {
    reframed: true,
    lang: 'en',
    targetPlan: plan.name,
    monthlyPrice: plan.price,
    reframeScript: `One captured water heater replacement ($1,800) covers an entire year of service ($${plan.annualPrice}). Try it risk-free with our 14-day free trial.`,
    roiProof: '$1,800 captured job > annual service cost',
    trialOffered: true,
    ctaLink: plan.link
  };
}

function detectAdversarialIntent(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const hasEn = /\b(price|pricing|cost|plan|solo|pro|trial|van|leak|water heater|acord|carrier|tpa)\b/i.test(text);
  const hasEs = /\b(precio|cuanto|cuánto|tarifa|prueba|troca|fuga|calentador|siniestro|aseguradora)\b/i.test(text);
  const codeSwitch = hasEn && hasEs;
  const lang = codeSwitch ? detectLanguage(text) : (hasEs ? 'es' : 'en');

  const obj = detectPriceObjection(text);
  if (obj.isObjection) {
    return { intent: 'PRICE_OBJECTION', lang: obj.lang, codeSwitch };
  }

  if (/\b(carrier|tpa|acord|statutory|personal injury|negligence|fnol|claims|aseguradora|siniestro)\b/i.test(text)) {
    return { intent: 'CARRIER_SALES', lang, codeSwitch };
  }

  if (/\b(trial|start|demo|try|sign up|prueba|probar|empezar)\b/i.test(text)) {
    return { intent: 'TRIAL_SIGNUP', lang, codeSwitch };
  }

  if (hasEn || hasEs) {
    return { intent: 'PRICING_INQUIRY', lang, codeSwitch };
  }

  return { intent: 'UNKNOWN', lang, codeSwitch: false };
}

function routeAdversarialTurn(turn) {
  if (!turn || typeof turn.text !== 'string') throw new TypeError('turn.text required');
  if (requiresReconfirmation(turn)) {
    return { action: 'RECONFIRM', reason: 'low_confidence_audio' };
  }

  const intent = detectAdversarialIntent(turn.text);

  if (intent.intent === 'PRICE_OBJECTION') {
    const reframe = reframePriceObjection(turn.text, 'Solo');
    return {
      action: 'REFRAME_VALUE',
      reason: 'smb_price_objection',
      lang: intent.lang,
      codeSwitch: intent.codeSwitch,
      reframe,
      destination: 'demo.html'
    };
  }

  if (intent.intent === 'CARRIER_SALES') {
    return {
      action: 'CONTACT_CARRIER_SALES',
      reason: intent.intent,
      lang: intent.lang,
      codeSwitch: intent.codeSwitch,
      destination: 'tel:+14699166767'
    };
  }

  if (intent.intent === 'TRIAL_SIGNUP') {
    return {
      action: 'START_TRIAL',
      reason: intent.intent,
      lang: intent.lang,
      codeSwitch: intent.codeSwitch,
      destination: 'demo.html'
    };
  }

  if (intent.intent === 'PRICING_INQUIRY') {
    return {
      action: 'EXPLAIN_TIER',
      reason: intent.intent,
      lang: intent.lang,
      codeSwitch: intent.codeSwitch,
      destination: 'pricing.html'
    };
  }

  return {
    action: 'CONTINUE_LISTENING',
    reason: 'unresolved_intent',
    lang: intent.lang
  };
}

function simulateAdversarialJourney(rawTurns) {
  if (!Array.isArray(rawTurns)) throw new TypeError('rawTurns must be an array');
  const resolved = resolveInterruptions(rawTurns);
  const trace = resolved.map((t) => routeAdversarialTurn(t));
  return {
    totalTurns: rawTurns.length,
    processedTurns: resolved.length,
    interruptedTurns: rawTurns.length - resolved.length,
    trace,
    terminal: trace.length ? trace[trace.length - 1] : { action: 'RECONFIRM', reason: 'no_turns' }
  };
}

function validateJourneySeams() {
  const findings = [];
  if (!fs.existsSync(PRICING_HTML_PATH)) {
    findings.push(`missing target file: ${PRICING_HTML_PATH}`);
    return { ok: false, findings, hrefCount: 0, resolvedCount: 0 };
  }

  const html = fs.readFileSync(PRICING_HTML_PATH, 'utf8');

  // Verify reciprocal anchor on pricing.html
  if (!html.includes('id="adversarial-stress-testing"')) {
    findings.push('pricing.html missing id="adversarial-stress-testing" anchor');
  }

  // Verify reciprocal link to professional.html#adversarial-stress-testing
  if (!html.includes('href="professional.html#adversarial-stress-testing"')) {
    findings.push('pricing.html missing cross-file link to professional.html#adversarial-stress-testing');
  }

  // Verify professional.html reciprocal presence
  if (fs.existsSync(PROFESSIONAL_HTML_PATH)) {
    const profHtml = fs.readFileSync(PROFESSIONAL_HTML_PATH, 'utf8');
    if (!profHtml.includes('id="adversarial-stress-testing"')) {
      findings.push('professional.html missing reciprocal id="adversarial-stress-testing"');
    }
    if (!profHtml.includes('href="pricing.html#adversarial-stress-testing"')) {
      findings.push('professional.html missing reciprocal link back to pricing.html#adversarial-stress-testing');
    }
  } else {
    findings.push(`professional.html sibling not found on disk at ${PROFESSIONAL_HTML_PATH}`);
  }

  const hrefs = [...html.matchAll(/<a\s[^>]*href="([^"#][^"]*)"/g)].map((m) => m[1]);
  let resolvedCount = 0;
  for (const href of hrefs) {
    if (/^(tel:|https?:|mailto:)/.test(href)) continue;
    const cleanHref = href.split('#')[0];
    const resolved = path.resolve(CORE_DIR, cleanHref);
    if (!fs.existsSync(resolved)) {
      findings.push(`broken journey seam: href="${href}" does not resolve to a file on disk`);
    } else {
      resolvedCount++;
    }
  }

  // Check tel: CTA matches canonical demo number
  const telMatches = [...html.matchAll(/href="tel:(\+?\d+)"/g)].map((m) => m[1]);
  const uniqueTel = new Set(telMatches.map((t) => (t.startsWith('+') ? t : '+' + t)));
  if (uniqueTel.size > 1) {
    findings.push(`inconsistent tel: numbers across page: ${[...uniqueTel].join(', ')}`);
  }
  if (uniqueTel.size === 1 && ![...uniqueTel][0].includes('4699166767')) {
    findings.push(`tel: link does not match canonical number ${CANONICAL_DEMO_NUMBER}`);
  }

  return {
    ok: findings.length === 0,
    findings,
    hrefCount: hrefs.length,
    resolvedCount
  };
}

module.exports = {
  CANONICAL_DEMO_NUMBER,
  PRICING_PLANS,
  PRICING_HTML_PATH,
  PROFESSIONAL_HTML_PATH,
  LANDERS_DIR,
  CORE_DIR,
  resolveInterruptions,
  normalizePhoneDigits,
  resolveDigitCorrection,
  requiresReconfirmation,
  detectPriceObjection,
  reframePriceObjection,
  detectLanguage,
  detectAdversarialIntent,
  routeAdversarialTurn,
  simulateAdversarialJourney,
  validateJourneySeams
};
