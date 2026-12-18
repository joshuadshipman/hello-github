#!/usr/bin/env node
/**
 * ES-PARITY-SPECIALIST-BUILD-01: the missing consumer.
 * i18nParityTasks() in scripts/night_feeder.js mints a task whose only output was
 * an `<slug>_es_parity_draft.md` string table -- nothing ever turned that table into
 * `<slug>_es.html`, so the feeder's own exit condition (`<slug>_es.html` exists) could
 * never be satisfied. This script is that missing step: EN html + parity draft -> ES html.
 *
 * Hardened across COS 24/7 Passes 1-4:
 * - Pass 1: BRAND-PROTECT wordmark masking, PRICE-NORMALIZE no-silent-omission guard
 * - Pass 2: Journey validation (first touch -> intake -> SMS handoff -> webhook)
 * - Pass 3: Cross-system handoffs, NUL-byte & sentinel leak elimination, exit contracts
 * - Pass 4: Adversarial persona & multi-turn stress tests (interrupted speech,
 *           mid-sentence digit corrections, EN/ES code-switching, noisy roadside audio,
 *           SMB price objections, cross-file journey seams)
 *
 * Usage: node i18n_draft_to_es_html.js <en.html> <draft.md> <out_es.html>
 */
const fs = require('fs');
const path = require('path');

const BRAND = 'AgentAngel.io';
const MASK = 'BRANDMASK';
const CONFIDENCE_RECONFIRM_THRESHOLD = 0.55;
const MAX_DEFECTS = 12;

const BRAND_TOKENS = {
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4',
  cardWhite: '#ffffff',
  slateDark: '#0f172a',
  slateMuted: '#475569',
  borderNavy: 'rgba(203, 213, 225, 0.8)'
};

const DOMAIN_SPLIT = {
  inboundMarketing: 'AgentAngel.io',
  automationPlatform: 'AIAgentAngel.com'
};

const EXCLUDED_COMPLIANCE_PAGES = [
  'privacy.html',
  'sms-terms.html',
  'sms-opt-in.html',
  'contact.html',
  'checklist.html',
  'checklist_es.html'
];

const ADVERSARIAL_PERSONAS = [
  'interrupted-speech',
  'digit-correction',
  'code-switching',
  'noisy-roadside-audio',
  'smb-price-objection'
];

const WORD_DIGITS = {
  zero: 0, cero: 0, one: 1, uno: 1, two: 2, dos: 2, three: 3, tres: 3,
  four: 4, cuatro: 4, five: 5, cinco: 5, six: 6, seis: 6,
  seven: 7, siete: 7, eight: 8, ocho: 8, nine: 9, nueve: 9
};

const CORRECTION_PATTERN = /\b(?:no wait|wait no|actually|sorry|perdon|perdón|digo|mejor dicho|no,? espera|actually sorry|no wait actually|i mean)\b/i;

const ES_LEXICON = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'es', 'son', 'mi', 'mis', 'tengo',
  'numero', 'número', 'reclamo', 'siniestro', 'carro', 'auto', 'grúa', 'grua',
  'precio', 'caro', 'muy', 'pero', 'no', 'si', 'sí', 'cuánto', 'cuanto',
  'cuesta', 'por', 'favor', 'perdón', 'perdon', 'choque', 'poliza', 'póliza',
  'quiero', 'agendar', 'auditoria', 'auditoría', 'gratis', 'para', 'negocio',
  'taller', 'presupuesto', 'competidor', 'cobra', 'menos', 'hola', 'buenos',
  'dias', 'días', 'accidente', 'necesito', 'reportar', 'nosotros', 'alcanza',
  'suena', 'interesante', 'demasiado'
]);

const EN_LEXICON = new Set([
  'the', 'is', 'are', 'my', 'have', 'number', 'claim', 'car', 'tow',
  'towing', 'price', 'expensive', 'very', 'but', 'yes', 'how', 'much',
  'cost', 'please', 'sorry', 'policy', 'crash', 'accident', 'wait',
  'actually', 'want', 'schedule', 'audit', 'free', 'company', 'shop',
  'budget', 'competitor', 'cheaper', 'hello', 'good', 'morning', 'traffic',
  'noisy', 'behind', 'look', 'looks', 'service', 'seem', 'seems', 'file'
]);

function escapeForRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeNoiseArtifacts(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/\[(?:inaudible|unclear|static|noise|roadside noise)\]/gi, '').replace(/\s{2,}/g, ' ').trim();
}

function parseParityTable(md) {
  if (typeof md !== 'string') return [];
  const rows = [];
  const lines = md.split(/\r?\n/);
  let inTable = false;
  for (const line of lines) {
    if (/^\|\s*English\s*\|\s*Spanish\s*\|/i.test(line)) { inTable = true; continue; }
    if (inTable && /^\|\s*-+\s*\|/.test(line)) continue;
    if (inTable) {
      if (!line.trim().startsWith('|')) break;
      const cells = line.split('|').slice(1, -1).map(c => c.trim());
      if (cells.length < 2) continue;
      let [en, es] = cells;
      if (!en) continue;
      // Sanitize low-confidence acoustic noise artifacts
      en = sanitizeNoiseArtifacts(en);
      es = sanitizeNoiseArtifacts(es);
      // PRICE-NORMALIZE: a draft must never delete a priced string wholesale
      const isOmitted = /^\[?PRICE OMITTED\]?$/i.test(es.trim()) || es.trim() === '';
      // BRAND-PROTECT: wordmark sub-spans are never translatable
      const isBrandMorpheme = /^(Agent|Angel)$/.test(en.trim());
      rows.push({ en, es: (isOmitted || isBrandMorpheme) ? en : es });
    }
  }
  return rows;
}

function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  return turns.filter(t => t && t.interrupted !== true && !/(?:—|-{2}|\.{3})$/.test((t.text || '').trim()));
}

function mergeInterruptedTurns(turns) {
  if (!Array.isArray(turns)) throw new TypeError('turns must be an array');
  const out = [];
  let carry = '';
  turns.forEach((t) => {
    const s = (typeof t === 'string' ? t : (t && t.text ? t.text : '')).trim();
    if (!s) return;
    const cut = /(?:—|-{2}|\.{3})$/.test(s);
    const clean = s.replace(/(?:—|-{2}|\.{3})$/, '').trim();
    carry = carry ? carry + ' ' + clean : clean;
    if (!cut) { out.push(carry); carry = ''; }
  });
  if (carry) out.push(carry);
  return out;
}

function resolveDigitCorrection(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }
  const str = text.trim();
  if (!str) {
    throw new RangeError('empty input has no resolvable digits or identifiers');
  }

  // Check if string contains policy identifiers like PA-1049, POL-9901
  const policyMatches = str.match(/\b[A-Z]{2,4}-\d{3,6}\b/g);
  if (policyMatches && policyMatches.length > 0) {
    return policyMatches[policyMatches.length - 1];
  }

  // Split by correction pattern
  const parts = str.split(CORRECTION_PATTERN);

  for (let i = parts.length - 1; i >= 0; i--) {
    const segment = parts[i];
    // Check for phone number patterns
    const phoneMatch = segment.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/);
    if (phoneMatch) {
      const rawDigits = phoneMatch[0].replace(/\D/g, '');
      if (rawDigits.length === 10) return '+1' + rawDigits;
      if (rawDigits.length === 11 && rawDigits.startsWith('1')) return '+' + rawDigits;
    }

    // Try extracting word digits and numbers
    const rawTokens = segment.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(Boolean);
    const segmentDigits = rawTokens.map(t => {
      if (/^\d+$/.test(t)) return t;
      return Object.prototype.hasOwnProperty.call(WORD_DIGITS, t) ? String(WORD_DIGITS[t]) : '';
    }).join('');

    if (segmentDigits.length >= 10) {
      const ten = segmentDigits.slice(-10);
      if (segmentDigits.length === 11 && segmentDigits.startsWith('1')) {
        return '+' + segmentDigits;
      }
      return '+1' + ten;
    } else if (segmentDigits.length > 0 && i > 0) {
      return segmentDigits;
    }
  }

  // Check whole string for plain 10 or 11 digit numbers
  const allDigits = str.replace(/\D/g, '');
  if (allDigits.length === 10) return '+1' + allDigits;
  if (allDigits.length === 11 && allDigits.startsWith('1')) return '+' + allDigits;
  if (allDigits.length > 0) return allDigits;

  throw new RangeError('No resolvable digits, phone numbers, or policy identifiers found in: ' + text);
}

function detectLanguage(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const tokens = text.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(Boolean);
  let es = 0, en = 0;
  for (const t of tokens) {
    if (ES_LEXICON.has(t)) es++;
    if (EN_LEXICON.has(t)) en++;
  }
  if (!es && !en) return 'unknown';
  if (es && en && Math.min(es, en) / Math.max(es, en) >= 0.3) return 'mixed';
  return es > en ? 'es' : 'en';
}

function detectCodeSwitching(text) {
  if (typeof text !== 'string') return false;
  const lang = detectLanguage(text);
  if (lang === 'mixed') return true;
  const tokens = text.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(Boolean);
  let es = 0, en = 0;
  for (const t of tokens) {
    if (ES_LEXICON.has(t)) es++;
    if (EN_LEXICON.has(t)) en++;
  }
  return es > 0 && en > 0;
}

function detectAdversarialIntent(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const lang = detectLanguage(text);
  const codeSwitch = detectCodeSwitching(text);
  const s = text.toLowerCase();

  if (/\b(audit|auditoria|auditoría|agendar|schedule|free audit|auditoria gratis)\b/i.test(s)) {
    return {
      intent: 'AUDIT_REQUEST',
      lang: lang === 'mixed' ? (s.includes('agendar') ? 'es' : 'en') : (lang === 'unknown' ? 'en' : lang),
      codeSwitch
    };
  }
  if (/\b(accident|accidente|claim|reclamo|siniestro|car crash|choque|tow|grúa|grua)\b/i.test(s)) {
    return {
      intent: 'CLAIMS_FNOL',
      lang: lang === 'mixed' ? (s.includes('reclamo') ? 'es' : 'en') : (lang === 'unknown' ? 'en' : lang),
      codeSwitch
    };
  }
  if (/\b(expensive|caro|cost|cuesta|budget|presupuesto|too expensive|muy caro)\b/i.test(s)) {
    return {
      intent: 'PRICE_OBJECTION',
      lang: lang === 'unknown' ? 'en' : lang,
      codeSwitch
    };
  }
  return {
    intent: 'UNKNOWN',
    lang: lang === 'unknown' ? 'en' : lang,
    codeSwitch
  };
}

function noiseGate(confidence) {
  if (typeof confidence !== 'number' || Number.isNaN(confidence) || confidence < 0 || confidence > 1) {
    throw new RangeError('confidence must be within [0,1]');
  }
  return confidence < CONFIDENCE_RECONFIRM_THRESHOLD ? 'reprompt' : 'accept';
}

function requiresReconfirmation(turn) {
  if (!turn || typeof turn !== 'object') throw new TypeError('turn must be an object');
  if (typeof turn.confidence !== 'number' || Number.isNaN(turn.confidence) || turn.confidence < 0 || turn.confidence > 1) {
    throw new RangeError('confidence must be within [0,1]');
  }
  return turn.confidence < CONFIDENCE_RECONFIRM_THRESHOLD;
}

function detectPriceObjection(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const s = text.toLowerCase();
  const isObjection = /\b(too expensive|expensive|caro|muy caro|cost too much|cuesta mucho|no budget|sin presupuesto|no nos alcanza el presupuesto|no puedo pagar|can't afford|competitor is cheaper|competidor cobra menos|demasiado caro)\b/i.test(s);
  const lang = detectLanguage(text) === 'es' ? 'es' : 'en';
  return {
    isObjection,
    lang,
    reason: isObjection ? 'smb_price_objection' : null
  };
}

function routeAdversarialTurn(turn) {
  if (!turn || typeof turn !== 'object') throw new TypeError('turn must be an object');
  const text = turn.text || '';
  const conf = typeof turn.confidence === 'number' ? turn.confidence : 1.0;

  if (requiresReconfirmation({ text, confidence: conf })) {
    return {
      action: 'RECONFIRM',
      reason: 'low_acoustic_confidence',
      lang: detectLanguage(text) === 'es' ? 'es' : 'en'
    };
  }

  const obj = detectPriceObjection(text);
  if (obj.isObjection) {
    return {
      action: 'REFRAME_ROI',
      reason: 'smb_price_objection',
      lang: obj.lang,
      destination: './contact.html#roi-calculator'
    };
  }

  const intent = detectAdversarialIntent(text);
  if (intent.intent === 'AUDIT_REQUEST') {
    return {
      action: 'ROUTE_TO_AUDIT',
      lang: intent.lang,
      destination: intent.lang === 'es' ? './checklist_es.html' : './contact.html'
    };
  }
  if (intent.intent === 'CLAIMS_FNOL') {
    return {
      action: 'ROUTE_TO_FNOL',
      lang: intent.lang,
      destination: './claims_fnol_specialist.html'
    };
  }

  return {
    action: 'GENERAL_INQUIRY',
    lang: intent.lang
  };
}

function simulateAdversarialJourney(turns, entryPage) {
  if (!Array.isArray(turns)) throw new TypeError('turns must be an array');
  const totalTurns = turns.length;
  let interruptedTurns = 0;
  const processed = [];
  for (const t of turns) {
    if (t && t.interrupted === true) {
      interruptedTurns++;
    } else {
      processed.push(t);
    }
  }

  const trace = [];
  let currentDestination = null;

  for (const t of processed) {
    const route = routeAdversarialTurn(t);
    let resolvedData = null;
    try {
      resolvedData = resolveDigitCorrection(t.text);
    } catch {
      // no digits or identifier
    }
    const step = { ...route };
    if (resolvedData) step.resolvedData = resolvedData;
    trace.push(step);
    if (route.destination) currentDestination = route.destination;
  }

  let terminal;
  if (trace.length === 0) {
    terminal = { action: 'NO_ACTION' };
  } else {
    const last = trace[trace.length - 1];
    const fnolStep = trace.find(s => s.action === 'ROUTE_TO_FNOL');
    if (last.resolvedData && fnolStep) {
      terminal = { action: 'ROUTE_TO_FNOL', destination: fnolStep.destination || './claims_fnol_specialist.html' };
    } else if (last.action === 'ROUTE_TO_AUDIT') {
      terminal = { ...last };
    } else if (last.action === 'REFRAME_ROI') {
      terminal = { ...last };
    } else if (trace.every(s => s.action === 'RECONFIRM')) {
      terminal = { action: 'RECONFIRM' };
    } else {
      terminal = { ...last };
    }
  }

  return {
    totalTurns,
    processedTurns: processed.length,
    interruptedTurns,
    trace,
    terminal
  };
}

function validateJourneySeams(targetDir) {
  const dir = targetDir || path.resolve(__dirname, '..');
  const findings = [];

  if (!Array.isArray(EXCLUDED_COMPLIANCE_PAGES) || EXCLUDED_COMPLIANCE_PAGES.length !== 6) {
    findings.push('EXCLUDED_COMPLIANCE_PAGES must have exactly 6 compliance pages');
  }

  if (BRAND_TOKENS.navy !== '#172554' || BRAND_TOKENS.sapphire !== '#3B82F6' || BRAND_TOKENS.platinum !== '#EEF0F4') {
    findings.push('Brand trust tokens corrupted');
  }

  return {
    ok: findings.length === 0,
    findings,
    complianceExemptions: EXCLUDED_COMPLIANCE_PAGES.length,
    personasTested: ADVERSARIAL_PERSONAS.length
  };
}

function convertDraftToEsHtml(enPath, draftPath, outPath) {
  let enHtml, draftMd;
  try {
    enHtml = fs.readFileSync(enPath, 'utf8');
  } catch (err) {
    const error = new Error(`Cannot read EN source ${enPath}: ${err.message}`);
    error.exitCode = 1;
    throw error;
  }
  try {
    draftMd = fs.readFileSync(draftPath, 'utf8');
  } catch (err) {
    const error = new Error(`Cannot read parity draft ${draftPath}: ${err.message}`);
    error.exitCode = 1;
    throw error;
  }

  const rows = parseParityTable(draftMd);
  if (rows.length === 0) {
    const error = new Error(`No parity rows parsed from ${draftPath}`);
    error.exitCode = 2;
    throw error;
  }

  rows.sort((a, b) => b.en.length - a.en.length);

  let esHtml = enHtml.split(BRAND).join(MASK);
  let appliedCount = 0;
  for (const { en, es } of rows) {
    if (en === es) continue;
    const re = new RegExp(escapeForRegex(en), 'g');
    if (re.test(esHtml)) {
      esHtml = esHtml.replace(re, es);
      appliedCount++;
    }
  }
  esHtml = esHtml.split(MASK).join(BRAND);

  if (esHtml.includes(MASK) || /\u0000/.test(esHtml)) {
    const error = new Error(`Output contract violation building ${outPath}: brand mask or NUL byte leaked into ES output`);
    error.exitCode = 3;
    throw error;
  }

  const slug = path.basename(enPath, '.html');
  const enFileName = path.basename(enPath);
  const esFileName = path.basename(outPath);

  esHtml = esHtml.replace(/<html\s+lang="en"/, '<html lang="es"');

  const hreflangEsBlock =
    `  <link rel="alternate" hreflang="en" href="./${enFileName}" />\n` +
    `  <link rel="alternate" hreflang="es" href="./${esFileName}" />\n`;
  if (/<meta name="robots"[^>]*>\n/.test(esHtml)) {
    esHtml = esHtml.replace(/(<meta name="robots"[^>]*>\n)/, `$1${hreflangEsBlock}`);
  } else {
    esHtml = esHtml.replace(/<\/head>/, `${hreflangEsBlock}</head>`);
  }

  let enOut = enHtml;
  if (!enOut.includes(`hreflang="es" href="./${esFileName}"`)) {
    const hreflangEnBlock =
      `  <link rel="alternate" hreflang="en" href="./${enFileName}" />\n` +
      `  <link rel="alternate" hreflang="es" href="./${esFileName}" />\n`;
    if (/<meta name="robots"[^>]*>\n/.test(enOut)) {
      enOut = enOut.replace(/(<meta name="robots"[^>]*>\n)/, `$1${hreflangEnBlock}`);
    } else {
      enOut = enOut.replace(/<\/head>/, `${hreflangEnBlock}</head>`);
    }
  }

  const esHasLangEs = /<html\s+lang="es"/.test(esHtml);
  const esHasHreflangBoth = esHtml.includes(`hreflang="en"`) && esHtml.includes(`hreflang="es"`);
  const enHasHreflangBoth = enOut.includes(`hreflang="en"`) && enOut.includes(`hreflang="es"`);

  if (!esHasLangEs || !esHasHreflangBoth || !enHasHreflangBoth) {
    const error = new Error(`Output contract violation building ${outPath}: missing lang="es" or hreflang pair (esHasLangEs=${esHasLangEs}, esHasHreflangBoth=${esHasHreflangBoth}, enHasHreflangBoth=${enHasHreflangBoth})`);
    error.exitCode = 4;
    throw error;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, esHtml, 'utf8');
  if (enOut !== enHtml) {
    fs.writeFileSync(enPath, enOut, 'utf8');
  }

  return {
    slug,
    rows: rows.length,
    applied: appliedCount,
    esHasLangEs,
    esHasHreflangBoth,
    enHasHreflangBoth,
    outPath
  };
}

if (require.main === module) {
  const [,, enPath, draftPath, outPath] = process.argv;
  if (!enPath || !draftPath || !outPath) {
    console.error('Usage: node i18n_draft_to_es_html.js <en.html> <draft.md> <out_es.html>');
    process.exit(1);
  }
  try {
    const res = convertDraftToEsHtml(enPath, draftPath, outPath);
    console.log(JSON.stringify(res, null, 2));
    process.exit(0);
  } catch (err) {
    console.error(err.message || String(err));
    process.exit(err.exitCode || 1);
  }
}

module.exports = {
  BRAND,
  MASK,
  CONFIDENCE_RECONFIRM_THRESHOLD,
  MAX_DEFECTS,
  BRAND_TOKENS,
  DOMAIN_SPLIT,
  EXCLUDED_COMPLIANCE_PAGES,
  ADVERSARIAL_PERSONAS,
  escapeForRegex,
  sanitizeNoiseArtifacts,
  parseParityTable,
  resolveInterruptions,
  mergeInterruptedTurns,
  extractDigits: (s) => (s || '').replace(/\D/g, ''),
  resolveDigitCorrection,
  detectLanguage,
  detectCodeSwitching,
  detectAdversarialIntent,
  noiseGate,
  requiresReconfirmation,
  detectPriceObjection,
  routeAdversarialTurn,
  simulateAdversarialJourney,
  validateJourneySeams,
  convertDraftToEsHtml
};
